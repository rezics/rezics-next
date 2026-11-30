import * as v from 'valibot';
import { quotationLengthLimit } from '../../knowledge/quotation-location';
import { passageBookmarkAddress, passageBookmarkName } from './passage-bookmarks';

const limit = 32;
const storeName = 'passages';
const unavailable = { state: 'unavailable' } as const;
const quotation = v.strictObject({
  offset: v.pipe(v.number(), v.safeInteger(), v.minValue(0), v.maxValue(2097152)),
  length: v.pipe(v.number(), v.safeInteger(), v.minValue(1), v.maxValue(quotationLengthLimit)),
  sha256: v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/)),
});
const deviceAddress = v.strictObject({ ...passageBookmarkAddress.entries, quotation: v.exactOptional(quotation) });

const row = v.strictObject({
  id: v.pipe(v.string(), v.uuid()),
  name: passageBookmarkName,
  address: deviceAddress,
});
const collection = v.pipe(v.array(row), v.maxLength(limit));

export type DevicePassageAddress = v.InferOutput<typeof deviceAddress>;
export type DevicePassageBookmark = v.InferOutput<typeof row>;
type Result = { state: 'ready' | 'limit'; rows: DevicePassageBookmark[] } | typeof unavailable;
export type DevicePassageChange =
  | { kind: 'save'; name: string; address: DevicePassageAddress }
  | { kind: 'remove'; id: string };

function openPassages(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('rezics-reader-device-passages', 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onblocked = () => {
      blocked = true;
      reject();
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
  });
}

function samePosition(a: DevicePassageAddress, b: DevicePassageAddress) {
  return (
    a.publicationRevisionId === b.publicationRevisionId &&
    a.occurrenceId === b.occurrenceId &&
    a.bodyLanguage === b.bodyLanguage &&
    a.targetPostId === b.targetPostId &&
    a.targetRevisionId === b.targetRevisionId &&
    a.targetSha256 === b.targetSha256 &&
    a.documentPosition.blockId === b.documentPosition.blockId &&
    a.quotation?.offset === b.quotation?.offset &&
    a.quotation?.length === b.quotation?.length &&
    a.quotation?.sha256 === b.quotation?.sha256
  );
}

/** Mutate only one device-local viewer and catalogue bucket. Stored rows contain no book text. */
export async function devicePassageBookmarks(
  viewer: string,
  catalogueId: string,
  signal: AbortSignal,
  change?: DevicePassageChange,
): Promise<Result> {
  if (!viewer || signal.aborted) return unavailable;
  try {
    const database = await openPassages();
    try {
      if (signal.aborted) return unavailable;
      const key = JSON.stringify([viewer, catalogueId]);
      return await new Promise<Result>((resolve) => {
        const transaction = database.transaction(storeName, change ? 'readwrite' : 'readonly');
        const store = transaction.objectStore(storeName);
        const read = store.get(key);
        let result: Result = unavailable;
        const abort = () => {
          try {
            transaction.abort();
          } catch {
            // A transaction completed before the originating view retired.
          }
        };
        signal.addEventListener('abort', abort, { once: true });
        const done = (value: Result) => {
          signal.removeEventListener('abort', abort);
          resolve(value);
        };
        transaction.onabort = () => done(unavailable);
        transaction.oncomplete = () => done(signal.aborted ? unavailable : result);
        read.onsuccess = () => {
          const parsed = v.safeParse(collection, read.result ?? []);
          if (!parsed.success || parsed.output.some(({ address }) => address.catalogueId !== catalogueId)) return;
          const rows = parsed.output;
          if (change?.kind === 'save') {
            const { address, name } = change;
            if (address.catalogueId !== catalogueId) return;
            if (rows.some((saved) => samePosition(saved.address, address))) {
              result = { state: 'ready', rows };
              return;
            }
            if (rows.length === limit) {
              result = { state: 'limit', rows };
              return;
            }
            const saved = v.safeParse(row, { id: crypto.randomUUID(), name: name.trim(), address });
            if (!saved.success) return;
            rows.unshift(saved.output);
            store.put(rows, key);
          } else if (change?.kind === 'remove') {
            const index = rows.findIndex(({ id }) => id === change.id);
            if (index !== -1) {
              rows.splice(index, 1);
              if (rows.length) store.put(rows, key);
              else store.delete(key);
            }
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
