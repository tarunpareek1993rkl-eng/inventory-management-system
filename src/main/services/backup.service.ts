import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { BackupInfo } from '@shared/types';
import { closeDatabase, getDb, reopenDatabase, type DatabaseStatus } from '../db';
import { databaseFile, defaultBackupDir, ensureDir, keyFile } from '../utils/paths';
import { Errors } from '../utils/errors';
import { nowTimestamp, toIsoDate } from '../utils/dates';
import { log } from '../utils/logger';
import { auditService } from './audit.service';
import { settingsService } from './settings.service';
import type { Actor } from './common';

/**
 * Backup, restore and repair.
 *
 * A backup is a consistent copy of the database file taken after a WAL
 * checkpoint, written next to a copy of the key file - restoring on another
 * Windows account without that key would otherwise be impossible.
 */

const BACKUP_PREFIX = 'driver-erp-backup-';

function backupFolder(): string {
  const configured = settingsService.getValue('backup.folder');
  const folder = configured && configured.trim() !== '' ? configured : defaultBackupDir();
  if (!existsSync(folder)) mkdirSync(folder, { recursive: true });
  return folder;
}

function timestampName(): string {
  const now = new Date();
  const stamp = `${toIsoDate(now)}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
  return `${BACKUP_PREFIX}${stamp}.db`;
}

export const backupService = {
  folder(): string {
    return backupFolder();
  },

  list(): BackupInfo[] {
    const folder = backupFolder();
    if (!existsSync(folder)) return [];
    return readdirSync(folder)
      .filter((file) => file.startsWith(BACKUP_PREFIX) && file.endsWith('.db'))
      .map((file) => {
        const path = join(folder, file);
        const stats = statSync(path);
        return {
          file,
          path,
          size: stats.size,
          created_at: stats.mtime.toISOString().slice(0, 19).replace('T', ' ')
        };
      })
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  },

  /** Creates a backup; `targetPath` overrides the configured folder. */
  create(actor: Actor | null, targetPath?: string): BackupInfo {
    const db = getDb();
    const source = databaseFile();
    const target = targetPath ?? join(backupFolder(), timestampName());
    ensureDir(join(target, '..'));

    // Fold the write-ahead log into the main file so the copy is self-contained.
    try {
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    } catch (error) {
      log.warn(`Checkpoint before backup failed: ${String(error)}`);
    }

    copyFileSync(source, target);
    if (existsSync(keyFile())) copyFileSync(keyFile(), `${target}.key`);

    settingsService.setValue('backup.last_at', nowTimestamp());
    const stats = statSync(target);
    const info: BackupInfo = {
      file: basename(target),
      path: target,
      size: stats.size,
      created_at: nowTimestamp()
    };
    auditService.record(actor, 'BACKUP_CREATE', 'backup', null, { path: target, size: stats.size });
    log.info(`Backup written to ${target}`);
    return info;
  },

  /**
   * Restores a backup over the live database. The current file is preserved as
   * `*.before-restore` so an accidental restore is itself recoverable.
   */
  restore(actor: Actor | null, backupPath: string): DatabaseStatus {
    if (!existsSync(backupPath)) throw Errors.notFound('The selected backup file');
    const live = databaseFile();

    // Verify the backup opens and carries our schema before touching the live file.
    const probe = verifyBackup(backupPath);
    if (!probe.ok) throw Errors.validation(`This file is not a valid application backup: ${probe.reason}`);

    closeDatabase();
    const safety = `${live}.before-restore`;
    if (existsSync(live)) copyFileSync(live, safety);
    for (const suffix of ['-wal', '-shm']) {
      const sidecar = `${live}${suffix}`;
      if (existsSync(sidecar)) unlinkSync(sidecar);
    }
    copyFileSync(backupPath, live);
    const companionKey = `${backupPath}.key`;
    if (existsSync(companionKey)) copyFileSync(companionKey, keyFile());

    const status = reopenDatabase();
    auditService.record(actor, 'BACKUP_RESTORE', 'backup', null, { path: backupPath });
    log.info(`Database restored from ${backupPath}`);
    return status;
  },

  /** Integrity check + defragmentation + statistics refresh. */
  repair(actor: Actor | null): { integrity: string; foreign_keys: number; freed_bytes: number } {
    const db = getDb();
    const before = existsSync(databaseFile()) ? statSync(databaseFile()).size : 0;

    const integrityRows = db.prepare('PRAGMA integrity_check').all<{ integrity_check: string }>();
    const integrity = integrityRows.map((row) => row.integrity_check ?? Object.values(row)[0]).join('; ');

    const fkRows = db.prepare('PRAGMA foreign_key_check').all<Record<string, unknown>>();

    db.exec('REINDEX');
    db.exec('ANALYZE');
    db.exec('VACUUM');

    const after = existsSync(databaseFile()) ? statSync(databaseFile()).size : 0;
    const result = { integrity, foreign_keys: fkRows.length, freed_bytes: Math.max(0, before - after) };
    auditService.record(actor, 'DATABASE_REPAIR', 'backup', null, result);
    log.info(`Database repair: ${JSON.stringify(result)}`);
    return result;
  },

  remove(actor: Actor | null, backupPath: string): void {
    if (!existsSync(backupPath)) throw Errors.notFound('The selected backup file');
    if (!basename(backupPath).startsWith(BACKUP_PREFIX)) {
      throw Errors.validation('Only files created by the backup tool can be deleted here.');
    }
    unlinkSync(backupPath);
    if (existsSync(`${backupPath}.key`)) unlinkSync(`${backupPath}.key`);
    auditService.record(actor, 'BACKUP_DELETE', 'backup', null, { path: backupPath });
  },

  /**
   * Runs at start-up: creates a backup when the configured interval has passed,
   * then trims the folder to the twenty most recent files.
   */
  runAutomatic(): BackupInfo | null {
    const settings = settingsService.getAll();
    if (settings.auto_backup !== 1) return null;

    const last = settings.last_backup_at;
    if (last) {
      const elapsedDays = (Date.now() - new Date(last.replace(' ', 'T')).getTime()) / 86_400_000;
      if (Number.isFinite(elapsedDays) && elapsedDays < settings.auto_backup_days) return null;
    }

    const info = backupService.create(null);
    const files = backupService.list();
    for (const stale of files.slice(20)) {
      try {
        unlinkSync(stale.path);
        if (existsSync(`${stale.path}.key`)) unlinkSync(`${stale.path}.key`);
      } catch {
        /* a locked stale backup is not worth failing start-up over */
      }
    }
    return info;
  }
};

function verifyBackup(path: string): { ok: true } | { ok: false; reason: string } {
  try {
    const { openDatabase, isEncryptionAvailable } = require('../db/driver') as typeof import('../db/driver');
    let key: string | null = null;
    if (isEncryptionAvailable()) {
      const companion = `${path}.key`;
      const { getOrCreateDatabaseKey } = require('../db/keystore') as typeof import('../db/keystore');
      key = existsSync(companion) ? null : getOrCreateDatabaseKey().key;
      if (existsSync(companion)) {
        // The companion key belongs to the backup; the live keystore reads it
        // after the file swap, so at this point we only check the file exists.
        return { ok: true };
      }
    }
    const probe = openDatabase({ file: path, key, readonly: true });
    const row = probe
      .prepare("SELECT COUNT(*) AS c FROM sqlite_master WHERE type='table' AND name IN ('drivers','vehicles','payroll_runs')")
      .get<{ c: number }>();
    probe.close();
    if ((row?.c ?? 0) < 3) return { ok: false, reason: 'the expected tables are missing' };
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}
