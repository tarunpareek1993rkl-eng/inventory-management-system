# API Documentation (IPC)

This application has no HTTP server. Its API is the **Electron IPC surface**
between the renderer and the main process: 120 channels, registered in
`src/main/ipc/index.ts` and consumed through the typed client in
`src/renderer/src/api/client.ts`.

---

## 1. Transport

The preload script (`src/preload/index.ts`) exposes exactly three members on
`window.erp`, with `contextIsolation` on and `nodeIntegration` off:

```ts
window.erp.invoke<T>(channel: string, payload?: unknown): Promise<ApiResult<T>>
window.erp.on(channel: string, listener: (payload: unknown) => void): () => void
window.erp.platform / window.erp.versions
```

`invoke` rejects any channel whose prefix is not in the allow-list; `on` accepts
only the four event channels pushed by the native menu
(`app:navigate`, `app:shortcut`, `app:print`, `app:session-expired`).

## 2. Result envelope

Every channel resolves - it never throws across the boundary:

```ts
type ApiResult<T> = { ok: true; data: T }
                  | { ok: false; code: string; error: string };
```

The typed client unwraps it and throws `ApiError` with the same `code`, so
screens can branch on the code rather than the message.

| Code | Meaning | Typical cause |
|---|---|---|
| `VALIDATION` | The payload is not acceptable | missing field, bad PAN, bad date |
| `UNAUTHORIZED` | No signed-in session | calling before sign-in |
| `FORBIDDEN` | Session lacks the permission | role restriction |
| `NOT_FOUND` | Record does not exist | stale id |
| `DUPLICATE` | Unique constraint | vehicle number already used |
| `CONFLICT` | Business rule refusal | deleting a driver that has payroll |
| `INTERNAL` | Unexpected error | logged with a stack trace |

## 3. Authorisation

Each channel declares the permission it requires. The gateway:

1. resolves the signed-in user **from main-process memory** (the renderer cannot
   influence it);
2. rejects with `UNAUTHORIZED` when there is no session, unless the channel is
   marked public (`app:info`, `db:status`, `auth:login`, `auth:logout`,
   `auth:session`, `auth:security-question`, `auth:reset-password`);
3. rejects with `FORBIDDEN` when the effective permission set does not contain
   the declared permission;
4. converts thrown `AppError`s into the failure envelope and writes an audit
   entry for state-changing calls.

Permissions are `resource.action` strings; the effective set is the role default
plus per-user grants minus per-user revocations (`src/shared/permissions.ts`).

## 4. Common payload shapes

```ts
interface ListQuery {
  search?: string;
  branch_id?: number | null;
  status?: string | null;
  category?: string | null;      // also used for doc_type / leave_type / vehicle_type
  from_date?: string | null;     // YYYY-MM-DD
  to_date?: string | null;
  driver_id?: number | null;
  vehicle_id?: number | null;
  page?: number;                 // 1-based
  page_size?: number;            // 0 or absent = every row
  sort_by?: string;
  sort_dir?: 'asc' | 'desc';
  include_inactive?: boolean;
}

interface Paged<T> { rows: T[]; total: number; page: number; page_size: number; }
```

---

## 5. Channel reference

### Application

| Channel | Permission | Payload | Returns |
|---|---|---|---|
| `app:info` | public | - | product, versions, platform, database status |
| `db:status` | public | - | `{ file, driver, encrypted, os_protected_key, schema_version }` |

### Authentication

| Channel | Permission | Payload | Returns |
|---|---|---|---|
| `auth:login` | public | `{ username, password }` | `Session` |
| `auth:logout` | public | - | `null` |
| `auth:session` | public | - | `Session \| null` |
| `auth:security-question` | public | `{ username }` | `{ username, question }` |
| `auth:reset-password` | public | `{ username, answer, password }` | `null` |
| `auth:change-password` | session | `{ current, next }` | `Session` |
| `auth:set-security` | session | `{ question, answer }` | `Session` |
| `auth:me` | session | - | `AppUser` |

`Session` is `{ user: AppUser, permissions: Permission[] }`.

Sign-in rules: five failed attempts lock the account for 15 minutes; a password
must be at least 8 characters with a letter and a digit; `must_change_password`
forces the change screen before any other screen is reachable.

### Users and permissions

| Channel | Permission | Payload |
|---|---|---|
| `users:list` | `users.view` | - |
| `users:get` | `users.view` | `{ id }` |
| `users:create` | `users.create` | `{ username, full_name, password, role, email?, security_question?, security_answer?, is_active?, must_change_password? }` |
| `users:update` | `users.edit` | `{ id, data: { full_name?, role?, email?, is_active? } }` |
| `users:delete` | `users.delete` | `{ id }` |
| `users:reset-password` | `users.edit` | `{ id, password }` |
| `users:unlock` | `users.edit` | `{ id }` |
| `users:permissions` | `users.view` | `{ id }` &rarr; `{ role, role_defaults, overrides, effective }` |
| `users:set-permissions` | `users.edit` | `{ id, permissions: string[] }` |

The last active administrator can neither be demoted, deactivated nor deleted.

### Branches

| Channel | Permission | Payload |
|---|---|---|
| `branches:list` | session | `{ include_inactive? }` |
| `branches:create` | `settings.edit` | `Branch` fields |
| `branches:update` | `settings.edit` | `{ id, data }` |
| `branches:delete` | `settings.edit` | `{ id }` - refused when in use |

### Drivers

| Channel | Permission | Payload | Returns |
|---|---|---|---|
| `drivers:list` | `drivers.view` | `ListQuery` | `Paged<DriverRow>` (includes `branch_name`, `current_vehicle`) |
| `drivers:options` | `drivers.view` | `{ branch_id? }` | id/code/name for dropdowns |
| `drivers:get` | `drivers.view` | `{ id }` | `DriverRow` |
| `drivers:create` | `drivers.create` | driver fields | `DriverRow` with the generated `driver_code` |
| `drivers:update` | `drivers.edit` | `{ id, data }` | `DriverRow` |
| `drivers:delete` | `drivers.delete` | `{ id }` | refused when payroll exists |
| `drivers:transfer` | `transfers.create` | `{ driver_id, to_branch_id, transfer_date?, reason? }` | `DriverTransferRow` |
| `drivers:transfers` | `transfers.view` | `ListQuery` | `Paged<DriverTransferRow>` |
| `drivers:photo-save` | `drivers.edit` | `{ id, name, data }` (base64) | stored path |
| `drivers:photo-get` | `drivers.view` | `{ id }` | data URL or `null` |

Validation: mobile format, Aadhaar 12 digits, PAN `ABCDE1234F`, leaving date not
before joining date. A blank per-day salary is derived from the monthly salary.

### Vehicles

| Channel | Permission | Payload |
|---|---|---|
| `vehicles:list` | `vehicles.view` | `ListQuery` (`category` filters the type) |
| `vehicles:options` | `vehicles.view` | `{ branch_id? }` |
| `vehicles:get` | `vehicles.view` | `{ id }` |
| `vehicles:create` | `vehicles.create` | vehicle fields |
| `vehicles:update` | `vehicles.edit` | `{ id, data }` |
| `vehicles:delete` | `vehicles.delete` | `{ id }` - refused when handover history exists |
| `vehicles:without-driver` | `vehicles.view` | `{ branch_id? }` |

### Handover / takeover

| Channel | Permission | Payload |
|---|---|---|
| `handover:list` | `handover.view` | `ListQuery` |
| `handover:get` | `handover.view` | `{ id }` |
| `handover:create` | `handover.create` | `{ vehicle_id, new_driver_id?, txn_date?, txn_time?, handover_date?, takeover_date?, branch_id?, reason?, remarks? }` |
| `handover:delete` | `handover.delete` | `{ id }` |
| `handover:allocations` | `handover.view` | `ListQuery` + `status: 'OPEN' \| 'CLOSED'` |

`handover:create` is the only way a vehicle changes hands. It closes the running
allocation, releases any other vehicle held by the incoming driver, opens the new
allocation and updates the vehicle master - in one transaction.
`new_driver_id: null` returns the vehicle to the fleet.

`handover:delete` refuses unless the transaction is the newest for that vehicle,
and refuses when payroll for that period is already finalised.

### Attendance

| Channel | Permission | Payload | Returns |
|---|---|---|---|
| `attendance:sheet` | `attendance.view` | `{ year, month, branch_id?, driver_id?, search?, include_inactive? }` | `AttendanceSheet` |

```ts
interface AttendanceSheet {
  year: number; month: number; days: number;
  rows: {
    driver_id: number; driver_code: string; driver_name: string; branch_name: string | null;
    cells: { day: number; vehicle_no: string | null; leave_type: LeaveType | null }[];
    vehicle_days: number; leave_days: number; blank_days: number;
  }[];
}
```

There is no write channel: attendance is derived, never entered.

### Payroll

| Channel | Permission | Payload |
|---|---|---|
| `payroll:runs` | `payroll.view` | `ListQuery` |
| `payroll:run` | `payroll.view` | `{ id }` |
| `payroll:find-run` | `payroll.view` | `{ year, month, branch_id? }` |
| `payroll:items` | `payroll.view` | `{ run_id, query? }` |
| `payroll:generate` | `payroll.generate` | `{ year, month, branch_id?, regenerate? }` &rarr; `{ run, drivers }` |
| `payroll:finalize` | `payroll.finalize` | `{ id }` |
| `payroll:paid` | `payroll.finalize` | `{ id }` |
| `payroll:reopen` | `payroll.finalize` | `{ id }` |
| `payroll:delete` | `payroll.delete` | `{ id }` - draft only |
| `payroll:slip` | `payroll.view` | `{ run_id, driver_id }` &rarr; slip with deduction detail |
| `payroll:branch-summary` | `payroll.view` | `{ year, month }` |

Generating recovers open advances (instalment or full) and pending fines, oldest
first, never below a zero net. Regenerating or deleting a draft reverses those
recoveries first, so balances never double-count. Future periods are refused.

### Advances

| Channel | Permission | Payload |
|---|---|---|
| `advances:list` / `advances:get` | `advances.view` | `ListQuery` / `{ id }` |
| `advances:create` | `advances.create` | `{ driver_id, amount, advance_date?, recovery_type, installment_amount?, remarks? }` |
| `advances:update` | `advances.edit` | `{ id, data }` - only before any recovery |
| `advances:delete` | `advances.delete` | `{ id }` - only before any recovery |
| `advances:cancel` | `advances.edit` | `{ id, reason? }` |
| `advances:recovery` | `advances.edit` | `{ id, amount, date? }` - cash repayment |
| `advances:recoveries` | `advances.view` | `{ id }` |
| `advances:open-for` | `advances.view` | `{ driver_id }` |

The advance limit (`salary.max_advance_percent`) is checked against the driver's
total outstanding at creation time.

### Fines

| Channel | Permission | Payload |
|---|---|---|
| `fines:list` / `fines:get` | `fines.view` | `ListQuery` / `{ id }` |
| `fines:create` | `fines.create` | `{ driver_id, amount, reason, fine_date?, vehicle_id?, remarks? }` |
| `fines:update` | `fines.edit` | `{ id, data }` - only before recovery |
| `fines:delete` | `fines.delete` | `{ id }` - only before recovery |
| `fines:waive` | `fines.edit` | `{ id, reason? }` |
| `fines:pending-for` | `fines.view` | `{ driver_id }` |

A missing `vehicle_id` defaults to the vehicle the driver held on the fine date.

### Leave

| Channel | Permission | Payload |
|---|---|---|
| `leaves:list` / `leaves:get` | `leaves.view` | `ListQuery` (`category` = leave type) |
| `leaves:create` | `leaves.create` | `{ driver_id, leave_type, from_date, to_date, reason?, status? }` |
| `leaves:update` | `leaves.edit` | `{ id, data }` |
| `leaves:delete` | `leaves.delete` | `{ id }` |
| `leaves:status` | `leaves.edit` | `{ id, status: 'APPROVED' \| 'REJECTED' \| 'PENDING' }` |
| `leaves:summary` | `leaves.view` | `{ from, to, branch_id? }` |

Overlapping leave for one driver is rejected. `HALF_DAY` collapses to a single
date and counts as the configured half-day factor.

### Documents

| Channel | Permission | Payload |
|---|---|---|
| `documents:list` / `documents:get` | `documents.view` | `ListQuery` (`status`: `EXPIRING` / `EXPIRED`) |
| `documents:create` | `documents.create` | `{ driver_id, doc_type, doc_number?, issue_date?, expiry_date?, remarks? }` |
| `documents:update` | `documents.edit` | `{ id, data }` |
| `documents:delete` | `documents.delete` | `{ id }` |
| `documents:attach` | `documents.edit` | `{ id, name, data? (base64), path? }` |
| `documents:alerts` | `documents.view` | `{ days?, branch_id? }` - driver documents, licences and vehicle papers |
| `documents:missing` | `documents.view` | `{ branch_id? }` |

### History, search, reports, dashboard

| Channel | Permission | Payload |
|---|---|---|
| `history:driver` | `history.view` | `{ id }` - allocations, handovers, transfers, advances, fines, leave, documents, salary |
| `history:vehicle` | `history.view` | `{ id }` - allocations, handovers, fines |
| `search:global` | session | `{ term, limit? }` - drivers and vehicles, ranked |
| `reports:list` | `reports.view` | - |
| `reports:run` | `reports.view` | `ReportParams` &rarr; `ReportResult` |
| `dashboard:stats` | `dashboard.view` | `{ branch_id? }` |
| `dashboard:charts` | `dashboard.view` | `{ branch_id? }` |
| `dashboard:alerts` | `dashboard.view` | `{ branch_id? }` |
| `dashboard:recent` | `dashboard.view` | - |
| `dashboard:drivers-idle` | `dashboard.view` | `{ branch_id? }` |
| `dashboard:vehicles-idle` | `dashboard.view` | `{ branch_id? }` |

`ReportResult` is the same envelope for all 14 reports, which is why one grid,
one Excel exporter, one PDF exporter and one print layout serve them all:

```ts
interface ReportResult {
  key: ReportKey; title: string; subtitle: string; generated_at: string;
  columns: { key: string; title: string; width?: number;
             align?: 'left'|'right'|'center';
             type?: 'text'|'number'|'currency'|'date' }[];
  rows: Record<string, unknown>[];
  totals?: Record<string, number>;
}
```

Report keys: `driver_register`, `vehicle_register`, `salary_register`,
`attendance_register`, `branch_salary`, `driver_history`, `vehicle_history`,
`vehicle_allocation`, `driver_transfer`, `leave_report`, `advance_report`,
`fine_report`, `payroll_report`, `document_register`.

### Settings, backup, audit, files

| Channel | Permission | Payload |
|---|---|---|
| `settings:get` | `settings.view` | - |
| `settings:save` | `settings.edit` | partial `AppSettings` |
| `settings:logo-save` | `settings.edit` | `{ name, data }` (base64) |
| `settings:logo-get` | session | - &rarr; data URL |
| `backup:list` / `backup:folder` | `backup.run` | - |
| `backup:create` | `backup.run` | `{ path? }` |
| `backup:restore` | `backup.restore` | `{ path }` |
| `backup:repair` | `backup.restore` | - &rarr; `{ integrity, foreign_keys, freed_bytes }` |
| `backup:delete` | `backup.restore` | `{ path }` |
| `audit:list` | `audit.view` | `ListQuery` |
| `audit:purge` | `audit.view` | `{ days }` |
| `files:save` | session | `{ defaultName, data, encoding?, filters?, openAfterSave? }` |
| `files:pick` | session | `{ filters? }` &rarr; `{ picked, name, path, data }` |
| `files:pick-folder` | session | `{ path? }` |
| `files:pick-backup` | `backup.restore` | - |
| `files:open` / `files:show` | session | `{ path }` |
| `files:data-url` | session | `{ path }` |
| `files:open-data-folder` | session | - |
| `files:confirm` | session | `{ message, detail? }` |

Excel workbooks and PDFs are generated **in the renderer** and handed to
`files:save` as base64; the main process then shows the native save dialog.
Nothing is written to disk without the user choosing a location.

## 6. Example

```ts
import { api, ApiError } from '@/api/client';

try {
  const { run, drivers } = await api.payroll.generate({ year: 2026, month: 6 });
  console.log(`${drivers} drivers, net ${run.total_net}`);
} catch (error) {
  if (error instanceof ApiError && error.code === 'CONFLICT') {
    // a draft already exists - offer "Regenerate"
    await api.payroll.generate({ year: 2026, month: 6, regenerate: true });
  } else {
    throw error;
  }
}
```

## 7. Adding a channel

1. Implement the behaviour in a service under `src/main/services/`, taking
   `actor: Actor` as the first argument and writing an audit entry.
2. Register the channel in `src/main/ipc/index.ts` with its permission.
3. Add the prefix to the preload allow-list if it is a new module.
4. Add a typed wrapper in `src/renderer/src/api/client.ts`.
5. Cover the service in `tests/`.
