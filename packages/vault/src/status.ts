import type { State } from './client';

export type VaultStatus = Readonly<{
  local: 'starting' | 'setup' | 'locked' | 'open' | 'delegated';
  canBrowse: boolean;
  sync: State['status'] | 'unknown';
  next:
    | 'wait'
    | 'setup'
    | 'device-approval'
    | 'unlock'
    | 'recover'
    | 'sign-in'
    | 'check-account'
    | 'reconnect'
    | 'review-sync'
    | 'review-unsent'
    | 'review-password'
    | 'review-vaults'
    | 'none';
}>;

const syncSteps = {
  local: 'none',
  syncing: 'wait',
  synced: 'none',
  pending: 'wait',
  offline: 'reconnect',
  error: 'review-sync',
  'sign-in': 'sign-in',
  'account-paused': 'check-account',
} as const satisfies Record<State['status'], VaultStatus['next']>;

function localState(state: State): VaultStatus['local'] {
  if (state.assistance) return 'locked';
  if (state.setupAccount || !state.profileId) return 'setup';
  if (state.locked) return 'locked';
  return state.delegation ? 'delegated' : 'open';
}

function nextStep(state: State, local: VaultStatus['local'], sync: VaultStatus['sync']): VaultStatus['next'] {
  if (state.assistance) return 'device-approval';
  if (sync === 'account-paused') return 'check-account';
  if (local === 'setup') return state.managed ? 'sign-in' : 'setup';
  if (local === 'locked') {
    if (state.deviceLock || (state.managed ? state.archivePassword : state.passwordProtected)) return 'unlock';
    return state.managed ? 'sign-in' : 'recover';
  }
  if (state.unsent) return 'review-unsent';
  if (sync === 'unknown') return 'review-sync';
  // Opening a paired copy can publish its local views before the first sync cycle starts.
  if (sync === 'sign-in' && state.signedIn) return 'wait';
  if (state.passwordChange && state.passwordChange !== 'pending') return state.signedIn ? 'review-password' : 'sign-in';
  if (syncSteps[sync] !== 'none') return syncSteps[sync];
  const firstDownload = !state.vaults.length && !state.lastSync;
  if (state.signedIn && (state.pending || state.passwordChange || firstDownload)) return 'wait';
  return state.vaults.length ? 'none' : 'review-vaults';
}

// A local view can remain available while sync is paused. Neither signal authorizes an item operation.
export function vaultStatus(state: State): VaultStatus {
  if (!state.ready) return { local: 'starting', canBrowse: false, sync: 'unknown', next: 'wait' };
  const local = localState(state);
  const { status } = state;
  const sync = typeof status === 'string' && Object.hasOwn(syncSteps, status) ? status : 'unknown';
  return {
    local,
    canBrowse: (local === 'open' || local === 'delegated') && state.vaults.length > 0,
    sync,
    next: nextStep(state, local, sync),
  };
}
