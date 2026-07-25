import React, { useMemo, useState } from 'react';
import type { ColDef } from 'ag-grid-community';
import { HandCoins, Plus, Pencil, Trash2, Ban, IndianRupee, ListChecks } from 'lucide-react';
import type { Advance, AdvanceRow } from '@shared/types';
import { ADVANCE_STATUSES, RECOVERY_TYPES } from '@shared/constants';
import { api, type DriverOption } from '../api/client';
import { useApp } from '../context/AppContext';
import { useAsync, useDebounced, useForm } from '../utils/hooks';
import {
  Card,
  ConfirmDialog,
  Loading,
  Modal,
  PageHeader,
  SelectInput,
  StatCard,
  TextArea,
  TextInput
} from '../components/ui';
import { DataGrid, cellRenderers } from '../components/DataGrid';
import { formatDate, formatMoney, formatMoneyShort, todayIso } from '../utils/format';

/** Salary advances with instalment plans, manual recovery and auto deduction. */
export function AdvancesPage(): React.ReactElement {
  const { branches, can, notify, handleError } = useApp();
  const [search, setSearch] = useState('');
  const [branchId, setBranchId] = useState('');
  const [status, setStatus] = useState('OPEN');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const debounced = useDebounced(search, 250);

  const [editing, setEditing] = useState<AdvanceRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [recoverFor, setRecoverFor] = useState<AdvanceRow | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AdvanceRow | null>(null);
  const [confirmCancel, setConfirmCancel] = useState<AdvanceRow | null>(null);
  const [busy, setBusy] = useState(false);

  const advances = useAsync(
    () =>
      api.advances.list({
        search: debounced,
        branch_id: branchId ? Number(branchId) : null,
        status: status || null,
        from_date: fromDate || null,
        to_date: toDate || null,
        page_size: 0
      }),
    [debounced, branchId, status, fromDate, toDate]
  );

  const rows = advances.data?.rows ?? [];
  const totals = useMemo(
    () => ({
      amount: rows.reduce((acc, row) => acc + row.amount, 0),
      recovered: rows.reduce((acc, row) => acc + row.recovered_amount, 0),
      balance: rows.reduce((acc, row) => acc + (row.status === 'OPEN' ? row.balance : 0), 0)
    }),
    [rows]
  );

  const columns = useMemo<ColDef<AdvanceRow>[]>(
    () => [
      { field: 'advance_no', headerName: 'Advance No', width: 120, pinned: 'left' },
      { field: 'advance_date', headerName: 'Date', width: 105, valueFormatter: (p) => formatDate(p.value) },
      { field: 'driver_code', headerName: 'Driver ID', width: 100 },
      { field: 'driver_name', headerName: 'Driver', width: 175 },
      { field: 'branch_name', headerName: 'Branch', width: 125 },
      {
        field: 'amount',
        headerName: 'Amount',
        width: 115,
        type: 'numericColumn',
        valueFormatter: (p) => formatMoney(p.value)
      },
      {
        field: 'recovery_type',
        headerName: 'Recovery',
        width: 115,
        valueFormatter: (p) => (p.value === 'INSTALLMENT' ? 'Instalment' : 'Full')
      },
      {
        field: 'installment_amount',
        headerName: 'Instalment',
        width: 110,
        type: 'numericColumn',
        valueFormatter: (p) => (Number(p.value) ? formatMoney(p.value) : '-')
      },
      {
        field: 'recovered_amount',
        headerName: 'Recovered',
        width: 115,
        type: 'numericColumn',
        valueFormatter: (p) => formatMoney(p.value)
      },
      {
        field: 'balance',
        headerName: 'Balance',
        width: 115,
        type: 'numericColumn',
        cellStyle: { fontWeight: 650 },
        valueFormatter: (p) => formatMoney(p.value)
      },
      { field: 'status', headerName: 'Status', width: 105, cellRenderer: cellRenderers.status },
      { field: 'remarks', headerName: 'Remarks', width: 200 },
      {
        headerName: 'Actions',
        width: 150,
        pinned: 'right',
        sortable: false,
        filter: false,
        cellRenderer: (params: { data: AdvanceRow }) => (
          <div className="flex" style={{ gap: 4 }}>
            {can('advances.edit') && params.data.status === 'OPEN' ? (
              <button
                type="button"
                className="btn ghost icon"
                title="Record a cash recovery"
                onClick={() => setRecoverFor(params.data)}
              >
                <IndianRupee size={15} />
              </button>
            ) : null}
            {can('advances.edit') && params.data.recovered_amount === 0 && params.data.status === 'OPEN' ? (
              <button type="button" className="btn ghost icon" title="Edit" onClick={() => setEditing(params.data)}>
                <Pencil size={15} />
              </button>
            ) : null}
            {can('advances.edit') && params.data.status === 'OPEN' ? (
              <button
                type="button"
                className="btn ghost icon"
                title="Cancel advance"
                onClick={() => setConfirmCancel(params.data)}
              >
                <Ban size={15} color="var(--warn-500)" />
              </button>
            ) : null}
            {can('advances.delete') && params.data.recovered_amount === 0 ? (
              <button
                type="button"
                className="btn ghost icon"
                title="Delete"
                onClick={() => setConfirmDelete(params.data)}
              >
                <Trash2 size={15} color="var(--err-500)" />
              </button>
            ) : null}
          </div>
        )
      }
    ],
    [can]
  );

  const doDelete = async (): Promise<void> => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      await api.advances.remove(confirmDelete.id);
      notify(`Advance ${confirmDelete.advance_no} deleted.`, 'success');
      setConfirmDelete(null);
      await advances.reload();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  const doCancel = async (): Promise<void> => {
    if (!confirmCancel) return;
    setBusy(true);
    try {
      await api.advances.cancel(confirmCancel.id, 'Cancelled from the advance register');
      notify(`Advance ${confirmCancel.advance_no} cancelled.`, 'success');
      setConfirmCancel(null);
      await advances.reload();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Advances"
        subtitle="Salary advances and their recovery - open balances are deducted automatically in payroll"
        actions={
          can('advances.create') ? (
            <button type="button" className="btn primary" onClick={() => setCreating(true)}>
              <Plus size={16} /> New advance
            </button>
          ) : null
        }
      />

      <div className="grid-cards mb-2">
        <StatCard label="Advance issued" value={formatMoneyShort(totals.amount)} icon={<HandCoins size={20} />} />
        <StatCard
          label="Recovered"
          value={formatMoneyShort(totals.recovered)}
          icon={<ListChecks size={20} />}
          color="var(--ok-500)"
          background="var(--ok-bg)"
        />
        <StatCard
          label="Outstanding"
          value={formatMoneyShort(totals.balance)}
          icon={<IndianRupee size={20} />}
          color="var(--warn-500)"
          background="var(--warn-bg)"
        />
      </div>

      <div className="toolbar">
        <div className="field grow">
          <label>Search</label>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Advance number, driver name or driver ID"
          />
        </div>
        <SelectInput
          label="Branch"
          value={branchId}
          onChange={setBranchId}
          options={branches.map((branch) => ({ value: branch.id, label: branch.name }))}
          placeholder="All branches"
        />
        <SelectInput
          label="Status"
          value={status}
          onChange={setStatus}
          options={ADVANCE_STATUSES.map((value) => ({ value, label: value }))}
          placeholder="All statuses"
        />
        <TextInput label="From" type="date" value={fromDate} onChange={setFromDate} />
        <TextInput label="To" type="date" value={toDate} onChange={setToDate} />
      </div>

      <Card tight>
        <DataGrid<AdvanceRow>
          rows={rows}
          columns={columns}
          loading={advances.loading}
          exportTitle="Advance Register"
          getRowId={(row) => String(row.id)}
        />
      </Card>

      {creating || editing ? (
        <AdvanceForm
          advance={editing}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={async () => {
            setCreating(false);
            setEditing(null);
            await advances.reload();
          }}
        />
      ) : null}

      {recoverFor ? (
        <RecoveryDialog
          advance={recoverFor}
          onClose={() => setRecoverFor(null)}
          onSaved={async () => {
            setRecoverFor(null);
            await advances.reload();
          }}
        />
      ) : null}

      {confirmDelete ? (
        <ConfirmDialog
          title="Delete advance"
          message={
            <>
              Delete advance <strong>{confirmDelete.advance_no}</strong> of {confirmDelete.driver_name}?
            </>
          }
          confirmLabel="Delete"
          busy={busy}
          onConfirm={doDelete}
          onCancel={() => setConfirmDelete(null)}
        />
      ) : null}

      {confirmCancel ? (
        <ConfirmDialog
          title="Cancel advance"
          message={
            <>
              Cancel advance <strong>{confirmCancel.advance_no}</strong>? The outstanding balance of{' '}
              {formatMoney(confirmCancel.balance)} will no longer be recovered from salary.
            </>
          }
          confirmLabel="Cancel advance"
          busy={busy}
          onConfirm={doCancel}
          onCancel={() => setConfirmCancel(null)}
        />
      ) : null}
    </div>
  );
}

function AdvanceForm({
  advance,
  onClose,
  onSaved
}: {
  advance: AdvanceRow | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}): React.ReactElement {
  const { notify, handleError } = useApp();
  const [busy, setBusy] = useState(false);
  const drivers = useAsync<DriverOption[]>(() => api.drivers.options(null), []);
  const { values, setValue } = useForm<Partial<Advance>>(
    advance ?? {
      driver_id: undefined,
      advance_date: todayIso(),
      amount: 0,
      recovery_type: 'FULL',
      installment_amount: 0,
      remarks: ''
    }
  );

  const outstanding = useAsync(
    () => (values.driver_id ? api.advances.openFor(Number(values.driver_id)) : Promise.resolve([])),
    [values.driver_id]
  );

  const save = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    try {
      const payload: Partial<Advance> = {
        driver_id: Number(values.driver_id),
        advance_date: values.advance_date,
        amount: Number(values.amount),
        recovery_type: values.recovery_type,
        installment_amount: Number(values.installment_amount ?? 0),
        remarks: values.remarks
      };
      if (advance) await api.advances.update(advance.id, payload);
      else await api.advances.create(payload);
      notify(advance ? 'Advance updated.' : 'Advance recorded.', 'success');
      await onSaved();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  const currentOutstanding = (outstanding.data ?? []).reduce((acc, row) => acc + row.balance, 0);

  return (
    <Modal
      title={advance ? `Edit advance - ${advance.advance_no}` : 'New advance'}
      size="md"
      onClose={onClose}
      icon={<HandCoins size={18} />}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="submit"
            form="advance-form"
            className="btn primary"
            disabled={busy || !values.driver_id || !Number(values.amount)}
          >
            {busy ? <span className="spinner" /> : null} {advance ? 'Save changes' : 'Record advance'}
          </button>
        </>
      }
    >
      <form id="advance-form" onSubmit={save} className="form-grid">
        <SelectInput
          label="Driver"
          value={values.driver_id ?? ''}
          onChange={(v) => setValue('driver_id', Number(v))}
          options={(drivers.data ?? []).map((driver) => ({
            value: driver.id,
            label: `${driver.name} (${driver.driver_code})`
          }))}
          required
          disabled={Boolean(advance)}
          className="span-2"
        />
        <TextInput
          label="Date"
          type="date"
          value={values.advance_date}
          onChange={(v) => setValue('advance_date', v)}
          required
        />
        <TextInput
          label="Amount"
          type="number"
          value={values.amount}
          onChange={(v) => setValue('amount', Number(v))}
          required
          min={1}
          step="0.01"
        />
        <SelectInput
          label="Recovery type"
          value={values.recovery_type}
          onChange={(v) => setValue('recovery_type', v as Advance['recovery_type'])}
          options={RECOVERY_TYPES.map((value) => ({
            value,
            label: value === 'FULL' ? 'Full - next salary' : 'Instalment - monthly'
          }))}
          allowEmpty={false}
        />
        {values.recovery_type === 'INSTALLMENT' ? (
          <TextInput
            label="Monthly instalment"
            type="number"
            value={values.installment_amount}
            onChange={(v) => setValue('installment_amount', Number(v))}
            required
            min={1}
            step="0.01"
          />
        ) : null}
        <TextArea label="Remarks" value={values.remarks} onChange={(v) => setValue('remarks', v)} className="span-full" />

        {values.driver_id && !advance ? (
          <div className="span-full small muted">
            {outstanding.loading
              ? 'Checking existing advances...'
              : currentOutstanding > 0
                ? `This driver already has ${formatMoney(currentOutstanding)} outstanding across ${
                    (outstanding.data ?? []).length
                  } advance(s). The advance limit configured in Settings still applies.`
                : 'This driver has no outstanding advance.'}
          </div>
        ) : null}
      </form>
    </Modal>
  );
}

function RecoveryDialog({
  advance,
  onClose,
  onSaved
}: {
  advance: AdvanceRow;
  onClose: () => void;
  onSaved: () => Promise<void>;
}): React.ReactElement {
  const { notify, handleError } = useApp();
  const [amount, setAmount] = useState(String(advance.balance));
  const [date, setDate] = useState(todayIso());
  const [busy, setBusy] = useState(false);
  const history = useAsync(() => api.advances.recoveries(advance.id), [advance.id]);

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    try {
      await api.advances.addRecovery(advance.id, Number(amount), date);
      notify('Recovery recorded.', 'success');
      await onSaved();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`Recover advance ${advance.advance_no}`}
      subtitle={`${advance.driver_name} | outstanding ${formatMoney(advance.balance)}`}
      size="sm"
      onClose={onClose}
      icon={<IndianRupee size={18} />}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Close
          </button>
          <button type="submit" form="recovery-form" className="btn primary" disabled={busy || !Number(amount)}>
            {busy ? <span className="spinner" /> : null} Record recovery
          </button>
        </>
      }
    >
      <form id="recovery-form" onSubmit={submit} className="form-grid">
        <TextInput
          label="Amount received"
          type="number"
          value={amount}
          onChange={setAmount}
          required
          min={0.01}
          max={advance.balance}
          step="0.01"
          className="span-full"
        />
        <TextInput label="Date" type="date" value={date} onChange={setDate} className="span-full" />
      </form>

      <div className="divider" />
      <div className="bold mb-1">Recovery history</div>
      {history.loading ? (
        <Loading />
      ) : (history.data ?? []).length === 0 ? (
        <div className="small muted">No recovery recorded yet.</div>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Source</th>
              <th className="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            {(history.data ?? []).map((row) => (
              <tr key={row.id}>
                <td>{formatDate(row.recovery_date)}</td>
                <td>{row.source === 'PAYROLL' ? 'Salary deduction' : 'Cash'}</td>
                <td className="num">{formatMoney(row.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}
