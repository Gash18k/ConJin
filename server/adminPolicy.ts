export type AdminLockSource = 'env' | 'database' | 'unlocked';

export interface AdminLockStatus {
  configuredViaEnv: boolean;
  claimed: boolean;
  passwordLocked: boolean;
  lockSource: AdminLockSource;
}

export function isAdminConfiguredViaEnv(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.ADMIN_PASSCODE && env.ADMIN_PASSCODE.trim().length > 0);
}

export function getAdminLockStatus(input: {
  configuredViaEnv: boolean;
  claimed: boolean;
}): AdminLockStatus {
  const lockSource: AdminLockSource = input.configuredViaEnv
    ? 'env'
    : input.claimed
      ? 'database'
      : 'unlocked';

  return {
    configuredViaEnv: input.configuredViaEnv,
    claimed: input.claimed,
    passwordLocked: lockSource !== 'unlocked',
    lockSource,
  };
}

export function canSetupAdmin(input: {
  configuredViaEnv: boolean;
  claimed: boolean;
}): boolean {
  return !input.configuredViaEnv && !input.claimed;
}

export function canChangeAdminPassword(): false {
  return false;
}

export const ADMIN_PASSWORD_LOCKED_MESSAGE =
  'Admin password is permanently locked and cannot be changed.';
