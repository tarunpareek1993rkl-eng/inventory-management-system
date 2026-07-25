import React, { useMemo, useState } from 'react';
import type { ColDef } from 'ag-grid-community';
import { FileText, Plus, Pencil, Trash2, Upload, FolderOpen, TriangleAlert, ClipboardList } from 'lucide-react';
import type { DriverDocument, DriverDocumentRow } from '@shared/types';
import { DOCUMENT_TYPES, DOCUMENT_TYPE_LABELS, type DocumentType } from '@shared/constants';
import { api, type DriverOption } from '../api/client';
import { useApp } from '../context/AppContext';
import { useAsync, useDebounced, useForm } from '../utils/hooks';
import {
  Card,
  ConfirmDialog,
  Loading,
  Modal,
  PageHeader,
  Pill,
  SelectInput,
  StatCard,
  TextArea,
  TextInput
} from '../components/ui';
import { DataGrid } from '../components/DataGrid';
import { formatDate } from '../utils/format';

/** Driver document register, expiry alerts and the missing-document checklist. */
export function DocumentsPage(): React.ReactElement {
  const { branches, can, notify, handleError } = useApp();
  const [tab, setTab] = useState<'register' | 'alerts' | 'missing'>('register');
  const [search, setSearch] = useState('');
  const [branchId, setBranchId] = useState('');
  const [docType, setDocType] = useState('');
  const [status, setStatus] = useState('');
  const debounced = useDebounced(search, 250);

  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<DriverDocumentRow | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<DriverDocumentRow | null>(null);
  const [busy, setBusy] = useState(false);

  const documents = useAsync(
    () =>
      api.documents.list({
        search: debounced,
        branch_id: branchId ? Number(branchId) : null,
        category: docType || null,
        status: status || null,
        page_size: 0
      }),
    [debounced, branchId, docType, status]
  );
  const alerts = useAsync(() => api.documents.alerts(60, branchId ? Number(branchId) : null), [branchId]);
  const missing = useAsync(() => api.documents.missing(branchId ? Number(branchId) : null), [branchId]);

  const expiring = (alerts.data ?? []).filter((row) => row.days_to_expiry >= 0).length;
  const expired = (alerts.data ?? []).filter((row) => row.days_to_expiry < 0).length;

  const columns = useMemo<ColDef<DriverDocumentRow>[]>(
    () => [
      { field: 'driver_code', headerName: 'Driver ID', width: 105, pinned: 'left' },
      { field: 'driver_name', headerName: 'Driver', width: 180, pinned: 'left' },
      { field: 'branch_name', headerName: 'Branch', width: 125 },
      {
        field: 'doc_type',
        headerName: 'Document',
        width: 165,
        valueFormatter: (p) => DOCUMENT_TYPE_LABELS[p.value as DocumentType] ?? p.value
      },
      { field: 'doc_number', headerName: 'Number', width: 165 },
      { field: 'issue_date', headerName: 'Issued', width: 110, valueFormatter: (p) => formatDate(p.value) },
      { field: 'expiry_date', headerName: 'Expiry', width: 110, valueFormatter: (p) => formatDate(p.value) },
      {
        field: 'days_to_expiry',
        headerName: 'Days Left',
        width: 115,
        type: 'numericColumn',
        cellRenderer: (params: { value?: number | null }) => {
          if (params.value === null || params.value === undefined) return <span className="muted">-</span>;
          const days = Number(params.value);
          return (
            <span className={`pill ${days < 0 ? 'err' : days <= 30 ? 'warn' : 'ok'}`}>
              {days < 0 ? `expired ${Math.abs(days)}d` : `${days}d`}
            </span>
          );
        }
      },
      {
        field: 'file_path',
        headerName: 'File',
        width: 90,
        sortable: false,
        filter: false,
        cellRenderer: (params: { value?: string | null }) =>
          params.value ? (
            <button
              type="button"
              className="btn ghost icon"
              title="Open the scanned document"
              onClick={() => api.files.open(String(params.value)).catch((error) => handleError(error))}
            >
              <FolderOpen size={15} />
            </button>
          ) : (
            <span className="muted">-</span>
          )
      },
      {
        headerName: 'Actions',
        width: 110,
        pinned: 'right',
        sortable: false,
        filter: false,
        cellRenderer: (params: { data: DriverDocumentRow }) => (
          <div className="flex" style={{ gap: 4 }}>
            {can('documents.edit') ? (
              <button type="button" className="btn ghost icon" title="Edit" onClick={() => setEditing(params.data)}>
                <Pencil size={15} />
              </button>
            ) : null}
            {can('documents.delete') ? (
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
    [can, handleError]
  );

  const doDelete = async (): Promise<void> => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      await api.documents.remove(confirmDelete.id);
      notify('Document deleted.', 'success');
      setConfirmDelete(null);
      await documents.reload();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Documents"
        subtitle="Licence, Aadhaar, PAN, medical and police verification with expiry alerts"
        actions={
          can('documents.create') ? (
            <button type="button" className="btn primary" onClick={() => setCreating(true)}>
              <Plus size={16} /> New document
            </button>
          ) : null
        }
      />

      <div className="grid-cards mb-2">
        <StatCard label="Documents on file" value={documents.data?.total ?? 0} icon={<FileText size={20} />} />
        <StatCard
          label="Expiring (60 days)"
          value={expiring}
          icon={<TriangleAlert size={20} />}
          color="var(--warn-500)"
          background="var(--warn-bg)"
          onClick={() => setTab('alerts')}
        />
        <StatCard
          label="Already expired"
          value={expired}
          icon={<TriangleAlert size={20} />}
          color="var(--err-500)"
          background="var(--err-bg)"
          onClick={() => setTab('alerts')}
        />
        <StatCard
          label="Drivers with gaps"
          value={(missing.data ?? []).length}
          icon={<ClipboardList size={20} />}
          color="var(--info-500)"
          background="var(--info-bg)"
          onClick={() => setTab('missing')}
        />
      </div>

      <div className="tabs no-print">
        <button type="button" className={`tab${tab === 'register' ? ' active' : ''}`} onClick={() => setTab('register')}>
          Document register
        </button>
        <button type="button" className={`tab${tab === 'alerts' ? ' active' : ''}`} onClick={() => setTab('alerts')}>
          Expiry alerts
        </button>
        <button type="button" className={`tab${tab === 'missing' ? ' active' : ''}`} onClick={() => setTab('missing')}>
          Missing documents
        </button>
      </div>

      {tab === 'register' ? (
        <>
          <div className="toolbar">
            <div className="field grow">
              <label>Search</label>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Driver name, driver ID or document number"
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
              label="Document"
              value={docType}
              onChange={setDocType}
              options={DOCUMENT_TYPES.map((value) => ({ value, label: DOCUMENT_TYPE_LABELS[value] }))}
              placeholder="All documents"
            />
            <SelectInput
              label="Expiry"
              value={status}
              onChange={setStatus}
              options={[
                { value: 'EXPIRING', label: 'Expiring in 30 days' },
                { value: 'EXPIRED', label: 'Already expired' }
              ]}
              placeholder="Any"
            />
          </div>

          <Card tight>
            <DataGrid<DriverDocumentRow>
              rows={documents.data?.rows ?? []}
              columns={columns}
              loading={documents.loading}
              exportTitle="Document Register"
              getRowId={(row) => String(row.id)}
            />
          </Card>
        </>
      ) : null}

      {tab === 'alerts' ? (
        <Card title="Expiring in the next 60 days">
          {alerts.loading ? (
            <Loading />
          ) : (alerts.data ?? []).length === 0 ? (
            <div className="empty-state">Nothing expires in the next 60 days.</div>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Name</th>
                  <th>Reference</th>
                  <th>Document</th>
                  <th>Expiry</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {(alerts.data ?? []).map((alert, index) => (
                  <tr key={`${alert.kind}-${alert.entity_id}-${alert.doc_type}-${index}`}>
                    <td>{alert.kind === 'VEHICLE' ? 'Vehicle' : 'Driver'}</td>
                    <td className="bold">{alert.title}</td>
                    <td>{alert.subtitle}</td>
                    <td>{alert.doc_type.replace(/_/g, ' ')}</td>
                    <td>{formatDate(alert.expiry_date)}</td>
                    <td>
                      <Pill
                        value={
                          alert.days_to_expiry < 0
                            ? `expired ${Math.abs(alert.days_to_expiry)}d`
                            : `${alert.days_to_expiry}d left`
                        }
                        tone={alert.days_to_expiry < 0 ? 'err' : alert.days_to_expiry <= 15 ? 'warn' : 'info'}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      ) : null}

      {tab === 'missing' ? (
        <Card title="Active drivers with missing documents">
          {missing.loading ? (
            <Loading />
          ) : (missing.data ?? []).length === 0 ? (
            <div className="empty-state">Every active driver has all five mandatory documents on file.</div>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Driver ID</th>
                  <th>Driver</th>
                  <th>Missing documents</th>
                </tr>
              </thead>
              <tbody>
                {(missing.data ?? []).map((row) => (
                  <tr key={row.driver_id}>
                    <td className="mono">{row.driver_code}</td>
                    <td className="bold">{row.name}</td>
                    <td>
                      <div className="chip-row">
                        {row.missing.split(', ').map((item) => (
                          <span className="pill warn" key={item}>
                            {item}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      ) : null}

      {creating || editing ? (
        <DocumentForm
          document={editing}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={async () => {
            setCreating(false);
            setEditing(null);
            await Promise.all([documents.reload(), alerts.reload(), missing.reload()]);
          }}
        />
      ) : null}

      {confirmDelete ? (
        <ConfirmDialog
          title="Delete document"
          message={
            <>
              Delete the {DOCUMENT_TYPE_LABELS[confirmDelete.doc_type]} record of{' '}
              <strong>{confirmDelete.driver_name}</strong>?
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

function DocumentForm({
  document,
  onClose,
  onSaved
}: {
  document: DriverDocumentRow | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}): React.ReactElement {
  const { notify, handleError } = useApp();
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<{ name: string; data: string } | null>(null);
  const drivers = useAsync<DriverOption[]>(() => api.drivers.options(null), []);
  const { values, setValue } = useForm<Partial<DriverDocument>>(
    document ?? {
      driver_id: undefined,
      doc_type: 'DRIVING_LICENCE',
      doc_number: '',
      issue_date: '',
      expiry_date: '',
      remarks: ''
    }
  );

  const pickFile = async (): Promise<void> => {
    try {
      const picked = await api.files.pick([
        { name: 'Documents', extensions: ['pdf', 'jpg', 'jpeg', 'png', 'bmp'] }
      ]);
      if (picked.picked && picked.name && picked.data) {
        setFile({ name: picked.name, data: picked.data });
      }
    } catch (error) {
      handleError(error, 'The file could not be read.');
    }
  };

  const save = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    try {
      const payload: Partial<DriverDocument> = {
        driver_id: Number(values.driver_id),
        doc_type: values.doc_type,
        doc_number: values.doc_number,
        issue_date: values.issue_date,
        expiry_date: values.expiry_date,
        remarks: values.remarks
      };
      const saved = document
        ? await api.documents.update(document.id, payload)
        : await api.documents.create(payload);
      if (file) await api.documents.attach(saved.id, file.name, file.data);
      notify(document ? 'Document updated.' : 'Document added.', 'success');
      await onSaved();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={document ? 'Edit document' : 'New document'}
      subtitle={document ? `${document.driver_name} (${document.driver_code})` : undefined}
      size="md"
      onClose={onClose}
      icon={<FileText size={18} />}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="document-form" className="btn primary" disabled={busy || !values.driver_id}>
            {busy ? <span className="spinner" /> : null} {document ? 'Save changes' : 'Add document'}
          </button>
        </>
      }
    >
      <form id="document-form" onSubmit={save} className="form-grid">
        <SelectInput
          label="Driver"
          value={values.driver_id ?? ''}
          onChange={(v) => setValue('driver_id', Number(v))}
          options={(drivers.data ?? []).map((driver) => ({
            value: driver.id,
            label: `${driver.name} (${driver.driver_code})`
          }))}
          required
          disabled={Boolean(document)}
          className="span-2"
        />
        <SelectInput
          label="Document type"
          value={values.doc_type}
          onChange={(v) => setValue('doc_type', v as DocumentType)}
          options={DOCUMENT_TYPES.map((value) => ({ value, label: DOCUMENT_TYPE_LABELS[value] }))}
          allowEmpty={false}
          required
        />
        <TextInput label="Document number" value={values.doc_number} onChange={(v) => setValue('doc_number', v)} />
        <TextInput
          label="Issue date"
          type="date"
          value={values.issue_date}
          onChange={(v) => setValue('issue_date', v)}
        />
        <TextInput
          label="Expiry date"
          type="date"
          value={values.expiry_date}
          onChange={(v) => setValue('expiry_date', v)}
          help="Leave blank for documents that do not expire"
        />
        <div className="field span-2">
          <label>Scanned copy</label>
          <div className="flex">
            <button type="button" className="btn" onClick={pickFile}>
              <Upload size={15} /> Choose file
            </button>
            <span className="small muted">
              {file ? file.name : document?.file_path ? 'A file is already attached' : 'No file selected'}
            </span>
          </div>
          <span className="help">The file is copied into the application data folder and included in backups.</span>
        </div>
        <TextArea label="Remarks" value={values.remarks} onChange={(v) => setValue('remarks', v)} className="span-full" />
      </form>
    </Modal>
  );
}
