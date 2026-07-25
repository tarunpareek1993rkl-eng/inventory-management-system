import type { Advance, AdvanceRow, ListQuery, Paged } from '@shared/types';
import { RECOVERY_TYPES, type RecoveryType } from '@shared/constants';
import { getDb, nextSequence } from '../db';
import { Errors } from '../utils/errors';
import { today } from '../utils/dates';
import { optionalString, requireDate, requireEnum, requireId, requireNumber } from '../utils/validate';
import { auditService } from './audit.service';
import { addFilter, likeTerm, newPlan, round2, runPaged, whereClause, type Actor } from './common';
import { settingsService } from './settings.service';

/**
 * Salary advances. An advance is recovered either in one go from the next
 * payroll (`FULL`) or in fixed monthly instalments (`INSTALLMENT`); every
 * recovery - automatic or manual - is written to `advance_recoveries` so the
 * outstanding balance can always be reconciled line by line.
 */

const SELECT_ROW = `
  SELECT a.*, d.name AS driver_name, d.driver_code, b.name AS branch_name
    FROM advances a
    JOIN drivers d ON d.id = a.driver_id
    LEFT JOIN branches b ON b.id = d.branch_id`;

export const advanceService = {
  list(query: ListQuery = {}): Paged<AdvanceRow> {
    const plan = newPlan();
    if (query.driver_id) addFilter(plan, 'a.driver_id = :driver_id', { driver_id: query.driver_id });
    if (query.branch_id) addFilter(plan, 'd.branch_id = :branch_id', { branch_id: query.branch_id });
    if (query.status) addFilter(plan, 'a.status = :status', { status: query.status });
    if (query.from_date) addFilter(plan, 'a.advance_date >= :from_date', { from_date: query.from_date });
    if (query.to_date) addFilter(plan, 'a.advance_date <= :to_date', { to_date: query.to_date });
    if (query.search) {
      addFilter(
        plan,
        `(a.advance_no LIKE :search ESCAPE '\\' OR d.name LIKE :search ESCAPE '\\'
          OR d.driver_code LIKE :search ESCAPE '\\')`,
        { search: likeTerm(query.search) }
      );
    }

    const where = whereClause(plan);
    return runPaged<AdvanceRow>(
      `${SELECT_ROW} ${where}`,
      `SELECT COUNT(*) AS c FROM advances a JOIN drivers d ON d.id = a.driver_id ${where}`,
      plan,
      { ...query, sort_dir: query.sort_dir ?? 'desc' },
      {
        advance_no: 'a.advance_no',
        advance_date: 'a.advance_date',
        driver_name: 'd.name',
        amount: 'a.amount',
        balance: 'a.balance',
        status: 'a.status'
      },
      'a.advance_date'
    );
  },

  get(id: number): AdvanceRow {
    const row = getDb().prepare(`${SELECT_ROW} WHERE a.id = ?`).get<AdvanceRow>([requireId(id, 'Advance')]);
    if (!row) throw Errors.notFound('Advance');
    return row;
  },

  create(actor: Actor, input: Partial<Advance>): AdvanceRow {
    const db = getDb();
    const driverId = requireId(input.driver_id, 'Driver');
    const amount = round2(requireNumber(input.amount, 'Amount', { min: 1, max: 10_000_000 }));
    const date = input.advance_date ? requireDate(input.advance_date, 'Date') : today();
    const recoveryType = requireEnum<RecoveryType>(input.recovery_type ?? 'FULL', 'Recovery type', RECOVERY_TYPES);
    let installment = round2(Number(input.installment_amount ?? 0));

    const driver = db
      .prepare('SELECT id, name, monthly_salary, status FROM drivers WHERE id = ?')
      .get<{ id: number; name: string; monthly_salary: number; status: string }>([driverId]);
    if (!driver) throw Errors.notFound('Driver');

    if (recoveryType === 'INSTALLMENT') {
      if (installment <= 0) throw Errors.validation('Enter the monthly instalment amount.');
      if (installment > amount) throw Errors.validation('The instalment cannot be larger than the advance.');
    } else {
      installment = 0;
    }

    // Salary rule: cap the outstanding advance as a share of the monthly salary.
    const maxPercent = settingsService.getAll().salary.max_advance_percent;
    if (maxPercent > 0 && driver.monthly_salary > 0) {
      const outstanding = advanceService.outstandingFor(driverId);
      const cap = round2((driver.monthly_salary * maxPercent) / 100);
      if (outstanding + amount > cap) {
        throw Errors.validation(
          `Advance limit exceeded. ${driver.name} may hold at most ${cap.toFixed(2)} ` +
            `(${maxPercent}% of the monthly salary) and already has ${outstanding.toFixed(2)} outstanding.`
        );
      }
    }

    const id = db.transaction(() => {
      const advanceNo = nextSequence('ADVANCE');
      const result = db
        .prepare(
          `INSERT INTO advances (advance_no, advance_date, driver_id, amount, recovery_type,
             installment_amount, recovered_amount, balance, status, remarks, created_by)
           VALUES (:advance_no, :advance_date, :driver_id, :amount, :recovery_type,
             :installment_amount, 0, :balance, 'OPEN', :remarks, :created_by)`
        )
        .run({
          advance_no: advanceNo,
          advance_date: date,
          driver_id: driverId,
          amount,
          recovery_type: recoveryType,
          installment_amount: installment,
          balance: amount,
          remarks: optionalString(input.remarks, 'Remarks', 500),
          created_by: actor.id || null
        });
      return result.lastInsertRowid;
    });

    auditService.record(actor, 'ADVANCE_CREATE', 'advances', id, { driver_id: driverId, amount });
    return advanceService.get(id);
  },

  update(actor: Actor, id: number, input: Partial<Advance>): AdvanceRow {
    const existing = advanceService.get(requireId(id, 'Advance'));
    if (existing.recovered_amount > 0) {
      throw Errors.conflict('Recovery has already started for this advance, so it can no longer be edited.');
    }
    const amount = round2(requireNumber(input.amount ?? existing.amount, 'Amount', { min: 1, max: 10_000_000 }));
    const recoveryType = requireEnum<RecoveryType>(
      input.recovery_type ?? existing.recovery_type,
      'Recovery type',
      RECOVERY_TYPES
    );
    const installment =
      recoveryType === 'INSTALLMENT' ? round2(Number(input.installment_amount ?? existing.installment_amount)) : 0;
    if (recoveryType === 'INSTALLMENT' && (installment <= 0 || installment > amount)) {
      throw Errors.validation('Enter a valid monthly instalment amount.');
    }

    getDb()
      .prepare(
        `UPDATE advances SET advance_date = :date, amount = :amount, recovery_type = :recovery_type,
           installment_amount = :installment, balance = :amount, remarks = :remarks,
           updated_at = datetime('now','localtime')
         WHERE id = :id`
      )
      .run({
        id,
        date: input.advance_date ? requireDate(input.advance_date, 'Date') : existing.advance_date,
        amount,
        recovery_type: recoveryType,
        installment,
        remarks: optionalString(input.remarks ?? existing.remarks, 'Remarks', 500)
      });

    auditService.record(actor, 'ADVANCE_UPDATE', 'advances', id, { amount });
    return advanceService.get(id);
  },

  remove(actor: Actor, id: number): void {
    const advance = advanceService.get(requireId(id, 'Advance'));
    if (advance.recovered_amount > 0) {
      throw Errors.conflict('This advance already has recoveries and cannot be deleted. Cancel it instead.');
    }
    getDb().prepare('DELETE FROM advances WHERE id = ?').run([id]);
    auditService.record(actor, 'ADVANCE_DELETE', 'advances', id, { advance_no: advance.advance_no });
  },

  cancel(actor: Actor, id: number, reason?: string): AdvanceRow {
    const advance = advanceService.get(requireId(id, 'Advance'));
    if (advance.status === 'CLOSED') throw Errors.conflict('A fully recovered advance cannot be cancelled.');
    getDb()
      .prepare(
        `UPDATE advances SET status = 'CANCELLED', balance = 0,
           remarks = TRIM(IFNULL(remarks,'') || ' | Cancelled: ' || :reason),
           updated_at = datetime('now','localtime') WHERE id = :id`
      )
      .run({ id, reason: optionalString(reason, 'Reason', 200) ?? 'no reason given' });
    auditService.record(actor, 'ADVANCE_CANCEL', 'advances', id);
    return advanceService.get(id);
  },

  /** Manual (cash) repayment outside payroll. */
  addRecovery(actor: Actor, id: number, amount: number, date?: string): AdvanceRow {
    const db = getDb();
    const advance = advanceService.get(requireId(id, 'Advance'));
    if (advance.status !== 'OPEN') throw Errors.conflict('This advance is not open for recovery.');
    const value = round2(requireNumber(amount, 'Amount', { min: 0.01 }));
    if (value > advance.balance) {
      throw Errors.validation(`The amount is more than the outstanding balance (${advance.balance.toFixed(2)}).`);
    }

    db.transaction(() => {
      db.prepare(
        `INSERT INTO advance_recoveries (advance_id, driver_id, run_id, recovery_date, amount, source)
         VALUES (:advance_id, :driver_id, NULL, :date, :amount, 'MANUAL')`
      ).run({
        advance_id: id,
        driver_id: advance.driver_id,
        date: date ? requireDate(date, 'Date') : today(),
        amount: value
      });
      applyRecovery(id, value);
    });

    auditService.record(actor, 'ADVANCE_RECOVERY', 'advances', id, { amount: value, source: 'MANUAL' });
    return advanceService.get(id);
  },

  outstandingFor(driverId: number): number {
    const row = getDb()
      .prepare("SELECT IFNULL(SUM(balance), 0) AS total FROM advances WHERE driver_id = ? AND status = 'OPEN'")
      .get<{ total: number }>([driverId]);
    return round2(row?.total ?? 0);
  },

  /** Open advances of a driver, oldest first - the order payroll recovers them. */
  openFor(driverId: number): AdvanceRow[] {
    return getDb()
      .prepare(`${SELECT_ROW} WHERE a.driver_id = ? AND a.status = 'OPEN' ORDER BY a.advance_date, a.id`)
      .all<AdvanceRow>([driverId]);
  },

  recoveries(advanceId: number): { id: number; recovery_date: string; amount: number; source: string }[] {
    return getDb()
      .prepare(
        `SELECT id, recovery_date, amount, source FROM advance_recoveries
          WHERE advance_id = ? ORDER BY recovery_date, id`
      )
      .all([advanceId]);
  },

  totals(branchId?: number | null): { open_amount: number; open_count: number; recovered: number } {
    const db = getDb();
    const filter = branchId ? 'AND d.branch_id = :branch' : '';
    const row = db
      .prepare(
        `SELECT IFNULL(SUM(a.balance),0) AS open_amount, COUNT(*) AS open_count
           FROM advances a JOIN drivers d ON d.id = a.driver_id
          WHERE a.status = 'OPEN' ${filter}`
      )
      .get<{ open_amount: number; open_count: number }>(branchId ? { branch: branchId } : {});
    const recovered = db
      .prepare(
        `SELECT IFNULL(SUM(a.recovered_amount),0) AS total
           FROM advances a JOIN drivers d ON d.id = a.driver_id WHERE 1=1 ${filter}`
      )
      .get<{ total: number }>(branchId ? { branch: branchId } : {});
    return {
      open_amount: round2(row?.open_amount ?? 0),
      open_count: row?.open_count ?? 0,
      recovered: round2(recovered?.total ?? 0)
    };
  }
};

/** Shared by manual recovery and payroll generation. */
export function applyRecovery(advanceId: number, amount: number): void {
  const db = getDb();
  db.prepare(
    `UPDATE advances
        SET recovered_amount = ROUND(recovered_amount + :amount, 2),
            balance = ROUND(amount - (recovered_amount + :amount), 2),
            status = CASE WHEN ROUND(amount - (recovered_amount + :amount), 2) <= 0 THEN 'CLOSED' ELSE status END,
            updated_at = datetime('now','localtime')
      WHERE id = :id`
  ).run({ amount, id: advanceId });
}
