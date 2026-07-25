import React, { useMemo, useState } from 'react';
import type { ColDef } from 'ag-grid-community';
import { ReceiptText, Plus, Pencil, Trash2, Ban, IndianRupee } from 'lucide-react';
import type { Fine, FineRow } from '@shared/types';
import { FINE_STATUSES } from '@shared/constants';
import { api, type DriverOption, type VehicleOption } from '../api/client';
import { useApp } from '../context/AppContext';
import { useAsync, useDebounced, useForm } from '../utils/hooks';
import {
  Card,
  ConfirmDialog,
  Modal,
  PageHeader,
  SelectInput,
  StatCard,
  TextArea,
  TextInput
} from '../components/ui';
import { DataGrid, cellRenderers } from '../components/DataGrid';
import { formatDate, formatMoney, formatMoneyShort, todayIso } from '../utils/format';

/** Fines and penalties; pending amounts are recovered by the payroll run. */
export function FinesPage(): React.ReactElement {
  const { branches, can, notify, handleError } = useApp();
  const [search, setSearch] = useState('');
  const [branchId, setBranchId] = useState('');
  const [status, setStatus] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const debounced = useDebounced(search, 250);

  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<FineRow | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<FineRow | null>(null);
  const [confirmWaive, setConfirmWaive] = useState<FineRow | null>(null);
  const [busy, setBusy] = useState(false);

  const fines = useAsync(
    () =>
      api.fines.list({
        search: debounced,
        branch_id: branchId ? Number(branchId) : null,
        status: status || null,
        from_date: fromDate || null,
        to_date: toDate || null,
        page_size: 0
      }),
    [debounced, branchId, status, fromDate, toDate]
  );

  const rows = fines.data?.rows ?? [];
  const totals = useMemo(
    () => ({
      amount: rows.reduce((acc, row) => acc + row.amount, 0),
      recovered: rows.reduce((acc, row) => acc + row.recovered_amount, 0),
      pending: rows.reduce((acc, row) => acc + (row.status === 'PENDING' ? row.amount - row.recovered_amount : 0), 0)
    }),
    [rows]
  );

  const columns = useMemo<ColDef<FineRow>[]>(
    () => [
      { field: 'fine_no', headerName: 'Fine No', width: 110, pinned: 'left' },
      { field: 'fine_date', headerName: 'Date', width: 105, valueFormatter: (p) => formatDate(p.value) },
      { field: 'driver_code', headerName: 'Driver ID', width: 100 },
      { field: 'driver_name', headerName: 'Driver', width: 170 },
      { field: 'vehicle_no', headerName: 'Vehicle', width: 125, cellRenderer: cellRenderers.vehicle },
      { field: 'branch_name', headerName: 'Branch', width: 120 },
      { field: 'reason', headerName: 'Reason', width: 240 },
      {
        field: 'amount',
        headerName: 'Amount',
        width: 110,
        type: 'numericColumn',
        valueFormatter: (p) => formatMoney(p.value)
      },
      {
        field: 'recovered_amount',
        headerName: 'Recovered',
        width: 115,
        type: 'numericColumn',
        valueFormatter: (p) => formatMoney(p.value)
      },
      {
        headerName: 'Balance',
        width: 110,
        type: 'numericColumn',
        valueGetter: (params) => Number(params.data?.amount ?? 0) - Number(params.data?.recovered_amount ?? 0),
        valueFormatter: (p) => formatMoney(p.value)
      },
      { field: 'status', headerName: 'Status', width: 110, cellRenderer: cellRenderers.status },
      {
        headerName: 'Actions',
        width: 120,
        pinned: 'right',
        sortable: false,
        filter: false,
        cellRenderer: (params: { data: FineRow }) => (
          <div className="flex" style={{ gap: 4 }}>
            {can('fines.edit') && params.data.recovered_amount === 0 && params.data.status === 'PENDING' ? (
              <button type="button" className="btn ghost icon" title="Edit" onClick={() => setEditing(params.data)}>
                <Pencil size={15} />
              </button>
            ) : null}
            {can('fines.edit') && params.data.status === 'PENDING' ? (
              <button
                type="button"
                className="btn ghost icon"
                title="Waive the balance"
                onClick={() => setConfirmWaive(params.data)}
              >
                <Ban size={15} color="var(--warn-500)" />
              </button>
            ) : null}
            {can('fines.delete') && params.data.recovered_amount === 0 ? (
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
      await api.fines.remove(confirmDelete.id);
      notify(`Fine ${confirmDelete.fine_no} deleted.`, 'success');
      setConfirmDelete(null);
      await fines.reload();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  const doWaive = async (): Promise<void> => {
    if (!confirmWaive) return;
    setBusy(true);
    try {
      await api.fines.waive(confirmWaive.id, 'Waived from the fine register');
      notify(`Fine ${confirmWaive.fine_no} waived.`, 'success');
      setConfirmWaive(null);
      await fines.reload();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Fines"
        subtitle="Challans, penalties and damage recovery - deducted automatically from the next salary"
        actions={
          can('fines.create') ? (
            <button type="button" className="btn primary" onClick={() => setCreating(true)}>
              <Plus size={16} /> New fine
            </button>
          ) : null
        }
      />

      <div className="grid-cards mb-2">
        <StatCard label="Total fines" value={formatMoneyShort(totals.amount)} icon={<ReceiptText size={20} />} />
        <StatCard
          label="Recovered"
          value={formatMoneyShort(totals.recovered)}
          icon={<IndianRupee size={20} />}
          color="var(--ok-500)"
          background="var(--ok-bg)"
        />
        <StatCard
          label="Pending"
          value={formatMoneyShort(totals.pending)}
          icon={<IndianRupee size={20} />}
          color="var(--err-500)"
          background="var(--err-bg)"
        />
      </div>

      <div className="toolbar">
        <div className="field grow">
          <label>Search</label>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Fine number, reason, driver or vehicle"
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
          options={FINE_STATUSES.map((value) => ({ value, label: value }))}
          placeholder="All statuses"
        />
        <TextInput label="From" type="date" value={fromDate} onChange={setFromDate} />
        <TextInput label="To" type="date" value={toDate} onChange={setToDate} />
      </div>

      <Card tight>
        <DataGrid<FineRow>
          rows={rows}
          columns={columns}
          loading={fines.loading}
          exportTitle="Fine Register"
          getRowId={(row) => String(row.id)}
        />
      </Card>

      {creating || editing ? (
        <FineForm
          fine={editing}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={async () => {
            setCreating(false);
            setEditing(null);
            await fines.reload();
          }}
        />
      ) : null}

      {confirmDelete ? (
        <ConfirmDialog
          title="Delete fine"
          message={
            <>
              Delete fine <strong>{confirmDelete.fine_no}</strong> ({formatMoney(confirmDelete.amount)}) of{' '}
              {confirmDelete.driver_name}?
            </>
          }
          confirmLabel="Delete"
          busy={busy}
          onConfirm={doDelete}
          onCancel={() => setConfirmDelete(null)}
        />
      ) : null}

      {confirmWaive ? (
        <ConfirmDialog
          title="Waive fine"
          message={
            <>
              Waive the pending balance of <strong>{confirmWaive.fine_no}</strong>? It will no longer be deducted from
              salary.
            </>
          }
          confirmLabel="Waive"
          busy={busy}
          onConfirm={doWaive}
          onCancel={() => setConfirmWaive(null)}
        />
      ) : null}
    </div>
  );
}

function FineForm({
  fine,
  onClose,
  onSaved
}: {
  fine: FineRow | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}): React.ReactElement {
  const { notify, handleError } = useApp();
  const [busy, setBusy] = useState(false);
  const drivers = useAsync<DriverOption[]>(() => api.drivers.options(null), []);
  const vehicles = useAsync<VehicleOption[]>(() => api.vehicles.options(null), []);
  const { values, setValue } = useForm<Partial<Fine>>(
    fine ?? {
      driver_id: undefined,
      vehicle_id: null,
      fine_date: todayIso(),
      reason: '',
      amount: 0,
      remarks: ''
    }
  );

  const save = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    try {
      const payload: Partial<Fine> = {
        driver_id: Number(values.driver_id),
        vehicle_id: values.vehicle_id ? Number(values.vehicle_id) : null,
        fine_date: values.fine_date,
        reason: values.reason,
        amount: Number(values.amount),
        remarks: values.remarks
      };
      if (fine) await api.fines.update(fine.id, payload);
      else await api.fines.create(payload);
      notify(fine ? 'Fine updated.' : 'Fine recorded.', 'success');
      await onSaved();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={fine ? `Edit fine - ${fine.fine_no}` : 'New fine'}
      size="md"
      onClose={onClose}
      icon={<ReceiptText size={18} />}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="submit"
            form="fine-form"
            className="btn primary"
            disabled={busy || !values.driver_id || !Number(values.amount) || !values.reason}
          >
            {busy ? <span className="spinner" /> : null} {fine ? 'Save changes' : 'Record fine'}
          </button>
        </>
      }
    >
      <form id="fine-form" onSubmit={save} className="form-grid">
        <SelectInput
          label="Driver"
          value={values.driver_id ?? ''}
          onChange={(v) => setValue('driver_id', Number(v))}
          options={(drivers.data ?? []).map((driver) => ({
            value: driver.id,
            label: `${driver.name} (${driver.driver_code})`
          }))}
          required
          disabled={Boolean(fine)}
          className="span-2"
        />
        <TextInput label="Date" type="date" value={values.fine_date} onChange={(v) => setValue('fine_date', v)} required />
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
          label="Vehicle"
          value={values.vehicle_id ?? ''}
          onChange={(v) => setValue('vehicle_id', v ? Number(v) : null)}
          options={(vehicles.data ?? []).map((vehicle) => ({ value: vehicle.id, label: vehicle.vehicle_no }))}
          help="Left blank: the vehicle held on that date"
        />
        <TextInput
          label="Reason"
          value={values.reason}
          onChange={(v) => setValue('reason', v)}
          required
          className="span-full"
          placeholder="Overloading challan, accident damage, late delivery penalty..."
        />
        <TextArea label="Remarks" value={values.remarks} onChange={(v) => setValue('remarks', v)} className="span-full" />
      </form>
    </Modal>
  );
}
