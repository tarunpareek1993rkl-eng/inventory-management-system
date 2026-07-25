import type { Fine, FineRow, ListQuery, Paged } from '@shared/types';
import { getDb, nextSequence } from '../db';
import { Errors } from '../utils/errors';
import { today } from '../utils/dates';
import { optionalId, optionalString, requireDate, requireId, requireNumber, requireString } from '../utils/validate';
import { auditService } from './audit.service';
import { addFilter, likeTerm, newPlan, round2, runPaged, whereClause, type Actor } from './common';

/**
 * Fines (challans, damage recovery, penalties). A fine stays `PENDING` until a
 * payroll run recovers it; partial recovery is supported so a large penalty can
 * be spread over several months without extra bookkeeping.
 */

const SELECT_ROW = `
  SELECT f.*, d.name AS driver_name, d.driver_code, v.vehicle_no, b.name AS branch_name
    FROM fines f
    JOIN drivers d ON d.id = f.driver_id
    LEFT JOIN vehicles v ON v.id = f.vehicle_id
    LEFT JOIN branches b ON b.id = d.branch_id`;

export const fineService = {
  list(query: ListQuery = {}): Paged<FineRow> {
    const plan = newPlan();
    if (query.driver_id) addFilter(plan, 'f.driver_id = :driver_id', { driver_id: query.driver_id });
    if (query.vehicle_id) addFilter(plan, 'f.vehicle_id = :vehicle_id', { vehicle_id: query.vehicle_id });
    if (query.branch_id) addFilter(plan, 'd.branch_id = :branch_id', { branch_id: query.branch_id });
    if (query.status) addFilter(plan, 'f.status = :status', { status: query.status });
    if (query.from_date) addFilter(plan, 'f.fine_date >= :from_date', { from_date: query.from_date });
    if (query.to_date) addFilter(plan, 'f.fine_date <= :to_date', { to_date: query.to_date });
    if (query.search) {
      addFilter(
        plan,
        `(f.fine_no LIKE :search ESCAPE '\\' OR f.reason LIKE :search ESCAPE '\\'
          OR d.name LIKE :search ESCAPE '\\' OR d.driver_code LIKE :search ESCAPE '\\'
          OR v.vehicle_no LIKE :search ESCAPE '\\')`,
        { search: likeTerm(query.search) }
      );
    }

    const where = whereClause(plan);
    return runPaged<FineRow>(
      `${SELECT_ROW} ${where}`,
      `SELECT COUNT(*) AS c FROM fines f
         JOIN drivers d ON d.id = f.driver_id
         LEFT JOIN vehicles v ON v.id = f.vehicle_id ${where}`,
      plan,
      { ...query, sort_dir: query.sort_dir ?? 'desc' },
      {
        fine_no: 'f.fine_no',
        fine_date: 'f.fine_date',
        driver_name: 'd.name',
        amount: 'f.amount',
        status: 'f.status'
      },
      'f.fine_date'
    );
  },

  get(id: number): FineRow {
    const row = getDb().prepare(`${SELECT_ROW} WHERE f.id = ?`).get<FineRow>([requireId(id, 'Fine')]);
    if (!row) throw Errors.notFound('Fine');
    return row;
  },

  create(actor: Actor, input: Partial<Fine>): FineRow {
    const db = getDb();
    const driverId = requireId(input.driver_id, 'Driver');
    const amount = round2(requireNumber(input.amount, 'Amount', { min: 1, max: 10_000_000 }));
    const reason = requireString(input.reason, 'Reason', 300);
    const date = input.fine_date ? requireDate(input.fine_date, 'Date') : today();
    let vehicleId = optionalId(input.vehicle_id, 'Vehicle');

    const driver = db.prepare('SELECT id FROM drivers WHERE id = ?').get<{ id: number }>([driverId]);
    if (!driver) throw Errors.notFound('Driver');

    // Default the vehicle to whatever the driver held on the day of the offence.
    if (!vehicleId) {
      const allocation = db
        .prepare(
          `SELECT vehicle_id FROM allocations
            WHERE driver_id = :driver AND from_date <= :date AND IFNULL(to_date,'9999-12-31') >= :date
            ORDER BY from_date DESC LIMIT 1`
        )
        .get<{ vehicle_id: number }>({ driver: driverId, date });
      vehicleId = allocation?.vehicle_id ?? null;
    }

    const fineNo = nextSequence('FINE');
    const result = db
      .prepare(
        `INSERT INTO fines (fine_no, fine_date, driver_id, vehicle_id, reason, amount,
           recovered_amount, status, remarks, created_by)
         VALUES (:fine_no, :fine_date, :driver_id, :vehicle_id, :reason, :amount,
           0, 'PENDING', :remarks, :created_by)`
      )
      .run({
        fine_no: fineNo,
        fine_date: date,
        driver_id: driverId,
        vehicle_id: vehicleId,
        reason,
        amount,
        remarks: optionalString(input.remarks, 'Remarks', 500),
        created_by: actor.id || null
      });

    auditService.record(actor, 'FINE_CREATE', 'fines', result.lastInsertRowid, { driver_id: driverId, amount });
    return fineService.get(result.lastInsertRowid);
  },

  update(actor: Actor, id: number, input: Partial<Fine>): FineRow {
    const existing = fineService.get(requireId(id, 'Fine'));
    if (existing.recovered_amount > 0) {
      throw Errors.conflict('This fine has already been recovered from a salary and can no longer be edited.');
    }
    getDb()
      .prepare(
        `UPDATE fines SET fine_date = :date, reason = :reason, amount = :amount, vehicle_id = :vehicle_id,
           remarks = :remarks, updated_at = datetime('now','localtime')
         WHERE id = :id`
      )
      .run({
        id,
        date: input.fine_date ? requireDate(input.fine_date, 'Date') : existing.fine_date,
        reason: requireString(input.reason ?? existing.reason, 'Reason', 300),
        amount: round2(requireNumber(input.amount ?? existing.amount, 'Amount', { min: 1 })),
        vehicle_id: optionalId(input.vehicle_id, 'Vehicle') ?? existing.vehicle_id,
        remarks: optionalString(input.remarks ?? existing.remarks, 'Remarks', 500)
      });
    auditService.record(actor, 'FINE_UPDATE', 'fines', id);
    return fineService.get(id);
  },

  remove(actor: Actor, id: number): void {
    const fine = fineService.get(requireId(id, 'Fine'));
    if (fine.recovered_amount > 0) {
      throw Errors.conflict('A recovered fine cannot be deleted. Waive the balance instead.');
    }
    getDb().prepare('DELETE FROM fines WHERE id = ?').run([id]);
    auditService.record(actor, 'FINE_DELETE', 'fines', id, { fine_no: fine.fine_no });
  },

  waive(actor: Actor, id: number, reason?: string): FineRow {
    const fine = fineService.get(requireId(id, 'Fine'));
    if (fine.status === 'RECOVERED') throw Errors.conflict('This fine is already fully recovered.');
    getDb()
      .prepare(
        `UPDATE fines SET status = 'WAIVED',
           remarks = TRIM(IFNULL(remarks,'') || ' | Waived: ' || :reason),
           updated_at = datetime('now','localtime') WHERE id = :id`
      )
      .run({ id, reason: optionalString(reason, 'Reason', 200) ?? 'no reason given' });
    auditService.record(actor, 'FINE_WAIVE', 'fines', id);
    return fineService.get(id);
  },

  pendingFor(driverId: number): FineRow[] {
    return getDb()
      .prepare(`${SELECT_ROW} WHERE f.driver_id = ? AND f.status = 'PENDING' ORDER BY f.fine_date, f.id`)
      .all<FineRow>([driverId]);
  },

  pendingTotal(driverId: number): number {
    const row = getDb()
      .prepare(
        `SELECT IFNULL(SUM(amount - recovered_amount), 0) AS total
           FROM fines WHERE driver_id = ? AND status = 'PENDING'`
      )
      .get<{ total: number }>([driverId]);
    return round2(row?.total ?? 0);
  },

  totals(branchId?: number | null): { pending_amount: number; pending_count: number; recovered: number } {
    const db = getDb();
    const filter = branchId ? 'AND d.branch_id = :branch' : '';
    const params = branchId ? { branch: branchId } : {};
    const pending = db
      .prepare(
        `SELECT IFNULL(SUM(f.amount - f.recovered_amount),0) AS amount, COUNT(*) AS count
           FROM fines f JOIN drivers d ON d.id = f.driver_id
          WHERE f.status = 'PENDING' ${filter}`
      )
      .get<{ amount: number; count: number }>(params);
    const recovered = db
      .prepare(
        `SELECT IFNULL(SUM(f.recovered_amount),0) AS total
           FROM fines f JOIN drivers d ON d.id = f.driver_id WHERE 1=1 ${filter}`
      )
      .get<{ total: number }>(params);
    return {
      pending_amount: round2(pending?.amount ?? 0),
      pending_count: pending?.count ?? 0,
      recovered: round2(recovered?.total ?? 0)
    };
  }
};

/** Applies a (possibly partial) recovery to a fine; shared with payroll. */
export function applyFineRecovery(fineId: number, amount: number, runId: number | null): void {
  getDb()
    .prepare(
      `UPDATE fines
          SET recovered_amount = ROUND(recovered_amount + :amount, 2),
              run_id = IFNULL(run_id, :run_id),
              status = CASE WHEN ROUND(amount - (recovered_amount + :amount), 2) <= 0 THEN 'RECOVERED' ELSE status END,
              updated_at = datetime('now','localtime')
        WHERE id = :id`
    )
    .run({ amount, id: fineId, run_id: runId });
}
