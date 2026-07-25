import { copyFileSync, existsSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import type { Driver, DriverRow, DriverTransferRow, ListQuery, Paged } from '@shared/types';
import { DRIVER_STATUSES, type DriverStatus } from '@shared/constants';
import { getDb, nextSequence } from '../db';
import { Errors } from '../utils/errors';
import { photosDir } from '../utils/paths';
import { today } from '../utils/dates';
import {
  assertDateOrder,
  optionalAadhaar,
  optionalDate,
  optionalId,
  optionalMobile,
  optionalNumber,
  optionalPan,
  optionalString,
  requireDate,
  requireEnum,
  requireId,
  requireMobile,
  requireString
} from '../utils/validate';
import { auditService } from './audit.service';
import { addFilter, likeTerm, newPlan, runPaged, whereClause, type Actor } from './common';

/**
 * Driver master. `driver_code` is generated from the DRIVER sequence and is the
 * identifier printed on salary slips, so it is never reused or edited.
 */

const SELECT_ROW = `
  SELECT d.*, b.name AS branch_name,
         (SELECT v.vehicle_no FROM allocations a
            JOIN vehicles v ON v.id = a.vehicle_id
           WHERE a.driver_id = d.id AND a.to_date IS NULL
           ORDER BY a.from_date DESC LIMIT 1) AS current_vehicle
    FROM drivers d
    LEFT JOIN branches b ON b.id = d.branch_id`;

function mapInput(input: Partial<Driver>, isUpdate: boolean): Record<string, unknown> {
  const joining = optionalDate(input.joining_date, 'Joining date');
  const leaving = optionalDate(input.leaving_date, 'Leaving date');
  if (joining && leaving) assertDateOrder(joining, leaving, 'joining date', 'Leaving date');

  const monthly = optionalNumber(input.monthly_salary, 'Monthly salary', { min: 0, max: 100_000_000 });
  let perDay = optionalNumber(input.per_day_salary, 'Per day salary', { min: 0, max: 1_000_000 });
  // A missing per-day rate is derived from the monthly salary on a 30-day month,
  // which is the convention used across the Indian transport industry.
  if (!perDay && monthly) perDay = Math.round((monthly / 30) * 100) / 100;

  return {
    name: requireString(input.name, 'Driver name', 120),
    father_name: optionalString(input.father_name, 'Father name', 120),
    dob: optionalDate(input.dob, 'Date of birth'),
    mobile: requireMobile(input.mobile),
    alternate_mobile: optionalMobile(input.alternate_mobile, 'Alternate number'),
    emergency_contact: optionalMobile(input.emergency_contact, 'Emergency contact'),
    aadhaar_no: optionalAadhaar(input.aadhaar_no),
    pan_no: optionalPan(input.pan_no),
    licence_no: optionalString(input.licence_no, 'Licence number', 40),
    licence_expiry: optionalDate(input.licence_expiry, 'Licence expiry'),
    joining_date: isUpdate ? joining : (joining ?? today()),
    leaving_date: leaving,
    branch_id: optionalId(input.branch_id, 'Branch'),
    department: optionalString(input.department, 'Department', 60),
    category: optionalString(input.category, 'Driver category', 60),
    blood_group: optionalString(input.blood_group, 'Blood group', 10),
    address: optionalString(input.address, 'Address', 500),
    monthly_salary: monthly,
    per_day_salary: perDay,
    status: requireEnum<DriverStatus>(input.status ?? 'ACTIVE', 'Status', DRIVER_STATUSES),
    remarks: optionalString(input.remarks, 'Remarks', 500)
  };
}

export const driverService = {
  list(query: ListQuery = {}): Paged<DriverRow> {
    const plan = newPlan();
    if (query.search) {
      addFilter(
        plan,
        `(d.name LIKE :search ESCAPE '\\' OR d.driver_code LIKE :search ESCAPE '\\'
          OR d.mobile LIKE :search ESCAPE '\\' OR d.licence_no LIKE :search ESCAPE '\\'
          OR d.aadhaar_no LIKE :search ESCAPE '\\' OR d.father_name LIKE :search ESCAPE '\\')`,
        { search: likeTerm(query.search) }
      );
    }
    if (query.branch_id) addFilter(plan, 'd.branch_id = :branch_id', { branch_id: query.branch_id });
    if (query.status) addFilter(plan, 'd.status = :status', { status: query.status });
    if (query.category) addFilter(plan, 'd.category = :category', { category: query.category });
    if (!query.include_inactive && !query.status) addFilter(plan, "d.status <> 'TERMINATED'", {});

    const where = whereClause(plan);
    return runPaged<DriverRow>(
      `${SELECT_ROW} ${where}`,
      `SELECT COUNT(*) AS c FROM drivers d ${where}`,
      plan,
      query,
      {
        driver_code: 'd.driver_code',
        name: 'd.name',
        mobile: 'd.mobile',
        branch_name: 'b.name',
        status: 'd.status',
        joining_date: 'd.joining_date',
        monthly_salary: 'd.monthly_salary'
      },
      'd.name'
    );
  },

  /** Compact list for dropdowns - id, code and name only. */
  options(branchId?: number | null): { id: number; driver_code: string; name: string; branch_id: number | null }[] {
    const db = getDb();
    if (branchId) {
      return db
        .prepare(
          `SELECT id, driver_code, name, branch_id FROM drivers
            WHERE status = 'ACTIVE' AND branch_id = ? ORDER BY name`
        )
        .all([branchId]);
    }
    return db
      .prepare("SELECT id, driver_code, name, branch_id FROM drivers WHERE status = 'ACTIVE' ORDER BY name")
      .all();
  },

  get(id: number): DriverRow {
    const row = getDb()
      .prepare(`${SELECT_ROW} WHERE d.id = ?`)
      .get<DriverRow>([requireId(id, 'Driver')]);
    if (!row) throw Errors.notFound('Driver');
    return row;
  },

  getByCode(code: string): DriverRow | undefined {
    return getDb().prepare(`${SELECT_ROW} WHERE d.driver_code = ? COLLATE NOCASE`).get<DriverRow>([code]);
  },

  create(actor: Actor, input: Partial<Driver>): DriverRow {
    const db = getDb();
    const values = mapInput(input, false);

    return db.transaction(() => {
      const code = nextSequence('DRIVER');
      const result = db
        .prepare(
          `INSERT INTO drivers (driver_code, name, father_name, dob, mobile, alternate_mobile,
             emergency_contact, aadhaar_no, pan_no, licence_no, licence_expiry, joining_date,
             leaving_date, branch_id, department, category, blood_group, address,
             monthly_salary, per_day_salary, status, remarks)
           VALUES (:driver_code, :name, :father_name, :dob, :mobile, :alternate_mobile,
             :emergency_contact, :aadhaar_no, :pan_no, :licence_no, :licence_expiry, :joining_date,
             :leaving_date, :branch_id, :department, :category, :blood_group, :address,
             :monthly_salary, :per_day_salary, :status, :remarks)`
        )
        .run({ ...values, driver_code: code });

      const id = result.lastInsertRowid;
      if (input.photo_path) driverService.attachPhotoPath(id, input.photo_path);
      auditService.record(actor, 'DRIVER_CREATE', 'drivers', id, { code, name: values.name });
      return driverService.get(id);
    });
  },

  update(actor: Actor, id: number, input: Partial<Driver>): DriverRow {
    const db = getDb();
    const existing = driverService.get(requireId(id, 'Driver'));
    const values = mapInput({ ...input }, true);

    return db.transaction(() => {
      db.prepare(
        `UPDATE drivers SET name = :name, father_name = :father_name, dob = :dob, mobile = :mobile,
           alternate_mobile = :alternate_mobile, emergency_contact = :emergency_contact,
           aadhaar_no = :aadhaar_no, pan_no = :pan_no, licence_no = :licence_no,
           licence_expiry = :licence_expiry, joining_date = :joining_date, leaving_date = :leaving_date,
           branch_id = :branch_id, department = :department, category = :category,
           blood_group = :blood_group, address = :address, monthly_salary = :monthly_salary,
           per_day_salary = :per_day_salary, status = :status, remarks = :remarks,
           updated_at = datetime('now','localtime')
         WHERE id = :id`
      ).run({ ...values, id, joining_date: values.joining_date ?? existing.joining_date });

      // Moving a driver to another branch is a transfer, and transfers are history.
      const newBranch = values.branch_id as number | null;
      if ((existing.branch_id ?? null) !== (newBranch ?? null)) {
        db.prepare(
          `INSERT INTO driver_transfers (driver_id, from_branch_id, to_branch_id, transfer_date, reason, created_by)
           VALUES (:driver_id, :from_branch_id, :to_branch_id, :transfer_date, :reason, :created_by)`
        ).run({
          driver_id: id,
          from_branch_id: existing.branch_id,
          to_branch_id: newBranch,
          transfer_date: today(),
          reason: 'Branch changed from driver master',
          created_by: actor.id || null
        });
      }

      // A driver who leaves must not stay attached to a vehicle.
      if (values.status !== 'ACTIVE' && existing.status === 'ACTIVE') {
        driverService.releaseVehicles(id, (values.leaving_date as string | null) ?? today());
      }

      auditService.record(actor, 'DRIVER_UPDATE', 'drivers', id, { code: existing.driver_code });
      return driverService.get(id);
    });
  },

  remove(actor: Actor, id: number): void {
    const db = getDb();
    const driver = driverService.get(requireId(id, 'Driver'));
    const payroll = db
      .prepare('SELECT COUNT(*) AS c FROM payroll_items WHERE driver_id = ?')
      .get<{ c: number }>([id]);
    if ((payroll?.c ?? 0) > 0) {
      throw Errors.conflict(
        'This driver appears in generated payroll and cannot be deleted. Set the status to Resigned instead.'
      );
    }
    db.transaction(() => {
      driverService.releaseVehicles(id, today());
      db.prepare('DELETE FROM drivers WHERE id = ?').run([id]);
    });
    auditService.record(actor, 'DRIVER_DELETE', 'drivers', id, { code: driver.driver_code });
  },

  /** Closes open allocations and clears the driver from vehicle masters. */
  releaseVehicles(driverId: number, endDate: string): void {
    const db = getDb();
    db.prepare('UPDATE allocations SET to_date = :end WHERE driver_id = :id AND to_date IS NULL').run({
      end: endDate,
      id: driverId
    });
    db.prepare(
      `UPDATE vehicles SET current_driver_id = NULL, current_driver_since = NULL,
         status = CASE WHEN status = 'RUNNING' THEN 'IDLE' ELSE status END,
         updated_at = datetime('now','localtime')
       WHERE current_driver_id = ?`
    ).run([driverId]);
  },

  transfer(
    actor: Actor,
    input: { driver_id: number; to_branch_id: number; transfer_date?: string; reason?: string }
  ): DriverTransferRow {
    const db = getDb();
    const driver = driverService.get(requireId(input.driver_id, 'Driver'));
    const toBranch = requireId(input.to_branch_id, 'Destination branch');
    if (driver.branch_id === toBranch) throw Errors.validation('The driver is already in this branch.');
    const date = input.transfer_date ? requireDate(input.transfer_date, 'Transfer date') : today();

    const id = db.transaction(() => {
      const result = db
        .prepare(
          `INSERT INTO driver_transfers (driver_id, from_branch_id, to_branch_id, transfer_date, reason, created_by)
           VALUES (:driver_id, :from_branch_id, :to_branch_id, :transfer_date, :reason, :created_by)`
        )
        .run({
          driver_id: driver.id,
          from_branch_id: driver.branch_id,
          to_branch_id: toBranch,
          transfer_date: date,
          reason: optionalString(input.reason, 'Reason', 300),
          created_by: actor.id || null
        });
      db.prepare("UPDATE drivers SET branch_id = :branch, updated_at = datetime('now','localtime') WHERE id = :id").run(
        { branch: toBranch, id: driver.id }
      );
      return result.lastInsertRowid;
    });

    auditService.record(actor, 'DRIVER_TRANSFER', 'drivers', driver.id, {
      from: driver.branch_id,
      to: toBranch,
      date
    });
    return driverService.getTransfer(id);
  },

  getTransfer(id: number): DriverTransferRow {
    const row = getDb()
      .prepare(
        `SELECT t.*, d.name AS driver_name, d.driver_code,
                fb.name AS from_branch_name, tb.name AS to_branch_name
           FROM driver_transfers t
           JOIN drivers d ON d.id = t.driver_id
           LEFT JOIN branches fb ON fb.id = t.from_branch_id
           LEFT JOIN branches tb ON tb.id = t.to_branch_id
          WHERE t.id = ?`
      )
      .get<DriverTransferRow>([id]);
    if (!row) throw Errors.notFound('Transfer');
    return row;
  },

  listTransfers(query: ListQuery = {}): Paged<DriverTransferRow> {
    const plan = newPlan();
    if (query.driver_id) addFilter(plan, 't.driver_id = :driver_id', { driver_id: query.driver_id });
    if (query.branch_id) {
      addFilter(plan, '(t.from_branch_id = :branch_id OR t.to_branch_id = :branch_id)', {
        branch_id: query.branch_id
      });
    }
    if (query.from_date) addFilter(plan, 't.transfer_date >= :from_date', { from_date: query.from_date });
    if (query.to_date) addFilter(plan, 't.transfer_date <= :to_date', { to_date: query.to_date });
    if (query.search) {
      addFilter(plan, `(d.name LIKE :search ESCAPE '\\' OR d.driver_code LIKE :search ESCAPE '\\')`, {
        search: likeTerm(query.search)
      });
    }
    const where = whereClause(plan);
    return runPaged<DriverTransferRow>(
      `SELECT t.*, d.name AS driver_name, d.driver_code,
              fb.name AS from_branch_name, tb.name AS to_branch_name
         FROM driver_transfers t
         JOIN drivers d ON d.id = t.driver_id
         LEFT JOIN branches fb ON fb.id = t.from_branch_id
         LEFT JOIN branches tb ON tb.id = t.to_branch_id ${where}`,
      `SELECT COUNT(*) AS c FROM driver_transfers t JOIN drivers d ON d.id = t.driver_id ${where}`,
      plan,
      { ...query, sort_dir: query.sort_dir ?? 'desc' },
      { transfer_date: 't.transfer_date', driver_name: 'd.name' },
      't.transfer_date'
    );
  },

  /** Stores an imported photograph inside the data folder and links it. */
  savePhoto(actor: Actor, driverId: number, fileName: string, base64: string): string {
    const driver = driverService.get(driverId);
    const ext = (extname(fileName) || '.jpg').toLowerCase();
    if (!['.png', '.jpg', '.jpeg', '.bmp'].includes(ext)) {
      throw Errors.validation('Photo must be a PNG, JPG or BMP image.');
    }
    const target = join(photosDir(), `${driver.driver_code}${ext}`);
    writeFileSync(target, Buffer.from(base64, 'base64'));
    driverService.attachPhotoPath(driverId, target);
    auditService.record(actor, 'DRIVER_PHOTO', 'drivers', driverId);
    return target;
  },

  /** Copies a photo that already exists on disk into the managed folder. */
  attachPhotoPath(driverId: number, sourcePath: string): void {
    let stored = sourcePath;
    const managedRoot = photosDir();
    if (existsSync(sourcePath) && !sourcePath.startsWith(managedRoot)) {
      const driver = getDb()
        .prepare('SELECT driver_code FROM drivers WHERE id = ?')
        .get<{ driver_code: string }>([driverId]);
      const ext = extname(sourcePath) || '.jpg';
      stored = join(managedRoot, `${driver?.driver_code ?? driverId}${ext}`);
      copyFileSync(sourcePath, stored);
    }
    getDb().prepare('UPDATE drivers SET photo_path = :path WHERE id = :id').run({ path: stored, id: driverId });
  },

  getPhotoDataUrl(driverId: number): string | null {
    const row = getDb().prepare('SELECT photo_path FROM drivers WHERE id = ?').get<{ photo_path: string }>([driverId]);
    if (!row?.photo_path || !existsSync(row.photo_path)) return null;
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { readFileSync } = require('node:fs');
    const ext = extname(row.photo_path).toLowerCase().replace('.', '') || 'jpeg';
    return `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${readFileSync(row.photo_path).toString('base64')}`;
  }
};
