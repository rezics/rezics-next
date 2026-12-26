import type { Clipping } from '@rezics/web-clipper';

export interface SavedClip extends Clipping {
  id: string;
  revision: number;
  note: string;
  tags: string;
  subjectId: string;
  // Recognition cue from the suggestion the reader chose. Only subjectId determines a destination.
  subjectHint?: string;
  subjectTie?: boolean;
}

export const clipPageSize = 20;

export interface Entry {
  matchedNote: boolean;
  id: string;
  title: string;
  site: string;
  mode: Clipping['mode'];
  subjectHint?: string;
  captured: string;
  passage: string;
  tags: string;
}

export function draft(value: Clipping): SavedClip {
  return { ...value, id: crypto.randomUUID(), revision: 0, note: '', tags: '', subjectId: '' };
}

function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('rezics-clips', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('clips', { keyPath: 'id' }).createIndex('captured', 'captured');
    };
    request.onerror = () => reject(Error('Cannot open local clips. Check browser storage.'));
    request.onsuccess = () => resolve(request.result);
  });
}

async function transaction<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore, done: (value: T) => void, fail: (message: string) => void) => void,
) {
  const db = await database();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('clips', mode);
      let result: T;
      let failure = 'Could not access clips. Check available storage and try again.';
      tx.onabort = () => reject(Error(failure));
      tx.oncomplete = () => resolve(result);
      work(
        tx.objectStore('clips'),
        (value) => {
          result = value;
        },
        (message) => {
          failure = message;
          tx.abort();
        },
      );
    });
  } finally {
    db.close();
  }
}

export function getClip(id: string) {
  return transaction<SavedClip>('readonly', (store, done, fail) => {
    const request = store.get(id);
    request.onsuccess = () => {
      if (!request.result) fail('This clip was deleted. Refresh the list.');
      else done(request.result);
    };
  });
}

// Compare in the same write transaction. Another panel may have edited or removed this note.
export function updateClip(clip: SavedClip, remove = false) {
  return transaction<SavedClip>('readwrite', (store, done, fail) => {
    const request = store.get(clip.id);
    request.onsuccess = () => {
      if ((request.result?.revision ?? 0) !== clip.revision)
        return fail('The saved version changed. Copy your edits and reopen it.');
      const next = { ...clip, revision: clip.revision + 1 };
      if (remove) store.delete(clip.id);
      else store.put(next);
      done(next);
    };
  });
}

export function matchingEntry(item: SavedClip, term: string): Entry | undefined {
  const { id, title, site, captured, tags, mode, subjectHint } = item;
  const matchedNote = !!term && item.note.toLowerCase().includes(term);
  if (
    !term ||
    matchedNote ||
    [
      title,
      site,
      tags,
      item.url,
      item.quote?.exact ?? '',
      item.markdown,
      item.author,
      subjectHint ?? '',
      item.subjectId,
    ].some((value) => value.toLowerCase().includes(term))
  )
    return {
      id,
      title,
      site: site.trim() || new URL(item.url).host,
      captured,
      mode,
      subjectHint,
      matchedNote,
      tags,
      passage: item.quote ? item.quote.exact.slice(0, 126) + (item.quote.exact.length > 126 ? '…' : '') : '',
    };
}

export function listClips(query: string, start: number) {
  const term = query.trim().toLowerCase();
  return transaction<{ entries: Entry[]; more: boolean }>('readonly', (store, done) => {
    const entries: Entry[] = [];
    const cursor = store.index('captured').openCursor(null, 'prev');
    let offset = 0;
    cursor.onsuccess = () => {
      const row = cursor.result;
      if (!row) return done({ entries, more: false });
      const item = row.value as SavedClip;
      const entry = matchingEntry(item, term);
      if (entry && offset++ >= start) {
        if (entries.length === clipPageSize) return done({ entries, more: true });
        entries.push(entry);
      }
      row.continue();
    };
  });
}
