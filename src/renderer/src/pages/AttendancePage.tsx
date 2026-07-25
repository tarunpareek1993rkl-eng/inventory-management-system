import React, { useMemo, useState } from 'react';
import type { ColDef } from 'ag-grid-community';
import { CalendarDays, Info, RefreshCw } from 'lucide-react';
import type { AttendanceCell, AttendanceRow } from '@shared/types';
import { LEAVE_TYPE_LABELS } from '@shared/constants';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { useAsync, useDebounced } from '../utils/hooks';
import { Card, CheckboxInput, Loading, PageHeader, SelectInput, StatCard } from '../components/ui';
import { DataGrid } from '../components/DataGrid';
import { monthLabel, periodOptions } from '../utils/format';

/**
 * Monthly attendance sheet.
 *
 * There is no data entry here by design: each cell shows the vehicle number the
 * driver held on that day, taken from the handover/takeover register. A blank
 * cell means no vehicle was allocated; a leave code is shown when leave was
 * approved for that day.
 */

type SheetRow = Record<string, unknown> & { driver_code: string; driver_name: string };

export function AttendancePage(): React.ReactElement {
  const { branches, notify } = useApp();
  const periods = useMemo(() => periodOptions(36), []);
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [branchId, setBranchId] = useState('');
  const [search, setSearch] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);
  const debounced = useDebounced(search, 250);

  const sheet = useAsync(
    () =>
      api.attendance.sheet({
        year,
        month,
        branch_id: branchId ? Number(branchId) : null,
        search: debounced || null,
        include_inactive: includeInactive
      }),
    [year, month, branchId, debounced, includeInactive]
  );

  const days = sheet.data?.days ?? 31;

  const rows = useMemo<SheetRow[]>(() => {
    if (!sheet.data) return [];
    return sheet.data.rows.map((row: AttendanceRow) => {
      const record: SheetRow = {
        driver_id: row.driver_id,
        driver_code: row.driver_code,
        driver_name: row.driver_name,
        branch_name: row.branch_name,
        vehicle_days: row.vehicle_days,
        leave_days: row.leave_days,
        blank_days: row.blank_days
      };
      for (const cell of row.cells as AttendanceCell[]) {
        record[`d${cell.day}`] = cell.vehicle_no ?? (cell.leave_type ? LEAVE_TYPE_LABELS[cell.leave_type] : '');
      }
      return record;
    });
  }, [sheet.data]);

  const columns = useMemo<ColDef<SheetRow>[]>(() => {
    const dayColumns: ColDef<SheetRow>[] = [];
    for (let day = 1; day <= days; day += 1) {
      const date = new Date(year, month - 1, day);
      const weekend = date.getDay() === 0;
      dayColumns.push({
        field: `d${day}`,
        headerName: String(day),
        width: 96,
        minWidth: 74,
        headerTooltip: date.toDateString(),
        headerClass: weekend ? 'weekend-header' : undefined,
        cellStyle: weekend ? { background: 'rgba(148,163,184,0.10)' } : undefined,
        cellRenderer: (params: { value?: string }) => {
          const value = params.value ?? '';
          if (!value) return <span className="muted">&nbsp;</span>;
          const isLeave = Object.values(LEAVE_TYPE_LABELS).includes(value);
          return <span className={isLeave ? 'cell-leave' : 'cell-vehicle'}>{value}</span>;
        }
      });
    }

    return [
      { field: 'driver_code', headerName: 'Driver ID', width: 105, pinned: 'left' },
      { field: 'driver_name', headerName: 'Driver Name', width: 180, pinned: 'left' },
      { field: 'branch_name', headerName: 'Branch', width: 130, pinned: 'left' },
      ...dayColumns,
      { field: 'vehicle_days', headerName: 'Vehicle Days', width: 120, type: 'numericColumn', pinned: 'right' },
      { field: 'leave_days', headerName: 'Leave', width: 90, type: 'numericColumn', pinned: 'right' },
      { field: 'blank_days', headerName: 'No Vehicle', width: 110, type: 'numericColumn', pinned: 'right' }
    ];
  }, [days, year, month]);

  const totals = useMemo(() => {
    const source = sheet.data?.rows ?? [];
    return {
      drivers: source.length,
      vehicleDays: source.reduce((acc, row) => acc + row.vehicle_days, 0),
      leaveDays: source.reduce((acc, row) => acc + row.leave_days, 0),
      blankDays: source.reduce((acc, row) => acc + row.blank_days, 0)
    };
  }, [sheet.data]);

  return (
    <div>
      <PageHeader
        title="Attendance"
        subtitle="Generated automatically from handover / takeover - each cell shows the allocated vehicle"
        actions={
          <button type="button" className="btn" onClick={async () => {
            await sheet.reload();
            notify('Attendance regenerated from the allocation register.', 'success');
          }}>
            <RefreshCw size={15} /> Regenerate
          </button>
        }
      />

      <div className="toolbar">
        <SelectInput
          label="Period"
          value={`${year}-${month}`}
          onChange={(value) => {
            const [y, m] = value.split('-');
            setYear(Number(y));
            setMonth(Number(m));
          }}
          options={periods.map((period) => ({
            value: `${period.year}-${period.month}`,
            label: period.label
          }))}
          allowEmpty={false}
        />
        <SelectInput
          label="Branch"
          value={branchId}
          onChange={setBranchId}
          options={branches.map((branch) => ({ value: branch.id, label: branch.name }))}
          placeholder="All branches"
        />
        <div className="field grow">
          <label>Driver</label>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Filter by driver name or ID"
          />
        </div>
        <CheckboxInput label="Include left / inactive drivers" checked={includeInactive} onChange={setIncludeInactive} />
      </div>

      <div className="grid-cards mb-2">
        <StatCard label="Drivers on sheet" value={totals.drivers} icon={<CalendarDays size={20} />} />
        <StatCard
          label="Vehicle days"
          value={totals.vehicleDays}
          icon={<CalendarDays size={20} />}
          color="var(--ok-500)"
          background="var(--ok-bg)"
        />
        <StatCard
          label="Leave days"
          value={totals.leaveDays}
          icon={<CalendarDays size={20} />}
          color="var(--warn-500)"
          background="var(--warn-bg)"
        />
        <StatCard
          label="Days without vehicle"
          value={totals.blankDays}
          icon={<CalendarDays size={20} />}
          color="var(--info-500)"
          background="var(--info-bg)"
        />
      </div>

      <Card tight>
        {sheet.loading && !sheet.data ? (
          <Loading label="Building the attendance sheet..." />
        ) : (
          <DataGrid<SheetRow>
            rows={rows}
            columns={columns}
            loading={sheet.loading}
            height="tall"
            exportTitle="Attendance Register"
            exportSubtitle={`${monthLabel(year, month)} | cells show the allocated vehicle number`}
            getRowId={(row) => String(row.driver_id)}
            pageSize={100}
          />
        )}
      </Card>

      <div className="flex mt-1 small muted" style={{ gap: 8, alignItems: 'flex-start' }}>
        <Info size={15} />
        <span>
          A blank cell means the driver had no vehicle that day. Leave shows the approved leave type. To change
          attendance, correct the handover / takeover transaction - attendance can never be typed over, which is what
          keeps the salary sheet defensible.
        </span>
      </div>
    </div>
  );
}
