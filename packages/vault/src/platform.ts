import { invoke, isTauri } from '@tauri-apps/api/core';
import type { Platform, Snapshot } from './ports';
import type { StorageRequest } from './sqlite-worker';

type Persistence = Pick<Platform, 'read' | 'swap'>;
type Custody = Omit<Platform, keyof Persistence>;
type Execute = (request: string) => Promise<string>;

function custody(execute: Execute): Custody {
  // Keep unlock, lock and subsequent requests ordered even across asynchronous IPC.
  let previous = Promise.resolve();
  function call<T>(action: keyof Custody, args: object = {}): Promise<T> {
    const response = previous.then(() => execute(JSON.stringify({ action, ...args })));
    previous = response.then(
      () => {},
      () => {},
    );
    return response.then((text) => JSON.parse(text) as T);
  }
  return {
    create: (id, password) => call('create', { id, password }),
    unlock: (profile, password, recovery) => call('unlock', { profile, password, recovery }),
    confirm: (profile, password, recovery) => call('confirm', { profile, password, recovery }),
    rewrap: (password) => call('rewrap', { password }),
    enroll: (device, id, password) => call('enroll', { device, id, password }),
    unlockDevice: (owner, device, id, password, protectedKey, unlock) =>
      call('unlockDevice', { owner, device, id, password, protected: protectedKey, unlock }),
    approve: (device, id, password, protectedKey, context, recipient) =>
      call('approve', { device, id, password, protected: protectedKey, context, recipient }),
    beginTransfer: (id) => call('beginTransfer', { id }),
    endTransfer: () => call('endTransfer'),
    acceptTransfer: (context, envelope, owner) => call('acceptTransfer', { context, envelope, owner }),
    delegate: (context, recipient) => call('delegate', { context, recipient }),
    takeOver: (context, envelope, profile, password) => call('takeOver', { context, envelope, profile, password }),
    lock: () => call('lock'),
    seal: (context, plaintext, recipients) => call('seal', { context, plaintext, recipients }),
    open: (context, ciphertext, envelope) => call('open', { context, ciphertext, envelope }),
    rebox: (context, envelope, recipient) => call('rebox', { context, envelope, recipient }),
    signingKey: () => call('signingKey'),
    attest: (message) => call('attest', { message }),
    verify: (publicKey, message, signature) => call('verify', { publicKey, message, signature }),
    destruction: () => call('destruction'),
    sign: (code, message, publicKey) => call('sign', { code, message, publicKey }),
    authenticateArchive: (digest) => call('authenticateArchive', { digest }),
    verifyArchive: (digest, mac) => call('verifyArchive', { digest, mac }),
    otp: (seed, timeMs, algorithm, digits, period) => call('otp', { seed, timeMs, algorithm, digits, period }),
  };
}

function workerBridge<Input>(start: () => Worker) {
  let worker: Worker | undefined;
  let sequence = 0;
  const pending = new Map<number, { resolve: (result: unknown) => void; reject: (reason: Error) => void }>();
  return function call<T>(request: Input): Promise<T> {
    return new Promise((resolve, reject) => {
      if (!worker) {
        worker = start();
        worker.onmessage = ({ data }) => {
          const task = pending.get(data.id);
          if (!task) return;
          pending.delete(data.id);
          if (data.error) task.reject(new Error(data.error));
          else task.resolve(data.result);
        };
        worker.onerror = worker.onmessageerror = () => {
          worker?.terminate();
          worker = undefined;
          for (const task of pending.values()) task.reject(new Error('Vault could not run a local worker.'));
          pending.clear();
        };
      }
      const id = ++sequence;
      worker.postMessage({ id, request });
      pending.set(id, { resolve: (result) => resolve(result as T), reject });
    });
  };
}

const manifestSlot = 'manifest';
function invalidBlock(key: string) {
  return typeof key !== 'string' || key === manifestSlot || !key || /[^\x01-\x7f]/.test(key);
}

function invalidSnapshot({ manifest, records }: Snapshot) {
  return typeof manifest !== 'string' || records.some(([key, value]) => invalidBlock(key) || typeof value !== 'string');
}

function persistence(readRows: () => Promise<Snapshot['records']>, swap: Persistence['swap']): Persistence {
  return {
    async read() {
      const records = await readRows();
      if (!records.length) return null;
      const index = records.findIndex(([key]) => key === manifestSlot);
      if (index < 0) throw new Error('Missing local vault manifest.');
      const snapshot = { manifest: records.splice(index, 1)[0]![1], records };
      if (invalidSnapshot(snapshot)) throw new Error('Invalid local vault storage.');
      return snapshot;
    },
    async swap(expected, next, remove) {
      if (invalidSnapshot(next) || remove.some(invalidBlock)) throw new Error('Invalid local vault update.');
      return swap(expected, next, remove);
    },
  };
}

async function browserStore(): Promise<Persistence> {
  const records = 'records';
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('rezics-vault', 1);
    open.onupgradeneeded = () => open.result.createObjectStore(records);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  });
  db.onversionchange = () => db.close();

  // Resolve a write only after the transaction has committed, including quota and disk errors.
  function record<T>(
    key: string | number,
    mode: IDBTransactionMode,
    apply: (current: string | null, store: IDBObjectStore) => T,
  ) {
    return new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(records, mode, { durability: 'strict' });
      const store = transaction.objectStore(records);
      const read = store.get(key);
      let result: T;
      read.onsuccess = () => {
        try {
          result = apply(read.result ?? null, store);
        } catch (error) {
          transaction.abort();
          reject(error);
        }
      };
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(transaction.error ?? new Error('Vault storage was interrupted.'));
    });
  }
  // Numeric IDB key 0 is reserved for the storage choice. Record keys are strings.
  // Concurrent first opens share the first committed choice. Never fall back on a later I/O error.
  const sqlite = workerBridge<StorageRequest>(
    () => new Worker(new URL('./sqlite-worker.ts', import.meta.url), { type: 'module' }),
  );
  let backend = await record(0, 'readonly', (value) => value);
  if (backend === null) {
    const candidate = (await sqlite<boolean>({ action: 'initialize' })) ? 'sqlite' : 'indexeddb';
    backend = await record(0, 'readwrite', (bound, store) => {
      if (bound !== null) return bound;
      store.put(candidate, 0);
      return candidate;
    });
  }
  if (backend === 'sqlite') {
    db.close();
    return persistence(
      () => sqlite({ action: 'read' }),
      (expected, next, remove) => sqlite({ action: 'swap', expected, next, remove }),
    );
  }
  if (backend !== 'indexeddb') throw new Error('Unsupported Vault storage format.');
  function readRows() {
    return new Promise<Snapshot['records']>((resolve, reject) => {
      const transaction = db.transaction(records, 'readonly');
      const rows: Snapshot['records'] = [];
      // Iterate the string keys in one transaction, excluding the numeric backend pin.
      const cursor = transaction.objectStore(records).openCursor(IDBKeyRange.lowerBound(''));
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (!row) return;
        if (typeof row.key !== 'string') {
          transaction.abort();
          return;
        }
        rows.push([row.key, row.value]);
        row.continue();
      };
      transaction.oncomplete = () => resolve(rows);
      transaction.onabort = () => reject(transaction.error ?? new Error('Could not read local vault storage.'));
    });
  }
  return persistence(readRows, (expected, next, remove) =>
    record(manifestSlot, 'readwrite', (current, store) => {
      if (current !== expected) return false;
      for (const key of remove) store.delete(key);
      for (const [key, value] of next.records) store.put(value, key);
      store.put(next.manifest, manifestSlot);
      return true;
    }),
  );
}

async function native<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (reason) {
    throw new Error(typeof reason === 'string' ? reason : 'Vault storage is unavailable.');
  }
}

export async function platform(): Promise<Platform> {
  if (!isTauri()) {
    // Argon2 runs off the UI thread. Each tab has an independent session.
    const request = workerBridge<string>(() => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
    return { ...(await browserStore()), ...custody(request) };
  }
  const core = custody((request) => native('vault_request', { request }));
  await core.lock();
  return {
    ...persistence(
      () => native('vault_read'),
      (expected, { manifest, records }, remove) => native('vault_swap', { expected, manifest, records, remove }),
    ),
    ...core,
  };
}
