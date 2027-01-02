import { expect, spyOn, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  RealmDiscoverySection,
  type RealmDiscoveryEntry,
  type RealmDiscoveryState,
} from '../src/community/realm-discovery';
import { createSearchRealmDiscoveryPage } from '../src/search/realm-discovery-section';
import {
  advanceRealmPageProgress,
  createRealmPageProgress,
  initialRealmPageProgress,
  REALM_DISCOVERY_CURSOR_MAX_LENGTH,
} from '../src/search/realm-page-progress';
import type { SearchRealmDiscoveryRequest } from '../src/search/realm-discovery-section';
import type { RealmDiscoveryWindow } from '../src/search/realm-discovery-loader';
import { searchReadTimeout } from '../src/search/search-read-timeout';
import { m } from '../src/paraglide/messages.js';

type Page = Exclude<RealmDiscoveryState, { kind: 'loading' }>;
const cursor = 'signed +/= continuation';
const card = (name: string): RealmDiscoveryEntry => ({
  realmId: '01a1a000-0000-7000-8000-000000000002',
  address: null,
  name,
  description: '',
  visibility: 'public',
  joinPolicy: 'open',
  avatar: null,
});
const ready = (name: string, next: string | null): Page => ({ kind: 'ready', realms: [card(name)], next });
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
};

test('Realm continuation progress is constant-space and rejects repeats and invalid cursors', () => {
  let progress = advanceRealmPageProgress(initialRealmPageProgress(), undefined, 'a')!;
  progress = advanceRealmPageProgress(progress, 'a', 'b')!;
  progress = advanceRealmPageProgress(progress, 'b', 'a')!;
  expect(advanceRealmPageProgress(progress, 'a', 'b')).toBeNull();
  expect(advanceRealmPageProgress(initialRealmPageProgress(), undefined, '')).toBeNull();
  expect(
    advanceRealmPageProgress(initialRealmPageProgress(), undefined, 'x'.repeat(REALM_DISCOVERY_CURSOR_MAX_LENGTH + 1)),
  ).toBeNull();
});

test('More replaces the visible page, preserves it while pending or failed, and retries the exact cursor', async () => {
  const calls: SearchRealmDiscoveryRequest[] = [];
  const failure = deferred<Page>();
  const snapshots: { state: RealmDiscoveryState; pending: boolean; retry: boolean; restart: boolean }[] = [];
  const page = createSearchRealmDiscoveryPage(
    async (request) => {
      calls.push(request);
      if (calls.length === 1)
        return {
          kind: 'ready',
          realms: Array.from({ length: 20 }, (_, index) => card(`first-${index}`)),
          next: cursor,
        };
      if (calls.length === 2) return failure.promise;
      return ready('second-page', 'next-page');
    },
    'en',
    (state, progress) => snapshots.push({ state, ...progress }),
  );

  await page.start();
  expect(calls).toHaveLength(1);
  expect(snapshots.at(-1)?.state.kind).toBe('ready');
  if (snapshots.at(-1)?.state.kind !== 'ready') throw new Error('Expected the first page');
  expect(snapshots.at(-1)?.state.realms).toHaveLength(20);

  const next = page.next();
  expect(calls).toHaveLength(2);
  expect(snapshots.at(-1)?.state.kind).toBe('ready');
  expect(snapshots.at(-1)?.pending).toBe(true);
  failure.resolve({ kind: 'unavailable' });
  await next;
  expect(snapshots.at(-1)).toMatchObject({ state: { kind: 'ready' }, pending: false, retry: true, restart: false });
  if (snapshots.at(-1)?.state.kind !== 'ready') throw new Error('Expected the accepted page to remain visible');
  expect(snapshots.at(-1)?.state.realms).toHaveLength(20);

  await page.retry();
  expect(calls[2]).toMatchObject({ locale: 'en', sort: 'trending', cursor, limit: 20 });
  expect(snapshots.at(-1)?.state).toEqual(ready('second-page', 'next-page'));
  page.dispose();
});

test('a return rereads its own page and preserves the accepted cursor until a replacement succeeds', async () => {
  const calls: Array<string | undefined> = [];
  const resumed = deferred<Page>();
  const continued = deferred<Page>();
  const restarted = deferred<Page>();
  const results = [
    resumed.promise,
    continued.promise,
    ready('Third', 'fourth'),
    { kind: 'restart' },
    restarted.promise,
  ];
  const page = createRealmPageProgress({
    initial: ready('Obsolete first page', cursor),
    startCursor: cursor,
    read: async ({ cursor }) => {
      calls.push(cursor);
      return results.shift();
    },
    publish: () => {},
  });
  const loading = page.start();
  await page.start();
  expect(calls).toEqual([cursor]);
  expect(page.snapshot().state.kind).toBe('loading');
  expect(page.currentCursor()).toBeUndefined();
  resumed.resolve(ready('Second', 'third'));
  await loading;
  expect(page.currentCursor()).toBe(cursor);

  const pending = page.next();
  expect(page.currentCursor()).toBe(cursor);
  continued.resolve({ kind: 'unavailable' });
  await pending;
  expect(page.snapshot()).toMatchObject({ state: ready('Second', 'third'), retry: true, restart: false });
  expect(page.currentCursor()).toBe(cursor);
  await page.retry();
  expect(page.currentCursor()).toBe('third');
  await page.next();
  expect(page.snapshot()).toMatchObject({ state: ready('Third', 'fourth'), retry: true, restart: true });
  const restart = page.retry();
  expect(page.currentCursor()).toBe('third');
  restarted.resolve(ready('Current first page', null));
  await restart;
  expect(page.currentCursor()).toBeUndefined();
  expect(calls).toEqual([cursor, 'third', 'third', 'fourth', undefined]);
  page.dispose();
});

test('a terminal Realm window keeps its address until the requested first page succeeds', async () => {
  const calls: (string | undefined)[] = [];
  const results = [ready('Terminal', null), { kind: 'unavailable' }, ready('Start', 'again')];
  const page = createRealmPageProgress({
    startCursor: cursor,
    read: async ({ cursor }) => {
      calls.push(cursor);
      return results.shift();
    },
    publish: () => {},
  });
  await page.start();
  await page.first();
  expect(page.currentCursor()).toBe(cursor);
  expect(page.snapshot()).toMatchObject({ state: ready('Terminal', null), retry: true });
  await page.retry();
  expect(page.currentCursor()).toBeUndefined();
  expect(page.snapshot().state).toEqual(ready('Start', 'again'));
  expect(calls).toEqual([cursor, undefined, undefined]);
  page.dispose();
});

test('a repeated return cursor offers a first-page restart without disclosing its invalid window', async () => {
  const calls: Array<string | undefined> = [];
  const page = createRealmPageProgress({
    startCursor: cursor,
    read: async ({ cursor: requested }) => {
      calls.push(requested);
      return requested ? ready('Repeated cursor', requested) : ready('Restarted', null);
    },
    publish: () => {},
  });
  await page.start();
  expect(page.snapshot()).toEqual({ state: { kind: 'unavailable' }, pending: false, retry: true, restart: true });
  expect(page.currentCursor()).toBeUndefined();
  await page.retry();
  expect(calls).toEqual([cursor, undefined]);
  expect(page.snapshot().state).toEqual(ready('Restarted', null));
  page.dispose();
});

test('a stalled Realm read releases the continuation for an exact retry', async () => {
  const schedule = globalThis.setTimeout;
  const timer = spyOn(globalThis, 'setTimeout').mockImplementation(((run, delay, ...args) =>
    schedule(run, delay === searchReadTimeout ? 1 : delay, ...args)) as typeof setTimeout);
  const abandoned = deferred<Page>();
  const calls: { cursor?: string; signal: AbortSignal }[] = [];
  const accepted = ready('first-page', cursor);
  const replacement = ready('retried-page', null);
  const controller = createRealmPageProgress({
    initial: accepted,
    read: async (request) => {
      calls.push(request);
      return calls.length === 1 ? abandoned.promise : replacement;
    },
    publish() {},
  });
  try {
    await controller.next();
    expect(calls[0]?.signal.aborted).toBe(true);
    expect(controller.snapshot()).toMatchObject({ state: accepted, pending: false, retry: true, restart: false });
    await controller.retry();
    expect(calls.map((request) => request.cursor)).toEqual([cursor, cursor]);
    abandoned.resolve(ready('late-page', null));
    await abandoned.promise;
    expect(controller.snapshot()).toMatchObject({ state: replacement, pending: false, retry: false });
  } finally {
    controller.dispose();
    timer.mockRestore();
  }
});

test('disposing a Search or header visit aborts its active page read and suppresses the late page', async () => {
  const response = deferred<Page>();
  const snapshots: RealmDiscoveryState[] = [];
  let requestSignal: AbortSignal | undefined;
  const page = createSearchRealmDiscoveryPage(
    async (_request, signal) => {
      requestSignal = signal;
      return response.promise;
    },
    'en',
    (state) => snapshots.push(state),
  );

  const started = page.start();
  expect(requestSignal).toBeInstanceOf(AbortSignal);
  page.dispose();
  expect(requestSignal?.aborted).toBe(true);
  response.resolve(ready('departed page', null));
  await started;
  expect(snapshots).toEqual([{ kind: 'loading' }]);
});

test('a repeated cycle offers a visible restart and issues one fresh first-page request', async () => {
  const calls: SearchRealmDiscoveryRequest[] = [];
  const snapshots: { state: RealmDiscoveryState; pending: boolean; retry: boolean; restart: boolean }[] = [];
  const page = createSearchRealmDiscoveryPage(
    async (request) => {
      calls.push(request);
      if (request.cursor === undefined)
        return ready(calls.length === 1 ? 'first-page' : 'restarted', calls.length === 1 ? 'a' : 'c');
      if (request.cursor === 'a') return ready('page-a', 'b');
      return ready('page-b', 'a');
    },
    'en',
    (state, progress) => snapshots.push({ state, ...progress }),
  );

  await page.start();
  await page.next();
  await page.next();
  await page.next();
  expect(calls.map((request) => request.cursor)).toEqual([undefined, 'a', 'b', 'a']);
  expect(snapshots.at(-1)).toMatchObject({ pending: false, retry: true, restart: true });
  expect(snapshots.at(-1)?.state).toEqual(ready('page-b', 'a'));

  const html = renderToStaticMarkup(
    createElement(RealmDiscoverySection, {
      sort: 'trending',
      state: snapshots.at(-1)!.state,
      locale: 'en',
      retry: true,
      restart: true,
      onRetry() {},
    }),
  );
  expect(html).toContain(m.discovery_restart_action({}, { locale: 'en' }));
  await page.retry();
  expect(calls.at(-1)?.cursor).toBeUndefined();
  expect(snapshots.at(-1)?.state).toEqual(ready('restarted', 'c'));
  expect(snapshots.at(-1)?.restart).toBe(false);
  page.dispose();
});

test('unseeded Search and header controllers issue one first-page request, ignore a second start, and retry the same first cursor', async () => {
  const searchReads: Array<string | undefined> = [];
  const searchWindows: RealmDiscoveryWindow[] = [];
  const searchPage = deferred<Page>();
  const search = createRealmPageProgress({
    read: async ({ cursor }) => {
      searchReads.push(cursor);
      return searchPage.promise;
    },
    publish: (window) => searchWindows.push(window),
  });
  expect(search.snapshot()).toMatchObject({ state: { kind: 'loading' }, pending: true });
  const searchStarted = search.start();
  search.start();
  expect(searchReads).toEqual([undefined]);
  expect(searchWindows.at(-1)).toMatchObject({ state: { kind: 'loading' }, pending: true });
  searchPage.resolve(ready('search-first', cursor));
  await searchStarted;
  expect(searchWindows.at(-1)?.state).toEqual(ready('search-first', cursor));
  search.dispose();

  const headerReads: SearchRealmDiscoveryRequest[] = [];
  const headerWindows: { state: RealmDiscoveryState; pending: boolean; retry: boolean }[] = [];
  const headerFailure = deferred<Page>();
  const header = createSearchRealmDiscoveryPage(
    async (request) => {
      headerReads.push(request);
      return headerReads.length === 1 ? headerFailure.promise : ready('header-retry', null);
    },
    'en',
    (state, progress) => headerWindows.push({ state, ...progress }),
  );
  const headerStarted = header.start();
  header.start();
  expect(headerReads).toEqual([{ locale: 'en', sort: 'trending', limit: 20 }]);
  headerFailure.resolve({ kind: 'unavailable' });
  await headerStarted;
  expect(headerWindows.at(-1)).toMatchObject({ state: { kind: 'unavailable' }, pending: false, retry: true });
  await header.retry();
  expect(headerReads[1]).toEqual({ locale: 'en', sort: 'trending', limit: 20 });
  expect(headerWindows.at(-1)?.state).toEqual(ready('header-retry', null));
  header.dispose();
});

test('dispose suppresses an unseeded first read or a late first-page publication, and a seeded window does not reread', async () => {
  let abandoned = 0;
  const beforeStart = createRealmPageProgress({
    read: async () => {
      abandoned += 1;
      return ready('abandoned', null);
    },
    publish: () => {
      abandoned += 1;
    },
  });
  beforeStart.dispose();
  await beforeStart.start();
  expect(abandoned).toBe(0);

  const late = deferred<Page>();
  const lateWindows: RealmDiscoveryWindow[] = [];
  const inFlight = createRealmPageProgress({
    read: async () => late.promise,
    publish: (window) => lateWindows.push(window),
  });
  const pending = inFlight.start();
  inFlight.dispose();
  late.resolve(ready('late', cursor));
  await pending;
  expect(lateWindows).toEqual([{ state: { kind: 'loading' }, pending: true, retry: false, restart: false }]);

  const seededReads: Array<string | undefined> = [];
  const seeded = createRealmPageProgress({
    initial: ready('seeded', cursor),
    read: async ({ cursor: next }) => {
      seededReads.push(next);
      return ready('more', null);
    },
    publish: () => {},
  });
  await seeded.start();
  expect(seededReads).toEqual([]);
  expect(seeded.snapshot().state).toEqual(ready('seeded', cursor));
  await seeded.next();
  expect(seededReads).toEqual([cursor]);
  seeded.dispose();
});
