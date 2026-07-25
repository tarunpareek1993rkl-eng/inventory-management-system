const test = require('node:test');
const assert = require('node:assert/strict');
const { freshEnvironment, ADMIN } = require('./helpers');

const env = freshEnvironment('payroll');
const { branchService, settingsService } = require('../.tmp-test/main/services/settings.service');
const { driverService } = require('../.tmp-test/main/services/driver.service');
const { vehicleService } = require('../.tmp-test/main/services/vehicle.service');
const { handoverService } = require('../.tmp-test/main/services/handover.service');
const { advanceService } = require('../.tmp-test/main/services/advance.service');
const { fineService } = require('../.tmp-test/main/services/fine.service');
const { leaveService } = require('../.tmp-test/main/services/leave.service');
const { payrollService, computeEarnedSalary } = require('../.tmp-test/main/services/payroll.service');
const { reportService } = require('../.tmp-test/main/services/report.service');

test.after(() => env.cleanup());

const branch = branchService.create(ADMIN, { code: 'HO2', name: 'Main Depot' });

const driver = driverService.create(ADMIN, {
  name: 'Ramesh Kumar',
  mobile: '9000000001',
  branch_id: branch.id,
  monthly_salary: 30000,
  per_day_salary: 1000,
  joining_date: '2024-06-01',
  status: 'ACTIVE'
});

const vehicle = vehicleService.create(ADMIN, {
  vehicle_no: 'OR14AB4587',
  vehicle_type: 'TRUCK',
  branch_id: branch.id
});

handoverService.create(ADMIN, {
  vehicle_id: vehicle.id,
  new_driver_id: driver.id,
  txn_date: '2025-01-01',
  takeover_date: '2025-01-01'
});

function rules(overrides = {}) {
  return {
    salary_basis: 'MONTHLY_FIXED',
    paid_weekly_off: 1,
    weekly_off_day: 0,
    treat_unassigned_as_absent: 0,
    half_day_factor: 0.5,
    round_net_salary: 1,
    auto_deduct_advance: 1,
    auto_deduct_fine: 1,
    max_advance_percent: 50,
    ...overrides
  };
}

const stats = {
  driver_id: 1,
  service_days: 31,
  vehicle_days: 20,
  paid_leave_days: 1,
  unpaid_leave_days: 3,
  leave_days: 4,
  absent_days: 7,
  blank_days: 7,
  weekly_off_days: 4
};

test('salary maths follows the configured basis', () => {
  const fixed = computeEarnedSalary(rules(), { monthly_salary: 30000, per_day_salary: 1000 }, stats, 31);
  assert.equal(fixed.unpaid_days, 3);
  assert.equal(fixed.payable_days, 28);
  assert.equal(fixed.earned, 27096.77);

  const perDay = computeEarnedSalary(
    rules({ salary_basis: 'PER_DAY' }),
    { monthly_salary: 30000, per_day_salary: 1000 },
    stats,
    31
  );
  assert.equal(perDay.earned, 28000);

  const vehicleDays = computeEarnedSalary(
    rules({ salary_basis: 'VEHICLE_DAYS' }),
    { monthly_salary: 30000, per_day_salary: 1000 },
    stats,
    31
  );
  // 20 vehicle days + 1 paid leave + 4 paid weekly offs
  assert.equal(vehicleDays.earned, 25000);

  const absentCounted = computeEarnedSalary(
    rules({ treat_unassigned_as_absent: 1 }),
    { monthly_salary: 30000, per_day_salary: 1000 },
    stats,
    31
  );
  assert.equal(absentCounted.unpaid_days, 10);
  assert.equal(absentCounted.payable_days, 21);
});

test('advance is capped by the salary rule', () => {
  assert.throws(
    () => advanceService.create(ADMIN, { driver_id: driver.id, amount: 20000, advance_date: '2025-01-05' }),
    /Advance limit exceeded/
  );
  const advance = advanceService.create(ADMIN, {
    driver_id: driver.id,
    amount: 10000,
    advance_date: '2025-01-05',
    recovery_type: 'INSTALLMENT',
    installment_amount: 4000
  });
  assert.equal(advance.balance, 10000);
  assert.equal(advance.status, 'OPEN');
});

test('payroll generation deducts advance instalment and pending fines', () => {
  fineService.create(ADMIN, {
    driver_id: driver.id,
    amount: 500,
    reason: 'Overloading challan',
    fine_date: '2025-01-10'
  });

  const { run } = payrollService.generate(ADMIN, { year: 2025, month: 1, branch_id: branch.id });
  assert.equal(run.status, 'DRAFT');
  assert.equal(run.total_drivers, 1);

  const items = payrollService.items(run.id, {}).rows;
  assert.equal(items.length, 1);
  const item = items[0];

  assert.equal(item.month_days, 31);
  assert.equal(item.vehicle_days, 31);
  assert.equal(item.working_days, 31);
  assert.equal(item.salary_earned, 30000);
  assert.equal(item.advance_deduction, 4000);
  assert.equal(item.fine_deduction, 500);
  assert.equal(item.net_salary, 25500);
  assert.equal(run.total_net, 25500);

  const advance = advanceService.openFor(driver.id)[0];
  assert.equal(advance.recovered_amount, 4000);
  assert.equal(advance.balance, 6000);
  assert.equal(advance.status, 'OPEN');

  const fine = fineService.get(1);
  assert.equal(fine.status, 'RECOVERED');
  assert.equal(fine.recovered_amount, 500);
});

test('regenerating a draft reverses the previous recoveries exactly once', () => {
  const before = advanceService.openFor(driver.id)[0];
  assert.equal(before.recovered_amount, 4000);

  assert.throws(
    () => payrollService.generate(ADMIN, { year: 2025, month: 1, branch_id: branch.id }),
    /draft payroll already exists/
  );

  const { run } = payrollService.generate(ADMIN, {
    year: 2025,
    month: 1,
    branch_id: branch.id,
    regenerate: true
  });

  const advance = advanceService.openFor(driver.id)[0];
  assert.equal(advance.recovered_amount, 4000);
  assert.equal(advance.balance, 6000);

  const fine = fineService.get(1);
  assert.equal(fine.recovered_amount, 500);
  assert.equal(fine.status, 'RECOVERED');

  const items = payrollService.items(run.id, {}).rows;
  assert.equal(items.length, 1);
  assert.equal(items[0].net_salary, 25500);
});

test('unpaid leave reduces the payable days in the generated register', () => {
  leaveService.create(ADMIN, {
    driver_id: driver.id,
    leave_type: 'UNPAID',
    from_date: '2025-01-20',
    to_date: '2025-01-22'
  });

  const { run } = payrollService.generate(ADMIN, {
    year: 2025,
    month: 1,
    branch_id: branch.id,
    regenerate: true
  });
  const item = payrollService.items(run.id, {}).rows[0];

  assert.equal(item.unpaid_leave_days, 3);
  assert.equal(item.working_days, 28);
  assert.equal(item.salary_earned, 27096.77);
  assert.equal(item.advance_deduction, 4000);
  assert.equal(item.fine_deduction, 500);
  assert.equal(item.net_salary, Math.round(27096.77 - 4500));
});

test('the salary slip carries the deduction detail', () => {
  const run = payrollService.findRun(2025, 1, branch.id);
  const slip = payrollService.slip(run.id, driver.id);

  assert.equal(slip.period_label, 'January 2025');
  assert.equal(slip.driver.driver_code, 'DRV00001');
  assert.equal(slip.advances.length, 1);
  assert.equal(slip.advances[0].amount, 4000);
  assert.equal(slip.fines.length, 1);
  assert.equal(slip.fines[0].reason, 'Overloading challan');
  assert.equal(slip.vehicles[0].vehicle_no, 'OR14AB4587');
  assert.equal(slip.vehicles[0].days, 31);
});

test('finalised payroll is frozen until it is re-opened', () => {
  const run = payrollService.findRun(2025, 1, branch.id);
  payrollService.finalize(ADMIN, run.id);

  assert.throws(
    () => payrollService.generate(ADMIN, { year: 2025, month: 1, branch_id: branch.id, regenerate: true }),
    /already finalized/i
  );
  assert.throws(() => payrollService.remove(ADMIN, run.id), /cannot be deleted/);

  const handover = handoverService.forVehicle(vehicle.id)[0];
  assert.throws(() => handoverService.remove(ADMIN, handover.id), /already finalised/);

  payrollService.markPaid(ADMIN, run.id);
  assert.equal(payrollService.getRun(run.id).status, 'PAID');

  payrollService.reopen(ADMIN, run.id);
  assert.equal(payrollService.getRun(run.id).status, 'DRAFT');
});

test('deleting a draft run returns advances and fines to their previous state', () => {
  const run = payrollService.findRun(2025, 1, branch.id);
  payrollService.remove(ADMIN, run.id);

  const advance = advanceService.openFor(driver.id)[0];
  assert.equal(advance.recovered_amount, 0);
  assert.equal(advance.balance, 10000);

  const fine = fineService.get(1);
  assert.equal(fine.status, 'PENDING');
  assert.equal(fine.recovered_amount, 0);
  assert.equal(payrollService.findRun(2025, 1, branch.id), undefined);
});

test('a future period is refused and manual advance recovery works', () => {
  const nextYear = new Date().getFullYear() + 1;
  assert.throws(() => payrollService.generate(ADMIN, { year: nextYear, month: 1 }), /up to the current month/);

  const advance = advanceService.openFor(driver.id)[0];
  advanceService.addRecovery(ADMIN, advance.id, 6000, '2025-02-01');
  const updated = advanceService.get(advance.id);
  assert.equal(updated.recovered_amount, 6000);
  assert.equal(updated.balance, 4000);

  assert.throws(() => advanceService.addRecovery(ADMIN, advance.id, 9000), /more than the outstanding balance/);
  advanceService.addRecovery(ADMIN, advance.id, 4000, '2025-03-01');
  assert.equal(advanceService.get(advance.id).status, 'CLOSED');
});

test('reports produce columns, rows and totals', () => {
  payrollService.generate(ADMIN, { year: 2025, month: 1, branch_id: branch.id });

  const salary = reportService.run({ key: 'salary_register', year: 2025, month: 1, branch_id: branch.id });
  assert.equal(salary.title, 'Salary Register');
  assert.equal(salary.rows.length, 1);
  assert.equal(typeof salary.totals.net_salary, 'number');

  const attendance = reportService.run({ key: 'attendance_register', year: 2025, month: 1 });
  assert.equal(attendance.columns.length, 3 + 31 + 2);
  assert.equal(attendance.rows[0].d1, 'OR14AB4587');

  const register = reportService.run({ key: 'driver_register' });
  assert.equal(register.rows.length >= 1, true);

  const allocation = reportService.run({
    key: 'vehicle_allocation',
    from_date: '2025-01-01',
    to_date: '2025-01-31'
  });
  assert.equal(allocation.rows[0].vehicle_no, 'OR14AB4587');
  assert.equal(allocation.totals.days, 31);

  const fines = reportService.run({ key: 'fine_report', from_date: '2025-01-01', to_date: '2025-12-31' });
  assert.equal(fines.totals.amount, 500);
});

test('settings changes flow into the payroll calculation', () => {
  settingsService.save(ADMIN, {
    salary: {
      salary_basis: 'PER_DAY',
      paid_weekly_off: 1,
      weekly_off_day: 0,
      treat_unassigned_as_absent: 0,
      half_day_factor: 0.5,
      round_net_salary: 1,
      auto_deduct_advance: 0,
      auto_deduct_fine: 0,
      max_advance_percent: 50
    }
  });

  const { run } = payrollService.generate(ADMIN, {
    year: 2025,
    month: 1,
    branch_id: branch.id,
    regenerate: true
  });
  const item = payrollService.items(run.id, {}).rows[0];

  assert.equal(item.working_days, 28);
  assert.equal(item.salary_earned, 28000);
  assert.equal(item.advance_deduction, 0);
  assert.equal(item.fine_deduction, 0);
  assert.equal(item.net_salary, 28000);
});
