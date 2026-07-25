import type {
  DashboardCharts,
  DashboardStats,
  DriverRow,
  ExpiryAlert,
  HandoverRow,
  VehicleRow
} from '@shared/types';
import { getDb } from '../db';
import { round2 } from './common';
import { advanceService } from './advance.service';
import { fineService } from './fine.service';
import { documentService } from './document.service';
import { payrollService } from './payroll.service';
import { attendanceService } from './attendance.service';
import { handoverService } from './handover.service';

/** Aggregates for the dashboard cards, charts and alert panels. */
export const dashboardService = {
  stats(branchId?: number | null): DashboardStats {
    const db = getDb();
    const branchFilter = branchId ? 'AND branch_id = :branch' : '';
    const params = branchId ? { branch: branchId } : {};

    // The branch value may only be bound to statements that actually reference
    // it, so `count` takes the parameters it needs rather than a shared object.
    const count = (sql: string, withBranch = true): number =>
      db.prepare(sql).get<{ c: number }>(withBranch ? params : {})?.c ?? 0;

    const totalDrivers = count(`SELECT COUNT(*) AS c FROM drivers WHERE 1=1 ${branchFilter}`);
    const activeDrivers = count(`SELECT COUNT(*) AS c FROM drivers WHERE status = 'ACTIVE' ${branchFilter}`);
    const inactiveDrivers = count(`SELECT COUNT(*) AS c FROM drivers WHERE status <> 'ACTIVE' ${branchFilter}`);
    const totalVehicles = count(`SELECT COUNT(*) AS c FROM vehicles WHERE status <> 'SOLD' ${branchFilter}`);
    const vehiclesRunning = count(`SELECT COUNT(*) AS c FROM vehicles WHERE status = 'RUNNING' ${branchFilter}`);
    const vehiclesIdle = count(
      `SELECT COUNT(*) AS c FROM vehicles WHERE status IN ('IDLE','WORKSHOP','OFF_ROAD') ${branchFilter}`
    );
    const vehiclesWithoutDriver = count(
      `SELECT COUNT(*) AS c FROM vehicles WHERE current_driver_id IS NULL AND status <> 'SOLD' ${branchFilter}`
    );
    const driversWithoutVehicle = count(
      `SELECT COUNT(*) AS c FROM drivers d
        WHERE d.status = 'ACTIVE' ${branchFilter ? 'AND d.branch_id = :branch' : ''}
          AND NOT EXISTS (SELECT 1 FROM allocations a WHERE a.driver_id = d.id AND a.to_date IS NULL)`
    );
    const branches = count('SELECT COUNT(*) AS c FROM branches WHERE is_active = 1', false);

    const advances = advanceService.totals(branchId);
    const fines = fineService.totals(branchId);
    const expiring = documentService.countsExpiring();

    return {
      total_drivers: totalDrivers,
      active_drivers: activeDrivers,
      inactive_drivers: inactiveDrivers,
      vehicles_running: vehiclesRunning,
      vehicles_idle: vehiclesIdle,
      drivers_without_vehicle: driversWithoutVehicle,
      vehicles_without_driver: vehiclesWithoutDriver,
      monthly_salary: payrollService.currentMonthPayrollTotal(branchId),
      total_advance: advances.open_amount,
      total_fine: fines.pending_amount,
      total_vehicles: totalVehicles,
      total_branches: branches,
      expiring_documents: expiring.driver_documents,
      expiring_vehicle_docs: expiring.vehicle_documents
    };
  },

  charts(branchId?: number | null): DashboardCharts {
    const db = getDb();
    const params = branchId ? { branch: branchId } : {};
    const branchFilter = branchId ? 'AND d.branch_id = :branch' : '';

    const salaryTrend = payrollService.salaryTrend(12, branchId);
    const attendanceTrend = attendanceService.trend(6, branchId);

    const allocation = db
      .prepare(
        `SELECT
           SUM(CASE WHEN v.current_driver_id IS NOT NULL THEN 1 ELSE 0 END) AS allocated,
           SUM(CASE WHEN v.current_driver_id IS NULL THEN 1 ELSE 0 END) AS free
         FROM vehicles v WHERE v.status <> 'SOLD' ${branchId ? 'AND v.branch_id = :branch' : ''}`
      )
      .get<{ allocated: number; free: number }>(params);

    const transfers = db
      .prepare(
        `SELECT substr(t.transfer_date, 1, 7) AS period, COUNT(*) AS c
           FROM driver_transfers t JOIN drivers d ON d.id = t.driver_id
          WHERE t.transfer_date >= date('now','localtime','-11 months','start of month') ${branchFilter}
          GROUP BY period ORDER BY period`
      )
      .all<{ period: string; c: number }>(params);

    const branchStats = db
      .prepare(
        `SELECT b.name,
                (SELECT COUNT(*) FROM drivers d WHERE d.branch_id = b.id AND d.status = 'ACTIVE') AS drivers,
                (SELECT COUNT(*) FROM vehicles v WHERE v.branch_id = b.id AND v.status <> 'SOLD') AS vehicles
           FROM branches b WHERE b.is_active = 1 ORDER BY b.name`
      )
      .all<{ name: string; drivers: number; vehicles: number }>();

    const utilisation = db
      .prepare(
        `SELECT v.vehicle_type AS label,
                ROUND(100.0 * SUM(CASE WHEN v.current_driver_id IS NOT NULL THEN 1 ELSE 0 END) / COUNT(*), 1) AS pct
           FROM vehicles v
          WHERE v.status <> 'SOLD' ${branchId ? 'AND v.branch_id = :branch' : ''}
          GROUP BY v.vehicle_type ORDER BY v.vehicle_type`
      )
      .all<{ label: string; pct: number }>(params);

    return {
      salary_trend: salaryTrend,
      attendance_trend: attendanceTrend,
      vehicle_allocation: {
        labels: ['Allocated', 'Without driver'],
        values: [allocation?.allocated ?? 0, allocation?.free ?? 0]
      },
      driver_transfers: {
        labels: transfers.map((row) => row.period),
        values: transfers.map((row) => row.c)
      },
      branch_statistics: {
        labels: branchStats.map((row) => row.name),
        drivers: branchStats.map((row) => row.drivers),
        vehicles: branchStats.map((row) => row.vehicles)
      },
      vehicle_utilization: {
        labels: utilisation.map((row) => row.label),
        values: utilisation.map((row) => round2(row.pct ?? 0))
      }
    };
  },

  alerts(branchId?: number | null): ExpiryAlert[] {
    return documentService.expiryAlerts(45, branchId).slice(0, 100);
  },

  recentHandovers(limit = 8): HandoverRow[] {
    return handoverService.latest(limit);
  },

  driversWithoutVehicle(branchId?: number | null): DriverRow[] {
    return getDb()
      .prepare(
        `SELECT d.*, b.name AS branch_name, NULL AS current_vehicle
           FROM drivers d LEFT JOIN branches b ON b.id = d.branch_id
          WHERE d.status = 'ACTIVE' ${branchId ? 'AND d.branch_id = :branch' : ''}
            AND NOT EXISTS (SELECT 1 FROM allocations a WHERE a.driver_id = d.id AND a.to_date IS NULL)
          ORDER BY d.name`
      )
      .all<DriverRow>(branchId ? { branch: branchId } : {});
  },

  vehiclesWithoutDriver(branchId?: number | null): VehicleRow[] {
    return getDb()
      .prepare(
        `SELECT v.*, b.name AS branch_name, NULL AS current_driver_name, NULL AS current_driver_code
           FROM vehicles v LEFT JOIN branches b ON b.id = v.branch_id
          WHERE v.current_driver_id IS NULL AND v.status <> 'SOLD'
            ${branchId ? 'AND v.branch_id = :branch' : ''}
          ORDER BY v.vehicle_no`
      )
      .all<VehicleRow>(branchId ? { branch: branchId } : {});
  }
};
