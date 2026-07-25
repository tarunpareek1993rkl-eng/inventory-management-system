import { join } from 'node:path';
import { existsSync, mkdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';

/**
 * Filesystem layout. Everything the application writes lives under a single
 * data root so that "copy this folder" is a valid disaster-recovery plan:
 *
 *   <userData>/
 *     data/driver-erp.db          encrypted SQLite database
 *     data/driver-erp.key         key file (DPAPI protected on Windows)
 *     files/photos/               driver photographs
 *     files/documents/            scanned documents
 *     backups/                    automatic + manual backups
 *     logs/                       application log
 */

let cachedRoot: string | null = null;

function electronUserData(): string | null {
  // `process.versions.electron` is only present inside the Electron runtime;
  // requiring the module from plain Node would trigger its installer instead.
  if (!process.versions.electron) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const electron = require('electron');
    if (electron?.app?.getPath) return electron.app.getPath('userData');
  } catch {
    /* not running inside Electron */
  }
  return null;
}

export function dataRoot(): string {
  if (cachedRoot) return cachedRoot;
  const override = process.env.DRIVER_ERP_HOME;
  const base =
    override ??
    electronUserData() ??
    join(homedir() || tmpdir(), '.driver-payroll-erp');
  cachedRoot = base;
  ensureDir(base);
  return base;
}

export function ensureDir(dir: string): string {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

export function dataDir(): string {
  return ensureDir(join(dataRoot(), 'data'));
}

export function filesDir(): string {
  return ensureDir(join(dataRoot(), 'files'));
}

export function photosDir(): string {
  return ensureDir(join(filesDir(), 'photos'));
}

export function documentsDir(): string {
  return ensureDir(join(filesDir(), 'documents'));
}

export function defaultBackupDir(): string {
  return ensureDir(join(dataRoot(), 'backups'));
}

export function logsDir(): string {
  return ensureDir(join(dataRoot(), 'logs'));
}

export function databaseFile(): string {
  return process.env.DRIVER_ERP_DB ?? join(dataDir(), 'driver-erp.db');
}

export function keyFile(): string {
  return join(dataDir(), 'driver-erp.key');
}

/** Resets memoised paths - used by the test-suite when relocating the data root. */
export function resetPathCache(): void {
  cachedRoot = null;
}
