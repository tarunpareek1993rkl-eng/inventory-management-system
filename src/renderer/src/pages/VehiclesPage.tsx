import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ColDef } from 'ag-grid-community';
import { Plus, Pencil, Trash2, Truck, History, Search } from 'lucide-react';
import type { Vehicle, VehicleRow } from '@shared/types';
import { VEHICLE_STATUSES, VEHICLE_TYPES } from '@shared/constants';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { useAsync, useDebounced, useForm } from '../utils/hooks';
import { Card, ConfirmDialog, Modal, PageHeader, SelectInput, TextArea, TextInput } from '../components/ui';
import { DataGrid, cellRenderers } from '../components/DataGrid';
import { formatDate } from '../utils/format';

/** Vehicle master with document expiry columns and current-driver visibility. */

const EMPTY: Partial<Vehicle> = {
  vehicle_no: '',
  vehicle_type: 'TRUCK',
  model: '',
  owner_name: '',
  engine_no: '',
  chassis_no: '',
  insurance_expiry: '',
  fitness_expiry: '',
  permit_expiry: '',
  puc_expiry: '',
  branch_id: null,
  status: 'IDLE',
  remarks: ''
};

function expiryCell(params: { value?: string | null }): React.ReactElement {
  if (!params.value) return <span className="muted">-</span>;
  const days = Math.round((new Date(params.value).getTime() - Date.now()) / 86_400_000);
  const tone = days < 0 ? 'err' : days <= 30 ? 'warn' : 'ok';
  return (
    <span className={`pill ${tone}`} title={`${days} day(s)`}>
      {formatDate(params.value)}
    </span>
  );
}

export function VehiclesPage(): React.ReactElement {
  const { branches, can, notify, handleError } = useApp();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [branchId, setBranchId] = useState('');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const debounced = useDebounced(search, 250);

  const [editing, setEditing] = useState<VehicleRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<VehicleRow | null>(null);
  const [busy, setBusy] = useState(false);

  const vehicles = useAsync(
    () =>
      api.vehicles.list({
        search: debounced,
        branch_id: branchId ? Number(branchId) : null,
        status: status || null,
        category: type || null,
        page_size: 0
      }),
    [debounced, branchId, status, type]
  );

  const columns = useMemo<ColDef<VehicleRow>[]>(
    () => [
      {
        field: 'vehicle_no',
        headerName: 'Vehicle No',
        width: 135,
        pinned: 'left',
        cellRenderer: cellRenderers.vehicle
      },
      { field: 'vehicle_type', headerName: 'Type', width: 110 },
      { field: 'model', headerName: 'Model', width: 130 },
      { field: 'current_driver_name', headerName: 'Current Driver', width: 165 },
      {
        field: 'current_driver_since',
        headerName: 'Driver Since',
        width: 120,
        valueFormatter: (params) => formatDate(params.value)
      },
      { field: 'branch_name', headerName: 'Branch', width: 130 },
      { field: 'owner_name', headerName: 'Owner', width: 140 },
      { field: 'insurance_expiry', headerName: 'Insurance', width: 125, cellRenderer: expiryCell },
      { field: 'fitness_expiry', headerName: 'Fitness', width: 125, cellRenderer: expiryCell },
      { field: 'permit_expiry', headerName: 'Permit', width: 125, cellRenderer: expiryCell },
      { field: 'puc_expiry', headerName: 'PUC', width: 125, cellRenderer: expiryCell },
      { field: 'status', headerName: 'Status', width: 115, cellRenderer: cellRenderers.status },
      {
        headerName: 'Actions',
        width: 130,
        pinned: 'right',
        sortable: false,
        filter: false,
        cellRenderer: (params: { data: VehicleRow }) => (
          <div className="flex" style={{ gap: 4 }}>
            <button
              type="button"
              className="btn ghost icon"
              title="History"
              onClick={(event) => {
                event.stopPropagation();
                navigate(`/history?vehicle=${params.data.id}`);
              }}
            >
              <History size={15} />
            </button>
            {can('vehicles.edit') ? (
              <button
                type="button"
                className="btn ghost icon"
                title="Edit"
                onClick={(event) => {
                  event.stopPropagation();
                  setEditing(params.data);
                }}
              >
                <Pencil size={15} />
              </button>
            ) : null}
            {can('vehicles.delete') ? (
              <button
                type="button"
                className="btn ghost icon"
                title="Delete"
                onClick={(event) => {
                  event.stopPropagation();
                  setConfirmDelete(params.data);
                }}
              >
                <Trash2 size={15} color="var(--err-500)" />
              </button>
            ) : null}
          </div>
        )
      }
    ],
    [can, navigate]
  );

  const doDelete = async (): Promise<void> => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      await api.vehicles.remove(confirmDelete.id);
      notify(`${confirmDelete.vehicle_no} was deleted.`, 'success');
      setConfirmDelete(null);
      await vehicles.reload();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Vehicle Master"
        subtitle="Fleet register with insurance, fitness, permit and PUC tracking"
        actions={
          can('vehicles.create') ? (
            <button type="button" className="btn primary" onClick={() => setCreating(true)}>
              <Plus size={16} /> New vehicle
            </button>
          ) : null
        }
      />

      <div className="toolbar">
        <div className="field grow">
          <label>Search</label>
          <div style={{ position: 'relative' }}>
            <Search size={15} style={{ position: 'absolute', left: 9, top: 9, color: 'var(--text-muted)' }} />
            <input
              style={{ paddingLeft: 30 }}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Vehicle number, model, owner, engine or chassis"
            />
          </div>
        </div>
        <SelectInput
          label="Branch"
          value={branchId}
          onChange={setBranchId}
          options={branches.map((branch) => ({ value: branch.id, label: branch.name }))}
          placeholder="All branches"
        />
        <SelectInput
          label="Type"
          value={type}
          onChange={setType}
          options={VEHICLE_TYPES.map((value) => ({ value, label: value }))}
          placeholder="All types"
        />
        <SelectInput
          label="Status"
          value={status}
          onChange={setStatus}
          options={VEHICLE_STATUSES.map((value) => ({ value, label: value }))}
          placeholder="All statuses"
        />
      </div>

      <Card tight>
        <DataGrid<VehicleRow>
          rows={vehicles.data?.rows ?? []}
          columns={columns}
          loading={vehicles.loading}
          exportTitle="Vehicle Register"
          getRowId={(row) => String(row.id)}
          onRowDoubleClicked={(row) => can('vehicles.edit') && setEditing(row)}
        />
      </Card>

      {creating || editing ? (
        <VehicleForm
          vehicle={editing}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={async () => {
            setCreating(false);
            setEditing(null);
            await vehicles.reload();
          }}
        />
      ) : null}

      {confirmDelete ? (
        <ConfirmDialog
          title="Delete vehicle"
          message={
            <>
              Delete <strong>{confirmDelete.vehicle_no}</strong>? Vehicles with handover history cannot be deleted -
              mark them as Sold or Off Road instead.
            </>
          }
          confirmLabel="Delete vehicle"
          busy={busy}
          onConfirm={doDelete}
          onCancel={() => setConfirmDelete(null)}
        />
      ) : null}
    </div>
  );
}

function VehicleForm({
  vehicle,
  onClose,
  onSaved
}: {
  vehicle: VehicleRow | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}): React.ReactElement {
  const { branches, notify, handleError } = useApp();
  const { values, setValue } = useForm<Partial<Vehicle>>(vehicle ? { ...EMPTY, ...vehicle } : { ...EMPTY });
  const [busy, setBusy] = useState(false);

  const save = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    try {
      const payload = { ...values, branch_id: values.branch_id ? Number(values.branch_id) : null };
      if (vehicle) await api.vehicles.update(vehicle.id, payload);
      else await api.vehicles.create(payload);
      notify(vehicle ? 'Vehicle updated.' : 'Vehicle created.', 'success');
      await onSaved();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={vehicle ? `Edit vehicle - ${vehicle.vehicle_no}` : 'New vehicle'}
      subtitle={vehicle?.current_driver_name ? `Currently with ${vehicle.current_driver_name}` : undefined}
      size="lg"
      onClose={onClose}
      icon={<Truck size={18} />}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="vehicle-form" className="btn primary" disabled={busy}>
            {busy ? <span className="spinner" /> : null} {vehicle ? 'Save changes' : 'Create vehicle'}
          </button>
        </>
      }
    >
      <form id="vehicle-form" onSubmit={save} className="form-grid">
        <div className="form-section">Identification</div>
        <TextInput
          label="Vehicle number"
          value={values.vehicle_no}
          onChange={(v) => setValue('vehicle_no', v.toUpperCase())}
          required
          help="Spaces are removed automatically"
        />
        <SelectInput
          label="Vehicle type"
          value={values.vehicle_type}
          onChange={(v) => setValue('vehicle_type', v)}
          options={VEHICLE_TYPES.map((value) => ({ value, label: value }))}
          allowEmpty={false}
          required
        />
        <TextInput label="Model" value={values.model} onChange={(v) => setValue('model', v)} />
        <TextInput label="Owner" value={values.owner_name} onChange={(v) => setValue('owner_name', v)} />
        <TextInput label="Engine number" value={values.engine_no} onChange={(v) => setValue('engine_no', v)} />
        <TextInput label="Chassis number" value={values.chassis_no} onChange={(v) => setValue('chassis_no', v)} />

        <div className="form-section">Statutory documents</div>
        <TextInput
          label="Insurance expiry"
          type="date"
          value={values.insurance_expiry}
          onChange={(v) => setValue('insurance_expiry', v)}
        />
        <TextInput
          label="Fitness expiry"
          type="date"
          value={values.fitness_expiry}
          onChange={(v) => setValue('fitness_expiry', v)}
        />
        <TextInput
          label="Permit expiry"
          type="date"
          value={values.permit_expiry}
          onChange={(v) => setValue('permit_expiry', v)}
        />
        <TextInput label="PUC expiry" type="date" value={values.puc_expiry} onChange={(v) => setValue('puc_expiry', v)} />

        <div className="form-section">Allocation</div>
        <SelectInput
          label="Branch"
          value={values.branch_id ?? ''}
          onChange={(v) => setValue('branch_id', v ? Number(v) : null)}
          options={branches.map((branch) => ({ value: branch.id, label: branch.name }))}
        />
        <SelectInput
          label="Status"
          value={values.status}
          onChange={(v) => setValue('status', v as Vehicle['status'])}
          options={VEHICLE_STATUSES.map((value) => ({ value, label: value }))}
          allowEmpty={false}
          required
        />
        <div className="field span-2">
          <label>Current driver</label>
          <input value={vehicle?.current_driver_name ?? 'Not allocated'} disabled />
          <span className="help">Change the driver from the Handover / Takeover screen so history stays complete.</span>
        </div>
        <TextArea label="Remarks" value={values.remarks} onChange={(v) => setValue('remarks', v)} className="span-full" />
      </form>
    </Modal>
  );
}
