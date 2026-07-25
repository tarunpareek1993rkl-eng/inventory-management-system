import type { Leave, LeaveRow, ListQuery, Paged } from '@shared/types';
import { LEAVE_TYPES, type LeaveType } from '@shared/constants';
import { getDb } from '../db';
import { Errors } from '../utils/errors';
import { inclusiveDays } from '../utils/dates';
import { optionalString, requireDate, requireEnum, requireId } from '../utils/validate';
import { auditService } from './audit.service';
import { addFilter, likeTerm, newPlan, runPaged, whereClause, type Actor } from './common';
import { settingsService } from './settings.service';

/**
 * Leave register. Approved leave feeds straight into attendance and payroll:
 * paid types keep the salary intact, unpaid types reduce the payable days
 * according to the rules configured in Settings > Leave rules.
 */

const SELECT_ROW = `
  SELECT l.*, d.name AS driver_name, d.driver_code, b.name AS branch_name, u.full_name AS approved_by_name
    FROM leaves l
    JOIN drivers d ON d.id = l.driver_id
    LEFT JOIN branches b ON b.id = d.branch_id
    LEFT JOIN users u ON u.id = l.approved_by`;

function computeDays(type: LeaveType, from: string, to: string, halfDayFactor: number): number {
  if (type === 'HALF_DAY') return halfDayFactor;
  return inclusiveDays(from, to);
}

export const leaveService = {
  list(query: ListQuery = {}): Paged<LeaveRow> {
    const plan = newPlan();
    if (query.driver_id) addFilter(plan, 'l.driver_id = :driver_id', { driver_id: query.driver_id });
    if (query.branch_id) addFilter(plan, 'd.branch_id = :branch_id', { branch_id: query.branch_id });
    if (query.status) addFilter(plan, 'l.status = :status', { status: query.status });
    if (query.category) addFilter(plan, 'l.leave_type = :leave_type', { leave_type: query.category });
    if (query.from_date) addFilter(plan, 'l.to_date >= :from_date', { from_date: query.from_date });
    if (query.to_date) addFilter(plan, 'l.from_date <= :to_date', { to_date: query.to_date });
    if (query.search) {
      addFilter(
        plan,
        `(d.name LIKE :search ESCAPE '\\' OR d.driver_code LIKE :search ESCAPE '\\'
          OR l.reason LIKE :search ESCAPE '\\')`,
        { search: likeTerm(query.search) }
      );
    }

    const where = whereClause(plan);
    return runPaged<LeaveRow>(
      `${SELECT_ROW} ${where}`,
      `SELECT COUNT(*) AS c FROM leaves l JOIN drivers d ON d.id = l.driver_id ${where}`,
      plan,
      { ...query, sort_dir: query.sort_dir ?? 'desc' },
      {
        from_date: 'l.from_date',
        driver_name: 'd.name',
        leave_type: 'l.leave_type',
        days: 'l.days',
        status: 'l.status'
      },
      'l.from_date'
    );
  },

  get(id: number): LeaveRow {
    const row = getDb().prepare(`${SELECT_ROW} WHERE l.id = ?`).get<LeaveRow>([requireId(id, 'Leave')]);
    if (!row) throw Errors.notFound('Leave record');
    return row;
  },

  create(actor: Actor, input: Partial<Leave>): LeaveRow {
    const db = getDb();
    const driverId = requireId(input.driver_id, 'Driver');
    const type = requireEnum<LeaveType>(input.leave_type, 'Leave type', LEAVE_TYPES);
    const from = requireDate(input.from_date, 'From date');
    const to = type === 'HALF_DAY' ? from : requireDate(input.to_date ?? input.from_date, 'To date');
    if (to < from) throw Errors.validation('The end date cannot be earlier than the start date.');
    if (inclusiveDays(from, to) > 366) throw Errors.validation('A single leave record cannot exceed one year.');

    const driver = db.prepare('SELECT id, name FROM drivers WHERE id = ?').get<{ id: number; name: string }>([
      driverId
    ]);
    if (!driver) throw Errors.notFound('Driver');

    const overlap = db
      .prepare(
        `SELECT id FROM leaves
          WHERE driver_id = :driver AND status <> 'REJECTED'
            AND from_date <= :to AND to_date >= :from LIMIT 1`
      )
      .get<{ id: number }>({ driver: driverId, from, to });
    if (overlap) throw Errors.conflict(`${driver.name} already has leave recorded in this period.`);

    const halfDayFactor = settingsService.getAll().salary.half_day_factor;
    const status = input.status ?? 'APPROVED';

    const result = db
      .prepare(
        `INSERT INTO leaves (driver_id, leave_type, from_date, to_date, days, reason, status,
           approved_by, approved_at, created_by)
         VALUES (:driver_id, :leave_type, :from_date, :to_date, :days, :reason, :status,
           :approved_by, :approved_at, :created_by)`
      )
      .run({
        driver_id: driverId,
        leave_type: type,
        from_date: from,
        to_date: to,
        days: computeDays(type, from, to, halfDayFactor),
        reason: optionalString(input.reason, 'Reason', 300),
        status,
        approved_by: status === 'APPROVED' ? actor.id || null : null,
        approved_at: status === 'APPROVED' ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null,
        created_by: actor.id || null
      });

    auditService.record(actor, 'LEAVE_CREATE', 'leaves', result.lastInsertRowid, {
      driver_id: driverId,
      type,
      from,
      to
    });
    return leaveService.get(result.lastInsertRowid);
  },

  update(actor: Actor, id: number, input: Partial<Leave>): LeaveRow {
    const db = getDb();
    const existing = leaveService.get(requireId(id, 'Leave'));
    const type = requireEnum<LeaveType>(input.leave_type ?? existing.leave_type, 'Leave type', LEAVE_TYPES);
    const from = input.from_date ? requireDate(input.from_date, 'From date') : existing.from_date;
    const to = type === 'HALF_DAY' ? from : input.to_date ? requireDate(input.to_date, 'To date') : existing.to_date;
    if (to < from) throw Errors.validation('The end date cannot be earlier than the start date.');

    const overlap = db
      .prepare(
        `SELECT id FROM leaves
          WHERE driver_id = :driver AND id <> :id AND status <> 'REJECTED'
            AND from_date <= :to AND to_date >= :from LIMIT 1`
      )
      .get<{ id: number }>({ driver: existing.driver_id, id, from, to });
    if (overlap) throw Errors.conflict('Another leave record already covers part of this period.');

    const halfDayFactor = settingsService.getAll().salary.half_day_factor;
    db.prepare(
      `UPDATE leaves SET leave_type = :type, from_date = :from, to_date = :to, days = :days,
         reason = :reason, updated_at = datetime('now','localtime')
       WHERE id = :id`
    ).run({
      id,
      type,
      from,
      to,
      days: computeDays(type, from, to, halfDayFactor),
      reason: optionalString(input.reason ?? existing.reason, 'Reason', 300)
    });

    auditService.record(actor, 'LEAVE_UPDATE', 'leaves', id);
    return leaveService.get(id);
  },

  setStatus(actor: Actor, id: number, status: 'APPROVED' | 'REJECTED' | 'PENDING'): LeaveRow {
    leaveService.get(requireId(id, 'Leave'));
    getDb()
      .prepare(
        `UPDATE leaves SET status = :status,
           approved_by = CASE WHEN :status = 'APPROVED' THEN :user ELSE NULL END,
           approved_at = CASE WHEN :status = 'APPROVED' THEN datetime('now','localtime') ELSE NULL END,
           updated_at = datetime('now','localtime')
         WHERE id = :id`
      )
      .run({ id, status, user: actor.id || null });
    auditService.record(actor, `LEAVE_${status}`, 'leaves', id);
    return leaveService.get(id);
  },

  remove(actor: Actor, id: number): void {
    const leave = leaveService.get(requireId(id, 'Leave'));
    getDb().prepare('DELETE FROM leaves WHERE id = ?').run([id]);
    auditService.record(actor, 'LEAVE_DELETE', 'leaves', id, {
      driver_id: leave.driver_id,
      from: leave.from_date
    });
  },

  forDriver(driverId: number): LeaveRow[] {
    return getDb()
      .prepare(`${SELECT_ROW} WHERE l.driver_id = ? ORDER BY l.from_date DESC`)
      .all<LeaveRow>([driverId]);
  },

  /** Leave-type totals for a period; drives the Leave report summary. */
  summary(from: string, to: string, branchId?: number | null): { leave_type: string; days: number; count: number }[] {
    const filter = branchId ? 'AND d.branch_id = :branch' : '';
    return getDb()
      .prepare(
        `SELECT l.leave_type, SUM(l.days) AS days, COUNT(*) AS count
           FROM leaves l JOIN drivers d ON d.id = l.driver_id
          WHERE l.status = 'APPROVED' AND l.from_date <= :to AND l.to_date >= :from ${filter}
          GROUP BY l.leave_type ORDER BY l.leave_type`
      )
      .all<{ leave_type: string; days: number; count: number }>(
        branchId ? { from, to, branch: branchId } : { from, to }
      );
  }
};
