import React, { useEffect, useMemo, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Truck,
  ArrowLeftRight,
  CalendarDays,
  Wallet,
  HandCoins,
  ReceiptText,
  Plane,
  FileText,
  History,
  FileBarChart,
  Settings as SettingsIcon,
  Shield,
  Database,
  LogOut,
  Search,
  Moon,
  Sun,
  Menu,
  KeyRound,
  BookOpen,
  Building2,
  ArrowRightLeft
} from 'lucide-react';
import type { Permission } from '@shared/permissions';
import { ROLE_LABELS } from '@shared/constants';
import { useApp } from '../context/AppContext';
import { initials } from '../utils/format';
import { SearchPalette } from './SearchPalette';
import { ShortcutHelp } from './ShortcutHelp';

interface NavEntry {
  to: string;
  label: string;
  icon: React.ReactNode;
  permission: Permission;
  group: string;
}

const NAV: NavEntry[] = [
  { to: '/dashboard', label: 'Dashboard', icon: <LayoutDashboard size={17} />, permission: 'dashboard.view', group: 'Overview' },
  { to: '/drivers', label: 'Drivers', icon: <Users size={17} />, permission: 'drivers.view', group: 'Masters' },
  { to: '/vehicles', label: 'Vehicles', icon: <Truck size={17} />, permission: 'vehicles.view', group: 'Masters' },
  { to: '/handover', label: 'Handover / Takeover', icon: <ArrowLeftRight size={17} />, permission: 'handover.view', group: 'Operations' },
  { to: '/attendance', label: 'Attendance', icon: <CalendarDays size={17} />, permission: 'attendance.view', group: 'Operations' },
  { to: '/transfers', label: 'Driver Transfers', icon: <ArrowRightLeft size={17} />, permission: 'transfers.view', group: 'Operations' },
  { to: '/payroll', label: 'Payroll', icon: <Wallet size={17} />, permission: 'payroll.view', group: 'Payroll' },
  { to: '/advances', label: 'Advances', icon: <HandCoins size={17} />, permission: 'advances.view', group: 'Payroll' },
  { to: '/fines', label: 'Fines', icon: <ReceiptText size={17} />, permission: 'fines.view', group: 'Payroll' },
  { to: '/leaves', label: 'Leave', icon: <Plane size={17} />, permission: 'leaves.view', group: 'Payroll' },
  { to: '/documents', label: 'Documents', icon: <FileText size={17} />, permission: 'documents.view', group: 'Compliance' },
  { to: '/history', label: 'History', icon: <History size={17} />, permission: 'history.view', group: 'Compliance' },
  { to: '/reports', label: 'Reports', icon: <FileBarChart size={17} />, permission: 'reports.view', group: 'Compliance' },
  { to: '/settings', label: 'Settings', icon: <SettingsIcon size={17} />, permission: 'settings.view', group: 'System' },
  { to: '/backup', label: 'Backup & Restore', icon: <Database size={17} />, permission: 'backup.run', group: 'System' },
  { to: '/audit', label: 'Audit Log', icon: <Shield size={17} />, permission: 'audit.view', group: 'System' },
  { to: '/help', label: 'User Manual', icon: <BookOpen size={17} />, permission: 'dashboard.view', group: 'System' }
];

export function Layout({ children }: { children: React.ReactNode }): React.ReactElement {
  const { session, can, theme, toggleTheme, logout, settings, notify } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('erp.sidebar') === 'collapsed');
  const [searchOpen, setSearchOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    localStorage.setItem('erp.sidebar', collapsed ? 'collapsed' : 'expanded');
  }, [collapsed]);

  // Keyboard shortcuts (also available from the native menu bar).
  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      const ctrl = event.ctrlKey || event.metaKey;
      if (ctrl && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen(true);
      } else if (ctrl && event.key.toLowerCase() === 'd') {
        event.preventDefault();
        toggleTheme();
      } else if (event.key === 'F1') {
        event.preventDefault();
        setHelpOpen(true);
      } else if (ctrl && event.key >= '1' && event.key <= '6') {
        const targets = ['/dashboard', '/drivers', '/vehicles', '/handover', '/attendance', '/payroll'];
        const target = targets[Number(event.key) - 1];
        if (target) {
          event.preventDefault();
          navigate(target);
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [navigate, toggleTheme]);

  // Events pushed from the native application menu.
  useEffect(() => {
    const offNavigate = window.erp.on('app:navigate', (route) => navigate(String(route)));
    const offShortcut = window.erp.on('app:shortcut', (action) => {
      if (action === 'search') setSearchOpen(true);
      else if (action === 'theme') toggleTheme();
      else if (action === 'help') setHelpOpen(true);
    });
    const offPrint = window.erp.on('app:print', () => window.print());
    return () => {
      offNavigate();
      offShortcut();
      offPrint();
    };
  }, [navigate, toggleTheme]);

  const groups = useMemo(() => {
    const visible = NAV.filter((entry) => can(entry.permission));
    const map = new Map<string, NavEntry[]>();
    for (const entry of visible) {
      map.set(entry.group, [...(map.get(entry.group) ?? []), entry]);
    }
    return [...map.entries()];
  }, [can]);

  const currentTitle = NAV.find((entry) => location.pathname.startsWith(entry.to))?.label ?? 'Dashboard';

  return (
    <div className={`app-shell${collapsed ? ' collapsed' : ''}`}>
      <aside className="sidebar no-print">
        <div className="sidebar-brand">
          <div className="logo">
            <Truck size={18} />
          </div>
          <div className="brand-text">
            <div className="title">{settings?.company.company_name || 'Driver Payroll ERP'}</div>
            <div className="subtitle">Fleet &amp; Payroll</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {groups.map(([group, entries]) => (
            <div key={group}>
              <div className="sidebar-group">{collapsed ? group.slice(0, 3) : group}</div>
              {entries.map((entry) => (
                <NavLink
                  key={entry.to}
                  to={entry.to}
                  className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
                  title={entry.label}
                >
                  {entry.icon}
                  <span className="label">{entry.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      </aside>

      <div className="main-pane">
        <header className="topbar no-print">
          <button type="button" className="btn ghost icon" onClick={() => setCollapsed((value) => !value)} title="Toggle sidebar">
            <Menu size={18} />
          </button>
          <strong>{currentTitle}</strong>

          <div className="spacer" />

          <div className="topbar-search" onClick={() => setSearchOpen(true)}>
            <Search size={15} />
            <span>Search drivers, vehicles, mobile, licence...</span>
            <kbd>Ctrl K</kbd>
          </div>

          <button type="button" className="btn ghost icon" onClick={toggleTheme} title="Toggle dark mode (Ctrl+D)">
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>

          <div style={{ position: 'relative' }}>
            <button type="button" className="user-chip" onClick={() => setMenuOpen((value) => !value)}>
              <span className="avatar">{initials(session?.user.full_name)}</span>
              <span className="who">
                {session?.user.full_name}
                <small>{session ? ROLE_LABELS[session.user.role] : ''}</small>
              </span>
            </button>
            {menuOpen ? (
              <div
                className="card"
                style={{ position: 'absolute', right: 0, top: 44, width: 216, zIndex: 40, padding: 6 }}
                onMouseLeave={() => setMenuOpen(false)}
              >
                <button
                  type="button"
                  className="nav-item"
                  style={{ color: 'var(--text)' }}
                  onClick={() => {
                    setMenuOpen(false);
                    navigate('/profile');
                  }}
                >
                  <KeyRound size={15} /> <span className="label">My profile &amp; password</span>
                </button>
                {can('settings.view') ? (
                  <button
                    type="button"
                    className="nav-item"
                    style={{ color: 'var(--text)' }}
                    onClick={() => {
                      setMenuOpen(false);
                      navigate('/settings');
                    }}
                  >
                    <Building2 size={15} /> <span className="label">Company settings</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  className="nav-item"
                  style={{ color: 'var(--text)' }}
                  onClick={() => {
                    setMenuOpen(false);
                    setHelpOpen(true);
                  }}
                >
                  <BookOpen size={15} /> <span className="label">Keyboard shortcuts</span>
                </button>
                <div className="divider" style={{ margin: '4px 0' }} />
                <button
                  type="button"
                  className="nav-item"
                  style={{ color: 'var(--err-500)' }}
                  onClick={async () => {
                    setMenuOpen(false);
                    await logout();
                    notify('You have been signed out.', 'info');
                  }}
                >
                  <LogOut size={15} /> <span className="label">Sign out</span>
                </button>
              </div>
            ) : null}
          </div>
        </header>

        <main className="content">{children}</main>
      </div>

      {searchOpen ? <SearchPalette onClose={() => setSearchOpen(false)} /> : null}
      {helpOpen ? <ShortcutHelp onClose={() => setHelpOpen(false)} /> : null}
    </div>
  );
}
