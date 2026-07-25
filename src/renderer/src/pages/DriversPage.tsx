import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ColDef } from 'ag-grid-community';
import { Plus, Pencil, Trash2, Upload, User, History, ArrowRightLeft, Search } from 'lucide-react';
import type { Driver, DriverRow } from '@shared/types';
import { BLOOD_GROUPS, DRIVER_CATEGORIES, DRIVER_STATUSES } from '@shared/constants';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { useAsync, useDebounced, useForm } from '../utils/hooks';
import {
  Card,
  CheckboxInput,
  ConfirmDialog,
  Modal,
  PageHeader,
  SelectInput,
  TextArea,
  TextInput
} from '../components/ui';
import { DataGrid, cellRenderers } from '../components/DataGrid';
import { formatDate, formatMoney, todayIso } from '../utils/format';

/** Driver master: search, grid, full-detail form with photo, transfer and delete. */

const EMPTY: Partial<Driver> = {
  name: '',
  father_name: '',
  dob: '',
  mobile: '',
  alternate_mobile: '',
  emergency_contact: '',
  aadhaar_no: '',
  pan_no: '',
  licence_no: '',
  licence_expiry: '',
  joining_date: todayIso(),
  leaving_date: '',
  branch_id: null,
  department: '',
  category: '',
  blood_group: '',
  address: '',
  monthly_salary: 0,
  per_day_salary: 0,
  status: 'ACTIVE',
  remarks: ''
};

export function DriversPage(): React.ReactElement {
  const { branches, can, notify, handleError } = useApp();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [branchId, setBranchId] = useState<string>('');
  const [status, setStatus] = useState<string>('');
  const [category, setCategory] = useState<string>('');
  const [includeInactive, setIncludeInactive] = useState(false);
  const debounced = useDebounced(search, 250);

  const [editing, setEditing] = useState<DriverRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<DriverRow | null>(null);
  const [transferFor, setTransferFor] = useState<DriverRow | null>(null);
  const [busy, setBusy] = useState(false);

  const drivers = useAsync(
    () =>
      api.drivers.list({
        search: debounced,
        branch_id: branchId ? Number(branchId) : null,
        status: status || null,
        category: category || null,
        include_inactive: includeInactive,
        page_size: 0
      }),
    [debounced, branchId, status, category, includeInactive]
  );

  const columns = useMemo<ColDef<DriverRow>[]>(
    () => [
      { field: 'driver_code', headerName: 'Driver ID', width: 105, pinned: 'left' },
      { field: 'name', headerName: 'Driver Name', width: 175, pinned: 'left' },
      { field: 'father_name', headerName: 'Father Name', width: 160 },
      { field: 'mobile', headerName: 'Mobile', width: 120 },
      {
        field: 'current_vehicle',
        headerName: 'Vehicle',
        width: 125,
        cellRenderer: cellRenderers.vehicle
      },
      { field: 'branch_name', headerName: 'Branch', width: 130 },
      { field: 'category', headerName: 'Category', width: 110 },
      { field: 'licence_no', headerName: 'Licence No', width: 140 },
      {
        field: 'licence_expiry',
        headerName: 'Licence Expiry',
        width: 125,
        valueFormatter: (params) => formatDate(params.value)
      },
      {
        field: 'joining_date',
        headerName: 'Joining',
        width: 110,
        valueFormatter: (params) => formatDate(params.value)
      },
      {
        field: 'monthly_salary',
        headerName: 'Monthly Salary',
        width: 130,
        type: 'numericColumn',
        valueFormatter: (params) => formatMoney(params.value)
      },
      {
        field: 'per_day_salary',
        headerName: 'Per Day',
        width: 105,
        type: 'numericColumn',
        valueFormatter: (params) => formatMoney(params.value)
      },
      { field: 'status', headerName: 'Status', width: 115, cellRenderer: cellRenderers.status },
      {
        headerName: 'Actions',
        width: 130,
        pinned: 'right',
        sortable: false,
        filter: false,
        cellRenderer: (params: { data: DriverRow }) => (
          <div className="flex" style={{ gap: 4 }}>
            <button
              type="button"
              className="btn ghost icon"
              title="History"
              onClick={(event) => {
                event.stopPropagation();
                navigate(`/history?driver=${params.data.id}`);
              }}
            >
              <History size={15} />
            </button>
            {can('drivers.edit') ? (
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
            {can('drivers.delete') ? (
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
      await api.drivers.remove(confirmDelete.id);
      notify(`${confirmDelete.name} was deleted.`, 'success');
      setConfirmDelete(null);
      await drivers.reload();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Driver Master"
        subtitle="Complete driver records with documents, salary and allocation status"
        actions={
          can('drivers.create') ? (
            <button type="button" className="btn primary" onClick={() => setCreating(true)}>
              <Plus size={16} /> New driver
            </button>
          ) : null
        }
      />

      <div className="toolbar">
        <div className="field grow">
          <label>Search</label>
          <div style={{ position: 'relative' }}>
            <Search
              size={15}
              style={{ position: 'absolute', left: 9, top: 9, color: 'var(--text-muted)' }}
            />
            <input
              style={{ paddingLeft: 30 }}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Name, driver ID, mobile, licence or Aadhaar number"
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
          label="Status"
          value={status}
          onChange={setStatus}
          options={DRIVER_STATUSES.map((value) => ({ value, label: value }))}
          placeholder="All statuses"
        />
        <SelectInput
          label="Category"
          value={category}
          onChange={setCategory}
          options={DRIVER_CATEGORIES.map((value) => ({ value, label: value }))}
          placeholder="All categories"
        />
        <CheckboxInput label="Include terminated" checked={includeInactive} onChange={setIncludeInactive} />
      </div>

      <Card tight>
        <DataGrid<DriverRow>
          rows={drivers.data?.rows ?? []}
          columns={columns}
          loading={drivers.loading}
          exportTitle="Driver Register"
          exportSubtitle={branchId ? branches.find((b) => b.id === Number(branchId))?.name : 'All branches'}
          getRowId={(row) => String(row.id)}
          onRowDoubleClicked={(row) => can('drivers.edit') && setEditing(row)}
        />
      </Card>

      {creating || editing ? (
        <DriverForm
          driver={editing}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={async () => {
            setCreating(false);
            setEditing(null);
            await drivers.reload();
          }}
          onTransfer={(driver) => {
            setEditing(null);
            setTransferFor(driver);
          }}
        />
      ) : null}

      {transferFor ? (
        <TransferDialog
          driver={transferFor}
          onClose={() => setTransferFor(null)}
          onSaved={async () => {
            setTransferFor(null);
            await drivers.reload();
          }}
        />
      ) : null}

      {confirmDelete ? (
        <ConfirmDialog
          title="Delete driver"
          message={
            <>
              Delete <strong>{confirmDelete.name}</strong> ({confirmDelete.driver_code})? Allocation history stays in
              the system only if the driver has payroll records - otherwise everything linked to this driver is
              removed. This cannot be undone.
            </>
          }
          confirmLabel="Delete driver"
          busy={busy}
          onConfirm={doDelete}
          onCancel={() => setConfirmDelete(null)}
        />
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------- form */

function DriverForm({
  driver,
  onClose,
  onSaved,
  onTransfer
}: {
  driver: DriverRow | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onTransfer: (driver: DriverRow) => void;
}): React.ReactElement {
  const { branches, notify, handleError, can } = useApp();
  const { values, setValue, setValues } = useForm<Partial<Driver>>(
    driver ? { ...EMPTY, ...driver } : { ...EMPTY }
  );
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<{ name: string; data: string } | null>(null);

  useAsync(async () => {
    if (!driver) return null;
    const url = await api.drivers.photo(driver.id).catch(() => null);
    setPhoto(url);
    return url;
  }, [driver?.id]);

  const pickPhoto = async (): Promise<void> => {
    try {
      const picked = await api.files.pick([{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'bmp'] }]);
      if (!picked.picked || !picked.data || !picked.name) return;
      setPhotoFile({ name: picked.name, data: picked.data });
      setPhoto(`data:image/*;base64,${picked.data}`);
    } catch (error) {
      handleError(error, 'The photo could not be read.');
    }
  };

  const save = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    try {
      const payload: Partial<Driver> = {
        ...values,
        branch_id: values.branch_id ? Number(values.branch_id) : null,
        monthly_salary: Number(values.monthly_salary ?? 0),
        per_day_salary: Number(values.per_day_salary ?? 0)
      };
      const saved = driver ? await api.drivers.update(driver.id, payload) : await api.drivers.create(payload);
      if (photoFile) await api.drivers.savePhoto(saved.id, photoFile.name, photoFile.data);
      notify(driver ? 'Driver updated.' : `Driver created with ID ${saved.driver_code}.`, 'success');
      await onSaved();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={driver ? `Edit driver - ${driver.driver_code}` : 'New driver'}
      subtitle={driver ? driver.name : 'The driver ID is generated automatically when you save'}
      size="xl"
      onClose={onClose}
      icon={<User size={18} />}
      footer={
        <>
          {driver && can('transfers.create') ? (
            <button type="button" className="btn" onClick={() => onTransfer(driver)} style={{ marginRight: 'auto' }}>
              <ArrowRightLeft size={15} /> Transfer branch
            </button>
          ) : null}
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="driver-form" className="btn primary" disabled={busy}>
            {busy ? <span className="spinner" /> : null} {driver ? 'Save changes' : 'Create driver'}
          </button>
        </>
      }
    >
      <form id="driver-form" onSubmit={save}>
        <div className="flex" style={{ alignItems: 'flex-start', gap: 20 }}>
          <div className="flex-col" style={{ alignItems: 'center' }}>
            <div className="photo-frame">
              {photo ? <img src={photo} alt="Driver" /> : <User size={34} />}
            </div>
            <button type="button" className="btn sm" onClick={pickPhoto}>
              <Upload size={13} /> Photo
            </button>
          </div>

          <div className="form-grid" style={{ flex: 1 }}>
            <div className="form-section">Personal details</div>
            <TextInput label="Driver name" value={values.name} onChange={(v) => setValue('name', v)} required />
            <TextInput label="Father name" value={values.father_name} onChange={(v) => setValue('father_name', v)} />
            <TextInput label="Date of birth" type="date" value={values.dob} onChange={(v) => setValue('dob', v)} />
            <SelectInput
              label="Blood group"
              value={values.blood_group}
              onChange={(v) => setValue('blood_group', v)}
              options={BLOOD_GROUPS.map((value) => ({ value, label: value }))}
            />

            <div className="form-section">Contact</div>
            <TextInput label="Mobile number" value={values.mobile} onChange={(v) => setValue('mobile', v)} required />
            <TextInput
              label="Alternate number"
              value={values.alternate_mobile}
              onChange={(v) => setValue('alternate_mobile', v)}
            />
            <TextInput
              label="Emergency contact"
              value={values.emergency_contact}
              onChange={(v) => setValue('emergency_contact', v)}
            />
            <TextArea
              label="Address"
              value={values.address}
              onChange={(v) => setValue('address', v)}
              className="span-full"
            />

            <div className="form-section">Identity &amp; licence</div>
            <TextInput
              label="Aadhaar number"
              value={values.aadhaar_no}
              onChange={(v) => setValue('aadhaar_no', v)}
              help="12 digits"
            />
            <TextInput
              label="PAN number"
              value={values.pan_no}
              onChange={(v) => setValue('pan_no', v.toUpperCase())}
              help="ABCDE1234F"
            />
            <TextInput label="Driving licence number" value={values.licence_no} onChange={(v) => setValue('licence_no', v)} />
            <TextInput
              label="Licence expiry"
              type="date"
              value={values.licence_expiry}
              onChange={(v) => setValue('licence_expiry', v)}
            />

            <div className="form-section">Employment</div>
            <TextInput
              label="Joining date"
              type="date"
              value={values.joining_date}
              onChange={(v) => setValue('joining_date', v)}
            />
            <TextInput
              label="Leaving date"
              type="date"
              value={values.leaving_date}
              onChange={(v) => setValue('leaving_date', v)}
              help="Set only when the driver leaves"
            />
            <SelectInput
              label="Branch"
              value={values.branch_id ?? ''}
              onChange={(v) => setValue('branch_id', v ? Number(v) : null)}
              options={branches.map((branch) => ({ value: branch.id, label: branch.name }))}
            />
            <TextInput label="Department" value={values.department} onChange={(v) => setValue('department', v)} />
            <SelectInput
              label="Driver category"
              value={values.category}
              onChange={(v) => setValue('category', v)}
              options={DRIVER_CATEGORIES.map((value) => ({ value, label: value }))}
            />
            <SelectInput
              label="Status"
              value={values.status}
              onChange={(v) => setValue('status', v as Driver['status'])}
              options={DRIVER_STATUSES.map((value) => ({ value, label: value }))}
              allowEmpty={false}
              required
            />

            <div className="form-section">Salary</div>
            <TextInput
              label="Monthly salary"
              type="number"
              value={values.monthly_salary}
              onChange={(v) => {
                const monthly = Number(v || 0);
                setValues({
                  monthly_salary: monthly,
                  per_day_salary: values.per_day_salary ? values.per_day_salary : Math.round((monthly / 30) * 100) / 100
                });
              }}
              min={0}
              step="0.01"
            />
            <TextInput
              label="Per day salary"
              type="number"
              value={values.per_day_salary}
              onChange={(v) => setValue('per_day_salary', Number(v || 0))}
              min={0}
              step="0.01"
              help="Left blank: monthly / 30"
            />
            <TextArea label="Remarks" value={values.remarks} onChange={(v) => setValue('remarks', v)} className="span-2" />
          </div>
        </div>
      </form>
    </Modal>
  );
}

/* --------------------------------------------------------------- transfer */

export function TransferDialog({
  driver,
  onClose,
  onSaved
}: {
  driver: { id: number; name: string; driver_code: string; branch_id: number | null; branch_name?: string | null };
  onClose: () => void;
  onSaved: () => Promise<void>;
}): React.ReactElement {
  const { branches, notify, handleError } = useApp();
  const [toBranch, setToBranch] = useState('');
  const [date, setDate] = useState(todayIso());
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    try {
      await api.drivers.transfer({
        driver_id: driver.id,
        to_branch_id: Number(toBranch),
        transfer_date: date,
        reason
      });
      notify(`${driver.name} transferred.`, 'success');
      await onSaved();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Transfer driver to another branch"
      subtitle={`${driver.name} (${driver.driver_code}) - currently ${driver.branch_name ?? 'unassigned'}`}
      size="sm"
      onClose={onClose}
      icon={<ArrowRightLeft size={18} />}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="transfer-form" className="btn primary" disabled={busy || !toBranch}>
            {busy ? <span className="spinner" /> : null} Transfer
          </button>
        </>
      }
    >
      <form id="transfer-form" onSubmit={submit} className="form-grid">
        <SelectInput
          label="Destination branch"
          value={toBranch}
          onChange={setToBranch}
          options={branches
            .filter((branch) => branch.id !== driver.branch_id)
            .map((branch) => ({ value: branch.id, label: branch.name }))}
          required
          className="span-full"
        />
        <TextInput label="Transfer date" type="date" value={date} onChange={setDate} className="span-full" />
        <TextArea label="Reason" value={reason} onChange={setReason} className="span-full" />
      </form>
    </Modal>
  );
}
