import type { Platform } from './ports';

const address = (publicKey: string, copyId: string) =>
  JSON.stringify(['rezics-vault-destruction-v1', copyId, publicKey]);
const context = (publicKey: string, copyId: string) => new TextEncoder().encode(address(publicKey, copyId));

// Keep the default vault's destruction code only on the creating installation.
// It never travels with the profile, the portable archive or the service keys.
type Local = { key: CryptoKey; iv: Uint8Array<ArrayBuffer>; sealed: ArrayBuffer };
const temporary = new Map<string, Local>();
async function localCode(slot: string, operation?: Local | null) {
  // An embedder without an installation store can only keep authority for this run.
  if (typeof indexedDB === 'undefined') {
    const previous = temporary.get(slot);
    if (operation === null) temporary.delete(slot);
    else if (operation) temporary.set(slot, operation);
    return previous;
  }
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('rezics-vault-destruction', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('keys');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  });
  try {
    return await new Promise<Local | undefined>((resolve, reject) => {
      const tx = db.transaction('keys', operation === undefined ? 'readonly' : 'readwrite', { durability: 'strict' });
      const store = tx.objectStore('keys');
      const read = store.get(slot);
      if (operation === null) store.delete(slot);
      if (operation) store.add(operation, slot);
      tx.oncomplete = () => resolve(read.result);
      tx.onabort = () => reject(tx.error ?? Error('Could not store destruction authority.'));
    });
  } finally {
    db.close();
  }
}

export async function readDestruction(publicKey: string, copyId: string) {
  const entry = await localCode(address(publicKey, copyId));
  if (!entry) throw Error('Use the device that created this vault or a saved copy of its destruction code.');
  const { key, iv, sealed } = entry;
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv, additionalData: context(publicKey, copyId) },
    key,
    sealed,
  );
  try {
    return new TextDecoder().decode(plain);
  } finally {
    new Uint8Array(plain).fill(0);
  }
}

export const forgetDestruction = (publicKey: string, copyId: string) => localCode(address(publicKey, copyId), null);

export async function createDestruction(host: Platform, copyId: string) {
  const { publicKey, code } = await host.destruction();
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: context(publicKey, copyId) },
    key,
    new TextEncoder().encode(code),
  );
  await localCode(address(publicKey, copyId), { key, iv, sealed });
  return publicKey;
}
