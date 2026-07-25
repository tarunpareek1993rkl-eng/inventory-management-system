import type { Role } from './constants';

/**
 * Every protected operation in the application maps to exactly one permission
 * key. IPC handlers declare the key they require; the renderer uses the same
 * keys to hide menu entries and disable buttons.
 */
export const PERMISSIONS = [
  'dashboard.view',

  'drivers.view',
  'drivers.create',
  'drivers.edit',
  'drivers.delete',

  'vehicles.view',
  'vehicles.create',
  'vehicles.edit',
  'vehicles.delete',

  'handover.view',
  'handover.create',
  'handover.delete',

  'attendance.view',

  'payroll.view',
  'payroll.generate',
  'payroll.finalize',
  'payroll.delete',

  'advances.view',
  'advances.create',
  'advances.edit',
  'advances.delete',

  'fines.view',
  'fines.create',
  'fines.edit',
  'fines.delete',

  'leaves.view',
  'leaves.create',
  'leaves.edit',
  'leaves.delete',

  'documents.view',
  'documents.create',
  'documents.edit',
  'documents.delete',

  'transfers.view',
  'transfers.create',

  'history.view',
  'reports.view',

  'settings.view',
  'settings.edit',

  'users.view',
  'users.create',
  'users.edit',
  'users.delete',

  'backup.run',
  'backup.restore',

  'audit.view'
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const VIEW_ONLY: Permission[] = PERMISSIONS.filter((p) => p.endsWith('.view')) as Permission[];

const HR_PERMISSIONS: Permission[] = [
  'dashboard.view',
  'drivers.view',
  'drivers.create',
  'drivers.edit',
  'drivers.delete',
  'documents.view',
  'documents.create',
  'documents.edit',
  'documents.delete',
  'leaves.view',
  'leaves.create',
  'leaves.edit',
  'leaves.delete',
  'transfers.view',
  'transfers.create',
  'attendance.view',
  'vehicles.view',
  'handover.view',
  'advances.view',
  'fines.view',
  'payroll.view',
  'history.view',
  'reports.view',
  'settings.view'
];

const ACCOUNTS_PERMISSIONS: Permission[] = [
  'dashboard.view',
  'drivers.view',
  'vehicles.view',
  'attendance.view',
  'payroll.view',
  'payroll.generate',
  'payroll.finalize',
  'payroll.delete',
  'advances.view',
  'advances.create',
  'advances.edit',
  'advances.delete',
  'fines.view',
  'fines.create',
  'fines.edit',
  'fines.delete',
  'leaves.view',
  'documents.view',
  'transfers.view',
  'history.view',
  'reports.view',
  'settings.view',
  'backup.run'
];

const OPERATIONS_PERMISSIONS: Permission[] = [
  'dashboard.view',
  'drivers.view',
  'vehicles.view',
  'vehicles.create',
  'vehicles.edit',
  'vehicles.delete',
  'handover.view',
  'handover.create',
  'handover.delete',
  'attendance.view',
  'documents.view',
  'leaves.view',
  'transfers.view',
  'transfers.create',
  'history.view',
  'reports.view',
  'settings.view'
];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  ADMIN: [...PERMISSIONS],
  HR: HR_PERMISSIONS,
  ACCOUNTS: ACCOUNTS_PERMISSIONS,
  OPERATIONS: OPERATIONS_PERMISSIONS,
  READONLY: VIEW_ONLY
};

/**
 * Resolves the effective permission set for a user: the role defaults plus
 * explicit per-user grants, minus explicit per-user revocations.
 */
export function resolvePermissions(
  role: Role,
  overrides: { permission: string; allowed: number | boolean }[] = []
): Permission[] {
  const set = new Set<string>(ROLE_PERMISSIONS[role] ?? []);
  for (const override of overrides) {
    const allowed = override.allowed === true || override.allowed === 1;
    if (allowed) set.add(override.permission);
    else set.delete(override.permission);
  }
  return PERMISSIONS.filter((p) => set.has(p));
}

export function hasPermission(permissions: string[] | undefined, required: Permission): boolean {
  if (!permissions) return false;
  return permissions.includes(required);
}

/** Groups permissions by module for rendering the permission matrix in Settings. */
export function groupPermissions(): Record<string, Permission[]> {
  const grouped: Record<string, Permission[]> = {};
  for (const permission of PERMISSIONS) {
    const [module] = permission.split('.');
    grouped[module] = grouped[module] ?? [];
    grouped[module].push(permission);
  }
  return grouped;
}
