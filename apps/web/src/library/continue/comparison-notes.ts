import * as v from 'valibot';
import { comparisonKey } from './comparison-key';
import { passageId } from './study-deck';

export const noteLimit = 128;
export const observationLimit = 240;
export const pairRecord = v.strictObject({
  pair: v.pipe(
    v.strictTuple([comparisonKey, comparisonKey]),
    v.check(([a, b]) => passageId(a) !== passageId(b)),
  ),
  text: v.pipe(v.string(), v.trim(), v.maxLength(observationLimit)),
});
export type PairRecord = v.InferOutput<typeof pairRecord>;
const note = v.strictObject({
  ...pairRecord.entries,
  version: v.pipe(v.string(), v.uuid()),
});
export type ComparisonNote = v.InferOutput<typeof note>;

// Order matters when the reader writes about A or B.
export function pairId([a, b]: ComparisonNote['pair']) {
  return JSON.stringify([passageId(a), a.blockId, passageId(b), b.blockId]);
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
export async function comparisonNotes(
  reader: string,
  signal: AbortSignal,
  change?: Change | Change[],
): Promise<Result> {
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
          let rows = parsed.output;
          if (change) {
            const changes = Array.isArray(change) ? change : [change];
            const versions = new Map(rows.map(({ pair, version }) => [pairId(pair), version]));
            const touched = new Set<string>();
            const writes = [];
            for (const { pair, version, text } of changes) {
              const key = pairId(pair);
              if (touched.has(key) || versions.get(key) !== version || (text === null && !version)) {
                result = { state: 'conflict' };
                return;
              }
              touched.add(key);
              if (text !== null) writes.push({ pair, text, version: crypto.randomUUID() });
            }
            const next = [...writes, ...rows.filter(({ pair }) => !touched.has(pairId(pair)))];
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
