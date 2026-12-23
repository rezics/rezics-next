import type { PasswordChoice } from './client';
import type { Platform } from './ports';
import { checksum, type Identity, type Profile } from './protocol';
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
  checksum(JSON.stringify([local.id, local.wrappedKey, server.wrappedKey]));

// Only the password wrapper is in contention. The profile and its signing key are
// unchanged, so a pending decision must never block the ordinary vault queues.
export async function syncPassword(next: Disk, server: Identity, api: Remote, unlocked: boolean) {
  const local = next.profile!;
  if (!sameProfile(local, server) || server.account !== next.account)
    throw Error('This account belongs to another profile.');
  const change = next.passwordChange;
  if (!change) {
    local.wrappedKey = server.wrappedKey;
  } else if (local.wrappedKey === server.wrappedKey) {
    // The server may already have accepted a write whose response was lost.
    delete next.passwordChange;
  } else if (change.review || change.base !== (await checksum(server.wrappedKey))) {
    const review = await reviewId(local, server);
    if (change.review !== review) next.passwordChange = { ...change, review };
  } else if (unlocked) {
    await api.request('/profile/key', 'PUT', { previous: server.wrappedKey, wrappedKey: local.wrappedKey });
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
  const stale = 'The master password changed again. Review the latest change.';
  if (!review || source.passwordChange?.review !== review) throw Error(stale);
  const local = source.profile!;
  const server = await api.request<Identity>('/profile');
  if (server.account !== source.account || !sameProfile(local, server) || (await reviewId(local, server)) !== review)
    throw Error(stale);

  // Confirm the current synced password or its recovery code before superseding
  // another device's change. The running session is never replaced on failure.
  const synced = { ...local, wrappedKey: server.wrappedKey };
  await host.confirm(synced, choice.password, choice.use === 'device' && choice.recovery);
  if (choice.use === 'synced') return { ...source, profile: synced, passwordChange: undefined };
  await host.confirm(local, choice.devicePassword, false);
  // Commit the decision locally before scheduling the existing conditional PUT.
  // A later change on the server will require another review.
  return { ...source, passwordChange: { base: await checksum(server.wrappedKey) } };
}
