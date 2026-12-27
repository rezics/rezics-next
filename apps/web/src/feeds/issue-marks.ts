import { positionKey } from './position-key';

const store = 'read';

// A mark is useful only after the current reader has obtained the opening again.
export function issueKey(reader: string, author: string, thread: string) {
  return positionKey(JSON.stringify([reader, author, thread]));
}

export class MarksUnavailable extends Error {}

function connect(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('rezics-author-updates', 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore(store);
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject();
    };
    request.onsuccess = () => (blocked ? request.result.close() : resolve(request.result));
  });
}

export async function withMarks<T>(use: (db: IDBDatabase) => Promise<T>) {
  const db = await connect().catch(() => {
    throw new MarksUnavailable();
  });
  try {
    return await use(db);
  } finally {
    db.close();
  }
}

export async function readMarks(db: IDBDatabase, keys: string[]) {
  const flags = await lookupMarks(db, keys, (rows, key) => rows.get(key));
  return flags.map((flag) => {
    if (flag !== undefined && flag !== true) throw new MarksUnavailable();
    return flag === true;
  });
}

export function writeMarks(current: () => boolean, edit: (rows: IDBObjectStore) => void) {
  return withMarks(async (db) => {
    if (!current()) return false;
    return new Promise<boolean>((resolve) => {
      const tx = db.transaction(store, 'readwrite');
      tx.oncomplete = () => resolve(true);
      tx.onabort = () => resolve(false);
      try {
        edit(tx.objectStore(store));
      } catch {
        tx.abort();
      }
    });
  }).catch(() => false);
}

export function setIssuesRead(keys: string[], read: boolean, current: () => boolean) {
  return writeMarks(current, (rows) => {
    for (const key of keys) {
      if (read) rows.put(true, key);
      else rows.delete(key);
    }
  });
}

export function lookupMarks<T>(
  db: IDBDatabase,
  inputs: string[],
  lookup: (rows: IDBObjectStore, input: string) => IDBRequest<T>,
) {
  const rows = db.transaction(store).objectStore(store);
  return Promise.all(
    inputs.map(
      (input) =>
        new Promise<T>((resolve, reject) => {
          const request = lookup(rows, input);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(new MarksUnavailable());
        }),
    ),
  );
}
