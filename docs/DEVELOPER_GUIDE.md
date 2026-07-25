# Developer Guide

Architecture and conventions for anyone extending this application.

---

## 1. Process model

```
┌─────────────────────────── Electron ────────────────────────────┐
│                                                                  │
│  Main process (Node.js)                Renderer (Chromium)       │
│  ├── db/        encrypted SQLite       ├── pages/    18 screens  │
│  ├── services/  business logic         ├── components/ grid,     │
│  ├── ipc/       120 channels + RBAC    │      charts, dialogs    │
│  └── utils/     crypto, dates, paths   ├── api/  typed client    │
│           ▲                            └── context/ session,     │
│           │                                  settings, theme     │
│           └──── contextBridge (preload) ─────────┘               │
│                 contextIsolation: on, nodeIntegration: off       │
└──────────────────────────────────────────────────────────────────┘
```

* The renderer has **no** Node access. Its only capability is
  `window.erp.invoke(channel, payload)`.
* The signed-in session lives in main-process memory, so the renderer cannot
  escalate its own privileges by editing local storage.
* All SQL lives in `src/main/services`; the renderer never sees a query.

## 2. Folder structure

```
src/
├── main/
│   ├── index.ts               app bootstrap, window, native menu, shortcuts
│   ├── db/
│   │   ├── driver.ts          SQLite abstraction (encrypted + fallback)
│   │   ├── keystore.ts        key generation, DPAPI sealing
│   │   ├── schema.ts          DDL + forward-only migrations
│   │   ├── seed.ts            first-run defaults
│   │   └── index.ts           connection lifecycle, transactions, sequences
│   ├── services/              one file per domain (18 services)
│   ├── ipc/index.ts           channel table with permissions
│   └── utils/                 crypto, dates, errors, logger, paths, validate
├── preload/index.ts           contextBridge with channel allow-list
├── renderer/
│   ├── index.html             CSP: no remote origins
│   └── src/
│       ├── main.tsx           React root, AG Grid + Chart.js registration
│       ├── App.tsx            routing and permission guards
│       ├── api/client.ts      typed façade over invoke()
│       ├── context/           session, settings, branches, theme, toasts
│       ├── components/        Layout, DataGrid, Charts, ui primitives
│       ├── pages/             one file per screen
│       ├── utils/             format, hooks, exporters (Excel/PDF/print)
│       └── styles/index.css   design tokens, light/dark, print stylesheet
└── shared/                    types, constants and permissions used by both
```

`@shared/*` and `@/*` aliases are configured in `electron.vite.config.ts` and in
both tsconfigs.

## 3. Data layer

`src/main/db/driver.ts` wraps two drivers behind one interface:

| | Production | Fallback |
|---|---|---|
| Module | `better-sqlite3-multiple-ciphers` | `node:sqlite` |
| Encryption | yes (`PRAGMA key`) | no |
| Used when | the native module loads **and** a probe query succeeds | it does not |

The probe matters: requiring the JavaScript wrapper succeeds even when the
compiled binding for the current ABI is missing, so the module is only accepted
after opening an in-memory database with a key. The active driver is reported in
Settings &rarr; About and logged at start-up.

The wrapper normalises what SQLite cannot bind (booleans &rarr; 0/1, `undefined`
&rarr; `NULL`, `Date` &rarr; ISO string), converts `BigInt` results to numbers, and
implements savepoint-aware nested transactions so services can compose.

> **Binding rule.** SQLite rejects a named parameter that the statement does not
> use. When a `WHERE` clause is assembled conditionally, the value must be bound
> conditionally too - see `optionalParams()` in `report.service.ts`. Two bugs of
> exactly this kind were found by the tests; `tests/dashboard.test.js` now
> exercises every aggregate both with and without a branch filter.

## 4. Service conventions

```ts
export const somethingService = {
  list(query: ListQuery = {}): Paged<Row> { ... },
  get(id: number): Row { ... },
  create(actor: Actor, input: Partial<Entity>): Row { ... },
  update(actor: Actor, id: number, input: Partial<Entity>): Row { ... },
  remove(actor: Actor, id: number): void { ... }
};
```

* Read methods take no actor; write methods take it first and call
  `auditService.record(...)`.
* Validate with `utils/validate.ts` and throw `Errors.validation(...)` etc. Those
  messages are shown verbatim in the UI, so write them for the office, not for a
  developer.
* Multi-statement writes run inside `db.transaction(() => { ... })`.
* Row shapes keep the SQL column names (snake_case) all the way to the grid, so
  a column can never be silently lost in a mapping layer.

## 5. Adding a module end to end

1. **Schema** - append a migration object to `MIGRATIONS` in `db/schema.ts` with
   the next version number. Never edit an applied migration.
2. **Types** - add the row interface to `src/shared/types.ts`, and any enum to
   `src/shared/constants.ts`.
3. **Permissions** - add `resource.action` keys to `src/shared/permissions.ts`
   and include them in the role maps.
4. **Service** - create `src/main/services/<name>.service.ts`.
5. **IPC** - register channels in `src/main/ipc/index.ts` with their permissions;
   add the prefix to the preload allow-list.
6. **Client** - add typed wrappers in `src/renderer/src/api/client.ts`.
7. **Screen** - create `src/renderer/src/pages/<Name>Page.tsx`, add the route in
   `App.tsx` and the sidebar entry in `components/Layout.tsx`.
8. **Tests** - add a file under `tests/`.

## 6. Renderer conventions

* `useAsync(loader, deps)` handles loading, errors and out-of-order responses.
* `useForm(initial)` holds form state with a typed `setValue`.
* `useApp()` provides `session`, `can(permission)`, `settings`, `branches`,
  `theme`, `notify()` and `handleError()`.
* Guard *routes* with `<Guard permission="...">` and *controls* with
  `can('...')` - never rely on hiding a button alone, the channel checks again.
* Tables use the shared `<DataGrid>`, which supplies the AG Grid theme, Excel,
  PDF and print buttons from the rows currently displayed (after filtering and
  sorting).
* Charts use the wrappers in `components/Charts.tsx` so colours stay consistent.
* Styling is one stylesheet of CSS custom properties; dark mode swaps the tokens
  on `html[data-theme]`. There is no CSS-in-JS and no utility framework.

## 7. Exports and printing

* **Excel** - `utils/exporters.ts` builds a workbook with SheetJS (title block,
  header row, data, totals, frozen header) and hands base64 to `files:save`.
* **PDF** - pdf-lib draws a paginated table with the company name, report title,
  generated timestamp, totals row and page numbers. Standard PDF fonts are
  Latin-1, so text is sanitised (`₹` becomes `Rs.`) before drawing.
* **Print** - an off-screen iframe is filled with a self-contained HTML document
  and printed, which keeps the print stylesheet independent of the screen one.
  The salary slip and the driver history use their own layouts.

## 8. Testing

```bash
npm test
```

`scripts/run-tests.mjs` compiles `src/main` + `src/shared` with `tsc` into
`.tmp-test/`, then runs `node --test` against that output with a small
`Module._resolveFilename` hook for the `@shared/*` alias. The tests therefore
exercise the compiled code that ships, not a transpiler shim.

Each test file gets an isolated data root through `DRIVER_ERP_HOME`, so the
suite never touches a developer's real database.

| File | Covers |
|---|---|
| `tests/auth.test.js` | sign-in, lockout, password policy, security question, role resolution, last-administrator protection |
| `tests/fleet.test.js` | driver/vehicle validation, the four allocation invariants, attendance projection, leave on the sheet, reversal, transfers |
| `tests/payroll.test.js` | the three salary bases, advance limit, generation, regeneration reversal, finalise/lock, slip content, reports |
| `tests/dashboard.test.js` | dashboard cards and charts with and without a branch filter, expiry alerts, search, history, audit |

A manual end-to-end check is also worthwhile before a release: run the app,
sign in, create a handover, look at the attendance sheet, generate payroll and
print a salary slip.

## 9. Performance notes

* Target volumes: 5 000 drivers, 2 000 vehicles, 20 branches, 10 years of
  history. The indexes in `schema.ts` are chosen for those shapes.
* Attendance builds a month in one pass: two range queries plus an in-memory
  projection - no per-day rows and no N+1 queries.
* Grids receive the full filtered set and page client-side at 50 rows; list
  services accept `page_size` for server-side paging when a deployment grows
  beyond that.
* The renderer bundle is split into vendor chunks (React, AG Grid, Chart.js,
  export libraries, icons) so the first paint does not wait for the exporters.

## 10. Security notes

* Passwords and security answers: scrypt with a per-record 16-byte salt;
  comparison is constant time.
* The database key never leaves the main process and is sealed with DPAPI.
* `will-navigate` and `setWindowOpenHandler` block navigation away from the
  bundled files - the application cannot be steered to a remote origin.
* The renderer CSP allows `'self'`, `data:` and `blob:` only.
* Every state-changing channel writes an audit entry; audit rows can be purged
  by an administrator but not edited.
