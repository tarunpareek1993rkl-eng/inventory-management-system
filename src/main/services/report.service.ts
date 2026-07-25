import type { ReportColumn, ReportParams, ReportResult } from '@shared/types';
import { DOCUMENT_TYPE_LABELS, LEAVE_TYPE_LABELS, type DocumentType, type LeaveType } from '@shared/constants';
import { getDb } from '../db';
import { Errors } from '../utils/errors';
import { formatDisplayDate, monthEnd, monthStart, nowTimestamp, periodLabel, today } from '../utils/dates';
import { attendanceService } from './attendance.service';
import { payrollService } from './payroll.service';
import { driverService } from './driver.service';
import { vehicleService } from './vehicle.service';
import { round2 } from './common';

/**
 * Report engine.
 *
 * Every report returns the same envelope - title, columns, rows, totals - so the
 * renderer has exactly one grid component, one Excel exporter, one PDF exporter
 * and one print layout for all thirteen reports.
 */

function col(
  key: string,
  title: string,
  type: ReportColumn['type'] = 'text',
  width?: number
): ReportColumn {
  return {
    key,
    title,
    type,
    width,
    align: type === 'currency' || type === 'number' ? 'right' : type === 'date' ? 'center' : 'left'
  };
}

function totalsOf(rows: Record<string, unknown>[], keys: string[]): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const key of keys) {
    totals[key] = round2(rows.reduce((acc, row) => acc + (Number(row[key]) || 0), 0));
  }
  return totals;
}

function range(params: ReportParams): { from: string; to: string; label: string } {
  if (params.from_date || params.to_date) {
    const from = params.from_date ?? '1900-01-01';
    const to = params.to_date ?? today();
    return { from, to, label: `${formatDisplayDate(from)} to ${formatDisplayDate(to)}` };
  }
  if (params.year && params.month) {
    return {
      from: monthStart(params.year, params.month),
      to: monthEnd(params.year, params.month),
      label: periodLabel(params.year, params.month)
    };
  }
  const year = params.year ?? new Date().getFullYear();
  return { from: `${year}-01-01`, to: `${year}-12-31`, label: `Year ${year}` };
}

/**
 * Builds the parameter object for a query whose WHERE clause is assembled
 * conditionally. SQLite rejects named parameters that do not appear in the
 * statement, so an optional filter must contribute both the clause and the
 * value, or neither.
 */
function optionalParams(entries: Record<string, unknown>): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(entries)) {
    if (value !== undefined && value !== null && value !== '') params[key] = value;
  }
  return params;
}

function branchLabel(branchId?: number | null): string {
  if (!branchId) return 'All branches';
  const row = getDb().prepare('SELECT name FROM branches WHERE id = ?').get<{ name: string }>([branchId]);
  return row?.name ?? 'All branches';
}

type Builder = (params: ReportParams) => Omit<ReportResult, 'key' | 'generated_at'>;

const builders: Record<string, Builder> = {
  driver_register(params) {
    const rows = driverService.list({
      branch_id: params.branch_id ?? null,
      status: params.status ?? null,
      include_inactive: true,
      page_size: 0
    }).rows;

    return {
      title: 'Driver Register',
      subtitle: branchLabel(params.branch_id),
      columns: [
        col('driver_code', 'Driver ID', 'text', 80),
        col('name', 'Driver Name', 'text', 150),
        col('father_name', 'Father Name', 'text', 140),
        col('mobile', 'Mobile', 'text', 100),
        col('licence_no', 'Licence No', 'text', 110),
        col('licence_expiry', 'Licence Expiry', 'date', 90),
        col('branch_name', 'Branch', 'text', 110),
        col('category', 'Category', 'text', 90),
        col('joining_date', 'Joining Date', 'date', 90),
        col('current_vehicle', 'Vehicle', 'text', 100),
        col('monthly_salary', 'Monthly Salary', 'currency', 100),
        col('status', 'Status', 'text', 80)
      ],
      rows: rows as unknown as Record<string, unknown>[],
      totals: totalsOf(rows as unknown as Record<string, unknown>[], ['monthly_salary'])
    };
  },

  vehicle_register(params) {
    const rows = vehicleService.list({
      branch_id: params.branch_id ?? null,
      status: params.status ?? null,
      page_size: 0
    }).rows;

    return {
      title: 'Vehicle Register',
      subtitle: branchLabel(params.branch_id),
      columns: [
        col('vehicle_no', 'Vehicle No', 'text', 110),
        col('vehicle_type', 'Type', 'text', 90),
        col('model', 'Model', 'text', 110),
        col('owner_name', 'Owner', 'text', 120),
        col('current_driver_name', 'Current Driver', 'text', 140),
        col('current_driver_since', 'Driver Since', 'date', 90),
        col('branch_name', 'Branch', 'text', 110),
        col('insurance_expiry', 'Insurance', 'date', 90),
        col('fitness_expiry', 'Fitness', 'date', 90),
        col('permit_expiry', 'Permit', 'date', 90),
        col('puc_expiry', 'PUC', 'date', 90),
        col('status', 'Status', 'text', 80)
      ],
      rows: rows as unknown as Record<string, unknown>[]
    };
  },

  salary_register(params) {
    const year = params.year ?? new Date().getFullYear();
    const month = params.month ?? new Date().getMonth() + 1;
    const run = payrollService.findRun(year, month, params.branch_id ?? null);
    if (!run) {
      throw Errors.notFound(`A payroll run for ${periodLabel(year, month)}`);
    }
    const rows = payrollService.items(run.id, { page_size: 0 }).rows as unknown as Record<string, unknown>[];

    return {
      title: 'Salary Register',
      subtitle: `${periodLabel(year, month)} | ${branchLabel(params.branch_id)} | Status: ${run.status}`,
      columns: [
        col('driver_code', 'Driver ID', 'text', 80),
        col('driver_name', 'Driver Name', 'text', 150),
        col('branch_name', 'Branch', 'text', 100),
        col('month_days', 'Month Days', 'number', 70),
        col('vehicle_days', 'Vehicle Days', 'number', 75),
        col('paid_leave_days', 'Paid Leave', 'number', 70),
        col('unpaid_leave_days', 'Unpaid Leave', 'number', 75),
        col('working_days', 'Payable Days', 'number', 80),
        col('salary_earned', 'Salary Earned', 'currency', 95),
        col('advance_deduction', 'Advance', 'currency', 90),
        col('fine_deduction', 'Fine', 'currency', 85),
        col('net_salary', 'Net Salary', 'currency', 100)
      ],
      rows,
      totals: totalsOf(rows, ['salary_earned', 'advance_deduction', 'fine_deduction', 'net_salary'])
    };
  },

  attendance_register(params) {
    const year = params.year ?? new Date().getFullYear();
    const month = params.month ?? new Date().getMonth() + 1;
    const sheet = attendanceService.sheet({
      year,
      month,
      branch_id: params.branch_id ?? null,
      driver_id: params.driver_id ?? null
    });

    const columns: ReportColumn[] = [
      col('driver_code', 'Driver ID', 'text', 70),
      col('driver_name', 'Driver Name', 'text', 140),
      col('branch_name', 'Branch', 'text', 90)
    ];
    for (let day = 1; day <= sheet.days; day += 1) columns.push(col(`d${day}`, String(day), 'text', 62));
    columns.push(col('vehicle_days', 'Vehicle Days', 'number', 70));
    columns.push(col('leave_days', 'Leave', 'number', 60));

    const rows = sheet.rows.map((row) => {
      const record: Record<string, unknown> = {
        driver_code: row.driver_code,
        driver_name: row.driver_name,
        branch_name: row.branch_name,
        vehicle_days: row.vehicle_days,
        leave_days: row.leave_days
      };
      for (const cell of row.cells) {
        record[`d${cell.day}`] = cell.vehicle_no ?? (cell.leave_type ? LEAVE_TYPE_LABELS[cell.leave_type] : '');
      }
      return record;
    });

    return {
      title: 'Attendance Register',
      subtitle: `${periodLabel(year, month)} | ${branchLabel(params.branch_id)} | Cells show the allocated vehicle`,
      columns,
      rows
    };
  },

  branch_salary(params) {
    const year = params.year ?? new Date().getFullYear();
    const month = params.month ?? new Date().getMonth() + 1;
    const rows = payrollService.branchSummary(year, month) as unknown as Record<string, unknown>[];

    return {
      title: 'Branch Salary Report',
      subtitle: periodLabel(year, month),
      columns: [
        col('branch_name', 'Branch', 'text', 180),
        col('drivers', 'Drivers', 'number', 90),
        col('salary_earned', 'Salary Earned', 'currency', 120),
        col('advance_deduction', 'Advance Deduction', 'currency', 130),
        col('fine_deduction', 'Fine Deduction', 'currency', 120),
        col('net_salary', 'Net Salary', 'currency', 130)
      ],
      rows,
      totals: totalsOf(rows, ['drivers', 'salary_earned', 'advance_deduction', 'fine_deduction', 'net_salary'])
    };
  },

  driver_history(params) {
    if (!params.driver_id) throw Errors.validation('Select a driver for this report.');
    const driver = driverService.get(params.driver_id);
    const rows = getDb()
      .prepare(
        `SELECT h.txn_date AS date, h.txn_no AS reference, v.vehicle_no,
                CASE WHEN h.new_driver_id = :id THEN 'Takeover' ELSE 'Handover' END AS event,
                CASE WHEN h.new_driver_id = :id THEN od.name ELSE nd.name END AS counterpart,
                h.reason, IFNULL(h.remarks,'') AS remarks
           FROM handovers h
           JOIN vehicles v ON v.id = h.vehicle_id
           LEFT JOIN drivers od ON od.id = h.old_driver_id
           LEFT JOIN drivers nd ON nd.id = h.new_driver_id
          WHERE h.old_driver_id = :id OR h.new_driver_id = :id
          ORDER BY h.txn_date DESC, h.id DESC`
      )
      .all<Record<string, unknown>>({ id: params.driver_id });

    return {
      title: 'Driver History Report',
      subtitle: `${driver.name} (${driver.driver_code}) | ${driver.branch_name ?? 'No branch'}`,
      columns: [
        col('date', 'Date', 'date', 90),
        col('reference', 'Transaction', 'text', 100),
        col('event', 'Event', 'text', 90),
        col('vehicle_no', 'Vehicle', 'text', 110),
        col('counterpart', 'Other Driver', 'text', 150),
        col('reason', 'Reason', 'text', 120),
        col('remarks', 'Remarks', 'text', 200)
      ],
      rows
    };
  },

  vehicle_history(params) {
    if (!params.vehicle_id) throw Errors.validation('Select a vehicle for this report.');
    const vehicle = vehicleService.get(params.vehicle_id);
    const rows = getDb()
      .prepare(
        `SELECT a.from_date, IFNULL(a.to_date, '') AS to_date, d.driver_code, d.name AS driver_name,
                b.name AS branch_name,
                CAST(julianday(IFNULL(a.to_date, date('now','localtime'))) - julianday(a.from_date) + 1 AS INTEGER) AS days
           FROM allocations a
           JOIN drivers d ON d.id = a.driver_id
           LEFT JOIN branches b ON b.id = a.branch_id
          WHERE a.vehicle_id = ?
          ORDER BY a.from_date DESC`
      )
      .all<Record<string, unknown>>([params.vehicle_id]);

    return {
      title: 'Vehicle History Report',
      subtitle: `${vehicle.vehicle_no} | ${vehicle.vehicle_type} | ${vehicle.branch_name ?? 'No branch'}`,
      columns: [
        col('from_date', 'From', 'date', 95),
        col('to_date', 'To', 'date', 95),
        col('driver_code', 'Driver ID', 'text', 90),
        col('driver_name', 'Driver', 'text', 170),
        col('branch_name', 'Branch', 'text', 120),
        col('days', 'Days', 'number', 70)
      ],
      rows,
      totals: totalsOf(rows, ['days'])
    };
  },

  vehicle_allocation(params) {
    const { from, to, label } = range(params);
    const rows = getDb()
      .prepare(
        `SELECT v.vehicle_no, v.vehicle_type, d.driver_code, d.name AS driver_name,
                a.from_date, IFNULL(a.to_date,'') AS to_date, b.name AS branch_name,
                CAST(julianday(MIN(IFNULL(a.to_date,'9999-12-31'), :to)) -
                     julianday(MAX(a.from_date, :from)) + 1 AS INTEGER) AS days,
                CASE WHEN a.to_date IS NULL THEN 'Open' ELSE 'Closed' END AS state
           FROM allocations a
           JOIN vehicles v ON v.id = a.vehicle_id
           JOIN drivers d ON d.id = a.driver_id
           LEFT JOIN branches b ON b.id = a.branch_id
          WHERE a.from_date <= :to AND IFNULL(a.to_date,'9999-12-31') >= :from
            ${params.branch_id ? 'AND a.branch_id = :branch' : ''}
            ${params.vehicle_id ? 'AND a.vehicle_id = :vehicle' : ''}
          ORDER BY v.vehicle_no, a.from_date`
      )
      .all<Record<string, unknown>>({
        from,
        to,
        ...optionalParams({ branch: params.branch_id, vehicle: params.vehicle_id })
      });

    return {
      title: 'Vehicle Allocation Report',
      subtitle: `${label} | ${branchLabel(params.branch_id)}`,
      columns: [
        col('vehicle_no', 'Vehicle', 'text', 110),
        col('vehicle_type', 'Type', 'text', 90),
        col('driver_code', 'Driver ID', 'text', 85),
        col('driver_name', 'Driver', 'text', 160),
        col('branch_name', 'Branch', 'text', 110),
        col('from_date', 'From', 'date', 90),
        col('to_date', 'To', 'date', 90),
        col('days', 'Days', 'number', 65),
        col('state', 'State', 'text', 70)
      ],
      rows,
      totals: totalsOf(rows, ['days'])
    };
  },

  driver_transfer(params) {
    const { from, to, label } = range(params);
    const rows = driverService.listTransfers({
      from_date: from,
      to_date: to,
      branch_id: params.branch_id ?? null,
      driver_id: params.driver_id ?? null,
      page_size: 0
    }).rows as unknown as Record<string, unknown>[];

    return {
      title: 'Driver Transfer Report',
      subtitle: `${label} | ${branchLabel(params.branch_id)}`,
      columns: [
        col('transfer_date', 'Date', 'date', 95),
        col('driver_code', 'Driver ID', 'text', 90),
        col('driver_name', 'Driver', 'text', 170),
        col('from_branch_name', 'From Branch', 'text', 140),
        col('to_branch_name', 'To Branch', 'text', 140),
        col('reason', 'Reason', 'text', 220)
      ],
      rows
    };
  },

  leave_report(params) {
    const { from, to, label } = range(params);
    const rows = getDb()
      .prepare(
        `SELECT l.from_date, l.to_date, l.leave_type, l.days, l.status, l.reason,
                d.driver_code, d.name AS driver_name, b.name AS branch_name
           FROM leaves l
           JOIN drivers d ON d.id = l.driver_id
           LEFT JOIN branches b ON b.id = d.branch_id
          WHERE l.from_date <= :to AND l.to_date >= :from
            ${params.branch_id ? 'AND d.branch_id = :branch' : ''}
            ${params.driver_id ? 'AND l.driver_id = :driver' : ''}
            ${params.status ? 'AND l.status = :status' : ''}
          ORDER BY l.from_date DESC`
      )
      .all<Record<string, unknown>>({
        from,
        to,
        ...optionalParams({ branch: params.branch_id, driver: params.driver_id, status: params.status })
      });

    for (const row of rows) {
      row.leave_type_label = LEAVE_TYPE_LABELS[row.leave_type as LeaveType] ?? row.leave_type;
    }

    return {
      title: 'Leave Report',
      subtitle: `${label} | ${branchLabel(params.branch_id)}`,
      columns: [
        col('driver_code', 'Driver ID', 'text', 85),
        col('driver_name', 'Driver', 'text', 160),
        col('branch_name', 'Branch', 'text', 110),
        col('leave_type_label', 'Leave Type', 'text', 120),
        col('from_date', 'From', 'date', 90),
        col('to_date', 'To', 'date', 90),
        col('days', 'Days', 'number', 65),
        col('status', 'Status', 'text', 90),
        col('reason', 'Reason', 'text', 200)
      ],
      rows,
      totals: totalsOf(rows, ['days'])
    };
  },

  advance_report(params) {
    const { from, to, label } = range(params);
    const rows = getDb()
      .prepare(
        `SELECT a.advance_no, a.advance_date, d.driver_code, d.name AS driver_name, b.name AS branch_name,
                a.amount, a.recovery_type, a.installment_amount, a.recovered_amount, a.balance, a.status
           FROM advances a
           JOIN drivers d ON d.id = a.driver_id
           LEFT JOIN branches b ON b.id = d.branch_id
          WHERE a.advance_date BETWEEN :from AND :to
            ${params.branch_id ? 'AND d.branch_id = :branch' : ''}
            ${params.driver_id ? 'AND a.driver_id = :driver' : ''}
            ${params.status ? 'AND a.status = :status' : ''}
          ORDER BY a.advance_date DESC`
      )
      .all<Record<string, unknown>>({
        from,
        to,
        ...optionalParams({ branch: params.branch_id, driver: params.driver_id, status: params.status })
      });

    return {
      title: 'Advance Report',
      subtitle: `${label} | ${branchLabel(params.branch_id)}`,
      columns: [
        col('advance_no', 'Advance No', 'text', 100),
        col('advance_date', 'Date', 'date', 90),
        col('driver_code', 'Driver ID', 'text', 85),
        col('driver_name', 'Driver', 'text', 160),
        col('branch_name', 'Branch', 'text', 110),
        col('amount', 'Amount', 'currency', 100),
        col('recovery_type', 'Recovery', 'text', 95),
        col('installment_amount', 'Instalment', 'currency', 95),
        col('recovered_amount', 'Recovered', 'currency', 100),
        col('balance', 'Balance', 'currency', 100),
        col('status', 'Status', 'text', 85)
      ],
      rows,
      totals: totalsOf(rows, ['amount', 'recovered_amount', 'balance'])
    };
  },

  fine_report(params) {
    const { from, to, label } = range(params);
    const rows = getDb()
      .prepare(
        `SELECT f.fine_no, f.fine_date, d.driver_code, d.name AS driver_name, b.name AS branch_name,
                IFNULL(v.vehicle_no,'') AS vehicle_no, f.reason, f.amount, f.recovered_amount,
                ROUND(f.amount - f.recovered_amount, 2) AS balance, f.status
           FROM fines f
           JOIN drivers d ON d.id = f.driver_id
           LEFT JOIN vehicles v ON v.id = f.vehicle_id
           LEFT JOIN branches b ON b.id = d.branch_id
          WHERE f.fine_date BETWEEN :from AND :to
            ${params.branch_id ? 'AND d.branch_id = :branch' : ''}
            ${params.driver_id ? 'AND f.driver_id = :driver' : ''}
            ${params.status ? 'AND f.status = :status' : ''}
          ORDER BY f.fine_date DESC`
      )
      .all<Record<string, unknown>>({
        from,
        to,
        ...optionalParams({ branch: params.branch_id, driver: params.driver_id, status: params.status })
      });

    return {
      title: 'Fine Report',
      subtitle: `${label} | ${branchLabel(params.branch_id)}`,
      columns: [
        col('fine_no', 'Fine No', 'text', 95),
        col('fine_date', 'Date', 'date', 90),
        col('driver_code', 'Driver ID', 'text', 85),
        col('driver_name', 'Driver', 'text', 150),
        col('vehicle_no', 'Vehicle', 'text', 100),
        col('branch_name', 'Branch', 'text', 100),
        col('reason', 'Reason', 'text', 180),
        col('amount', 'Amount', 'currency', 95),
        col('recovered_amount', 'Recovered', 'currency', 95),
        col('balance', 'Balance', 'currency', 95),
        col('status', 'Status', 'text', 85)
      ],
      rows,
      totals: totalsOf(rows, ['amount', 'recovered_amount', 'balance'])
    };
  },

  payroll_report(params) {
    const year = params.year ?? new Date().getFullYear();
    const rows = getDb()
      .prepare(
        `SELECT r.period_year, r.period_month, IFNULL(b.name,'All branches') AS branch_name, r.status,
                r.total_drivers, ROUND(SUM(pi.salary_earned),2) AS salary_earned,
                ROUND(SUM(pi.advance_deduction),2) AS advance_deduction,
                ROUND(SUM(pi.fine_deduction),2) AS fine_deduction,
                ROUND(SUM(pi.net_salary),2) AS net_salary
           FROM payroll_runs r
           JOIN payroll_items pi ON pi.run_id = r.id
           LEFT JOIN branches b ON b.id = r.branch_id
          WHERE r.period_year = :year ${params.branch_id ? 'AND r.branch_id = :branch' : ''}
          GROUP BY r.id
          ORDER BY r.period_month`
      )
      .all<Record<string, unknown>>({ year, ...optionalParams({ branch: params.branch_id }) });

    for (const row of rows) {
      row.period = periodLabel(Number(row.period_year), Number(row.period_month));
    }

    return {
      title: 'Payroll Report',
      subtitle: `Year ${year} | ${branchLabel(params.branch_id)}`,
      columns: [
        col('period', 'Period', 'text', 130),
        col('branch_name', 'Branch', 'text', 130),
        col('status', 'Status', 'text', 90),
        col('total_drivers', 'Drivers', 'number', 80),
        col('salary_earned', 'Salary Earned', 'currency', 120),
        col('advance_deduction', 'Advance', 'currency', 110),
        col('fine_deduction', 'Fine', 'currency', 110),
        col('net_salary', 'Net Salary', 'currency', 120)
      ],
      rows,
      totals: totalsOf(rows, ['total_drivers', 'salary_earned', 'advance_deduction', 'fine_deduction', 'net_salary'])
    };
  },

  document_register(params) {
    const rows = getDb()
      .prepare(
        `SELECT d.driver_code, d.name AS driver_name, b.name AS branch_name, dd.doc_type, dd.doc_number,
                dd.issue_date, dd.expiry_date,
                CAST(julianday(dd.expiry_date) - julianday(date('now','localtime')) AS INTEGER) AS days_to_expiry
           FROM driver_documents dd
           JOIN drivers d ON d.id = dd.driver_id
           LEFT JOIN branches b ON b.id = d.branch_id
          WHERE 1=1 ${params.branch_id ? 'AND d.branch_id = :branch' : ''}
            ${params.driver_id ? 'AND dd.driver_id = :driver' : ''}
          ORDER BY dd.expiry_date`
      )
      .all<Record<string, unknown>>(optionalParams({ branch: params.branch_id, driver: params.driver_id }));

    for (const row of rows) {
      row.doc_type_label = DOCUMENT_TYPE_LABELS[row.doc_type as DocumentType] ?? row.doc_type;
    }

    return {
      title: 'Document Register',
      subtitle: branchLabel(params.branch_id),
      columns: [
        col('driver_code', 'Driver ID', 'text', 85),
        col('driver_name', 'Driver', 'text', 160),
        col('branch_name', 'Branch', 'text', 110),
        col('doc_type_label', 'Document', 'text', 140),
        col('doc_number', 'Number', 'text', 140),
        col('issue_date', 'Issued', 'date', 90),
        col('expiry_date', 'Expiry', 'date', 90),
        col('days_to_expiry', 'Days Left', 'number', 85)
      ],
      rows
    };
  }
};

export const reportService = {
  available(): { key: string; title: string; needs: string[] }[] {
    return [
      { key: 'driver_register', title: 'Driver Register', needs: ['branch', 'status'] },
      { key: 'vehicle_register', title: 'Vehicle Register', needs: ['branch', 'status'] },
      { key: 'salary_register', title: 'Salary Register', needs: ['period', 'branch'] },
      { key: 'attendance_register', title: 'Attendance Register', needs: ['period', 'branch'] },
      { key: 'branch_salary', title: 'Branch Salary Report', needs: ['period'] },
      { key: 'driver_history', title: 'Driver History Report', needs: ['driver'] },
      { key: 'vehicle_history', title: 'Vehicle History Report', needs: ['vehicle'] },
      { key: 'vehicle_allocation', title: 'Vehicle Allocation Report', needs: ['dates', 'branch'] },
      { key: 'driver_transfer', title: 'Driver Transfer Report', needs: ['dates', 'branch'] },
      { key: 'leave_report', title: 'Leave Report', needs: ['dates', 'branch', 'driver'] },
      { key: 'advance_report', title: 'Advance Report', needs: ['dates', 'branch', 'driver', 'status'] },
      { key: 'fine_report', title: 'Fine Report', needs: ['dates', 'branch', 'driver', 'status'] },
      { key: 'payroll_report', title: 'Payroll Report', needs: ['year', 'branch'] },
      { key: 'document_register', title: 'Document Register', needs: ['branch', 'driver'] }
    ];
  },

  run(params: ReportParams): ReportResult {
    const builder = builders[params.key];
    if (!builder) throw Errors.validation(`Unknown report: ${params.key}`);
    const result = builder(params);
    return { ...result, key: params.key, generated_at: nowTimestamp() };
  }
};
