import { deviceDraftByteLimit, deviceDraftVersion } from './device-draft';

export type SealedDeviceDraft = Readonly<{
  version: typeof deviceDraftVersion;
  token: string;
  salt: ArrayBuffer;
  iv: ArrayBuffer;
  ciphertext: ArrayBuffer;
}>;

type QuarantinedDeviceDraft = Readonly<{
  version: typeof deviceDraftVersion;
  quarantineToken: string;
  sealed: SealedDeviceDraft | null;
}>;

export type DeviceDraftStorageChange =
  | { kind: 'replace'; expectedToken: string | null; replacement: SealedDeviceDraft | null }
  | { kind: 'quarantine'; token: string }
  | { kind: 'lift'; expectedToken: string; replacement: SealedDeviceDraft | null };

export type DeviceDraftStorage = Readonly<{
  read(key: string, signal: AbortSignal): Promise<unknown>;
  exchange(
    key: string,
    change: DeviceDraftStorageChange,
    signal: AbortSignal,
  ): Promise<'updated' | 'changed' | 'corrupt'>;
}>;

const databaseName = 'rezics-studio-device-drafts';
const storeName = 'drafts';
const tokenPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const deviceDraftSaltBytes = 16;
export const deviceDraftIvBytes = 12;
export const deviceDraftTagBytes = 16;

export function sealedDeviceDraft(value: unknown): SealedDeviceDraft | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Partial<SealedDeviceDraft>;
  if (
    item.version !== deviceDraftVersion ||
    typeof item.token !== 'string' ||
    !tokenPattern.test(item.token) ||
    !(item.salt instanceof ArrayBuffer) ||
    item.salt.byteLength !== deviceDraftSaltBytes ||
    !(item.iv instanceof ArrayBuffer) ||
    item.iv.byteLength !== deviceDraftIvBytes ||
    !(item.ciphertext instanceof ArrayBuffer) ||
    item.ciphertext.byteLength < deviceDraftTagBytes ||
    item.ciphertext.byteLength > deviceDraftByteLimit + deviceDraftTagBytes
  )
    return null;
  return item as SealedDeviceDraft;
}

export function quarantinedDeviceDraft(value: unknown): QuarantinedDeviceDraft | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Partial<QuarantinedDeviceDraft>;
  if (
    item.version !== deviceDraftVersion ||
    typeof item.quarantineToken !== 'string' ||
    !tokenPattern.test(item.quarantineToken) ||
    (item.sealed !== null && !sealedDeviceDraft(item.sealed))
  )
    return null;
  return item as QuarantinedDeviceDraft;
}

export function changeDeviceDraftRow(
  stored: unknown,
  change: DeviceDraftStorageChange,
):
  | { state: 'updated'; replacement: SealedDeviceDraft | QuarantinedDeviceDraft | null }
  | { state: 'changed' | 'corrupt' } {
  const quarantine = quarantinedDeviceDraft(stored);
  const sealed = quarantine ? quarantine.sealed : sealedDeviceDraft(stored);
  if (stored !== undefined && !quarantine && !sealed) return { state: 'corrupt' };
  if (change.kind === 'quarantine') {
    return {
      state: 'updated',
      replacement: { version: deviceDraftVersion, quarantineToken: change.token, sealed },
    };
  }
  if (change.kind === 'lift') {
    if (quarantine?.quarantineToken !== change.expectedToken) return { state: 'changed' };
  } else if (quarantine || (sealed?.token ?? null) !== change.expectedToken) {
    return { state: 'changed' };
  }
  return { state: 'updated', replacement: change.replacement };
}

function openDatabase(signal: AbortSignal): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const request = indexedDB.open(databaseName, deviceDraftVersion);
    let retired = false;
    const fail = (error: unknown) => {
      retired = true;
      signal.removeEventListener('abort', abort);
      reject(error);
    };
    const abort = () => fail(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onblocked = () => fail(new Error('Device draft storage is blocked'));
    request.onerror = () => fail(request.error);
    request.onsuccess = () => {
      signal.removeEventListener('abort', abort);
      if (retired) request.result.close();
      else resolve(request.result);
    };
  });
}

async function transact<T>(
  key: string,
  mode: IDBTransactionMode,
  signal: AbortSignal,
  apply: (stored: unknown, rows: IDBObjectStore) => T,
): Promise<T> {
  const database = await openDatabase(signal);
  try {
    signal.throwIfAborted();
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(storeName, mode, { durability: 'strict' });
      const rows = transaction.objectStore(storeName);
      const read = rows.get(key);
      let result: T;
      const abort = () => {
        try {
          transaction.abort();
        } catch {
          // The transaction may have committed before the originating visit retired.
        }
      };
      signal.addEventListener('abort', abort, { once: true });
      transaction.onabort = () => {
        signal.removeEventListener('abort', abort);
        reject(signal.aborted ? signal.reason : transaction.error);
      };
      transaction.oncomplete = () => {
        signal.removeEventListener('abort', abort);
        if (signal.aborted) reject(signal.reason);
        else resolve(result);
      };
      read.onsuccess = () => {
        try {
          signal.throwIfAborted();
          result = apply(read.result, rows);
        } catch {
          abort();
        }
      };
    });
  } finally {
    database.close();
  }
}

export const deviceDraftStorage: DeviceDraftStorage = {
  read: (key, signal) => transact(key, 'readonly', signal, (stored) => stored),
  exchange: (key, change, signal) =>
    transact(key, 'readwrite', signal, (stored, rows) => {
      const result = changeDeviceDraftRow(stored, change);
      if (result.state === 'updated') {
        if (result.replacement) rows.put(result.replacement, key);
        else rows.delete(key);
      }
      return result.state;
    }),
};
