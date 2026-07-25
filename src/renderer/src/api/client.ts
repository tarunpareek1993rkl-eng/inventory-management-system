import type {
  Advance,
  AdvanceRow,
  AllocationRow,
  AppSettings,
  AppUser,
  AttendanceSheet,
  AuditLog,
  BackupInfo,
  Branch,
  DashboardCharts,
  DashboardStats,
  Driver,
  DriverDocument,
  DriverDocumentRow,
  DriverHistory,
  DriverRow,
  DriverTransferRow,
  ExpiryAlert,
  Fine,
  FineRow,
  HandoverRow,
  Leave,
  LeaveRow,
  ListQuery,
  Paged,
  PayrollItemRow,
  PayrollRunRow,
  ReportParams,
  ReportResult,
  SaveFilePayload,
  SearchResultItem,
  Session,
  Vehicle,
  VehicleHistory,
  VehicleRow,
  ApiResult
} from '@shared/types';
import type { Permission } from '@shared/permissions';
import type { Role } from '@shared/constants';

/**
 * Typed façade over the preload bridge.
 *
 * Every call returns a promise that resolves with data or rejects with an
 * `ApiError` carrying the code produced by the main process, so screens can
 * branch on `error.code` (e.g. show the "regenerate?" prompt on CONFLICT)
 * instead of matching on message text.
 */

export class ApiError extends Error {
  public readonly code: string;

  constructor(message: string, code: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

interface Bridge {
  invoke<T>(channel: string, payload?: unknown): Promise<ApiResult<T>>;
  on(channel: string, listener: (payload: unknown) => void): () => void;
  platform: string;
  versions: { electron: string; node: string; chrome: string };
}

declare global {
  interface Window {
    erp: Bridge;
  }
}

export const bridge: Bridge = window.erp;

async function call<T>(channel: string, payload?: unknown): Promise<T> {
  const result = await window.erp.invoke<T>(channel, payload);
  if (!result.ok) throw new ApiError(result.error, result.code);
  return result.data;
}

export interface AppInfo {
  name: string;
  version: string;
  electron: string;
  node: string;
  chrome: string;
  platform: string;
  schema_version: number;
  database: {
    file: string;
    driver: string;
    encrypted: boolean;
    os_protected_key: boolean;
    schema_version: number;
  };
}

export interface DriverOption {
  id: number;
  driver_code: string;
  name: string;
  branch_id: number | null;
}

export interface VehicleOption {
  id: number;
  vehicle_no: string;
  branch_id: number | null;
}

export interface SalarySlipData {
  run: PayrollRunRow;
  item: PayrollItemRow;
  driver: {
    id: number;
    driver_code: string;
    name: string;
    father_name: string | null;
    mobile: string;
    joining_date: string | null;
    category: string | null;
    branch_name: string | null;
    licence_no: string | null;
  };
  period_label: string;
  advances: { advance_no: string; date: string; amount: number }[];
  fines: { fine_no: string; date: string; reason: string; amount: number }[];
  vehicles: { vehicle_no: string; days: number }[];
}

export const api = {
  app: {
    info: () => call<AppInfo>('app:info'),
    dbStatus: () => call<AppInfo['database']>('db:status')
  },

  auth: {
    login: (username: string, password: string) => call<Session>('auth:login', { username, password }),
    logout: () => call<null>('auth:logout'),
    session: () => call<Session | null>('auth:session'),
    me: () => call<AppUser>('auth:me'),
    changePassword: (current: string, next: string) => call<Session>('auth:change-password', { current, next }),
    securityQuestion: (username: string) =>
      call<{ username: string; question: string }>('auth:security-question', { username }),
    resetPassword: (username: string, answer: string, password: string) =>
      call<null>('auth:reset-password', { username, answer, password }),
    setSecurity: (question: string, answer: string) => call<Session>('auth:set-security', { question, answer })
  },

  users: {
    list: () => call<AppUser[]>('users:list'),
    get: (id: number) => call<AppUser>('users:get', { id }),
    create: (data: Record<string, unknown>) => call<AppUser>('users:create', data),
    update: (id: number, data: Record<string, unknown>) => call<AppUser>('users:update', { id, data }),
    remove: (id: number) => call<null>('users:delete', { id }),
    resetPassword: (id: number, password: string) => call<null>('users:reset-password', { id, password }),
    unlock: (id: number) => call<null>('users:unlock', { id }),
    permissions: (id: number) =>
      call<{
        role: Role;
        role_defaults: Permission[];
        overrides: { permission: string; allowed: number }[];
        effective: Permission[];
      }>('users:permissions', { id }),
    setPermissions: (id: number, permissions: string[]) =>
      call<Permission[]>('users:set-permissions', { id, permissions })
  },

  branches: {
    list: (includeInactive = false) => call<Branch[]>('branches:list', { include_inactive: includeInactive }),
    create: (data: Partial<Branch>) => call<Branch>('branches:create', data),
    update: (id: number, data: Partial<Branch>) => call<Branch>('branches:update', { id, data }),
    remove: (id: number) => call<null>('branches:delete', { id })
  },

  drivers: {
    list: (query: ListQuery = {}) => call<Paged<DriverRow>>('drivers:list', query),
    options: (branchId?: number | null) => call<DriverOption[]>('drivers:options', { branch_id: branchId ?? null }),
    get: (id: number) => call<DriverRow>('drivers:get', { id }),
    create: (data: Partial<Driver>) => call<DriverRow>('drivers:create', data),
    update: (id: number, data: Partial<Driver>) => call<DriverRow>('drivers:update', { id, data }),
    remove: (id: number) => call<null>('drivers:delete', { id }),
    transfer: (data: { driver_id: number; to_branch_id: number; transfer_date?: string; reason?: string }) =>
      call<DriverTransferRow>('drivers:transfer', data),
    transfers: (query: ListQuery = {}) => call<Paged<DriverTransferRow>>('drivers:transfers', query),
    savePhoto: (id: number, name: string, data: string) => call<string>('drivers:photo-save', { id, name, data }),
    photo: (id: number) => call<string | null>('drivers:photo-get', { id })
  },

  vehicles: {
    list: (query: ListQuery = {}) => call<Paged<VehicleRow>>('vehicles:list', query),
    options: (branchId?: number | null) => call<VehicleOption[]>('vehicles:options', { branch_id: branchId ?? null }),
    get: (id: number) => call<VehicleRow>('vehicles:get', { id }),
    create: (data: Partial<Vehicle>) => call<VehicleRow>('vehicles:create', data),
    update: (id: number, data: Partial<Vehicle>) => call<VehicleRow>('vehicles:update', { id, data }),
    remove: (id: number) => call<null>('vehicles:delete', { id }),
    withoutDriver: (branchId?: number | null) =>
      call<VehicleRow[]>('vehicles:without-driver', { branch_id: branchId ?? null })
  },

  handover: {
    list: (query: ListQuery = {}) => call<Paged<HandoverRow>>('handover:list', query),
    get: (id: number) => call<HandoverRow>('handover:get', { id }),
    create: (data: Record<string, unknown>) => call<HandoverRow>('handover:create', data),
    remove: (id: number) => call<null>('handover:delete', { id }),
    allocations: (query: ListQuery = {}) => call<Paged<AllocationRow>>('handover:allocations', query)
  },

  attendance: {
    sheet: (params: {
      year: number;
      month: number;
      branch_id?: number | null;
      driver_id?: number | null;
      search?: string | null;
      include_inactive?: boolean;
    }) => call<AttendanceSheet>('attendance:sheet', params)
  },

  payroll: {
    runs: (query: ListQuery = {}) => call<Paged<PayrollRunRow>>('payroll:runs', query),
    run: (id: number) => call<PayrollRunRow>('payroll:run', { id }),
    findRun: (year: number, month: number, branchId?: number | null) =>
      call<PayrollRunRow | null>('payroll:find-run', { year, month, branch_id: branchId ?? null }),
    items: (runId: number, query: ListQuery = {}) =>
      call<Paged<PayrollItemRow>>('payroll:items', { run_id: runId, query }),
    generate: (params: { year: number; month: number; branch_id?: number | null; regenerate?: boolean }) =>
      call<{ run: PayrollRunRow; drivers: number }>('payroll:generate', params),
    finalize: (id: number) => call<PayrollRunRow>('payroll:finalize', { id }),
    markPaid: (id: number) => call<PayrollRunRow>('payroll:paid', { id }),
    reopen: (id: number) => call<PayrollRunRow>('payroll:reopen', { id }),
    remove: (id: number) => call<null>('payroll:delete', { id }),
    slip: (runId: number, driverId: number) => call<SalarySlipData>('payroll:slip', { run_id: runId, driver_id: driverId })
  },

  advances: {
    list: (query: ListQuery = {}) => call<Paged<AdvanceRow>>('advances:list', query),
    get: (id: number) => call<AdvanceRow>('advances:get', { id }),
    create: (data: Partial<Advance>) => call<AdvanceRow>('advances:create', data),
    update: (id: number, data: Partial<Advance>) => call<AdvanceRow>('advances:update', { id, data }),
    remove: (id: number) => call<null>('advances:delete', { id }),
    cancel: (id: number, reason?: string) => call<AdvanceRow>('advances:cancel', { id, reason }),
    addRecovery: (id: number, amount: number, date?: string) =>
      call<AdvanceRow>('advances:recovery', { id, amount, date }),
    recoveries: (id: number) =>
      call<{ id: number; recovery_date: string; amount: number; source: string }[]>('advances:recoveries', { id }),
    openFor: (driverId: number) => call<AdvanceRow[]>('advances:open-for', { driver_id: driverId })
  },

  fines: {
    list: (query: ListQuery = {}) => call<Paged<FineRow>>('fines:list', query),
    get: (id: number) => call<FineRow>('fines:get', { id }),
    create: (data: Partial<Fine>) => call<FineRow>('fines:create', data),
    update: (id: number, data: Partial<Fine>) => call<FineRow>('fines:update', { id, data }),
    remove: (id: number) => call<null>('fines:delete', { id }),
    waive: (id: number, reason?: string) => call<FineRow>('fines:waive', { id, reason }),
    pendingFor: (driverId: number) => call<FineRow[]>('fines:pending-for', { driver_id: driverId })
  },

  leaves: {
    list: (query: ListQuery = {}) => call<Paged<LeaveRow>>('leaves:list', query),
    create: (data: Partial<Leave>) => call<LeaveRow>('leaves:create', data),
    update: (id: number, data: Partial<Leave>) => call<LeaveRow>('leaves:update', { id, data }),
    remove: (id: number) => call<null>('leaves:delete', { id }),
    setStatus: (id: number, status: 'APPROVED' | 'REJECTED' | 'PENDING') =>
      call<LeaveRow>('leaves:status', { id, status }),
    summary: (from: string, to: string, branchId?: number | null) =>
      call<{ leave_type: string; days: number; count: number }[]>('leaves:summary', {
        from,
        to,
        branch_id: branchId ?? null
      })
  },

  documents: {
    list: (query: ListQuery = {}) => call<Paged<DriverDocumentRow>>('documents:list', query),
    create: (data: Partial<DriverDocument>) => call<DriverDocumentRow>('documents:create', data),
    update: (id: number, data: Partial<DriverDocument>) => call<DriverDocumentRow>('documents:update', { id, data }),
    remove: (id: number) => call<null>('documents:delete', { id }),
    attach: (id: number, name: string, data?: string, path?: string) =>
      call<string>('documents:attach', { id, name, data, path }),
    alerts: (days = 30, branchId?: number | null) =>
      call<ExpiryAlert[]>('documents:alerts', { days, branch_id: branchId ?? null }),
    missing: (branchId?: number | null) =>
      call<{ driver_id: number; driver_code: string; name: string; missing: string }[]>('documents:missing', {
        branch_id: branchId ?? null
      })
  },

  history: {
    driver: (id: number) => call<DriverHistory>('history:driver', { id }),
    vehicle: (id: number) => call<VehicleHistory>('history:vehicle', { id })
  },

  search: {
    global: (term: string, limit = 25) => call<SearchResultItem[]>('search:global', { term, limit })
  },

  reports: {
    list: () => call<{ key: string; title: string; needs: string[] }[]>('reports:list'),
    run: (params: ReportParams) => call<ReportResult>('reports:run', params)
  },

  dashboard: {
    stats: (branchId?: number | null) => call<DashboardStats>('dashboard:stats', { branch_id: branchId ?? null }),
    charts: (branchId?: number | null) => call<DashboardCharts>('dashboard:charts', { branch_id: branchId ?? null }),
    alerts: (branchId?: number | null) => call<ExpiryAlert[]>('dashboard:alerts', { branch_id: branchId ?? null }),
    recent: () => call<HandoverRow[]>('dashboard:recent'),
    driversIdle: (branchId?: number | null) => call<DriverRow[]>('dashboard:drivers-idle', { branch_id: branchId ?? null }),
    vehiclesIdle: (branchId?: number | null) =>
      call<VehicleRow[]>('dashboard:vehicles-idle', { branch_id: branchId ?? null })
  },

  settings: {
    get: () => call<AppSettings>('settings:get'),
    save: (patch: Partial<AppSettings>) => call<AppSettings>('settings:save', patch),
    saveLogo: (name: string, data: string) => call<string>('settings:logo-save', { name, data }),
    logo: () => call<string | null>('settings:logo-get')
  },

  backup: {
    list: () => call<BackupInfo[]>('backup:list'),
    folder: () => call<string>('backup:folder'),
    create: (path?: string) => call<BackupInfo>('backup:create', { path }),
    restore: (path: string) => call<AppInfo['database']>('backup:restore', { path }),
    repair: () => call<{ integrity: string; foreign_keys: number; freed_bytes: number }>('backup:repair'),
    remove: (path: string) => call<null>('backup:delete', { path })
  },

  audit: {
    list: (query: ListQuery = {}) => call<Paged<AuditLog>>('audit:list', query),
    purge: (days: number) => call<number>('audit:purge', { days })
  },

  files: {
    save: (payload: SaveFilePayload) => call<{ saved: boolean; path?: string }>('files:save', payload),
    pick: (filters?: { name: string; extensions: string[] }[]) =>
      call<{ picked: boolean; name?: string; path?: string; data?: string }>('files:pick', { filters }),
    pickFolder: (path?: string) => call<{ picked: boolean; path?: string }>('files:pick-folder', { path }),
    pickBackup: () => call<{ picked: boolean; path?: string }>('files:pick-backup'),
    open: (path: string) => call<null>('files:open', { path }),
    showInFolder: (path: string) => call<null>('files:show', { path }),
    dataUrl: (path: string) => call<string | null>('files:data-url', { path }),
    openDataFolder: () => call<null>('files:open-data-folder'),
    confirm: (message: string, detail?: string) => call<boolean>('files:confirm', { message, detail })
  }
};
