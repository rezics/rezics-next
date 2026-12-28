import type { SyncArea } from '@rezics/operations/account-sync';
import { SyncRace, type Journal, type SyncAdapter } from './types';

export const scope = ({ owner, area, site }: Pick<SyncAdapter, 'owner' | 'area' | 'site'>) =>
  'rezics:account-sync:' + owner + ':' + area + (site ? ':' + site : '');

// Sync is on by default. Only a deliberate pause or an observed clear leaves a preference.
export function syncAllowed(key: string) {
  try {
    return !!key && localStorage.getItem(key) === null;
  } catch {
    return false;
  }
}

export function setSyncEnabled(key: string, enabled: boolean) {
  if (enabled) localStorage.removeItem(key);
  else localStorage.setItem(key, 'paused');
}

async function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('rezics-account-sync', 1);
    let blocked = false;
    request.onupgradeneeded = () => {
      request.result.createObjectStore('journals');
      request.result.createObjectStore('delivery');
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Storage in use'));
    };
    request.onsuccess = () => (blocked ? request.result.close() : resolve(request.result));
  });
}

type DeliveryHints = Partial<Record<SyncArea, { pending?: string; seen?: string }>>;
type DeliveryUpdate = { pending: SyncArea } | { seen: Map<SyncArea, string> };

// One bounded row per Website account. An edit can commit to IndexedDB when
// Web Storage is full. Never let an acknowledgment replace a concurrent edit.
export async function deliveryHints(owner: string, update?: DeliveryUpdate): Promise<DeliveryHints> {
  const db = await database();
  try {
    return await new Promise<DeliveryHints>((resolve, reject) => {
      const tx = db.transaction('delivery', update ? 'readwrite' : 'readonly');
      const store = tx.objectStore('delivery');
      const read = store.get(owner);
      let hints: DeliveryHints;
      tx.onabort = () => reject(tx.error ?? new Error('Delivery interrupted'));
      tx.oncomplete = () => resolve(hints);
      read.onsuccess = () => {
        hints = read.result ?? {};
        if (!update) return;
        if ('pending' in update) {
          (hints[update.pending] ??= {}).pending = crypto.randomUUID();
        } else {
          for (const [area, seen] of update.seen) (hints[area] ??= {}).seen = seen;
        }
        store.put(hints, owner);
      };
    });
  } finally {
    db.close();
  }
}

// Store the common ancestor, revisions, cursor and any outstanding exact retry atomically.
// A second tab can never replace a newer journal, including where Web Locks is unavailable.
export async function journal(key: string, signal: AbortSignal, updated?: Journal): Promise<Journal> {
  const db = await database();
  try {
    signal.throwIfAborted();
    return await new Promise<Journal>((resolve, reject) => {
      const tx = db.transaction('journals', updated ? 'readwrite' : 'readonly');
      const store = tx.objectStore('journals');
      const get = store.get(key);
      let result: Journal;
      let failure: unknown;
      const cancel = () => {
        try {
          tx.abort();
        } catch {
          /* Already committed. */
        }
      };
      signal.addEventListener('abort', cancel, { once: true });
      tx.onabort = () => {
        signal.removeEventListener('abort', cancel);
        reject(failure ?? tx.error ?? new Error('Sync interrupted'));
      };
      tx.oncomplete = () => {
        signal.removeEventListener('abort', cancel);
        resolve(result);
      };
      get.onsuccess = () => {
        try {
          const before: Journal = get.result ?? { stamp: null, rows: new Map() };
          if (!(before.rows instanceof Map)) throw new Error('Invalid sync history');
          result = before;
          if (updated) {
            if (before.stamp !== updated.stamp) throw new SyncRace();
            result = { ...updated, stamp: crypto.randomUUID() };
            store.put(result, key);
          }
        } catch (error) {
          failure = error;
          cancel();
        }
      };
    });
  } finally {
    db.close();
  }
}
