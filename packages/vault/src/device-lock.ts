import { invoke, isTauri } from '@tauri-apps/api/core';
import type { Platform } from './ports';
import type { Profile } from './protocol';
import type { Disk } from './storage';

// This identity stays local, including when sync revocation rotates disk.device.
// The sealed profile key is never placed in Profile or the portable archive.
type Binding = { id: string; installation: string; credential?: string };
export type DeviceLock = Binding & { sealed: string; session?: true };
const unavailable = () =>
  Error('Device unlock is unavailable. Use another device, your recovery code or a separate master password.');
const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const random = () => crypto.getRandomValues(new Uint8Array(32));

export async function supportsDeviceLock(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    if (isTauri()) return await invoke<boolean>('vault_supports_device_lock');
    if (!window.isSecureContext || !window.indexedDB || !window.PublicKeyCredential) return false;
    const capabilities = await PublicKeyCredential.getClientCapabilities?.();
    return (
      !!capabilities?.['extension:prf'] && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
    );
  } catch {
    return false;
  }
}

// Require both the credential PRF and a non-exportable, origin-local key. A
// passkey restored by a platform account cannot open a copied Vault database.
async function installationKey(id: string, add?: CryptoKey | null) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('rezics-vault-device-lock', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('keys');
    open.onerror = () => reject(unavailable());
    open.onsuccess = () => resolve(open.result);
  });
  try {
    return await new Promise<CryptoKey | undefined>((resolve, reject) => {
      const tx = db.transaction('keys', add === undefined ? 'readonly' : 'readwrite', { durability: 'strict' });
      const store = tx.objectStore('keys');
      if (add === null) store.delete(id);
      else if (add) store.add(add, id);
      const request = store.get(id);
      tx.onabort = () => reject(unavailable());
      tx.oncomplete = () => resolve(request.result);
    });
  } finally {
    db.close();
  }
}

type Scope = 'profile' | 'approval';
const input = (id: string, scope: Scope) =>
  new TextEncoder().encode(JSON.stringify(['rezics-vault-local-v1', id, scope]));

async function browserKey(binding: Binding, scope: Scope, create: boolean) {
  const salt = input(binding.id, scope);
  if (create) {
    const user = random();
    const registration = await navigator.credentials.create({
      publicKey: {
        challenge: random(),
        rp: { name: 'REZICS Vault' },
        user: { id: user, name: 'Vault ' + binding.id.slice(0, 8), displayName: 'Vault device unlock' },
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'discouraged',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        extensions: { prf: {} } as AuthenticationExtensionsClientInputs,
      },
    });
    if (!(registration instanceof PublicKeyCredential)) throw unavailable();
    const extensions = registration.getClientExtensionResults() as { prf?: { enabled?: boolean } };
    if (!extensions.prf?.enabled) throw unavailable();
    binding.credential = encode(new Uint8Array(registration.rawId));
    await installationKey(
      binding.id,
      await crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']),
    );
  }
  if (!binding.credential) throw unavailable();
  const key = await installationKey(binding.id);
  if (!key || key.extractable || key.algorithm.name !== 'HMAC') throw unavailable();
  const credential = await navigator.credentials.get({
    publicKey: {
      challenge: random(),
      userVerification: 'required',
      allowCredentials: [
        {
          id: Uint8Array.from(atob(binding.credential), (c) => c.charCodeAt(0)),
          type: 'public-key',
          transports: ['internal'],
        },
      ],
      extensions: { prf: { eval: { first: salt } } } as AuthenticationExtensionsClientInputs,
    },
  });
  if (!(credential instanceof PublicKeyCredential) || encode(new Uint8Array(credential.rawId)) !== binding.credential)
    throw unavailable();
  const data = new Uint8Array((credential.response as AuthenticatorAssertionResponse).authenticatorData);
  if (((data[32] ?? 0) & 5) !== 5) throw unavailable();
  // Never serialize this assertion (including toJSON) or send it to Account.
  const result = credential.getClientExtensionResults() as { prf?: { results?: { first?: ArrayBuffer } } };
  const bytes = result.prf?.results?.first;
  if (bytes?.byteLength !== 32) throw unavailable();
  try {
    return new Uint8Array(await crypto.subtle.sign('HMAC', key, bytes));
  } finally {
    new Uint8Array(bytes).fill(0);
  }
}

async function useKey<T>(binding: Binding, scope: Scope, create: boolean, use: (key: string) => Promise<T>) {
  let key: Uint8Array;
  try {
    if (isTauri()) {
      const result = await invoke<string>('vault_device_key', { id: binding.id, scope, create });
      key = Uint8Array.from(atob(result), (c) => c.charCodeAt(0));
    } else key = await browserKey(binding, scope, create);
    if (key.length !== 32) throw unavailable();
  } catch {
    throw unavailable();
  }
  try {
    return await use(encode(key));
  } finally {
    key.fill(0);
  }
}

export async function discardDevice(binding: Binding) {
  if (isTauri()) await invoke('vault_remove_device_key', { id: binding.id });
  else await installationKey(binding.id, null);
}

// Native account sessions can prepare a protected key at sign-in. The next
// use still requires the OS. This binding expires with the stored ticket.
export async function prepareAccountLock(host: Platform, device: string): Promise<DeviceLock | undefined> {
  if (!isTauri()) return;
  const id = crypto.randomUUID();
  try {
    const key = await invoke<string>('vault_device_key', { id, scope: 'account', create: true });
    return { id, installation: device, session: true, sealed: await host.wrapLocal(device, key) };
  } catch {
    // An unavailable screen lock or hardware store must not block sign-in.
    await discardDevice({ id, installation: device }).catch(() => {});
    return;
  }
}

export async function protectDevice(host: Platform, profile: Profile, device: string): Promise<DeviceLock> {
  const binding: Binding = { id: crypto.randomUUID(), installation: device };
  try {
    const sealed = await useKey(binding, 'profile', true, (key) => host.wrapLocal(device, key));
    // Prove the persisted installation can reopen this exact session before
    // letting a caller replace any prior protection.
    await useKey(binding, 'profile', false, (key) => host.openLocal(profile, device, key, sealed, true));
    return { ...binding, sealed };
  } catch (error) {
    await discardDevice(binding).catch(() => {});
    throw error;
  }
}

export function withDeviceKey<T>(disk: Disk, use: (key: string) => Promise<T>) {
  if (!disk.deviceLock) throw unavailable();
  return useKey(disk.deviceLock, 'approval', false, use);
}

function open(host: Platform, disk: Disk, confirm: boolean) {
  const binding = disk.deviceLock;
  if (!binding || !disk.profile || (binding.session && (!disk.ticket || binding.installation !== disk.device)))
    throw unavailable();
  if (host.openDeviceKey)
    return host
      .openDeviceKey(binding.id)
      .then((key) => host.openLocal(disk.profile!, binding.installation, key, binding.sealed, confirm));
  return useKey(binding, 'profile', false, (key) =>
    host.openLocal(disk.profile!, binding.installation, key, binding.sealed, confirm),
  );
}

export const verifyDevice = (host: Platform, disk: Disk) => open(host, disk, true);
export const unlockLocalDevice = (host: Platform, disk: Disk) => open(host, disk, false);
