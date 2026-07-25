import React, { useState } from 'react';
import { KeyRound, Lock, Save, ShieldCheck, User } from 'lucide-react';
import { ROLE_LABELS } from '@shared/constants';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { Card, PageHeader, Pill, TextInput } from '../components/ui';
import { formatDateTime } from '../utils/format';

/** The signed-in user's own account: password and security question. */
export function ProfilePage(): React.ReactElement {
  const { session, setSession, notify, handleError } = useApp();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [question, setQuestion] = useState(session?.user.security_question ?? '');
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);

  const changePassword = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (next !== confirm) {
      notify('The two passwords do not match.', 'error');
      return;
    }
    setBusy(true);
    try {
      const updated = await api.auth.changePassword(current, next);
      setSession(updated);
      setCurrent('');
      setNext('');
      setConfirm('');
      notify('Password changed.', 'success');
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  const saveSecurity = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    try {
      const updated = await api.auth.setSecurity(question, answer);
      setSession(updated);
      setAnswer('');
      notify('Security question saved. It can now be used to reset your password.', 'success');
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader title="My profile" subtitle="Your account, password and password-recovery question" />

      <div className="grid-3">
        <Card title={<span className="flex" style={{ gap: 8 }}><User size={16} /> Account</span>}>
          <dl className="kv">
            <dt>Username</dt>
            <dd className="mono">{session?.user.username}</dd>
            <dt>Full name</dt>
            <dd>{session?.user.full_name}</dd>
            <dt>Role</dt>
            <dd>{session ? <Pill value={ROLE_LABELS[session.user.role]} tone="info" /> : null}</dd>
            <dt>Email</dt>
            <dd>{session?.user.email ?? '-'}</dd>
            <dt>Last sign-in</dt>
            <dd>{session?.user.last_login_at ? formatDateTime(session.user.last_login_at) : '-'}</dd>
            <dt>Permissions</dt>
            <dd>{session?.permissions.length ?? 0} granted</dd>
          </dl>
        </Card>

        <Card title={<span className="flex" style={{ gap: 8 }}><Lock size={16} /> Change password</span>}>
          <form onSubmit={changePassword} className="flex-col">
            <TextInput label="Current password" type="password" value={current} onChange={setCurrent} required />
            <TextInput
              label="New password"
              type="password"
              value={next}
              onChange={setNext}
              required
              help="At least 8 characters with a letter and a number"
            />
            <TextInput label="Confirm new password" type="password" value={confirm} onChange={setConfirm} required />
            <button type="submit" className="btn primary mt-1" disabled={busy || !current || !next}>
              {busy ? <span className="spinner" /> : <KeyRound size={15} />} Change password
            </button>
          </form>
        </Card>

        <Card title={<span className="flex" style={{ gap: 8 }}><ShieldCheck size={16} /> Security question</span>}>
          <form onSubmit={saveSecurity} className="flex-col">
            <TextInput
              label="Question"
              value={question}
              onChange={setQuestion}
              required
              placeholder="What is your employee number?"
            />
            <TextInput
              label="Answer"
              value={answer}
              onChange={setAnswer}
              required
              help="Case and spacing are ignored when the answer is checked"
            />
            <button type="submit" className="btn primary mt-1" disabled={busy || !question || !answer}>
              {busy ? <span className="spinner" /> : <Save size={15} />} Save security question
            </button>
          </form>
          <p className="small muted mt-2">
            This is the only way to recover the account without an administrator, so pick something you will not forget.
          </p>
        </Card>
      </div>
    </div>
  );
}
