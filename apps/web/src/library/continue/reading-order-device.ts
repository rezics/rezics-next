import * as v from 'valibot';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { SyncCapacityError, syncChanged, type SyncAdapter } from '../../account-sync';
import { orderedChapter } from './chapter-coordinate';
import type { Locale } from '../../paraglide/runtime.js';
import { deviceOrderCopy } from './reading-order-device-copy';
import { readingOrderCopy } from './reading-order-copy';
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

const namedOrder = v.strictObject({
  name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(orderNameLimit)),
  chapters: v.pipe(
    v.array(orderedChapter),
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
const uuid = v.pipe(v.string(), v.uuid());
const orders = v.strictObject({
  version: v.nullable(uuid),
  rows: v.pipe(
    v.array(v.strictObject({ ...namedOrder.entries, id: v.optional(uuid, () => crypto.randomUUID()) })),
    v.maxLength(savedOrderLimit),
    v.check((rows) => new Set(rows.map((row) => row.id)).size === rows.length),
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

type Result = { state: 'ready'; saved: SavedOrders } | { state: 'conflict' | 'unavailable' | 'capacity' };
const unavailable = { state: 'unavailable' } as const;

// Compare the local version or one synchronized order and write in the same transaction.
async function accessOrders(
  viewer: string,
  signal: AbortSignal,
  current: () => boolean,
  edit?: (old: SavedOrders) => SavedOrder[] | 'conflict' | 'capacity',
  local = false,
): Promise<Result> {
  const active = () => !signal.aborted && current();
  if (!viewer || !active()) return unavailable;
  try {
    const db = await connect();
    try {
      if (!active()) return unavailable;
      return await new Promise<Result>((resolve) => {
        const tx = db.transaction('readers', 'readwrite');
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
        tx.oncomplete = () => {
          if (local && edit && result.state === 'ready') syncChanged(viewer, 'reading-orders');
          finish(result);
        };
        read.onsuccess = () => {
          if (!active()) return cancel();
          const parsed = v.safeParse(orders, read.result === undefined ? { version: null, rows: [] } : read.result);
          if (!parsed.success) return;
          if (!edit) {
            // Bind a device-only row to a stable identity on first access. Its name can change.
            if (read.result?.rows.some((row: { id?: string }) => row.id === undefined))
              store.put(parsed.output, viewer);
            result = { state: 'ready', saved: parsed.output };
            return;
          }
          const rows = edit(parsed.output);
          if (typeof rows === 'string') {
            result = { state: rows };
            return;
          }
          const updated = v.safeParse(orders, {
            version: rows.length ? crypto.randomUUID() : null,
            rows,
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

export function deviceOrders(viewer: string, signal: AbortSignal, current: () => boolean, change?: SavedOrders) {
  return accessOrders(
    viewer,
    signal,
    current,
    change ? (old) => (old.version === change.version ? change.rows : 'conflict') : undefined,
    true,
  );
}

function encode({ name, chapters }: v.InferOutput<typeof namedOrder>) {
  return JSON.stringify({ name, chapters });
}
function decode(value: string) {
  try {
    const order = v.parse(namedOrder, JSON.parse(value));
    if (encode(order) === value) return order;
  } catch {
    // An invalid account value cannot supply a local title or replace an order.
  }
}

export function readingOrderSync(owner: string, locale: Locale, displayed: readonly ReadingPick[] = []): SyncAdapter {
  return {
    owner,
    area: 'reading-orders',
    async read(signal) {
      const result = await accessOrders(owner, signal, () => true);
      if (result.state !== 'ready') throw new Error('Reading orders unavailable');
      return new Map(result.saved.rows.map((row) => [row.id, encode(row)]));
    },
    async apply(id, expected, next, signal) {
      if (!v.is(uuid, id)) return false;
      const order = next === null ? null : decode(next);
      if (order === undefined) return false;
      const result = await accessOrders(
        owner,
        signal,
        () => true,
        ({ rows }) => {
          const current = rows.find((row) => row.id === id);
          if ((current ? encode(current) : null) !== expected) return 'conflict';
          if (!order) return rows.filter((row) => row.id !== id);
          if (current) return rows.map((row) => (row === current ? { ...order, id } : row));
          if (rows.length >= savedOrderLimit) return 'capacity';
          return [...rows, { ...order, id }];
        },
      );
      if (result.state === 'capacity') throw new SyncCapacityError();
      return result.state === 'ready';
    },
    describe(id, value, other) {
      const order = decode(value);
      if (!order) return shortenIdentifier(id);
      const alternative = other ? decode(other) : undefined;
      const count = deviceOrderCopy[locale].chapters + ' ' + order.chapters.length;
      if (!alternative || JSON.stringify(order.chapters) === JSON.stringify(alternative.chapters))
        return order.name + ' · ' + count;

      // Refer to the reader's visible numbered choices without fetching titles for unverified copies.
      const both = [...order.chapters, ...alternative.chapters];
      const position = (row: SavedOrder['chapters'][number]) =>
        displayed.findIndex((pick) => samePick(pick, { ...row, language: row.language })) + 1;
      if (both.every(position))
        return order.name + ' · ' + readingOrderCopy[locale].title + ' ' + order.chapters.map(position).join(' → ');
      const identity = ({ occurrence, subjectId, catalogueId, expected, body }: SavedOrder['chapters'][number]) =>
        [occurrence, subjectId, catalogueId, expected.release, expected.structure, body].join('/');
      const peers = both.map(identity);
      const sequence = order.chapters.map((row) =>
        [row.language, shortenIdentifier(identity(row), peers)].filter(Boolean).join(' '),
      );
      return order.name + ' · ' + sequence.join(' → ');
    },
    merge(_id, base, local, remote) {
      // Renaming and replacing the sequence are independent edits. Never splice two chapter sequences.
      if (!base || !local || !remote) return;
      const before = decode(base),
        here = decode(local),
        there = decode(remote);
      if (!before || !here || !there) return;
      if (here.name !== before.name && there.name !== before.name && here.name !== there.name) return;
      const old = JSON.stringify(before.chapters),
        a = JSON.stringify(here.chapters),
        b = JSON.stringify(there.chapters);
      if (a !== old && b !== old && a !== b) return;
      return encode({
        name: here.name !== before.name ? here.name : there.name,
        chapters: a !== old ? here.chapters : there.chapters,
      });
    },
  };
}
