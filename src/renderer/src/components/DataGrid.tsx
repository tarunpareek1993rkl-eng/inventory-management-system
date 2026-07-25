import React, { useMemo, useRef } from 'react';
import { AgGridReact } from 'ag-grid-react';
import {
  themeQuartz,
  colorSchemeDark,
  type ColDef,
  type GridApi,
  type GridReadyEvent,
  type RowClickedEvent,
  type RowDoubleClickedEvent
} from 'ag-grid-community';
import { FileSpreadsheet, FileText, Printer } from 'lucide-react';
import type { ReportColumn } from '@shared/types';
import { useApp } from '../context/AppContext';
import { exportToExcel, exportToPdf, printHtml, reportToHtml, type ExportPayload } from '../utils/exporters';
import { api } from '../api/client';

/**
 * One grid component for the whole application.
 *
 * It wires AG Grid's theming API to the application theme, and turns the
 * currently displayed rows (after filtering and sorting) into the export
 * payload, so what the user sees is exactly what lands in Excel, PDF or paper.
 */

export interface DataGridProps<T> {
  rows: T[];
  columns: ColDef<T>[];
  loading?: boolean;
  height?: 'default' | 'short' | 'tall';
  quickFilter?: string;
  onRowClicked?: (row: T) => void;
  onRowDoubleClicked?: (row: T) => void;
  getRowId?: (row: T) => string;
  exportTitle?: string;
  exportSubtitle?: string;
  pagination?: boolean;
  pageSize?: number;
  autoSizeToFit?: boolean;
  footer?: React.ReactNode;
}

export interface GridToolbarHandle {
  exportExcel: () => void;
  exportPdf: () => void;
  print: () => void;
}

function columnsToReportColumns<T>(defs: ColDef<T>[]): ReportColumn[] {
  return defs
    .filter((def) => def.field && def.headerName !== '' && !def.hide)
    .map((def) => ({
      key: String(def.field),
      title: def.headerName ?? String(def.field),
      width: typeof def.width === 'number' ? def.width : 110,
      align: (def.type === 'numericColumn' ? 'right' : 'left') as 'left' | 'right',
      type: def.type === 'numericColumn' ? ('number' as const) : ('text' as const)
    }));
}

export function DataGrid<T extends object>({
  rows,
  columns,
  loading,
  height = 'default',
  quickFilter,
  onRowClicked,
  onRowDoubleClicked,
  getRowId,
  exportTitle = 'Data',
  exportSubtitle,
  pagination = true,
  pageSize = 50,
  autoSizeToFit = false,
  footer
}: DataGridProps<T>): React.ReactElement {
  const { theme, settings, notify, handleError } = useApp();
  const apiRef = useRef<GridApi<T> | null>(null);

  const gridTheme = useMemo(
    () =>
      theme === 'dark'
        ? themeQuartz.withPart(colorSchemeDark).withParams({
            accentColor: '#3b82f6',
            backgroundColor: '#131c2e',
            headerBackgroundColor: '#18233a',
            foregroundColor: '#e6edf7',
            borderColor: '#24304a',
            oddRowBackgroundColor: '#141d30',
            fontFamily: 'Segoe UI, Inter, system-ui, sans-serif',
            fontSize: 12.5,
            headerFontSize: 12,
            rowHeight: 34,
            headerHeight: 38
          })
        : themeQuartz.withParams({
            accentColor: '#2563eb',
            backgroundColor: '#ffffff',
            headerBackgroundColor: '#eef2f7',
            foregroundColor: '#0f172a',
            borderColor: '#dbe2ea',
            oddRowBackgroundColor: '#fafbfd',
            fontFamily: 'Segoe UI, Inter, system-ui, sans-serif',
            fontSize: 12.5,
            headerFontSize: 12,
            rowHeight: 34,
            headerHeight: 38
          }),
    [theme]
  );

  const defaultColDef = useMemo<ColDef<T>>(
    () => ({
      sortable: true,
      filter: true,
      resizable: true,
      minWidth: 90,
      flex: autoSizeToFit ? 1 : undefined
    }),
    [autoSizeToFit]
  );

  const visibleRows = (): Record<string, unknown>[] => {
    const grid = apiRef.current;
    if (!grid) return rows as unknown as Record<string, unknown>[];
    const out: Record<string, unknown>[] = [];
    grid.forEachNodeAfterFilterAndSort((node) => {
      if (node.data) out.push(node.data as unknown as Record<string, unknown>);
    });
    return out;
  };

  const payload = (): ExportPayload => ({
    title: exportTitle,
    subtitle: exportSubtitle,
    columns: columnsToReportColumns(columns),
    rows: visibleRows(),
    company: settings?.company.company_name ?? 'Driver Payroll & Fleet Management ERP',
    generatedAt: new Date().toLocaleString()
  });

  const doExcel = async (): Promise<void> => {
    try {
      const saved = await exportToExcel(payload());
      if (saved) notify('Excel file saved.', 'success');
    } catch (error) {
      handleError(error, 'The Excel export failed.');
    }
  };

  const doPdf = async (): Promise<void> => {
    try {
      const saved = await exportToPdf(payload());
      if (saved) notify('PDF file saved.', 'success');
    } catch (error) {
      handleError(error, 'The PDF export failed.');
    }
  };

  const doPrint = async (): Promise<void> => {
    try {
      const logo = await api.settings.logo().catch(() => null);
      printHtml(exportTitle, reportToHtml(payload(), logo), 'landscape');
    } catch (error) {
      handleError(error, 'Printing failed.');
    }
  };

  return (
    <div>
      <div className="flex between mb-1 no-print">
        <div className="small muted">
          {loading ? 'Loading...' : `${rows.length.toLocaleString('en-IN')} record(s)`}
        </div>
        <div className="flex">
          <button type="button" className="btn sm" onClick={doExcel} title="Export to Excel">
            <FileSpreadsheet size={14} /> Excel
          </button>
          <button type="button" className="btn sm" onClick={doPdf} title="Export to PDF">
            <FileText size={14} /> PDF
          </button>
          <button type="button" className="btn sm" onClick={doPrint} title="Print (Ctrl+P)">
            <Printer size={14} /> Print
          </button>
        </div>
      </div>

      <div className={`grid-wrap${height === 'short' ? ' short' : height === 'tall' ? ' tall' : ''}`}>
        <AgGridReact<T>
          theme={gridTheme}
          rowData={rows}
          columnDefs={columns}
          defaultColDef={defaultColDef}
          quickFilterText={quickFilter}
          pagination={pagination}
          paginationPageSize={pageSize}
          paginationPageSizeSelector={[25, 50, 100, 200, 500]}
          animateRows
          suppressCellFocus={false}
          rowSelection={{ mode: 'singleRow', checkboxes: false, enableClickSelection: true }}
          getRowId={getRowId ? (params) => getRowId(params.data) : undefined}
          onGridReady={(event: GridReadyEvent<T>) => {
            apiRef.current = event.api;
          }}
          onRowClicked={(event: RowClickedEvent<T>) => event.data && onRowClicked?.(event.data)}
          onRowDoubleClicked={(event: RowDoubleClickedEvent<T>) => event.data && onRowDoubleClicked?.(event.data)}
          loading={loading}
          overlayNoRowsTemplate={'<span class="ag-overlay-no-rows-center">No records found</span>'}
        />
      </div>
      {footer ? <div className="mt-1">{footer}</div> : null}
    </div>
  );
}

/** Shared cell renderers. */
export const cellRenderers = {
  status: (params: { value?: string }): React.ReactElement => {
    const value = params.value ?? '';
    const tone =
      ['ACTIVE', 'RUNNING', 'APPROVED', 'RECOVERED', 'CLOSED', 'PAID'].includes(value)
        ? 'ok'
        : ['IDLE', 'PENDING', 'DRAFT', 'SUSPENDED', 'WORKSHOP'].includes(value)
          ? 'warn'
          : ['TERMINATED', 'REJECTED', 'CANCELLED', 'OFF_ROAD'].includes(value)
            ? 'err'
            : ['OPEN', 'FINALIZED'].includes(value)
              ? 'info'
              : 'muted';
    return <span className={`pill ${tone}`}>{value.replace(/_/g, ' ') || '-'}</span>;
  },
  vehicle: (params: { value?: string }): React.ReactElement =>
    params.value ? <span className="cell-vehicle">{params.value}</span> : <span className="muted">-</span>
};
