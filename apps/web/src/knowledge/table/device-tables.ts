import * as v from 'valibot';
import { capacity, distinct, readDeviceView, readTable, writeTable } from './records';

import { LibraryError, type Entry, type Project, type Snapshot, type TableLibrary } from './project-library';
export const projectLimit = 64;
export const nameLimit = 64;
const entry = v.strictObject({
  id: v.pipe(v.string(), v.uuid()),
  version: v.pipe(v.string(), v.uuid()),
  name: v.pipe(
    v.string(),
    v.nonEmpty(),
    v.maxLength(nameLimit),
    v.check((value) => value === value.trim() && !/[\r\n]/.test(value)),
  ),
  updated: v.pipe(v.number(), v.safeInteger(), v.minValue(0), v.maxValue(8.64e15)),
  count: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(capacity)),
  board: v.boolean(),
});
const directory = v.pipe(
  v.array(entry),
  v.maxLength(projectLimit),
  v.check((items) => distinct(items.map((item) => item.id)) && distinct(items.map((item) => item.name))),
);
type Device = { owner: string; signal: AbortSignal };

function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('rezics-research-tables', 1);
    let blocked = false;
    request.onupgradeneeded = () => {
      request.result.createObjectStore('directory');
      request.result.createObjectStore('tables');
    };
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Blocked'));
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => (blocked ? request.result.close() : resolve(request.result));
  });
}

// List only the current viewer's summaries. Compare versions in the same transaction as each write.
async function access<T>(
  { owner, signal }: Device,
  mode: IDBTransactionMode,
  run: (entries: Entry[], tables: IDBObjectStore, done: (value: T, updated?: Entry[]) => void) => void,
) {
  signal.throwIfAborted();
  const db = await database();
  try {
    signal.throwIfAborted();
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(['directory', 'tables'], mode);
      const list = tx.objectStore('directory');
      const tables = tx.objectStore('tables');
      const abort = () => {
        try {
          tx.abort();
        } catch {
          /* Already committed. */
        }
      };
      signal.addEventListener('abort', abort, { once: true });
      let result: T;
      const finish = () => signal.removeEventListener('abort', abort);
      tx.onabort = () => {
        finish();
        reject(tx.error);
      };
      tx.oncomplete = () => {
        finish();
        if (signal.aborted) reject(signal.reason);
        else resolve(result);
      };
      const read = list.get(owner);
      read.onsuccess = () => {
        try {
          const entries = read.result === undefined ? [] : v.parse(directory, read.result, { abortEarly: true });
          run(entries, tables, (value, updated) => {
            result = value;
            if (updated) {
              if (updated.length) list.put(updated, owner);
              else list.delete(owner);
            }
          });
        } catch (error) {
          abort();
          reject(error);
        }
      };
    });
  } finally {
    db.close();
  }
}

function requireEntry(entries: Entry[], expected: Entry) {
  if (!entries.some((item) => item.id === expected.id && item.version === expected.version))
    throw new LibraryError('changed');
}

function listTables(device: Device) {
  return access<Entry[]>(device, 'readonly', (entries, _, done) => done(entries));
}

async function openProject(device: Device, expected: Entry): Promise<Project> {
  const [body, position] = await access<[unknown, unknown]>(device, 'readonly', (entries, tables, done) => {
    requireEntry(entries, expected);
    const read = tables.get([device.owner, expected.id]);
    const resume = tables.get([device.owner, expected.id, 'view']);
    resume.onsuccess = () => done([read.result, resume.result]);
  });
  const saved = v.parse(
    v.strictObject({
      version: v.literal(expected.version),
      view: v.unknown(),
      page: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(capacity)),
    }),
    position,
    { abortEarly: true },
  );
  const table = readTable(new TextEncoder().encode(JSON.stringify(body)));
  const view = readDeviceView(saved.view, table);
  if (table.rows.length !== expected.count || view.board !== expected.board) throw new Error('Inconsistent table');
  return { entry: expected, table, view, page: saved.page };
}

function removeProject(device: Device, expected: Entry) {
  return access<Entry[]>(device, 'readwrite', (entries, tables, done) => {
    requireEntry(entries, expected);
    tables.delete([device.owner, expected.id]);
    tables.delete([device.owner, expected.id, 'view']);
    const remaining = entries.filter((item) => item.id !== expected.id);
    done(remaining, remaining);
  });
}

async function storeProject(device: Device, name: string, snapshot: Snapshot, previous?: Project) {
  const { table, view, page } = snapshot;
  // Keep structured data in IndexedDB. Only accepted, portable records and locators belong here.
  // Paging or typing a filter should never reserialize or rewrite up to 3 MiB of unchanged records.
  const edited = table !== previous?.table;
  if (edited) writeTable(table, true);
  const active = table.views?.find((item) => item.view === view)?.name ?? view;
  readDeviceView(active, table);
  return access<Project>(device, 'readwrite', (items, tables, done) => {
    const replace = previous?.entry;
    if (replace) requireEntry(items, replace);
    const rest = items.filter((item) => item.id !== replace?.id);
    if (rest.length >= projectLimit) throw new LibraryError('full');
    if (!distinct([name, ...rest.map((item) => item.name)])) throw new LibraryError('nameTaken');
    const next = v.parse(entry, {
      id: replace?.id ?? crypto.randomUUID(),
      version: crypto.randomUUID(),
      updated: Date.now(),
      name,
      count: table.rows.length,
      board: view.board,
    });
    const key = [device.owner, next.id];
    if (!replace) tables.add(table, key);
    else if (edited) tables.put(table, key);
    tables.put({ version: next.version, view: active, page }, [...key, 'view']);
    const entries = [next, ...rest];
    done({ table, view, page, entry: next }, entries);
  });
}

export function deviceTables(owner: string): TableLibrary {
  return {
    can: () => true,
    list: async (signal) => ({ items: await listTables({ owner, signal }), nextCursor: null }),
    open: (entry, signal) => openProject({ owner, signal }, entry),
    save: (name, snapshot, signal, previous) => storeProject({ owner, signal }, name, snapshot, previous),
    async rename(entry, name, signal) {
      const device = { owner, signal };
      const snapshot = await openProject(device, entry);
      return (await storeProject(device, name, snapshot, snapshot)).entry;
    },
    async remove(entry, signal) {
      await removeProject({ owner, signal }, entry);
    },
  };
}
