import type { DriverHistory, SearchResultItem, VehicleHistory } from '@shared/types';
import { getDb } from '../db';
import { likeTerm } from './common';
import { driverService } from './driver.service';
import { vehicleService } from './vehicle.service';
import { handoverService } from './handover.service';
import { advanceService } from './advance.service';
import { fineService } from './fine.service';
import { leaveService } from './leave.service';
import { documentService } from './document.service';
import { payrollService } from './payroll.service';

/**
 * History and global search.
 *
 * The history bundles answer the two questions the office actually asks -
 * "everything about this driver" and "everything about this vehicle" - in a
 * single IPC round trip, so the screens stay responsive on large datasets.
 */
export const historyService = {
  driver(driverId: number): DriverHistory {
    return {
      driver: driverService.get(driverId),
      allocations: handoverService.allocationsForDriver(driverId),
      handovers: handoverService.forDriver(driverId),
      transfers: driverService.listTransfers({ driver_id: driverId }).rows,
      advances: advanceService.list({ driver_id: driverId }).rows,
      fines: fineService.list({ driver_id: driverId }).rows,
      leaves: leaveService.forDriver(driverId),
      documents: documentService.list({ driver_id: driverId }).rows,
      payroll: payrollService.historyForDriver(driverId)
    };
  },

  vehicle(vehicleId: number): VehicleHistory {
    return {
      vehicle: vehicleService.get(vehicleId),
      allocations: handoverService.allocationsForVehicle(vehicleId),
      handovers: handoverService.forVehicle(vehicleId),
      fines: fineService.list({ vehicle_id: vehicleId }).rows
    };
  }
};

export const searchService = {
  /**
   * One search box for the whole application: driver name/code/mobile/licence,
   * vehicle number, engine and chassis. Results are ranked so exact matches on
   * an identifier come first.
   */
  global(term: string, limit = 25): SearchResultItem[] {
    const trimmed = (term ?? '').trim();
    if (trimmed.length < 2) return [];
    const db = getDb();
    const like = likeTerm(trimmed);
    const exact = trimmed.toUpperCase();

    const drivers = db
      .prepare(
        `SELECT d.id, d.driver_code, d.name, d.mobile, d.licence_no, b.name AS branch_name,
                (SELECT v.vehicle_no FROM allocations a JOIN vehicles v ON v.id = a.vehicle_id
                  WHERE a.driver_id = d.id AND a.to_date IS NULL ORDER BY a.from_date DESC LIMIT 1) AS vehicle_no,
                CASE WHEN UPPER(d.driver_code) = :exact OR d.mobile = :exact THEN 0 ELSE 1 END AS rank
           FROM drivers d LEFT JOIN branches b ON b.id = d.branch_id
          WHERE d.name LIKE :like ESCAPE '\\' OR d.driver_code LIKE :like ESCAPE '\\'
             OR d.mobile LIKE :like ESCAPE '\\' OR d.licence_no LIKE :like ESCAPE '\\'
             OR d.aadhaar_no LIKE :like ESCAPE '\\'
          ORDER BY rank, d.name LIMIT :limit`
      )
      .all<{
        id: number;
        driver_code: string;
        name: string;
        mobile: string;
        licence_no: string | null;
        branch_name: string | null;
        vehicle_no: string | null;
      }>({ like, exact, limit });

    const vehicles = db
      .prepare(
        `SELECT v.id, v.vehicle_no, v.vehicle_type, v.status, b.name AS branch_name, d.name AS driver_name,
                CASE WHEN UPPER(v.vehicle_no) = :exact THEN 0 ELSE 1 END AS rank
           FROM vehicles v
           LEFT JOIN branches b ON b.id = v.branch_id
           LEFT JOIN drivers d ON d.id = v.current_driver_id
          WHERE v.vehicle_no LIKE :like ESCAPE '\\' OR v.engine_no LIKE :like ESCAPE '\\'
             OR v.chassis_no LIKE :like ESCAPE '\\' OR v.model LIKE :like ESCAPE '\\'
          ORDER BY rank, v.vehicle_no LIMIT :limit`
      )
      .all<{
        id: number;
        vehicle_no: string;
        vehicle_type: string;
        status: string;
        branch_name: string | null;
        driver_name: string | null;
      }>({ like, exact, limit });

    const results: SearchResultItem[] = [
      ...drivers.map((row) => ({
        type: 'DRIVER' as const,
        id: row.id,
        title: `${row.name} (${row.driver_code})`,
        subtitle: [row.mobile, row.branch_name].filter(Boolean).join(' | '),
        extra: row.vehicle_no ? `Vehicle: ${row.vehicle_no}` : 'No vehicle allocated'
      })),
      ...vehicles.map((row) => ({
        type: 'VEHICLE' as const,
        id: row.id,
        title: row.vehicle_no,
        subtitle: [row.vehicle_type, row.branch_name].filter(Boolean).join(' | '),
        extra: row.driver_name ? `Driver: ${row.driver_name}` : 'No driver allocated'
      }))
    ];

    return results.slice(0, limit);
  }
};
