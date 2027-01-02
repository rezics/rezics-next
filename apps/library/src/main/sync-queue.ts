import {
  ApplicationDataError,
  applicationDataLimits as limits,
  type ApplicationDataPage,
  clearApplicationData,
  createKernelClient,
  exportApplicationData,
  isApplicationDataKey,
  isApplicationDataValue,
  listApplicationData,
  readApplicationData,
  writeApplicationData,
  type ApplicationDataKey,
  type ApplicationDataKind,
  type ApplicationDataRecord,
  type ApplicationDataValues,
} from '@rezics/client';
import { serialOperations } from '@rezics/client/offline-queue';
import { isDeepStrictEqual } from 'node:util';
import type { CloudContext } from './cloud-context';
import { createOutbox, syncOrigin, syncStore } from './sync-store';

type Options = Pick<CloudContext, 'authorize' | 'currentAccount' | 'catalogUrl' | 'dataDir' | 'changed'> & {
  fetch?: typeof fetch;
};
type Cache = { generation: number; cursor?: string; items: ApplicationDataRecord[] };
export type CloudSync = ReturnType<typeof createSyncQueue>;

function keyOf<K extends ApplicationDataKind>({ kind, id }: ApplicationDataKey<K>) {
  return { kind, id };
}

function sameKey(a: ApplicationDataKey, b: ApplicationDataKey) {
  return a.kind === b.kind && a.id === b.id;
}

function valid(item: unknown): item is ApplicationDataRecord {
  if (!item || typeof item !== 'object') return false;
  const record = item as ApplicationDataRecord;
  return (
    Object.keys(item).length === 5 &&
    isApplicationDataKey(keyOf(record)) &&
    Number.isSafeInteger(record.revision) &&
    record.revision >= 0 &&
    Number.isSafeInteger(record.generation) &&
    record.generation >= 0 &&
    (record.value === null || isApplicationDataValue(record.kind, record.value))
  );
}

function merge(cache: Cache, items: ApplicationDataRecord[], generation: number) {
  if (cache.generation > generation) throw new Error('Review the new cloud generation.');
  if (cache.generation !== generation) {
    cache.items = [];
    delete cache.cursor;
    cache.generation = generation;
  }
  for (const { kind, id, value, revision } of items) {
    const index = cache.items.findIndex((row) => row.kind === kind && row.id === id);
    const record = { kind, id, value, revision, generation };
    // Point reads and replay receipts can arrive ahead of or behind the change feed.
    if (index === -1) cache.items.push(record);
    else if (cache.items[index]!.revision <= revision) cache.items[index] = record;
  }
  // Negative lookups are not records on the server.
  if (cache.items.length > limits.records)
    cache.items = cache.items.filter((item) => item.revision !== 0 || items.some((row) => sameKey(row, item)));
  if (cache.items.length > limits.records + 1) throw new Error('Too many saved cloud records.');
}

function failure(error: unknown) {
  if (error instanceof ApplicationDataError) {
    if (error.status === 409) return new Error('The cloud copy changed. Review it again.');
    if ([401, 403].includes(error.status))
      return new Error('Check this account’s application data permissions and sign in again.');
  }
  return new Error('Cloud data unavailable. Check the connection and device permissions.');
}

// The host may open a new session while a cancelled session is still unwinding a write.
const run = serialOperations();

export function createSyncQueue(options: Options) {
  const cacheStore = syncStore({ ...options, namespace: 'launcher-cache' });
  const queue = createOutbox({ ...options, namespace: 'launcher-writes', validate: valid });
  function active(accountId: string) {
    const current = options.currentAccount();
    if (!current || current.accountId !== accountId || current.signal.aborted)
      throw new Error('Select the same account to continue.');
    return current.signal;
  }

  async function connect(accountId: string, write = false) {
    const session = active(accountId);
    const origin = syncOrigin(options.catalogUrl);
    const auth = await options.authorize(write ? ['app_data:write'] : ['app_data:read']);
    session.throwIfAborted();
    if (auth.accountId !== accountId || auth.signal.aborted) throw new Error('Select the same account to continue.');
    return {
      client: createKernelClient(origin, {
        fetch: auth.signedFetch(options.fetch),
      }),
      signal: AbortSignal.any([session, auth.signal, AbortSignal.timeout(30_000)]),
    };
  }

  async function load(accountId: string): Promise<Cache> {
    const raw = (await cacheStore.load(accountId)) as Cache | undefined;
    if (raw === undefined) return { generation: 0, items: [] };
    if (
      !raw ||
      !Number.isSafeInteger(raw.generation) ||
      raw.generation < 0 ||
      !(raw.cursor === undefined || (typeof raw.cursor === 'string' && raw.cursor.length <= 4096)) ||
      !Array.isArray(raw.items) ||
      raw.items.length > limits.records + 1 ||
      !raw.items.every((item) => valid(item) && item.generation === raw.generation)
    )
      throw new Error('The local cloud cache is invalid. Clear the cache to continue.');
    return raw;
  }

  async function read<K extends ApplicationDataKind>(accountId: string, key: ApplicationDataKey<K>) {
    const { client, signal } = await connect(accountId);
    const remote = await readApplicationData(client, accountId, keyOf(key), signal).catch((error) => {
      throw failure(error);
    });
    const cache = await load(accountId);
    signal.throwIfAborted();
    merge(cache, [remote], remote.generation);
    await cacheStore.save(accountId, cache);
    signal.throwIfAborted();
    return remote;
  }

  async function enqueue<K extends ApplicationDataKind>(
    accountId: string,
    base: ApplicationDataRecord<K>,
    value: ApplicationDataValues[K] | null,
    replaceKey?: string,
  ) {
    const signal = active(accountId);
    const { kind, id, generation, revision } = base;
    const cached = (await load(accountId)).items.find((item) => sameKey(item, base));
    if (!isDeepStrictEqual(cached, { kind, id, generation, revision, value: base.value }))
      throw new Error('Review this cloud copy again before queuing a change.');
    const pending = (await queue.list(accountId)).find((item) => sameKey(item.payload, base));
    if (pending?.key !== replaceKey) throw new Error('Review the pending change in the sync queue first.');
    signal.throwIfAborted();
    await queue.enqueue(accountId, { kind, id, generation, revision, value }, replaceKey);
    options.changed();
  }

  async function send(accountId: string, key: string): Promise<ApplicationDataRecord | undefined> {
    const { client, signal } = await connect(accountId, true);
    const cache = await load(accountId);
    signal.throwIfAborted();
    let delivered: ApplicationDataRecord | undefined;
    try {
      await queue.send(accountId, key, async ({ payload, key }) => {
        const { kind, id, value, generation, revision } = payload;
        if (cache.generation > generation) throw new ApplicationDataError(409);
        signal.throwIfAborted();
        const receipt = await writeApplicationData(
          client,
          accountId,
          { kind, id, value, generation, expectedRevision: revision, key },
          signal,
        );
        signal.throwIfAborted();
        if (!isDeepStrictEqual(value, receipt.value)) throw new Error('Unexpected delivery receipt.');
        merge(cache, [receipt], receipt.generation);
        await cacheStore.save(accountId, cache);
        delivered = receipt;
      });
      return delivered;
    } finally {
      options.changed();
    }
  }

  async function changes(accountId: string) {
    const { client, signal } = await connect(accountId);
    const cache = await load(accountId);
    const page = await listApplicationData(client, accountId, {
      ...(cache.cursor && { cursor: cache.cursor }),
      limit: limits.page,
      signal,
    }).catch(async (error) => {
      if (!(error instanceof ApplicationDataError && [400, 409].includes(error.status) && cache.cursor))
        throw failure(error);
      return listApplicationData(client, accountId, { limit: limits.page, signal }).catch((reason) => {
        throw failure(reason);
      });
    });
    signal.throwIfAborted();
    merge(cache, page.items, page.generation);
    cache.cursor = page.cursor;
    await cacheStore.save(accountId, cache);
    signal.throwIfAborted();
    return {
      generation: cache.generation,
      hasMore: page.hasMore,
      items: page.items.map(({ kind, id, value, revision }) => ({ kind, id, revision, deleted: value === null })),
    };
  }

  async function snapshot(accountId: string) {
    const { client, signal } = await connect(accountId);
    const items: ApplicationDataRecord[] = [];
    let cursor: string | undefined;
    let generation: number | undefined;
    for (let i = 0; i < Math.ceil(limits.records / limits.page); i++) {
      const page: ApplicationDataPage = await exportApplicationData(client, accountId, {
        ...(cursor && { cursor }),
        limit: limits.page,
        signal,
      }).catch((error) => {
        throw failure(error);
      });
      signal.throwIfAborted();
      if (
        (generation !== undefined && generation !== page.generation) ||
        page.items.length + items.length > limits.records
      )
        throw new Error('Cloud data changed. Review the export again.');
      items.push(...page.items);
      generation = page.generation;
      cursor = page.cursor;
      if (!page.hasMore) return { items, cursor, generation, writable: page.writable };
    }
    throw new Error('Could not finish a consistent export. Review again.');
  }

  return {
    read: <K extends ApplicationDataKind>(accountId: string, key: ApplicationDataKey<K>) =>
      run(() => read(accountId, key)),
    cached: <K extends ApplicationDataKind>(accountId: string, key: ApplicationDataKey<K>) =>
      run(async () => {
        const signal = active(accountId);
        const item = (await load(accountId)).items.find((row) => sameKey(row, key));
        signal.throwIfAborted();
        return item as ApplicationDataRecord<K> | undefined;
      }),
    enqueue: <K extends ApplicationDataKind>(
      accountId: string,
      base: ApplicationDataRecord<K>,
      value: ApplicationDataValues[K] | null,
    ) => run(() => enqueue(accountId, base, value)),
    flush: (accountId: string, only?: ApplicationDataKey) =>
      run(async () => {
        const signal = active(accountId);
        const entries = (await queue.list(accountId)).filter((entry) => !only || sameKey(only, entry.payload));
        if (only && !entries.length) throw new Error('No matching change in the queue.');
        let delivered: ApplicationDataRecord | undefined;
        for (const item of entries) {
          signal.throwIfAborted();
          delivered = await send(accountId, item.key);
        }
        return only ? delivered : undefined;
      }),
    list: (accountId: string) =>
      run(async () => {
        const signal = active(accountId);
        const entries = await queue.list(accountId);
        signal.throwIfAborted();
        return entries;
      }),
    discard: (accountId: string, key: string) =>
      run(async () => {
        active(accountId);
        await queue.discard(accountId, key);
        options.changed();
      }),
    send: (accountId: string, key: string) => run(() => send(accountId, key)),
    replace: (accountId: string, key: string, base: ApplicationDataRecord) =>
      run(async () => {
        const signal = active(accountId);
        const entry = (await queue.list(accountId)).find((item) => item.key === key);
        if (!entry || !sameKey(base, entry.payload)) throw new Error('Review the pending change again.');
        if (entry.payload.generation !== base.generation)
          throw new Error('Cloud data was cleared. Discard this change and start a new review.');
        if (base.kind === 'journal' && entry.payload.revision !== base.revision)
          throw new Error('Discard this change and compare the journal in Game profiles again.');
        signal.throwIfAborted();
        await enqueue(accountId, base, entry.payload.value, key);
      }),
    changes: (accountId: string) => run(() => changes(accountId)),
    snapshot: (accountId: string) => run(() => snapshot(accountId)),
    clear: (accountId: string, cursor: string, key: string) =>
      run(async () => {
        const { client, signal } = await connect(accountId, true);
        if ((await queue.list(accountId)).length)
          throw new Error('Send or discard pending changes before clearing cloud data.');
        signal.throwIfAborted();
        const { generation } = await clearApplicationData(client, accountId, { cursor, key }, signal).catch((error) => {
          throw failure(error);
        });
        signal.throwIfAborted();
        await cacheStore.save(accountId, { generation, items: [] });
        options.changed();
      }),
    forget: (accountId: string) =>
      run(async () => {
        active(accountId);
        await cacheStore.save(accountId, { generation: 0, items: [] });
      }),
  };
}
