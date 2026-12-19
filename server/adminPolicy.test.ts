import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ADMIN_PASSWORD_LOCKED_MESSAGE,
  canChangeAdminPassword,
  canSetupAdmin,
  getAdminLockStatus,
  isAdminConfiguredViaEnv,
} from './adminPolicy';

test('isAdminConfiguredViaEnv checks non-empty ADMIN_PASSCODE only', () => {
  assert.equal(isAdminConfiguredViaEnv({}), false);
  assert.equal(isAdminConfiguredViaEnv({ ADMIN_PASSCODE: '   ' }), false);
  assert.equal(isAdminConfiguredViaEnv({ ADMIN_PASSCODE: 'strong-secret' }), true);
});

test('getAdminLockStatus locks permanently when env or database claim is present', () => {
  assert.deepEqual(getAdminLockStatus({ configuredViaEnv: false, claimed: false }), {
    configuredViaEnv: false,
    claimed: false,
    passwordLocked: false,
    lockSource: 'unlocked',
  });

  assert.deepEqual(getAdminLockStatus({ configuredViaEnv: false, claimed: true }), {
    configuredViaEnv: false,
    claimed: true,
    passwordLocked: true,
    lockSource: 'database',
  });

  assert.deepEqual(getAdminLockStatus({ configuredViaEnv: true, claimed: false }), {
    configuredViaEnv: true,
    claimed: false,
    passwordLocked: true,
    lockSource: 'env',
  });

  assert.deepEqual(getAdminLockStatus({ configuredViaEnv: true, claimed: true }), {
    configuredViaEnv: true,
    claimed: true,
    passwordLocked: true,
    lockSource: 'env',
  });
});

test('canSetupAdmin only allows one-time initial claim when unlocked', () => {
  assert.equal(canSetupAdmin({ configuredViaEnv: false, claimed: false }), true);
  assert.equal(canSetupAdmin({ configuredViaEnv: false, claimed: true }), false);
  assert.equal(canSetupAdmin({ configuredViaEnv: true, claimed: false }), false);
  assert.equal(canSetupAdmin({ configuredViaEnv: true, claimed: true }), false);
});

test('canChangeAdminPassword always denies password changes', () => {
  assert.equal(canChangeAdminPassword(), false);
  assert.match(ADMIN_PASSWORD_LOCKED_MESSAGE, /permanently locked/i);
});
