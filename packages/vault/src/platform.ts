import { invoke, isTauri } from '@tauri-apps/api/core';
import type { Platform } from './ports';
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
    rewrap: (password) => call('rewrap', { password }),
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
        result = apply(read.result ?? null, store);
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
    return {
      read: (key) => sqlite({ action: 'read', key }),
      swap: (key, expected, value) => sqlite({ action: 'swap', key, expected, value }),
    };
  }
  if (backend !== 'indexeddb') throw new Error('Unsupported Vault storage format.');
  return {
    read: (key) => record(key, 'readonly', (current) => current),
    swap: (key, expected, value) =>
      record(key, 'readwrite', (current, store) => {
        if (current !== expected) return false;
        if (value === null) store.delete(key);
        else store.put(value, key);
        return true;
      }),
  };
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
    read: (key) => native('vault_read', { key }),
    swap: (key, expected, value) => native('vault_swap', { key, expected, value }),
    ...core,
  };
}
