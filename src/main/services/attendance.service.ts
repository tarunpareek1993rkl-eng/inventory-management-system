import type { AttendanceCell, AttendanceRow, AttendanceSheet } from '@shared/types';
import type { LeaveType } from '@shared/constants';
import { getDb } from '../db';
import { daysInMonth, monthEnd, monthStart, pad } from '../utils/dates';
import { Errors } from '../utils/errors';
import { settingsService } from './settings.service';
import { likeTerm } from './common';

/**
 * Attendance is never keyed in by hand: it is projected from the vehicle
 * allocation periods produced by handover/takeover, exactly as the operations
 * team records them. Each cell therefore holds a *vehicle number* rather than a
 * P/A/L marker, and an empty cell means "no vehicle was allocated that day".
 */

export interface AttendanceFilter {
  year: number;
  month: number;
  branch_id?: number | null;
  driver_id?: number | null;
  search?: string | null;
  include_inactive?: boolean;
}

export interface DriverMonthStats {
  driver_id: number;
  /** Days of the month the driver was actually on the payroll (join/leave aware). */
  service_days: number;
  vehicle_days: number;
  paid_leave_days: number;
  unpaid_leave_days: number;
  leave_days: number;
  absent_days: number;
  blank_days: number;
  weekly_off_days: number;
}

interface DriverBase {
  id: number;
  driver_code: string;
  name: string;
  branch_id: number | null;
  branch_name: string | null;
  joining_date: string | null;
  leaving_date: string | null;
  status: string;
}

function validPeriod(year: number, month: number): void {
  if (!Number.isInteger(year) || year < 1990 || year > 2200) throw Errors.validation('Year is not valid.');
  if (!Number.isInteger(month) || month < 1 || month > 12) throw Errors.validation('Month is not valid.');
}

function selectDrivers(filter: AttendanceFilter): DriverBase[] {
  const from = monthStart(filter.year, filter.month);
  const to = monthEnd(filter.year, filter.month);
  const where: string[] = [
    // Anybody who was on the payroll for at least one day of the month.
    "(d.joining_date IS NULL OR d.joining_date <= :to)",
    "(d.leaving_date IS NULL OR d.leaving_date >= :from)"
  ];
  const params: Record<string, unknown> = { from, to };

  if (!filter.include_inactive) where.push("d.status IN ('ACTIVE','SUSPENDED')");
  if (filter.branch_id) {
    where.push('d.branch_id = :branch_id');
    params.branch_id = filter.branch_id;
  }
  if (filter.driver_id) {
    where.push('d.id = :driver_id');
    params.driver_id = filter.driver_id;
  }
  if (filter.search) {
    where.push(`(d.name LIKE :search ESCAPE '\\' OR d.driver_code LIKE :search ESCAPE '\\')`);
    params.search = likeTerm(filter.search);
  }

  return getDb()
    .prepare(
      `SELECT d.id, d.driver_code, d.name, d.branch_id, b.name AS branch_name,
              d.joining_date, d.leaving_date, d.status
         FROM drivers d LEFT JOIN branches b ON b.id = d.branch_id
        WHERE ${where.join(' AND ')}
        ORDER BY d.name`
    )
    .all<DriverBase>(params);
}

/** Builds the day-by-day matrix once; both the sheet and payroll consume it. */
function build(filter: AttendanceFilter): { sheet: AttendanceSheet; stats: Map<number, DriverMonthStats> } {
  validPeriod(filter.year, filter.month);
  const db = getDb();
  const { year, month } = filter;
  const totalDays = daysInMonth(year, month);
  const from = monthStart(year, month);
  const to = monthEnd(year, month);
  const settings = settingsService.getAll();

  const drivers = selectDrivers(filter);
  if (drivers.length === 0) {
    return { sheet: { year, month, days: totalDays, rows: [] }, stats: new Map() };
  }

  const driverIndex = new Map<number, number>();
  drivers.forEach((driver, index) => driverIndex.set(driver.id, index));

  // Allocation periods that overlap the month, oldest first so that a later
  // period naturally overwrites an earlier one on an overlapping day.
  const allocations = db
    .prepare(
      `SELECT a.driver_id, a.from_date, IFNULL(a.to_date, '9999-12-31') AS to_date, v.vehicle_no
         FROM allocations a JOIN vehicles v ON v.id = a.vehicle_id
        WHERE a.from_date <= :to AND IFNULL(a.to_date, '9999-12-31') >= :from
        ORDER BY a.from_date`
    )
    .all<{ driver_id: number; from_date: string; to_date: string; vehicle_no: string }>({ from, to });

  const leaves = db
    .prepare(
      `SELECT driver_id, leave_type, from_date, to_date
         FROM leaves
        WHERE status = 'APPROVED' AND from_date <= :to AND to_date >= :from
        ORDER BY from_date`
    )
    .all<{ driver_id: number; leave_type: LeaveType; from_date: string; to_date: string }>({ from, to });

  const cells: (AttendanceCell[] | undefined)[] = drivers.map(() =>
    Array.from({ length: totalDays }, (_, i) => ({ day: i + 1, vehicle_no: null, leave_type: null }))
  );

  const dayNumber = (iso: string): number => Number(iso.slice(8, 10));
  const clampDay = (iso: string, fallback: number): number => (iso >= from && iso <= to ? dayNumber(iso) : fallback);

  for (const allocation of allocations) {
    const index = driverIndex.get(allocation.driver_id);
    if (index === undefined) continue;
    const start = clampDay(allocation.from_date, 1);
    const end = clampDay(allocation.to_date, totalDays);
    const row = cells[index] as AttendanceCell[];
    for (let day = start; day <= end; day += 1) row[day - 1].vehicle_no = allocation.vehicle_no;
  }

  for (const leave of leaves) {
    const index = driverIndex.get(leave.driver_id);
    if (index === undefined) continue;
    const start = clampDay(leave.from_date, 1);
    const end = clampDay(leave.to_date, totalDays);
    const row = cells[index] as AttendanceCell[];
    for (let day = start; day <= end; day += 1) row[day - 1].leave_type = leave.leave_type;
  }

  const paidLeaveCap = settings.leave.paid_leave_per_month;
  const medicalPaid = settings.leave.medical_leave_paid === 1;
  const emergencyPaid = settings.leave.emergency_leave_paid === 1;
  const halfDayFactor = settings.salary.half_day_factor;
  const weeklyOffPaid = settings.salary.paid_weekly_off === 1;
  const weeklyOffDay = settings.salary.weekly_off_day;

  const rows: AttendanceRow[] = [];
  const stats = new Map<number, DriverMonthStats>();

  drivers.forEach((driver, index) => {
    const row = cells[index] as AttendanceCell[];
    let vehicleDays = 0;
    let paidLeave = 0;
    let unpaidLeave = 0;
    let leaveDays = 0;
    let blankDays = 0;
    let weeklyOffDays = 0;
    let paidLeaveUsed = 0;
    let serviceDays = 0;

    for (let day = 1; day <= totalDays; day += 1) {
      const cell = row[day - 1];
      const iso = `${year}-${pad(month)}-${pad(day)}`;
      const outsideService =
        (driver.joining_date && iso < driver.joining_date) || (driver.leaving_date && iso > driver.leaving_date);
      if (outsideService) {
        cell.vehicle_no = null;
        cell.leave_type = null;
        continue;
      }
      serviceDays += 1;

      if (cell.vehicle_no) vehicleDays += 1;

      if (cell.leave_type) {
        leaveDays += cell.leave_type === 'HALF_DAY' ? halfDayFactor : 1;
        switch (cell.leave_type) {
          case 'PAID':
            if (paidLeaveUsed < paidLeaveCap) {
              paidLeave += 1;
              paidLeaveUsed += 1;
            } else {
              unpaidLeave += 1;
            }
            break;
          case 'MEDICAL':
            if (medicalPaid) paidLeave += 1;
            else unpaidLeave += 1;
            break;
          case 'EMERGENCY':
            if (emergencyPaid) paidLeave += 1;
            else unpaidLeave += 1;
            break;
          case 'HALF_DAY':
            unpaidLeave += halfDayFactor;
            break;
          case 'UNPAID':
          default:
            unpaidLeave += 1;
            break;
        }
      } else if (!cell.vehicle_no) {
        const isWeeklyOff = new Date(year, month - 1, day).getDay() === weeklyOffDay;
        if (isWeeklyOff && weeklyOffPaid) weeklyOffDays += 1;
        else blankDays += 1;
      }
    }

    const stat: DriverMonthStats = {
      driver_id: driver.id,
      service_days: serviceDays,
      vehicle_days: vehicleDays,
      paid_leave_days: paidLeave,
      unpaid_leave_days: unpaidLeave,
      leave_days: leaveDays,
      absent_days: blankDays,
      blank_days: blankDays,
      weekly_off_days: weeklyOffDays
    };
    stats.set(driver.id, stat);

    rows.push({
      driver_id: driver.id,
      driver_code: driver.driver_code,
      driver_name: driver.name,
      branch_name: driver.branch_name,
      cells: row,
      vehicle_days: vehicleDays,
      leave_days: leaveDays,
      blank_days: blankDays
    });
  });

  return { sheet: { year, month, days: totalDays, rows }, stats };
}

export const attendanceService = {
  /** Full monthly matrix for the attendance screen and the register report. */
  sheet(filter: AttendanceFilter): AttendanceSheet {
    return build(filter).sheet;
  },

  /** Aggregated per-driver figures - the only input payroll needs. */
  monthStats(filter: AttendanceFilter): Map<number, DriverMonthStats> {
    return build(filter).stats;
  },

  /** Convenience for a single driver (salary slip, driver history). */
  driverStats(driverId: number, year: number, month: number): DriverMonthStats {
    const stats = build({ year, month, driver_id: driverId, include_inactive: true });
    return (
      stats.stats.get(driverId) ?? {
        driver_id: driverId,
        service_days: 0,
        vehicle_days: 0,
        paid_leave_days: 0,
        unpaid_leave_days: 0,
        leave_days: 0,
        absent_days: 0,
        blank_days: 0,
        weekly_off_days: 0
      }
    );
  },

  /** Month-by-month vehicle-day totals used by the dashboard trend chart. */
  trend(months: number, branchId?: number | null): { labels: string[]; values: number[] } {
    const labels: string[] = [];
    const values: number[] = [];
    const now = new Date();
    for (let i = months - 1; i >= 0; i -= 1) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const year = date.getFullYear();
      const month = date.getMonth() + 1;
      const stats = build({ year, month, branch_id: branchId ?? null });
      let total = 0;
      stats.stats.forEach((stat) => {
        total += stat.vehicle_days;
      });
      labels.push(`${pad(month)}/${String(year).slice(2)}`);
      values.push(total);
    }
    return { labels, values };
  }
};
