import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { m } from './paraglide/messages.js';

const encode = (value: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(value)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
export async function digest(value: unknown) {
  return encode(await crypto.subtle.digest('SHA-256', bytes(value)));
}
export async function registrationDigest(value: unknown) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes(value)));
  return Array.from(hash, (n) => n.toString(16).padStart(2, '0')).join('');
}
type Key = { privateKey: CryptoKey; publicKey: string };
type StoredKey = Key & { approval: Key };
async function generate(): Promise<Key> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
  return { privateKey: pair.privateKey, publicKey: encode(await crypto.subtle.exportKey('spki', pair.publicKey)) };
}

// The private signing key is never serialized to browser storage or exported as bytes.
// Creation and lookup share one IndexedDB write transaction across all tabs.
async function localKey(accountId: string, create: boolean, replacement?: string): Promise<StoredKey> {
  let candidate: StoredKey | undefined;
  if (create) candidate = { ...(await generate()), approval: await generate() };
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open('rezics-account-installations', 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('keys');
    opening.onerror = () => reject(opening.error);
    opening.onblocked = () => reject(new Error('Device storage unavailable'));
    opening.onsuccess = () => {
      const db = opening.result;
      const transaction = db.transaction('keys', create || replacement ? 'readwrite' : 'readonly');
      const store = transaction.objectStore('keys');
      const request = store.get(replacement ?? accountId);
      let stored: StoredKey | undefined;
      request.onsuccess = () => {
        stored = request.result;
        if (replacement && stored) {
          store.put(stored, accountId);
          store.delete(replacement);
        }
        if (!stored && candidate) {
          stored = candidate;
          store.add(candidate, accountId);
        }
      };
      transaction.oncomplete = () => {
        db.close();
        if (!stored || stored.privateKey.extractable || !stored.approval || stored.approval.privateKey.extractable)
          reject(new Error('Device unavailable'));
        else resolve(stored);
      };
      transaction.onabort = () => {
        db.close();
        reject(transaction.error);
      };
    };
  });
}

export async function signInstallation(accountId: string, purpose: string, challenge: string) {
  return sign(await localKey(accountId, purpose === 'login' || purpose === 'enroll'), accountId, purpose, challenge);
}
export async function signApproval(accountId: string, challenge: string) {
  const key = await localKey(accountId, false);
  return sign(key.approval, accountId, 'approval', challenge);
}
async function sign(key: Key, accountId: string, purpose: string, challenge: string) {
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key.privateKey,
    bytes(['rezics-account-v1', accountId, purpose, challenge]),
  );
  return { publicKey: key.publicKey, signature: encode(signature) };
}

export async function createDeviceCredential(
  accountId: string,
  challenge: string,
  kind: 'approval' | 'primary' | 'spare',
  exclude?: string,
) {
  const name =
    kind === 'approval'
      ? m.auth_device_key_approval()
      : kind === 'primary'
        ? m.auth_device_key_primary()
        : m.auth_device_key_spare();
  return startRegistration({
    optionsJSON: {
      rp: { id: 'rezics.com', name: 'REZICS' },
      user: { id: await digest([accountId, kind, challenge]), name, displayName: name },
      challenge,
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      attestation: kind === 'approval' ? 'none' : 'direct',
      authenticatorSelection: {
        residentKey: 'discouraged',
        userVerification: 'required',
        ...(kind === 'approval' ? {} : { authenticatorAttachment: 'cross-platform' as const }),
      },
      ...(exclude ? { excludeCredentials: [{ type: 'public-key' as const, id: exclude }] } : {}),
      timeout: 120000,
    },
  });
}

export async function createApprover(accountId: string, challenge: string, replace = false) {
  const key = await localKey(replace ? 'replacement:' + accountId + ':' + (await digest(challenge)) : accountId, true);
  const proof = await sign(key, accountId, 'enroll', challenge);
  const binding = await sign(key.approval, accountId, 'enroll-approval', await digest([challenge, proof.publicKey]));
  const response = await createDeviceCredential(
    accountId,
    await digest(['approve', accountId, challenge, proof.publicKey, binding.publicKey]),
    'approval',
  );
  const assertion = await startAuthentication({
    optionsJSON: {
      rpId: 'rezics.com',
      challenge: await digest(['exercise', accountId, challenge, proof.publicKey, binding.publicKey]),
      userVerification: 'required',
      allowCredentials: [{ type: 'public-key', id: response.id }],
    },
  });
  return { proof, binding, response, assertion, ...(replace ? { replacement: await digest(challenge) } : {}) };
}
export async function commitReplacement(accountId: string, enrollment: Enrollment) {
  if (!enrollment.replacement) throw new Error('Missing replacement');
  await localKey(accountId, false, 'replacement:' + accountId + ':' + enrollment.replacement);
}

export type Enrollment = Awaited<ReturnType<typeof createApprover>>;
export async function installationId(proof: { publicKey: string }) {
  const raw = atob(proof.publicKey.replaceAll('-', '+').replaceAll('_', '/'));
  return encode(
    await crypto.subtle.digest(
      'SHA-256',
      Uint8Array.from(raw, (c) => c.charCodeAt(0)),
    ),
  );
}
