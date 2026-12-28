import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { SyncCapacityError, syncChanged, syncLimits, type SyncAdapter } from '../account-sync';
import { m } from '../paraglide/messages.js';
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

type Admitted = Opening & { accountId: string; threadId: string };
const fingerprint = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
const validMark = (value: unknown): value is true | string => value === true || fingerprint(value);
const prefix = (reader: string) => ['read', positionKey(reader)];
const markKey = (reader: string, id: string) => [...prefix(reader), id];
const confirmed = (reader: string, item: Admitted) => issueKey(reader, item.accountId, item.threadId) === item.key;

export function editMarks(db: IDBDatabase, edit: (rows: IDBObjectStore) => void, signal?: AbortSignal) {
  return new Promise<boolean>((resolve) => {
    signal?.throwIfAborted();
    const tx = db.transaction(store, 'readwrite');
    const abort = () => {
      try {
        tx.abort();
      } catch {
        // The transaction has already committed.
      }
    };
    signal?.addEventListener('abort', abort, { once: true });
    const finish = (ok: boolean) => {
      signal?.removeEventListener('abort', abort);
      resolve(ok);
    };
    tx.oncomplete = () => finish(true);
    tx.onabort = () => finish(false);
    try {
      edit(tx.objectStore(store));
    } catch {
      abort();
    }
  });
}

// Only a fresh native read can attribute an old, unindexed fingerprint. Never
// use an incoming sync ID to look up or delete one of those bare keys.
export async function readMarks(db: IDBDatabase, reader: string, items: Admitted[], signal: AbortSignal) {
  if (!items.length) return [];
  const marks: ReadMark[] = [];
  let adopted = false;
  const ok = await editMarks(
    db,
    (rows) => {
      items.forEach((item, index) => {
        if (!confirmed(reader, item)) throw new MarksUnavailable();
        const key = markKey(reader, item.key);
        const prior = rows.get(item.key);
        const scoped = rows.get(key);
        scoped.onsuccess = () => {
          const older: unknown = prior.result;
          const current: unknown = scoped.result;
          if ((older !== undefined && !validMark(older)) || (current !== undefined && !validMark(current)))
            return rows.transaction.abort();
          // Prefer an explicit revision over an unknown baseline. An indexed
          // revision already reviewed on another device stays authoritative.
          const mark = typeof current === 'string' ? current : (older ?? current);
          marks[index] = mark;
          if (older === undefined) return;
          if (mark !== current) {
            rows.put(mark, key);
            adopted = true;
          }
          rows.delete(item.key);
        };
      });
    },
    signal,
  );
  signal.throwIfAborted();
  if (!ok) throw new MarksUnavailable();
  if (adopted && isPublicationScopeId(reader)) syncChanged(reader, 'issue-marks');
  return marks;
}

export function writeMarks(current: () => boolean, edit: (rows: IDBObjectStore) => void) {
  return withMarks(async (db) => current() && editMarks(db, edit)).catch(() => false);
}

// Compare and replace inside one transaction. A conflicting tab cancels the
// whole selection, including writes already queued for earlier rows.
export async function setIssuesRead(
  reader: string,
  items: (Admitted & { mark: ReadMark })[],
  read: boolean,
  current: () => boolean,
) {
  if (!items.length || items.some((item) => !confirmed(reader, item))) return false;
  let conflict = false;
  const ok = await writeMarks(current, (rows) => {
    for (const item of items) {
      const key = markKey(reader, item.key);
      const prior = rows.get(key);
      prior.onsuccess = () => {
        if (!current()) return rows.transaction.abort();
        if (prior.result !== item.mark) {
          conflict = true;
          return rows.transaction.abort();
        }
        if (read) rows.put(versionMark(item), key);
        else rows.delete(key);
      };
    }
  });
  if (ok && isPublicationScopeId(reader)) syncChanged(reader, 'issue-marks');
  return conflict ? ('conflict' as const) : ok;
}

const limit = syncLimits.entries;
const serialize = (mark: string | true) => JSON.stringify({ mark });

function decode(value: string): ReadMark {
  if (value.length > 80) return;
  try {
    const mark: unknown = JSON.parse(value)?.mark;
    if (validMark(mark) && serialize(mark) === value) return mark;
  } catch {
    return;
  }
}

export function readJournal(scope: string[], signal: AbortSignal, encode: (id: string, value: unknown) => string) {
  return withMarks(async (db) => {
    signal.throwIfAborted();
    const rows = db.transaction(store).objectStore(store);
    const range = IDBKeyRange.bound(scope, [...scope, []], false, true);
    const keys = rows.getAllKeys(range, limit + 1);
    const values = rows.getAll(range, limit + 1);
    await new Promise<void>((resolve, reject) => {
      rows.transaction.oncomplete = () => resolve();
      rows.transaction.onabort = () => reject(new MarksUnavailable());
    });
    signal.throwIfAborted();
    if (keys.result.length > limit) throw new SyncCapacityError();
    const snapshot = new Map<string, string>();
    for (const [i, key] of keys.result.entries()) {
      if (!Array.isArray(key) || key.length !== 3 || !fingerprint(key[2])) throw new MarksUnavailable();
      snapshot.set(key[2], encode(key[2], values.result[i]));
    }
    return snapshot;
  });
}

export function issueMarkAdapter(owner: string): SyncAdapter {
  if (!isPublicationScopeId(owner)) throw new MarksUnavailable();
  const scope = prefix(owner);
  return {
    owner,
    area: 'issue-marks',
    // Both sides of a revision conflict share one issue ID. Distinguish the
    // reviewed versions without looking up a title outside an admitted page.
    describe(id, value) {
      const mark = decode(value);
      if (mark === undefined) return '';
      return [
        shortenIdentifier(id),
        mark === true ? m.feeds_changedissue_unknown() : m.feeds_queue_read() + ' · ' + shortenIdentifier(mark),
      ].join(' · ');
    },
    read: (signal) =>
      readJournal(scope, signal, (_, mark) => {
        if (!validMark(mark)) throw new MarksUnavailable();
        return serialize(mark);
      }),
    async apply(id, expected, next, signal) {
      if (!fingerprint(id)) return false;
      const mark = next === null ? undefined : decode(next);
      if (next !== null && mark === undefined) return false;
      const key = markKey(owner, id);
      return withMarks((db) =>
        editMarks(
          db,
          (rows) => {
            const prior = rows.get(key);
            prior.onsuccess = () => {
              const current: unknown = prior.result;
              if (
                signal.aborted ||
                (current !== undefined && !validMark(current)) ||
                (current === undefined ? null : serialize(current)) !== expected
              )
                return rows.transaction.abort();
              if (mark === undefined) rows.delete(key);
              else rows.put(mark, key);
            };
          },
          signal,
        ),
      );
    },
  };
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
