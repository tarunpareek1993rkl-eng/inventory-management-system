# Installation Guide

For the person installing **Driver Payroll &amp; Fleet Management ERP** on office
computers.

---

## 1. System requirements

| | Minimum | Recommended |
|---|---|---|
| Operating system | Windows 10 64-bit (1809+) | Windows 11 64-bit |
| Processor | Dual core 2 GHz | Quad core |
| Memory | 4 GB | 8 GB |
| Free disk space | 600 MB + data | 2 GB |
| Display | 1366 x 768 | 1600 x 900 or higher |
| Internet | **Not required** | - |

No server, no database engine and no runtime need to be installed separately.

## 2. Install

1. Copy `Driver Payroll & Fleet Management ERP-Setup-1.0.0-x64.exe` to the computer.
2. Double-click it. If Windows SmartScreen appears (unsigned build), choose
   **More info &rarr; Run anyway**.
3. Accept the licence, choose the installation folder, and finish.
4. Desktop and Start-menu shortcuts named **Driver Payroll ERP** are created.

**Portable version:** run
`Driver Payroll & Fleet Management ERP-Portable-1.0.0.exe` directly - nothing is
installed, but data is still stored in the per-user data folder described below.

## 3. First run

1. Start the application.
2. Sign in with the built-in administrator:

   | Username | Password |
   |---|---|
   | `admin` | `Admin@123` |

3. You are **required** to set a new password before the application opens.
4. Go to **My profile** and set a security question - it is the only offline way
   to recover the account without another administrator.
5. Go to **Settings** and complete, in this order:
   * **Company** - name, address, phone, GSTIN, logo (used on every printout),
     backup folder.
   * **Branches** - one entry per depot or office.
   * **Salary rules** - salary basis, weekly off, deduction behaviour, advance limit.
   * **Leave rules** - paid leave per month, whether medical/emergency leave is paid.
   * **Users** - one account per person, with the smallest suitable role.

## 4. Where the data lives

Everything the application writes is under one folder:

```
C:\Users\<windows-user>\AppData\Roaming\driver-payroll-fleet-erp\
├── data\
│   ├── driver-erp.db        the encrypted database
│   └── driver-erp.key       the encryption key (protected by Windows DPAPI)
├── files\
│   ├── photos\              driver photographs
│   └── documents\           scanned documents
├── backups\                 automatic and manual backups
└── logs\                    application log, one file per day
```

Open it any time from **Settings &rarr; About &rarr; Open data folder**.

> **Keep `driver-erp.db` and `driver-erp.key` together.** The key is sealed to the
> Windows user account that created it. A database copied without its key file
> cannot be opened.

## 5. Backups

* An automatic backup runs at start-up (default: at most one per day). Configure
  it under **Settings &rarr; Company &rarr; Backup**.
* Manual backup: **Backup &amp; Restore &rarr; Backup now**.
* Point the backup folder at a second physical drive, a NAS share or a USB disk.
* The twenty most recent automatic backups are kept; older ones are removed.

**Restore:** *Backup &amp; Restore &rarr; Restore from file*, or pick a listed
backup. The current database is preserved as `driver-erp.db.before-restore`
first, so a restore can itself be undone.

## 6. Multi-user use

The application is a single-seat desktop program: one signed-in user per running
copy, one database file per computer. Two common deployments:

* **One office computer** (typical) - accounts, HR and operations sign in with
  their own user accounts on the same machine.
* **Several computers** - install on each, and treat one machine as the master.
  Copy the database (with its key) when you need the others in sync. The
  application does not merge changes made on two machines independently.

## 7. Moving to another computer

1. On the old PC: **Backup &amp; Restore &rarr; Backup now**.
2. Copy both files - `driver-erp-backup-<date>.db` and the matching
   `driver-erp-backup-<date>.db.key`.
3. Install the application on the new PC and sign in once so the folders exist.
4. **Backup &amp; Restore &rarr; Restore from file**, select the `.db` file. The
   key file next to it is restored automatically.
5. Copy the `files\` folder across as well if you use photographs and scans.

## 8. Uninstalling

Windows Settings &rarr; Apps &rarr; **Driver Payroll &amp; Fleet Management ERP**
&rarr; Uninstall.

The data folder is **not** removed, so re-installing keeps all data. To remove
the data as well, delete
`C:\Users\<windows-user>\AppData\Roaming\driver-payroll-fleet-erp` after taking a
backup you are happy to keep.

## 9. Troubleshooting

| Symptom | What to do |
|---|---|
| "Unable to start - could not open its database" | Read the path in the message. Restore the latest backup, or check that the folder is writable and not synced by a cloud client while the app is running. |
| "The database key file could not be decrypted on this Windows account" | The database was created by a different Windows user. Sign in as that user, or restore a backup together with its `.key` file. |
| Settings &rarr; About shows *Encryption: NOT ACTIVE* | The build was packaged without the compiled native module. Re-install from a correctly built installer (see BUILD_INSTRUCTIONS.md). |
| The application is slow to open a big grid | Use the branch/date filters at the top of the screen; grids page 50 rows at a time. |
| A user is locked out | Five failed sign-ins lock an account for 15 minutes. An administrator can clear it immediately: **Settings &rarr; Users &rarr; Unlock**. |
| Forgotten administrator password | Use *Forgot password?* on the sign-in screen and answer the security question. If no question was set and no other administrator exists, restore a backup taken before the password was changed. |
| Printing produces a blank page | Check that a printer is installed in Windows; the application prints through the standard Windows print dialog. |
