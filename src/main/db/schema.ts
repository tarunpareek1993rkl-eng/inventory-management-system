/**
 * Database schema and forward-only migrations.
 *
 * Every migration is an idempotent-by-version step: `schema_meta.version` holds
 * the last applied index, and `runMigrations()` applies the remainder inside a
 * single transaction so an interrupted upgrade can never leave a half-migrated
 * file behind.
 */
import type { SqliteDatabase } from './driver';

export const MIGRATIONS: { version: number; name: string; sql: string }[] = [
  {
    version: 1,
    name: 'initial-schema',
    sql: `
--------------------------------------------------------------------------------
-- Meta
--------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS schema_meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

--------------------------------------------------------------------------------
-- Security
--------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  username              TEXT NOT NULL UNIQUE COLLATE NOCASE,
  full_name             TEXT NOT NULL,
  password_hash         TEXT NOT NULL,
  password_salt         TEXT NOT NULL,
  role                  TEXT NOT NULL CHECK (role IN ('ADMIN','HR','ACCOUNTS','OPERATIONS','READONLY')),
  email                 TEXT,
  security_question     TEXT,
  security_answer_hash  TEXT,
  security_answer_salt  TEXT,
  is_active             INTEGER NOT NULL DEFAULT 1,
  must_change_password  INTEGER NOT NULL DEFAULT 0,
  failed_attempts       INTEGER NOT NULL DEFAULT 0,
  locked_until          TEXT,
  last_login_at         TEXT,
  created_at            TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at            TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS user_permissions (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission TEXT NOT NULL,
  allowed    INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, permission)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER,
  username   TEXT,
  action     TEXT NOT NULL,
  entity     TEXT,
  entity_id  TEXT,
  details    TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity, entity_id);

--------------------------------------------------------------------------------
-- Organisation
--------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS branches (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  code       TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name       TEXT NOT NULL,
  address    TEXT,
  city       TEXT,
  state      TEXT,
  phone      TEXT,
  is_active  INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value      TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS sequences (
  name     TEXT PRIMARY KEY,
  prefix   TEXT NOT NULL,
  next_val INTEGER NOT NULL DEFAULT 1,
  width    INTEGER NOT NULL DEFAULT 5
);

--------------------------------------------------------------------------------
-- Masters
--------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS drivers (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  driver_code       TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name              TEXT NOT NULL,
  father_name       TEXT,
  dob               TEXT,
  mobile            TEXT NOT NULL,
  alternate_mobile  TEXT,
  emergency_contact TEXT,
  aadhaar_no        TEXT,
  pan_no            TEXT,
  licence_no        TEXT,
  licence_expiry    TEXT,
  joining_date      TEXT,
  leaving_date      TEXT,
  branch_id         INTEGER REFERENCES branches(id) ON DELETE SET NULL,
  department        TEXT,
  category          TEXT,
  blood_group       TEXT,
  address           TEXT,
  photo_path        TEXT,
  monthly_salary    REAL NOT NULL DEFAULT 0,
  per_day_salary    REAL NOT NULL DEFAULT 0,
  status            TEXT NOT NULL DEFAULT 'ACTIVE'
                    CHECK (status IN ('ACTIVE','INACTIVE','SUSPENDED','RESIGNED','TERMINATED')),
  remarks           TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_drivers_name ON drivers(name);
CREATE INDEX IF NOT EXISTS idx_drivers_mobile ON drivers(mobile);
CREATE INDEX IF NOT EXISTS idx_drivers_licence ON drivers(licence_no);
CREATE INDEX IF NOT EXISTS idx_drivers_branch ON drivers(branch_id);
CREATE INDEX IF NOT EXISTS idx_drivers_status ON drivers(status);
CREATE INDEX IF NOT EXISTS idx_drivers_licence_expiry ON drivers(licence_expiry);

CREATE TABLE IF NOT EXISTS vehicles (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  vehicle_no           TEXT NOT NULL UNIQUE COLLATE NOCASE,
  vehicle_type         TEXT NOT NULL DEFAULT 'TRUCK',
  model                TEXT,
  owner_name           TEXT,
  engine_no            TEXT,
  chassis_no           TEXT,
  insurance_expiry     TEXT,
  fitness_expiry       TEXT,
  permit_expiry        TEXT,
  puc_expiry           TEXT,
  branch_id            INTEGER REFERENCES branches(id) ON DELETE SET NULL,
  current_driver_id    INTEGER REFERENCES drivers(id) ON DELETE SET NULL,
  current_driver_since TEXT,
  status               TEXT NOT NULL DEFAULT 'IDLE'
                       CHECK (status IN ('RUNNING','IDLE','WORKSHOP','SOLD','OFF_ROAD')),
  remarks              TEXT,
  created_at           TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at           TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_vehicles_branch ON vehicles(branch_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_driver ON vehicles(current_driver_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_status ON vehicles(status);

--------------------------------------------------------------------------------
-- Vehicle handover / takeover and the allocation periods derived from it
--------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS handovers (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  txn_no         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  txn_date       TEXT NOT NULL,
  txn_time       TEXT NOT NULL,
  vehicle_id     INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  old_driver_id  INTEGER REFERENCES drivers(id) ON DELETE SET NULL,
  new_driver_id  INTEGER REFERENCES drivers(id) ON DELETE SET NULL,
  handover_date  TEXT,
  takeover_date  TEXT,
  branch_id      INTEGER REFERENCES branches(id) ON DELETE SET NULL,
  reason         TEXT NOT NULL DEFAULT 'NEW_ALLOCATION',
  remarks        TEXT,
  created_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at     TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_handovers_vehicle ON handovers(vehicle_id, txn_date);
CREATE INDEX IF NOT EXISTS idx_handovers_new_driver ON handovers(new_driver_id, txn_date);
CREATE INDEX IF NOT EXISTS idx_handovers_old_driver ON handovers(old_driver_id, txn_date);
CREATE INDEX IF NOT EXISTS idx_handovers_date ON handovers(txn_date);

CREATE TABLE IF NOT EXISTS allocations (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  vehicle_id        INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  driver_id         INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  from_date         TEXT NOT NULL,
  to_date           TEXT,
  branch_id         INTEGER REFERENCES branches(id) ON DELETE SET NULL,
  handover_id       INTEGER REFERENCES handovers(id) ON DELETE SET NULL,
  close_handover_id INTEGER REFERENCES handovers(id) ON DELETE SET NULL,
  created_at        TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_alloc_driver_dates ON allocations(driver_id, from_date, to_date);
CREATE INDEX IF NOT EXISTS idx_alloc_vehicle_dates ON allocations(vehicle_id, from_date, to_date);
CREATE INDEX IF NOT EXISTS idx_alloc_open ON allocations(to_date);

--------------------------------------------------------------------------------
-- Payroll inputs
--------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS advances (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  advance_no         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  advance_date       TEXT NOT NULL,
  driver_id          INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  amount             REAL NOT NULL CHECK (amount > 0),
  recovery_type      TEXT NOT NULL DEFAULT 'FULL' CHECK (recovery_type IN ('FULL','INSTALLMENT')),
  installment_amount REAL NOT NULL DEFAULT 0,
  recovered_amount   REAL NOT NULL DEFAULT 0,
  balance            REAL NOT NULL DEFAULT 0,
  status             TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CLOSED','CANCELLED')),
  remarks            TEXT,
  created_by         INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at         TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at         TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_advances_driver ON advances(driver_id, status);
CREATE INDEX IF NOT EXISTS idx_advances_date ON advances(advance_date);

CREATE TABLE IF NOT EXISTS advance_recoveries (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  advance_id    INTEGER NOT NULL REFERENCES advances(id) ON DELETE CASCADE,
  driver_id     INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  run_id        INTEGER REFERENCES payroll_runs(id) ON DELETE CASCADE,
  recovery_date TEXT NOT NULL,
  amount        REAL NOT NULL,
  source        TEXT NOT NULL DEFAULT 'PAYROLL',
  created_at    TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_recovery_advance ON advance_recoveries(advance_id);
CREATE INDEX IF NOT EXISTS idx_recovery_run ON advance_recoveries(run_id);

CREATE TABLE IF NOT EXISTS fines (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  fine_no          TEXT NOT NULL UNIQUE COLLATE NOCASE,
  fine_date        TEXT NOT NULL,
  driver_id        INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  vehicle_id       INTEGER REFERENCES vehicles(id) ON DELETE SET NULL,
  reason           TEXT NOT NULL,
  amount           REAL NOT NULL CHECK (amount > 0),
  recovered_amount REAL NOT NULL DEFAULT 0,
  run_id           INTEGER REFERENCES payroll_runs(id) ON DELETE SET NULL,
  status           TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','RECOVERED','WAIVED')),
  remarks          TEXT,
  created_by       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at       TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at       TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_fines_driver ON fines(driver_id, status);
CREATE INDEX IF NOT EXISTS idx_fines_date ON fines(fine_date);

CREATE TABLE IF NOT EXISTS fine_recoveries (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  fine_id       INTEGER NOT NULL REFERENCES fines(id) ON DELETE CASCADE,
  driver_id     INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  run_id        INTEGER REFERENCES payroll_runs(id) ON DELETE CASCADE,
  recovery_date TEXT NOT NULL,
  amount        REAL NOT NULL,
  source        TEXT NOT NULL DEFAULT 'PAYROLL',
  created_at    TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_fine_recovery_fine ON fine_recoveries(fine_id);
CREATE INDEX IF NOT EXISTS idx_fine_recovery_run ON fine_recoveries(run_id);

CREATE TABLE IF NOT EXISTS leaves (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  driver_id   INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  leave_type  TEXT NOT NULL CHECK (leave_type IN ('PAID','UNPAID','MEDICAL','EMERGENCY','HALF_DAY')),
  from_date   TEXT NOT NULL,
  to_date     TEXT NOT NULL,
  days        REAL NOT NULL DEFAULT 1,
  reason      TEXT,
  status      TEXT NOT NULL DEFAULT 'APPROVED' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  approved_at TEXT,
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_leaves_driver ON leaves(driver_id, from_date, to_date);
CREATE INDEX IF NOT EXISTS idx_leaves_dates ON leaves(from_date, to_date);

--------------------------------------------------------------------------------
-- Documents and transfers
--------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS driver_documents (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  driver_id   INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  doc_type    TEXT NOT NULL,
  doc_number  TEXT,
  issue_date  TEXT,
  expiry_date TEXT,
  file_path   TEXT,
  remarks     TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_docs_driver ON driver_documents(driver_id);
CREATE INDEX IF NOT EXISTS idx_docs_expiry ON driver_documents(expiry_date);

CREATE TABLE IF NOT EXISTS driver_transfers (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  driver_id      INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  from_branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,
  to_branch_id   INTEGER REFERENCES branches(id) ON DELETE SET NULL,
  transfer_date  TEXT NOT NULL,
  reason         TEXT,
  created_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at     TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_transfers_driver ON driver_transfers(driver_id, transfer_date);
CREATE INDEX IF NOT EXISTS idx_transfers_date ON driver_transfers(transfer_date);

--------------------------------------------------------------------------------
-- Payroll output
--------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payroll_runs (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  period_year   INTEGER NOT NULL,
  period_month  INTEGER NOT NULL CHECK (period_month BETWEEN 1 AND 12),
  branch_id     INTEGER REFERENCES branches(id) ON DELETE SET NULL,
  status        TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','FINALIZED','PAID')),
  total_net     REAL NOT NULL DEFAULT 0,
  total_drivers INTEGER NOT NULL DEFAULT 0,
  generated_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  generated_at  TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  finalized_at  TEXT,
  remarks       TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_runs_period
  ON payroll_runs(period_year, period_month, IFNULL(branch_id, 0));

CREATE TABLE IF NOT EXISTS payroll_items (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id            INTEGER NOT NULL REFERENCES payroll_runs(id) ON DELETE CASCADE,
  driver_id         INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  monthly_salary    REAL NOT NULL DEFAULT 0,
  per_day_salary    REAL NOT NULL DEFAULT 0,
  month_days        INTEGER NOT NULL DEFAULT 0,
  working_days      REAL NOT NULL DEFAULT 0,
  vehicle_days      REAL NOT NULL DEFAULT 0,
  paid_leave_days   REAL NOT NULL DEFAULT 0,
  unpaid_leave_days REAL NOT NULL DEFAULT 0,
  absent_days       REAL NOT NULL DEFAULT 0,
  salary_earned     REAL NOT NULL DEFAULT 0,
  other_deduction   REAL NOT NULL DEFAULT 0,
  advance_deduction REAL NOT NULL DEFAULT 0,
  fine_deduction    REAL NOT NULL DEFAULT 0,
  net_salary        REAL NOT NULL DEFAULT 0,
  remarks           TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_items_run_driver ON payroll_items(run_id, driver_id);
CREATE INDEX IF NOT EXISTS idx_items_driver ON payroll_items(driver_id);
`
  }
];

export function currentSchemaVersion(): number {
  return MIGRATIONS[MIGRATIONS.length - 1].version;
}

export function getAppliedVersion(db: SqliteDatabase): number {
  const table = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='schema_meta'")
    .get<{ name: string }>();
  if (!table) return 0;
  const row = db.prepare("SELECT value FROM schema_meta WHERE key='version'").get<{ value: string }>();
  return row ? Number(row.value) : 0;
}

export function runMigrations(db: SqliteDatabase): { from: number; to: number; applied: string[] } {
  const from = getAppliedVersion(db);
  const applied: string[] = [];

  db.transaction(() => {
    for (const migration of MIGRATIONS) {
      if (migration.version <= from) continue;
      db.exec(migration.sql);
      applied.push(`${migration.version}:${migration.name}`);
    }
    db.exec(
      `INSERT INTO schema_meta(key, value) VALUES ('version', '${currentSchemaVersion()}')
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    );
    db.exec(
      `INSERT INTO schema_meta(key, value) VALUES ('migrated_at', datetime('now','localtime'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    );
  });

  return { from, to: currentSchemaVersion(), applied };
}
