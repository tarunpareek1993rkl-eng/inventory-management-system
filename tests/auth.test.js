const test = require('node:test');
const assert = require('node:assert/strict');
const { freshEnvironment } = require('./helpers');

const env = freshEnvironment('auth');
const { authService } = require('../.tmp-test/main/services/auth.service');
const { userService } = require('../.tmp-test/main/services/user.service');
const { resolvePermissions } = require('../.tmp-test/shared/permissions');

test.after(() => env.cleanup());

test('database initialises with schema and default administrator', () => {
  assert.equal(env.status.schema_version >= 1, true);
  const users = userService.list();
  assert.equal(users.length, 1);
  assert.equal(users[0].username, 'admin');
  assert.equal(users[0].must_change_password, 1);
});

test('login rejects a wrong password and accepts the right one', () => {
  assert.throws(() => authService.login('admin', 'wrong-password'), /Invalid username or password/);
  const session = authService.login('admin', 'Admin@123');
  assert.equal(session.user.username, 'admin');
  assert.equal(session.permissions.includes('payroll.generate'), true);
});

test('password change is enforced to be different and strong', () => {
  const actor = authService.actor();
  assert.throws(() => authService.changePassword(actor, 'Admin@123', 'weak'), /at least 8 characters/);
  assert.throws(() => authService.changePassword(actor, 'Admin@123', 'Admin@123'), /must be different/);
  authService.changePassword(actor, 'Admin@123', 'Str0ngPass1');
  const session = authService.login('admin', 'Str0ngPass1');
  assert.equal(session.user.must_change_password, 0);
});

test('account locks after five failed attempts', () => {
  const user = userService.create(authService.actor(), {
    username: 'lockme',
    full_name: 'Lock Test',
    password: 'Password1',
    role: 'HR'
  });
  assert.equal(user.role, 'HR');
  for (let attempt = 0; attempt < 4; attempt += 1) {
    assert.throws(() => authService.login('lockme', 'nope'), /Invalid username or password/);
  }
  assert.throws(() => authService.login('lockme', 'nope'), /locked for 15 minutes/);
  assert.throws(() => authService.login('lockme', 'Password1'), /Account locked/);
  userService.unlock({ id: 1, username: 'admin', role: 'ADMIN' }, user.id);
  const session = authService.login('lockme', 'Password1');
  assert.equal(session.user.username, 'lockme');
});

test('forgot password uses the security question', () => {
  const admin = authService.login('admin', 'Str0ngPass1');
  assert.equal(admin.user.role, 'ADMIN');
  authService.setSecurityQuestion(authService.actor(), 'City of birth?', '  Bhubaneswar ');

  const question = authService.getSecurityQuestion('admin');
  assert.equal(question.question, 'City of birth?');
  assert.throws(() => authService.resetPasswordWithAnswer('admin', 'Cuttack', 'NewPass123'), /incorrect/);
  authService.resetPasswordWithAnswer('admin', 'bhubaneswar', 'NewPass123');
  const session = authService.login('admin', 'NewPass123');
  assert.equal(session.user.username, 'admin');
});

test('role permissions resolve with per-user overrides', () => {
  const hr = resolvePermissions('HR');
  assert.equal(hr.includes('drivers.create'), true);
  assert.equal(hr.includes('payroll.generate'), false);

  const readOnly = resolvePermissions('READONLY');
  assert.equal(readOnly.every((permission) => permission.endsWith('.view')), true);

  const withOverride = resolvePermissions('READONLY', [{ permission: 'drivers.create', allowed: 1 }]);
  assert.equal(withOverride.includes('drivers.create'), true);

  const revoked = resolvePermissions('ADMIN', [{ permission: 'users.delete', allowed: 0 }]);
  assert.equal(revoked.includes('users.delete'), false);
});

test('the last administrator cannot be demoted or deleted', () => {
  const actor = authService.actor();
  const extra = userService.create(actor, {
    username: 'accounts1',
    full_name: 'Accounts User',
    password: 'Password1',
    role: 'ACCOUNTS'
  });
  assert.throws(() => userService.update(actor, 1, { role: 'HR' }), /at least one active administrator/i);
  assert.throws(() => userService.remove(actor, 1), /cannot delete the account you are signed in with/i);
  userService.remove(actor, extra.id);
  assert.equal(userService.list().some((user) => user.username === 'accounts1'), false);
});
