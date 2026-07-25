import React, { useMemo, useState } from 'react';
import type { ColDef } from 'ag-grid-community';
import { FileBarChart, Play, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import type { ReportKey, ReportResult } from '@shared/types';
import { api, type DriverOption, type VehicleOption } from '../api/client';
import { useApp } from '../context/AppContext';
import { useAsync } from '../utils/hooks';
import { Card, EmptyState, Loading, PageHeader, SelectInput, TextInput } from '../components/ui';
import { DataGrid } from '../components/DataGrid';
import { exportToExcel, exportToPdf, printHtml, reportToHtml, type ExportPayload } from '../utils/exporters';
import { formatDate, formatMoney, periodOptions } from '../utils/format';

/**
 * Report centre: fourteen registers driven by one engine, each exportable to
 * Excel and PDF and printable with the company letterhead.
 */
export function ReportsPage(): React.ReactElement {
  const { branches, settings, notify, handleError } = useApp();
  const periods = useMemo(() => periodOptions(36), []);
  const now = new Date();

  const [reportKey, setReportKey] = useState<ReportKey>('driver_register');
  const [branchId, setBranchId] = useState('');
  const [driverId, setDriverId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [status, setStatus] = useState('');
  const [result, setResult] = useState<ReportResult | null>(null);
  const [busy, setBusy] = useState(false);

  const definitions = useAsync(() => api.reports.list(), []);
  const drivers = useAsync<DriverOption[]>(() => api.drivers.options(null), []);
  const vehicles = useAsync<VehicleOption[]>(() => api.vehicles.options(null), []);

  const definition = (definitions.data ?? []).find((item) => item.key === reportKey);
  const needs = definition?.needs ?? [];

  const run = async (): Promise<void> => {
    setBusy(true);
    try {
      const report = await api.reports.run({
        key: reportKey,
        branch_id: branchId ? Number(branchId) : null,
        driver_id: driverId ? Number(driverId) : null,
        vehicle_id: vehicleId ? Number(vehicleId) : null,
        year,
        month,
        from_date: fromDate || null,
        to_date: toDate || null,
        status: status || null
      });
      setResult(report);
      notify(`${report.title}: ${report.rows.length} record(s).`, 'success');
    } catch (error) {
      setResult(null);
      handleError(error, 'The report could not be generated.');
    } finally {
      setBusy(false);
    }
  };

  const payload = (): ExportPayload => ({
    title: result?.title ?? 'Report',
    subtitle: result?.subtitle,
    columns: result?.columns ?? [],
    rows: result?.rows ?? [],
    totals: result?.totals,
    company: settings?.company.company_name ?? 'Company',
    generatedAt: result?.generated_at,
    orientation: (result?.columns.length ?? 0) > 8 ? 'landscape' : 'portrait'
  });

  const doExcel = async (): Promise<void> => {
    try {
      if (await exportToExcel(payload())) notify('Excel file saved.', 'success');
    } catch (error) {
      handleError(error, 'The Excel export failed.');
    }
  };

  const doPdf = async (): Promise<void> => {
    try {
      if (await exportToPdf(payload())) notify('PDF file saved.', 'success');
    } catch (error) {
      handleError(error, 'The PDF export failed.');
    }
  };

  const doPrint = async (): Promise<void> => {
    const logo = await api.settings.logo().catch(() => null);
    printHtml(
      result?.title ?? 'Report',
      reportToHtml(payload(), logo),
      (result?.columns.length ?? 0) > 8 ? 'landscape' : 'portrait'
    );
  };

  const columns = useMemo<ColDef<Record<string, unknown>>[]>(() => {
    if (!result) return [];
    return result.columns.map((column) => ({
      field: column.key,
      headerName: column.title,
      width: column.width ?? 120,
      type: column.type === 'currency' || column.type === 'number' ? 'numericColumn' : undefined,
      valueFormatter:
        column.type === 'currency'
          ? (params) => formatMoney(params.value)
          : column.type === 'date'
            ? (params) => formatDate(params.value)
            : undefined
    }));
  }, [result]);

  return (
    <div>
      <PageHeader
        title="Reports"
        subtitle="Every register in the system, exportable to Excel and PDF or printable on letterhead"
        actions={
          result ? (
            <>
              <button type="button" className="btn" onClick={doExcel}>
                <FileSpreadsheet size={15} /> Excel
              </button>
              <button type="button" className="btn" onClick={doPdf}>
                <FileText size={15} /> PDF
              </button>
              <button type="button" className="btn" onClick={doPrint}>
                <Printer size={15} /> Print
              </button>
            </>
          ) : null
        }
      />

      <Card tight>
        <div className="toolbar" style={{ marginBottom: 0 }}>
          <SelectInput
            label="Report"
            value={reportKey}
            onChange={(value) => {
              setReportKey(value as ReportKey);
              setResult(null);
            }}
            options={(definitions.data ?? []).map((item) => ({ value: item.key, label: item.title }))}
            allowEmpty={false}
            className="grow"
          />

          {needs.includes('branch') ? (
            <SelectInput
              label="Branch"
              value={branchId}
              onChange={setBranchId}
              options={branches.map((branch) => ({ value: branch.id, label: branch.name }))}
              placeholder="All branches"
            />
          ) : null}

          {needs.includes('driver') ? (
            <SelectInput
              label="Driver"
              value={driverId}
              onChange={setDriverId}
              options={(drivers.data ?? []).map((driver) => ({
                value: driver.id,
                label: `${driver.name} (${driver.driver_code})`
              }))}
              placeholder="All drivers"
              required={reportKey === 'driver_history'}
            />
          ) : null}

          {needs.includes('vehicle') ? (
            <SelectInput
              label="Vehicle"
              value={vehicleId}
              onChange={setVehicleId}
              options={(vehicles.data ?? []).map((vehicle) => ({ value: vehicle.id, label: vehicle.vehicle_no }))}
              placeholder="Select a vehicle"
              required={reportKey === 'vehicle_history'}
            />
          ) : null}

          {needs.includes('period') ? (
            <SelectInput
              label="Period"
              value={`${year}-${month}`}
              onChange={(value) => {
                const [y, m] = value.split('-');
                setYear(Number(y));
                setMonth(Number(m));
              }}
              options={periods.map((period) => ({ value: `${period.year}-${period.month}`, label: period.label }))}
              allowEmpty={false}
            />
          ) : null}

          {needs.includes('year') ? (
            <SelectInput
              label="Year"
              value={year}
              onChange={(value) => setYear(Number(value))}
              options={Array.from({ length: 10 }, (_, index) => {
                const value = now.getFullYear() - index;
                return { value, label: String(value) };
              })}
              allowEmpty={false}
            />
          ) : null}

          {needs.includes('dates') ? (
            <>
              <TextInput label="From date" type="date" value={fromDate} onChange={setFromDate} />
              <TextInput label="To date" type="date" value={toDate} onChange={setToDate} />
            </>
          ) : null}

          {needs.includes('status') ? (
            <TextInput label="Status filter" value={status} onChange={setStatus} placeholder="e.g. OPEN, PENDING" />
          ) : null}

          <div className="right">
            <button type="button" className="btn primary" onClick={run} disabled={busy}>
              {busy ? <span className="spinner" /> : <Play size={15} />} Generate
            </button>
          </div>
        </div>
      </Card>

      <div className="mt-2">
        {busy ? <Loading label="Generating the report..." /> : null}

        {!busy && !result ? (
          <Card>
            <EmptyState
              icon={<FileBarChart size={30} />}
              title="Choose a report and press Generate"
              hint="Driver register, vehicle register, salary register, attendance register, branch salary, driver and vehicle history, allocations, transfers, leave, advances, fines, payroll and documents."
            />
          </Card>
        ) : null}

        {!busy && result ? (
          <Card
            title={
              <span>
                {result.title} <span className="muted small">| {result.subtitle}</span>
              </span>
            }
            tight
          >
            <DataGrid<Record<string, unknown>>
              rows={result.rows}
              columns={columns}
              exportTitle={result.title}
              exportSubtitle={result.subtitle}
              pageSize={100}
              footer={
                result.totals && Object.keys(result.totals).length ? (
                  <div className="flex wrap small" style={{ gap: 18 }}>
                    {Object.entries(result.totals).map(([key, value]) => (
                      <span key={key}>
                        <span className="muted">
                          {result.columns.find((column) => column.key === key)?.title ?? key}:
                        </span>{' '}
                        <strong>{formatMoney(value)}</strong>
                      </span>
                    ))}
                  </div>
                ) : null
              }
            />
          </Card>
        ) : null}
      </div>
    </div>
  );
}
