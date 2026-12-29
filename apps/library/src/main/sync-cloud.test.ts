import { fixtureAccess } from '../../scripts/device-access-fixture';
import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { CloudContext } from './cloud-context';
import { createCloud } from './sync-cloud';
import { createSyncQueue } from './sync-queue';

const owner = '019a1b2c-3d4e-7f00-8a00-000000000001';
const other = '019a1b2c-3d4e-7f00-8a00-000000000002';
const key = { kind: 'settings', id: 'default' } as const;
const cloud = { ...key, value: { favoriteExtensions: ['one.missing'] }, revision: 4, generation: 2 };
const local = { enabled: true, shortcut: 'ctrl-shift-space' } as const;

async function fixture() {
  const base = resolve(import.meta.dir, '../../.temp');
  await mkdir(base, { recursive: true });
  const dataDir = await mkdtemp(join(base, 'sync-'));
  const replies: Response[] = [];
  const calls: Request[] = [];
  const controller = new AbortController();
  let favorites = ['local.only'];
  const fetcher = ((input, init) => {
    calls.push(new Request(input, init));
    const response = replies.shift();
    if (!response) throw new Error('Unexpected sync request');
    return Promise.resolve(response);
  }) as typeof fetch;
  function open(accountId = owner, catalogUrl = 'https://api.example.test/v1') {
    const options = {
      dataDir,
      catalogUrl,
      fetch: fetcher,
      currentAccount: () => ({ accountId, signal: controller.signal }),
      authorize: async () => ({
        accountId,
        signal: controller.signal,
        ...fixtureAccess(catalogUrl, 'test-credential'),
      }),
      changed() {},
    };
    const sync = createSyncQueue(options);
    const { handlers } = createCloud({
      ...options,
      sync,
      overlay: { preferences: () => local },
      core: {
        workbench: {
          favorites: async () => [...favorites],
          syncFavorites: async (ids: string[], expected: string[]) => {
            expect(expected).toEqual(favorites);
            favorites = ids;
            return favorites;
          },
        },
      },
    } as unknown as CloudContext);
    return { sync, handlers };
  }
  return {
    open,
    dataDir,
    calls,
    replies,
    controller,
    favorites: () => favorites,
    close: () => rm(dataDir, { recursive: true, force: true }),
  };
}

test('a cached single-field edit survives restart and can only reach the reviewed origin and account', async () => {
  const f = await fixture();
  try {
    f.replies.push(Response.json({ ...cloud, writable: true }));
    await f.open().handlers.reviewSyncPreferences('live');
    const offline = f.open().handlers;
    const review = await offline.reviewSyncPreferences('cache');
    await offline.applySyncPreferences(review.review, 'queue-overlay');
    expect((await f.open(other).handlers.syncPending()).entries).toEqual([]);
    expect((await f.open(owner, 'https://elsewhere.example.test').handlers.syncPending()).entries).toEqual([]);
    expect(f.calls).toHaveLength(1);
    const { sync, handlers } = f.open();
    const [entry] = (await handlers.syncPending()).entries;
    expect(entry).toMatchObject({ ...key, status: 'queued', attempts: 0 });
    await expect(sync.send(other, entry!.key)).rejects.toThrow('same account');
    for (const name of await readdir(f.dataDir))
      expect(await readFile(join(f.dataDir, name), 'utf8')).not.toContain('test-credential');
    const value = { overlay: local, ...cloud.value };
    f.replies.push(Response.json({ ...cloud, writable: true }), Response.json({ ...cloud, value, revision: 5 }));
    await expect(handlers.syncSend(entry!.key)).rejects.toThrow('Review');
    const comparison = await handlers.syncCompare(entry!.key);
    await handlers.syncSend(comparison.review);
    expect(f.calls).toHaveLength(3);
    expect(f.calls[2]!.headers.get('idempotency-key')).toBe(JSON.stringify(entry!.key));
    expect(await f.calls[2]!.json()).toEqual({ value, generation: 2, expectedRevision: 4 });
    expect(await sync.list(owner)).toEqual([]);
    expect(await sync.cached(owner, key)).toMatchObject({ revision: 5, value });
  } finally {
    await f.close();
  }
});

test('a concurrent clear leaves the old edit available to inspect and discard but never to requeue', async () => {
  const f = await fixture();
  try {
    const { sync, handlers } = f.open();
    f.replies.push(Response.json({ ...cloud, writable: true }));
    const remote = await sync.read(owner, key);
    await sync.enqueue(owner, remote, { favoriteExtensions: ['other.hint'] });
    const [item] = await sync.list(owner);
    const page = { generation: 2, cursor: 'first', items: [cloud], hasMore: false, writable: true };
    f.replies.push(
      Response.json(page),
      Response.json({}, { status: 409 }),
      Response.json({ ...page, generation: 3, cursor: 'second', items: [] }),
    );
    await handlers.syncChanges();
    await handlers.syncChanges();
    expect(new URL(f.calls[2]!.url).searchParams.get('cursor')).toBe('first');
    expect(await sync.cached(owner, key)).toBeUndefined();
    await expect(sync.send(owner, item!.key)).rejects.toThrow('Compare');
    expect((await sync.list(owner))[0]?.status).toBe('conflict');
    expect(f.calls.every((call) => call.method === 'GET')).toBe(true);
    const empty = { ...cloud, value: null, revision: 0, generation: 3 };
    f.replies.push(Response.json({ ...empty, writable: true }));
    const comparison = await handlers.syncCompare(item!.key);
    expect(comparison.remote.value).toBeNull();
    expect(comparison.queued.value).toEqual({ favoriteExtensions: ['other.hint'] });
    await expect(handlers.syncResolve(comparison.review)).rejects.toThrow('cleared');
    expect((await sync.list(owner))[0]?.key).toBe(item!.key);
    expect(f.calls.every((call) => call.method === 'GET')).toBe(true);
    await handlers.syncDiscard(item!.key);
    expect(await sync.list(owner)).toEqual([]);
  } finally {
    await f.close();
  }
});

test('pulling favorites rechecks both copies and only stores IDs, even for a missing extension', async () => {
  const f = await fixture();
  try {
    const { handlers } = f.open();
    const reply = () => Response.json({ ...cloud, writable: false });
    f.replies.push(reply(), Response.json({ ...cloud, revision: 5, writable: false }), reply(), reply());
    const old = await handlers.reviewSyncPreferences('live');
    await expect(handlers.applySyncPreferences(old.review, 'pull-favorites')).rejects.toThrow('latest');
    expect(f.favorites()).toEqual(['local.only']);
    const current = await handlers.reviewSyncPreferences('live');
    await handlers.applySyncPreferences(current.review, 'pull-favorites');
    expect(f.favorites()).toEqual(['one.missing']);
    expect(f.calls.every((call) => call.method === 'GET')).toBe(true);
    f.controller.abort();
    await expect(handlers.syncPending()).rejects.toThrow('Select');
  } finally {
    await f.close();
  }
});

test('only a fully reviewed export cursor can clear the account, and a lost receipt reuses the same key', async () => {
  const f = await fixture();
  try {
    const { handlers } = f.open();
    const page = { generation: 2, items: [cloud], cursor: 'partial', hasMore: true, writable: true };
    f.replies.push(Response.json(page), Response.json({ ...page, items: [], cursor: 'complete', hasMore: false }));
    const review = await handlers.reviewSyncData();
    expect(review.counts).toEqual({ settings: 1 });
    expect(new URL(f.calls[1]!.url).searchParams.get('cursor')).toBe(page.cursor);
    await expect(handlers.clearSyncData('wrong')).rejects.toThrow('Review');
    f.replies.push(Response.json({}, { status: 503 }), Response.json({ generation: 3 }));
    await expect(handlers.clearSyncData(review.review)).rejects.toThrow('unavailable');
    expect(f.calls).toHaveLength(3);
    await handlers.clearSyncData(review.review);
    expect(f.calls.map((call) => call.method)).toEqual(['GET', 'GET', 'POST', 'POST']);
    for (const call of f.calls.slice(2)) {
      expect(call.headers.get('idempotency-key')).toBe(JSON.stringify(review.review));
      expect(await call.json()).toEqual({ cursor: 'complete' });
    }
    await expect(handlers.clearSyncData(review.review)).rejects.toThrow('Review');
  } finally {
    await f.close();
  }
});
