import type { ListQuery, Paged, Vehicle, VehicleRow } from '@shared/types';
import { VEHICLE_STATUSES, VEHICLE_TYPES, type VehicleStatus } from '@shared/constants';
import { getDb } from '../db';
import { Errors } from '../utils/errors';
import { today } from '../utils/dates';
import {
  optionalDate,
  optionalId,
  optionalString,
  requireEnum,
  requireId,
  requireString
} from '../utils/validate';
import { auditService } from './audit.service';
import { addFilter, likeTerm, newPlan, runPaged, whereClause, type Actor } from './common';

/**
 * Vehicle master. `current_driver_id` is a denormalised convenience column kept
 * in sync by the handover service - `allocations` remains the source of truth.
 */

const SELECT_ROW = `
  SELECT v.*, b.name AS branch_name, d.name AS current_driver_name, d.driver_code AS current_driver_code
    FROM vehicles v
    LEFT JOIN branches b ON b.id = v.branch_id
    LEFT JOIN drivers d ON d.id = v.current_driver_id`;

function normalizeVehicleNo(value: unknown): string {
  return requireString(value, 'Vehicle number', 20).toUpperCase().replace(/\s+/g, '');
}

function mapInput(input: Partial<Vehicle>): Record<string, unknown> {
  return {
    vehicle_no: normalizeVehicleNo(input.vehicle_no),
    vehicle_type: requireString(input.vehicle_type ?? 'TRUCK', 'Vehicle type', 30).toUpperCase(),
    model: optionalString(input.model, 'Model', 80),
    owner_name: optionalString(input.owner_name, 'Owner', 120),
    engine_no: optionalString(input.engine_no, 'Engine number', 50),
    chassis_no: optionalString(input.chassis_no, 'Chassis number', 50),
    insurance_expiry: optionalDate(input.insurance_expiry, 'Insurance expiry'),
    fitness_expiry: optionalDate(input.fitness_expiry, 'Fitness expiry'),
    permit_expiry: optionalDate(input.permit_expiry, 'Permit expiry'),
    puc_expiry: optionalDate(input.puc_expiry, 'PUC expiry'),
    branch_id: optionalId(input.branch_id, 'Branch'),
    status: requireEnum<VehicleStatus>(input.status ?? 'IDLE', 'Status', VEHICLE_STATUSES),
    remarks: optionalString(input.remarks, 'Remarks', 500)
  };
}

export const vehicleService = {
  list(query: ListQuery = {}): Paged<VehicleRow> {
    const plan = newPlan();
    if (query.search) {
      addFilter(
        plan,
        `(v.vehicle_no LIKE :search ESCAPE '\\' OR v.model LIKE :search ESCAPE '\\'
          OR v.owner_name LIKE :search ESCAPE '\\' OR v.engine_no LIKE :search ESCAPE '\\'
          OR v.chassis_no LIKE :search ESCAPE '\\' OR d.name LIKE :search ESCAPE '\\')`,
        { search: likeTerm(query.search) }
      );
    }
    if (query.branch_id) addFilter(plan, 'v.branch_id = :branch_id', { branch_id: query.branch_id });
    if (query.status) addFilter(plan, 'v.status = :status', { status: query.status });
    if (query.category) addFilter(plan, 'v.vehicle_type = :vehicle_type', { vehicle_type: query.category });

    const where = whereClause(plan);
    return runPaged<VehicleRow>(
      `${SELECT_ROW} ${where}`,
      `SELECT COUNT(*) AS c FROM vehicles v LEFT JOIN drivers d ON d.id = v.current_driver_id ${where}`,
      plan,
      query,
      {
        vehicle_no: 'v.vehicle_no',
        vehicle_type: 'v.vehicle_type',
        status: 'v.status',
        branch_name: 'b.name',
        current_driver_name: 'd.name',
        insurance_expiry: 'v.insurance_expiry'
      },
      'v.vehicle_no'
    );
  },

  options(branchId?: number | null): { id: number; vehicle_no: string; branch_id: number | null }[] {
    const db = getDb();
    if (branchId) {
      return db
        .prepare(
          `SELECT id, vehicle_no, branch_id FROM vehicles
            WHERE status NOT IN ('SOLD') AND branch_id = ? ORDER BY vehicle_no`
        )
        .all([branchId]);
    }
    return db
      .prepare("SELECT id, vehicle_no, branch_id FROM vehicles WHERE status NOT IN ('SOLD') ORDER BY vehicle_no")
      .all();
  },

  get(id: number): VehicleRow {
    const row = getDb().prepare(`${SELECT_ROW} WHERE v.id = ?`).get<VehicleRow>([requireId(id, 'Vehicle')]);
    if (!row) throw Errors.notFound('Vehicle');
    return row;
  },

  getByNumber(vehicleNo: string): VehicleRow | undefined {
    return getDb()
      .prepare(`${SELECT_ROW} WHERE v.vehicle_no = ? COLLATE NOCASE`)
      .get<VehicleRow>([String(vehicleNo).toUpperCase().replace(/\s+/g, '')]);
  },

  create(actor: Actor, input: Partial<Vehicle>): VehicleRow {
    const values = mapInput(input);
    if (!VEHICLE_TYPES.includes(values.vehicle_type as never) && String(values.vehicle_type).length > 30) {
      throw Errors.validation('Vehicle type is not valid.');
    }
    const result = getDb()
      .prepare(
        `INSERT INTO vehicles (vehicle_no, vehicle_type, model, owner_name, engine_no, chassis_no,
           insurance_expiry, fitness_expiry, permit_expiry, puc_expiry, branch_id, status, remarks)
         VALUES (:vehicle_no, :vehicle_type, :model, :owner_name, :engine_no, :chassis_no,
           :insurance_expiry, :fitness_expiry, :permit_expiry, :puc_expiry, :branch_id, :status, :remarks)`
      )
      .run(values);
    auditService.record(actor, 'VEHICLE_CREATE', 'vehicles', result.lastInsertRowid, {
      vehicle_no: values.vehicle_no
    });
    return vehicleService.get(result.lastInsertRowid);
  },

  update(actor: Actor, id: number, input: Partial<Vehicle>): VehicleRow {
    const existing = vehicleService.get(requireId(id, 'Vehicle'));
    const values = mapInput(input);
    const db = getDb();

    db.transaction(() => {
      db.prepare(
        `UPDATE vehicles SET vehicle_no = :vehicle_no, vehicle_type = :vehicle_type, model = :model,
           owner_name = :owner_name, engine_no = :engine_no, chassis_no = :chassis_no,
           insurance_expiry = :insurance_expiry, fitness_expiry = :fitness_expiry,
           permit_expiry = :permit_expiry, puc_expiry = :puc_expiry, branch_id = :branch_id,
           status = :status, remarks = :remarks, updated_at = datetime('now','localtime')
         WHERE id = :id`
      ).run({ ...values, id });

      // A vehicle that leaves the fleet releases its driver and closes history.
      if (['SOLD', 'OFF_ROAD'].includes(values.status as string) && existing.current_driver_id) {
        db.prepare('UPDATE allocations SET to_date = :end WHERE vehicle_id = :id AND to_date IS NULL').run({
          end: today(),
          id
        });
        db.prepare('UPDATE vehicles SET current_driver_id = NULL, current_driver_since = NULL WHERE id = ?').run([id]);
      }
    });

    auditService.record(actor, 'VEHICLE_UPDATE', 'vehicles', id, { vehicle_no: values.vehicle_no });
    return vehicleService.get(id);
  },

  remove(actor: Actor, id: number): void {
    const db = getDb();
    const vehicle = vehicleService.get(requireId(id, 'Vehicle'));
    const handovers = db
      .prepare('SELECT COUNT(*) AS c FROM handovers WHERE vehicle_id = ?')
      .get<{ c: number }>([id]);
    if ((handovers?.c ?? 0) > 0) {
      throw Errors.conflict(
        'This vehicle has handover history and cannot be deleted. Set its status to Sold or Off Road instead.'
      );
    }
    db.prepare('DELETE FROM vehicles WHERE id = ?').run([id]);
    auditService.record(actor, 'VEHICLE_DELETE', 'vehicles', id, { vehicle_no: vehicle.vehicle_no });
  },

  /** Vehicles with no driver attached right now - dashboard card and reports. */
  withoutDriver(branchId?: number | null): VehicleRow[] {
    const plan = newPlan();
    addFilter(plan, "v.current_driver_id IS NULL AND v.status NOT IN ('SOLD')", {});
    if (branchId) addFilter(plan, 'v.branch_id = :branch_id', { branch_id: branchId });
    return getDb()
      .prepare(`${SELECT_ROW} ${whereClause(plan)} ORDER BY v.vehicle_no`)
      .all<VehicleRow>(plan.params);
  }
};
