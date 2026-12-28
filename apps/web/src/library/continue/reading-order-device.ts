import { canonicalLanguageKey } from '@rezics/definitions/language';
import * as v from 'valibot';
import { hostedId } from '../../books/reader/native-api';
import type { Locale } from '../../paraglide/runtime.js';
import {
  admittedPick,
  orderLimit,
  orderWindow,
  samePick,
  type ChapterCoordinate,
  type ReadingPick,
} from './reading-order';

export const savedOrderLimit = 8;
export const orderNameLimit = 64;
export function orderNameKey(name: string) {
  return name.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

const textKey = v.pipe(
  v.string(),
  v.maxLength(160),
  v.check((value) => {
    const [kind, source, revision, digest, ...extra] = value.split('/');
    return (
      !extra.length &&
      (kind === 'document' || kind === 'post') &&
      v.is(hostedId, source) &&
      v.is(hostedId, revision) &&
      !!digest &&
      /^[0-9a-f]{64}$/.test(digest)
    );
  }),
);
const coordinate = v.strictObject({
  subjectId: hostedId,
  catalogueId: hostedId,
  occurrence: hostedId,
  expected: v.strictObject({ release: hostedId, structure: hostedId }),
  body: textKey,
  language: v.optional(
    v.pipe(
      v.string(),
      v.maxLength(64),
      v.check((value) => canonicalLanguageKey(value) === value),
    ),
  ),
});
const namedOrder = v.strictObject({
  name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(orderNameLimit)),
  chapters: v.pipe(
    v.array(coordinate),
    v.minLength(1),
    v.maxLength(orderLimit),
    v.check((rows) =>
      rows.every(
        (row, i) =>
          rows.findIndex((peer) =>
            samePick({ ...row, language: row.language }, { ...peer, language: peer.language }),
          ) === i,
      ),
    ),
  ),
});
const orders = v.strictObject({
  version: v.nullable(v.pipe(v.string(), v.uuid())),
  rows: v.pipe(
    v.array(namedOrder),
    v.maxLength(savedOrderLimit),
    v.check((rows) => new Set(rows.map((row) => orderNameKey(row.name))).size === rows.length),
  ),
});
export type SavedOrders = v.InferOutput<typeof orders>;
export type SavedOrder = SavedOrders['rows'][number];

export function reopen(order: SavedOrder): ReadingPick[] {
  return order.chapters.map((chapter) => ({ ...chapter, language: chapter.language, direction: 'exact' }));
}

// Project only deliberately chosen coordinates. Never retain a visit's credentials, cursor, save, label or link.
function coordinateOf({ subjectId, catalogueId, occurrence, expected, body, language }: ChapterCoordinate) {
  return {
    subjectId,
    catalogueId,
    occurrence,
    expected: { release: expected.release, structure: expected.structure },
    body,
    ...(language && { language }),
  };
}

export async function keepChapters(
  picks: readonly ReadingPick[],
  viewer: string,
  locale: Locale,
  signal: AbortSignal,
  current: () => boolean,
) {
  if (!picks.length || picks.length > orderLimit) return;
  const chapters = picks.map(coordinateOf);
  // Check the exact form we will reopen. A failed or withdrawn choice must not become a silent omission.
  for (let i = 0; i < chapters.length; i += 2) {
    if (signal.aborted || !current()) return;
    const results = await Promise.all(
      chapters.slice(i, i + 2).map(async (row) => {
        const pick: ReadingPick = { ...row, language: row.language, direction: 'exact' };
        return admittedPick(pick, await orderWindow(pick, viewer, locale, signal));
      }),
    );
    if (signal.aborted || !current() || results.some((result) => result.state !== 'ready')) return;
  }
  return chapters;
}

function connect(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('rezics-reading-orders', 1);
    let blocked = false;
    open.onupgradeneeded = () => open.result.createObjectStore('readers');
    open.onblocked = () => {
      blocked = true;
      reject();
    };
    open.onerror = () => reject();
    open.onsuccess = () => (blocked ? open.result.close() : resolve(open.result));
  });
}

type Result = { state: 'ready'; saved: SavedOrders } | { state: 'conflict' | 'unavailable' };
const unavailable = { state: 'unavailable' } as const;

// Check the observed version and replace the account's bounded set in the same transaction.
export async function deviceOrders(
  viewer: string,
  signal: AbortSignal,
  current: () => boolean,
  change?: SavedOrders,
): Promise<Result> {
  const active = () => !signal.aborted && current();
  if (!viewer || !active()) return unavailable;
  try {
    const db = await connect();
    try {
      if (!active()) return unavailable;
      return await new Promise<Result>((resolve) => {
        const tx = db.transaction('readers', change ? 'readwrite' : 'readonly');
        const store = tx.objectStore('readers');
        const read = store.get(viewer);
        let result: Result = unavailable;
        const cancel = () => {
          try {
            tx.abort();
          } catch {
            /* The write may have committed already. */
          }
        };
        const finish = (value: Result) => {
          signal.removeEventListener('abort', cancel);
          resolve(active() ? value : unavailable);
        };
        signal.addEventListener('abort', cancel, { once: true });
        tx.onabort = () => finish(unavailable);
        tx.oncomplete = () => finish(result);
        read.onsuccess = () => {
          if (!active()) return cancel();
          const parsed = v.safeParse(orders, read.result === undefined ? { version: null, rows: [] } : read.result);
          if (!parsed.success) return;
          if (!change) {
            result = { state: 'ready', saved: parsed.output };
            return;
          }
          if (parsed.output.version !== change.version) {
            result = { state: 'conflict' };
            return;
          }
          const updated = v.safeParse(orders, {
            version: change.rows.length ? crypto.randomUUID() : null,
            rows: change.rows,
          });
          if (!updated.success || !active()) return;
          if (updated.output.rows.length) store.put(updated.output, viewer);
          else store.delete(viewer);
          result = { state: 'ready', saved: updated.output };
        };
      });
    } finally {
      db.close();
    }
  } catch {
    return unavailable;
  }
}
