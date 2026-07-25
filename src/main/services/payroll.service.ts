import type {
  ListQuery,
  Paged,
  PayrollItemRow,
  PayrollRunRow,
  SalaryRules
} from '@shared/types';
import { getDb } from '../db';
import { Errors } from '../utils/errors';
import { daysInMonth, monthEnd, monthStart, periodLabel, today } from '../utils/dates';
import { requireId, requireNumber } from '../utils/validate';
import { auditService } from './audit.service';
import { addFilter, likeTerm, newPlan, round2, runPaged, whereClause, type Actor } from './common';
import { attendanceService, type DriverMonthStats } from './attendance.service';
import { settingsService } from './settings.service';
import { applyRecovery } from './advance.service';
import { applyFineRecovery } from './fine.service';

/**
 * Payroll engine.
 *
 * A run is generated as a DRAFT: advances and fines are recovered immediately so
 * the salary register is a complete picture, but the whole run can be deleted or
 * regenerated, which reverses every recovery it made. FINALIZED runs are frozen -
 * attendance behind them can no longer be edited.
 */

export interface GenerateInput {
  year: number;
  month: number;
  branch_id?: number | null;
  regenerate?: boolean;
}

export interface SalarySlip {
  run: PayrollRunRow;
  item: PayrollItemRow;
  driver: {
    id: number;
    driver_code: string;
    name: string;
    father_name: string | null;
    mobile: string;
    joining_date: string | null;
    category: string | null;
    branch_name: string | null;
    licence_no: string | null;
  };
  period_label: string;
  advances: { advance_no: string; date: string; amount: number }[];
  fines: { fine_no: string; date: string; reason: string; amount: number }[];
  vehicles: { vehicle_no: string; days: number }[];
}

const SELECT_RUN = `
  SELECT r.*, b.name AS branch_name, u.full_name AS generated_by_name
    FROM payroll_runs r
    LEFT JOIN branches b ON b.id = r.branch_id
    LEFT JOIN users u ON u.id = r.generated_by`;

const SELECT_ITEM = `
  SELECT pi.*, d.driver_code, d.name AS driver_name, d.mobile, d.category, b.name AS branch_name
    FROM payroll_items pi
    JOIN drivers d ON d.id = pi.driver_id
    LEFT JOIN branches b ON b.id = d.branch_id`;

interface DriverPayrollBase {
  id: number;
  driver_code: string;
  name: string;
  monthly_salary: number;
  per_day_salary: number;
  branch_id: number | null;
}

/**
 * Pure salary maths, kept free of database access so it can be unit tested and
 * reasoned about on its own.
 */
export function computeEarnedSalary(
  rules: SalaryRules,
  driver: { monthly_salary: number; per_day_salary: number },
  stats: DriverMonthStats,
  monthDays: number
): { earned: number; payable_days: number; unpaid_days: number } {
  const unpaidDays = round2(
    stats.unpaid_leave_days + (rules.treat_unassigned_as_absent === 1 ? stats.absent_days : 0)
  );
  const payableDays = Math.max(0, round2(stats.service_days - unpaidDays));

  let earned = 0;
  switch (rules.salary_basis) {
    case 'PER_DAY':
      earned = driver.per_day_salary * payableDays;
      break;
    case 'VEHICLE_DAYS': {
      const paidExtras = stats.paid_leave_days + (rules.paid_weekly_off === 1 ? stats.weekly_off_days : 0);
      earned = driver.per_day_salary * (stats.vehicle_days + paidExtras);
      break;
    }
    case 'MONTHLY_FIXED':
    default:
      earned = monthDays > 0 ? (driver.monthly_salary * payableDays) / monthDays : 0;
      break;
  }

  return { earned: round2(earned), payable_days: payableDays, unpaid_days: unpaidDays };
}

function validatePeriod(year: number, month: number): void {
  requireNumber(year, 'Year', { min: 1990, max: 2200 });
  requireNumber(month, 'Month', { min: 1, max: 12 });
  const now = new Date();
  const requested = new Date(year, month - 1, 1);
  const currentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  if (requested > currentMonth) {
    throw Errors.validation('Payroll can only be generated up to the current month.');
  }
}

export const payrollService = {
  listRuns(query: ListQuery = {}): Paged<PayrollRunRow> {
    const plan = newPlan();
    if (query.branch_id) addFilter(plan, 'r.branch_id = :branch_id', { branch_id: query.branch_id });
    if (query.status) addFilter(plan, 'r.status = :status', { status: query.status });
    const where = whereClause(plan);
    return runPaged<PayrollRunRow>(
      `${SELECT_RUN} ${where}`,
      `SELECT COUNT(*) AS c FROM payroll_runs r ${where}`,
      plan,
      { ...query, sort_dir: query.sort_dir ?? 'desc' },
      { period: 'r.period_year, r.period_month', generated_at: 'r.generated_at', total_net: 'r.total_net' },
      'r.period_year, r.period_month'
    );
  },

  getRun(id: number): PayrollRunRow {
    const row = getDb().prepare(`${SELECT_RUN} WHERE r.id = ?`).get<PayrollRunRow>([requireId(id, 'Payroll run')]);
    if (!row) throw Errors.notFound('Payroll run');
    return row;
  },

  findRun(year: number, month: number, branchId: number | null): PayrollRunRow | undefined {
    return getDb()
      .prepare(
        `${SELECT_RUN} WHERE r.period_year = :year AND r.period_month = :month
           AND IFNULL(r.branch_id, 0) = IFNULL(:branch, 0)`
      )
      .get<PayrollRunRow>({ year, month, branch: branchId });
  },

  items(runId: number, query: ListQuery = {}): Paged<PayrollItemRow> {
    const plan = newPlan();
    addFilter(plan, 'pi.run_id = :run_id', { run_id: requireId(runId, 'Payroll run') });
    if (query.branch_id) addFilter(plan, 'd.branch_id = :branch_id', { branch_id: query.branch_id });
    if (query.search) {
      addFilter(plan, `(d.name LIKE :search ESCAPE '\\' OR d.driver_code LIKE :search ESCAPE '\\')`, {
        search: likeTerm(query.search)
      });
    }
    const where = whereClause(plan);
    return runPaged<PayrollItemRow>(
      `${SELECT_ITEM} ${where}`,
      `SELECT COUNT(*) AS c FROM payroll_items pi JOIN drivers d ON d.id = pi.driver_id ${where}`,
      plan,
      query,
      { driver_name: 'd.name', driver_code: 'd.driver_code', net_salary: 'pi.net_salary', branch_name: 'b.name' },
      'd.name'
    );
  },

  /**
   * Generates (or regenerates) the salary register for a period.
   * Returns the run together with the number of drivers processed.
   */
  generate(actor: Actor, input: GenerateInput): { run: PayrollRunRow; drivers: number } {
    const db = getDb();
    const year = Math.trunc(Number(input.year));
    const month = Math.trunc(Number(input.month));
    validatePeriod(year, month);
    const branchId = input.branch_id ? requireId(input.branch_id, 'Branch') : null;

    const existing = payrollService.findRun(year, month, branchId);
    if (existing) {
      if (existing.status !== 'DRAFT') {
        throw Errors.conflict(
          `Payroll for ${periodLabel(year, month)} is already ${existing.status.toLowerCase()} and cannot be regenerated.`
        );
      }
      if (!input.regenerate) {
        throw Errors.conflict(
          `A draft payroll already exists for ${periodLabel(year, month)}. Choose "Regenerate" to replace it.`
        );
      }
    }

    const rules = settingsService.getAll().salary;
    const monthDays = daysInMonth(year, month);
    const from = monthStart(year, month);
    const to = monthEnd(year, month);

    const drivers = db
      .prepare(
        `SELECT d.id, d.driver_code, d.name, d.monthly_salary, d.per_day_salary, d.branch_id
           FROM drivers d
          WHERE (d.joining_date IS NULL OR d.joining_date <= :to)
            AND (d.leaving_date IS NULL OR d.leaving_date >= :from)
            AND d.status IN ('ACTIVE','SUSPENDED','RESIGNED','TERMINATED')
            ${branchId ? 'AND d.branch_id = :branch' : ''}
          ORDER BY d.name`
      )
      .all<DriverPayrollBase>(branchId ? { from, to, branch: branchId } : { from, to });

    if (drivers.length === 0) {
      throw Errors.validation('No drivers are eligible for payroll in this period.');
    }

    const stats = attendanceService.monthStats({
      year,
      month,
      branch_id: branchId,
      include_inactive: true
    });

    const runId = db.transaction(() => {
      if (existing) payrollService.internalReverse(existing.id);

      const id =
        existing?.id ??
        db
          .prepare(
            `INSERT INTO payroll_runs (period_year, period_month, branch_id, status, generated_by)
             VALUES (:year, :month, :branch, 'DRAFT', :user)`
          )
          .run({ year, month, branch: branchId, user: actor.id || null }).lastInsertRowid;

      if (existing) {
        db.prepare(
          `UPDATE payroll_runs SET generated_by = :user, generated_at = datetime('now','localtime'),
             status = 'DRAFT' WHERE id = :id`
        ).run({ user: actor.id || null, id });
      }

      const insertItem = db.prepare(
        `INSERT INTO payroll_items (run_id, driver_id, monthly_salary, per_day_salary, month_days,
           working_days, vehicle_days, paid_leave_days, unpaid_leave_days, absent_days, salary_earned,
           other_deduction, advance_deduction, fine_deduction, net_salary, remarks)
         VALUES (:run_id, :driver_id, :monthly_salary, :per_day_salary, :month_days,
           :working_days, :vehicle_days, :paid_leave_days, :unpaid_leave_days, :absent_days, :salary_earned,
           0, :advance_deduction, :fine_deduction, :net_salary, :remarks)`
      );

      let totalNet = 0;
      for (const driver of drivers) {
        const stat: DriverMonthStats = stats.get(driver.id) ?? {
          driver_id: driver.id,
          service_days: 0,
          vehicle_days: 0,
          paid_leave_days: 0,
          unpaid_leave_days: 0,
          leave_days: 0,
          absent_days: 0,
          blank_days: 0,
          weekly_off_days: 0
        };

        const { earned, payable_days: payableDays } = computeEarnedSalary(rules, driver, stat, monthDays);
        let remaining = earned;

        let advanceDeduction = 0;
        if (rules.auto_deduct_advance === 1 && remaining > 0) {
          const openAdvances = db
            .prepare(
              `SELECT id, amount, recovery_type, installment_amount, balance
                 FROM advances WHERE driver_id = ? AND status = 'OPEN' AND advance_date <= ?
                 ORDER BY advance_date, id`
            )
            .all<{ id: number; recovery_type: string; installment_amount: number; balance: number }>([driver.id, to]);

          for (const advance of openAdvances) {
            if (remaining <= 0) break;
            const due = advance.recovery_type === 'INSTALLMENT'
              ? Math.min(advance.installment_amount, advance.balance)
              : advance.balance;
            const deduct = round2(Math.min(due, remaining));
            if (deduct <= 0) continue;
            db.prepare(
              `INSERT INTO advance_recoveries (advance_id, driver_id, run_id, recovery_date, amount, source)
               VALUES (:advance_id, :driver_id, :run_id, :date, :amount, 'PAYROLL')`
            ).run({ advance_id: advance.id, driver_id: driver.id, run_id: id, date: to, amount: deduct });
            applyRecovery(advance.id, deduct);
            advanceDeduction = round2(advanceDeduction + deduct);
            remaining = round2(remaining - deduct);
          }
        }

        let fineDeduction = 0;
        if (rules.auto_deduct_fine === 1 && remaining > 0) {
          const pendingFines = db
            .prepare(
              `SELECT id, amount, recovered_amount FROM fines
                WHERE driver_id = ? AND status = 'PENDING' AND fine_date <= ? ORDER BY fine_date, id`
            )
            .all<{ id: number; amount: number; recovered_amount: number }>([driver.id, to]);

          for (const fine of pendingFines) {
            if (remaining <= 0) break;
            const due = round2(fine.amount - fine.recovered_amount);
            const deduct = round2(Math.min(due, remaining));
            if (deduct <= 0) continue;
            db.prepare(
              `INSERT INTO fine_recoveries (fine_id, driver_id, run_id, recovery_date, amount, source)
               VALUES (:fine_id, :driver_id, :run_id, :date, :amount, 'PAYROLL')`
            ).run({ fine_id: fine.id, driver_id: driver.id, run_id: id, date: to, amount: deduct });
            applyFineRecovery(fine.id, deduct, id);
            fineDeduction = round2(fineDeduction + deduct);
            remaining = round2(remaining - deduct);
          }
        }

        let net = round2(earned - advanceDeduction - fineDeduction);
        if (rules.round_net_salary === 1) net = Math.round(net);
        totalNet = round2(totalNet + net);

        insertItem.run({
          run_id: id,
          driver_id: driver.id,
          monthly_salary: driver.monthly_salary,
          per_day_salary: driver.per_day_salary,
          month_days: monthDays,
          working_days: payableDays,
          vehicle_days: stat.vehicle_days,
          paid_leave_days: stat.paid_leave_days,
          unpaid_leave_days: stat.unpaid_leave_days,
          absent_days: stat.absent_days,
          salary_earned: earned,
          advance_deduction: advanceDeduction,
          fine_deduction: fineDeduction,
          net_salary: net,
          remarks: stat.service_days < monthDays ? 'Part month (joining / leaving)' : null
        });
      }

      db.prepare('UPDATE payroll_runs SET total_net = :net, total_drivers = :count WHERE id = :id').run({
        net: totalNet,
        count: drivers.length,
        id
      });
      return id;
    });

    auditService.record(actor, 'PAYROLL_GENERATE', 'payroll_runs', runId, {
      period: periodLabel(year, month),
      branch_id: branchId,
      drivers: drivers.length
    });
    return { run: payrollService.getRun(runId), drivers: drivers.length };
  },

  /** Removes items and rolls back every advance/fine recovery the run made. */
  internalReverse(runId: number): void {
    const db = getDb();

    const advanceRecoveries = db
      .prepare('SELECT advance_id, amount FROM advance_recoveries WHERE run_id = ?')
      .all<{ advance_id: number; amount: number }>([runId]);
    for (const recovery of advanceRecoveries) {
      db.prepare(
        `UPDATE advances
            SET recovered_amount = ROUND(recovered_amount - :amount, 2),
                balance = ROUND(amount - (recovered_amount - :amount), 2),
                status = CASE WHEN status = 'CLOSED' AND ROUND(amount - (recovered_amount - :amount), 2) > 0
                              THEN 'OPEN' ELSE status END,
                updated_at = datetime('now','localtime')
          WHERE id = :id`
      ).run({ amount: recovery.amount, id: recovery.advance_id });
    }
    db.prepare('DELETE FROM advance_recoveries WHERE run_id = ?').run([runId]);

    const fineRecoveries = db
      .prepare('SELECT fine_id, amount FROM fine_recoveries WHERE run_id = ?')
      .all<{ fine_id: number; amount: number }>([runId]);
    for (const recovery of fineRecoveries) {
      db.prepare(
        `UPDATE fines
            SET recovered_amount = ROUND(recovered_amount - :amount, 2),
                status = CASE WHEN status = 'RECOVERED' THEN 'PENDING' ELSE status END,
                run_id = NULL,
                updated_at = datetime('now','localtime')
          WHERE id = :id`
      ).run({ amount: recovery.amount, id: recovery.fine_id });
    }
    db.prepare('DELETE FROM fine_recoveries WHERE run_id = ?').run([runId]);

    db.prepare('DELETE FROM payroll_items WHERE run_id = ?').run([runId]);
  },

  finalize(actor: Actor, runId: number): PayrollRunRow {
    const run = payrollService.getRun(runId);
    if (run.status !== 'DRAFT') throw Errors.conflict('Only a draft payroll can be finalised.');
    const items = getDb().prepare('SELECT COUNT(*) AS c FROM payroll_items WHERE run_id = ?').get<{ c: number }>([
      runId
    ]);
    if ((items?.c ?? 0) === 0) throw Errors.conflict('This payroll has no salary lines.');

    getDb()
      .prepare("UPDATE payroll_runs SET status = 'FINALIZED', finalized_at = datetime('now','localtime') WHERE id = ?")
      .run([runId]);
    auditService.record(actor, 'PAYROLL_FINALIZE', 'payroll_runs', runId, {
      period: periodLabel(run.period_year, run.period_month)
    });
    return payrollService.getRun(runId);
  },

  markPaid(actor: Actor, runId: number): PayrollRunRow {
    const run = payrollService.getRun(runId);
    if (run.status !== 'FINALIZED') throw Errors.conflict('Finalise the payroll before marking it as paid.');
    getDb().prepare("UPDATE payroll_runs SET status = 'PAID' WHERE id = ?").run([runId]);
    auditService.record(actor, 'PAYROLL_PAID', 'payroll_runs', runId);
    return payrollService.getRun(runId);
  },

  reopen(actor: Actor, runId: number): PayrollRunRow {
    const run = payrollService.getRun(runId);
    if (run.status === 'DRAFT') return run;
    getDb().prepare("UPDATE payroll_runs SET status = 'DRAFT', finalized_at = NULL WHERE id = ?").run([runId]);
    auditService.record(actor, 'PAYROLL_REOPEN', 'payroll_runs', runId, { previous_status: run.status });
    return payrollService.getRun(runId);
  },

  remove(actor: Actor, runId: number): void {
    const db = getDb();
    const run = payrollService.getRun(runId);
    if (run.status !== 'DRAFT') {
      throw Errors.conflict('A finalised payroll cannot be deleted. Re-open it first.');
    }
    db.transaction(() => {
      payrollService.internalReverse(runId);
      db.prepare('DELETE FROM payroll_runs WHERE id = ?').run([runId]);
    });
    auditService.record(actor, 'PAYROLL_DELETE', 'payroll_runs', runId, {
      period: periodLabel(run.period_year, run.period_month)
    });
  },

  /** Everything the salary slip needs, in one round trip. */
  slip(runId: number, driverId: number): SalarySlip {
    const db = getDb();
    const run = payrollService.getRun(runId);
    const item = db
      .prepare(`${SELECT_ITEM} WHERE pi.run_id = :run AND pi.driver_id = :driver`)
      .get<PayrollItemRow>({ run: runId, driver: driverId });
    if (!item) throw Errors.notFound('Salary slip');

    const driver = db
      .prepare(
        `SELECT d.id, d.driver_code, d.name, d.father_name, d.mobile, d.joining_date, d.category,
                d.licence_no, b.name AS branch_name
           FROM drivers d LEFT JOIN branches b ON b.id = d.branch_id WHERE d.id = ?`
      )
      .get<SalarySlip['driver']>([driverId]);
    if (!driver) throw Errors.notFound('Driver');

    const advances = db
      .prepare(
        `SELECT a.advance_no, ar.recovery_date AS date, ar.amount
           FROM advance_recoveries ar JOIN advances a ON a.id = ar.advance_id
          WHERE ar.run_id = :run AND ar.driver_id = :driver ORDER BY ar.id`
      )
      .all<{ advance_no: string; date: string; amount: number }>({ run: runId, driver: driverId });

    const fines = db
      .prepare(
        `SELECT f.fine_no, fr.recovery_date AS date, f.reason, fr.amount
           FROM fine_recoveries fr JOIN fines f ON f.id = fr.fine_id
          WHERE fr.run_id = :run AND fr.driver_id = :driver ORDER BY fr.id`
      )
      .all<{ fine_no: string; date: string; reason: string; amount: number }>({ run: runId, driver: driverId });

    const from = monthStart(run.period_year, run.period_month);
    const to = monthEnd(run.period_year, run.period_month);
    const vehicles = db
      .prepare(
        `SELECT v.vehicle_no,
                CAST(julianday(MIN(IFNULL(a.to_date,'9999-12-31'), :to)) -
                     julianday(MAX(a.from_date, :from)) + 1 AS INTEGER) AS days
           FROM allocations a JOIN vehicles v ON v.id = a.vehicle_id
          WHERE a.driver_id = :driver AND a.from_date <= :to AND IFNULL(a.to_date,'9999-12-31') >= :from
          ORDER BY a.from_date`
      )
      .all<{ vehicle_no: string; days: number }>({ driver: driverId, from, to });

    return {
      run,
      item,
      driver,
      period_label: periodLabel(run.period_year, run.period_month),
      advances,
      fines,
      vehicles
    };
  },

  /** Net salary per month for the dashboard trend chart. */
  salaryTrend(months = 12, branchId?: number | null): { labels: string[]; values: number[] } {
    const db = getDb();
    const labels: string[] = [];
    const values: number[] = [];
    const now = new Date();
    for (let i = months - 1; i >= 0; i -= 1) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const year = date.getFullYear();
      const month = date.getMonth() + 1;
      const row = db
        .prepare(
          `SELECT IFNULL(SUM(pi.net_salary), 0) AS total
             FROM payroll_items pi JOIN payroll_runs r ON r.id = pi.run_id
             ${branchId ? 'JOIN drivers d ON d.id = pi.driver_id' : ''}
            WHERE r.period_year = :year AND r.period_month = :month
            ${branchId ? 'AND d.branch_id = :branch' : ''}`
        )
        .get<{ total: number }>(branchId ? { year, month, branch: branchId } : { year, month });
      labels.push(`${String(month).padStart(2, '0')}/${String(year).slice(2)}`);
      values.push(round2(row?.total ?? 0));
    }
    return { labels, values };
  },

  /** Branch-wise totals of the latest run in a period - Branch Salary Report. */
  branchSummary(year: number, month: number): {
    branch_name: string;
    drivers: number;
    salary_earned: number;
    advance_deduction: number;
    fine_deduction: number;
    net_salary: number;
  }[] {
    return getDb()
      .prepare(
        `SELECT IFNULL(b.name, 'Unassigned') AS branch_name, COUNT(*) AS drivers,
                ROUND(SUM(pi.salary_earned),2) AS salary_earned,
                ROUND(SUM(pi.advance_deduction),2) AS advance_deduction,
                ROUND(SUM(pi.fine_deduction),2) AS fine_deduction,
                ROUND(SUM(pi.net_salary),2) AS net_salary
           FROM payroll_items pi
           JOIN payroll_runs r ON r.id = pi.run_id
           JOIN drivers d ON d.id = pi.driver_id
           LEFT JOIN branches b ON b.id = d.branch_id
          WHERE r.period_year = :year AND r.period_month = :month
          GROUP BY IFNULL(b.name, 'Unassigned')
          ORDER BY branch_name`
      )
      .all({ year, month });
  },

  /** Salary history of one driver across every run. */
  historyForDriver(driverId: number): (PayrollItemRow & { period_year: number; period_month: number })[] {
    return getDb()
      .prepare(
        `SELECT pi.*, r.period_year, r.period_month, r.status AS run_status,
                d.driver_code, d.name AS driver_name, d.mobile, d.category, b.name AS branch_name
           FROM payroll_items pi
           JOIN payroll_runs r ON r.id = pi.run_id
           JOIN drivers d ON d.id = pi.driver_id
           LEFT JOIN branches b ON b.id = d.branch_id
          WHERE pi.driver_id = ?
          ORDER BY r.period_year DESC, r.period_month DESC`
      )
      .all<PayrollItemRow & { period_year: number; period_month: number }>([driverId]);
  },

  currentMonthPayrollTotal(branchId?: number | null): number {
    const db = getDb();
    const now = new Date();
    const row = db
      .prepare(
        `SELECT IFNULL(SUM(d.monthly_salary), 0) AS total FROM drivers d
          WHERE d.status = 'ACTIVE' ${branchId ? 'AND d.branch_id = :branch' : ''}`
      )
      .get<{ total: number }>(branchId ? { branch: branchId } : {});
    const generated = db
      .prepare(
        `SELECT IFNULL(SUM(pi.net_salary),0) AS total
           FROM payroll_items pi JOIN payroll_runs r ON r.id = pi.run_id
          WHERE r.period_year = :year AND r.period_month = :month`
      )
      .get<{ total: number }>({ year: now.getFullYear(), month: now.getMonth() + 1 });
    return round2((generated?.total ?? 0) > 0 ? (generated?.total ?? 0) : (row?.total ?? 0));
  },

  todayIso(): string {
    return today();
  }
};
