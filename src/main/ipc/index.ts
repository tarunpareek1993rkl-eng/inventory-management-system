import { ipcMain, app } from 'electron';
import type { Permission } from '@shared/permissions';
import type { ApiResult } from '@shared/types';
import { APP_NAME, SCHEMA_VERSION } from '@shared/constants';
import { describeError, Errors } from '../utils/errors';
import { log } from '../utils/logger';
import { getDatabaseStatus } from '../db';
import { authService } from '../services/auth.service';
import { userService } from '../services/user.service';
import { branchService, settingsService } from '../services/settings.service';
import { driverService } from '../services/driver.service';
import { vehicleService } from '../services/vehicle.service';
import { handoverService } from '../services/handover.service';
import { attendanceService } from '../services/attendance.service';
import { payrollService } from '../services/payroll.service';
import { advanceService } from '../services/advance.service';
import { fineService } from '../services/fine.service';
import { leaveService } from '../services/leave.service';
import { documentService } from '../services/document.service';
import { historyService, searchService } from '../services/history.service';
import { reportService } from '../services/report.service';
import { dashboardService } from '../services/dashboard.service';
import { backupService } from '../services/backup.service';
import { auditService } from '../services/audit.service';
import { fileService } from '../services/file.service';
import type { Actor } from '../services/common';

/**
 * The single IPC gateway.
 *
 * Each channel declares the permission it needs. The wrapper resolves the
 * signed-in user from main-process memory (never from the renderer), enforces
 * that permission, converts thrown AppErrors into a serialisable result, and
 * makes sure nothing reaches the renderer that it is not allowed to see.
 */

type Route = {
  /** `null` marks a channel that may be called before signing in. */
  permission: Permission | null;
  handler: (payload: any, actor: Actor) => unknown | Promise<unknown>;
  /** Public channels get a synthetic actor and skip the session check. */
  public?: boolean;
};

const ANONYMOUS: Actor = { id: 0, username: 'anonymous', role: 'READONLY' };

function requireSessionActor(channel: string): Actor {
  const session = authService.getSession();
  if (!session) throw Errors.unauthorized(`Sign in before using ${channel}.`);
  return { id: session.user.id, username: session.user.username, role: session.user.role };
}

function assertPermission(permission: Permission | null): void {
  if (!permission) return;
  const session = authService.getSession();
  if (!session || !session.permissions.includes(permission)) {
    throw Errors.forbidden(`Your role does not include the "${permission}" permission.`);
  }
}

const routes: Record<string, Route> = {
  // ---------------------------------------------------------------- application
  'app:info': {
    permission: null,
    public: true,
    handler: () => {
      const status = getDatabaseStatus();
      return {
        name: APP_NAME,
        version: app.getVersion(),
        electron: process.versions.electron,
        node: process.versions.node,
        chrome: process.versions.chrome,
        platform: process.platform,
        schema_version: SCHEMA_VERSION,
        database: status
      };
    }
  },
  'db:status': { permission: null, public: true, handler: () => getDatabaseStatus() },

  // --------------------------------------------------------------------- auth
  'auth:login': {
    permission: null,
    public: true,
    handler: (payload: { username: string; password: string }) =>
      authService.login(payload?.username, payload?.password)
  },
  'auth:logout': { permission: null, public: true, handler: () => authService.logout() },
  'auth:session': { permission: null, public: true, handler: () => authService.getSession() },
  'auth:security-question': {
    permission: null,
    public: true,
    handler: (payload: { username: string }) => authService.getSecurityQuestion(payload?.username)
  },
  'auth:reset-password': {
    permission: null,
    public: true,
    handler: (payload: { username: string; answer: string; password: string }) =>
      authService.resetPasswordWithAnswer(payload?.username, payload?.answer, payload?.password)
  },
  'auth:change-password': {
    permission: null,
    handler: (payload: { current: string; next: string }, actor) => {
      authService.changePassword(actor, payload?.current, payload?.next);
      return authService.getSession();
    }
  },
  'auth:set-security': {
    permission: null,
    handler: (payload: { question: string; answer: string }, actor) => {
      authService.setSecurityQuestion(actor, payload?.question, payload?.answer);
      return authService.getSession();
    }
  },
  'auth:me': { permission: null, handler: (_payload, actor) => userService.me(actor) },

  // -------------------------------------------------------------------- users
  'users:list': { permission: 'users.view', handler: () => userService.list() },
  'users:get': { permission: 'users.view', handler: (payload: { id: number }) => userService.get(payload.id) },
  'users:create': { permission: 'users.create', handler: (payload, actor) => userService.create(actor, payload) },
  'users:update': {
    permission: 'users.edit',
    handler: (payload: { id: number; data: any }, actor) => userService.update(actor, payload.id, payload.data)
  },
  'users:delete': {
    permission: 'users.delete',
    handler: (payload: { id: number }, actor) => userService.remove(actor, payload.id)
  },
  'users:reset-password': {
    permission: 'users.edit',
    handler: (payload: { id: number; password: string }, actor) =>
      userService.resetPassword(actor, payload.id, payload.password)
  },
  'users:unlock': {
    permission: 'users.edit',
    handler: (payload: { id: number }, actor) => userService.unlock(actor, payload.id)
  },
  'users:permissions': {
    permission: 'users.view',
    handler: (payload: { id: number }) => userService.getPermissions(payload.id)
  },
  'users:set-permissions': {
    permission: 'users.edit',
    handler: (payload: { id: number; permissions: string[] }, actor) =>
      userService.setPermissions(actor, payload.id, payload.permissions ?? [])
  },

  // ----------------------------------------------------------------- branches
  'branches:list': { permission: null, handler: (payload) => branchService.list(payload ?? {}) },
  'branches:create': { permission: 'settings.edit', handler: (payload, actor) => branchService.create(actor, payload) },
  'branches:update': {
    permission: 'settings.edit',
    handler: (payload: { id: number; data: any }, actor) => branchService.update(actor, payload.id, payload.data)
  },
  'branches:delete': {
    permission: 'settings.edit',
    handler: (payload: { id: number }, actor) => branchService.remove(actor, payload.id)
  },

  // ------------------------------------------------------------------ drivers
  'drivers:list': { permission: 'drivers.view', handler: (payload) => driverService.list(payload ?? {}) },
  'drivers:options': {
    permission: 'drivers.view',
    handler: (payload: { branch_id?: number | null }) => driverService.options(payload?.branch_id ?? null)
  },
  'drivers:get': { permission: 'drivers.view', handler: (payload: { id: number }) => driverService.get(payload.id) },
  'drivers:create': { permission: 'drivers.create', handler: (payload, actor) => driverService.create(actor, payload) },
  'drivers:update': {
    permission: 'drivers.edit',
    handler: (payload: { id: number; data: any }, actor) => driverService.update(actor, payload.id, payload.data)
  },
  'drivers:delete': {
    permission: 'drivers.delete',
    handler: (payload: { id: number }, actor) => driverService.remove(actor, payload.id)
  },
  'drivers:transfer': {
    permission: 'transfers.create',
    handler: (payload, actor) => driverService.transfer(actor, payload)
  },
  'drivers:transfers': {
    permission: 'transfers.view',
    handler: (payload) => driverService.listTransfers(payload ?? {})
  },
  'drivers:photo-save': {
    permission: 'drivers.edit',
    handler: (payload: { id: number; name: string; data: string }, actor) =>
      driverService.savePhoto(actor, payload.id, payload.name, payload.data)
  },
  'drivers:photo-get': {
    permission: 'drivers.view',
    handler: (payload: { id: number }) => driverService.getPhotoDataUrl(payload.id)
  },

  // ----------------------------------------------------------------- vehicles
  'vehicles:list': { permission: 'vehicles.view', handler: (payload) => vehicleService.list(payload ?? {}) },
  'vehicles:options': {
    permission: 'vehicles.view',
    handler: (payload: { branch_id?: number | null }) => vehicleService.options(payload?.branch_id ?? null)
  },
  'vehicles:get': { permission: 'vehicles.view', handler: (payload: { id: number }) => vehicleService.get(payload.id) },
  'vehicles:create': {
    permission: 'vehicles.create',
    handler: (payload, actor) => vehicleService.create(actor, payload)
  },
  'vehicles:update': {
    permission: 'vehicles.edit',
    handler: (payload: { id: number; data: any }, actor) => vehicleService.update(actor, payload.id, payload.data)
  },
  'vehicles:delete': {
    permission: 'vehicles.delete',
    handler: (payload: { id: number }, actor) => vehicleService.remove(actor, payload.id)
  },
  'vehicles:without-driver': {
    permission: 'vehicles.view',
    handler: (payload: { branch_id?: number | null }) => vehicleService.withoutDriver(payload?.branch_id ?? null)
  },

  // ---------------------------------------------------------------- handovers
  'handover:list': { permission: 'handover.view', handler: (payload) => handoverService.list(payload ?? {}) },
  'handover:get': { permission: 'handover.view', handler: (payload: { id: number }) => handoverService.get(payload.id) },
  'handover:create': {
    permission: 'handover.create',
    handler: (payload, actor) => handoverService.create(actor, payload)
  },
  'handover:delete': {
    permission: 'handover.delete',
    handler: (payload: { id: number }, actor) => handoverService.remove(actor, payload.id)
  },
  'handover:allocations': {
    permission: 'handover.view',
    handler: (payload) => handoverService.listAllocations(payload ?? {})
  },

  // --------------------------------------------------------------- attendance
  'attendance:sheet': { permission: 'attendance.view', handler: (payload) => attendanceService.sheet(payload) },

  // ------------------------------------------------------------------ payroll
  'payroll:runs': { permission: 'payroll.view', handler: (payload) => payrollService.listRuns(payload ?? {}) },
  'payroll:run': { permission: 'payroll.view', handler: (payload: { id: number }) => payrollService.getRun(payload.id) },
  'payroll:find-run': {
    permission: 'payroll.view',
    handler: (payload: { year: number; month: number; branch_id?: number | null }) =>
      payrollService.findRun(payload.year, payload.month, payload.branch_id ?? null) ?? null
  },
  'payroll:items': {
    permission: 'payroll.view',
    handler: (payload: { run_id: number; query?: any }) => payrollService.items(payload.run_id, payload.query ?? {})
  },
  'payroll:generate': {
    permission: 'payroll.generate',
    handler: (payload, actor) => payrollService.generate(actor, payload)
  },
  'payroll:finalize': {
    permission: 'payroll.finalize',
    handler: (payload: { id: number }, actor) => payrollService.finalize(actor, payload.id)
  },
  'payroll:paid': {
    permission: 'payroll.finalize',
    handler: (payload: { id: number }, actor) => payrollService.markPaid(actor, payload.id)
  },
  'payroll:reopen': {
    permission: 'payroll.finalize',
    handler: (payload: { id: number }, actor) => payrollService.reopen(actor, payload.id)
  },
  'payroll:delete': {
    permission: 'payroll.delete',
    handler: (payload: { id: number }, actor) => payrollService.remove(actor, payload.id)
  },
  'payroll:slip': {
    permission: 'payroll.view',
    handler: (payload: { run_id: number; driver_id: number }) => payrollService.slip(payload.run_id, payload.driver_id)
  },
  'payroll:branch-summary': {
    permission: 'payroll.view',
    handler: (payload: { year: number; month: number }) => payrollService.branchSummary(payload.year, payload.month)
  },

  // ----------------------------------------------------------------- advances
  'advances:list': { permission: 'advances.view', handler: (payload) => advanceService.list(payload ?? {}) },
  'advances:get': { permission: 'advances.view', handler: (payload: { id: number }) => advanceService.get(payload.id) },
  'advances:create': {
    permission: 'advances.create',
    handler: (payload, actor) => advanceService.create(actor, payload)
  },
  'advances:update': {
    permission: 'advances.edit',
    handler: (payload: { id: number; data: any }, actor) => advanceService.update(actor, payload.id, payload.data)
  },
  'advances:delete': {
    permission: 'advances.delete',
    handler: (payload: { id: number }, actor) => advanceService.remove(actor, payload.id)
  },
  'advances:cancel': {
    permission: 'advances.edit',
    handler: (payload: { id: number; reason?: string }, actor) => advanceService.cancel(actor, payload.id, payload.reason)
  },
  'advances:recovery': {
    permission: 'advances.edit',
    handler: (payload: { id: number; amount: number; date?: string }, actor) =>
      advanceService.addRecovery(actor, payload.id, payload.amount, payload.date)
  },
  'advances:recoveries': {
    permission: 'advances.view',
    handler: (payload: { id: number }) => advanceService.recoveries(payload.id)
  },
  'advances:open-for': {
    permission: 'advances.view',
    handler: (payload: { driver_id: number }) => advanceService.openFor(payload.driver_id)
  },

  // -------------------------------------------------------------------- fines
  'fines:list': { permission: 'fines.view', handler: (payload) => fineService.list(payload ?? {}) },
  'fines:get': { permission: 'fines.view', handler: (payload: { id: number }) => fineService.get(payload.id) },
  'fines:create': { permission: 'fines.create', handler: (payload, actor) => fineService.create(actor, payload) },
  'fines:update': {
    permission: 'fines.edit',
    handler: (payload: { id: number; data: any }, actor) => fineService.update(actor, payload.id, payload.data)
  },
  'fines:delete': {
    permission: 'fines.delete',
    handler: (payload: { id: number }, actor) => fineService.remove(actor, payload.id)
  },
  'fines:waive': {
    permission: 'fines.edit',
    handler: (payload: { id: number; reason?: string }, actor) => fineService.waive(actor, payload.id, payload.reason)
  },
  'fines:pending-for': {
    permission: 'fines.view',
    handler: (payload: { driver_id: number }) => fineService.pendingFor(payload.driver_id)
  },

  // ------------------------------------------------------------------- leaves
  'leaves:list': { permission: 'leaves.view', handler: (payload) => leaveService.list(payload ?? {}) },
  'leaves:get': { permission: 'leaves.view', handler: (payload: { id: number }) => leaveService.get(payload.id) },
  'leaves:create': { permission: 'leaves.create', handler: (payload, actor) => leaveService.create(actor, payload) },
  'leaves:update': {
    permission: 'leaves.edit',
    handler: (payload: { id: number; data: any }, actor) => leaveService.update(actor, payload.id, payload.data)
  },
  'leaves:delete': {
    permission: 'leaves.delete',
    handler: (payload: { id: number }, actor) => leaveService.remove(actor, payload.id)
  },
  'leaves:status': {
    permission: 'leaves.edit',
    handler: (payload: { id: number; status: 'APPROVED' | 'REJECTED' | 'PENDING' }, actor) =>
      leaveService.setStatus(actor, payload.id, payload.status)
  },
  'leaves:summary': {
    permission: 'leaves.view',
    handler: (payload: { from: string; to: string; branch_id?: number | null }) =>
      leaveService.summary(payload.from, payload.to, payload.branch_id ?? null)
  },

  // ---------------------------------------------------------------- documents
  'documents:list': { permission: 'documents.view', handler: (payload) => documentService.list(payload ?? {}) },
  'documents:get': {
    permission: 'documents.view',
    handler: (payload: { id: number }) => documentService.get(payload.id)
  },
  'documents:create': {
    permission: 'documents.create',
    handler: (payload, actor) => documentService.create(actor, payload)
  },
  'documents:update': {
    permission: 'documents.edit',
    handler: (payload: { id: number; data: any }, actor) => documentService.update(actor, payload.id, payload.data)
  },
  'documents:delete': {
    permission: 'documents.delete',
    handler: (payload: { id: number }, actor) => documentService.remove(actor, payload.id)
  },
  'documents:attach': {
    permission: 'documents.edit',
    handler: (payload: { id: number; name: string; data?: string; path?: string }, actor) =>
      documentService.attachFile(actor, payload.id, payload.name, payload.data, payload.path)
  },
  'documents:alerts': {
    permission: 'documents.view',
    handler: (payload: { days?: number; branch_id?: number | null }) =>
      documentService.expiryAlerts(payload?.days ?? 30, payload?.branch_id ?? null)
  },
  'documents:missing': {
    permission: 'documents.view',
    handler: (payload: { branch_id?: number | null }) => documentService.missing(payload?.branch_id ?? null)
  },

  // ------------------------------------------------------------------ history
  'history:driver': {
    permission: 'history.view',
    handler: (payload: { id: number }) => historyService.driver(payload.id)
  },
  'history:vehicle': {
    permission: 'history.view',
    handler: (payload: { id: number }) => historyService.vehicle(payload.id)
  },
  'search:global': {
    permission: null,
    handler: (payload: { term: string; limit?: number }) => searchService.global(payload?.term ?? '', payload?.limit)
  },

  // ------------------------------------------------------------------ reports
  'reports:list': { permission: 'reports.view', handler: () => reportService.available() },
  'reports:run': { permission: 'reports.view', handler: (payload) => reportService.run(payload) },

  // ---------------------------------------------------------------- dashboard
  'dashboard:stats': {
    permission: 'dashboard.view',
    handler: (payload: { branch_id?: number | null }) => dashboardService.stats(payload?.branch_id ?? null)
  },
  'dashboard:charts': {
    permission: 'dashboard.view',
    handler: (payload: { branch_id?: number | null }) => dashboardService.charts(payload?.branch_id ?? null)
  },
  'dashboard:alerts': {
    permission: 'dashboard.view',
    handler: (payload: { branch_id?: number | null }) => dashboardService.alerts(payload?.branch_id ?? null)
  },
  'dashboard:recent': { permission: 'dashboard.view', handler: () => dashboardService.recentHandovers() },
  'dashboard:drivers-idle': {
    permission: 'dashboard.view',
    handler: (payload: { branch_id?: number | null }) => dashboardService.driversWithoutVehicle(payload?.branch_id ?? null)
  },
  'dashboard:vehicles-idle': {
    permission: 'dashboard.view',
    handler: (payload: { branch_id?: number | null }) => dashboardService.vehiclesWithoutDriver(payload?.branch_id ?? null)
  },

  // ----------------------------------------------------------------- settings
  'settings:get': { permission: 'settings.view', handler: () => settingsService.getAll() },
  'settings:save': { permission: 'settings.edit', handler: (payload, actor) => settingsService.save(actor, payload) },
  'settings:logo-save': {
    permission: 'settings.edit',
    handler: (payload: { name: string; data: string }, actor) =>
      settingsService.saveLogo(actor, payload.name, payload.data)
  },
  'settings:logo-get': { permission: null, handler: () => settingsService.getLogoDataUrl() },

  // ------------------------------------------------------------------- backup
  'backup:list': { permission: 'backup.run', handler: () => backupService.list() },
  'backup:folder': { permission: 'backup.run', handler: () => backupService.folder() },
  'backup:create': {
    permission: 'backup.run',
    handler: (payload: { path?: string }, actor) => backupService.create(actor, payload?.path)
  },
  'backup:restore': {
    permission: 'backup.restore',
    handler: (payload: { path: string }, actor) => backupService.restore(actor, payload.path)
  },
  'backup:repair': { permission: 'backup.restore', handler: (_payload, actor) => backupService.repair(actor) },
  'backup:delete': {
    permission: 'backup.restore',
    handler: (payload: { path: string }, actor) => backupService.remove(actor, payload.path)
  },

  // -------------------------------------------------------------------- audit
  'audit:list': { permission: 'audit.view', handler: (payload) => auditService.list(payload ?? {}) },
  'audit:purge': {
    permission: 'audit.view',
    handler: (payload: { days: number }, actor) => {
      const removed = auditService.purgeOlderThan(payload?.days ?? 365);
      auditService.record(actor, 'AUDIT_PURGE', 'audit_logs', null, { days: payload?.days, removed });
      return removed;
    }
  },

  // -------------------------------------------------------------------- files
  'files:save': { permission: null, handler: (payload) => fileService.save(payload) },
  'files:pick': { permission: null, handler: (payload: { filters?: any[] }) => fileService.pickFile(payload?.filters) },
  'files:pick-folder': {
    permission: null,
    handler: (payload: { path?: string }) => fileService.pickFolder(payload?.path)
  },
  'files:pick-backup': { permission: 'backup.restore', handler: () => fileService.pickBackupFile() },
  'files:open': { permission: null, handler: (payload: { path: string }) => fileService.openPath(payload.path) },
  'files:show': { permission: null, handler: (payload: { path: string }) => fileService.showItemInFolder(payload.path) },
  'files:data-url': { permission: null, handler: (payload: { path: string }) => fileService.readAsDataUrl(payload.path) },
  'files:open-data-folder': { permission: null, handler: () => fileService.openDataFolder() },
  'files:confirm': {
    permission: null,
    handler: (payload: { message: string; detail?: string }) => fileService.confirm(payload.message, payload.detail)
  }
};

export function registerIpcHandlers(): void {
  for (const [channel, route] of Object.entries(routes)) {
    ipcMain.handle(channel, async (_event, payload): Promise<ApiResult<unknown>> => {
      try {
        const actor = route.public ? ANONYMOUS : requireSessionActor(channel);
        assertPermission(route.permission);
        const data = await route.handler(payload, actor);
        return { ok: true, data: data === undefined ? null : data };
      } catch (error) {
        const described = describeError(error);
        if (described.code === 'INTERNAL') log.error(`IPC ${channel} failed`, error);
        else log.warn(`IPC ${channel} rejected: ${described.code} - ${described.message}`);
        return { ok: false, code: described.code, error: described.message };
      }
    });
  }
  log.info(`Registered ${Object.keys(routes).length} IPC channels.`);
}

export const IPC_CHANNELS = Object.keys(routes);
