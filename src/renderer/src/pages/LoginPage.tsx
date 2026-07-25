import React, { useEffect, useState } from 'react';
import { AlertTriangle, KeyRound, Lock, LogIn, ShieldCheck, Truck, User, WifiOff, HardDrive } from 'lucide-react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { TextInput } from '../components/ui';

/**
 * Sign-in screen with the two recovery flows the specification asks for:
 * a forced password change on first use, and "forgot password" answered with
 * the user's security question - both fully offline.
 */

type Mode = 'login' | 'forgot' | 'must-change';

export function LoginPage({ forcePasswordChange = false }: { forcePasswordChange?: boolean }): React.ReactElement {
  const { login, info, notify, setSession, session, logout } = useApp();
  const [mode, setMode] = useState<Mode>(forcePasswordChange ? 'must-change' : 'login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  const [question, setQuestion] = useState<string | null>(null);
  const [answer, setAnswer] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  useEffect(() => {
    setError(null);
  }, [mode]);

  useEffect(() => {
    if (forcePasswordChange) setMode('must-change');
  }, [forcePasswordChange]);

  const doLogin = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const session = await login(username, password);
      if (session.user.must_change_password) {
        setMode('must-change');
        notify('Please choose a new password before continuing.', 'warn');
      } else {
        notify(`Welcome back, ${session.user.full_name}.`, 'success');
      }
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  };

  const loadQuestion = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.auth.securityQuestion(username);
      setQuestion(result.question);
    } catch (questionError) {
      setError(questionError instanceof Error ? questionError.message : 'User not found.');
      setQuestion(null);
    } finally {
      setBusy(false);
    }
  };

  const doReset = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      setError('The two passwords do not match.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.auth.resetPassword(username, answer, newPassword);
      notify('Password updated. You can sign in now.', 'success');
      setMode('login');
      setPassword('');
      setAnswer('');
      setNewPassword('');
      setConfirmPassword('');
      setQuestion(null);
    } catch (resetError) {
      setError(resetError instanceof Error ? resetError.message : 'The password could not be reset.');
    } finally {
      setBusy(false);
    }
  };

  const doChange = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      setError('The two passwords do not match.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const session = await api.auth.changePassword(password, newPassword);
      setSession(session);
      notify('Password changed successfully.', 'success');
    } catch (changeError) {
      setError(changeError instanceof Error ? changeError.message : 'The password could not be changed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-screen">
      <div className="login-hero">
        <div className="flex" style={{ gap: 12 }}>
          <div
            style={{
              width: 46,
              height: 46,
              borderRadius: 12,
              background: 'rgba(255,255,255,0.14)',
              display: 'grid',
              placeItems: 'center'
            }}
          >
            <Truck size={24} />
          </div>
          <div>
            <div style={{ fontSize: 12, letterSpacing: '0.14em', textTransform: 'uppercase', color: '#9dbbe6' }}>
              Transport &amp; Logistics
            </div>
            <div style={{ fontSize: 15, fontWeight: 700 }}>Driver Payroll &amp; Fleet Management ERP</div>
          </div>
        </div>

        <h1>
          Every vehicle, every driver,
          <br />
          every rupee - accounted for.
        </h1>
        <p>
          Attendance is built automatically from your handover and takeover register, so the vehicle number a driver
          held on each day is the same number that drives the salary sheet.
        </p>

        <div className="features">
          <div className="feature">
            <span className="dot">
              <WifiOff size={14} />
            </span>
            Works 100% offline - no internet, no cloud, no subscription
          </div>
          <div className="feature">
            <span className="dot">
              <ShieldCheck size={14} />
            </span>
            Encrypted local database with full audit trail
          </div>
          <div className="feature">
            <span className="dot">
              <HardDrive size={14} />
            </span>
            Automatic backups, restore and repair built in
          </div>
        </div>
      </div>

      <div className="login-panel">
        <div className="login-box">
          {mode === 'login' ? (
            <form onSubmit={doLogin}>
              <h2>Sign in</h2>
              <p className="muted">Use the account issued by your administrator.</p>

              {error ? (
                <div className="login-error">
                  <AlertTriangle size={15} />
                  <span>{error}</span>
                </div>
              ) : null}

              <TextInput label="Username" value={username} onChange={setUsername} autoFocus required />
              <TextInput label="Password" type="password" value={password} onChange={setPassword} required />

              <button type="submit" className="btn primary" disabled={busy || !username || !password}>
                {busy ? <span className="spinner" /> : <LogIn size={16} />} Sign in
              </button>

              <button
                type="button"
                className="btn ghost full mt-1"
                style={{ justifyContent: 'center' }}
                onClick={() => setMode('forgot')}
              >
                <KeyRound size={15} /> Forgot password?
              </button>

              <div className="login-note">
                First run? Sign in with <strong>admin</strong> / <strong>Admin@123</strong> and change the password
                immediately.
                <br />
                {info ? `Version ${info.version} | Database ${info.database.encrypted ? 'encrypted' : 'unencrypted'}` : ''}
              </div>
            </form>
          ) : null}

          {mode === 'forgot' ? (
            <form onSubmit={doReset}>
              <h2>Reset password</h2>
              <p className="muted">Answer your security question to set a new password.</p>

              {error ? (
                <div className="login-error">
                  <AlertTriangle size={15} />
                  <span>{error}</span>
                </div>
              ) : null}

              <TextInput label="Username" value={username} onChange={setUsername} autoFocus required />

              {!question ? (
                <button type="button" className="btn primary" onClick={loadQuestion} disabled={busy || !username}>
                  {busy ? <span className="spinner" /> : <User size={16} />} Continue
                </button>
              ) : (
                <>
                  <div className="card mb-1" style={{ padding: '10px 12px', background: 'var(--bg-subtle)' }}>
                    <div className="small muted">Security question</div>
                    <div className="bold">{question}</div>
                  </div>
                  <TextInput label="Your answer" value={answer} onChange={setAnswer} required />
                  <TextInput label="New password" type="password" value={newPassword} onChange={setNewPassword} required />
                  <TextInput
                    label="Confirm new password"
                    type="password"
                    value={confirmPassword}
                    onChange={setConfirmPassword}
                    required
                  />
                  <button type="submit" className="btn primary" disabled={busy || !answer || !newPassword}>
                    {busy ? <span className="spinner" /> : <Lock size={16} />} Set new password
                  </button>
                </>
              )}

              <button
                type="button"
                className="btn ghost full mt-1"
                style={{ justifyContent: 'center' }}
                onClick={() => {
                  setMode('login');
                  setQuestion(null);
                }}
              >
                Back to sign in
              </button>
            </form>
          ) : null}

          {mode === 'must-change' ? (
            <form onSubmit={doChange}>
              <h2>Change your password</h2>
              <p className="muted">This account still uses the password issued to it. Choose a new one to continue.</p>

              {error ? (
                <div className="login-error">
                  <AlertTriangle size={15} />
                  <span>{error}</span>
                </div>
              ) : null}

              <TextInput label="Current password" type="password" value={password} onChange={setPassword} required />
              <TextInput label="New password" type="password" value={newPassword} onChange={setNewPassword} required
                help="At least 8 characters, including one letter and one number." />
              <TextInput
                label="Confirm new password"
                type="password"
                value={confirmPassword}
                onChange={setConfirmPassword}
                required
              />

              <button type="submit" className="btn primary" disabled={busy || !newPassword}>
                {busy ? <span className="spinner" /> : <Lock size={16} />} Save and continue
              </button>

              {session ? (
                <button
                  type="button"
                  className="btn ghost full mt-1"
                  style={{ justifyContent: 'center' }}
                  onClick={async () => {
                    await logout();
                    setMode('login');
                  }}
                >
                  Sign in as a different user
                </button>
              ) : null}

              <div className="login-note">
                Signed in as <strong>{session?.user.username}</strong>. Choose a new password to continue.
              </div>
            </form>
          ) : null}
        </div>
      </div>
    </div>
  );
}
