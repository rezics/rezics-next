import * as v from 'valibot';
import { hostedId } from '../../books/reader/native-api';
import { passageId } from './study-deck';

export const noteLimit = 128;
export const observationLimit = 240;
const key = v.strictObject({ catalogueId: hostedId, publicationRevisionId: hostedId, id: hostedId });
const note = v.strictObject({
  pair: v.pipe(
    v.strictTuple([key, key]),
    v.check(([a, b]) => passageId(a) !== passageId(b)),
  ),
  text: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(observationLimit)),
  version: v.pipe(v.string(), v.uuid()),
});
export type ComparisonNote = v.InferOutput<typeof note>;

// Order matters when the reader writes about A or B.
export function pairId([a, b]: ComparisonNote['pair']) {
  return passageId(a) + '/' + passageId(b);
}

const notes = v.pipe(
  v.array(note),
  v.maxLength(noteLimit),
  v.check((rows) => new Set(rows.map(({ pair }) => pairId(pair))).size === rows.length),
);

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

type Change = { pair: ComparisonNote['pair']; version: string | undefined; text: string | null };
type Result = { state: 'ready'; rows: ComparisonNote[] } | { state: 'unavailable' | 'conflict' | 'full' };
const unavailable = { state: 'unavailable' } as const;

/** Merge unrelated edits in the same transaction. Never replace an unreadable set or a newer note. */
export async function comparisonNotes(reader: string, signal: AbortSignal, change?: Change): Promise<Result> {
  if (!reader || signal.aborted) return unavailable;
  try {
    const database = await connect();
    try {
      if (signal.aborted) return unavailable;
      return await new Promise<Result>((resolve) => {
        const tx = database.transaction('notes', change ? 'readwrite' : 'readonly');
        const store = tx.objectStore('notes');
        const read = store.get(reader);
        let result: Result = unavailable;
        const abort = () => {
          try {
            tx.abort();
          } catch {
            // A commit may have completed before retirement.
          }
        };
        signal.addEventListener('abort', abort, { once: true });
        const finish = (value: Result) => {
          signal.removeEventListener('abort', abort);
          resolve(value);
        };
        tx.onabort = () => finish(unavailable);
        tx.oncomplete = () => finish(signal.aborted ? unavailable : result);
        read.onsuccess = () => {
          const parsed = v.safeParse(notes, read.result === undefined ? [] : read.result);
          if (!parsed.success) return;
          const rows = parsed.output;
          if (change) {
            const { pair, version, text } = change;
            const index = rows.findIndex((row) => pairId(row.pair) === pairId(pair));
            if (rows[index]?.version !== version || (text === null && index < 0)) {
              result = { state: 'conflict' };
              return;
            }
            if (index >= 0) rows.splice(index, 1);
            if (text !== null) {
              if (rows.length >= noteLimit) {
                result = { state: 'full' };
                return;
              }
              const next = v.safeParse(note, { pair, text, version: crypto.randomUUID() });
              if (!next.success) return;
              rows.unshift(next.output);
            }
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
