import { documentTextWithoutSpoilers, normalizeDocument, parseDocument, type DocumentSnapshot } from '@rezics/document';
import { hostedImportLimits } from '../studio/hosted-import-archive';
import { hasMemoSpoiler } from './memo-import-text';
import { memoPortableBytes } from './memo-portable-format';
import { readMemoDocument } from './memo-text-file';
import { isKnowledgeId } from './private-knowledge';

const storeName = 'memos';
const maximum = 128;
export type DeviceHead = { id: string; version: string; updated: number };
type Stored = DeviceHead & { data: Blob };
export type DeviceEntry = DeviceHead & { text: string; concealed: boolean };
export type DeviceFailure = 'unavailable' | 'changed' | 'invalid' | 'full';
type Failed = { state: DeviceFailure };
type Change = { save: DocumentSnapshot; previous?: DeviceHead | undefined } | { remove: DeviceHead };

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('rezics-visitor-memos', 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore(storeName, { keyPath: 'id' });
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Visitor storage blocked'));
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => (blocked ? request.result.close() : resolve(request.result));
  });
}

function valid(row: Stored) {
  return (
    row &&
    isKnowledgeId(row.id) &&
    isKnowledgeId(row.version) &&
    Number.isSafeInteger(row.updated) &&
    row.updated > 0 &&
    row.updated <= 8.64e15 &&
    row.data instanceof Blob &&
    row.data.size > 0 &&
    row.data.size <= hostedImportLimits.sourceBytes
  );
}

// Blob sizes let a write check the total without parsing any other memo.
async function transact<T>(
  current: () => boolean,
  change: boolean,
  select: (store: IDBObjectStore) => IDBRequest<Stored[]>,
  apply: (store: IDBObjectStore, result: Stored[]) => T,
): Promise<T | Failed> {
  const db = await open();
  try {
    if (!current()) return { state: 'unavailable' };
    return await new Promise<T | Failed>((resolve, reject) => {
      const tx = db.transaction(storeName, change ? 'readwrite' : 'readonly');
      const store = tx.objectStore(storeName);
      const request = select(store);
      let result: T | Failed = { state: 'unavailable' };
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => resolve(result);
      request.onsuccess = () => {
        if (current()) result = apply(store, request.result);
      };
    });
  } finally {
    db.close();
  }
}

function entries(store: IDBObjectStore) {
  return store.getAll(undefined, maximum + 1);
}

function decode(text: string, bytes: number) {
  const body = normalizeDocument(parseDocument(JSON.parse(text)));
  // Validate destinations and structure through the same reader as a visitor file.
  // Keep the original editable snapshot separate from a private copy's fresh unit IDs.
  const projection = readMemoDocument(body, bytes);
  return { body, ...projection };
}

export async function deviceEntries(current: () => boolean) {
  try {
    const result = await transact(current, false, entries, (_, rows) => ({ state: 'ready' as const, rows }));
    if (result.state !== 'ready') return result;
    const { rows } = result;
    if (rows.length > maximum) return { state: 'unavailable' } as const;
    const items: DeviceEntry[] = [];
    let skipped = false;
    let size = 0;
    for (const row of rows) {
      if (!current()) return { state: 'unavailable' } as const;
      if (!valid(row) || size + row.data.size > memoPortableBytes) {
        skipped = true;
        continue;
      }
      size += row.data.size;
      try {
        const { body } = decode(await row.data.text(), row.data.size);
        items.push({
          id: row.id,
          version: row.version,
          updated: row.updated,
          text: documentTextWithoutSpoilers(body).trim(),
          concealed: hasMemoSpoiler(body.doc),
        });
      } catch {
        skipped = true;
      }
    }
    return { state: 'ready', items: items.sort((a, b) => b.updated - a.updated), skipped } as const;
  } catch {
    return { state: 'unavailable' } as const;
  }
}

function matches(row: Stored | undefined, head: DeviceHead) {
  return !!row && valid(row) && row.id === head.id && row.version === head.version;
}

/** A title, date or list position never selects a memo. Recheck the exact version on every use. */
export async function readDeviceMemo(head: DeviceHead, current: () => boolean) {
  try {
    const result = await transact(
      current,
      false,
      (store) => store.getAll(head.id, 1),
      (_, [row]) => (row && matches(row, head) ? ({ state: 'ready', row } as const) : ({ state: 'changed' } as const)),
    );
    if (result.state !== 'ready') return result;
    const data = result.row.data;
    const text = await data.text();
    if (current()) return { state: 'ready', ...decode(text, data.size) } as const;
  } catch {
    // Never substitute the previous selection after a failed read.
  }
  return { state: 'unavailable' } as const;
}

export async function changeDeviceMemo(
  change: Change,
  current: () => boolean,
): Promise<{ state: 'saved'; head: DeviceHead } | { state: 'removed' } | Failed> {
  let data: Blob | undefined;
  if ('save' in change) {
    try {
      const text = JSON.stringify(normalizeDocument(change.save));
      data = new Blob([text]);
      if (data.size > hostedImportLimits.sourceBytes) return { state: 'invalid' };
      readMemoDocument(change.save, data.size);
    } catch {
      return { state: 'invalid' };
    }
  }
  try {
    return await transact(current, true, entries, (store, rows) => {
      const previous = 'save' in change ? change.previous : change.remove;
      const prior = rows.find((item) => item.id === previous?.id);
      if (previous && !matches(prior, previous)) return { state: 'changed' } as const;
      if ('remove' in change) {
        store.delete(change.remove.id);
        return { state: 'removed' } as const;
      }
      if (!data || !rows.every(valid)) return { state: 'unavailable' } as const;
      const other = rows.filter((item) => item !== prior);
      if (other.length >= maximum || other.reduce((sum, item) => sum + item.data.size, data.size) > memoPortableBytes)
        return { state: 'full' } as const;
      const head = { id: previous?.id ?? crypto.randomUUID(), version: crypto.randomUUID(), updated: Date.now() };
      if (previous) store.put({ ...head, data });
      else store.add({ ...head, data });
      return { state: 'saved', head } as const;
    });
  } catch {
    return { state: 'unavailable' };
  }
}
