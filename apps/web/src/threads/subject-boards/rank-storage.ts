import { isSubjectBoard, type SubjectBoard } from '@rezics/document';
import { reuseBoard } from './rank-file';

export const savedBoardLimit = 16;
export type BoardAccount = { owner: string; current: () => boolean };
export type SavedBoard = { id: string; version: string; updated: number; board: SubjectBoard; owner?: string };
export type BoardChange =
  | { kind: 'save'; board: SubjectBoard; previous?: SavedBoard | undefined }
  | { kind: 'delete'; previous: SavedBoard };
type Result = { kind: 'ready'; rows: SavedBoard[] } | { kind: 'changed' | 'full' | 'unavailable' };
const storeName = 'boards';
export const boardId = /^[a-zA-Z0-9_-]{1,96}$/;
export const accountId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

function database(account?: BoardAccount, create = true) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    if (account && (!accountId.test(account.owner) || !account.current())) throw new Error('Rank account unavailable');
    // The original database has no owner. Never scan it for account data.
    const request = indexedDB.open(account ? 'rezics-rank-account-' + account.owner : 'rezics-rank', 1);
    let blocked = false;
    request.onupgradeneeded = () => {
      if (!create) request.transaction?.abort();
      else request.result.createObjectStore(storeName, { keyPath: 'id' });
    };
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Rank storage blocked'));
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => (blocked ? request.result.close() : resolve(request.result));
  });
}

export function validBoard(row: SavedBoard, account?: BoardAccount) {
  return (
    row &&
    row.owner === account?.owner &&
    typeof row.id === 'string' &&
    (!account || boardId.test(row.id)) &&
    typeof row.version === 'string' &&
    Number.isSafeInteger(row.updated) &&
    row.updated >= 0 &&
    row.updated <= 8.64e15 &&
    isSubjectBoard(row.board) &&
    !row.board.items.some((item) => item.style?.upload)
  );
}

// A reviewed export can read exactly one key. Never open the picker or recreate cleared storage.
export async function readSavedBoard(
  id: string,
  current: () => boolean,
  account?: BoardAccount,
): Promise<SavedBoard | null> {
  const db = await database(account, false);
  try {
    if (!current() || (account && !account.current())) return null;
    const row = await new Promise<SavedBoard | undefined>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const request = tx.objectStore(storeName).get(id);
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => resolve(request.result);
    });
    return current() && (!account || account.current()) && row && validBoard(row, account) ? row : null;
  } finally {
    db.close();
  }
}

/** Validate one bounded library and perform the comparison and write under the same lock. */
export async function withBoards<T>(
  account: BoardAccount | undefined,
  write: boolean,
  visit: (rows: SavedBoard[], store: IDBObjectStore) => T,
  signal?: AbortSignal,
): Promise<T> {
  const db = await database(account);
  const active = () => !signal?.aborted && (!account || account.current());
  try {
    if (!active()) throw new Error('Rank visit ended');
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(storeName, write ? 'readwrite' : 'readonly');
      const store = tx.objectStore(storeName);
      const request = store.getAll(undefined, savedBoardLimit + 1);
      let result: T;
      const abort = () => {
        try {
          tx.abort();
        } catch {
          // A committing transaction can no longer abort. Recheck access on completion.
        }
      };
      signal?.addEventListener('abort', abort, { once: true });
      tx.onabort = () => {
        signal?.removeEventListener('abort', abort);
        reject(tx.error ?? new Error('Rank transaction aborted'));
      };
      tx.oncomplete = () => {
        signal?.removeEventListener('abort', abort);
        if (active()) resolve(result);
        else reject(new Error('Rank visit ended'));
      };
      request.onsuccess = () => {
        const rows: SavedBoard[] = request.result;
        if (!active() || rows.length > savedBoardLimit || !rows.every((row) => validBoard(row, account)))
          return abort();
        try {
          result = visit(rows, store);
        } catch (error) {
          abort();
          reject(error);
        }
      };
    });
  } finally {
    db.close();
  }
}

export async function savedBoards(
  account?: BoardAccount,
  change?: BoardChange,
  committed?: () => void,
): Promise<Result> {
  try {
    return await withBoards<Result>(account, !!change, (rows, store) => {
      const ready = (updated: SavedBoard[]): Result => {
        if (change && committed) store.transaction.addEventListener('complete', committed, { once: true });
        return { kind: 'ready', rows: updated };
      };
      if (change) {
        const prior = change.previous;
        if (prior) {
          if (
            prior.owner !== account?.owner ||
            !rows.some((row) => row.id === prior.id && row.version === prior.version)
          )
            return { kind: 'changed' };
          rows = rows.filter((row) => row.id !== prior.id);
        }
        if (change.kind === 'delete') store.delete(change.previous.id);
        else {
          if (rows.length >= savedBoardLimit) return { kind: 'full' };
          const row = {
            ...(account && { owner: account.owner }),
            id: prior?.id ?? crypto.randomUUID(),
            version: crypto.randomUUID(),
            updated: Date.now(),
            board: reuseBoard(change.board, false),
          };
          if (!validBoard(row, account)) return { kind: 'unavailable' };
          store.put(row);
          return ready([row, ...rows.sort((a, b) => b.updated - a.updated)]);
        }
      }
      return ready(rows.sort((a, b) => b.updated - a.updated));
    });
  } catch {
    return { kind: 'unavailable' };
  }
}
