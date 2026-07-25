import React, { useState } from 'react';
import { Database, Save, Upload, Wrench, Trash2, FolderOpen, TriangleAlert } from 'lucide-react';
import type { BackupInfo } from '@shared/types';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { useAsync } from '../utils/hooks';
import { Card, ConfirmDialog, Loading, PageHeader, Pill, StatCard } from '../components/ui';
import { fileSize, formatDateTime } from '../utils/format';

/** Backup, restore and database repair - the offline safety net. */
export function BackupPage(): React.ReactElement {
  const { can, notify, handleError, info, settings, refreshSettings } = useApp();
  const [busy, setBusy] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<BackupInfo | { file: string; path: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BackupInfo | null>(null);
  const [repairResult, setRepairResult] = useState<{
    integrity: string;
    foreign_keys: number;
    freed_bytes: number;
  } | null>(null);

  const backups = useAsync(() => api.backup.list(), []);
  const folder = useAsync(() => api.backup.folder(), []);

  const createBackup = async (): Promise<void> => {
    setBusy(true);
    try {
      const result = await api.backup.create();
      notify(`Backup written to ${result.path}`, 'success');
      await backups.reload();
      await refreshSettings();
    } catch (error) {
      handleError(error, 'The backup could not be created.');
    } finally {
      setBusy(false);
    }
  };

  const pickAndRestore = async (): Promise<void> => {
    try {
      const picked = await api.files.pickBackup();
      if (picked.picked && picked.path) {
        setRestoreTarget({ file: picked.path.split(/[\\/]/).pop() ?? picked.path, path: picked.path });
      }
    } catch (error) {
      handleError(error);
    }
  };

  const doRestore = async (): Promise<void> => {
    if (!restoreTarget) return;
    setBusy(true);
    try {
      await api.backup.restore(restoreTarget.path);
      notify('Database restored. The application is now using the restored data.', 'success');
      setRestoreTarget(null);
      await backups.reload();
      window.location.reload();
    } catch (error) {
      handleError(error, 'The backup could not be restored.');
    } finally {
      setBusy(false);
    }
  };

  const doRepair = async (): Promise<void> => {
    setBusy(true);
    try {
      const result = await api.backup.repair();
      setRepairResult(result);
      notify('Database check complete.', 'success');
    } catch (error) {
      handleError(error, 'The repair could not be completed.');
    } finally {
      setBusy(false);
    }
  };

  const doDelete = async (): Promise<void> => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await api.backup.remove(deleteTarget.path);
      notify('Backup deleted.', 'success');
      setDeleteTarget(null);
      await backups.reload();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  const list = backups.data ?? [];

  return (
    <div>
      <PageHeader
        title="Backup &amp; Restore"
        subtitle="Automatic and manual backups, restore and database repair - all local"
        actions={
          <>
            {can('backup.run') ? (
              <button type="button" className="btn primary" onClick={createBackup} disabled={busy}>
                {busy ? <span className="spinner" /> : <Save size={15} />} Backup now
              </button>
            ) : null}
            {can('backup.restore') ? (
              <>
                <button type="button" className="btn" onClick={pickAndRestore} disabled={busy}>
                  <Upload size={15} /> Restore from file
                </button>
                <button type="button" className="btn" onClick={doRepair} disabled={busy}>
                  <Wrench size={15} /> Check &amp; repair
                </button>
              </>
            ) : null}
          </>
        }
      />

      <div className="grid-cards mb-2">
        <StatCard label="Backups stored" value={list.length} icon={<Database size={20} />} />
        <StatCard
          label="Last backup"
          value={settings?.last_backup_at ? formatDateTime(settings.last_backup_at).slice(0, 10) : 'Never'}
          hint={settings?.last_backup_at ? formatDateTime(settings.last_backup_at) : 'Run a backup now'}
          icon={<Save size={20} />}
          color={settings?.last_backup_at ? 'var(--ok-500)' : 'var(--err-500)'}
          background={settings?.last_backup_at ? 'var(--ok-bg)' : 'var(--err-bg)'}
        />
        <StatCard
          label="Automatic backup"
          value={settings?.auto_backup ? `Every ${settings.auto_backup_days} day(s)` : 'Off'}
          icon={<Database size={20} />}
          color="var(--info-500)"
          background="var(--info-bg)"
        />
        <StatCard
          label="Encryption"
          value={info?.database.encrypted ? 'Enabled' : 'Not active'}
          hint={info?.database.os_protected_key ? 'Key sealed with Windows DPAPI' : 'Key stored in the data folder'}
          icon={<Database size={20} />}
          color={info?.database.encrypted ? 'var(--ok-500)' : 'var(--warn-500)'}
          background={info?.database.encrypted ? 'var(--ok-bg)' : 'var(--warn-bg)'}
        />
      </div>

      <Card
        title="Backup folder"
        actions={
          <button type="button" className="btn sm" onClick={() => api.files.openDataFolder()}>
            <FolderOpen size={14} /> Open data folder
          </button>
        }
      >
        <div className="mono small">{folder.data ?? '...'}</div>
        <p className="small muted mt-1">
          Each backup copies the database file together with its key file (<span className="mono">.key</span>). Keep
          both: on Windows the key is tied to the user account that created it, and the pair is what makes a restore on
          another machine possible. Change the folder in Settings &gt; Company.
        </p>
      </Card>

      {repairResult ? (
        <Card title="Repair result" tight>
          <dl className="kv">
            <dt>Integrity check</dt>
            <dd>
              {repairResult.integrity === 'ok' ? (
                <Pill value="OK" tone="ok" />
              ) : (
                <span className="small">{repairResult.integrity}</span>
              )}
            </dd>
            <dt>Foreign key issues</dt>
            <dd>{repairResult.foreign_keys}</dd>
            <dt>Space reclaimed</dt>
            <dd>{fileSize(repairResult.freed_bytes)}</dd>
          </dl>
        </Card>
      ) : null}

      <Card title={`Available backups (${list.length})`} tight>
        {backups.loading ? (
          <Loading />
        ) : list.length === 0 ? (
          <div className="empty-state">
            <TriangleAlert size={26} className="icon" />
            <div className="bold">No backups yet</div>
            <div className="small">Press "Backup now" to create the first one.</div>
          </div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>File</th>
                <th>Created</th>
                <th className="num">Size</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.map((backup) => (
                <tr key={backup.path}>
                  <td className="mono small">{backup.file}</td>
                  <td>{formatDateTime(backup.created_at)}</td>
                  <td className="num">{fileSize(backup.size)}</td>
                  <td className="right nowrap">
                    <button
                      type="button"
                      className="btn ghost icon"
                      title="Show in folder"
                      onClick={() => api.files.showInFolder(backup.path)}
                    >
                      <FolderOpen size={15} />
                    </button>
                    {can('backup.restore') ? (
                      <>
                        <button
                          type="button"
                          className="btn ghost icon"
                          title="Restore this backup"
                          onClick={() => setRestoreTarget(backup)}
                        >
                          <Upload size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn ghost icon"
                          title="Delete this backup"
                          onClick={() => setDeleteTarget(backup)}
                        >
                          <Trash2 size={15} color="var(--err-500)" />
                        </button>
                      </>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {restoreTarget ? (
        <ConfirmDialog
          title="Restore database"
          message={
            <>
              Replace the live database with <strong>{restoreTarget.file}</strong>?
              <br />
              <br />
              Everything entered since that backup will be lost. The current database is kept as{' '}
              <span className="mono">driver-erp.db.before-restore</span> so this can be undone. The application reloads
              after the restore.
            </>
          }
          confirmLabel="Restore"
          busy={busy}
          onConfirm={doRestore}
          onCancel={() => setRestoreTarget(null)}
        />
      ) : null}

      {deleteTarget ? (
        <ConfirmDialog
          title="Delete backup"
          message={<>Delete the backup file {deleteTarget.file}?</>}
          confirmLabel="Delete"
          busy={busy}
          onConfirm={doDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      ) : null}
    </div>
  );
}
