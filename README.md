# Driver Payroll &amp; Fleet Management ERP

A complete **offline** desktop ERP for transport and logistics companies: driver
master, vehicle master, vehicle handover/takeover, automatic attendance, payroll
with salary slips, advances, fines, leave, documents, history, reports, backup
and an audit trail.

* **No internet. No cloud. No server.** Everything lives in one encrypted SQLite
  file on the local computer.
* **Windows 10 / 11 desktop application**, installable as an EXE (NSIS installer
  and a portable build).
* Attendance is **never typed in** - it is projected from the handover/takeover
  register and each cell shows the **vehicle number** the driver held that day.

| | |
|---|---|
| Stack | Electron 43, React 19, TypeScript 5.9, Node.js (main process) |
| Database | SQLite (encrypted, SQLCipher-compatible via `better-sqlite3-multiple-ciphers`) |
| Tables | AG Grid Community 36 |
| Charts | Chart.js 4 |
| PDF | pdf-lib |
| Excel | SheetJS (`xlsx`) |
| Icons | Lucide |
| Packaging | electron-builder (NSIS + portable) |

---

## Quick start (development)

```bash
npm install          # installs dependencies and rebuilds the native SQLite module
npm run dev          # launches the app with hot reload
```

First sign-in: **admin / Admin@123** - the application forces a password change
immediately.

```bash
npm run typecheck    # main + renderer type checking
npm test             # 36 unit tests over the compiled main process
npm run build        # typecheck + production bundles into out/
npm run build:win    # Windows installer + portable EXE into release/
```

## Documentation

| Document | Contents |
|---|---|
| [docs/INSTALLATION_GUIDE.md](docs/INSTALLATION_GUIDE.md) | Installing the EXE, first run, data locations, moving to another PC |
| [docs/USER_MANUAL.md](docs/USER_MANUAL.md) | Day-to-day use of every screen, month-end payroll routine |
| [docs/BUILD_INSTRUCTIONS.md](docs/BUILD_INSTRUCTIONS.md) | Prerequisites and the exact steps to produce the Windows installer |
| [docs/DEVELOPER_GUIDE.md](docs/DEVELOPER_GUIDE.md) | Architecture, folder structure, how to add a module, testing |
| [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) | Every table, column, index and business rule |
| [docs/ER_DIAGRAM.md](docs/ER_DIAGRAM.md) | Entity relationship diagram and the allocation model |
| [docs/IPC_API.md](docs/IPC_API.md) | All 120 IPC channels, payloads, results and required permissions |

> `docs/API_DOCUMENTATION.md` is a leftover from an unrelated HTTP project that
> existed in this repository before; the API reference for **this** application
> is `docs/IPC_API.md`.

## What the application does

### Masters
* **Drivers** - auto-generated driver ID, personal details, Aadhaar/PAN with
  validation, licence and expiry, joining/leaving, branch, department, category,
  blood group, address, photograph, monthly and per-day salary, status, remarks.
* **Vehicles** - number, type, model, owner, engine/chassis, insurance, fitness,
  permit and PUC expiry, branch, current driver (maintained automatically),
  status and remarks.

### Operations
* **Handover / takeover** - one transaction per change of vehicle. Saving it
  closes the running allocation, releases any other vehicle the incoming driver
  held, opens the new allocation and updates the vehicle master. History is kept
  forever; only the newest transaction of a vehicle can be reversed, and never
  after payroll for that period is finalised.
* **Attendance** - a month-by-day matrix built from those allocations. Cells hold
  vehicle numbers, blanks mean "no vehicle", approved leave shows the leave type.
* **Driver transfers** between branches, with full history.

### Payroll
* Monthly salary or per-day rate, working days, vehicle-assigned days, paid and
  unpaid leave, salary earned, advance deduction, fine deduction, net salary.
* Draft &rarr; finalised &rarr; paid lifecycle. Regenerating or deleting a draft
  reverses every advance and fine recovery it made, so balances stay correct.
* Salary register, salary slip on screen, printed and exported to PDF.

### Compliance and management
* Advances (full or instalment recovery, manual cash recovery, advance limit).
* Fines with partial recovery and waiver.
* Leave: paid, unpaid, medical, emergency, half day - all feeding payroll.
* Document register with expiry alerts and a missing-document checklist.
* 14 reports, each exportable to Excel and PDF and printable on letterhead.
* Dashboard: 12 cards and 6 charts, with expiry alerts and recent handovers.
* Backup, restore and database repair; audit log of every change.

### Security
* Local accounts with scrypt-hashed passwords, lockout after five failed
  attempts, forced password change, and password recovery via a security
  question - all offline.
* Five roles (Administrator, HR, Accounts, Operations, Read Only) plus per-user
  permission overrides across 49 permissions.
* Encrypted database; the key is sealed with Windows DPAPI through Electron's
  `safeStorage`.

## Licence

See [build/license.txt](build/license.txt). Third-party components remain under
their own licences.
