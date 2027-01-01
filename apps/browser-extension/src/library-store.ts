import { deviceChanged } from './device-changes';
import type { ConversationImport } from '@rezics/conversation-export';
import { parseConversation } from '@rezics/document/conversation';

export interface Summary {
  id: string;
  title: string;
  count: number;
  source: string;
  size: number;
  edited: boolean;
  excerpt: boolean;
  originals: number;
  current?: number;
  savedAt?: number;
}
export interface RecordItem extends Summary {
  item: ConversationImport;
}

async function digest(bytes: BufferSource) {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (x) => x.toString(16).padStart(2, '0')).join('');
}

export async function identify(item: ConversationImport): Promise<RecordItem> {
  const { conversation, currentId } = item;
  const media = [];
  let size = 0;
  for (const { file, messageId, name } of item.media ?? []) {
    size += file.size;
    media.push([messageId, name, await digest(await file.arrayBuffer())]);
  }
  const bytes = new TextEncoder().encode(JSON.stringify([conversation, currentId, media]));
  return {
    id: await digest(bytes),
    title: conversation.title,
    count: conversation.messages.length,
    current: conversation.messages.findIndex((message) => message.id === currentId) + 1 || undefined,
    edited: !!conversation.edited,
    excerpt: !!conversation.excerpt,
    originals: media.length,
    source: conversation.source?.trim() || 'Source unavailable',
    size: size + bytes.byteLength,
    item,
  };
}

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('rezics-connect', 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('records')) db.createObjectStore('records');
      const summaries = db.objectStoreNames.contains('summaries')
        ? request.transaction!.objectStore('summaries')
        : db.createObjectStore('summaries', { keyPath: 'id' });
      summaries.createIndex('timeline', ['savedAt', 'id']);
    };
    let blocked = false;
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Close other Connect windows and try again.'));
    };
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  });
}

async function transaction<T>(mode: IDBTransactionMode, run: (tx: IDBTransaction) => () => T) {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(['summaries', 'records'], mode);
      tx.onabort = () => reject(tx.error ?? new Error('Storage unavailable. Try a file export instead.'));
      try {
        const result = run(tx);
        tx.oncomplete = () => resolve(result());
      } catch (error) {
        tx.abort();
        reject(error);
      }
    });
  } finally {
    db.close();
  }
}

export type SavedCursor = [number, string];
export const savedPageSize = 20;

export function newestFirst(a: Summary, b: Summary) {
  return (b.savedAt ?? 0) - (a.savedAt ?? 0) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
}

export function matchesSaved(row: Summary, term: string) {
  return (row.title + ' ' + row.source).toLowerCase().includes(term);
}

export function savedPage(matches: Summary[]) {
  const last = matches[savedPageSize - 1];
  const next: SavedCursor | undefined = last && matches.length > savedPageSize ? [last.savedAt!, last.id] : undefined;
  return { entries: matches.slice(0, savedPageSize), next };
}

// Search only saved summaries. A sparse query yields between short transactions.
export async function searchSaved(query: string, after?: SavedCursor, signal?: AbortSignal) {
  const term = query.trim().toLowerCase();
  const matches: Summary[] = [];
  do {
    signal?.throwIfAborted();
    const range = after && IDBKeyRange.upperBound(after, true);
    after = await transaction('readonly', (tx) => {
      const cursor = tx.objectStore('summaries').index('timeline').openCursor(range, 'prev');
      let examined = 0;
      let resume: SavedCursor | undefined;
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (!row || signal?.aborted) return;
        if (matchesSaved(row.value, term)) matches.push(row.value);
        if (matches.length > savedPageSize) return;
        if (++examined === 64) resume = row.key as SavedCursor;
        else row.continue();
      };
      return () => resume;
    });
  } while (after);
  signal?.throwIfAborted();
  return savedPage(matches);
}

export function recordDetails(row: Summary) {
  return [
    row.source,
    row.count + (row.count === 1 ? ' message' : ' messages'),
    row.excerpt && 'Excerpt',
    row.edited && 'Edited',
    row.current && row.current !== row.count && 'Current #' + row.current,
    row.originals && row.originals + (row.originals === 1 ? ' original file' : ' original files'),
  ]
    .filter(Boolean)
    .join(' · ');
}

// Select all includes every matching summary. Read the inventory in short
// batches and abandon a superseded read before opening another transaction.
export async function listSaved(signal?: AbortSignal): Promise<Summary[]> {
  const rows: Summary[] = [];
  let after: string | undefined;
  for (;;) {
    signal?.throwIfAborted();
    const batch: Summary[] = await transaction('readonly', (tx) => {
      const request = tx.objectStore('summaries').getAll(after ? IDBKeyRange.lowerBound(after, true) : undefined, 64);
      return () => request.result;
    });
    rows.push(...batch);
    if (batch.length < 64) return rows.sort(newestFirst);
    after = batch.at(-1)!.id;
  }
}

export async function loadSaved(id: string): Promise<ConversationImport> {
  const item = await transaction('readonly', (tx) => {
    const request = tx.objectStore('records').get(id);
    return () => request.result;
  });
  if (!item) throw new Error('This conversation was removed.');
  parseConversation(item.conversation);
  return item;
}

export function updateSaved(add: RecordItem[], remove: string[]) {
  return transaction('readwrite', (tx) => {
    tx.addEventListener('complete', () => deviceChanged('conversations'));
    const summaries = tx.objectStore('summaries'),
      records = tx.objectStore('records');
    for (const { item, ...row } of add) {
      summaries.put({ ...row, savedAt: row.savedAt ?? Date.now() });
      records.put(item, row.id);
    }
    for (const id of remove) {
      summaries.delete(id);
      records.delete(id);
    }
    return () => undefined;
  });
}
