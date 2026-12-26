import type { PasswordChoice } from './client';
import { protectDevice, verifyDevice } from './device-lock';
import type { Platform } from './ports';
import { checksum, domainOf, type Identity, type Profile } from './protocol';
import type { Disk } from './storage';
import type { Remote } from './sync';

export function sameProfile(local: Profile, other: Profile) {
  return (
    local.id === other.id &&
    local.publicKey === other.publicKey &&
    local.signingKey === other.signingKey &&
    local.recoveryVerifier === other.recoveryVerifier &&
    local.recovery === other.recovery
  );
}

const reviewId = (local: Profile, server: Identity) =>
  checksum(JSON.stringify([local.id, local.protectionId, server.protectionId, local.wrappedKey, server.wrappedKey]));

// Keep exchanging item history while a protection change needs review. An
// installation with only a password must enroll a device key before adopting
// a synchronized device-only state or it would lose its offline unlock path.
export async function syncPassword(next: Disk, server: Identity, api: Remote, unlocked: boolean) {
  const local = next.profile!;
  if (!sameProfile(local, server) || server.account !== next.account)
    throw Error('This account belongs to another profile.');
  if (domainOf(local.id) === 'managed') {
    if (local.protectionId !== server.protectionId || server.wrappedKey !== null || next.passwordChange)
      throw Error('Invalid account vault protection.');
    return;
  }
  const change = next.passwordChange;
  if (local.protectionId === server.protectionId) {
    if (local.wrappedKey !== server.wrappedKey) throw Error('Invalid Vault protection state.');
    delete next.passwordChange;
  } else if (!change && (server.wrappedKey || local.wrappedKey === null)) {
    local.wrappedKey = server.wrappedKey;
    local.protectionId = server.protectionId;
  } else if (!change || change.review || change.base !== server.protectionId) {
    const review = await reviewId(local, server);
    if (change?.review !== review)
      next.passwordChange = {
        base: change?.base ?? local.protectionId,
        review,
        syncedDeviceOnly: server.wrappedKey === null,
      };
  } else if (unlocked) {
    await api.request('/profile/key', 'PUT', {
      previous: server.protectionId,
      protectionId: local.protectionId,
      wrappedKey: local.wrappedKey,
    });
    delete next.passwordChange;
  }
}

export async function choosePassword(
  host: Platform,
  api: Remote,
  source: Disk,
  review: string,
  choice: PasswordChoice,
): Promise<Disk> {
  const stale = 'Vault protection changed again. Review the latest change.';
  if (!review || source.passwordChange?.review !== review) throw Error(stale);
  const local = source.profile!;
  const server = await api.request<Identity>('/profile');
  if (server.account !== source.account || !sameProfile(local, server) || (await reviewId(local, server)) !== review)
    throw Error(stale);

  const synced = { ...local, wrappedKey: server.wrappedKey, protectionId: server.protectionId };
  await host.confirm(synced, choice.password, !synced.wrappedKey || (choice.use === 'device' && choice.recovery));
  if (choice.use === 'synced') {
    let deviceLock = source.deviceLock;
    if (!synced.wrappedKey) {
      if (deviceLock) await verifyDevice(host, source);
      else deviceLock = await protectDevice(host, synced, source.device);
    }
    return { ...source, profile: synced, deviceLock, passwordChange: undefined };
  }
  if (local.wrappedKey) await host.confirm(local, choice.devicePassword, false);
  else await verifyDevice(host, source);
  // Reasserting a previous password is still a new protection state.
  return {
    ...source,
    profile: { ...local, protectionId: crypto.randomUUID() },
    passwordChange: { base: server.protectionId },
  };
}
