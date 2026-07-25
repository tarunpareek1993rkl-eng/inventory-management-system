import type {
  AdvanceStatus,
  DocumentType,
  DriverStatus,
  FineStatus,
  HandoverReason,
  LeaveStatus,
  LeaveType,
  PayrollStatus,
  RecoveryType,
  Role,
  SalaryBasis,
  VehicleStatus
} from './constants';
import type { Permission } from './permissions';

/**
 * Row shapes returned by the data layer. Column names are kept identical to the
 * SQLite schema (snake_case) so that a row can travel from SQL to the grid
 * without a mapping step that could silently drop a field.
 */

export interface AppUser {
  id: number;
  username: string;
  full_name: string;
  role: Role;
  email: string | null;
  is_active: number;
  must_change_password: number;
  security_question: string | null;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Session {
  user: AppUser;
  permissions: Permission[];
}

export interface Branch {
  id: number;
  code: string;
  name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  phone: string | null;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface Driver {
  id: number;
  driver_code: string;
  name: string;
  father_name: string | null;
  dob: string | null;
  mobile: string;
  alternate_mobile: string | null;
  emergency_contact: string | null;
  aadhaar_no: string | null;
  pan_no: string | null;
  licence_no: string | null;
  licence_expiry: string | null;
  joining_date: string | null;
  leaving_date: string | null;
  branch_id: number | null;
  department: string | null;
  category: string | null;
  blood_group: string | null;
  address: string | null;
  photo_path: string | null;
  monthly_salary: number;
  per_day_salary: number;
  status: DriverStatus;
  remarks: string | null;
  created_at: string;
  updated_at: string;
}

export interface DriverRow extends Driver {
  branch_name: string | null;
  current_vehicle: string | null;
}

export interface Vehicle {
  id: number;
  vehicle_no: string;
  vehicle_type: string;
  model: string | null;
  owner_name: string | null;
  engine_no: string | null;
  chassis_no: string | null;
  insurance_expiry: string | null;
  fitness_expiry: string | null;
  permit_expiry: string | null;
  puc_expiry: string | null;
  branch_id: number | null;
  current_driver_id: number | null;
  current_driver_since: string | null;
  status: VehicleStatus;
  remarks: string | null;
  created_at: string;
  updated_at: string;
}

export interface VehicleRow extends Vehicle {
  branch_name: string | null;
  current_driver_name: string | null;
  current_driver_code: string | null;
}

/** One handover/takeover transaction: vehicle moves from old driver to new driver. */
export interface Handover {
  id: number;
  txn_no: string;
  txn_date: string;
  txn_time: string;
  vehicle_id: number;
  old_driver_id: number | null;
  new_driver_id: number | null;
  handover_date: string | null;
  takeover_date: string | null;
  branch_id: number | null;
  reason: HandoverReason | string;
  remarks: string | null;
  created_by: number | null;
  created_at: string;
}

export interface HandoverRow extends Handover {
  vehicle_no: string;
  old_driver_name: string | null;
  new_driver_name: string | null;
  old_driver_code: string | null;
  new_driver_code: string | null;
  branch_name: string | null;
  created_by_name: string | null;
}

/** Closed/open period during which a driver held a vehicle. Drives attendance. */
export interface Allocation {
  id: number;
  vehicle_id: number;
  driver_id: number;
  from_date: string;
  to_date: string | null;
  branch_id: number | null;
  handover_id: number | null;
  close_handover_id: number | null;
  created_at: string;
}

export interface AllocationRow extends Allocation {
  vehicle_no: string;
  driver_name: string;
  driver_code: string;
  branch_name: string | null;
  days: number;
}

export interface Advance {
  id: number;
  advance_no: string;
  advance_date: string;
  driver_id: number;
  amount: number;
  recovery_type: RecoveryType;
  installment_amount: number;
  recovered_amount: number;
  balance: number;
  status: AdvanceStatus;
  remarks: string | null;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface AdvanceRow extends Advance {
  driver_name: string;
  driver_code: string;
  branch_name: string | null;
}

export interface Fine {
  id: number;
  fine_no: string;
  fine_date: string;
  driver_id: number;
  reason: string;
  amount: number;
  recovered_amount: number;
  status: FineStatus;
  vehicle_id: number | null;
  remarks: string | null;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface FineRow extends Fine {
  driver_name: string;
  driver_code: string;
  vehicle_no: string | null;
  branch_name: string | null;
}

export interface Leave {
  id: number;
  driver_id: number;
  leave_type: LeaveType;
  from_date: string;
  to_date: string;
  days: number;
  reason: string | null;
  status: LeaveStatus;
  approved_by: number | null;
  approved_at: string | null;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface LeaveRow extends Leave {
  driver_name: string;
  driver_code: string;
  branch_name: string | null;
  approved_by_name: string | null;
}

export interface DriverDocument {
  id: number;
  driver_id: number;
  doc_type: DocumentType;
  doc_number: string | null;
  issue_date: string | null;
  expiry_date: string | null;
  file_path: string | null;
  remarks: string | null;
  created_at: string;
  updated_at: string;
}

export interface DriverDocumentRow extends DriverDocument {
  driver_name: string;
  driver_code: string;
  branch_name: string | null;
  days_to_expiry: number | null;
}

export interface DriverTransfer {
  id: number;
  driver_id: number;
  from_branch_id: number | null;
  to_branch_id: number | null;
  transfer_date: string;
  reason: string | null;
  created_by: number | null;
  created_at: string;
}

export interface DriverTransferRow extends DriverTransfer {
  driver_name: string;
  driver_code: string;
  from_branch_name: string | null;
  to_branch_name: string | null;
}

export interface PayrollRun {
  id: number;
  period_year: number;
  period_month: number;
  branch_id: number | null;
  status: PayrollStatus;
  total_net: number;
  total_drivers: number;
  generated_by: number | null;
  generated_at: string;
  finalized_at: string | null;
  remarks: string | null;
}

export interface PayrollRunRow extends PayrollRun {
  branch_name: string | null;
  generated_by_name: string | null;
}

export interface PayrollItem {
  id: number;
  run_id: number;
  driver_id: number;
  monthly_salary: number;
  per_day_salary: number;
  month_days: number;
  working_days: number;
  vehicle_days: number;
  paid_leave_days: number;
  unpaid_leave_days: number;
  absent_days: number;
  salary_earned: number;
  other_deduction: number;
  advance_deduction: number;
  fine_deduction: number;
  net_salary: number;
  remarks: string | null;
}

export interface PayrollItemRow extends PayrollItem {
  driver_code: string;
  driver_name: string;
  branch_name: string | null;
  mobile: string;
  category: string | null;
}

export interface AttendanceCell {
  day: number;
  vehicle_no: string | null;
  leave_type: LeaveType | null;
}

export interface AttendanceRow {
  driver_id: number;
  driver_code: string;
  driver_name: string;
  branch_name: string | null;
  cells: AttendanceCell[];
  vehicle_days: number;
  leave_days: number;
  blank_days: number;
}

export interface AttendanceSheet {
  year: number;
  month: number;
  days: number;
  rows: AttendanceRow[];
}

export interface AuditLog {
  id: number;
  user_id: number | null;
  username: string | null;
  action: string;
  entity: string | null;
  entity_id: string | null;
  details: string | null;
  created_at: string;
}

export interface CompanySettings {
  company_name: string;
  company_address: string;
  company_city: string;
  company_state: string;
  company_phone: string;
  company_email: string;
  company_gstin: string;
  company_logo: string;
}

export interface SalaryRules {
  salary_basis: SalaryBasis;
  paid_weekly_off: number;
  weekly_off_day: number;
  treat_unassigned_as_absent: number;
  half_day_factor: number;
  round_net_salary: number;
  auto_deduct_advance: number;
  auto_deduct_fine: number;
  max_advance_percent: number;
}

export interface LeaveRules {
  paid_leave_per_month: number;
  medical_leave_paid: number;
  emergency_leave_paid: number;
  carry_forward: number;
}

export interface AppSettings {
  company: CompanySettings;
  salary: SalaryRules;
  leave: LeaveRules;
  backup_folder: string;
  auto_backup: number;
  auto_backup_days: number;
  theme: 'light' | 'dark';
  last_backup_at: string | null;
}

export interface DashboardStats {
  total_drivers: number;
  active_drivers: number;
  inactive_drivers: number;
  vehicles_running: number;
  vehicles_idle: number;
  drivers_without_vehicle: number;
  vehicles_without_driver: number;
  monthly_salary: number;
  total_advance: number;
  total_fine: number;
  total_vehicles: number;
  total_branches: number;
  expiring_documents: number;
  expiring_vehicle_docs: number;
}

export interface ChartSeries {
  labels: string[];
  values: number[];
}

export interface DashboardCharts {
  salary_trend: ChartSeries;
  attendance_trend: ChartSeries;
  vehicle_allocation: ChartSeries;
  driver_transfers: ChartSeries;
  branch_statistics: { labels: string[]; drivers: number[]; vehicles: number[] };
  vehicle_utilization: ChartSeries;
}

export interface ExpiryAlert {
  kind: 'DRIVER_DOCUMENT' | 'DRIVER_LICENCE' | 'VEHICLE';
  entity_id: number;
  title: string;
  subtitle: string;
  doc_type: string;
  expiry_date: string;
  days_to_expiry: number;
}

export interface SearchResultItem {
  type: 'DRIVER' | 'VEHICLE';
  id: number;
  title: string;
  subtitle: string;
  extra: string;
}

export interface ListQuery {
  search?: string;
  branch_id?: number | null;
  status?: string | null;
  category?: string | null;
  from_date?: string | null;
  to_date?: string | null;
  driver_id?: number | null;
  vehicle_id?: number | null;
  page?: number;
  page_size?: number;
  sort_by?: string;
  sort_dir?: 'asc' | 'desc';
  include_inactive?: boolean;
}

export interface Paged<T> {
  rows: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface ApiOk<T> {
  ok: true;
  data: T;
}

export interface ApiErr {
  ok: false;
  error: string;
  code: string;
}

export type ApiResult<T> = ApiOk<T> | ApiErr;

export interface LoginPayload {
  username: string;
  password: string;
}

export interface SaveFilePayload {
  defaultName: string;
  data: string;
  encoding?: 'base64' | 'utf8';
  filters?: { name: string; extensions: string[] }[];
  openAfterSave?: boolean;
}

export interface BackupInfo {
  file: string;
  path: string;
  size: number;
  created_at: string;
}

export interface DriverHistory {
  driver: DriverRow;
  allocations: AllocationRow[];
  handovers: HandoverRow[];
  transfers: DriverTransferRow[];
  advances: AdvanceRow[];
  fines: FineRow[];
  leaves: LeaveRow[];
  documents: DriverDocumentRow[];
  payroll: (PayrollItemRow & { period_year: number; period_month: number })[];
}

export interface VehicleHistory {
  vehicle: VehicleRow;
  allocations: AllocationRow[];
  handovers: HandoverRow[];
  fines: FineRow[];
}

export type ReportKey =
  | 'driver_register'
  | 'vehicle_register'
  | 'salary_register'
  | 'attendance_register'
  | 'branch_salary'
  | 'driver_history'
  | 'vehicle_history'
  | 'vehicle_allocation'
  | 'driver_transfer'
  | 'leave_report'
  | 'advance_report'
  | 'fine_report'
  | 'payroll_report';

export interface ReportColumn {
  key: string;
  title: string;
  width?: number;
  align?: 'left' | 'right' | 'center';
  type?: 'text' | 'number' | 'currency' | 'date';
}

export interface ReportResult {
  key: ReportKey;
  title: string;
  subtitle: string;
  generated_at: string;
  columns: ReportColumn[];
  rows: Record<string, unknown>[];
  totals?: Record<string, number>;
}

export interface ReportParams {
  key: ReportKey;
  branch_id?: number | null;
  driver_id?: number | null;
  vehicle_id?: number | null;
  from_date?: string | null;
  to_date?: string | null;
  year?: number;
  month?: number;
  status?: string | null;
}
