import { isSubjectBoard, type SubjectBoard } from '@rezics/document';
import { reuseBoard } from './model';

export const savedBoardLimit = 16;
export type SavedBoard = { id: string; version: string; updated: number; board: SubjectBoard };
export type BoardChange =
  | { kind: 'save'; board: SubjectBoard; previous?: SavedBoard | undefined }
  | { kind: 'delete'; previous: SavedBoard };
type Result = { kind: 'ready'; rows: SavedBoard[] } | { kind: 'changed' | 'full' | 'unavailable' };
const storeName = 'boards';

function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('rezics-rank', 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore(storeName, { keyPath: 'id' });
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Rank storage blocked'));
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => (blocked ? request.result.close() : resolve(request.result));
  });
}

function valid(row: SavedBoard) {
  return (
    row &&
    typeof row.id === 'string' &&
    typeof row.version === 'string' &&
    Number.isSafeInteger(row.updated) &&
    row.updated >= 0 &&
    row.updated <= 8.64e15 &&
    isSubjectBoard(row.board) &&
    !row.board.items.some((item) => item.style?.upload)
  );
}

/** Access only on explicit Save or Open. Compare the version and replace in one transaction across tabs. */
export async function deviceBoards(change?: BoardChange): Promise<Result> {
  try {
    const db = await database();
    try {
      return await new Promise<Result>((resolve, reject) => {
        const tx = db.transaction(storeName, change ? 'readwrite' : 'readonly');
        const store = tx.objectStore(storeName);
        const request = store.getAll(undefined, savedBoardLimit + 1);
        let result: Result = { kind: 'unavailable' };
        tx.onabort = () => reject(tx.error);
        tx.oncomplete = () => resolve(result);
        request.onsuccess = () => {
          let rows: SavedBoard[] = request.result;
          if (rows.length > savedBoardLimit || !rows.every(valid)) return;
          if (change) {
            const prior = change.previous;
            if (prior) {
              if (!rows.some((row) => row.id === prior.id && row.version === prior.version)) {
                result = { kind: 'changed' };
                return;
              }
              rows = rows.filter((row) => row.id !== prior.id);
            }
            if (change.kind === 'delete') store.delete(change.previous.id);
            else {
              if (rows.length >= savedBoardLimit) {
                result = { kind: 'full' };
                return;
              }
              const row = {
                id: prior?.id ?? crypto.randomUUID(),
                version: crypto.randomUUID(),
                updated: Date.now(),
                board: reuseBoard(change.board, false),
              };
              if (!valid(row)) return;
              store.put(row);
              result = { kind: 'ready', rows: [row, ...rows.sort((a, b) => b.updated - a.updated)] };
              return;
            }
          }
          result = { kind: 'ready', rows: rows.sort((a, b) => b.updated - a.updated) };
        };
      });
    } finally {
      db.close();
    }
  } catch {
    return { kind: 'unavailable' };
  }
}
