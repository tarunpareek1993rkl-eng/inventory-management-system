const test = require('node:test');
const assert = require('node:assert/strict');
const { freshEnvironment, ADMIN } = require('./helpers');

/**
 * Covers the read-only aggregation surface: dashboard cards, charts, expiry
 * alerts, global search and the audit trail. These queries assemble their WHERE
 * clauses conditionally, so they are exercised both with and without a branch
 * filter - binding a parameter a statement does not use is an error in SQLite.
 */

const env = freshEnvironment('dashboard');
const { branchService } = require('../.tmp-test/main/services/settings.service');
const { driverService } = require('../.tmp-test/main/services/driver.service');
const { vehicleService } = require('../.tmp-test/main/services/vehicle.service');
const { handoverService } = require('../.tmp-test/main/services/handover.service');
const { documentService } = require('../.tmp-test/main/services/document.service');
const { dashboardService } = require('../.tmp-test/main/services/dashboard.service');
const { searchService } = require('../.tmp-test/main/services/history.service');
const { historyService } = require('../.tmp-test/main/services/history.service');
const { auditService } = require('../.tmp-test/main/services/audit.service');
const { advanceService } = require('../.tmp-test/main/services/advance.service');
const { fineService } = require('../.tmp-test/main/services/fine.service');

test.after(() => env.cleanup());

const branch = branchService.create(ADMIN, { code: 'CTC', name: 'Cuttack Depot' });

const driver = driverService.create(ADMIN, {
  name: 'Ramesh Kumar',
  mobile: '9861012345',
  branch_id: branch.id,
  monthly_salary: 30000,
  licence_no: 'OD1420190001234',
  licence_expiry: new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10),
  joining_date: '2025-01-01'
});

const idleDriver = driverService.create(ADMIN, {
  name: 'Suresh Sahoo',
  mobile: '9861098765',
  branch_id: branch.id,
  monthly_salary: 27000,
  joining_date: '2025-01-01'
});

const vehicle = vehicleService.create(ADMIN, {
  vehicle_no: 'OR14AB4587',
  vehicle_type: 'TRUCK',
  branch_id: branch.id,
  insurance_expiry: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
  fitness_expiry: new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10)
});

vehicleService.create(ADMIN, { vehicle_no: 'OR14CD4588', vehicle_type: 'TRAILER', branch_id: branch.id });

handoverService.create(ADMIN, {
  vehicle_id: vehicle.id,
  new_driver_id: driver.id,
  txn_date: '2025-06-01',
  takeover_date: '2025-06-01'
});

advanceService.create(ADMIN, { driver_id: driver.id, amount: 8000, advance_date: '2025-06-05' });
fineService.create(ADMIN, { driver_id: idleDriver.id, amount: 600, reason: 'Late delivery', fine_date: '2025-06-08' });

test('dashboard statistics work with and without a branch filter', () => {
  for (const filter of [null, branch.id]) {
    const stats = dashboardService.stats(filter);
    assert.equal(stats.total_drivers, 2);
    assert.equal(stats.active_drivers, 2);
    assert.equal(stats.vehicles_running, 1);
    assert.equal(stats.vehicles_without_driver, 1);
    assert.equal(stats.drivers_without_vehicle, 1);
    assert.equal(stats.total_advance, 8000);
    assert.equal(stats.total_fine, 600);
    assert.equal(stats.monthly_salary > 0, true);
  }
});

test('dashboard charts return series for every panel', () => {
  for (const filter of [null, branch.id]) {
    const charts = dashboardService.charts(filter);
    assert.equal(charts.salary_trend.labels.length, 12);
    assert.equal(charts.attendance_trend.labels.length, 6);
    assert.deepEqual(charts.vehicle_allocation.values, [1, 1]);
    assert.equal(charts.branch_statistics.labels.includes('Cuttack Depot'), true);
    assert.equal(charts.vehicle_utilization.labels.length, 2);
    assert.equal(Array.isArray(charts.driver_transfers.values), true);
  }
});

test('expiry alerts cover driver documents, licences and vehicle papers', () => {
  documentService.create(ADMIN, {
    driver_id: driver.id,
    doc_type: 'MEDICAL',
    doc_number: 'MED-1',
    expiry_date: new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10)
  });

  for (const filter of [null, branch.id]) {
    const alerts = documentService.expiryAlerts(45, filter);
    const kinds = new Set(alerts.map((alert) => alert.kind));
    assert.equal(kinds.has('DRIVER_LICENCE'), true);
    assert.equal(kinds.has('DRIVER_DOCUMENT'), true);
    assert.equal(kinds.has('VEHICLE'), true);
    // Sorted by urgency: the expired fitness certificate comes first.
    assert.equal(alerts[0].days_to_expiry < 0, true);
    assert.equal(alerts[0].doc_type, 'FITNESS');
  }

  const counts = documentService.countsExpiring(45);
  assert.equal(counts.driver_documents >= 2, true);
  assert.equal(counts.vehicle_documents >= 2, true);
  assert.equal(dashboardService.alerts(null).length > 0, true);
});

test('missing document checklist lists the gaps', () => {
  const missing = documentService.missing(branch.id);
  const ramesh = missing.find((row) => row.name === 'Ramesh Kumar');
  assert.equal(ramesh.missing.includes('Aadhaar'), true);
  assert.equal(ramesh.missing.includes('Medical'), false);
});

test('global search finds drivers and vehicles by any identifier', () => {
  assert.equal(searchService.global('Ramesh')[0].type, 'DRIVER');
  assert.equal(searchService.global('9861012345')[0].title.includes('Ramesh'), true);
  assert.equal(searchService.global('OD14201900')[0].title.includes('Ramesh'), true);
  assert.equal(searchService.global('DRV00001')[0].extra, 'Vehicle: OR14AB4587');
  assert.equal(searchService.global('OR14AB4587')[0].type, 'VEHICLE');
  assert.equal(searchService.global('a').length, 0, 'a single character does not search');
});

test('history bundles everything recorded against a driver and a vehicle', () => {
  const driverHistory = historyService.driver(driver.id);
  assert.equal(driverHistory.driver.driver_code, 'DRV00001');
  assert.equal(driverHistory.allocations.length, 1);
  assert.equal(driverHistory.handovers.length, 1);
  assert.equal(driverHistory.advances.length, 1);
  assert.equal(driverHistory.documents.length, 1);

  const vehicleHistory = historyService.vehicle(vehicle.id);
  assert.equal(vehicleHistory.vehicle.vehicle_no, 'OR14AB4587');
  assert.equal(vehicleHistory.allocations[0].driver_name, 'Ramesh Kumar');
  assert.equal(vehicleHistory.handovers.length, 1);
});

test('audit log records every state change and can be filtered', () => {
  const all = auditService.list({ page_size: 0 });
  const actions = all.rows.map((row) => row.action);
  assert.equal(actions.includes('DRIVER_CREATE'), true);
  assert.equal(actions.includes('HANDOVER_CREATE'), true);
  assert.equal(actions.includes('ADVANCE_CREATE'), true);

  const filtered = auditService.list({ search: 'VEHICLE_CREATE', page_size: 0 });
  assert.equal(filtered.rows.length, 2);
  assert.equal(filtered.rows.every((row) => row.action === 'VEHICLE_CREATE'), true);
});

test('idle lists power the dashboard drill-downs', () => {
  assert.equal(dashboardService.driversWithoutVehicle(branch.id)[0].name, 'Suresh Sahoo');
  assert.equal(dashboardService.vehiclesWithoutDriver(branch.id)[0].vehicle_no, 'OR14CD4588');
  assert.equal(dashboardService.recentHandovers(5).length, 1);
});
