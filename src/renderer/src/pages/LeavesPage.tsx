import React, { useMemo, useState } from 'react';
import type { ColDef } from 'ag-grid-community';
import { Plane, Plus, Pencil, Trash2, Check, X } from 'lucide-react';
import type { Leave, LeaveRow } from '@shared/types';
import { LEAVE_STATUSES, LEAVE_TYPES, LEAVE_TYPE_LABELS, type LeaveType } from '@shared/constants';
import { api, type DriverOption } from '../api/client';
import { useApp } from '../context/AppContext';
import { useAsync, useDebounced, useForm } from '../utils/hooks';
import { Card, ConfirmDialog, Modal, PageHeader, SelectInput, TextArea, TextInput } from '../components/ui';
import { DataGrid, cellRenderers } from '../components/DataGrid';
import { formatDate, todayIso } from '../utils/format';

/** Leave register; approved leave flows straight into attendance and payroll. */
export function LeavesPage(): React.ReactElement {
  const { branches, can, notify, handleError, settings } = useApp();
  const [search, setSearch] = useState('');
  const [branchId, setBranchId] = useState('');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const debounced = useDebounced(search, 250);

  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<LeaveRow | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<LeaveRow | null>(null);
  const [busy, setBusy] = useState(false);

  const leaves = useAsync(
    () =>
      api.leaves.list({
        search: debounced,
        branch_id: branchId ? Number(branchId) : null,
        status: status || null,
        category: type || null,
        from_date: fromDate || null,
        to_date: toDate || null,
        page_size: 0
      }),
    [debounced, branchId, status, type, fromDate, toDate]
  );

  const setLeaveStatus = async (row: LeaveRow, next: 'APPROVED' | 'REJECTED'): Promise<void> => {
    try {
      await api.leaves.setStatus(row.id, next);
      notify(`Leave ${next.toLowerCase()}.`, 'success');
      await leaves.reload();
    } catch (error) {
      handleError(error);
    }
  };

  const columns = useMemo<ColDef<LeaveRow>[]>(
    () => [
      { field: 'driver_code', headerName: 'Driver ID', width: 100, pinned: 'left' },
      { field: 'driver_name', headerName: 'Driver', width: 180, pinned: 'left' },
      { field: 'branch_name', headerName: 'Branch', width: 125 },
      {
        field: 'leave_type',
        headerName: 'Leave Type',
        width: 135,
        valueFormatter: (p) => LEAVE_TYPE_LABELS[p.value as LeaveType] ?? p.value
      },
      { field: 'from_date', headerName: 'From', width: 110, valueFormatter: (p) => formatDate(p.value) },
      { field: 'to_date', headerName: 'To', width: 110, valueFormatter: (p) => formatDate(p.value) },
      { field: 'days', headerName: 'Days', width: 85, type: 'numericColumn' },
      { field: 'reason', headerName: 'Reason', width: 230 },
      { field: 'status', headerName: 'Status', width: 110, cellRenderer: cellRenderers.status },
      { field: 'approved_by_name', headerName: 'Approved By', width: 150 },
      {
        headerName: 'Actions',
        width: 155,
        pinned: 'right',
        sortable: false,
        filter: false,
        cellRenderer: (params: { data: LeaveRow }) => (
          <div className="flex" style={{ gap: 4 }}>
            {can('leaves.edit') && params.data.status !== 'APPROVED' ? (
              <button
                type="button"
                className="btn ghost icon"
                title="Approve"
                onClick={() => setLeaveStatus(params.data, 'APPROVED')}
              >
                <Check size={15} color="var(--ok-500)" />
              </button>
            ) : null}
            {can('leaves.edit') && params.data.status !== 'REJECTED' ? (
              <button
                type="button"
                className="btn ghost icon"
                title="Reject"
                onClick={() => setLeaveStatus(params.data, 'REJECTED')}
              >
                <X size={15} color="var(--warn-500)" />
              </button>
            ) : null}
            {can('leaves.edit') ? (
              <button type="button" className="btn ghost icon" title="Edit" onClick={() => setEditing(params.data)}>
                <Pencil size={15} />
              </button>
            ) : null}
            {can('leaves.delete') ? (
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [can]
  );

  const doDelete = async (): Promise<void> => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      await api.leaves.remove(confirmDelete.id);
      notify('Leave record deleted.', 'success');
      setConfirmDelete(null);
      await leaves.reload();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Leave"
        subtitle={`Paid, unpaid, medical, emergency and half day - payroll adjusts automatically (${
          settings?.leave.paid_leave_per_month ?? 1
        } paid leave/month)`}
        actions={
          can('leaves.create') ? (
            <button type="button" className="btn primary" onClick={() => setCreating(true)}>
              <Plus size={16} /> New leave
            </button>
          ) : null
        }
      />

      <div className="toolbar">
        <div className="field grow">
          <label>Search</label>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Driver name, driver ID or reason"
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
          label="Leave type"
          value={type}
          onChange={setType}
          options={LEAVE_TYPES.map((value) => ({ value, label: LEAVE_TYPE_LABELS[value] }))}
          placeholder="All types"
        />
        <SelectInput
          label="Status"
          value={status}
          onChange={setStatus}
          options={LEAVE_STATUSES.map((value) => ({ value, label: value }))}
          placeholder="All statuses"
        />
        <TextInput label="From" type="date" value={fromDate} onChange={setFromDate} />
        <TextInput label="To" type="date" value={toDate} onChange={setToDate} />
      </div>

      <Card tight>
        <DataGrid<LeaveRow>
          rows={leaves.data?.rows ?? []}
          columns={columns}
          loading={leaves.loading}
          exportTitle="Leave Register"
          getRowId={(row) => String(row.id)}
        />
      </Card>

      {creating || editing ? (
        <LeaveForm
          leave={editing}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={async () => {
            setCreating(false);
            setEditing(null);
            await leaves.reload();
          }}
        />
      ) : null}

      {confirmDelete ? (
        <ConfirmDialog
          title="Delete leave record"
          message={
            <>
              Delete the {LEAVE_TYPE_LABELS[confirmDelete.leave_type]} of <strong>{confirmDelete.driver_name}</strong>{' '}
              from {formatDate(confirmDelete.from_date)} to {formatDate(confirmDelete.to_date)}?
            </>
          }
          confirmLabel="Delete"
          busy={busy}
          onConfirm={doDelete}
          onCancel={() => setConfirmDelete(null)}
        />
      ) : null}
    </div>
  );
}

function LeaveForm({
  leave,
  onClose,
  onSaved
}: {
  leave: LeaveRow | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}): React.ReactElement {
  const { notify, handleError } = useApp();
  const [busy, setBusy] = useState(false);
  const drivers = useAsync<DriverOption[]>(() => api.drivers.options(null), []);
  const { values, setValue, setValues } = useForm<Partial<Leave>>(
    leave ?? {
      driver_id: undefined,
      leave_type: 'PAID',
      from_date: todayIso(),
      to_date: todayIso(),
      reason: '',
      status: 'APPROVED'
    }
  );

  const save = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    try {
      const payload: Partial<Leave> = {
        driver_id: Number(values.driver_id),
        leave_type: values.leave_type,
        from_date: values.from_date,
        to_date: values.leave_type === 'HALF_DAY' ? values.from_date : values.to_date,
        reason: values.reason,
        status: values.status
      };
      if (leave) await api.leaves.update(leave.id, payload);
      else await api.leaves.create(payload);
      notify(leave ? 'Leave updated.' : 'Leave recorded.', 'success');
      await onSaved();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={leave ? 'Edit leave' : 'New leave'}
      subtitle={leave ? `${leave.driver_name} (${leave.driver_code})` : undefined}
      size="md"
      onClose={onClose}
      icon={<Plane size={18} />}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="leave-form" className="btn primary" disabled={busy || !values.driver_id}>
            {busy ? <span className="spinner" /> : null} {leave ? 'Save changes' : 'Record leave'}
          </button>
        </>
      }
    >
      <form id="leave-form" onSubmit={save} className="form-grid">
        <SelectInput
          label="Driver"
          value={values.driver_id ?? ''}
          onChange={(v) => setValue('driver_id', Number(v))}
          options={(drivers.data ?? []).map((driver) => ({
            value: driver.id,
            label: `${driver.name} (${driver.driver_code})`
          }))}
          required
          disabled={Boolean(leave)}
          className="span-2"
        />
        <SelectInput
          label="Leave type"
          value={values.leave_type}
          onChange={(v) => setValue('leave_type', v as LeaveType)}
          options={LEAVE_TYPES.map((value) => ({ value, label: LEAVE_TYPE_LABELS[value] }))}
          allowEmpty={false}
          required
        />
        <SelectInput
          label="Status"
          value={values.status}
          onChange={(v) => setValue('status', v as Leave['status'])}
          options={LEAVE_STATUSES.map((value) => ({ value, label: value }))}
          allowEmpty={false}
        />
        <TextInput
          label="From date"
          type="date"
          value={values.from_date}
          onChange={(v) =>
            setValues({ from_date: v, to_date: values.to_date && values.to_date >= v ? values.to_date : v })
          }
          required
        />
        <TextInput
          label="To date"
          type="date"
          value={values.leave_type === 'HALF_DAY' ? values.from_date : values.to_date}
          onChange={(v) => setValue('to_date', v)}
          disabled={values.leave_type === 'HALF_DAY'}
          required
        />
        <TextArea label="Reason" value={values.reason} onChange={(v) => setValue('reason', v)} className="span-full" />
        <div className="span-full small muted">
          Paid leave beyond the monthly allowance configured in Settings is treated as unpaid. Medical and emergency
          leave follow the leave rules. Half day deducts the configured half-day factor.
        </div>
      </form>
    </Modal>
  );
}
