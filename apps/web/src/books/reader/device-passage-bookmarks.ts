import * as v from 'valibot';
import { quotationLengthLimit } from '../../knowledge/quotation-location';
import { readingAddressSchema } from './checkpoint-api';
import { passageBookmarkPosition, passageBookmarkName, samePassageChapter } from './passage-bookmarks';

export const devicePassageLimit = 32;
export const devicePassageStore = 'passages';
const unavailable = { state: 'unavailable' } as const;
export const quotationSelector = v.strictObject({
  offset: v.pipe(v.number(), v.safeInteger(), v.minValue(0), v.maxValue(2097152)),
  length: v.pipe(v.number(), v.safeInteger(), v.minValue(1), v.maxValue(quotationLengthLimit)),
  sha256: v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/)),
});
const deviceAddress = readingAddressSchema({
  documentPosition: passageBookmarkPosition,
  quotation: v.exactOptional(quotationSelector),
});

const row = v.strictObject({
  id: v.pipe(v.string(), v.uuid()),
  name: passageBookmarkName,
  address: deviceAddress,
});
export const devicePassageRows = v.pipe(v.array(row), v.maxLength(devicePassageLimit));
export const devicePassageKey = (viewer: string, catalogueId: string) => JSON.stringify([viewer, catalogueId]);

export type DevicePassageAddress = v.InferOutput<typeof deviceAddress>;
export type DevicePassageBookmark = v.InferOutput<typeof row>;
type Result = { state: 'ready' | 'limit'; rows: DevicePassageBookmark[] } | typeof unavailable;
export type DevicePassageChange =
  | { kind: 'save'; name: string; address: DevicePassageAddress }
  | { kind: 'remove'; id: string };

export function openPassages(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('rezics-reader-device-passages', 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore(devicePassageStore);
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

export function sameDevicePassage(a: DevicePassageAddress, b: DevicePassageAddress) {
  return (
    samePassageChapter(a, b) &&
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
      const key = devicePassageKey(viewer, catalogueId);
      return await new Promise<Result>((resolve) => {
        const transaction = database.transaction(devicePassageStore, change ? 'readwrite' : 'readonly');
        const store = transaction.objectStore(devicePassageStore);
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
          const parsed = v.safeParse(devicePassageRows, read.result ?? []);
          if (!parsed.success || parsed.output.some(({ address }) => address.catalogueId !== catalogueId)) return;
          const rows = parsed.output;
          if (change?.kind === 'save') {
            const { address, name } = change;
            if (address.catalogueId !== catalogueId) return;
            if (rows.some((saved) => sameDevicePassage(saved.address, address))) {
              result = { state: 'ready', rows };
              return;
            }
            if (rows.length === devicePassageLimit) {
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
