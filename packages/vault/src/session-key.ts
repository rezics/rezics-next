import { sessionMessage } from './protocol';

const keys = new Map<string, Promise<CryptoKeyPair>>();

async function openKey(id: string) {
  const candidate = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
  // A non-browser embedder without persistent key storage can only keep the pairing for this run.
  if (typeof indexedDB === 'undefined') return candidate;
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('rezics-vault-installations', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('keys');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
  try {
    // A single read/write transaction elects one key across simultaneous tabs.
    return await new Promise<CryptoKeyPair>((resolve, reject) => {
      const tx = db.transaction('keys', 'readwrite');
      const store = tx.objectStore('keys');
      const get = store.get(id);
      get.onsuccess = () => {
        if (!get.result) store.add(candidate, id);
      };
      tx.oncomplete = () => resolve(get.result ?? candidate);
      tx.onabort = () => reject(tx.error ?? Error('Could not save this installation key.'));
    });
  } finally {
    db.close();
  }
}

const base64 = (value: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(value)));

export async function proveSession(
  headers: Headers,
  server: string,
  device: string,
  token: string | undefined,
  method: string,
  path: string,
  body: unknown,
) {
  const id = JSON.stringify([server, device]);
  let key = keys.get(id);
  if (!key) {
    key = openKey(id).catch((error) => {
      keys.delete(id);
      throw error;
    });
    keys.set(id, key);
  }
  const pair = await key;
  const verifier = base64(await crypto.subtle.exportKey('raw', pair.publicKey));
  const nonce = crypto.randomUUID();
  const issued = Date.now();
  const data = await sessionMessage(device, verifier, token, method, path, body, nonce, issued);
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, data);
  headers.set('X-Vault-Installation', verifier);
  headers.set('X-Vault-Session-Proof', [issued, nonce, base64(signature)].join('.'));
}
