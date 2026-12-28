import * as v from 'valibot';

export const noteLimit = 128;

function connect(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('rezics-reader-comparisons', 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore('notes');
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject();
    };
    request.onsuccess = () => (blocked ? request.result.close() : resolve(request.result));
  });
}

type Reference<T> = Omit<T, 'text' | 'version'>;
export type NoteChange<T> = Reference<T> & { version: string | undefined; text: string | null };
type Result<T> = { state: 'ready'; rows: T[] } | { state: 'unavailable' | 'conflict' | 'full' };
const unavailable = { state: 'unavailable' } as const;

/** Merge unrelated edits in the same transaction. Never replace an unreadable set or a newer note. */
export async function storedNotes<T extends { text: string; version: string }>(
  reader: string | ['passage', string],
  signal: AbortSignal,
  notes: v.GenericSchema<unknown, T[]>,
  keyOf: (row: Reference<T>) => string,
  change?: NoteChange<T> | NoteChange<T>[],
): Promise<Result<T>> {
  if (!(typeof reader === 'string' ? reader : reader[1]) || signal.aborted) return unavailable;
  try {
    const database = await connect();
    try {
      if (signal.aborted) return unavailable;
      return await new Promise<Result<T>>((resolve) => {
        const tx = database.transaction('notes', change ? 'readwrite' : 'readonly');
        const store = tx.objectStore('notes');
        const read = store.get(reader);
        let result: Result<T> = unavailable;
        const abort = () => {
          try {
            tx.abort();
          } catch {
            // A commit may have completed before retirement.
          }
        };
        signal.addEventListener('abort', abort, { once: true });
        const finish = (value: Result<T>) => {
          signal.removeEventListener('abort', abort);
          resolve(value);
        };
        tx.onabort = () => finish(unavailable);
        tx.oncomplete = () => finish(signal.aborted ? unavailable : result);
        read.onsuccess = () => {
          const parsed = v.safeParse(notes, read.result === undefined ? [] : read.result);
          if (!parsed.success) return;
          let rows = parsed.output;
          if (change) {
            const changes = Array.isArray(change) ? change : [change];
            const versions = new Map(rows.map((row) => [keyOf(row), row.version]));
            const touched = new Set<string>();
            const writes = [];
            for (const item of changes) {
              const { version, text } = item;
              const key = keyOf(item);
              if (touched.has(key) || versions.get(key) !== version || (text === null && !version)) {
                result = { state: 'conflict' };
                return;
              }
              touched.add(key);
              if (text !== null) writes.push({ ...item, version: crypto.randomUUID() });
            }
            const next = [...writes, ...rows.filter((row) => !touched.has(keyOf(row)))];
            if (next.length > noteLimit) {
              result = { state: 'full' };
              return;
            }
            const checked = v.safeParse(notes, next);
            if (!checked.success) return;
            rows = checked.output;
            if (rows.length) store.put(rows, reader);
            else store.delete(reader);
          }
          result = { state: 'ready', rows };
        };
      });
    } finally {
      database.close();
    }
  } catch {
    return unavailable;
  }
}
