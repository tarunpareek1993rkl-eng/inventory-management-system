import React, { useMemo, useState } from 'react';
import type { ColDef } from 'ag-grid-community';
import { ArrowRightLeft, Plus } from 'lucide-react';
import type { DriverTransferRow } from '@shared/types';
import { api, type DriverOption } from '../api/client';
import { useApp } from '../context/AppContext';
import { useAsync, useDebounced } from '../utils/hooks';
import { Card, Modal, PageHeader, SelectInput, TextArea, TextInput } from '../components/ui';
import { DataGrid } from '../components/DataGrid';
import { formatDate, todayIso } from '../utils/format';

/** Branch transfer register - the permanent record behind "Transfer History". */
export function TransfersPage(): React.ReactElement {
  const { branches, can, notify, handleError } = useApp();
  const [search, setSearch] = useState('');
  const [branchId, setBranchId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [creating, setCreating] = useState(false);
  const debounced = useDebounced(search, 250);

  const transfers = useAsync(
    () =>
      api.drivers.transfers({
        search: debounced,
        branch_id: branchId ? Number(branchId) : null,
        from_date: fromDate || null,
        to_date: toDate || null,
        page_size: 0
      }),
    [debounced, branchId, fromDate, toDate]
  );

  const columns = useMemo<ColDef<DriverTransferRow>[]>(
    () => [
      { field: 'transfer_date', headerName: 'Date', width: 115, valueFormatter: (p) => formatDate(p.value) },
      { field: 'driver_code', headerName: 'Driver ID', width: 110 },
      { field: 'driver_name', headerName: 'Driver', width: 190 },
      { field: 'from_branch_name', headerName: 'From Branch', width: 160 },
      { field: 'to_branch_name', headerName: 'To Branch', width: 160 },
      { field: 'reason', headerName: 'Reason', width: 320 }
    ],
    []
  );

  return (
    <div>
      <PageHeader
        title="Driver Transfers"
        subtitle="Movement of drivers between branches - kept forever for audit"
        actions={
          can('transfers.create') ? (
            <button type="button" className="btn primary" onClick={() => setCreating(true)}>
              <Plus size={16} /> New transfer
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
            placeholder="Driver name or driver ID"
          />
        </div>
        <SelectInput
          label="Branch"
          value={branchId}
          onChange={setBranchId}
          options={branches.map((branch) => ({ value: branch.id, label: branch.name }))}
          placeholder="All branches"
        />
        <TextInput label="From" type="date" value={fromDate} onChange={setFromDate} />
        <TextInput label="To" type="date" value={toDate} onChange={setToDate} />
      </div>

      <Card tight>
        <DataGrid<DriverTransferRow>
          rows={transfers.data?.rows ?? []}
          columns={columns}
          loading={transfers.loading}
          exportTitle="Driver Transfer Report"
          getRowId={(row) => String(row.id)}
        />
      </Card>

      {creating ? (
        <NewTransferDialog
          onClose={() => setCreating(false)}
          onSaved={async () => {
            setCreating(false);
            await transfers.reload();
            notify('Transfer recorded.', 'success');
          }}
          onError={handleError}
        />
      ) : null}
    </div>
  );
}

function NewTransferDialog({
  onClose,
  onSaved,
  onError
}: {
  onClose: () => void;
  onSaved: () => Promise<void>;
  onError: (error: unknown) => void;
}): React.ReactElement {
  const { branches } = useApp();
  const drivers = useAsync<DriverOption[]>(() => api.drivers.options(null), []);
  const [driverId, setDriverId] = useState('');
  const [toBranch, setToBranch] = useState('');
  const [date, setDate] = useState(todayIso());
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    try {
      await api.drivers.transfer({
        driver_id: Number(driverId),
        to_branch_id: Number(toBranch),
        transfer_date: date,
        reason
      });
      await onSaved();
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Transfer a driver"
      subtitle="The driver master is updated and the transfer is recorded in history"
      size="md"
      onClose={onClose}
      icon={<ArrowRightLeft size={18} />}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="submit"
            form="new-transfer-form"
            className="btn primary"
            disabled={busy || !driverId || !toBranch}
          >
            {busy ? <span className="spinner" /> : null} Transfer
          </button>
        </>
      }
    >
      <form id="new-transfer-form" onSubmit={submit} className="form-grid">
        <SelectInput
          label="Driver"
          value={driverId}
          onChange={setDriverId}
          options={(drivers.data ?? []).map((driver) => ({
            value: driver.id,
            label: `${driver.name} (${driver.driver_code})`
          }))}
          required
          className="span-2"
        />
        <SelectInput
          label="Destination branch"
          value={toBranch}
          onChange={setToBranch}
          options={branches.map((branch) => ({ value: branch.id, label: branch.name }))}
          required
        />
        <TextInput label="Transfer date" type="date" value={date} onChange={setDate} required />
        <TextArea label="Reason" value={reason} onChange={setReason} className="span-full" />
      </form>
    </Modal>
  );
}
