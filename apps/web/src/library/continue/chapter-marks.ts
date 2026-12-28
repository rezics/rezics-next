import type { BookSelection } from '../../books/reader/source';

export function chapterMarkScope(viewer: string, subjectId: string, catalogueId: string, language?: string) {
  return [viewer, subjectId, catalogueId, language ?? ''];
}

export function chapterMarkTarget({ occurrenceId, body }: BookSelection) {
  return {
    occurrence: occurrenceId,
    body: [
      'documentId' in body ? 'document/' + body.documentId : 'post/' + body.postId,
      body.revisionId,
      body.sha256,
    ].join('/'),
  };
}

type MarkTarget = ReturnType<typeof chapterMarkTarget>;

export type ChapterMark = 'read' | 'changed' | 'unmarked';
export type ChapterMarks = Map<string, ChapterMark>;

function connect(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('rezics-chapter-marks', 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore('marks');
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject();
    };
    request.onsuccess = () => (blocked ? request.result.close() : resolve(request.result));
  });
}

/** A mark follows unchanged text through republication. A changed body retains its own independent history. */
export async function chapterMarks(
  scope: string[],
  chapters: MarkTarget[],
  signal: AbortSignal,
  change?: { chapter: MarkTarget; read: boolean; current?: () => boolean },
): Promise<ChapterMarks | null> {
  return readWindow(
    chapters.map((chapter) => ({ scope, chapter, key: chapter.occurrence })),
    signal,
    change && { ...change, scope },
  );
}

// A feed can contain the same occurrence ID in two editions. Keep the
// result under its full reader address while using the usual mark keys.
export function chapterWindowMarks(
  viewer: string,
  entries: { href: string; subject: string; catalogue: string; selection: BookSelection }[],
  signal: AbortSignal,
) {
  return readWindow(
    entries.map(({ href, subject, catalogue, selection }) => ({
      key: href,
      scope: chapterMarkScope(viewer, subject, catalogue, selection.bodyLanguage),
      chapter: chapterMarkTarget(selection),
    })),
    signal,
  );
}

async function readWindow(
  entries: { scope: string[]; chapter: MarkTarget; key: string }[],
  signal: AbortSignal,
  change?: { scope: string[]; chapter: MarkTarget; read: boolean; current?: () => boolean },
): Promise<ChapterMarks | null> {
  try {
    const db = await connect();
    try {
      if (signal.aborted || (change?.current && !change.current())) return null;
      return await new Promise<ChapterMarks | null>((resolve) => {
        const tx = db.transaction('marks', change ? 'readwrite' : 'readonly');
        const store = tx.objectStore('marks');
        const marks: ChapterMarks = new Map();
        const abort = () => {
          try {
            tx.abort();
          } catch {
            /* Already committed. */
          }
        };
        signal.addEventListener('abort', abort, { once: true });
        const finish = (value: ChapterMarks | null) => {
          signal.removeEventListener('abort', abort);
          resolve(value);
        };
        tx.onabort = () => finish(null);
        tx.oncomplete = () => finish(signal.aborted ? null : marks);
        if (change) {
          const key = [...change.scope, change.chapter.occurrence, change.chapter.body];
          if (change.read) store.put(true, key);
          else store.delete(key);
        }
        for (const {
          scope,
          key,
          chapter: { occurrence, body },
        } of entries) {
          const prefix = [...scope, occurrence];
          const exact = store.getKey([...prefix, body]);
          const any = store.getKey(IDBKeyRange.bound(prefix, [...prefix, []], false, true));
          any.onsuccess = () => marks.set(key, exact.result ? 'read' : any.result ? 'changed' : 'unmarked');
        }
      });
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}
