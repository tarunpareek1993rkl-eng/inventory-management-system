import React, { useMemo, useState } from 'react';
import type { ColDef } from 'ag-grid-community';
import { Shield, Trash2 } from 'lucide-react';
import type { AuditLog } from '@shared/types';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { useAsync, useDebounced } from '../utils/hooks';
import { Card, ConfirmDialog, PageHeader, SelectInput, TextInput } from '../components/ui';
import { DataGrid } from '../components/DataGrid';
import { formatDateTime } from '../utils/format';

/** Audit trail: who did what, when - written by every state-changing call. */
export function AuditPage(): React.ReactElement {
  const { notify, handleError } = useApp();
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [purgeDays, setPurgeDays] = useState('365');
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [busy, setBusy] = useState(false);
  const debounced = useDebounced(search, 250);

  const logs = useAsync(
    () =>
      api.audit.list({
        search: debounced,
        from_date: fromDate || null,
        to_date: toDate || null,
        page_size: 2000
      }),
    [debounced, fromDate, toDate]
  );

  const columns = useMemo<ColDef<AuditLog>[]>(
    () => [
      {
        field: 'created_at',
        headerName: 'When',
        width: 165,
        valueFormatter: (p) => formatDateTime(p.value),
        sort: 'desc'
      },
      { field: 'username', headerName: 'User', width: 140 },
      { field: 'action', headerName: 'Action', width: 195 },
      { field: 'entity', headerName: 'Entity', width: 150 },
      { field: 'entity_id', headerName: 'Record', width: 100 },
      { field: 'details', headerName: 'Details', width: 480 }
    ],
    []
  );

  const doPurge = async (): Promise<void> => {
    setBusy(true);
    try {
      const removed = await api.audit.purge(Number(purgeDays));
      notify(`${removed} audit entries removed.`, 'success');
      setConfirmPurge(false);
      await logs.reload();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Audit Log"
        subtitle="Every sign-in, master change and payroll action recorded locally"
        actions={
          <button type="button" className="btn danger" onClick={() => setConfirmPurge(true)}>
            <Trash2 size={15} /> Purge old entries
          </button>
        }
      />

      <div className="toolbar">
        <div className="field grow">
          <label>Search</label>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="User, action, entity or details"
          />
        </div>
        <TextInput label="From" type="date" value={fromDate} onChange={setFromDate} />
        <TextInput label="To" type="date" value={toDate} onChange={setToDate} />
        <SelectInput
          label="Purge older than"
          value={purgeDays}
          onChange={setPurgeDays}
          options={[
            { value: '90', label: '90 days' },
            { value: '180', label: '180 days' },
            { value: '365', label: '1 year' },
            { value: '1095', label: '3 years' }
          ]}
          allowEmpty={false}
        />
      </div>

      <Card tight>
        <DataGrid<AuditLog>
          rows={logs.data?.rows ?? []}
          columns={columns}
          loading={logs.loading}
          exportTitle="Audit Log"
          getRowId={(row) => String(row.id)}
          pageSize={100}
        />
      </Card>

      <div className="flex mt-1 small muted" style={{ gap: 8 }}>
        <Shield size={15} />
        <span>
          The audit log is stored inside the encrypted database and is included in every backup. Entries cannot be
          edited from the application - only purged by an administrator.
        </span>
      </div>

      {confirmPurge ? (
        <ConfirmDialog
          title="Purge audit entries"
          message={<>Permanently delete audit entries older than {purgeDays} days?</>}
          confirmLabel="Purge"
          busy={busy}
          onConfirm={doPurge}
          onCancel={() => setConfirmPurge(false)}
        />
      ) : null}
    </div>
  );
}
