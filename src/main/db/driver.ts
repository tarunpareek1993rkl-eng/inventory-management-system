/**
 * Thin abstraction over the SQLite bindings.
 *
 * Production uses `better-sqlite3-multiple-ciphers`, which gives us a fully
 * encrypted (SQLCipher compatible) database file. When that native module has
 * not been compiled for the current runtime - a development machine without a
 * C++ toolchain, or the automated test runner - we transparently fall back to
 * Node's built-in `node:sqlite`. The fallback stores data unencrypted, so the
 * application surfaces the difference in Settings > About and in the log.
 */

export type SqlValue = string | number | bigint | null | Uint8Array;

export interface RunResult {
  changes: number;
  lastInsertRowid: number;
}

export interface Statement {
  run(params?: unknown): RunResult;
  get<T = Record<string, unknown>>(params?: unknown): T | undefined;
  all<T = Record<string, unknown>>(params?: unknown): T[];
}

export interface SqliteDatabase {
  readonly driverName: string;
  readonly encrypted: boolean;
  readonly file: string;
  exec(sql: string): void;
  prepare(sql: string): Statement;
  transaction<T>(fn: () => T): T;
  pragma(statement: string): unknown;
  close(): void;
}

export interface OpenOptions {
  file: string;
  key?: string | null;
  readonly?: boolean;
}

/** Values SQLite cannot bind natively are normalised here, once, for both drivers. */
function normalizeValue(value: unknown): SqlValue {
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    return value;
  }
  if (typeof value === 'bigint') return value;
  if (value instanceof Uint8Array) return value;
  if (typeof value === 'object') return JSON.stringify(value);
  return value as SqlValue;
}

function normalizeParams(params: unknown): SqlValue[] | [Record<string, SqlValue>] | [] {
  if (params === undefined || params === null) return [];
  if (Array.isArray(params)) return params.map(normalizeValue);
  if (typeof params === 'object' && !(params instanceof Uint8Array) && !(params instanceof Date)) {
    const out: Record<string, SqlValue> = {};
    for (const [k, v] of Object.entries(params as Record<string, unknown>)) out[k] = normalizeValue(v);
    return [out];
  }
  return [normalizeValue(params)];
}

function toNumber(value: unknown): number {
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'number') return value;
  return Number(value ?? 0);
}

class BetterSqliteAdapter implements SqliteDatabase {
  public readonly driverName = 'better-sqlite3-multiple-ciphers';
  public readonly encrypted: boolean;
  public readonly file: string;
  private db: any;
  private depth = 0;

  constructor(db: any, file: string, encrypted: boolean) {
    this.db = db;
    this.file = file;
    this.encrypted = encrypted;
  }

  exec(sql: string): void {
    this.db.exec(sql);
  }

  prepare(sql: string): Statement {
    const stmt = this.db.prepare(sql);
    return {
      run: (params?: unknown) => {
        const result = stmt.run(...(normalizeParams(params) as unknown[]));
        return { changes: toNumber(result.changes), lastInsertRowid: toNumber(result.lastInsertRowid) };
      },
      get: <T>(params?: unknown) => stmt.get(...(normalizeParams(params) as unknown[])) as T | undefined,
      all: <T>(params?: unknown) => stmt.all(...(normalizeParams(params) as unknown[])) as T[]
    };
  }

  transaction<T>(fn: () => T): T {
    return runTransaction(this, fn, () => this.depth, (d) => (this.depth = d));
  }

  pragma(statement: string): unknown {
    return this.db.pragma(statement);
  }

  close(): void {
    this.db.close();
  }
}

class NodeSqliteAdapter implements SqliteDatabase {
  public readonly driverName = 'node:sqlite (fallback, not encrypted)';
  public readonly encrypted = false;
  public readonly file: string;
  private db: any;
  private depth = 0;

  constructor(db: any, file: string) {
    this.db = db;
    this.file = file;
  }

  exec(sql: string): void {
    this.db.exec(sql);
  }

  prepare(sql: string): Statement {
    const stmt = this.db.prepare(sql);
    return {
      run: (params?: unknown) => {
        const result = stmt.run(...(normalizeParams(params) as unknown[]));
        return { changes: toNumber(result.changes), lastInsertRowid: toNumber(result.lastInsertRowid) };
      },
      get: <T>(params?: unknown) => stmt.get(...(normalizeParams(params) as unknown[])) as T | undefined,
      all: <T>(params?: unknown) => stmt.all(...(normalizeParams(params) as unknown[])) as T[]
    };
  }

  transaction<T>(fn: () => T): T {
    return runTransaction(this, fn, () => this.depth, (d) => (this.depth = d));
  }

  pragma(statement: string): unknown {
    // node:sqlite has no pragma() helper; PRAGMA statements run through exec/prepare.
    const trimmed = statement.trim();
    if (trimmed.includes('=')) {
      this.db.exec(`PRAGMA ${trimmed}`);
      return undefined;
    }
    return this.db.prepare(`PRAGMA ${trimmed}`).all();
  }

  close(): void {
    this.db.close();
  }
}

/** Shared savepoint-aware transaction handling so nested service calls compose. */
function runTransaction<T>(
  db: SqliteDatabase,
  fn: () => T,
  getDepth: () => number,
  setDepth: (d: number) => void
): T {
  const depth = getDepth();
  const begin = depth === 0 ? 'BEGIN' : `SAVEPOINT sp_${depth}`;
  const commit = depth === 0 ? 'COMMIT' : `RELEASE sp_${depth}`;
  const rollback = depth === 0 ? 'ROLLBACK' : `ROLLBACK TO sp_${depth}`;

  db.exec(begin);
  setDepth(depth + 1);
  try {
    const result = fn();
    db.exec(commit);
    setDepth(depth);
    return result;
  } catch (error) {
    try {
      db.exec(rollback);
      if (depth > 0) db.exec(`RELEASE sp_${depth}`);
    } catch {
      /* rollback of an already-aborted transaction is not an error we can act on */
    }
    setDepth(depth);
    throw error;
  }
}

let cachedNativeModule: any = null;
let nativeLoadAttempted = false;

function loadNativeModule(): any {
  if (nativeLoadAttempted) return cachedNativeModule;
  nativeLoadAttempted = true;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const module = require('better-sqlite3-multiple-ciphers');
    // Requiring the JavaScript wrapper succeeds even when the compiled binding
    // for this ABI is missing, so prove it really works before relying on it.
    const probe = new module(':memory:');
    probe.pragma("key = 'probe'");
    probe.close();
    cachedNativeModule = module;
  } catch {
    cachedNativeModule = null;
  }
  return cachedNativeModule;
}

export function isEncryptionAvailable(): boolean {
  return loadNativeModule() !== null;
}

/**
 * Opens (and creates if required) the database file, applying the encryption key
 * and the pragmas that keep a desktop-sized database fast and crash safe.
 */
export function openDatabase(options: OpenOptions): SqliteDatabase {
  const native = loadNativeModule();
  let db: SqliteDatabase;

  if (native) {
    const handle = new native(options.file, { readonly: options.readonly === true });
    let encrypted = false;
    if (options.key) {
      handle.pragma(`key = '${options.key.replace(/'/g, "''")}'`);
      encrypted = true;
    }
    db = new BetterSqliteAdapter(handle, options.file, encrypted);
  } else {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { DatabaseSync } = require('node:sqlite');
    const handle = new DatabaseSync(options.file, { readOnly: options.readonly === true });
    db = new NodeSqliteAdapter(handle, options.file);
  }

  // Verify the key/file before any migration runs: a wrong key fails right here.
  db.prepare('SELECT count(*) AS c FROM sqlite_master').get();

  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA synchronous = NORMAL');
  db.exec('PRAGMA temp_store = MEMORY');
  db.exec('PRAGMA cache_size = -20000');
  return db;
}
