import type { AllocationRow, Handover, HandoverRow, ListQuery, Paged } from '@shared/types';
import { HANDOVER_REASONS } from '@shared/constants';
import { getDb, nextSequence } from '../db';
import { Errors } from '../utils/errors';
import { addDays, nowTime, today } from '../utils/dates';
import { optionalId, optionalString, requireDate, requireId } from '../utils/validate';
import { auditService } from './audit.service';
import { addFilter, likeTerm, newPlan, runPaged, whereClause, type Actor } from './common';

/**
 * Vehicle handover / takeover.
 *
 * This is the heart of the system: attendance, payroll and every utilisation
 * report are derived from the allocation periods that these transactions
 * produce. The invariants enforced here are:
 *
 *   1. A vehicle has at most one open allocation at any moment.
 *   2. A driver holds at most one vehicle at any moment.
 *   3. Assigning a vehicle closes the previous allocation automatically and
 *      updates `vehicles.current_driver_id` / `current_driver_since`.
 *   4. Nothing is ever deleted silently - history is kept forever, and only the
 *      most recent transaction of a vehicle can be reversed.
 */

const SELECT_ROW = `
  SELECT h.*, v.vehicle_no,
         od.name AS old_driver_name, od.driver_code AS old_driver_code,
         nd.name AS new_driver_name, nd.driver_code AS new_driver_code,
         b.name AS branch_name, u.full_name AS created_by_name
    FROM handovers h
    JOIN vehicles v ON v.id = h.vehicle_id
    LEFT JOIN drivers od ON od.id = h.old_driver_id
    LEFT JOIN drivers nd ON nd.id = h.new_driver_id
    LEFT JOIN branches b ON b.id = h.branch_id
    LEFT JOIN users u ON u.id = h.created_by`;

const SELECT_ALLOCATION = `
  SELECT a.*, v.vehicle_no, d.name AS driver_name, d.driver_code, b.name AS branch_name,
         (julianday(IFNULL(a.to_date, date('now','localtime'))) - julianday(a.from_date) + 1) AS days
    FROM allocations a
    JOIN vehicles v ON v.id = a.vehicle_id
    JOIN drivers d ON d.id = a.driver_id
    LEFT JOIN branches b ON b.id = a.branch_id`;

export interface HandoverInput {
  txn_date?: string;
  txn_time?: string;
  vehicle_id: number;
  old_driver_id?: number | null;
  new_driver_id?: number | null;
  handover_date?: string | null;
  takeover_date?: string | null;
  branch_id?: number | null;
  reason?: string;
  remarks?: string | null;
}

export const handoverService = {
  list(query: ListQuery = {}): Paged<HandoverRow> {
    const plan = newPlan();
    if (query.vehicle_id) addFilter(plan, 'h.vehicle_id = :vehicle_id', { vehicle_id: query.vehicle_id });
    if (query.driver_id) {
      addFilter(plan, '(h.old_driver_id = :driver_id OR h.new_driver_id = :driver_id)', {
        driver_id: query.driver_id
      });
    }
    if (query.branch_id) addFilter(plan, 'h.branch_id = :branch_id', { branch_id: query.branch_id });
    if (query.from_date) addFilter(plan, 'h.txn_date >= :from_date', { from_date: query.from_date });
    if (query.to_date) addFilter(plan, 'h.txn_date <= :to_date', { to_date: query.to_date });
    if (query.search) {
      addFilter(
        plan,
        `(h.txn_no LIKE :search ESCAPE '\\' OR v.vehicle_no LIKE :search ESCAPE '\\'
          OR od.name LIKE :search ESCAPE '\\' OR nd.name LIKE :search ESCAPE '\\')`,
        { search: likeTerm(query.search) }
      );
    }

    const where = whereClause(plan);
    return runPaged<HandoverRow>(
      `${SELECT_ROW} ${where}`,
      `SELECT COUNT(*) AS c FROM handovers h
         JOIN vehicles v ON v.id = h.vehicle_id
         LEFT JOIN drivers od ON od.id = h.old_driver_id
         LEFT JOIN drivers nd ON nd.id = h.new_driver_id ${where}`,
      plan,
      { ...query, sort_dir: query.sort_dir ?? 'desc' },
      {
        txn_no: 'h.txn_no',
        txn_date: 'h.txn_date',
        vehicle_no: 'v.vehicle_no',
        new_driver_name: 'nd.name',
        old_driver_name: 'od.name'
      },
      'h.txn_date'
    );
  },

  get(id: number): HandoverRow {
    const row = getDb().prepare(`${SELECT_ROW} WHERE h.id = ?`).get<HandoverRow>([id]);
    if (!row) throw Errors.notFound('Handover transaction');
    return row;
  },

  /**
   * Records a handover/takeover and rewrites the affected allocation periods.
   * Passing `new_driver_id = null` means "the vehicle is returned to the fleet"
   * (workshop, idle, driver on leave).
   */
  create(actor: Actor, input: HandoverInput): HandoverRow {
    const db = getDb();
    const vehicleId = requireId(input.vehicle_id, 'Vehicle');
    const txnDate = input.txn_date ? requireDate(input.txn_date, 'Date') : today();
    const txnTime = optionalString(input.txn_time, 'Time', 8) ?? nowTime();
    const takeoverDate = input.takeover_date ? requireDate(input.takeover_date, 'Takeover date') : txnDate;
    const handoverDate = input.handover_date ? requireDate(input.handover_date, 'Handover date') : txnDate;
    const newDriverId = optionalId(input.new_driver_id, 'New driver');
    const reason = (optionalString(input.reason, 'Reason', 40) ?? 'NEW_ALLOCATION').toUpperCase();
    const remarks = optionalString(input.remarks, 'Remarks', 500);

    const vehicle = db
      .prepare('SELECT id, vehicle_no, branch_id, current_driver_id, status FROM vehicles WHERE id = ?')
      .get<{ id: number; vehicle_no: string; branch_id: number | null; current_driver_id: number | null; status: string }>(
        [vehicleId]
      );
    if (!vehicle) throw Errors.notFound('Vehicle');
    if (vehicle.status === 'SOLD') throw Errors.conflict('This vehicle is marked as sold and cannot be allocated.');

    const branchId = optionalId(input.branch_id, 'Branch') ?? vehicle.branch_id;
    // The old driver is whoever currently holds the vehicle; the caller may pass
    // it explicitly for back-dated data entry, but the master always wins when
    // the two disagree and no explicit value was supplied.
    const oldDriverId = optionalId(input.old_driver_id, 'Old driver') ?? vehicle.current_driver_id;

    if (newDriverId && oldDriverId === newDriverId) {
      throw Errors.validation('The new driver already holds this vehicle.');
    }
    if (!newDriverId && !oldDriverId) {
      throw Errors.validation('Select the driver taking over the vehicle.');
    }

    if (newDriverId) {
      const driver = db
        .prepare('SELECT id, name, status FROM drivers WHERE id = ?')
        .get<{ id: number; name: string; status: string }>([newDriverId]);
      if (!driver) throw Errors.notFound('New driver');
      if (driver.status !== 'ACTIVE') {
        throw Errors.conflict(`${driver.name} is not an active driver and cannot take a vehicle.`);
      }
    }

    // Back-dating before the last transaction would corrupt the period history.
    const lastOpen = db
      .prepare('SELECT id, driver_id, from_date FROM allocations WHERE vehicle_id = ? AND to_date IS NULL')
      .get<{ id: number; driver_id: number; from_date: string }>([vehicleId]);
    if (lastOpen && takeoverDate < lastOpen.from_date) {
      throw Errors.conflict(
        `The current allocation of ${vehicle.vehicle_no} starts on ${lastOpen.from_date}. ` +
          'Choose a takeover date on or after that date.'
      );
    }

    const id = db.transaction(() => {
      const txnNo = nextSequence('HANDOVER');
      const result = db
        .prepare(
          `INSERT INTO handovers (txn_no, txn_date, txn_time, vehicle_id, old_driver_id, new_driver_id,
             handover_date, takeover_date, branch_id, reason, remarks, created_by)
           VALUES (:txn_no, :txn_date, :txn_time, :vehicle_id, :old_driver_id, :new_driver_id,
             :handover_date, :takeover_date, :branch_id, :reason, :remarks, :created_by)`
        )
        .run({
          txn_no: txnNo,
          txn_date: txnDate,
          txn_time: txnTime,
          vehicle_id: vehicleId,
          old_driver_id: oldDriverId,
          new_driver_id: newDriverId,
          handover_date: handoverDate,
          takeover_date: newDriverId ? takeoverDate : null,
          branch_id: branchId,
          reason: HANDOVER_REASONS.includes(reason as never) ? reason : 'OTHER',
          remarks,
          created_by: actor.id || null
        });
      const handoverId = result.lastInsertRowid;

      // 1. Close the vehicle's open allocation on the handover date.
      if (lastOpen) {
        const closeDate = handoverDate < lastOpen.from_date ? lastOpen.from_date : handoverDate;
        db.prepare(
          'UPDATE allocations SET to_date = :to_date, close_handover_id = :hid WHERE id = :id'
        ).run({ to_date: closeDate, hid: handoverId, id: lastOpen.id });
      }

      if (newDriverId) {
        // 2. The incoming driver cannot keep another vehicle: close that period
        //    the day before the takeover so no day has two vehicles.
        const driverOpen = db
          .prepare('SELECT id, from_date FROM allocations WHERE driver_id = ? AND to_date IS NULL')
          .all<{ id: number; from_date: string }>([newDriverId]);
        for (const open of driverOpen) {
          const previousDay = addDays(takeoverDate, -1);
          const closeDate = previousDay < open.from_date ? open.from_date : previousDay;
          db.prepare('UPDATE allocations SET to_date = :to_date, close_handover_id = :hid WHERE id = :id').run({
            to_date: closeDate,
            hid: handoverId,
            id: open.id
          });
          db.prepare(
            `UPDATE vehicles SET current_driver_id = NULL, current_driver_since = NULL,
               status = CASE WHEN status = 'RUNNING' THEN 'IDLE' ELSE status END
             WHERE current_driver_id = :driver AND id <> :vehicle`
          ).run({ driver: newDriverId, vehicle: vehicleId });
        }

        // 3. Open the new allocation period.
        db.prepare(
          `INSERT INTO allocations (vehicle_id, driver_id, from_date, to_date, branch_id, handover_id)
           VALUES (:vehicle_id, :driver_id, :from_date, NULL, :branch_id, :handover_id)`
        ).run({
          vehicle_id: vehicleId,
          driver_id: newDriverId,
          from_date: takeoverDate,
          branch_id: branchId,
          handover_id: handoverId
        });

        // 4. Keep the vehicle master in sync.
        db.prepare(
          `UPDATE vehicles SET current_driver_id = :driver, current_driver_since = :since,
             status = CASE WHEN status IN ('IDLE','RUNNING') THEN 'RUNNING' ELSE status END,
             updated_at = datetime('now','localtime')
           WHERE id = :id`
        ).run({ driver: newDriverId, since: takeoverDate, id: vehicleId });
      } else {
        db.prepare(
          `UPDATE vehicles SET current_driver_id = NULL, current_driver_since = NULL,
             status = CASE WHEN status = 'RUNNING' THEN 'IDLE' ELSE status END,
             updated_at = datetime('now','localtime')
           WHERE id = :id`
        ).run({ id: vehicleId });
      }

      return handoverId;
    });

    auditService.record(actor, 'HANDOVER_CREATE', 'handovers', id, {
      vehicle: vehicle.vehicle_no,
      old_driver_id: oldDriverId,
      new_driver_id: newDriverId,
      takeover_date: takeoverDate
    });
    return handoverService.get(id);
  },

  /**
   * Reverses a transaction. Only the newest transaction of a vehicle may be
   * removed, otherwise the allocation chain behind it would break.
   */
  remove(actor: Actor, id: number): void {
    const db = getDb();
    const handover = handoverService.get(requireId(id, 'Handover'));

    const newer = db
      .prepare('SELECT COUNT(*) AS c FROM handovers WHERE vehicle_id = ? AND id > ?')
      .get<{ c: number }>([handover.vehicle_id, id]);
    if ((newer?.c ?? 0) > 0) {
      throw Errors.conflict(
        'Only the most recent transaction of a vehicle can be reversed. Delete the newer transactions first.'
      );
    }

    const runLocked = db
      .prepare(
        `SELECT COUNT(*) AS c FROM payroll_runs r
          WHERE r.status <> 'DRAFT'
            AND date(r.period_year || '-' || substr('0' || r.period_month, -2) || '-01') >=
                date(:txn_date, 'start of month')`
      )
      .get<{ c: number }>({ txn_date: handover.txn_date });
    if ((runLocked?.c ?? 0) > 0) {
      throw Errors.conflict('Payroll for this period is already finalised, so its attendance cannot change.');
    }

    db.transaction(() => {
      // Remove the period this transaction opened.
      db.prepare('DELETE FROM allocations WHERE handover_id = ?').run([id]);
      // Re-open the periods it closed.
      db.prepare('UPDATE allocations SET to_date = NULL, close_handover_id = NULL WHERE close_handover_id = ?').run([
        id
      ]);
      db.prepare('DELETE FROM handovers WHERE id = ?').run([id]);

      // Rebuild the vehicle master from whatever period is open now.
      const open = db
        .prepare(
          'SELECT driver_id, from_date FROM allocations WHERE vehicle_id = ? AND to_date IS NULL ORDER BY from_date DESC LIMIT 1'
        )
        .get<{ driver_id: number; from_date: string }>([handover.vehicle_id]);
      if (open) {
        db.prepare(
          `UPDATE vehicles SET current_driver_id = :driver, current_driver_since = :since,
             status = CASE WHEN status = 'IDLE' THEN 'RUNNING' ELSE status END WHERE id = :id`
        ).run({ driver: open.driver_id, since: open.from_date, id: handover.vehicle_id });
      } else {
        db.prepare(
          `UPDATE vehicles SET current_driver_id = NULL, current_driver_since = NULL,
             status = CASE WHEN status = 'RUNNING' THEN 'IDLE' ELSE status END WHERE id = :id`
        ).run({ id: handover.vehicle_id });
      }
    });

    auditService.record(actor, 'HANDOVER_DELETE', 'handovers', id, {
      txn_no: handover.txn_no,
      vehicle: handover.vehicle_no
    });
  },

  listAllocations(query: ListQuery = {}): Paged<AllocationRow> {
    const plan = newPlan();
    if (query.driver_id) addFilter(plan, 'a.driver_id = :driver_id', { driver_id: query.driver_id });
    if (query.vehicle_id) addFilter(plan, 'a.vehicle_id = :vehicle_id', { vehicle_id: query.vehicle_id });
    if (query.branch_id) addFilter(plan, 'a.branch_id = :branch_id', { branch_id: query.branch_id });
    if (query.from_date) addFilter(plan, "IFNULL(a.to_date, '9999-12-31') >= :from_date", { from_date: query.from_date });
    if (query.to_date) addFilter(plan, 'a.from_date <= :to_date', { to_date: query.to_date });
    if (query.status === 'OPEN') addFilter(plan, 'a.to_date IS NULL', {});
    if (query.status === 'CLOSED') addFilter(plan, 'a.to_date IS NOT NULL', {});
    if (query.search) {
      addFilter(plan, `(v.vehicle_no LIKE :search ESCAPE '\\' OR d.name LIKE :search ESCAPE '\\')`, {
        search: likeTerm(query.search)
      });
    }

    const where = whereClause(plan);
    return runPaged<AllocationRow>(
      `${SELECT_ALLOCATION} ${where}`,
      `SELECT COUNT(*) AS c FROM allocations a
         JOIN vehicles v ON v.id = a.vehicle_id
         JOIN drivers d ON d.id = a.driver_id ${where}`,
      plan,
      { ...query, sort_dir: query.sort_dir ?? 'desc' },
      { from_date: 'a.from_date', vehicle_no: 'v.vehicle_no', driver_name: 'd.name' },
      'a.from_date'
    );
  },

  /** The vehicle a driver holds on a given date, if any. */
  vehicleOn(driverId: number, date: string): string | null {
    const row = getDb()
      .prepare(
        `SELECT v.vehicle_no FROM allocations a JOIN vehicles v ON v.id = a.vehicle_id
          WHERE a.driver_id = :driver AND a.from_date <= :date AND IFNULL(a.to_date, '9999-12-31') >= :date
          ORDER BY a.from_date DESC LIMIT 1`
      )
      .get<{ vehicle_no: string }>({ driver: driverId, date });
    return row?.vehicle_no ?? null;
  },

  /** Raw handover rows for a specific entity - used by the history screens. */
  forDriver(driverId: number): HandoverRow[] {
    return getDb()
      .prepare(`${SELECT_ROW} WHERE h.old_driver_id = :id OR h.new_driver_id = :id ORDER BY h.txn_date DESC, h.id DESC`)
      .all<HandoverRow>({ id: driverId });
  },

  forVehicle(vehicleId: number): HandoverRow[] {
    return getDb()
      .prepare(`${SELECT_ROW} WHERE h.vehicle_id = ? ORDER BY h.txn_date DESC, h.id DESC`)
      .all<HandoverRow>([vehicleId]);
  },

  allocationsForDriver(driverId: number): AllocationRow[] {
    return getDb()
      .prepare(`${SELECT_ALLOCATION} WHERE a.driver_id = ? ORDER BY a.from_date DESC`)
      .all<AllocationRow>([driverId]);
  },

  allocationsForVehicle(vehicleId: number): AllocationRow[] {
    return getDb()
      .prepare(`${SELECT_ALLOCATION} WHERE a.vehicle_id = ? ORDER BY a.from_date DESC`)
      .all<AllocationRow>([vehicleId]);
  },

  latest(limit = 10): HandoverRow[] {
    return getDb().prepare(`${SELECT_ROW} ORDER BY h.id DESC LIMIT ?`).all<HandoverRow>([limit]);
  }
};

export type { Handover };
