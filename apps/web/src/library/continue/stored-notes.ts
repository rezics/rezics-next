import * as v from 'valibot';
import { syncChanged, SyncCapacityError, type SyncAdapter } from '../../account-sync';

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

type Reader = string | ['passage', string];
type Incoming<T> = { key: string; expected: string | null; next: T | null };
type Reference<T> = Omit<T, 'text' | 'version'>;
export type NoteChange<T> = Reference<T> & { version: string | undefined; text: string | null };
type Result<T> = { state: 'ready'; rows: T[] } | { state: 'unavailable' | 'conflict' | 'full' };
const unavailable = { state: 'unavailable' } as const;

/** Merge unrelated edits in the same transaction. Never replace an unreadable set or a newer note. */
export async function storedNotes<T extends { text: string; version: string }>(
  reader: Reader,
  signal: AbortSignal,
  notes: v.GenericSchema<unknown, T[]>,
  keyOf: (row: Reference<T>) => string,
  change?: NoteChange<T> | NoteChange<T>[],
  incoming?: Incoming<T>,
): Promise<Result<T>> {
  if (!(typeof reader === 'string' ? reader : reader[1]) || signal.aborted) return unavailable;
  try {
    const database = await connect();
    try {
      if (signal.aborted) return unavailable;
      return await new Promise<Result<T>>((resolve) => {
        const tx = database.transaction('notes', change || incoming ? 'readwrite' : 'readonly');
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
        tx.oncomplete = () => {
          finish(signal.aborted ? unavailable : result);
          if (change && result.state === 'ready') {
            if (typeof reader === 'string') syncChanged(reader, 'comparison-notes');
            else syncChanged(reader[1], 'passage-notes');
          }
        };
        read.onsuccess = () => {
          const parsed = v.safeParse(notes, read.result === undefined ? [] : read.result);
          if (!parsed.success) return;
          let rows = parsed.output;
          let next: unknown[] | undefined;
          if (incoming) {
            const before = rows.find((row) => keyOf(row) === incoming.key);
            if ((before ? record(before) : null) !== incoming.expected) {
              result = { state: 'conflict' };
              return;
            }
            next = rows.filter((row) => keyOf(row) !== incoming.key);
            if (incoming.next) next.unshift(incoming.next);
          } else if (change) {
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
            next = [...writes, ...rows.filter((row) => !touched.has(keyOf(row)))];
          }
          if (next) {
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

function record<T extends { version: string }>({ version: _version, ...note }: T) {
  return JSON.stringify(note);
}

// Pair IDs include two ordered chapter positions. A bounded identifier leaves the entire checked
// address in the record and lets the server remember a deletion without retaining its wording.
async function recordId(key: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function noteSync<T extends { text: string; version: string }>(
  reader: Reader,
  notes: v.GenericSchema<unknown, T[]>,
  keyOf: (row: Reference<T>) => string,
  description: (row: T) => string,
): SyncAdapter {
  function decode(value: string) {
    const data = JSON.parse(value);
    if (!data || typeof data !== 'object' || Array.isArray(data) || Object.hasOwn(data, 'version')) return;
    const parsed = v.safeParse(notes, [{ ...data, version: crypto.randomUUID() }]);
    const note = parsed.success && parsed.output[0];
    return note && record(note) === value ? note : undefined;
  }

  return {
    owner: typeof reader === 'string' ? reader : reader[1],
    area: typeof reader === 'string' ? 'comparison-notes' : 'passage-notes',
    async read(signal) {
      const result = await storedNotes(reader, signal, notes, keyOf);
      if (result.state !== 'ready') throw new Error('Reading notes unavailable');
      const entries = await Promise.all(
        result.rows.map(async (row) => [await recordId(keyOf(row)), record(row)] as const),
      );
      const records = new Map(entries);
      if (signal.aborted || records.size !== entries.length) throw new Error('Reading notes changed');
      return records;
    },
    async apply(id, expected, next, signal) {
      let incoming: Incoming<T>;
      try {
        const target = next ?? expected;
        if (!target) return false;
        const note = decode(target);
        if (!note) return false;
        const key = keyOf(note);
        if ((await recordId(key)) !== id || signal.aborted) return false;
        incoming = { key, expected, next: next === null ? null : note };
      } catch {
        return false;
      }
      const result = await storedNotes(reader, signal, notes, keyOf, undefined, incoming);
      if (result.state === 'full') throw new SyncCapacityError();
      return result.state === 'ready';
    },
    describe(_id, value) {
      const note = decode(value);
      if (!note) throw new Error('Invalid reading note');
      return description(note);
    },
  };
}
