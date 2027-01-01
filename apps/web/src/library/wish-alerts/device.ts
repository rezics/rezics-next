import { settle, type AlertCondition, type AlertTarget, type Observation, type Rule } from './rules';

export const noticesChanged = 'rezics-wish-alerts';
const database = 'rezics-wish-alerts';
const table = 'rules';

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(database, 1);
    req.onerror = () => reject(req.error);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore(table, { keyPath: ['owner', 'id'] });
      store.createIndex('due', ['owner', 'next']);
    };
    req.onsuccess = () => resolve(req.result);
  });
}

async function run<T>(mode: IDBTransactionMode, start: (store: IDBObjectStore) => () => T, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const db = await open();
  try {
    signal?.throwIfAborted();
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(table, mode);
      const cancel = () => {
        try {
          tx.abort();
        } catch {
          // A completed local transaction cannot be retired.
        }
      };
      signal?.addEventListener('abort', cancel, { once: true });
      tx.onabort = () => {
        signal?.removeEventListener('abort', cancel);
        reject(tx.error ?? new Error('Alert storage unavailable'));
      };
      const read = start(tx.objectStore(table));
      tx.oncomplete = () => {
        signal?.removeEventListener('abort', cancel);
        resolve(read());
      };
    });
  } finally {
    db.close();
  }
}

function changed() {
  window.dispatchEvent(new Event(noticesChanged));
}

/** The index picks due rules, regardless of how many unrelated wishes the account has. */
export function dueAlerts(owner: string, signal: AbortSignal) {
  return run(
    'readonly',
    (store) => {
      const query = store.index('due').getAll(IDBKeyRange.bound([owner, 0], [owner, Date.now()]), 3);
      return () => query.result as Rule[];
    },
    signal,
  );
}

export function alertPage(owner: string, after?: string) {
  return run('readonly', (store) => {
    const query = store.getAll(IDBKeyRange.bound([owner, after ?? ''], [owner, []], true), 21);
    return () => query.result as Rule[];
  });
}

export async function subscribe(owner: string, target: AlertTarget, condition: AlertCondition, hours: number) {
  const rule: Rule = {
    owner,
    id: crypto.randomUUID(),
    target,
    condition,
    hours,
    next: Date.now(),
    version: 1,
  };
  await run('readwrite', (store) => {
    store.add(rule);
    return () => undefined;
  });
  changed();
}

export async function cancel(rule: Rule) {
  await run('readwrite', (store) => {
    store.delete([rule.owner, rule.id]);
    return () => undefined;
  });
  changed();
}

/** Compare and write in one IndexedDB transaction across all tabs. Never recreate a canceled alert. */
export async function commit(rule: Rule, answer: Observation | number, signal?: AbortSignal) {
  const updated = await run(
    'readwrite',
    (store) => {
      let written = false;
      const request = store.get([rule.owner, rule.id]);
      request.onsuccess = () => {
        const current: Rule | undefined = request.result;
        if (!current || current.delivered || current.version !== rule.version) return;
        store.put(
          typeof answer === 'number'
            ? { ...current, hours: answer, next: Date.now(), version: current.version + 1 }
            : settle(current, answer, Date.now()),
        );
        written = true;
      };
      return () => written;
    },
    signal,
  );
  if (updated) changed();
  return updated;
}
