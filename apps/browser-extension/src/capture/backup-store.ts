import { deviceChanged } from '../device-changes';
import {
  capacity,
  libraryVersion,
  maxBytes,
  maxClips,
  maxSets,
  recordBytes,
  type Library,
  type Restore,
} from './backup';
import { database } from './saved';

// Compare both stores under the same lock that adds the new records. Never resolve on request success.
export async function transferLibrary(signal: AbortSignal, restore?: Restore): Promise<Library> {
  const db = await database();
  try {
    signal.throwIfAborted();
    return await new Promise<Library>((resolve, reject) => {
      const tx = db.transaction(['clips', 'sets'], restore ? 'readwrite' : 'readonly');
      const library: Library = { clips: [], sets: [] };
      let message = 'Storage unavailable. No changes saved. Check browser access and free space, then try again.';
      function abort() {
        try {
          tx.abort();
        } catch {
          /* Already committing. The completion event determines the result. */
        }
      }
      signal.addEventListener('abort', abort, { once: true });
      tx.onabort = () => {
        signal.removeEventListener('abort', abort);
        reject(Error(message));
      };
      tx.oncomplete = () => {
        signal.removeEventListener('abort', abort);
        if (restore?.additions.clips.length) deviceChanged('clips');
        if (restore?.additions.sets.length) deviceChanged('sets');
        resolve(library);
      };
      let bytes = 0;
      function scan(name: keyof Library) {
        const cursor = tx.objectStore(name).openCursor();
        cursor.onsuccess = () => {
          const row = cursor.result;
          if (row) {
            bytes += recordBytes(row.value);
            if (bytes > maxBytes || library[name].length >= (name === 'clips' ? maxClips : maxSets)) {
              message = capacity;
              return tx.abort();
            }
            library[name].push(row.value);
            row.continue();
            return;
          }
          if (name === 'clips') return scan('sets');
          if (!restore) return;
          if (restore.version !== libraryVersion(library)) {
            message = 'The library changed. Review this backup again before restoring.';
            return tx.abort();
          }
          for (const store of ['clips', 'sets'] as const) {
            for (const item of restore.additions[store]) tx.objectStore(store).add(item);
          }
        };
      }
      scan('clips');
    });
  } finally {
    db.close();
  }
}
