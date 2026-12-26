import { invoke, isTauri } from '@tauri-apps/api/core';
import type { Persistence, Platform, Snapshot } from './ports';
import { bounds, manifestSlot, type Query, validate, validateRows } from './records';
import type { StorageRequest } from './sqlite-worker';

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
    managed: (owner, content, authority) => call('managed', { owner, content, authority }),
    create: (password) => call('create', { protectionId: crypto.randomUUID(), password }),
    wrapLocal: (installation, key) => call('wrapLocal', { installation, key }),
    openLocal: (owner, installation, key, sealed, confirm) =>
      call('openLocal', { owner, installation, key, sealed, confirm }),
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
    takeOver: (context, envelope, profile, protectionId, password) =>
      call('takeOver', { context, envelope, profile, protectionId, password }),
    lock: () => call('lock'),
    seal: (context, plaintext, recipients) => call('seal', { context, plaintext, recipients }),
    open: (context, ciphertext, envelope) => call('open', { context, ciphertext, envelope }),
    rebox: (context, envelope, recipient) => call('rebox', { context, envelope, recipient }),
    localIndex: (rows, read) => call('localIndex', { rows, read }),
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

function persistence(run: (query: Query) => Promise<unknown>): Persistence {
  async function request<T extends Query>(query: T): Promise<Awaited<ReturnType<Persistence[T['action']]>>> {
    validate(query);
    return (await run(query)) as Awaited<ReturnType<Persistence[T['action']]>>;
  }
  return {
    async manifest() {
      const value = await request({ action: 'manifest' });
      if (value !== null && (!value || typeof value !== 'string')) throw Error('Invalid local vault manifest.');
      return value;
    },
    count: (expected, prefix) => request({ action: 'count', expected, prefix }),
    async scan(expected, prefix, after, limit, reverse = false, keysOnly = false) {
      return validateRows(await request({ action: 'scan', expected, prefix, after, limit, reverse, keysOnly }));
    },
    async get(expected, keys) {
      return validateRows(await request({ action: 'get', expected, keys }));
    },
    swap: (expected, next, remove, clearPrefixes = []) =>
      request({ action: 'swap', expected, next, remove, clearPrefixes }),
  };
}

function range(prefix: string, after?: string, reverse?: boolean) {
  const { lower, upper, exclusive } = bounds(prefix, after, reverse);
  return IDBKeyRange.bound(lower, upper, exclusive, true);
}

async function browserStore(name: string): Promise<Persistence> {
  const records = 'records';
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('rezics-vault' + name, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(records);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  });
  db.onversionchange = () => db.close();

  // Keep dependent requests in the success callback so the transaction stays
  // live even on WebKit. Quota and I/O failures can still abort at commit.
  function transaction<T>(
    key: string | number,
    mode: IDBTransactionMode,
    apply: (current: string | null, store: IDBObjectStore, done: (value: T) => void) => void,
  ) {
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(records, mode, { durability: 'strict' });
      const store = tx.objectStore(records);
      const read = store.get(key);
      let result: T;
      function start() {
        try {
          if (read.result !== undefined && typeof read.result !== 'string') throw Error('Invalid Vault storage.');
          apply(read.result ?? null, store, (value) => (result = value));
        } catch (error) {
          tx.abort();
          reject(error);
        }
      }
      read.onsuccess = () => {
        if (read.result !== undefined) return start();
        // An empty installation has only its backend pin. A missing
        // manifest must never turn orphaned rows into a new profile.
        const count = store.count();
        count.onsuccess = () => {
          if (count.result !== (key === 0 ? 0 : 1)) {
            tx.abort();
            reject(Error('Missing Vault storage metadata.'));
          } else start();
        };
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error ?? new Error('Vault storage was interrupted.'));
    });
  }

  // Numeric IDB key 0 is reserved for the storage choice. Concurrent first
  // opens share the first committed choice. Never fall back after an I/O error.
  const storage = workerBridge<{ query: StorageRequest; name: string }>(
    () => new Worker(new URL('./sqlite-worker.ts', import.meta.url), { type: 'module' }),
  );
  const sqlite = <T>(query: StorageRequest) => storage<T>({ query, name });
  let backend = await transaction<string | null>(0, 'readonly', (value, _, done) => done(value));
  if (backend === null) {
    const candidate = (await sqlite<boolean>({ action: 'initialize' })) ? 'sqlite' : 'indexeddb';
    backend = await transaction<string>(0, 'readwrite', (bound, store, done) => {
      if (bound === null) store.put(candidate, 0);
      done(bound ?? candidate);
    });
  }
  if (backend === 'sqlite') {
    db.close();
    return persistence(sqlite);
  }
  if (backend !== 'indexeddb') throw new Error('Unsupported Vault storage format.');
  return persistence((query) =>
    transaction(manifestSlot, query.action === 'swap' ? 'readwrite' : 'readonly', (current, store, done) => {
      if (query.action === 'manifest') return done(current);
      if (query.action === 'swap') {
        if (current !== query.expected) return done(false);
        for (const prefix of query.clearPrefixes) {
          if (!prefix) {
            store.clear();
            store.put('indexeddb', 0);
            break;
          }
          store.delete(range(prefix));
        }
        for (const key of query.remove) store.delete(key);
        for (const [key, value] of query.next.records) store.put(value, key);
        store.put(query.next.manifest, manifestSlot);
        return done(true);
      }
      if (current !== query.expected) throw Error('Vault changed during the read.');
      if (query.action === 'count') {
        const count = query.prefix ? store.count(range(query.prefix)) : store.count();
        // Include stray rows when checking the total. Only the pin and manifest are metadata.
        count.onsuccess = () => done(query.prefix ? count.result : count.result - 2);
        return;
      }
      const rows: Snapshot['records'] = [];
      done(rows);
      if (query.action === 'get') {
        for (const key of query.keys) {
          const read = store.get(key);
          read.onsuccess = () => {
            if (read.result !== undefined) rows.push([key, read.result]);
          };
        }
        return;
      }
      if (query.reverse && query.after === (query.prefix || 'c/')) return;
      const interval = range(query.prefix, query.after, query.reverse);
      const direction = query.reverse ? 'prev' : 'next';
      const cursor = query.keysOnly ? store.openKeyCursor(interval, direction) : store.openCursor(interval, direction);
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (!row) return;
        rows.push([row.key as string, query.keysOnly ? '' : (row as IDBCursorWithValue).value]);
        if (rows.length < query.limit) row.continue();
      };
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

export type ProviderCommand = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
const selection = 'rezics-vault-selection';
export async function selectedScope() {
  if (isTauri()) return native<string>('vault_scope');
  try {
    return localStorage.getItem(selection) ?? (location.protocol === 'chrome-extension:' ? 'm' : null);
  } catch {
    return null;
  }
}
export async function selectScope(scope: string) {
  if (isTauri()) return native<void>('vault_select', { scope });
  localStorage.setItem(selection, scope);
}
export async function platform(scope = '', command?: ProviderCommand): Promise<Platform> {
  if (!/^[a-z0-9-]{0,80}$/.test(scope)) throw Error('Invalid Vault selection.');
  if (!command && !isTauri()) {
    // Argon2 runs off the UI thread. Each tab has an independent session.
    const request = workerBridge<string>(() => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
    return { ...(await browserStore(scope ? '-' + scope : '')), ...custody(request) };
  }
  const transport = command ?? native;
  const core = custody((request) => transport('vault_request', { request }));
  await core.lock();
  return {
    openDeviceKey: command && ((id: string) => command<string>('vault_device_key', { id })),
    ...persistence((query) => {
      if (query.action === 'swap') {
        const { expected, next, remove, clearPrefixes } = query;
        return transport('vault_swap', { expected, ...next, remove, clearPrefixes });
      }
      const { action, ...args } = query;
      return transport('vault_' + action, args);
    }),
    ...core,
  };
}
