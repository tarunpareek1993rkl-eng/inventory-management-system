import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { Layout } from './components/Layout';
import { Loading, ToastStack } from './components/ui';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { DriversPage } from './pages/DriversPage';
import { VehiclesPage } from './pages/VehiclesPage';
import { HandoverPage } from './pages/HandoverPage';
import { AttendancePage } from './pages/AttendancePage';
import { PayrollPage } from './pages/PayrollPage';
import { AdvancesPage } from './pages/AdvancesPage';
import { FinesPage } from './pages/FinesPage';
import { LeavesPage } from './pages/LeavesPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { TransfersPage } from './pages/TransfersPage';
import { HistoryPage } from './pages/HistoryPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { BackupPage } from './pages/BackupPage';
import { AuditPage } from './pages/AuditPage';
import { ProfilePage } from './pages/ProfilePage';
import { HelpPage } from './pages/HelpPage';
import type { Permission } from '@shared/permissions';

function Guard({ permission, children }: { permission: Permission; children: React.ReactElement }): React.ReactElement {
  const { can } = useApp();
  if (!can(permission)) {
    return (
      <div className="card">
        <div className="card-body">
          <h2>Access denied</h2>
          <p className="muted">
            Your role does not include the <code>{permission}</code> permission. Ask an administrator to grant it in
            Settings &gt; Users.
          </p>
        </div>
      </div>
    );
  }
  return children;
}

function Shell(): React.ReactElement {
  const { ready, session } = useApp();

  if (!ready) return <Loading label="Starting Driver Payroll & Fleet Management ERP..." />;
  if (!session) return <LoginPage />;
  // A freshly issued or administratively reset password must be changed before
  // the user can reach any screen.
  if (session.user.must_change_password) return <LoginPage forcePasswordChange />;

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route
          path="/dashboard"
          element={
            <Guard permission="dashboard.view">
              <DashboardPage />
            </Guard>
          }
        />
        <Route
          path="/drivers"
          element={
            <Guard permission="drivers.view">
              <DriversPage />
            </Guard>
          }
        />
        <Route
          path="/vehicles"
          element={
            <Guard permission="vehicles.view">
              <VehiclesPage />
            </Guard>
          }
        />
        <Route
          path="/handover"
          element={
            <Guard permission="handover.view">
              <HandoverPage />
            </Guard>
          }
        />
        <Route
          path="/attendance"
          element={
            <Guard permission="attendance.view">
              <AttendancePage />
            </Guard>
          }
        />
        <Route
          path="/transfers"
          element={
            <Guard permission="transfers.view">
              <TransfersPage />
            </Guard>
          }
        />
        <Route
          path="/payroll"
          element={
            <Guard permission="payroll.view">
              <PayrollPage />
            </Guard>
          }
        />
        <Route
          path="/advances"
          element={
            <Guard permission="advances.view">
              <AdvancesPage />
            </Guard>
          }
        />
        <Route
          path="/fines"
          element={
            <Guard permission="fines.view">
              <FinesPage />
            </Guard>
          }
        />
        <Route
          path="/leaves"
          element={
            <Guard permission="leaves.view">
              <LeavesPage />
            </Guard>
          }
        />
        <Route
          path="/documents"
          element={
            <Guard permission="documents.view">
              <DocumentsPage />
            </Guard>
          }
        />
        <Route
          path="/history"
          element={
            <Guard permission="history.view">
              <HistoryPage />
            </Guard>
          }
        />
        <Route
          path="/reports"
          element={
            <Guard permission="reports.view">
              <ReportsPage />
            </Guard>
          }
        />
        <Route
          path="/settings"
          element={
            <Guard permission="settings.view">
              <SettingsPage />
            </Guard>
          }
        />
        <Route
          path="/backup"
          element={
            <Guard permission="backup.run">
              <BackupPage />
            </Guard>
          }
        />
        <Route
          path="/audit"
          element={
            <Guard permission="audit.view">
              <AuditPage />
            </Guard>
          }
        />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/help" element={<HelpPage />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </Layout>
  );
}

export default function App(): React.ReactElement {
  return (
    <AppProvider>
      <Shell />
      <ToastStack />
    </AppProvider>
  );
}
