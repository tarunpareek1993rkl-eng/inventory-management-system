# Database Schema

SQLite, single file, encrypted. Schema version **1**, defined in
`src/main/db/schema.ts` and applied by forward-only migrations inside one
transaction.

Conventions used throughout:

* Dates are `TEXT` in `YYYY-MM-DD`; timestamps are `TEXT` in
  `YYYY-MM-DD HH:MM:SS`, always local time. String comparison is therefore also
  chronological comparison, which keeps range queries index-friendly.
* Money is `REAL`, rounded to two decimals by the service layer.
* Booleans are `INTEGER` 0/1.
* Every table has `created_at`; mutable tables also have `updated_at`.
* Foreign keys are enforced (`PRAGMA foreign_keys = ON`), with `ON DELETE
  CASCADE` for owned rows and `ON DELETE SET NULL` for references.

Pragmas applied on every connection: `journal_mode = WAL`,
`synchronous = NORMAL`, `temp_store = MEMORY`, `cache_size = -20000`.

---

## Table overview

| # | Table | Purpose |
|---|---|---|
| 1 | `schema_meta` | Schema version and last migration timestamp |
| 2 | `users` | Application accounts |
| 3 | `user_permissions` | Per-user permission overrides |
| 4 | `audit_logs` | Audit trail |
| 5 | `branches` | Depots / offices |
| 6 | `settings` | Key-value configuration |
| 7 | `sequences` | Document number counters |
| 8 | `drivers` | Driver master |
| 9 | `vehicles` | Vehicle master |
| 10 | `handovers` | Handover / takeover transactions |
| 11 | `allocations` | Periods a driver held a vehicle (drives attendance) |
| 12 | `advances` | Salary advances |
| 13 | `advance_recoveries` | Individual advance recoveries |
| 14 | `fines` | Fines and penalties |
| 15 | `fine_recoveries` | Individual fine recoveries |
| 16 | `leaves` | Leave register |
| 17 | `driver_documents` | Documents with expiry |
| 18 | `driver_transfers` | Branch transfer history |
| 19 | `payroll_runs` | One salary register per period/branch |
| 20 | `payroll_items` | One salary line per driver per run |

36 indexes support the target volumes (5 000 drivers, 2 000 vehicles, 20
branches, 10 years of history).

---

## 1. Security and configuration

### `users`

| Column | Type | Notes |
|---|---|---|
| `id` | INTEGER PK | |
| `username` | TEXT UNIQUE NOCASE | login name |
| `full_name` | TEXT NOT NULL | |
| `password_hash`, `password_salt` | TEXT | scrypt, N=16384 r=8 p=1, 64-byte key |
| `role` | TEXT CHECK | `ADMIN`, `HR`, `ACCOUNTS`, `OPERATIONS`, `READONLY` |
| `email` | TEXT | |
| `security_question` | TEXT | offline password recovery |
| `security_answer_hash`, `security_answer_salt` | TEXT | answer normalised (trim, lowercase, collapse spaces) before hashing |
| `is_active` | INTEGER | 0 blocks sign-in |
| `must_change_password` | INTEGER | forces the change screen |
| `failed_attempts` | INTEGER | reset on success |
| `locked_until` | TEXT | set after 5 failures, 15 minutes |
| `last_login_at` | TEXT | |

### `user_permissions`

`(user_id, permission)` primary key, `allowed` 0/1. Only rows that **differ**
from the role default are stored, so changing a role definition in a future
version does not leave stale grants.

### `audit_logs`

`user_id`, `username`, `action`, `entity`, `entity_id`, `details` (JSON text),
`created_at`. Indexed on `created_at DESC`, `user_id` and `(entity, entity_id)`.

### `branches`

`code` (unique, upper case), `name`, `address`, `city`, `state`, `phone`,
`is_active`. A branch that is referenced by drivers or vehicles cannot be
deleted - deactivate it instead.

### `settings`

Flat `key -> value` text pairs projected into a typed object by
`settingsService`. Keys in use:

```
company.name  company.address  company.city  company.state  company.phone
company.email company.gstin    company.logo
salary.basis  salary.paid_weekly_off  salary.weekly_off_day
salary.treat_unassigned_as_absent     salary.half_day_factor
salary.round_net_salary               salary.auto_deduct_advance
salary.auto_deduct_fine               salary.max_advance_percent
leave.paid_leave_per_month  leave.medical_leave_paid
leave.emergency_leave_paid  leave.carry_forward
backup.folder  backup.auto  backup.auto_days  backup.last_at
ui.theme
```

### `sequences`

| name | prefix | width | produces |
|---|---|---|---|
| `DRIVER` | `DRV` | 5 | `DRV00001` |
| `HANDOVER` | `HO` | 6 | `HO000001` |
| `ADVANCE` | `ADV` | 6 | `ADV000001` |
| `FINE` | `FIN` | 6 | `FIN000001` |

Allocated inside the same transaction as the row that uses the number, so a
failed insert never burns a number.

---

## 2. Masters

### `drivers`

`driver_code` (unique, from the `DRIVER` sequence, never edited or reused),
`name`, `father_name`, `dob`, `mobile`, `alternate_mobile`, `emergency_contact`,
`aadhaar_no` (12 digits, validated), `pan_no` (`ABCDE1234F`, validated),
`licence_no`, `licence_expiry`, `joining_date`, `leaving_date`, `branch_id`,
`department`, `category`, `blood_group`, `address`, `photo_path`,
`monthly_salary`, `per_day_salary`, `status`
(`ACTIVE|INACTIVE|SUSPENDED|RESIGNED|TERMINATED`), `remarks`.

Indexes: `name`, `mobile`, `licence_no`, `branch_id`, `status`,
`licence_expiry`.

Rules enforced by `driverService`:

* A blank per-day salary is derived as `monthly_salary / 30`.
* Changing `branch_id` writes a `driver_transfers` row automatically.
* Moving a driver out of `ACTIVE` closes their open allocation and clears them
  from the vehicle master.
* A driver that appears in `payroll_items` cannot be deleted.

### `vehicles`

`vehicle_no` (unique, upper case, spaces stripped), `vehicle_type`, `model`,
`owner_name`, `engine_no`, `chassis_no`, `insurance_expiry`, `fitness_expiry`,
`permit_expiry`, `puc_expiry`, `branch_id`, `current_driver_id`,
`current_driver_since`, `status` (`RUNNING|IDLE|WORKSHOP|SOLD|OFF_ROAD`),
`remarks`.

`current_driver_id` and `current_driver_since` are **denormalised** for fast
lists and are maintained exclusively by the handover service; `allocations`
remains the source of truth. A vehicle with handover history cannot be deleted.

---

## 3. Allocation model (the core)

### `handovers`

| Column | Notes |
|---|---|
| `txn_no` | unique, from the `HANDOVER` sequence |
| `txn_date`, `txn_time` | when the transaction was recorded |
| `vehicle_id` | required |
| `old_driver_id` | defaults to the vehicle's current driver |
| `new_driver_id` | `NULL` means "returned to the fleet" |
| `handover_date` | last day of the old driver |
| `takeover_date` | first day of the new driver |
| `branch_id`, `reason`, `remarks`, `created_by` | |

### `allocations`

| Column | Notes |
|---|---|
| `vehicle_id`, `driver_id` | the pair that held each other |
| `from_date` | inclusive |
| `to_date` | inclusive; `NULL` = still running |
| `branch_id` | branch at the time of allocation |
| `handover_id` | the transaction that opened the period |
| `close_handover_id` | the transaction that closed it |

Indexes: `(driver_id, from_date, to_date)`, `(vehicle_id, from_date, to_date)`,
`to_date` (for "currently running").

**Invariants** (enforced in `handoverService`):

1. A vehicle has at most one open allocation.
2. A driver has at most one open allocation.
3. Creating a handover closes the vehicle's open period on `handover_date`,
   closes the incoming driver's other period on `takeover_date - 1 day`, opens
   the new period on `takeover_date`, and updates the vehicle master.
4. A takeover date earlier than the start of the current allocation is rejected.
5. Only the newest transaction of a vehicle can be deleted, and never when
   payroll for that month or later is already finalised. Deleting removes the
   period it opened and re-opens the periods it closed.

Attendance for a month is these rows projected onto a day grid - nothing is
stored per day, so correcting a transaction corrects the whole month instantly.

---

## 4. Payroll inputs

### `advances`

`advance_no` (unique), `advance_date`, `driver_id`, `amount > 0`,
`recovery_type` (`FULL|INSTALLMENT`), `installment_amount`, `recovered_amount`,
`balance`, `status` (`OPEN|CLOSED|CANCELLED`), `remarks`, `created_by`.

### `advance_recoveries`

`advance_id`, `driver_id`, `run_id` (null for cash), `recovery_date`, `amount`,
`source` (`PAYROLL|MANUAL`). Every recovery is a row, which is what makes a
payroll regeneration reversible.

### `fines` / `fine_recoveries`

`fine_no` (unique), `fine_date`, `driver_id`, `vehicle_id` (defaults to the
vehicle held on that date), `reason`, `amount > 0`, `recovered_amount`,
`status` (`PENDING|RECOVERED|WAIVED`). Recoveries mirror the advance structure.

### `leaves`

`driver_id`, `leave_type` (`PAID|UNPAID|MEDICAL|EMERGENCY|HALF_DAY`),
`from_date`, `to_date`, `days`, `reason`, `status`
(`PENDING|APPROVED|REJECTED`), `approved_by`, `approved_at`. Overlapping leave
for the same driver is rejected. Only `APPROVED` leave affects attendance and
payroll.

### `driver_documents`

`driver_id`, `doc_type`, `doc_number`, `issue_date`, `expiry_date`, `file_path`,
`remarks`. Saving a `DRIVING_LICENCE` also updates the driver master, so the two
never diverge. Indexed on `expiry_date` for the alert queries.

### `driver_transfers`

`driver_id`, `from_branch_id`, `to_branch_id`, `transfer_date`, `reason`,
`created_by`.

---

## 5. Payroll output

### `payroll_runs`

`period_year`, `period_month` (1-12), `branch_id` (null = all branches),
`status` (`DRAFT|FINALIZED|PAID`), `total_net`, `total_drivers`, `generated_by`,
`generated_at`, `finalized_at`, `remarks`.

Unique index on `(period_year, period_month, IFNULL(branch_id, 0))` - one
register per period and branch.

### `payroll_items`

One row per driver per run:

| Column | Meaning |
|---|---|
| `monthly_salary`, `per_day_salary` | copied from the driver at generation time |
| `month_days` | days in the calendar month |
| `working_days` | payable days after unpaid deductions |
| `vehicle_days` | days with a vehicle allocated |
| `paid_leave_days`, `unpaid_leave_days` | after applying the leave rules |
| `absent_days` | days with neither vehicle nor leave |
| `salary_earned` | per the configured salary basis |
| `other_deduction`, `advance_deduction`, `fine_deduction` | |
| `net_salary` | earned - deductions, optionally rounded |
| `remarks` | e.g. "Part month (joining / leaving)" |

Unique index on `(run_id, driver_id)`.

### Salary calculation

```
service_days  = days of the month the driver was on the payroll
unpaid_days   = unpaid leave [+ days without a vehicle, if the rule is on]
payable_days  = service_days - unpaid_days

MONTHLY_FIXED : earned = monthly_salary * payable_days / month_days
PER_DAY       : earned = per_day_salary * payable_days
VEHICLE_DAYS  : earned = per_day_salary * (vehicle_days + paid_leave [+ paid weekly offs])

net = earned - advance_deduction - fine_deduction - other_deduction
```

Recoveries are applied oldest first and never push the net below zero; whatever
cannot be recovered this month stays outstanding for the next.

---

## 6. Encryption

The database is opened with `PRAGMA key`, using a 256-bit key generated on first
run and stored in `data/driver-erp.key`:

* Inside Electron the key is sealed with `safeStorage` (Windows DPAPI), so only
  the same Windows user on the same machine can read it back.
* Where `safeStorage` is unavailable the key is written in plain form with a
  `plain:` marker and the application reports encryption as inactive.

Backups copy the database **and** the key file together.
