import React, { useMemo, useState } from 'react';
import type { ColDef } from 'ag-grid-community';
import {
  Wallet,
  Play,
  RefreshCw,
  Lock,
  Unlock,
  Trash2,
  FileText,
  Printer,
  BadgeIndianRupee,
  CircleCheck
} from 'lucide-react';
import type { PayrollItemRow, PayrollRunRow } from '@shared/types';
import { api, type SalarySlipData } from '../api/client';
import { useApp } from '../context/AppContext';
import { useAsync } from '../utils/hooks';
import { Card, ConfirmDialog, Loading, Modal, PageHeader, Pill, SelectInput, StatCard } from '../components/ui';
import { DataGrid } from '../components/DataGrid';
import { amountInWords, formatDate, formatMoney, formatMoneyShort, monthLabel, periodOptions } from '../utils/format';
import { buildPdf, escapeHtml, printHeader, printHtml, savePdfBytes } from '../utils/exporters';

/**
 * Payroll: generate the salary register for a period, review it line by line,
 * finalise it, and print or export the individual salary slips.
 */
export function PayrollPage(): React.ReactElement {
  const { branches, can, notify, handleError, settings } = useApp();
  const periods = useMemo(() => periodOptions(36), []);
  const previous = new Date();
  previous.setDate(1);
  previous.setMonth(previous.getMonth() - 1);

  const [year, setYear] = useState(previous.getFullYear());
  const [month, setMonth] = useState(previous.getMonth() + 1);
  const [branchId, setBranchId] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<null | 'regenerate' | 'delete' | 'finalize' | 'paid' | 'reopen'>(null);
  const [slipFor, setSlipFor] = useState<PayrollItemRow | null>(null);

  const run = useAsync(
    () => api.payroll.findRun(year, month, branchId ? Number(branchId) : null),
    [year, month, branchId]
  );
  const items = useAsync(
    () => (run.data ? api.payroll.items(run.data.id, { page_size: 0 }) : Promise.resolve(null)),
    [run.data?.id]
  );

  const runRow: PayrollRunRow | null = run.data ?? null;
  const rows = items.data?.rows ?? [];

  const totals = useMemo(
    () => ({
      earned: rows.reduce((acc, row) => acc + row.salary_earned, 0),
      advance: rows.reduce((acc, row) => acc + row.advance_deduction, 0),
      fine: rows.reduce((acc, row) => acc + row.fine_deduction, 0),
      net: rows.reduce((acc, row) => acc + row.net_salary, 0)
    }),
    [rows]
  );

  const reloadAll = async (): Promise<void> => {
    await run.reload();
    await items.reload();
  };

  const generate = async (regenerate: boolean): Promise<void> => {
    setBusy(true);
    try {
      const result = await api.payroll.generate({
        year,
        month,
        branch_id: branchId ? Number(branchId) : null,
        regenerate
      });
      notify(`Payroll generated for ${result.drivers} driver(s).`, 'success');
      setConfirm(null);
      await reloadAll();
    } catch (error) {
      if (error instanceof Error && /draft payroll already exists/i.test(error.message)) {
        setConfirm('regenerate');
      } else {
        handleError(error);
      }
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (action: 'finalize' | 'paid' | 'reopen' | 'delete'): Promise<void> => {
    if (!runRow) return;
    setBusy(true);
    try {
      if (action === 'finalize') await api.payroll.finalize(runRow.id);
      if (action === 'paid') await api.payroll.markPaid(runRow.id);
      if (action === 'reopen') await api.payroll.reopen(runRow.id);
      if (action === 'delete') await api.payroll.remove(runRow.id);
      notify(
        action === 'delete'
          ? 'Draft payroll deleted; advances and fines have been restored.'
          : `Payroll ${action === 'paid' ? 'marked as paid' : `${action}d`}.`,
        'success'
      );
      setConfirm(null);
      await reloadAll();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  const columns = useMemo<ColDef<PayrollItemRow>[]>(
    () => [
      { field: 'driver_code', headerName: 'Driver ID', width: 105, pinned: 'left' },
      { field: 'driver_name', headerName: 'Driver Name', width: 180, pinned: 'left' },
      { field: 'branch_name', headerName: 'Branch', width: 125 },
      { field: 'category', headerName: 'Category', width: 105 },
      {
        field: 'monthly_salary',
        headerName: 'Monthly Salary',
        width: 125,
        type: 'numericColumn',
        valueFormatter: (p) => formatMoney(p.value)
      },
      {
        field: 'per_day_salary',
        headerName: 'Per Day',
        width: 100,
        type: 'numericColumn',
        valueFormatter: (p) => formatMoney(p.value)
      },
      { field: 'month_days', headerName: 'Month Days', width: 105, type: 'numericColumn' },
      { field: 'vehicle_days', headerName: 'Vehicle Days', width: 115, type: 'numericColumn' },
      { field: 'paid_leave_days', headerName: 'Paid Leave', width: 105, type: 'numericColumn' },
      { field: 'unpaid_leave_days', headerName: 'Unpaid Leave', width: 115, type: 'numericColumn' },
      { field: 'absent_days', headerName: 'No Vehicle', width: 105, type: 'numericColumn' },
      { field: 'working_days', headerName: 'Payable Days', width: 115, type: 'numericColumn' },
      {
        field: 'salary_earned',
        headerName: 'Salary Earned',
        width: 125,
        type: 'numericColumn',
        valueFormatter: (p) => formatMoney(p.value)
      },
      {
        field: 'advance_deduction',
        headerName: 'Advance Ded.',
        width: 120,
        type: 'numericColumn',
        valueFormatter: (p) => formatMoney(p.value)
      },
      {
        field: 'fine_deduction',
        headerName: 'Fine Ded.',
        width: 110,
        type: 'numericColumn',
        valueFormatter: (p) => formatMoney(p.value)
      },
      {
        field: 'net_salary',
        headerName: 'Net Salary',
        width: 125,
        type: 'numericColumn',
        pinned: 'right',
        cellStyle: { fontWeight: 650 },
        valueFormatter: (p) => formatMoney(p.value)
      },
      {
        headerName: 'Slip',
        width: 70,
        pinned: 'right',
        sortable: false,
        filter: false,
        cellRenderer: (params: { data: PayrollItemRow }) => (
          <button type="button" className="btn ghost icon" title="Salary slip" onClick={() => setSlipFor(params.data)}>
            <FileText size={15} />
          </button>
        )
      }
    ],
    []
  );

  return (
    <div>
      <PageHeader
        title="Payroll"
        subtitle="Salary register generated from attendance, advances, fines and leave"
        actions={
          <>
            {can('payroll.generate') && !runRow ? (
              <button type="button" className="btn primary" onClick={() => generate(false)} disabled={busy}>
                {busy ? <span className="spinner" /> : <Play size={16} />} Generate payroll
              </button>
            ) : null}
            {can('payroll.generate') && runRow?.status === 'DRAFT' ? (
              <button type="button" className="btn" onClick={() => setConfirm('regenerate')} disabled={busy}>
                <RefreshCw size={15} /> Regenerate
              </button>
            ) : null}
            {can('payroll.finalize') && runRow?.status === 'DRAFT' ? (
              <button type="button" className="btn primary" onClick={() => setConfirm('finalize')} disabled={busy}>
                <Lock size={15} /> Finalise
              </button>
            ) : null}
            {can('payroll.finalize') && runRow?.status === 'FINALIZED' ? (
              <button type="button" className="btn primary" onClick={() => setConfirm('paid')} disabled={busy}>
                <CircleCheck size={15} /> Mark as paid
              </button>
            ) : null}
            {can('payroll.finalize') && runRow && runRow.status !== 'DRAFT' ? (
              <button type="button" className="btn" onClick={() => setConfirm('reopen')} disabled={busy}>
                <Unlock size={15} /> Re-open
              </button>
            ) : null}
            {can('payroll.delete') && runRow?.status === 'DRAFT' ? (
              <button type="button" className="btn danger" onClick={() => setConfirm('delete')} disabled={busy}>
                <Trash2 size={15} /> Delete draft
              </button>
            ) : null}
          </>
        }
      />

      <div className="toolbar">
        <SelectInput
          label="Salary period"
          value={`${year}-${month}`}
          onChange={(value) => {
            const [y, m] = value.split('-');
            setYear(Number(y));
            setMonth(Number(m));
          }}
          options={periods.map((period) => ({ value: `${period.year}-${period.month}`, label: period.label }))}
          allowEmpty={false}
        />
        <SelectInput
          label="Branch"
          value={branchId}
          onChange={setBranchId}
          options={branches.map((branch) => ({ value: branch.id, label: branch.name }))}
          placeholder="All branches (single register)"
        />
        <div className="right">
          {runRow ? (
            <div className="flex" style={{ gap: 10 }}>
              <Pill value={runRow.status} />
              <span className="small muted">
                Generated {formatDate(runRow.generated_at)} by {runRow.generated_by_name ?? 'system'}
              </span>
            </div>
          ) : null}
        </div>
      </div>

      {run.loading ? <Loading label="Checking the salary register..." /> : null}

      {!run.loading && !runRow ? (
        <Card>
          <div className="empty-state">
            <Wallet size={30} className="icon" />
            <div className="bold">No payroll generated for {monthLabel(year, month)}</div>
            <div className="small">
              Generating reads the attendance sheet for the period, applies the salary rules from Settings, and recovers
              open advances and pending fines automatically.
            </div>
            {can('payroll.generate') ? (
              <button type="button" className="btn primary mt-2" onClick={() => generate(false)} disabled={busy}>
                {busy ? <span className="spinner" /> : <Play size={16} />} Generate payroll for {monthLabel(year, month)}
              </button>
            ) : null}
          </div>
        </Card>
      ) : null}

      {runRow ? (
        <>
          <div className="grid-cards mb-2">
            <StatCard label="Drivers" value={runRow.total_drivers} icon={<Wallet size={20} />} />
            <StatCard
              label="Salary earned"
              value={formatMoneyShort(totals.earned)}
              icon={<BadgeIndianRupee size={20} />}
            />
            <StatCard
              label="Advance recovered"
              value={formatMoneyShort(totals.advance)}
              icon={<BadgeIndianRupee size={20} />}
              color="var(--warn-500)"
              background="var(--warn-bg)"
            />
            <StatCard
              label="Fines recovered"
              value={formatMoneyShort(totals.fine)}
              icon={<BadgeIndianRupee size={20} />}
              color="var(--err-500)"
              background="var(--err-bg)"
            />
            <StatCard
              label="Net payable"
              value={formatMoneyShort(totals.net)}
              icon={<BadgeIndianRupee size={20} />}
              color="var(--ok-500)"
              background="var(--ok-bg)"
            />
          </div>

          <Card tight>
            <DataGrid<PayrollItemRow>
              rows={rows}
              columns={columns}
              loading={items.loading}
              exportTitle="Salary Register"
              exportSubtitle={`${monthLabel(year, month)} | ${
                branchId ? branches.find((b) => b.id === Number(branchId))?.name : 'All branches'
              } | ${runRow.status}`}
              getRowId={(row) => String(row.id)}
              onRowDoubleClicked={(row) => setSlipFor(row)}
              footer={
                <div className="flex wrap small" style={{ gap: 18 }}>
                  <span>
                    <span className="muted">Salary earned:</span> <strong>{formatMoney(totals.earned)}</strong>
                  </span>
                  <span>
                    <span className="muted">Advance:</span> <strong>{formatMoney(totals.advance)}</strong>
                  </span>
                  <span>
                    <span className="muted">Fine:</span> <strong>{formatMoney(totals.fine)}</strong>
                  </span>
                  <span>
                    <span className="muted">Net payable:</span> <strong>{formatMoney(totals.net)}</strong>
                  </span>
                  <span className="muted">Double-click a row to open the salary slip.</span>
                </div>
              }
            />
          </Card>
        </>
      ) : null}

      {slipFor && runRow ? (
        <SalarySlipDialog
          runId={runRow.id}
          driverId={slipFor.driver_id}
          onClose={() => setSlipFor(null)}
          companyName={settings?.company.company_name ?? 'Company'}
        />
      ) : null}

      {confirm === 'regenerate' ? (
        <ConfirmDialog
          title="Regenerate payroll"
          message={
            <>
              Replace the draft register for <strong>{monthLabel(year, month)}</strong>? Advance and fine recoveries made
              by the existing draft are reversed first, then recalculated - balances stay correct.
            </>
          }
          confirmLabel="Regenerate"
          tone="primary"
          busy={busy}
          onConfirm={() => generate(true)}
          onCancel={() => setConfirm(null)}
        />
      ) : null}

      {confirm === 'finalize' ? (
        <ConfirmDialog
          title="Finalise payroll"
          message={
            <>
              Finalise <strong>{monthLabel(year, month)}</strong>? After finalising, the attendance behind this period
              can no longer be changed and the register cannot be regenerated unless it is re-opened.
            </>
          }
          confirmLabel="Finalise"
          tone="primary"
          busy={busy}
          onConfirm={() => runAction('finalize')}
          onCancel={() => setConfirm(null)}
        />
      ) : null}

      {confirm === 'paid' ? (
        <ConfirmDialog
          title="Mark as paid"
          message={<>Mark the salary for {monthLabel(year, month)} as paid?</>}
          confirmLabel="Mark as paid"
          tone="primary"
          busy={busy}
          onConfirm={() => runAction('paid')}
          onCancel={() => setConfirm(null)}
        />
      ) : null}

      {confirm === 'reopen' ? (
        <ConfirmDialog
          title="Re-open payroll"
          message={<>Re-open {monthLabel(year, month)} so it can be corrected and regenerated?</>}
          confirmLabel="Re-open"
          tone="primary"
          busy={busy}
          onConfirm={() => runAction('reopen')}
          onCancel={() => setConfirm(null)}
        />
      ) : null}

      {confirm === 'delete' ? (
        <ConfirmDialog
          title="Delete draft payroll"
          message={
            <>
              Delete the draft register for <strong>{monthLabel(year, month)}</strong>? Every advance instalment and fine
              recovered by this draft is returned to its outstanding state.
            </>
          }
          confirmLabel="Delete draft"
          busy={busy}
          onConfirm={() => runAction('delete')}
          onCancel={() => setConfirm(null)}
        />
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------- salary slip */

function SalarySlipDialog({
  runId,
  driverId,
  onClose,
  companyName
}: {
  runId: number;
  driverId: number;
  onClose: () => void;
  companyName: string;
}): React.ReactElement {
  const { settings, notify, handleError } = useApp();
  const [busy, setBusy] = useState(false);
  const slip = useAsync(() => api.payroll.slip(runId, driverId), [runId, driverId]);

  const slipHtml = (data: SalarySlipData, logo: string | null): string => {
    const company = {
      name: settings?.company.company_name ?? companyName,
      address: [settings?.company.company_address, settings?.company.company_city].filter(Boolean).join(', '),
      phone: settings?.company.company_phone ?? '',
      logo
    };
    const deductions = data.item.advance_deduction + data.item.fine_deduction + data.item.other_deduction;

    return `
      ${printHeader(company, 'Salary Slip', data.period_label)}
      <div class="kv">
        <div><span>Driver ID</span><span>${escapeHtml(data.driver.driver_code)}</span></div>
        <div><span>Driver name</span><span>${escapeHtml(data.driver.name)}</span></div>
        <div><span>Father name</span><span>${escapeHtml(data.driver.father_name ?? '-')}</span></div>
        <div><span>Mobile</span><span>${escapeHtml(data.driver.mobile)}</span></div>
        <div><span>Branch</span><span>${escapeHtml(data.driver.branch_name ?? '-')}</span></div>
        <div><span>Category</span><span>${escapeHtml(data.driver.category ?? '-')}</span></div>
        <div><span>Licence</span><span>${escapeHtml(data.driver.licence_no ?? '-')}</span></div>
        <div><span>Joining date</span><span>${escapeHtml(formatDate(data.driver.joining_date))}</span></div>
      </div>

      <table>
        <thead><tr><th colspan="2">Attendance</th><th colspan="2">Earnings &amp; deductions</th></tr></thead>
        <tbody>
          <tr>
            <td>Days in month</td><td class="num">${data.item.month_days}</td>
            <td>Monthly salary</td><td class="num">${formatMoney(data.item.monthly_salary)}</td>
          </tr>
          <tr>
            <td>Vehicle assigned days</td><td class="num">${data.item.vehicle_days}</td>
            <td>Per day salary</td><td class="num">${formatMoney(data.item.per_day_salary)}</td>
          </tr>
          <tr>
            <td>Paid leave</td><td class="num">${data.item.paid_leave_days}</td>
            <td>Salary earned</td><td class="num">${formatMoney(data.item.salary_earned)}</td>
          </tr>
          <tr>
            <td>Unpaid leave</td><td class="num">${data.item.unpaid_leave_days}</td>
            <td>Advance deduction</td><td class="num">${formatMoney(data.item.advance_deduction)}</td>
          </tr>
          <tr>
            <td>Days without vehicle</td><td class="num">${data.item.absent_days}</td>
            <td>Fine deduction</td><td class="num">${formatMoney(data.item.fine_deduction)}</td>
          </tr>
          <tr>
            <td><strong>Payable days</strong></td><td class="num"><strong>${data.item.working_days}</strong></td>
            <td>Other deduction</td><td class="num">${formatMoney(data.item.other_deduction)}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <td>Total deductions</td><td class="num">${formatMoney(deductions)}</td>
            <td>NET SALARY</td><td class="num">${formatMoney(data.item.net_salary)}</td>
          </tr>
        </tfoot>
      </table>

      <p style="margin:8px 0 0;font-size:10.5px"><strong>Amount in words:</strong> ${escapeHtml(
        amountInWords(data.item.net_salary)
      )}</p>

      ${
        data.vehicles.length
          ? `<p style="margin:10px 0 4px;font-weight:700;font-size:11px">Vehicles operated in this period</p>
             <table><thead><tr><th>Vehicle</th><th class="num">Days</th></tr></thead><tbody>
             ${data.vehicles
               .map((v) => `<tr><td>${escapeHtml(v.vehicle_no)}</td><td class="num">${v.days}</td></tr>`)
               .join('')}
             </tbody></table>`
          : ''
      }

      ${
        data.advances.length || data.fines.length
          ? `<p style="margin:10px 0 4px;font-weight:700;font-size:11px">Deduction detail</p>
             <table><thead><tr><th>Type</th><th>Reference</th><th>Details</th><th class="num">Amount</th></tr></thead><tbody>
             ${data.advances
               .map(
                 (a) =>
                   `<tr><td>Advance</td><td>${escapeHtml(a.advance_no)}</td><td>Instalment recovered</td><td class="num">${formatMoney(
                     a.amount
                   )}</td></tr>`
               )
               .join('')}
             ${data.fines
               .map(
                 (f) =>
                   `<tr><td>Fine</td><td>${escapeHtml(f.fine_no)}</td><td>${escapeHtml(
                     f.reason
                   )}</td><td class="num">${formatMoney(f.amount)}</td></tr>`
               )
               .join('')}
             </tbody></table>`
          : ''
      }

      <div class="sign-row">
        <div>Driver signature</div>
        <div>Prepared by</div>
        <div>Authorised signatory</div>
      </div>
      <div class="foot-note">This is a computer generated salary slip. Period: ${escapeHtml(data.period_label)}.</div>`;
  };

  const doPrint = async (): Promise<void> => {
    if (!slip.data) return;
    const logo = await api.settings.logo().catch(() => null);
    printHtml(`Salary slip - ${slip.data.driver.name}`, slipHtml(slip.data, logo), 'portrait');
  };

  const doPdf = async (): Promise<void> => {
    if (!slip.data) return;
    setBusy(true);
    try {
      const data = slip.data;
      const bytes = await buildPdf({
        title: `Salary Slip - ${data.driver.name} (${data.driver.driver_code})`,
        subtitle: `${data.period_label} | ${data.driver.branch_name ?? ''} | Net payable ${formatMoney(
          data.item.net_salary
        )} | ${amountInWords(data.item.net_salary)}`,
        company: settings?.company.company_name ?? companyName,
        orientation: 'portrait',
        columns: [
          { key: 'particular', title: 'Particulars', width: 220, align: 'left', type: 'text' },
          { key: 'value', title: 'Value', width: 110, align: 'right', type: 'text' }
        ],
        rows: [
          { particular: 'Driver ID', value: data.driver.driver_code },
          { particular: 'Driver name', value: data.driver.name },
          { particular: 'Father name', value: data.driver.father_name ?? '-' },
          { particular: 'Mobile', value: data.driver.mobile },
          { particular: 'Branch', value: data.driver.branch_name ?? '-' },
          { particular: 'Joining date', value: formatDate(data.driver.joining_date) },
          { particular: 'Days in month', value: String(data.item.month_days) },
          { particular: 'Vehicle assigned days', value: String(data.item.vehicle_days) },
          { particular: 'Paid leave days', value: String(data.item.paid_leave_days) },
          { particular: 'Unpaid leave days', value: String(data.item.unpaid_leave_days) },
          { particular: 'Days without vehicle', value: String(data.item.absent_days) },
          { particular: 'Payable days', value: String(data.item.working_days) },
          { particular: 'Monthly salary', value: formatMoney(data.item.monthly_salary) },
          { particular: 'Per day salary', value: formatMoney(data.item.per_day_salary) },
          { particular: 'Salary earned', value: formatMoney(data.item.salary_earned) },
          { particular: 'Advance deduction', value: formatMoney(data.item.advance_deduction) },
          { particular: 'Fine deduction', value: formatMoney(data.item.fine_deduction) },
          { particular: 'Other deduction', value: formatMoney(data.item.other_deduction) },
          { particular: 'NET SALARY', value: formatMoney(data.item.net_salary) },
          ...data.vehicles.map((v) => ({ particular: `Vehicle ${v.vehicle_no}`, value: `${v.days} day(s)` })),
          ...data.advances.map((a) => ({ particular: `Advance ${a.advance_no}`, value: formatMoney(a.amount) })),
          ...data.fines.map((f) => ({ particular: `Fine ${f.fine_no} - ${f.reason}`, value: formatMoney(f.amount) }))
        ]
      });
      const saved = await savePdfBytes(bytes, `salary-slip-${data.driver.driver_code}-${data.period_label}`);
      if (saved) notify('Salary slip PDF saved.', 'success');
    } catch (error) {
      handleError(error, 'The salary slip PDF could not be created.');
    } finally {
      setBusy(false);
    }
  };

  const data = slip.data;

  return (
    <Modal
      title="Salary slip"
      subtitle={data ? `${data.driver.name} (${data.driver.driver_code}) - ${data.period_label}` : undefined}
      size="md"
      onClose={onClose}
      icon={<FileText size={18} />}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
          <button type="button" className="btn" onClick={doPrint} disabled={!data}>
            <Printer size={15} /> Print
          </button>
          <button type="button" className="btn primary" onClick={doPdf} disabled={!data || busy}>
            {busy ? <span className="spinner" /> : <FileText size={15} />} Export PDF
          </button>
        </>
      }
    >
      {slip.loading || !data ? (
        <Loading label="Preparing the salary slip..." />
      ) : (
        <div>
          <dl className="kv mb-2">
            <dt>Driver</dt>
            <dd>
              {data.driver.name} ({data.driver.driver_code})
            </dd>
            <dt>Branch</dt>
            <dd>{data.driver.branch_name ?? '-'}</dd>
            <dt>Period</dt>
            <dd>{data.period_label}</dd>
            <dt>Status</dt>
            <dd>
              <Pill value={data.run.status} />
            </dd>
          </dl>

          <table className="table">
            <thead>
              <tr>
                <th>Attendance</th>
                <th className="num">Days</th>
                <th>Earnings / deductions</th>
                <th className="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Days in month</td>
                <td className="num">{data.item.month_days}</td>
                <td>Monthly salary</td>
                <td className="num">{formatMoney(data.item.monthly_salary)}</td>
              </tr>
              <tr>
                <td>Vehicle assigned days</td>
                <td className="num">{data.item.vehicle_days}</td>
                <td>Per day salary</td>
                <td className="num">{formatMoney(data.item.per_day_salary)}</td>
              </tr>
              <tr>
                <td>Paid leave</td>
                <td className="num">{data.item.paid_leave_days}</td>
                <td>Salary earned</td>
                <td className="num">{formatMoney(data.item.salary_earned)}</td>
              </tr>
              <tr>
                <td>Unpaid leave</td>
                <td className="num">{data.item.unpaid_leave_days}</td>
                <td>Advance deduction</td>
                <td className="num">{formatMoney(data.item.advance_deduction)}</td>
              </tr>
              <tr>
                <td>Days without vehicle</td>
                <td className="num">{data.item.absent_days}</td>
                <td>Fine deduction</td>
                <td className="num">{formatMoney(data.item.fine_deduction)}</td>
              </tr>
              <tr>
                <td className="bold">Payable days</td>
                <td className="num bold">{data.item.working_days}</td>
                <td className="bold">Net salary</td>
                <td className="num bold">{formatMoney(data.item.net_salary)}</td>
              </tr>
            </tbody>
          </table>

          <p className="small mt-1">
            <strong>In words:</strong> {amountInWords(data.item.net_salary)}
          </p>

          {data.vehicles.length ? (
            <>
              <div className="divider" />
              <div className="bold mb-1">Vehicles operated</div>
              <div className="chip-row">
                {data.vehicles.map((vehicle) => (
                  <span className="pill info" key={vehicle.vehicle_no}>
                    {vehicle.vehicle_no} - {vehicle.days}d
                  </span>
                ))}
              </div>
            </>
          ) : null}

          {data.advances.length || data.fines.length ? (
            <>
              <div className="divider" />
              <div className="bold mb-1">Deduction detail</div>
              <table className="table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Reference</th>
                    <th>Details</th>
                    <th className="num">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {data.advances.map((advance) => (
                    <tr key={`a-${advance.advance_no}`}>
                      <td>Advance</td>
                      <td className="mono">{advance.advance_no}</td>
                      <td>Instalment recovered</td>
                      <td className="num">{formatMoney(advance.amount)}</td>
                    </tr>
                  ))}
                  {data.fines.map((fine) => (
                    <tr key={`f-${fine.fine_no}`}>
                      <td>Fine</td>
                      <td className="mono">{fine.fine_no}</td>
                      <td>{fine.reason}</td>
                      <td className="num">{formatMoney(fine.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
