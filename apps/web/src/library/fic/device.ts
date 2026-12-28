import { FIC_PAGE_LIMIT, isFicDraft, isFicItem, type FicItem, type FicPage } from '@rezics/operations/fic';
import { routedId } from '../../accounts/identity-lookup';
import { current, FicError, type FicShelf, type FicReceipt } from './shelf';

const storeName = 'versions';

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('rezics-fic', 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore(storeName, { keyPath: 'id' });
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      if (blocked) db.close();
      else resolve(db);
    };
    request.onblocked = request.onerror = () => {
      blocked = true;
      reject(new FicError('storage'));
    };
  });
}

// Time-ordered browser-only identifiers. The account owner allocates fresh routed identities on import.
function deviceId() {
  const stamp = Date.now().toString(16).padStart(12, '0');
  return stamp.slice(0, 8) + '-' + stamp.slice(8) + '-7' + crypto.randomUUID().slice(15);
}

/** No association or post body is retained on a guest device. No local fallback for signed-in reads. */
export function deviceShelf(isCurrent: () => boolean): FicShelf {
  async function access<T>(
    mode: IDBTransactionMode,
    run: (store: IDBObjectStore, done: (result: T) => void, fail: (error: FicError) => void) => void,
  ): Promise<T> {
    current(isCurrent);
    let db: IDBDatabase | undefined;
    try {
      db = await open();
      current(isCurrent);
      const transaction = db.transaction(storeName, mode);
      const result = await new Promise<T>((resolve, reject) => {
        let value: T | undefined;
        transaction.onabort = () => reject(new FicError('storage'));
        transaction.oncomplete = () => (value === undefined ? reject(new FicError('storage')) : resolve(value));
        run(
          transaction.objectStore(storeName),
          (next) => {
            value = next;
          },
          (error) => {
            reject(error);
            transaction.abort();
          },
        );
      });
      current(isCurrent);
      return result;
    } catch (error) {
      if (error instanceof FicError) throw error;
      throw new FicError('storage');
    } finally {
      db?.close();
    }
  }

  return {
    kind: 'device',
    isCurrent,
    async list({ cursor, limit = FIC_PAGE_LIMIT, postId }) {
      current(isCurrent);
      if (
        postId ||
        (cursor !== undefined && !routedId(cursor)) ||
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > FIC_PAGE_LIMIT
      )
        throw new FicError('invalid');
      return access<FicPage>('readonly', (store, done, fail) => {
        const request = store.openCursor(cursor ? IDBKeyRange.upperBound(cursor, true) : null, 'prev');
        const items: FicItem[] = [];
        request.onsuccess = () => {
          const row = request.result;
          if (!row || items.length === limit) return done({ items, next: row ? items[items.length - 1]!.id : null });
          const item: unknown = row.value;
          if (!isFicItem(item) || item.postIds?.length) return fail(new FicError('storage'));
          items.push(item);
          row.continue();
        };
      });
    },
    get(id) {
      return access<FicItem>('readonly', (store, done, fail) => {
        const request = store.get(id);
        request.onsuccess = () => {
          const item: unknown = request.result;
          if (!isFicItem(item) || item.postIds?.length || item.id !== id) return fail(new FicError('changed'));
          done(item);
        };
      });
    },
    async commit(edit) {
      if (edit.kind !== 'remove' && (!isFicDraft(edit.draft) || edit.draft.postIds?.length))
        throw new FicError('invalid');
      return access<FicReceipt>('readwrite', (store, done, fail) => {
        const now = new Date().toISOString();
        if (edit.kind === 'create') {
          const id = deviceId();
          store.add({ ...edit.draft, id, revision: 1, createdAt: now, updatedAt: now } satisfies FicItem);
          return done({ id, revision: 1 });
        }
        // A revision comparison and its change must share one read-write transaction, including across tabs.
        const request = store.get(edit.id);
        request.onsuccess = () => {
          if (!isCurrent()) return fail(new FicError('blocked'));
          const before: unknown = request.result;
          if (!isFicItem(before) || before.revision !== edit.revision || before.id !== edit.id)
            return fail(new FicError('changed'));
          const { id, createdAt } = before;
          if (edit.kind === 'remove') {
            store.delete(id);
            return done({ id, revision: before.revision });
          }
          const revision = before.revision + 1;
          store.put({ ...edit.draft, id, revision, createdAt, updatedAt: now } satisfies FicItem);
          done({ id, revision });
        };
      });
    },
  };
}
