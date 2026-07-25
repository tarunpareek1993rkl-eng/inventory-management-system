import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { AppSettings, Branch, Session } from '@shared/types';
import type { Permission } from '@shared/permissions';
import { api, ApiError, type AppInfo } from '../api/client';

/**
 * Global application state: who is signed in, what they may do, the company
 * settings, the branch list and the toast queue. Everything else is local to a
 * screen, which keeps re-renders cheap on large grids.
 */

export type ToastKind = 'info' | 'success' | 'error' | 'warn';
export interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

interface AppContextValue {
  ready: boolean;
  session: Session | null;
  info: AppInfo | null;
  settings: AppSettings | null;
  branches: Branch[];
  theme: 'light' | 'dark';
  toasts: Toast[];
  can: (permission: Permission) => boolean;
  login: (username: string, password: string) => Promise<Session>;
  logout: () => Promise<void>;
  setSession: (session: Session | null) => void;
  refreshSettings: () => Promise<void>;
  refreshBranches: () => Promise<void>;
  toggleTheme: () => void;
  setTheme: (theme: 'light' | 'dark') => void;
  notify: (message: string, kind?: ToastKind) => void;
  dismissToast: (id: number) => void;
  handleError: (error: unknown, fallback?: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used inside AppProvider');
  return context;
}

export function AppProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const [ready, setReady] = useState(false);
  const [session, setSessionState] = useState<Session | null>(null);
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [theme, setThemeState] = useState<'light' | 'dark'>(
    () => (localStorage.getItem('erp.theme') as 'light' | 'dark') ?? 'light'
  );
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(1);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('erp.theme', theme);
  }, [theme]);

  const notify = useCallback((message: string, kind: ToastKind = 'info') => {
    const id = toastId.current++;
    setToasts((current) => [...current, { id, kind, message }]);
    window.setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), kind === 'error' ? 8000 : 4000);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const handleError = useCallback(
    (error: unknown, fallback = 'The operation could not be completed.') => {
      const message = error instanceof ApiError || error instanceof Error ? error.message : fallback;
      notify(message, 'error');
    },
    [notify]
  );

  const refreshSettings = useCallback(async () => {
    try {
      const value = await api.settings.get();
      setSettings(value);
    } catch {
      /* a user without settings.view simply works without them */
    }
  }, []);

  const refreshBranches = useCallback(async () => {
    try {
      setBranches(await api.branches.list(true));
    } catch {
      setBranches([]);
    }
  }, []);

  const setSession = useCallback(
    (next: Session | null) => {
      setSessionState(next);
      if (next) {
        void refreshSettings();
        void refreshBranches();
      }
    },
    [refreshSettings, refreshBranches]
  );

  useEffect(() => {
    (async () => {
      try {
        setInfo(await api.app.info());
        const existing = await api.auth.session();
        if (existing) setSession(existing);
      } catch (error) {
        handleError(error, 'The application could not be started.');
      } finally {
        setReady(true);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = useCallback(
    async (username: string, password: string) => {
      const next = await api.auth.login(username, password);
      setSession(next);
      return next;
    },
    [setSession]
  );

  const logout = useCallback(async () => {
    await api.auth.logout();
    setSessionState(null);
  }, []);

  const can = useCallback(
    (permission: Permission) => Boolean(session?.permissions?.includes(permission)),
    [session]
  );

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      session,
      info,
      settings,
      branches,
      theme,
      toasts,
      can,
      login,
      logout,
      setSession,
      refreshSettings,
      refreshBranches,
      toggleTheme: () => setThemeState((current) => (current === 'light' ? 'dark' : 'light')),
      setTheme: setThemeState,
      notify,
      dismissToast,
      handleError
    }),
    [
      ready,
      session,
      info,
      settings,
      branches,
      theme,
      toasts,
      can,
      login,
      logout,
      setSession,
      refreshSettings,
      refreshBranches,
      notify,
      dismissToast,
      handleError
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
