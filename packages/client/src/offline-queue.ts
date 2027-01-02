import { parseRetryAfterDeadline } from './problem.ts';

/** Single-writer outbox. Supply one durable store per origin, application and command family. */
export interface QueueStore {
  load(accountId: string): Promise<unknown>;
  save(accountId: string, value: unknown): Promise<void>;
}

export type QueuedCommand<T> = {
  key: string;
  payload: T;
  attempts: number;
  retryAt: number;
  status: 'queued' | 'retry' | 'conflict' | 'blocked';
};

const maxAttempts = 5;
const maxEntries = 64;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

export function serialOperations() {
  let tail = Promise.resolve();
  return function run<T>(operation: () => Promise<T>) {
    const result = tail.then(operation);
    tail = result.then(
      () => {},
      () => {},
    );
    return result;
  };
}

export function offlineQueue<T>(
  store: QueueStore,
  validate: (payload: unknown) => payload is T,
  now: () => number = Date.now,
) {
  const run = serialOperations();
  async function load(accountId: string): Promise<QueuedCommand<T>[]> {
    const entries = structuredClone(await store.load(accountId));
    if (entries === undefined) return [];
    if (
      !Array.isArray(entries) ||
      entries.length > maxEntries ||
      entries.some(
        (entry) =>
          !entry ||
          typeof entry.key !== 'string' ||
          !uuid.test(entry.key) ||
          !Number.isSafeInteger(entry.attempts) ||
          entry.attempts < 0 ||
          entry.attempts > maxAttempts ||
          !Number.isSafeInteger(entry.retryAt) ||
          entry.retryAt < 0 ||
          !['queued', 'retry', 'conflict', 'blocked'].includes(entry.status) ||
          !validate(entry.payload),
      ) ||
      new Set(entries.map((entry) => entry.key)).size !== entries.length
    )
      throw new Error('The saved queue is invalid. No commands were sent.');
    return entries;
  }

  function index(entries: QueuedCommand<T>[], key: string) {
    const found = entries.findIndex((entry) => entry.key === key);
    if (found < 0) throw new Error('The queue changed. Refresh before continuing.');
    return found;
  }

  function enqueue(accountId: string, payload: T, replaceKey?: string) {
    const copy = structuredClone(payload);
    return run(async () => {
      const entries = await load(accountId);
      if (!validate(copy)) throw new Error('This change cannot be queued.');
      const item: QueuedCommand<T> = {
        key: crypto.randomUUID(),
        payload: copy,
        attempts: 0,
        retryAt: 0,
        status: 'queued',
      };
      if (replaceKey !== undefined) entries[index(entries, replaceKey)] = item;
      else entries.push(item);
      if (entries.length > maxEntries) throw new Error('The queue is full. Send or discard a change first.');
      await store.save(accountId, entries);
      return structuredClone(item);
    });
  }

  return {
    enqueue,
    list: (accountId: string) => run(async () => structuredClone(await load(accountId))),
    discard: (accountId: string, key: string) =>
      run(async () => {
        const entries = await load(accountId);
        entries.splice(index(entries, key), 1);
        await store.save(accountId, entries);
      }),
    send: (accountId: string, key: string, deliver: (item: QueuedCommand<T>) => Promise<void>) =>
      run(async () => {
        const entries = await load(accountId);
        const position = index(entries, key);
        const item = entries[position]!;
        if (item.status === 'conflict' || item.status === 'blocked' || item.attempts >= maxAttempts)
          throw new Error('Review this change again before sending.');
        const start = now();
        if (start < item.retryAt) throw new Error('Wait before retrying this change.');
        // Persist the attempt before transport. On interruption the exact body and key survive.
        item.attempts++;
        item.retryAt = start + 2 ** item.attempts * 1000;
        item.status = item.attempts === maxAttempts ? 'blocked' : 'retry';
        await store.save(accountId, entries);
        try {
          await deliver(structuredClone(item));
        } catch (error) {
          const status = error && typeof error === 'object' && 'status' in error ? error.status : undefined;
          if (status === 409) item.status = 'conflict';
          else if (status === 400 || status === 410 || status === 413 || status === 422) item.status = 'blocked';
          // The server's relative delay starts when the refusal arrives. Persist only the deadline.
          if (item.status !== 'retry') item.retryAt = 0;
          else if (
            error &&
            typeof error === 'object' &&
            'retryAfter' in error &&
            typeof error.retryAfter === 'string'
          ) {
            const deadline = parseRetryAfterDeadline(error.retryAfter, now());
            if (deadline !== undefined) item.retryAt = Math.max(item.retryAt, deadline);
          }
          await store.save(accountId, entries);
          if (status === 401 || status === 403)
            throw new Error('Check the account and device permissions before retrying.');
          if (status === 413) throw new Error('This change exceeds the cloud storage limit.');
          if (status === 409) throw new Error('The cloud copy changed. Compare both versions before continuing.');
          if (item.status === 'blocked')
            throw new Error('Delivery stopped. Review the cloud copy before queuing again.');
          if (item.retryAt > now() + 60_000)
            throw new Error(
              'Delivery is unconfirmed. Wait until ' + new Date(item.retryAt).toLocaleString() + ' to retry.',
            );
          throw new Error('Delivery is unconfirmed. Retry the saved change with the same account.');
        }
        entries.splice(position, 1);
        await store.save(accountId, entries);
      }),
  };
}
