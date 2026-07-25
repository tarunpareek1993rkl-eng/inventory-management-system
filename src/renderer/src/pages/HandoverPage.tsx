import React, { useMemo, useState } from 'react';
import type { ColDef } from 'ag-grid-community';
import { ArrowLeftRight, Plus, Trash2, Info } from 'lucide-react';
import type { AllocationRow, HandoverRow } from '@shared/types';
import { HANDOVER_REASONS } from '@shared/constants';
import { api, type DriverOption, type VehicleOption } from '../api/client';
import { useApp } from '../context/AppContext';
import { useAsync, useForm } from '../utils/hooks';
import { Card, ConfirmDialog, Modal, PageHeader, SelectInput, TextArea, TextInput } from '../components/ui';
import { DataGrid, cellRenderers } from '../components/DataGrid';
import { formatDate, todayIso } from '../utils/format';

/**
 * Vehicle handover / takeover.
 *
 * Recording a transaction here is the only way a vehicle changes hands: the
 * allocation history, the vehicle master and the attendance sheet all follow
 * from it automatically.
 */
export function HandoverPage(): React.ReactElement {
  const { branches, can, notify, handleError } = useApp();
  const [tab, setTab] = useState<'transactions' | 'allocations'>('transactions');
  const [branchId, setBranchId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<HandoverRow | null>(null);
  const [busy, setBusy] = useState(false);

  const query = {
    branch_id: branchId ? Number(branchId) : null,
    from_date: fromDate || null,
    to_date: toDate || null,
    search,
    page_size: 0
  };

  const handovers = useAsync(() => api.handover.list(query), [branchId, fromDate, toDate, search]);
  const allocations = useAsync(() => api.handover.allocations(query), [branchId, fromDate, toDate, search]);

  const handoverColumns = useMemo<ColDef<HandoverRow>[]>(
    () => [
      { field: 'txn_no', headerName: 'Transaction', width: 125, pinned: 'left' },
      { field: 'txn_date', headerName: 'Date', width: 110, valueFormatter: (p) => formatDate(p.value) },
      { field: 'txn_time', headerName: 'Time', width: 85 },
      { field: 'vehicle_no', headerName: 'Vehicle', width: 130, cellRenderer: cellRenderers.vehicle },
      { field: 'old_driver_name', headerName: 'Old Driver', width: 165 },
      { field: 'new_driver_name', headerName: 'New Driver', width: 165 },
      { field: 'handover_date', headerName: 'Handover', width: 115, valueFormatter: (p) => formatDate(p.value) },
      { field: 'takeover_date', headerName: 'Takeover', width: 115, valueFormatter: (p) => formatDate(p.value) },
      { field: 'branch_name', headerName: 'Branch', width: 125 },
      {
        field: 'reason',
        headerName: 'Reason',
        width: 145,
        valueFormatter: (p) => String(p.value ?? '').replace(/_/g, ' ')
      },
      { field: 'remarks', headerName: 'Remarks', width: 200 },
      { field: 'created_by_name', headerName: 'Entered By', width: 140 },
      ...(can('handover.delete')
        ? [
            {
              headerName: '',
              width: 60,
              pinned: 'right' as const,
              sortable: false,
              filter: false,
              cellRenderer: (params: { data: HandoverRow }) => (
                <button
                  type="button"
                  className="btn ghost icon"
                  title="Reverse this transaction"
                  onClick={() => setConfirmDelete(params.data)}
                >
                  <Trash2 size={15} color="var(--err-500)" />
                </button>
              )
            }
          ]
        : [])
    ],
    [can]
  );

  const allocationColumns = useMemo<ColDef<AllocationRow>[]>(
    () => [
      { field: 'vehicle_no', headerName: 'Vehicle', width: 135, cellRenderer: cellRenderers.vehicle },
      { field: 'driver_code', headerName: 'Driver ID', width: 105 },
      { field: 'driver_name', headerName: 'Driver', width: 180 },
      { field: 'branch_name', headerName: 'Branch', width: 130 },
      { field: 'from_date', headerName: 'From', width: 115, valueFormatter: (p) => formatDate(p.value) },
      {
        field: 'to_date',
        headerName: 'To',
        width: 115,
        valueFormatter: (p) => (p.value ? formatDate(p.value) : 'Running'),
        cellRenderer: (params: { value?: string }) =>
          params.value ? formatDate(params.value) : <span className="pill ok">running</span>
      },
      {
        field: 'days',
        headerName: 'Days',
        width: 90,
        type: 'numericColumn',
        valueFormatter: (p) => String(Math.max(0, Math.round(Number(p.value ?? 0))))
      }
    ],
    []
  );

  const doDelete = async (): Promise<void> => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      await api.handover.remove(confirmDelete.id);
      notify(`Transaction ${confirmDelete.txn_no} reversed.`, 'success');
      setConfirmDelete(null);
      await Promise.all([handovers.reload(), allocations.reload()]);
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Vehicle Handover / Takeover"
        subtitle="Every allocation change - attendance and payroll are generated from this register"
        actions={
          can('handover.create') ? (
            <button type="button" className="btn primary" onClick={() => setCreating(true)}>
              <Plus size={16} /> New transaction
            </button>
          ) : null
        }
      />

      <div className="tabs no-print">
        <button
          type="button"
          className={`tab${tab === 'transactions' ? ' active' : ''}`}
          onClick={() => setTab('transactions')}
        >
          Transactions
        </button>
        <button
          type="button"
          className={`tab${tab === 'allocations' ? ' active' : ''}`}
          onClick={() => setTab('allocations')}
        >
          Allocation periods
        </button>
      </div>

      <div className="toolbar">
        <div className="field grow">
          <label>Search</label>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Transaction number, vehicle or driver"
          />
        </div>
        <SelectInput
          label="Branch"
          value={branchId}
          onChange={setBranchId}
          options={branches.map((branch) => ({ value: branch.id, label: branch.name }))}
          placeholder="All branches"
        />
        <TextInput label="From date" type="date" value={fromDate} onChange={setFromDate} />
        <TextInput label="To date" type="date" value={toDate} onChange={setToDate} />
      </div>

      <Card tight>
        {tab === 'transactions' ? (
          <DataGrid<HandoverRow>
            rows={handovers.data?.rows ?? []}
            columns={handoverColumns}
            loading={handovers.loading}
            exportTitle="Handover Takeover Register"
            getRowId={(row) => String(row.id)}
          />
        ) : (
          <DataGrid<AllocationRow>
            rows={allocations.data?.rows ?? []}
            columns={allocationColumns}
            loading={allocations.loading}
            exportTitle="Vehicle Allocation Register"
            getRowId={(row) => String(row.id)}
          />
        )}
      </Card>

      {creating ? (
        <HandoverForm
          onClose={() => setCreating(false)}
          onSaved={async () => {
            setCreating(false);
            await Promise.all([handovers.reload(), allocations.reload()]);
          }}
        />
      ) : null}

      {confirmDelete ? (
        <ConfirmDialog
          title="Reverse transaction"
          message={
            <>
              Reverse <strong>{confirmDelete.txn_no}</strong> ({confirmDelete.vehicle_no})? The allocation it opened is
              removed and the previous allocation is re-opened. Only the newest transaction of a vehicle can be
              reversed.
            </>
          }
          confirmLabel="Reverse"
          busy={busy}
          onConfirm={doDelete}
          onCancel={() => setConfirmDelete(null)}
        />
      ) : null}
    </div>
  );
}

function HandoverForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => Promise<void> }): React.ReactElement {
  const { branches, notify, handleError } = useApp();
  const [busy, setBusy] = useState(false);
  const { values, setValue, setValues } = useForm({
    vehicle_id: '',
    new_driver_id: '',
    txn_date: todayIso(),
    txn_time: new Date().toTimeString().slice(0, 5),
    handover_date: todayIso(),
    takeover_date: todayIso(),
    branch_id: '',
    reason: 'NEW_ALLOCATION',
    remarks: '',
    return_to_fleet: false
  });

  const vehicles = useAsync<VehicleOption[]>(() => api.vehicles.options(null), []);
  const drivers = useAsync<DriverOption[]>(() => api.drivers.options(null), []);
  const selectedVehicle = useAsync(
    () => (values.vehicle_id ? api.vehicles.get(Number(values.vehicle_id)) : Promise.resolve(null)),
    [values.vehicle_id]
  );

  const currentDriver = selectedVehicle.data?.current_driver_name ?? null;

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    try {
      await api.handover.create({
        vehicle_id: Number(values.vehicle_id),
        new_driver_id: values.return_to_fleet ? null : Number(values.new_driver_id) || null,
        txn_date: values.txn_date,
        txn_time: values.txn_time,
        handover_date: values.handover_date,
        takeover_date: values.takeover_date,
        branch_id: values.branch_id ? Number(values.branch_id) : null,
        reason: values.reason,
        remarks: values.remarks
      });
      notify('Handover recorded. Vehicle master and attendance have been updated.', 'success');
      await onSaved();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="New handover / takeover"
      subtitle="The previous allocation is closed automatically"
      size="lg"
      onClose={onClose}
      icon={<ArrowLeftRight size={18} />}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="submit"
            form="handover-form"
            className="btn primary"
            disabled={busy || !values.vehicle_id || (!values.return_to_fleet && !values.new_driver_id)}
          >
            {busy ? <span className="spinner" /> : null} Save transaction
          </button>
        </>
      }
    >
      <form id="handover-form" onSubmit={submit} className="form-grid">
        <div className="form-section">Vehicle</div>
        <SelectInput
          label="Vehicle"
          value={values.vehicle_id}
          onChange={(v) => {
            const vehicle = vehicles.data?.find((item) => String(item.id) === v);
            setValues({ vehicle_id: v, branch_id: vehicle?.branch_id ? String(vehicle.branch_id) : values.branch_id });
          }}
          options={(vehicles.data ?? []).map((vehicle) => ({ value: vehicle.id, label: vehicle.vehicle_no }))}
          required
        />
        <div className="field">
          <label>Old driver (current holder)</label>
          <input value={currentDriver ?? 'Not allocated'} disabled />
          <span className="help">Filled from the vehicle master</span>
        </div>
        <SelectInput
          label="Branch"
          value={values.branch_id}
          onChange={(v) => setValue('branch_id', v)}
          options={branches.map((branch) => ({ value: branch.id, label: branch.name }))}
        />

        <div className="form-section">New driver</div>
        <SelectInput
          label="New driver"
          value={values.new_driver_id}
          onChange={(v) => setValue('new_driver_id', v)}
          options={(drivers.data ?? []).map((driver) => ({
            value: driver.id,
            label: `${driver.name} (${driver.driver_code})`
          }))}
          disabled={values.return_to_fleet}
          required={!values.return_to_fleet}
          help="Only active drivers are listed"
        />
        <div className="field inline" style={{ alignSelf: 'flex-end', paddingBottom: 8 }}>
          <input
            type="checkbox"
            checked={values.return_to_fleet}
            onChange={(event) => setValue('return_to_fleet', event.target.checked)}
          />
          <label>Return vehicle to fleet (no new driver)</label>
        </div>

        <div className="form-section">Dates</div>
        <TextInput
          label="Transaction date"
          type="date"
          value={values.txn_date}
          onChange={(v) => setValues({ txn_date: v, handover_date: v, takeover_date: v })}
          required
        />
        <TextInput label="Time" type="time" value={values.txn_time} onChange={(v) => setValue('txn_time', v)} />
        <TextInput
          label="Handover date"
          type="date"
          value={values.handover_date}
          onChange={(v) => setValue('handover_date', v)}
          help="Last day of the old driver"
        />
        <TextInput
          label="Takeover date"
          type="date"
          value={values.takeover_date}
          onChange={(v) => setValue('takeover_date', v)}
          help="First day of the new driver"
          disabled={values.return_to_fleet}
        />

        <div className="form-section">Details</div>
        <SelectInput
          label="Reason"
          value={values.reason}
          onChange={(v) => setValue('reason', v)}
          options={HANDOVER_REASONS.map((value) => ({ value, label: value.replace(/_/g, ' ') }))}
          allowEmpty={false}
        />
        <TextArea label="Remarks" value={values.remarks} onChange={(v) => setValue('remarks', v)} className="span-2" />

        <div className="span-full flex" style={{ gap: 8, alignItems: 'flex-start', color: 'var(--text-muted)' }}>
          <Info size={15} />
          <span className="small">
            Saving this transaction closes the running allocation of the vehicle on the handover date, closes any other
            vehicle held by the new driver, opens a new allocation from the takeover date, and updates the vehicle
            master. The attendance sheet reflects the change immediately.
          </span>
        </div>
      </form>
    </Modal>
  );
}
