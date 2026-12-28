import { isPublicationScopeId } from '../threads/publication-scope';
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

// true means read without a known version. Never infer one from a later visit.
export type ReadMark = string | true | undefined;
type Opening = { key: string; revisionId: string };

export function versionMark({ key, revisionId }: Opening): string | true {
  return isPublicationScopeId(revisionId) ? positionKey(JSON.stringify([key, revisionId])) : true;
}

export function compareVersion(item: Opening & { mark: ReadMark }) {
  if (item.mark === undefined) return;
  const version = versionMark(item);
  if (version === true || item.mark === true) return 'unknown';
  return version === item.mark ? 'same' : 'changed';
}

export async function readMarks(db: IDBDatabase, keys: string[]) {
  const flags = await lookupMarks(db, keys, (rows, key) => rows.get(key));
  return flags.map((flag: unknown): ReadMark => {
    if (flag === undefined || flag === true || (typeof flag === 'string' && /^[a-f0-9]{64}$/u.test(flag))) return flag;
    throw new MarksUnavailable();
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

// Compare and replace inside one transaction. A conflicting tab cancels the
// whole selection, including writes already queued for earlier rows.
export async function setIssuesRead(items: (Opening & { mark: ReadMark })[], read: boolean, current: () => boolean) {
  let conflict = false;
  const ok = await writeMarks(current, (rows) => {
    for (const item of items) {
      const prior = rows.get(item.key);
      prior.onsuccess = () => {
        if (!current()) return rows.transaction.abort();
        if (prior.result !== item.mark) {
          conflict = true;
          return rows.transaction.abort();
        }
        if (read) rows.put(versionMark(item), item.key);
        else rows.delete(item.key);
      };
    }
  });
  return conflict ? ('conflict' as const) : ok;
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
