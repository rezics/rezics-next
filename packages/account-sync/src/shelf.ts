import { type CompanionArea, isSyncId, syncDocumentBytes } from '@rezics/operations/account-sync';
import { type LocalChange, type SyncAdapter, SyncCapacityError, SyncRace, scope } from './core';

export type Product = {
  area: CompanionArea;
  origin: string;
  valid(id: string, value: string): boolean;
  describe(id: string, value: string, other?: string | null, expanded?: boolean): string;
};
type Items = Map<string, string>;

function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('rezics-companion', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('shelves');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  });
}

// A replica belongs to one product, site and verified subject. Never inspect the device-only collection.
export function shelf(product: Product, owner: string): SyncAdapter {
  const area = product.area;
  const key = scope({ owner, area }) + ':' + product.origin;
  function validate(items: Items) {
    if (!(items instanceof Map)) throw new Error('Unreadable account library');
    let bytes = 0;
    if (items.size > 256) throw new SyncCapacityError();
    for (const [id, value] of items) {
      const size = syncDocumentBytes(value);
      if (!isSyncId(id) || !size || !product.valid(id, value)) throw new Error('Invalid library entry');
      bytes += size;
    }
    if (bytes > 4 * 1024 * 1024) throw new SyncCapacityError();
  }
  async function access(signal: AbortSignal, edits?: readonly LocalChange[]) {
    const db = await database();
    try {
      signal.throwIfAborted();
      return await new Promise<Items>((resolve, reject) => {
        const tx = db.transaction('shelves', edits ? 'readwrite' : 'readonly');
        const store = tx.objectStore('shelves');
        const request = store.get(key);
        let items: Items;
        let error: unknown;
        const cancel = () => {
          try {
            tx.abort();
          } catch {
            /* Already completed. */
          }
        };
        signal.addEventListener('abort', cancel, { once: true });
        tx.onabort = () => {
          signal.removeEventListener('abort', cancel);
          reject(error ?? tx.error ?? new Error('Account storage closed'));
        };
        tx.oncomplete = () => {
          signal.removeEventListener('abort', cancel);
          resolve(items);
        };
        request.onsuccess = () => {
          try {
            items = request.result === undefined ? new Map<string, string>() : request.result;
            validate(items);
            if (edits) {
              for (const { id, prior, next } of edits) {
                if ((items.get(id) ?? null) !== prior) throw new SyncRace();
                if (next === null) items.delete(id);
                else items.set(id, next);
              }
              validate(items);
              store.put(items, key);
            }
          } catch (cause) {
            error = cause;
            cancel();
          }
        };
      });
    } finally {
      db.close();
    }
  }
  return {
    owner,
    area,
    site: product.origin,
    describe: product.describe,
    read: (signal) => access(signal),
    async apply(id, expected, next, signal) {
      await access(signal, [{ id, prior: expected, next }]);
      return true;
    },
    async applyBatch(changes, signal) {
      await access(signal, changes);
      return true;
    },
  };
}
