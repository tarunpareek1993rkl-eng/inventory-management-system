import { existsSync } from 'node:fs';
import { openDatabase, isEncryptionAvailable, type SqliteDatabase } from './driver';
import { getOrCreateDatabaseKey } from './keystore';
import { runMigrations, currentSchemaVersion } from './schema';
import { seedDatabase } from './seed';
import { databaseFile } from '../utils/paths';
import { log } from '../utils/logger';

export type { SqliteDatabase, Statement } from './driver';

let db: SqliteDatabase | null = null;

export interface DatabaseStatus {
  file: string;
  driver: string;
  encrypted: boolean;
  os_protected_key: boolean;
  schema_version: number;
  created: boolean;
}

let status: DatabaseStatus | null = null;

export function initDatabase(): DatabaseStatus {
  if (db && status) return status;

  const file = databaseFile();
  const isNew = !existsSync(file);

  let key: string | null = null;
  let osProtected = false;
  if (isEncryptionAvailable()) {
    const result = getOrCreateDatabaseKey();
    key = result.key;
    osProtected = result.protectedByOs;
  } else {
    log.warn('Encrypted SQLite driver unavailable - falling back to unencrypted node:sqlite.');
  }

  db = openDatabase({ file, key });
  const migration = runMigrations(db);
  if (migration.applied.length) {
    log.info(`Database migrated ${migration.from} -> ${migration.to}: ${migration.applied.join(', ')}`);
  }
  seedDatabase(db, isNew);

  status = {
    file,
    driver: db.driverName,
    encrypted: db.encrypted,
    os_protected_key: osProtected,
    schema_version: currentSchemaVersion(),
    created: isNew
  };
  log.info(`Database ready (${status.driver}, encrypted=${status.encrypted}) at ${file}`);
  return status;
}

export function getDb(): SqliteDatabase {
  if (!db) initDatabase();
  if (!db) throw new Error('Database is not initialised.');
  return db;
}

export function getDatabaseStatus(): DatabaseStatus {
  if (!status) initDatabase();
  return status as DatabaseStatus;
}

export function closeDatabase(): void {
  if (db) {
    try {
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    } catch {
      /* checkpoint is best effort on shutdown */
    }
    db.close();
  }
  db = null;
  status = null;
}

/** Used by backup/restore, which must re-open the file after swapping it. */
export function reopenDatabase(): DatabaseStatus {
  closeDatabase();
  return initDatabase();
}

export function transaction<T>(fn: () => T): T {
  return getDb().transaction(fn);
}

/** Next value of a named counter (driver codes, advance numbers, ...). */
export function nextSequence(name: string): string {
  const database = getDb();
  const row = database
    .prepare('SELECT prefix, next_val, width FROM sequences WHERE name = ?')
    .get<{ prefix: string; next_val: number; width: number }>([name]);
  if (!row) throw new Error(`Unknown sequence: ${name}`);
  database.prepare('UPDATE sequences SET next_val = next_val + 1 WHERE name = ?').run([name]);
  return `${row.prefix}${String(row.next_val).padStart(row.width, '0')}`;
}
