import React, { useState } from 'react';
import {
  Building2,
  Wallet,
  Plane,
  Users,
  Shield,
  Save,
  Upload,
  Plus,
  Pencil,
  Trash2,
  KeyRound,
  Unlock,
  Info,
  FolderOpen,
  Moon,
  Sun
} from 'lucide-react';
import type { AppSettings, AppUser, Branch } from '@shared/types';
import { ROLES, ROLE_LABELS, SALARY_BASIS, SALARY_BASIS_LABELS, type Role } from '@shared/constants';
import { PERMISSIONS, groupPermissions, type Permission } from '@shared/permissions';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { useAsync, useForm } from '../utils/hooks';
import {
  Card,
  CheckboxInput,
  ConfirmDialog,
  Loading,
  Modal,
  PageHeader,
  Pill,
  SelectInput,
  TextArea,
  TextInput
} from '../components/ui';
import { formatDateTime } from '../utils/format';

type Tab = 'company' | 'salary' | 'leave' | 'branches' | 'users' | 'about';

/** Settings hub: company, salary rules, leave rules, branches, users and about. */
export function SettingsPage(): React.ReactElement {
  const { can } = useApp();
  const [tab, setTab] = useState<Tab>('company');

  return (
    <div>
      <PageHeader title="Settings" subtitle="Company profile, payroll rules, branches, users and permissions" />

      <div className="tabs no-print">
        <button type="button" className={`tab${tab === 'company' ? ' active' : ''}`} onClick={() => setTab('company')}>
          <Building2 size={14} /> Company
        </button>
        <button type="button" className={`tab${tab === 'salary' ? ' active' : ''}`} onClick={() => setTab('salary')}>
          <Wallet size={14} /> Salary rules
        </button>
        <button type="button" className={`tab${tab === 'leave' ? ' active' : ''}`} onClick={() => setTab('leave')}>
          <Plane size={14} /> Leave rules
        </button>
        <button type="button" className={`tab${tab === 'branches' ? ' active' : ''}`} onClick={() => setTab('branches')}>
          <Building2 size={14} /> Branches
        </button>
        {can('users.view') ? (
          <button type="button" className={`tab${tab === 'users' ? ' active' : ''}`} onClick={() => setTab('users')}>
            <Users size={14} /> Users &amp; permissions
          </button>
        ) : null}
        <button type="button" className={`tab${tab === 'about' ? ' active' : ''}`} onClick={() => setTab('about')}>
          <Info size={14} /> About
        </button>
      </div>

      {tab === 'company' ? <CompanyTab /> : null}
      {tab === 'salary' ? <SalaryTab /> : null}
      {tab === 'leave' ? <LeaveTab /> : null}
      {tab === 'branches' ? <BranchesTab /> : null}
      {tab === 'users' ? <UsersTab /> : null}
      {tab === 'about' ? <AboutTab /> : null}
    </div>
  );
}

/* ----------------------------------------------------------------- company */

function CompanyTab(): React.ReactElement {
  const { settings, refreshSettings, notify, handleError, can, theme, setTheme } = useApp();
  const [busy, setBusy] = useState(false);
  const [logo, setLogo] = useState<string | null>(null);
  const { values, setValue } = useForm({
    company_name: settings?.company.company_name ?? '',
    company_address: settings?.company.company_address ?? '',
    company_city: settings?.company.company_city ?? '',
    company_state: settings?.company.company_state ?? '',
    company_phone: settings?.company.company_phone ?? '',
    company_email: settings?.company.company_email ?? '',
    company_gstin: settings?.company.company_gstin ?? '',
    backup_folder: settings?.backup_folder ?? '',
    auto_backup: settings?.auto_backup === 1,
    auto_backup_days: settings?.auto_backup_days ?? 1
  });

  useAsync(async () => {
    const url = await api.settings.logo().catch(() => null);
    setLogo(url);
    return url;
  }, []);

  const pickLogo = async (): Promise<void> => {
    try {
      const picked = await api.files.pick([{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'bmp', 'gif'] }]);
      if (!picked.picked || !picked.data || !picked.name) return;
      await api.settings.saveLogo(picked.name, picked.data);
      setLogo(`data:image/*;base64,${picked.data}`);
      await refreshSettings();
      notify('Company logo updated. It now appears on every printed document.', 'success');
    } catch (error) {
      handleError(error, 'The logo could not be saved.');
    }
  };

  const pickFolder = async (): Promise<void> => {
    const picked = await api.files.pickFolder(values.backup_folder);
    if (picked.picked && picked.path) setValue('backup_folder', picked.path);
  };

  const save = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    try {
      await api.settings.save({
        company: {
          company_name: values.company_name,
          company_address: values.company_address,
          company_city: values.company_city,
          company_state: values.company_state,
          company_phone: values.company_phone,
          company_email: values.company_email,
          company_gstin: values.company_gstin,
          company_logo: settings?.company.company_logo ?? ''
        },
        backup_folder: values.backup_folder,
        auto_backup: values.auto_backup ? 1 : 0,
        auto_backup_days: Number(values.auto_backup_days),
        theme
      });
      await refreshSettings();
      notify('Settings saved.', 'success');
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="grid-2">
      <Card
        title="Company details"
        actions={
          can('settings.edit') ? (
            <button type="submit" className="btn primary sm" disabled={busy}>
              {busy ? <span className="spinner" /> : <Save size={14} />} Save
            </button>
          ) : null
        }
      >
        <div className="form-grid">
          <TextInput
            label="Company name"
            value={values.company_name}
            onChange={(v) => setValue('company_name', v)}
            required
            className="span-full"
          />
          <TextArea
            label="Address"
            value={values.company_address}
            onChange={(v) => setValue('company_address', v)}
            className="span-full"
          />
          <TextInput label="City" value={values.company_city} onChange={(v) => setValue('company_city', v)} />
          <TextInput label="State" value={values.company_state} onChange={(v) => setValue('company_state', v)} />
          <TextInput label="Phone" value={values.company_phone} onChange={(v) => setValue('company_phone', v)} />
          <TextInput label="Email" value={values.company_email} onChange={(v) => setValue('company_email', v)} />
          <TextInput label="GSTIN" value={values.company_gstin} onChange={(v) => setValue('company_gstin', v)} />
          <div className="field span-2">
            <label>Company logo</label>
            <div className="flex">
              <div
                className="photo-frame"
                style={{ width: 120, height: 62 }}
              >
                {logo ? <img src={logo} alt="Logo" style={{ objectFit: 'contain' }} /> : <Building2 size={22} />}
              </div>
              {can('settings.edit') ? (
                <button type="button" className="btn" onClick={pickLogo}>
                  <Upload size={15} /> Choose logo
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </Card>

      <div className="flex-col" style={{ gap: 14 }}>
        <Card title="Backup">
          <div className="form-grid">
            <div className="field span-full">
              <label>Backup folder</label>
              <div className="flex">
                <input value={values.backup_folder} onChange={(event) => setValue('backup_folder', event.target.value)} />
                <button type="button" className="btn" onClick={pickFolder}>
                  <FolderOpen size={15} />
                </button>
              </div>
              <span className="help">Backups and the key file are written here. Keep it on a different drive.</span>
            </div>
            <CheckboxInput
              label="Create an automatic backup at start-up"
              checked={values.auto_backup}
              onChange={(v) => setValue('auto_backup', v)}
              className="span-full"
            />
            <TextInput
              label="Backup every (days)"
              type="number"
              value={values.auto_backup_days}
              onChange={(v) => setValue('auto_backup_days', Number(v))}
              min={1}
              max={30}
            />
            <div className="field">
              <label>Last backup</label>
              <input value={settings?.last_backup_at ? formatDateTime(settings.last_backup_at) : 'Never'} disabled />
            </div>
          </div>
        </Card>

        <Card title="Appearance">
          <div className="flex" style={{ gap: 10 }}>
            <button
              type="button"
              className={`btn${theme === 'light' ? ' primary' : ''}`}
              onClick={() => setTheme('light')}
            >
              <Sun size={15} /> Light mode
            </button>
            <button
              type="button"
              className={`btn${theme === 'dark' ? ' primary' : ''}`}
              onClick={() => setTheme('dark')}
            >
              <Moon size={15} /> Dark mode
            </button>
          </div>
          <p className="small muted mt-1">
            The theme applies immediately and is remembered on this computer. Ctrl+D switches it from anywhere.
          </p>
        </Card>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ salary */

function SalaryTab(): React.ReactElement {
  const { settings, refreshSettings, notify, handleError, can } = useApp();
  const [busy, setBusy] = useState(false);
  const { values, setValue } = useForm<AppSettings['salary']>(
    settings?.salary ?? {
      salary_basis: 'MONTHLY_FIXED',
      paid_weekly_off: 1,
      weekly_off_day: 0,
      treat_unassigned_as_absent: 0,
      half_day_factor: 0.5,
      round_net_salary: 1,
      auto_deduct_advance: 1,
      auto_deduct_fine: 1,
      max_advance_percent: 50
    }
  );

  const save = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    try {
      await api.settings.save({ salary: values });
      await refreshSettings();
      notify('Salary rules saved. They apply the next time payroll is generated.', 'success');
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  return (
    <form onSubmit={save}>
      <Card
        title="Salary rules"
        actions={
          can('settings.edit') ? (
            <button type="submit" className="btn primary sm" disabled={busy}>
              {busy ? <span className="spinner" /> : <Save size={14} />} Save
            </button>
          ) : null
        }
      >
        <div className="form-grid">
          <SelectInput
            label="Salary basis"
            value={values.salary_basis}
            onChange={(v) => setValue('salary_basis', v as AppSettings['salary']['salary_basis'])}
            options={SALARY_BASIS.map((value) => ({ value, label: SALARY_BASIS_LABELS[value] }))}
            allowEmpty={false}
            className="span-2"
          />
          <TextInput
            label="Maximum advance (% of monthly salary)"
            type="number"
            value={values.max_advance_percent}
            onChange={(v) => setValue('max_advance_percent', Number(v))}
            min={0}
            max={100}
            help="0 disables the limit"
          />
          <TextInput
            label="Half day factor"
            type="number"
            value={values.half_day_factor}
            onChange={(v) => setValue('half_day_factor', Number(v))}
            min={0}
            max={1}
            step="0.05"
            help="Portion of a day deducted for a half day"
          />

          <div className="form-section">Attendance treatment</div>
          <CheckboxInput
            label="Weekly off is paid"
            checked={values.paid_weekly_off === 1}
            onChange={(v) => setValue('paid_weekly_off', v ? 1 : 0)}
          />
          <SelectInput
            label="Weekly off day"
            value={values.weekly_off_day}
            onChange={(v) => setValue('weekly_off_day', Number(v))}
            options={days.map((label, index) => ({ value: index, label }))}
            allowEmpty={false}
          />
          <CheckboxInput
            label="Treat a day without a vehicle as absent (unpaid)"
            checked={values.treat_unassigned_as_absent === 1}
            onChange={(v) => setValue('treat_unassigned_as_absent', v ? 1 : 0)}
            className="span-2"
          />

          <div className="form-section">Deductions</div>
          <CheckboxInput
            label="Recover open advances automatically"
            checked={values.auto_deduct_advance === 1}
            onChange={(v) => setValue('auto_deduct_advance', v ? 1 : 0)}
          />
          <CheckboxInput
            label="Recover pending fines automatically"
            checked={values.auto_deduct_fine === 1}
            onChange={(v) => setValue('auto_deduct_fine', v ? 1 : 0)}
          />
          <CheckboxInput
            label="Round the net salary to the nearest rupee"
            checked={values.round_net_salary === 1}
            onChange={(v) => setValue('round_net_salary', v ? 1 : 0)}
          />
        </div>

        <div className="divider" />
        <div className="small muted">
          <strong>How the salary is calculated.</strong> Payable days = days on the payroll in the month - unpaid leave
          {values.treat_unassigned_as_absent === 1 ? ' - days without a vehicle' : ''}.{' '}
          {values.salary_basis === 'MONTHLY_FIXED'
            ? 'Salary earned = monthly salary x payable days / days in month.'
            : values.salary_basis === 'PER_DAY'
              ? 'Salary earned = per day salary x payable days.'
              : 'Salary earned = per day salary x (vehicle assigned days + paid leave' +
                (values.paid_weekly_off === 1 ? ' + paid weekly offs' : '') +
                ').'}{' '}
          Deductions never push the net salary below zero; anything not recovered stays outstanding for the next month.
        </div>
      </Card>
    </form>
  );
}

/* ------------------------------------------------------------------- leave */

function LeaveTab(): React.ReactElement {
  const { settings, refreshSettings, notify, handleError, can } = useApp();
  const [busy, setBusy] = useState(false);
  const { values, setValue } = useForm<AppSettings['leave']>(
    settings?.leave ?? {
      paid_leave_per_month: 1,
      medical_leave_paid: 1,
      emergency_leave_paid: 0,
      carry_forward: 0
    }
  );

  const save = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    try {
      await api.settings.save({ leave: values });
      await refreshSettings();
      notify('Leave rules saved.', 'success');
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save}>
      <Card
        title="Leave rules"
        actions={
          can('settings.edit') ? (
            <button type="submit" className="btn primary sm" disabled={busy}>
              {busy ? <span className="spinner" /> : <Save size={14} />} Save
            </button>
          ) : null
        }
      >
        <div className="form-grid">
          <TextInput
            label="Paid leave per month"
            type="number"
            value={values.paid_leave_per_month}
            onChange={(v) => setValue('paid_leave_per_month', Number(v))}
            min={0}
            max={31}
            step="0.5"
            help="Paid leave beyond this is treated as unpaid"
          />
          <CheckboxInput
            label="Medical leave is paid"
            checked={values.medical_leave_paid === 1}
            onChange={(v) => setValue('medical_leave_paid', v ? 1 : 0)}
          />
          <CheckboxInput
            label="Emergency leave is paid"
            checked={values.emergency_leave_paid === 1}
            onChange={(v) => setValue('emergency_leave_paid', v ? 1 : 0)}
          />
          <CheckboxInput
            label="Carry forward unused paid leave"
            checked={values.carry_forward === 1}
            onChange={(v) => setValue('carry_forward', v ? 1 : 0)}
          />
        </div>
      </Card>
    </form>
  );
}

/* ---------------------------------------------------------------- branches */

function BranchesTab(): React.ReactElement {
  const { can, notify, handleError, refreshBranches } = useApp();
  const branches = useAsync(() => api.branches.list(true), []);
  const [editing, setEditing] = useState<Branch | null>(null);
  const [creating, setCreating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Branch | null>(null);
  const [busy, setBusy] = useState(false);

  const doDelete = async (): Promise<void> => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      await api.branches.remove(confirmDelete.id);
      notify('Branch deleted.', 'success');
      setConfirmDelete(null);
      await branches.reload();
      await refreshBranches();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title="Branches"
      actions={
        can('settings.edit') ? (
          <button type="button" className="btn primary sm" onClick={() => setCreating(true)}>
            <Plus size={14} /> New branch
          </button>
        ) : null
      }
    >
      {branches.loading ? (
        <Loading />
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Name</th>
              <th>City</th>
              <th>State</th>
              <th>Phone</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(branches.data ?? []).map((branch) => (
              <tr key={branch.id}>
                <td className="mono">{branch.code}</td>
                <td className="bold">{branch.name}</td>
                <td>{branch.city ?? '-'}</td>
                <td>{branch.state ?? '-'}</td>
                <td>{branch.phone ?? '-'}</td>
                <td>
                  <Pill value={branch.is_active ? 'ACTIVE' : 'INACTIVE'} />
                </td>
                <td className="right">
                  {can('settings.edit') ? (
                    <>
                      <button type="button" className="btn ghost icon" onClick={() => setEditing(branch)}>
                        <Pencil size={15} />
                      </button>
                      <button type="button" className="btn ghost icon" onClick={() => setConfirmDelete(branch)}>
                        <Trash2 size={15} color="var(--err-500)" />
                      </button>
                    </>
                  ) : null}
                </td>
              </tr>
            ))}
            {(branches.data ?? []).length === 0 ? (
              <tr>
                <td colSpan={7} className="center muted">
                  No branches yet.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      )}

      {creating || editing ? (
        <BranchForm
          branch={editing}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={async () => {
            setCreating(false);
            setEditing(null);
            await branches.reload();
            await refreshBranches();
          }}
        />
      ) : null}

      {confirmDelete ? (
        <ConfirmDialog
          title="Delete branch"
          message={<>Delete branch {confirmDelete.name}? Branches in use cannot be deleted - deactivate them instead.</>}
          confirmLabel="Delete"
          busy={busy}
          onConfirm={doDelete}
          onCancel={() => setConfirmDelete(null)}
        />
      ) : null}
    </Card>
  );
}

function BranchForm({
  branch,
  onClose,
  onSaved
}: {
  branch: Branch | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}): React.ReactElement {
  const { notify, handleError } = useApp();
  const [busy, setBusy] = useState(false);
  const { values, setValue } = useForm<Partial<Branch>>(
    branch ?? { code: '', name: '', address: '', city: '', state: '', phone: '', is_active: 1 }
  );

  const save = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    try {
      if (branch) await api.branches.update(branch.id, values);
      else await api.branches.create(values);
      notify(branch ? 'Branch updated.' : 'Branch created.', 'success');
      await onSaved();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={branch ? `Edit branch - ${branch.code}` : 'New branch'}
      size="sm"
      onClose={onClose}
      icon={<Building2 size={18} />}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="branch-form" className="btn primary" disabled={busy}>
            {busy ? <span className="spinner" /> : null} Save
          </button>
        </>
      }
    >
      <form id="branch-form" onSubmit={save} className="form-grid">
        <TextInput
          label="Code"
          value={values.code}
          onChange={(v) => setValue('code', v.toUpperCase())}
          required
          maxLength={20}
        />
        <TextInput label="Name" value={values.name} onChange={(v) => setValue('name', v)} required />
        <TextInput label="City" value={values.city} onChange={(v) => setValue('city', v)} />
        <TextInput label="State" value={values.state} onChange={(v) => setValue('state', v)} />
        <TextInput label="Phone" value={values.phone} onChange={(v) => setValue('phone', v)} />
        <TextArea label="Address" value={values.address} onChange={(v) => setValue('address', v)} className="span-full" />
        <CheckboxInput
          label="Active"
          checked={values.is_active !== 0}
          onChange={(v) => setValue('is_active', v ? 1 : 0)}
          className="span-full"
        />
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------- users */

function UsersTab(): React.ReactElement {
  const { can, notify, handleError, session } = useApp();
  const users = useAsync(() => api.users.list(), []);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<AppUser | null>(null);
  const [permissionsFor, setPermissionsFor] = useState<AppUser | null>(null);
  const [resetFor, setResetFor] = useState<AppUser | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AppUser | null>(null);
  const [busy, setBusy] = useState(false);

  const doDelete = async (): Promise<void> => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      await api.users.remove(confirmDelete.id);
      notify('User deleted.', 'success');
      setConfirmDelete(null);
      await users.reload();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  const unlock = async (user: AppUser): Promise<void> => {
    try {
      await api.users.unlock(user.id);
      notify(`${user.username} unlocked.`, 'success');
      await users.reload();
    } catch (error) {
      handleError(error);
    }
  };

  return (
    <Card
      title="Users and permissions"
      actions={
        can('users.create') ? (
          <button type="button" className="btn primary sm" onClick={() => setCreating(true)}>
            <Plus size={14} /> New user
          </button>
        ) : null
      }
    >
      {users.loading ? (
        <Loading />
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Username</th>
              <th>Full name</th>
              <th>Role</th>
              <th>Email</th>
              <th>Last sign-in</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(users.data ?? []).map((user) => (
              <tr key={user.id}>
                <td className="mono bold">{user.username}</td>
                <td>{user.full_name}</td>
                <td>
                  <Pill value={ROLE_LABELS[user.role]} tone="info" />
                </td>
                <td>{user.email ?? '-'}</td>
                <td className="small">{user.last_login_at ? formatDateTime(user.last_login_at) : 'Never'}</td>
                <td>
                  <Pill value={user.is_active ? 'ACTIVE' : 'DISABLED'} />
                  {user.must_change_password ? <span className="pill warn">must change password</span> : null}
                </td>
                <td className="right nowrap">
                  {can('users.view') ? (
                    <button
                      type="button"
                      className="btn ghost icon"
                      title="Permissions"
                      onClick={() => setPermissionsFor(user)}
                    >
                      <Shield size={15} />
                    </button>
                  ) : null}
                  {can('users.edit') ? (
                    <>
                      <button type="button" className="btn ghost icon" title="Edit" onClick={() => setEditing(user)}>
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        className="btn ghost icon"
                        title="Reset password"
                        onClick={() => setResetFor(user)}
                      >
                        <KeyRound size={15} />
                      </button>
                      <button type="button" className="btn ghost icon" title="Unlock" onClick={() => unlock(user)}>
                        <Unlock size={15} />
                      </button>
                    </>
                  ) : null}
                  {can('users.delete') && user.id !== session?.user.id ? (
                    <button
                      type="button"
                      className="btn ghost icon"
                      title="Delete"
                      onClick={() => setConfirmDelete(user)}
                    >
                      <Trash2 size={15} color="var(--err-500)" />
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {creating || editing ? (
        <UserForm
          user={editing}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={async () => {
            setCreating(false);
            setEditing(null);
            await users.reload();
          }}
        />
      ) : null}

      {permissionsFor ? (
        <PermissionsDialog user={permissionsFor} onClose={() => setPermissionsFor(null)} />
      ) : null}

      {resetFor ? (
        <ResetPasswordDialog
          user={resetFor}
          onClose={() => setResetFor(null)}
          onSaved={async () => {
            setResetFor(null);
            await users.reload();
          }}
        />
      ) : null}

      {confirmDelete ? (
        <ConfirmDialog
          title="Delete user"
          message={<>Delete the user {confirmDelete.username}? Their audit trail is kept.</>}
          confirmLabel="Delete"
          busy={busy}
          onConfirm={doDelete}
          onCancel={() => setConfirmDelete(null)}
        />
      ) : null}
    </Card>
  );
}

function UserForm({
  user,
  onClose,
  onSaved
}: {
  user: AppUser | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}): React.ReactElement {
  const { notify, handleError } = useApp();
  const [busy, setBusy] = useState(false);
  const { values, setValue } = useForm({
    username: user?.username ?? '',
    full_name: user?.full_name ?? '',
    email: user?.email ?? '',
    role: (user?.role ?? 'OPERATIONS') as Role,
    password: '',
    security_question: user?.security_question ?? 'What is your employee number?',
    security_answer: '',
    is_active: user ? user.is_active === 1 : true
  });

  const save = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    try {
      if (user) {
        await api.users.update(user.id, {
          full_name: values.full_name,
          role: values.role,
          email: values.email,
          is_active: values.is_active ? 1 : 0
        });
      } else {
        await api.users.create({
          username: values.username,
          full_name: values.full_name,
          password: values.password,
          role: values.role,
          email: values.email,
          security_question: values.security_question,
          security_answer: values.security_answer,
          is_active: values.is_active ? 1 : 0
        });
      }
      notify(user ? 'User updated.' : 'User created.', 'success');
      await onSaved();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={user ? `Edit user - ${user.username}` : 'New user'}
      size="md"
      onClose={onClose}
      icon={<Users size={18} />}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="user-form" className="btn primary" disabled={busy}>
            {busy ? <span className="spinner" /> : null} Save
          </button>
        </>
      }
    >
      <form id="user-form" onSubmit={save} className="form-grid">
        <TextInput
          label="Username"
          value={values.username}
          onChange={(v) => setValue('username', v.toLowerCase())}
          required
          disabled={Boolean(user)}
          help="Letters, numbers, dot, dash, underscore"
        />
        <TextInput label="Full name" value={values.full_name} onChange={(v) => setValue('full_name', v)} required />
        <SelectInput
          label="Role"
          value={values.role}
          onChange={(v) => setValue('role', v as Role)}
          options={ROLES.map((role) => ({ value: role, label: ROLE_LABELS[role] }))}
          allowEmpty={false}
          required
        />
        <TextInput label="Email" value={values.email} onChange={(v) => setValue('email', v)} />

        {!user ? (
          <>
            <div className="form-section">Credentials</div>
            <TextInput
              label="Password"
              type="password"
              value={values.password}
              onChange={(v) => setValue('password', v)}
              required
              help="At least 8 characters with a letter and a number"
            />
            <div />
            <TextInput
              label="Security question"
              value={values.security_question}
              onChange={(v) => setValue('security_question', v)}
              help="Used by the forgot-password flow"
            />
            <TextInput
              label="Answer"
              value={values.security_answer}
              onChange={(v) => setValue('security_answer', v)}
            />
          </>
        ) : null}

        <CheckboxInput
          label="Account is active"
          checked={values.is_active}
          onChange={(v) => setValue('is_active', v)}
          className="span-full"
        />
      </form>
    </Modal>
  );
}

function ResetPasswordDialog({
  user,
  onClose,
  onSaved
}: {
  user: AppUser;
  onClose: () => void;
  onSaved: () => Promise<void>;
}): React.ReactElement {
  const { notify, handleError } = useApp();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    try {
      await api.users.resetPassword(user.id, password);
      notify(`Password reset. ${user.username} must change it at the next sign-in.`, 'success');
      await onSaved();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`Reset password - ${user.username}`}
      size="sm"
      onClose={onClose}
      icon={<KeyRound size={18} />}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="reset-form" className="btn primary" disabled={busy || !password}>
            {busy ? <span className="spinner" /> : null} Reset password
          </button>
        </>
      }
    >
      <form id="reset-form" onSubmit={submit}>
        <TextInput
          label="New password"
          type="password"
          value={password}
          onChange={setPassword}
          required
          autoFocus
          help="The user is forced to change it at the next sign-in."
        />
      </form>
    </Modal>
  );
}

function PermissionsDialog({ user, onClose }: { user: AppUser; onClose: () => void }): React.ReactElement {
  const { notify, handleError, can } = useApp();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const groups = groupPermissions();

  const permissions = useAsync(async () => {
    const result = await api.users.permissions(user.id);
    setSelected(new Set(result.effective));
    return result;
  }, [user.id]);

  const toggle = (permission: Permission): void => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(permission)) next.delete(permission);
      else next.add(permission);
      return next;
    });
  };

  const save = async (): Promise<void> => {
    setBusy(true);
    try {
      await api.users.setPermissions(user.id, [...selected]);
      notify('Permissions updated.', 'success');
      onClose();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`Permissions - ${user.full_name}`}
      subtitle={`Role: ${ROLE_LABELS[user.role]} | tick to grant, untick to revoke`}
      size="lg"
      onClose={onClose}
      icon={<Shield size={18} />}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Close
          </button>
          {can('users.edit') ? (
            <>
              <button
                type="button"
                className="btn"
                onClick={() => setSelected(new Set(permissions.data?.role_defaults ?? []))}
                disabled={busy}
              >
                Reset to role defaults
              </button>
              <button type="button" className="btn primary" onClick={save} disabled={busy}>
                {busy ? <span className="spinner" /> : <Save size={15} />} Save permissions
              </button>
            </>
          ) : null}
        </>
      }
    >
      {permissions.loading ? (
        <Loading />
      ) : (
        <div className="permission-matrix">
          {Object.entries(groups).map(([module, list]) => (
            <div className="permission-group" key={module}>
              <h4>{module}</h4>
              {list.map((permission) => (
                <label key={permission}>
                  <input
                    type="checkbox"
                    checked={selected.has(permission)}
                    disabled={!can('users.edit')}
                    onChange={() => toggle(permission)}
                  />
                  <span>{permission.split('.')[1]}</span>
                  {permissions.data?.role_defaults.includes(permission) ? (
                    <span className="small muted" style={{ marginLeft: 'auto' }}>
                      role
                    </span>
                  ) : null}
                </label>
              ))}
            </div>
          ))}
        </div>
      )}
      <div className="small muted mt-2">
        {selected.size} of {PERMISSIONS.length} permissions granted. Permissions that differ from the role defaults are
        stored as per-user overrides.
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------- about */

function AboutTab(): React.ReactElement {
  const { info } = useApp();
  return (
    <div className="grid-2">
      <Card title="Application">
        <dl className="kv">
          <dt>Product</dt>
          <dd>{info?.name}</dd>
          <dt>Version</dt>
          <dd>{info?.version}</dd>
          <dt>Electron</dt>
          <dd>{info?.electron}</dd>
          <dt>Chromium</dt>
          <dd>{info?.chrome}</dd>
          <dt>Node.js</dt>
          <dd>{info?.node}</dd>
          <dt>Platform</dt>
          <dd>{info?.platform}</dd>
          <dt>Internet</dt>
          <dd>Not required - the application is fully offline</dd>
        </dl>
      </Card>
      <Card title="Database">
        <dl className="kv">
          <dt>Engine</dt>
          <dd>{info?.database.driver}</dd>
          <dt>Encryption</dt>
          <dd>
            {info?.database.encrypted ? (
              <Pill value="ENABLED" tone="ok" />
            ) : (
              <Pill value="NOT ACTIVE" tone="err" />
            )}
          </dd>
          <dt>Key protection</dt>
          <dd>{info?.database.os_protected_key ? 'Windows DPAPI (per user)' : 'Local key file'}</dd>
          <dt>Schema version</dt>
          <dd>{info?.database.schema_version}</dd>
          <dt>File</dt>
          <dd className="small mono">{info?.database.file}</dd>
        </dl>
        <button type="button" className="btn mt-2" onClick={() => api.files.openDataFolder()}>
          <FolderOpen size={15} /> Open data folder
        </button>
      </Card>
    </div>
  );
}
