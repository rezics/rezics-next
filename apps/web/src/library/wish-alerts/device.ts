import { applyObservation, type AlertCondition, type AlertTarget, type Observation, type Rule } from './rules';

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

// Wake other open Inboxes without sending an account, target or condition across tabs.
function channel() {
  try {
    return new BroadcastChannel(noticesChanged);
  } catch {
    return undefined;
  }
}

export function watchAlerts(refresh: () => void) {
  const updates = channel();
  if (updates) updates.onmessage = refresh;
  window.addEventListener(noticesChanged, refresh);
  window.addEventListener('focus', refresh);
  return () => {
    updates?.close();
    window.removeEventListener(noticesChanged, refresh);
    window.removeEventListener('focus', refresh);
  };
}

function changed() {
  window.dispatchEvent(new Event(noticesChanged));
  const updates = channel();
  try {
    updates?.postMessage(null);
  } catch {
    // Another tab will refresh on focus. The transaction already committed.
  } finally {
    updates?.close();
  }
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

export async function subscribe(
  owner: string,
  target: AlertTarget,
  condition: AlertCondition,
  hours: number,
  current: () => boolean,
) {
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
    if (!current()) throw new Error('Alert owner changed');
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
export async function commit(rule: Rule, answer: Observation | number, signal?: AbortSignal, admitted?: () => boolean) {
  const updated = await run(
    'readwrite',
    (store) => {
      let written = false;
      const request = store.get([rule.owner, rule.id]);
      request.onsuccess = () => {
        const current: Rule | undefined = request.result;
        if (signal?.aborted || (admitted && !admitted())) return;
        const next = applyObservation(current, rule, answer, Date.now());
        if (!next) return;
        store.put(next);
        written = true;
      };
      return () => written;
    },
    signal,
  );
  if (updated) changed();
  return updated;
}
