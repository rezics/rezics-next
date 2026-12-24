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
    const request = indexedDB.open('rezics-connect', 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('records');
      db.createObjectStore('summaries', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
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

export function newestFirst(a: Summary, b: Summary) {
  return (b.savedAt ?? 0) - (a.savedAt ?? 0);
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

export function listSaved(): Promise<Summary[]> {
  return transaction('readonly', (tx) => {
    const request = tx.objectStore('summaries').getAll();
    return () => request.result.sort(newestFirst);
  });
}

export async function loadSaved(id: string): Promise<ConversationImport> {
  const item = await transaction('readonly', (tx) => {
    const request = tx.objectStore('records').get(id);
    return () => request.result;
  });
  if (!item) throw new Error('This conversation was removed. Refresh the list.');
  parseConversation(item.conversation);
  return item;
}

export function updateSaved(add: RecordItem[], remove: string[]) {
  return transaction('readwrite', (tx) => {
    const summaries = tx.objectStore('summaries'),
      records = tx.objectStore('records');
    for (const { item, ...row } of add) {
      summaries.put(row);
      records.put(item, row.id);
    }
    for (const id of remove) {
      summaries.delete(id);
      records.delete(id);
    }
    return () => undefined;
  });
}
