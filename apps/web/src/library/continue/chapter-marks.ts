import type { QueueChapter } from './chapter-queue-read';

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
  chapters: QueueChapter[],
  signal: AbortSignal,
  change?: { chapter: QueueChapter; read: boolean },
): Promise<ChapterMarks | null> {
  try {
    const db = await connect();
    try {
      if (signal.aborted) return null;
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
          const key = [...scope, change.chapter.occurrence, change.chapter.body];
          if (change.read) store.put(true, key);
          else store.delete(key);
        }
        for (const { occurrence, body } of chapters) {
          const prefix = [...scope, occurrence];
          const exact = store.getKey([...prefix, body]);
          const any = store.getKey(IDBKeyRange.bound(prefix, [...prefix, []], false, true));
          any.onsuccess = () => marks.set(occurrence, exact.result ? 'read' : any.result ? 'changed' : 'unmarked');
        }
      });
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}
