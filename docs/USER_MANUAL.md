# User Manual

**Driver Payroll &amp; Fleet Management ERP** - for HR, Accounts, the Fleet
department, Operations and Management.

---

## Contents

1. [Signing in](#1-signing-in)
2. [Getting around](#2-getting-around)
3. [Dashboard](#3-dashboard)
4. [Drivers](#4-drivers)
5. [Vehicles](#5-vehicles)
6. [Handover / takeover](#6-handover--takeover)
7. [Attendance](#7-attendance)
8. [Advances](#8-advances)
9. [Fines](#9-fines)
10. [Leave](#10-leave)
11. [Documents](#11-documents)
12. [Driver transfers](#12-driver-transfers)
13. [Payroll](#13-payroll)
14. [History](#14-history)
15. [Reports](#15-reports)
16. [Settings](#16-settings)
17. [Backup and restore](#17-backup-and-restore)
18. [Audit log](#18-audit-log)
19. [Month-end routine](#19-month-end-routine)
20. [Keyboard shortcuts](#20-keyboard-shortcuts)

---

## 1. Signing in

Use the username and password issued by your administrator. The first sign-in of
a new or reset account always asks for a new password (at least 8 characters,
with a letter and a number).

**Forgot your password?** Select *Forgot password?*, type your username, answer
your security question and set a new password. Set that question first under
**My profile** - without it only an administrator can help you.

Five wrong passwords lock the account for 15 minutes; an administrator can clear
the lock immediately.

## 2. Getting around

* The **sidebar** groups screens as Overview, Masters, Operations, Payroll,
  Compliance and System. You only see what your role allows.
* The **search box** (or `Ctrl+K`) finds a driver by name, driver ID, mobile,
  licence or Aadhaar, and a vehicle by number, engine or chassis. Choosing a
  result opens its history.
* The **sun/moon button** switches light and dark mode (`Ctrl+D`).
* Every table has **Excel**, **PDF** and **Print** buttons that export exactly
  what you are looking at, after your filtering and sorting.

## 3. Dashboard

Twelve cards - total, active and inactive drivers, vehicles running and idle,
drivers without a vehicle, vehicles without a driver, monthly salary, advance
outstanding, fines pending, branches and expiring documents. Click a card to jump
to the underlying list.

Six charts: salary trend (12 months), attendance trend (vehicle days), vehicle
allocation, vehicle utilisation by type, driver transfers and branch statistics.
Below them: document and fitness alerts for the next 45 days, and the most recent
handovers. The branch selector filters everything on the screen.

## 4. Drivers

**New driver** opens the full form. The **Driver ID is generated automatically**
(DRV00001, DRV00002, ...) and never changes.

* *Personal* - name, father name, date of birth, blood group, photograph.
* *Contact* - mobile, alternate number, emergency contact, address.
* *Identity* - Aadhaar (12 digits), PAN (`ABCDE1234F`), licence number and
  expiry. Wrong formats are refused with an explanation.
* *Employment* - joining date, leaving date, branch, department, category,
  status.
* *Salary* - monthly salary; the per-day rate fills in as monthly / 30 unless
  you type your own.

Filter the list by branch, status or category, or search by any identifier. The
**Vehicle** column shows what the driver holds right now.

Setting a driver to Resigned, Terminated, Inactive or Suspended automatically
releases their vehicle. A driver who already appears in a generated payroll
cannot be deleted - change the status instead, which keeps the history intact.

## 5. Vehicles

Vehicle number, type, model, owner, engine and chassis, the four statutory
expiry dates (insurance, fitness, permit, PUC), branch and status. Expiry dates
are colour-coded: green (more than 30 days), amber (within 30 days), red
(expired).

The **current driver is read-only here** - it is maintained from the handover
screen so that history is never bypassed. Marking a vehicle Sold or Off Road
releases its driver.

## 6. Handover / takeover

This is the most important screen in the system: every change of vehicle is one
transaction.

1. **New transaction**.
2. Choose the **vehicle** - the current holder appears automatically as the old
   driver, and the branch is filled from the vehicle.
3. Choose the **new driver**, or tick *Return vehicle to fleet* when nobody takes
   it over (workshop, idle, driver on leave).
4. Set the dates:
   * **Handover date** - the last day of the old driver.
   * **Takeover date** - the first day of the new driver.
5. Pick a **reason** and add remarks, then save.

Saving does all of this in one step:

* closes the vehicle's running allocation on the handover date;
* closes any other vehicle the incoming driver was holding;
* opens the new allocation from the takeover date;
* updates the current driver on the vehicle master;
* makes the change visible on the attendance sheet immediately.

The **Allocation periods** tab lists every period, open or closed, with its day
count.

A transaction can be reversed only if it is the newest one for that vehicle, and
never once payroll for that period has been finalised. Reversing removes the
period it opened and re-opens the one it closed.

## 7. Attendance

A grid of drivers by day for the chosen month.

* A cell shows the **vehicle number** the driver held that day.
* A **blank** cell means no vehicle was allocated.
* Approved leave shows the leave type instead.
* The right-hand columns total vehicle days, leave days and days without a
  vehicle.

**There is no data entry here, by design.** If a day is wrong, correct the
handover transaction behind it; the sheet follows. That is what makes the salary
sheet defensible when a driver disputes it.

Use *Regenerate* to re-read the allocation register, and Excel / PDF / Print for
the register itself.

## 8. Advances

Record a salary advance against a driver:

* **Recovery type** *Full* - the whole amount is deducted from the next salary.
* **Recovery type** *Instalment* - a fixed amount is deducted each month until
  the balance is clear.

The advance limit configured in Settings (a percentage of the monthly salary) is
checked against everything the driver already owes.

* **Cash repayment** - use the rupee button to record money received outside
  payroll; the running balance and the recovery history update.
* **Cancel** stops further recovery of the outstanding balance.
* An advance can be edited or deleted only before its first recovery.

## 9. Fines

Challans, penalties and damage recovery. The vehicle defaults to the one the
driver held on that date. Pending fines are recovered by the next payroll run,
partially if the salary cannot absorb the whole amount. **Waive** clears the
balance without recovering it.

## 10. Leave

Five types: Paid, Unpaid, Medical, Emergency and Half Day. Overlapping leave for
the same driver is refused.

Only **approved** leave affects attendance and payroll. How each type is treated
comes from **Settings &rarr; Leave rules**:

* paid leave beyond the monthly allowance becomes unpaid;
* medical and emergency leave are paid or unpaid per the rules;
* half day deducts the configured half-day factor (0.5 by default).

## 11. Documents

Three tabs:

* **Document register** - licence, Aadhaar, PAN, medical, police verification,
  bank passbook and other documents, with number, issue date, expiry and an
  optional scanned copy. Scans are copied into the application data folder and
  are therefore included in backups. Saving a licence also updates the driver
  master.
* **Expiry alerts** - everything expiring in the next 60 days, driver documents
  and vehicle papers together, most urgent first.
* **Missing documents** - active drivers who lack any of the five mandatory
  documents.

## 12. Driver transfers

Move a driver to another branch with a date and a reason. The driver master is
updated and the transfer is kept in history for ever. Changing the branch on the
driver form also records a transfer automatically.

## 13. Payroll

1. Choose the **salary period** (and a branch, if you run one register per
   branch).
2. **Generate payroll**. The register is created as a **draft**:
   * attendance for the month provides vehicle days, paid and unpaid leave and
     days without a vehicle;
   * the salary rules decide how the earned salary is computed;
   * open advances and pending fines are recovered automatically, oldest first,
     never below a zero net salary.
3. Review the register. Every column is visible: month days, vehicle days, paid
   and unpaid leave, payable days, salary earned, advance and fine deductions and
   net salary. Totals appear under the grid.
4. Something wrong? Fix the source (a handover, a leave entry, a fine) and press
   **Regenerate** - the previous recoveries are reversed first, so balances never
   double-count.
5. **Finalise** when the figures are agreed. The attendance behind the period is
   locked from then on.
6. Print or export the **salary slips**, then **Mark as paid**.

**Salary slip** - double-click a row, or use the slip button. It shows the
attendance summary, earnings, every deduction with its reference, the vehicles
operated, the net salary and the amount in words, and can be printed on
letterhead or exported to PDF.

**Delete draft** removes a draft register and returns every advance and fine it
recovered to its previous state. A finalised register must be re-opened first.

## 14. History

Everything recorded against one driver or one vehicle in a single view.

* **Driver** - profile, vehicle allocation history, handover transactions,
  salary history, transfers, advances, fines, leave and documents.
* **Vehicle** - profile, driver allocation history, handovers and fines.

Driver history can be printed for a personnel file.

## 15. Reports

Fourteen registers from one screen. Choose the report, set the filters it asks
for, press **Generate**, then export to Excel, export to PDF or print on
letterhead.

Driver Register - Vehicle Register - Salary Register - Attendance Register -
Branch Salary Report - Driver History Report - Vehicle History Report - Vehicle
Allocation Report - Driver Transfer Report - Leave Report - Advance Report -
Fine Report - Payroll Report - Document Register.

## 16. Settings

* **Company** - name, address, contact, GSTIN and logo (used on every printout),
  plus the backup folder, automatic backup interval and the theme.
* **Salary rules** - the salary basis (monthly fixed, per day, or per vehicle
  day), whether the weekly off is paid and on which day, whether a day without a
  vehicle counts as absent, the half-day factor, rounding, automatic advance and
  fine recovery, and the advance limit. The screen explains in plain words how a
  salary will be computed with the current settings.
* **Leave rules** - paid leave per month, whether medical and emergency leave are
  paid, carry forward.
* **Branches** - your depots and offices. A branch in use cannot be deleted;
  deactivate it instead.
* **Users &amp; permissions** - create users, set roles, reset passwords, unlock
  accounts, and fine-tune individual permissions per user.
* **About** - version, database engine, encryption status and the data folder.

### Roles

| Role | What it is for |
|---|---|
| **Administrator** | Everything, including users, permissions and restore |
| **HR** | Drivers, documents, leave and transfers; can view payroll |
| **Accounts** | Payroll, advances and fines; masters read-only |
| **Operations** | Vehicles and handover/takeover; the rest read-only |
| **Read Only** | Management view: sees everything, changes nothing |

Individual permissions can be granted or revoked per user on top of the role.

## 17. Backup and restore

* **Backup now** writes the database and its key file to the backup folder.
* An automatic backup runs at start-up according to the configured interval; the
  twenty most recent are kept.
* **Restore from file** or restore any listed backup. The current database is
  preserved as `driver-erp.db.before-restore` first, and the application reloads
  afterwards.
* **Check &amp; repair** runs an integrity check, a foreign-key check, rebuilds
  the indexes and compacts the file, reporting the space reclaimed.

Keep backups on a second drive or a USB disk, and always keep the `.key` file
beside the `.db` file.

## 18. Audit log

Every sign-in, master change, handover, payroll action, settings change and
backup is recorded with the user, the time and the details. Filter by text or
date range, export it, and purge entries older than a chosen age (administrators
only). Audit entries cannot be edited from the application.

## 19. Month-end routine

1. During the month: record handovers as they happen, plus leave, advances and
   fines.
2. On the 1st: open **Attendance** for the closing month and check the sheet -
   blanks and unexpected vehicles are usually a missing handover.
3. **Payroll &rarr; Generate** for the period.
4. Review the register with the branch managers.
5. Correct anything, then **Regenerate**.
6. **Finalise**.
7. Print or export the salary slips; export the salary register for accounts.
8. Pay the wages, then **Mark as paid**.
9. **Backup now** and copy the backup off the machine.

## 20. Keyboard shortcuts

| Action | Keys |
|---|---|
| Global search | `Ctrl + K` |
| Dashboard / Drivers / Vehicles | `Ctrl + 1` / `2` / `3` |
| Handover / Attendance / Payroll | `Ctrl + 4` / `5` / `6` |
| Reports | `Ctrl + R` |
| Print the current view | `Ctrl + P` |
| Light / dark mode | `Ctrl + D` |
| Settings | `Ctrl + ,` |
| Shortcut list | `F1` |
| Close a dialog | `Esc` |
| Exit | `Alt + F4` |
