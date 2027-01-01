import { deviceChanged } from '../device-changes';
import type { Clipping } from '@rezics/web-clipper';
import { carry, type Transfer } from './snapshots';
import { setLimit, validSelection } from './selection';
import {
  readingParts,
  readingPartSize,
  excerpt,
  highlightError,
  location,
  savedText,
  type Highlight,
} from './highlights';
import { placeLabel, progress, type ReadingPlace } from './position';

export interface SavedClip extends Clipping {
  id: string;
  revision: number;
  highlights?: Highlight[];
  reading?: ReadingPlace;
  highlightDraft?: Highlight;
  originalTitle: string;
  note: string;
  tags: string;
  subjectId: string;
  // Recognition cue from the suggestion the reader chose. Only subjectId determines a destination.
  subjectHint?: string;
  subjectTie?: boolean;
}

export const clipPageSize = 20;
export const setPageSize = 10;

export interface ResearchSet {
  key: string;
  name: string;
  revision: string;
  ids: string[];
  place?: { id: string; part: number };
}

export interface Entry {
  revision: number;
  canQueue?: boolean;
  highlight?: { start: number; end: number; exact: string; label: string; note: string; revision: number };
  highlightCount?: number;
  matchedNote: boolean;
  reading?: ReadingPlace;
  resume?: string;
  hasDraft?: boolean;
  address?: string;
  id: string;
  title: string;
  originalTitle?: string;
  site: string;
  host: string;
  mode: Clipping['mode'];
  subjectHint?: string;
  captured: string;
  passage: string;
  tags: string;
}

export function draft(value: Clipping): SavedClip {
  return {
    ...value,
    originalTitle: value.title,
    id: crypto.randomUUID(),
    revision: 0,
    note: '',
    tags: '',
    subjectId: '',
  };
}

export function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('rezics-clips', 4);
    request.onupgradeneeded = () => {
      const db = request.result;
      const clips = db.createObjectStore('clips', { keyPath: 'id' });
      clips.createIndex('timeline', ['captured', 'id']);
      clips.createIndex('content', ['url', 'mode', 'markdown']);
      // Only queued clips contribute keys. Advancing through a copy preserves its place in the list.
      clips.createIndex('later', ['reading.added', 'id']);
      db.createObjectStore('sets', { keyPath: 'key' });
      db.createObjectStore('selections', { keyPath: 'key' });
    };
    let blocked = false;
    request.onblocked = () => {
      blocked = true;
      reject(Error('Close other Connect windows and try again.'));
    };
    request.onerror = () => reject(Error('Cannot open local clips. Check browser storage.'));
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
  });
}

export async function transaction<T>(
  name: 'clips' | 'sets' | 'selections' | ['clips', 'sets'] | ['selections', 'clips'],
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore, done: (value: T) => void, fail: (message: string | Error) => void) => void,
) {
  const db = await database();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(name, mode);
      let result: T;
      let failure = Error('Could not access clips. Check available storage and try again.');
      tx.onabort = () => reject(failure);
      tx.oncomplete = () => resolve(result);
      work(
        tx.objectStore(typeof name === 'string' ? name : name[0]),
        (value) => {
          result = value;
        },
        (message) => {
          failure = typeof message === 'string' ? Error(message) : message;
          tx.abort();
        },
      );
    });
  } finally {
    db.close();
  }
}

export function getClip(id: string) {
  return transaction<SavedClip>('clips', 'readonly', (store, done, fail) => {
    const request = store.get(id);
    request.onsuccess = () => {
      if (!request.result) fail('This clip was deleted.');
      else done(request.result);
    };
  });
}

export class SetChanged extends Error {
  constructor() {
    super('This set changed. Choose it again in Research sets to read its current copies.');
  }
}

// Read one consistent snapshot, including holes. Never substitute a different clip from the same source.
export function readSelection(selection: string[] | ResearchSet, member?: string) {
  const ids = Array.isArray(selection) ? selection : selection.ids;
  const stores: 'clips' | ['clips', 'sets'] = Array.isArray(selection) ? 'clips' : ['clips', 'sets'];
  return transaction<Map<string, SavedClip>>(stores, 'readonly', (store, done, fail) => {
    if (!validSelection(ids) || (member !== undefined && !ids.includes(member)))
      return fail('Check the selection before reviewing it.');
    if (!Array.isArray(selection)) {
      const set = store.transaction.objectStore('sets').get(selection.key);
      set.onsuccess = () => {
        const conflict = setConflict(selection, set.result);
        if (conflict) fail(new SetChanged());
      };
    }
    const clips = new Map<string, SavedClip>();
    for (const id of member === undefined ? ids : [member]) {
      const request = store.get(id);
      request.onsuccess = () => {
        if (request.result) clips.set(id, request.result);
      };
    }
    done(clips);
  });
}

export function copyAnnotation(request: Transfer) {
  return transaction<SavedClip>('clips', 'readwrite', (store, done, fail) => {
    const source = store.get(request.source.id);
    const target = store.get(request.target.id);
    target.onsuccess = () => {
      try {
        const next = carry(request, source.result, target.result);
        store.put(next);
        store.transaction.addEventListener('complete', () => deviceChanged('clips'));
        done(next);
      } catch (error) {
        fail(error instanceof Error ? error.message : 'Could not update the saved copy.');
      }
    };
  });
}

export type Duplicate = { duplicate: SavedClip };

export function sameCapture(a: SavedClip, b: SavedClip) {
  return a.url === b.url && a.mode === b.mode && a.markdown === b.markdown;
}

// Compare in the same write transaction. Another panel may have edited or removed this note.
export function updateClip(clip: SavedClip, action: 'save' | 'delete' | 'duplicate' = 'save') {
  return transaction<SavedClip | Duplicate>('clips', 'readwrite', (store, done, fail) => {
    const request = store.get(clip.id);
    request.onsuccess = () => {
      if ((request.result?.revision ?? 0) !== clip.revision)
        return fail('The saved version changed. Copy your edits and reopen it.');
      if (action !== 'delete' && clip.highlights?.length) {
        const error = highlightError(savedText(clip), clip.highlights);
        if (error) return fail(error);
      }
      const next = { ...clip, revision: clip.revision + 1 };
      function write() {
        if (action === 'delete') store.delete(clip.id);
        else store.put(next);
        store.transaction.addEventListener('complete', () => deviceChanged('clips'));
        done(next);
      }
      if (clip.revision || action !== 'save') return write();
      const match = store.index('content').get([clip.url, clip.mode, clip.markdown]);
      match.onsuccess = () => (match.result ? done({ duplicate: match.result }) : write());
    };
  });
}

export { readingParts } from './highlights';

export type ClipFilters = {
  highlights?: boolean;
  later?: boolean;
  progress?: 'To read' | ReturnType<typeof progress>;
  singlePart?: boolean;
  mode?: Clipping['mode'];
  tag?: string;
  annotated?: boolean;
};
export type ClipCursor = [time: string, id: string, start?: number];

function snippet(text: string, term: string, size = 126) {
  const at = term ? text.toLowerCase().indexOf(term) : -1;
  if (text.length <= size) return text;
  const first = Math.max(0, at - Math.min(38, Math.max(0, size - term.length)));
  const boundary = first ? text.slice(first, at).search(/\s\S/u) : -1;
  const start = first + boundary + 1;
  const end = start + size;
  return (start ? '…' : '') + text.slice(start, end) + (text.length > end ? '…' : '');
}

export function matchingEntries(item: SavedClip, term: string, filters: ClipFilters = {}, after?: ClipCursor): Entry[] {
  const { id, title, originalTitle, site, captured, tags, mode, subjectHint } = item;
  if (filters.later) {
    if (!item.reading) return [];
    const state = filters.progress;
    if (state === 'To read' ? item.reading.finished : state && progress(item.reading) !== state) return [];
    if (filters.singlePart && savedText(item).length > readingPartSize) return [];
  }
  if (filters.mode && filters.mode !== mode) return [];
  const tag = filters.tag?.trim().toLowerCase();
  if (tag && !tags.split(',').some((value) => value.trim().toLowerCase() === tag)) return [];
  if (filters.highlights) {
    if (!item.highlights?.length) return [];
    const text = savedText(item);
    const sourceMatch =
      !term ||
      [title, originalTitle, site, item.author, item.url, tags].some((value) => value.toLowerCase().includes(term));
    const results: Entry[] = [];
    let parts: string[] | undefined;
    for (const mark of item.highlights) {
      if (after?.[1] === id && mark.start <= (after[2] ?? -1)) continue;
      if (filters.annotated && !mark.note.trim()) continue;
      const quote = excerpt(text, mark);
      if (!sourceMatch && !quote.toLowerCase().includes(term) && !mark.note.toLowerCase().includes(term)) continue;
      const host = item.url ? new URL(item.url).host : '';
      parts ??= readingParts(text);
      const { label } = location(parts, mark.start);
      results.push({
        revision: item.revision,
        id,
        title,
        host,
        site: site.trim() || host,
        captured,
        mode,
        address: item.url,
        tags: '',
        matchedNote: false,
        passage: snippet(quote, term),
        highlight: {
          start: mark.start,
          end: mark.end,
          exact: quote,
          label,
          note: snippet(mark.note, term, 90),
          revision: item.revision,
        },
      });
      if (results.length > clipPageSize) break;
    }
    return results;
  }
  if (filters.annotated && !item.note.trim()) return [];
  const matchedNote = !!term && item.note.toLowerCase().includes(term);
  if (
    !term ||
    matchedNote ||
    [
      title,
      originalTitle,
      site,
      tags,
      item.url,
      item.quote?.exact ?? '',
      item.markdown,
      item.author,
      subjectHint ?? '',
      item.subjectId,
      captured.slice(0, 10),
      ...item.identifiers.map(({ source, value }) => source + ' ' + value),
    ].some((value) => value.toLowerCase().includes(term))
  ) {
    const host = item.url ? new URL(item.url).host : '';
    // A local article can match inside its saved text. Show that passage without quoting a private annotation.
    const showBody =
      filters.later ||
      !item.url ||
      (term && !item.quote && item.mode !== 'citation' && item.markdown.toLowerCase().includes(term));
    const body = item.quote?.exact ?? (showBody ? item.markdown : '');
    const queuePreview = filters.later && !term;
    const place = item.reading;
    const parts = place && (place.part || place.start !== undefined) ? readingParts(savedText(item)) : undefined;
    const excerpt =
      queuePreview && place && parts
        ? place.start === undefined
          ? parts[place.part]!
          : body.slice(place.start)
        : body;
    return [
      {
        revision: item.revision,
        canQueue: !!item.markdown && !item.reading,
        highlightCount: item.highlights?.length,
        id,
        title,
        host,
        site: site.trim() || host,
        captured,
        mode,
        subjectHint: queuePreview ? undefined : subjectHint,
        matchedNote,
        reading: place,
        resume: place && parts ? placeLabel(place, parts) : undefined,
        hasDraft: !!item.highlightDraft,
        address: filters.later ? item.url : undefined,
        tags: queuePreview ? '' : tags,
        originalTitle: !queuePreview && originalTitle && originalTitle !== title ? originalTitle : undefined,
        passage: snippet(excerpt, term, queuePreview ? 90 : 126),
      },
    ];
  }
  return [];
}

export function clipPage(entries: Entry[], later = false) {
  const last = entries[clipPageSize - 1];
  const next: ClipCursor | undefined =
    last && entries.length > clipPageSize ? [later ? last.reading!.added : last.captured, last.id] : undefined;
  if (next && last?.highlight) next.push(last.highlight.start);
  return { entries: entries.slice(0, clipPageSize), next };
}

// A sparse search yields between bounded reads. The next page resumes after the last displayed key.
export async function listClips(query: string, after?: ClipCursor, filters?: ClipFilters, signal?: AbortSignal) {
  const term = query.trim().toLowerCase();
  const entries: Entry[] = [];
  await scanClips(after, !!filters?.later, signal, (item) => {
    const matches = matchingEntries(item, term, filters, after);
    entries.push(...matches.slice(0, clipPageSize + 1 - entries.length));
    return entries.length > clipPageSize;
  });
  return clipPage(entries, filters?.later);
}

// Visit one record at a time. A consumer returns true once it has enough results.
export async function scanClips(
  after: ClipCursor | undefined,
  later: boolean,
  signal: AbortSignal | undefined,
  visit: (clip: SavedClip) => boolean,
) {
  do {
    signal?.throwIfAborted();
    // The next highlight may belong to the same clip. Resume inside it once.
    const range = after && IDBKeyRange.upperBound([after[0], after[1]], after[2] === undefined);
    after = await transaction<ClipCursor | undefined>('clips', 'readonly', (store, done) => {
      const cursor = store.index(later ? 'later' : 'timeline').openCursor(range, 'prev');
      let examined = 0;
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (!row || signal?.aborted) return done(undefined);
        if (visit(row.value)) return done(undefined);
        if (++examined === 64) return done(row.key as ClipCursor);
        row.continue();
      };
    });
  } while (after);
}

export function listSets(after?: string) {
  return transaction<{ sets: ResearchSet[]; more: boolean }>('sets', 'readonly', (store, done) => {
    const request = store.getAll(after ? IDBKeyRange.lowerBound(after, true) : undefined, setPageSize + 1);
    request.onsuccess = () =>
      done({ sets: request.result.slice(0, setPageSize), more: request.result.length > setPageSize });
  });
}

export function researchSet(name: string, ids: string[]): ResearchSet {
  const label = name.trim();
  if (!label || label.length > 80) throw Error('Use a set name up to 80 characters long.');
  if (!validSelection(ids)) throw Error('Choose 1 to ' + setLimit + ' different clips.');
  return { key: label.normalize().toLowerCase(), name: label, revision: crypto.randomUUID(), ids };
}

export function setConflict(previous: ResearchSet | undefined, current: ResearchSet | undefined) {
  if (!previous && current) return 'This name is already in use. Choose another name.';
  if (previous?.revision !== current?.revision) return 'This set changed. Save a new set or reopen the latest one.';
}

type SetChange = { save: ResearchSet; previous?: ResearchSet } | { remove: ResearchSet };

export function validSetPlace(set: ResearchSet, clip?: SavedClip) {
  const place = set.place;
  return (
    !!place &&
    clip?.id === place.id &&
    set.ids.includes(place.id) &&
    Number.isInteger(place.part) &&
    place.part >= 0 &&
    place.part < readingParts(savedText(clip)).length
  );
}

export function writeSet(change: SetChange) {
  const previous = 'remove' in change ? change.remove : change.previous;
  const key = 'remove' in change ? change.remove.key : change.save.key;
  const place = 'save' in change && change.save.place;
  return transaction<void>(place ? ['clips', 'sets'] : 'sets', 'readwrite', (store, done, fail) => {
    const sets = store.transaction.objectStore('sets');
    const request = sets.get(key);
    request.onsuccess = () => {
      const error = setConflict(previous, request.result);
      if (error) return fail(error);
      if ('remove' in change) sets.delete(key);
      else if (place) {
        // A clip can disappear without changing its sets. Check membership and the part under the same lock.
        const target = store.get(place.id);
        target.onsuccess = () => {
          if (!validSetPlace(change.save, target.result))
            return fail('This part is no longer available. Return to the set.');
          sets.put(change.save);
        };
      } else sets.put(change.save);
      store.transaction.addEventListener('complete', () => deviceChanged('sets'));
      done();
    };
  });
}
