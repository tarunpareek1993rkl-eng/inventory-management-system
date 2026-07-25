const test = require('node:test');
const assert = require('node:assert/strict');
const { freshEnvironment, ADMIN } = require('./helpers');

const env = freshEnvironment('fleet');
const { branchService } = require('../.tmp-test/main/services/settings.service');
const { driverService } = require('../.tmp-test/main/services/driver.service');
const { vehicleService } = require('../.tmp-test/main/services/vehicle.service');
const { handoverService } = require('../.tmp-test/main/services/handover.service');
const { attendanceService } = require('../.tmp-test/main/services/attendance.service');
const { leaveService } = require('../.tmp-test/main/services/leave.service');

test.after(() => env.cleanup());

const branch = branchService.create(ADMIN, { code: 'BBSR', name: 'Bhubaneswar' });

function makeDriver(name, extra = {}) {
  return driverService.create(ADMIN, {
    name,
    mobile: '9876543210',
    branch_id: branch.id,
    monthly_salary: 30000,
    joining_date: '2024-01-01',
    status: 'ACTIVE',
    ...extra
  });
}

function makeVehicle(number) {
  return vehicleService.create(ADMIN, { vehicle_no: number, vehicle_type: 'TRUCK', branch_id: branch.id });
}

test('driver codes are generated in sequence and validation is enforced', () => {
  const ramesh = makeDriver('Ramesh Kumar');
  const suresh = makeDriver('Suresh Sahoo');
  assert.equal(ramesh.driver_code, 'DRV00001');
  assert.equal(suresh.driver_code, 'DRV00002');
  // Per-day salary is derived from the monthly salary when it is left blank.
  assert.equal(ramesh.per_day_salary, 1000);

  assert.throws(() => makeDriver('Bad PAN', { pan_no: 'NOTAPAN' }), /PAN must look like/);
  assert.throws(() => makeDriver('Bad Aadhaar', { aadhaar_no: '123' }), /12 digits/);
  assert.throws(() => driverService.create(ADMIN, { name: 'No Mobile' }), /Mobile number is required/);
});

test('handover assigns the vehicle, updates the master and opens an allocation', () => {
  const driver = driverService.getByCode('DRV00001');
  const vehicle = makeVehicle('OR 14 AB 4587');
  assert.equal(vehicle.vehicle_no, 'OR14AB4587');

  const handover = handoverService.create(ADMIN, {
    vehicle_id: vehicle.id,
    new_driver_id: driver.id,
    txn_date: '2025-01-01',
    takeover_date: '2025-01-01',
    reason: 'NEW_ALLOCATION'
  });

  assert.equal(handover.txn_no, 'HO000001');
  assert.equal(handover.new_driver_name, 'Ramesh Kumar');

  const updated = vehicleService.get(vehicle.id);
  assert.equal(updated.current_driver_id, driver.id);
  assert.equal(updated.current_driver_since, '2025-01-01');
  assert.equal(updated.status, 'RUNNING');

  const allocations = handoverService.allocationsForVehicle(vehicle.id);
  assert.equal(allocations.length, 1);
  assert.equal(allocations[0].to_date, null);
  assert.equal(driverService.get(driver.id).current_vehicle, 'OR14AB4587');
});

test('a second handover closes the previous allocation automatically', () => {
  const vehicle = vehicleService.getByNumber('OR14AB4587');
  const ramesh = driverService.getByCode('DRV00001');
  const suresh = driverService.getByCode('DRV00002');

  handoverService.create(ADMIN, {
    vehicle_id: vehicle.id,
    new_driver_id: suresh.id,
    txn_date: '2025-01-15',
    handover_date: '2025-01-14',
    takeover_date: '2025-01-15',
    reason: 'DRIVER_CHANGE'
  });

  const allocations = handoverService.allocationsForVehicle(vehicle.id).sort((a, b) => a.id - b.id);
  assert.equal(allocations.length, 2);
  assert.equal(allocations[0].driver_id, ramesh.id);
  assert.equal(allocations[0].to_date, '2025-01-14');
  assert.equal(allocations[1].driver_id, suresh.id);
  assert.equal(allocations[1].to_date, null);
  assert.equal(vehicleService.get(vehicle.id).current_driver_id, suresh.id);
});

test('a driver can only hold one vehicle: the older allocation is closed', () => {
  const suresh = driverService.getByCode('DRV00002');
  const second = makeVehicle('OR14CD4588');

  handoverService.create(ADMIN, {
    vehicle_id: second.id,
    new_driver_id: suresh.id,
    txn_date: '2025-01-21',
    takeover_date: '2025-01-21',
    reason: 'VEHICLE_CHANGE'
  });

  const open = handoverService
    .allocationsForDriver(suresh.id)
    .filter((allocation) => allocation.to_date === null);
  assert.equal(open.length, 1);
  assert.equal(open[0].vehicle_no, 'OR14CD4588');

  const first = vehicleService.getByNumber('OR14AB4587');
  assert.equal(first.current_driver_id, null);
  assert.equal(first.status, 'IDLE');
});

test('back-dating before the current allocation is rejected', () => {
  const vehicle = vehicleService.getByNumber('OR14CD4588');
  const ramesh = driverService.getByCode('DRV00001');
  assert.throws(
    () =>
      handoverService.create(ADMIN, {
        vehicle_id: vehicle.id,
        new_driver_id: ramesh.id,
        txn_date: '2025-01-05',
        takeover_date: '2025-01-05'
      }),
    /Choose a takeover date on or after/
  );
});

test('attendance shows vehicle numbers per day, blank when unallocated', () => {
  const sheet = attendanceService.sheet({ year: 2025, month: 1, branch_id: branch.id });
  assert.equal(sheet.days, 31);

  const ramesh = sheet.rows.find((row) => row.driver_code === 'DRV00001');
  const suresh = sheet.rows.find((row) => row.driver_code === 'DRV00002');

  // Ramesh held OR14AB4587 from the 1st to the 14th.
  assert.equal(ramesh.cells[0].vehicle_no, 'OR14AB4587');
  assert.equal(ramesh.cells[13].vehicle_no, 'OR14AB4587');
  assert.equal(ramesh.cells[14].vehicle_no, null);
  assert.equal(ramesh.vehicle_days, 14);

  // Suresh took it over on the 15th and switched vehicle on the 21st.
  assert.equal(suresh.cells[14].vehicle_no, 'OR14AB4587');
  assert.equal(suresh.cells[19].vehicle_no, 'OR14AB4587');
  assert.equal(suresh.cells[20].vehicle_no, 'OR14CD4588');
  assert.equal(suresh.cells[30].vehicle_no, 'OR14CD4588');
  assert.equal(suresh.vehicle_days, 17);
});

test('approved leave appears on the attendance sheet', () => {
  const ramesh = driverService.getByCode('DRV00001');
  leaveService.create(ADMIN, {
    driver_id: ramesh.id,
    leave_type: 'PAID',
    from_date: '2025-01-20',
    to_date: '2025-01-22',
    reason: 'Family function'
  });

  const sheet = attendanceService.sheet({ year: 2025, month: 1, driver_id: ramesh.id });
  const row = sheet.rows[0];
  assert.equal(row.cells[19].leave_type, 'PAID');
  assert.equal(row.cells[21].leave_type, 'PAID');
  assert.equal(row.leave_days, 3);

  assert.throws(
    () =>
      leaveService.create(ADMIN, {
        driver_id: ramesh.id,
        leave_type: 'UNPAID',
        from_date: '2025-01-22',
        to_date: '2025-01-23'
      }),
    /already has leave recorded/
  );
});

test('only the newest handover of a vehicle can be reversed, and it restores state', () => {
  const vehicle = vehicleService.getByNumber('OR14AB4587');
  const transactions = handoverService.forVehicle(vehicle.id).sort((a, b) => b.id - a.id);
  const newest = transactions[0];
  const older = transactions[1];

  assert.throws(() => handoverService.remove(ADMIN, older.id), /Only the most recent transaction/);

  handoverService.remove(ADMIN, newest.id);
  const restored = vehicleService.get(vehicle.id);
  assert.equal(restored.current_driver_code, 'DRV00001');
  const open = handoverService.allocationsForVehicle(vehicle.id).filter((a) => a.to_date === null);
  assert.equal(open.length, 1);
  assert.equal(open[0].driver_code, 'DRV00001');
});

test('an inactive driver releases the vehicle', () => {
  const suresh = driverService.getByCode('DRV00002');
  assert.equal(vehicleService.getByNumber('OR14CD4588').current_driver_id, suresh.id);

  driverService.update(ADMIN, suresh.id, {
    name: suresh.name,
    mobile: suresh.mobile,
    status: 'RESIGNED',
    leaving_date: '2025-02-28',
    branch_id: suresh.branch_id,
    monthly_salary: suresh.monthly_salary
  });

  assert.equal(vehicleService.getByNumber('OR14CD4588').current_driver_id, null);
  const open = handoverService.allocationsForDriver(suresh.id).filter((a) => a.to_date === null);
  assert.equal(open.length, 0);
});

test('changing the branch of a driver records a transfer', () => {
  const cuttack = branchService.create(ADMIN, { code: 'CTC', name: 'Cuttack' });
  const ramesh = driverService.getByCode('DRV00001');

  driverService.transfer(ADMIN, {
    driver_id: ramesh.id,
    to_branch_id: cuttack.id,
    transfer_date: '2025-03-01',
    reason: 'Operational requirement'
  });

  const transfers = driverService.listTransfers({ driver_id: ramesh.id }).rows;
  assert.equal(transfers.length, 1);
  assert.equal(transfers[0].to_branch_name, 'Cuttack');
  assert.equal(driverService.get(ramesh.id).branch_id, cuttack.id);
  assert.throws(
    () => driverService.transfer(ADMIN, { driver_id: ramesh.id, to_branch_id: cuttack.id }),
    /already in this branch/
  );
});
