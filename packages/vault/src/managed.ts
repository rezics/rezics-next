import { createDestruction, forgetDestruction } from './destruction';
import type { Platform } from './ports';
import type { Remote } from './sync';
import { profileAddress, releaseLabel, type ManagedRelease, type Profile } from './protocol';
import { sameProfile } from './password';

const bytes = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
const base64 = (value: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(value)));

export async function accountScope(server: string, account: string) {
  const data = new TextEncoder().encode(JSON.stringify([server, account]));
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}

export async function openManaged(
  host: Platform,
  server: Remote,
  account: string,
  copyId: string,
  previous: Profile | undefined,
  temporary: boolean,
  current: () => boolean,
) {
  const pair = await crypto.subtle.generateKey(
    { name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    false,
    ['encrypt', 'decrypt'],
  );
  const recipient = base64(await crypto.subtle.exportKey('spki', pair.publicKey));
  // A returning installation only accepts its existing profile. It cannot
  // create Personal, and does not need a new local destruction authority.
  const destroyKey = previous ? undefined : await createDestruction(host, copyId);
  // Retain the key on an ambiguous failure. A lost reply may follow a committed creation.
  const result = await server.request<ManagedRelease>('/login/managed', 'POST', {
    recipient,
    destroyKey,
    expected: previous?.id,
    temporary,
  });
  if (destroyKey && !result.created) await forgetDestruction(destroyKey, copyId);
  const { account: subject, ...profile } = result.profile;
  if (
    subject !== account ||
    profile.recovery !== null ||
    profile.recoveryVerifier !== null ||
    profile.wrappedKey !== null ||
    profile.id !== (await profileAddress('managed', profile.publicKey, profile.signingKey)) ||
    (previous && (!sameProfile(previous, profile) || previous.protectionId !== profile.protectionId))
  )
    throw Error('Check the account and the original Vault profile.');
  async function decrypt(purpose: 'content' | 'authority') {
    const label = releaseLabel(account, server.device, profile.id, purpose);
    const raw = await crypto.subtle.decrypt({ name: 'RSA-OAEP', label }, pair.privateKey, bytes(result[purpose]));
    try {
      return base64(raw);
    } finally {
      new Uint8Array(raw).fill(0);
    }
  }
  const content = await decrypt('content');
  const authority = await decrypt('authority');
  if (!current()) throw Error('Start sign-in again.');
  await host.managed(profile, content, authority);
  return profile;
}
