/**
 * Application-wide constants shared by the main process, the preload bridge and
 * the renderer. Keeping them in one place guarantees that validation performed
 * in the database layer and the option lists rendered in the UI cannot drift.
 */

export const APP_NAME = 'Driver Payroll & Fleet Management ERP';
export const APP_SHORT_NAME = 'Driver Payroll ERP';
export const SCHEMA_VERSION = 1;

export const ROLES = ['ADMIN', 'HR', 'ACCOUNTS', 'OPERATIONS', 'READONLY'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Administrator',
  HR: 'HR',
  ACCOUNTS: 'Accounts',
  OPERATIONS: 'Operations',
  READONLY: 'Read Only'
};

export const DRIVER_STATUSES = ['ACTIVE', 'INACTIVE', 'SUSPENDED', 'RESIGNED', 'TERMINATED'] as const;
export type DriverStatus = (typeof DRIVER_STATUSES)[number];

export const VEHICLE_STATUSES = ['RUNNING', 'IDLE', 'WORKSHOP', 'SOLD', 'OFF_ROAD'] as const;
export type VehicleStatus = (typeof VEHICLE_STATUSES)[number];

export const VEHICLE_TYPES = [
  'TRUCK',
  'TRAILER',
  'CONTAINER',
  'TIPPER',
  'TANKER',
  'LCV',
  'HCV',
  'PICKUP',
  'CAR',
  'BUS',
  'OTHER'
] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];

export const DRIVER_CATEGORIES = ['HEAVY', 'LIGHT', 'TRAILER', 'TANKER', 'CONTAINER', 'HELPER', 'TRAINEE'] as const;
export type DriverCategory = (typeof DRIVER_CATEGORIES)[number];

export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;

export const LEAVE_TYPES = ['PAID', 'UNPAID', 'MEDICAL', 'EMERGENCY', 'HALF_DAY'] as const;
export type LeaveType = (typeof LEAVE_TYPES)[number];

export const LEAVE_TYPE_LABELS: Record<LeaveType, string> = {
  PAID: 'Paid Leave',
  UNPAID: 'Unpaid Leave',
  MEDICAL: 'Medical Leave',
  EMERGENCY: 'Emergency Leave',
  HALF_DAY: 'Half Day'
};

export const LEAVE_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];

export const RECOVERY_TYPES = ['FULL', 'INSTALLMENT'] as const;
export type RecoveryType = (typeof RECOVERY_TYPES)[number];

export const ADVANCE_STATUSES = ['OPEN', 'CLOSED', 'CANCELLED'] as const;
export type AdvanceStatus = (typeof ADVANCE_STATUSES)[number];

export const FINE_STATUSES = ['PENDING', 'RECOVERED', 'WAIVED'] as const;
export type FineStatus = (typeof FINE_STATUSES)[number];

export const PAYROLL_STATUSES = ['DRAFT', 'FINALIZED', 'PAID'] as const;
export type PayrollStatus = (typeof PAYROLL_STATUSES)[number];

export const DOCUMENT_TYPES = [
  'DRIVING_LICENCE',
  'AADHAAR',
  'PAN',
  'MEDICAL',
  'POLICE_VERIFICATION',
  'BANK_PASSBOOK',
  'OTHER'
] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  DRIVING_LICENCE: 'Driving Licence',
  AADHAAR: 'Aadhaar',
  PAN: 'PAN',
  MEDICAL: 'Medical Certificate',
  POLICE_VERIFICATION: 'Police Verification',
  BANK_PASSBOOK: 'Bank Passbook',
  OTHER: 'Other'
};

/** How the earned salary of a driver is computed for a payroll month. */
export const SALARY_BASIS = ['MONTHLY_FIXED', 'PER_DAY', 'VEHICLE_DAYS'] as const;
export type SalaryBasis = (typeof SALARY_BASIS)[number];

export const SALARY_BASIS_LABELS: Record<SalaryBasis, string> = {
  MONTHLY_FIXED: 'Monthly fixed salary (deduct unpaid days)',
  PER_DAY: 'Per day rate x payable days',
  VEHICLE_DAYS: 'Per day rate x vehicle assigned days'
};

export const HANDOVER_REASONS = [
  'NEW_ALLOCATION',
  'DRIVER_CHANGE',
  'VEHICLE_CHANGE',
  'LEAVE',
  'BREAKDOWN',
  'WORKSHOP',
  'TRANSFER',
  'RESIGNATION',
  'OTHER'
] as const;
export type HandoverReason = (typeof HANDOVER_REASONS)[number];

/** Documents that expire and therefore raise alerts on the dashboard. */
export const EXPIRY_ALERT_DAYS = 30;

export const DATE_FORMAT = 'dd-MM-yyyy';

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];
