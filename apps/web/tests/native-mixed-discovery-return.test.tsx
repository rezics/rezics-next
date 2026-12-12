import { expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { KernelClient } from '@rezics/client';
import type { HomeRealmResult } from '../src/features/pages/home-feed-realms';
import type { FeedInput, FeedItem, FeedPage, HomeFeedResult } from '../src/features/pages/home-feed-read';
mock.module('cloudflare:workers', () => ({ env: {} }));
const { HomeFeed, HomeFeedConsumer } = await import('../src/features/pages/home-feed');
const { createHomeRealmSelection } = await import('../src/features/pages/home-feed-realms');
const { discoveryCollectionCard } = await import('../src/kernel/fake/discovery-collection-card');
const {
  createHomeFeedWindow,
  HOME_FEED_LIMIT,
  homeFeedHistoryState,
  homeFeedNavigationDescriptor,
  readHomeFeedPage,
  readHomeFeedNavigationDescriptor,
} = await import('../src/features/pages/home-feed-read');
const { m } = await import('../src/paraglide/messages.js');

const location = { origin: 'https://example.test', pathname: '/en/' };
const selection: FeedInput = {
  stream: 'home',
  cursor: 'signed-native-frontier',
  kind: 'schema:Book',
  realmId: '01a1a000-0000-7000-8000-000000000811',
  ratingQuestionId: '01a1a000-0000-7000-8000-000000000812',
};

function page(id: string): HomeFeedResult {
  return {
    state: 'ready',
    page: {
      feedItems: [],
      next: id === 'initial' ? null : `frontier:${id}`,
      asOf: '2026-11-03T00:00:00Z',
      sources: { discovery: 'ready', following: 'not_requested', continue: 'not_requested' },
    },
  };
}

const collectionId = '01a1a000-0000-7000-8000-000000000821';
const reviewId = '01a1a000-0000-7000-8000-000000000822';
const discussionId = '01a1a000-0000-7000-8000-000000000823';
const subjectId = '01a1a000-0000-7000-8000-000000000824';
const realmId = '01a1a000-0000-7000-8000-000000000825';

function mixedRows(): FeedItem[] {
  const collection: FeedItem = {
    id: `discovery:commerce:${collectionId}`,
    source: 'discovery',
    key: { owner: 'commerce', kind: 'collection', route: 4660, id: collectionId },
    occurredAt: null,
    summary: {
      id: collectionId,
      title: 'Reading shelf',
      description: 'Short novels.',
      card: discoveryCollectionCard({ id: collectionId, title: 'Reading shelf', description: 'Short novels.' }),
    },
    destination: { kind: 'collection', id: collectionId, title: 'Reading shelf' },
  };
  const review: FeedItem = {
    id: `discovery:content:${reviewId}`,
    source: 'discovery',
    key: { owner: 'content', kind: 'review', route: 4660, id: reviewId },
    occurredAt: null,
    summary: {
      id: reviewId,
      kind: 'review',
      title: 'A careful reread',
      author: { displayName: 'Current Reader', handle: 'reader' },
      excerpt: 'The opening holds.',
      subject: { id: subjectId, title: 'The Little Prince' },
    },
    destination: { kind: 'thread', id: reviewId, title: 'A careful reread' },
  };
  const followingReview: FeedItem = {
    id: `following:review:${discussionId}`,
    source: 'following',
    key: { owner: 'content', kind: 'thread', route: 4660, id: discussionId },
    occurredAt: null,
    summary: { id: discussionId, kind: 'review', title: 'A followed review', createdAt: '2026-11-03T00:00:00Z' },
    destination: { kind: 'thread', id: discussionId, title: 'A followed review' },
  };
  const discussion: FeedItem = {
    id: 'following:thread:discussion',
    source: 'following',
    key: { owner: 'content', kind: 'thread', route: 4660, id: '01a1a000-0000-7000-8000-000000000827' },
    occurredAt: null,
    summary: {
      id: '01a1a000-0000-7000-8000-000000000827',
      kind: 'discussion',
      title: 'A discussion',
      createdAt: '2026-11-03T00:00:00Z',
    },
    destination: { kind: 'thread', id: '01a1a000-0000-7000-8000-000000000827', title: 'A discussion' },
  };
  const realm: FeedItem = {
    id: `discovery:community:${realmId}`,
    source: 'discovery',
    key: { owner: 'community', kind: 'realm', route: 0, id: realmId },
    occurredAt: null,
    summary: {
      id: realmId,
      title: 'Quiet room',
      address: 'quiet-room',
      summary: 'A quiet reading room.',
    },
    destination: { kind: 'realm', id: realmId, title: 'Quiet room', address: 'quiet-room' },
  };
  return [collection, review, followingReview, discussion, realm];
}

test('owner return restores only a bounded same-origin selection and opaque frontier', async () => {
  const descriptor = homeFeedNavigationDescriptor(selection, location, 'en')!;
  const state = homeFeedHistoryState({ router: { route: '/' } }, descriptor);
  expect(readHomeFeedNavigationDescriptor(state, location, 'en')?.input).toEqual(selection);
  expect(readHomeFeedNavigationDescriptor(state, location, 'fr')).toBeUndefined();
  expect(JSON.stringify(descriptor)).not.toContain('feedItems');
  expect(JSON.stringify(descriptor)).not.toContain('private');
  expect(readHomeFeedNavigationDescriptor(state, { ...location, origin: 'https://other.test' }, 'en')).toBeUndefined();
  expect(readHomeFeedNavigationDescriptor(state, { ...location, pathname: '/en/search' }, 'en')).toBeUndefined();
  const oversized = homeFeedNavigationDescriptor({ ...selection, cursor: 'x'.repeat(32_769) }, location, 'en');
  expect(oversized).toMatchObject({
    frontierUnavailable: true,
    input: { kind: selection.kind, realmId: selection.realmId },
  });
  expect(oversized?.input).not.toHaveProperty('cursor');
  expect(
    readHomeFeedNavigationDescriptor(homeFeedHistoryState({}, oversized), location, 'en')?.frontierUnavailable,
  ).toBe(true);
  expect(
    homeFeedNavigationDescriptor({ ...selection, kind: `schema:${String.fromCharCode(10)}Book` }, location, 'en'),
  ).toBeUndefined();
  expect(
    homeFeedNavigationDescriptor({ ...selection, extraFilter: 'rating>4' } as FeedInput, location, 'en'),
  ).toBeUndefined();

  const requests: FeedInput[] = [];
  const controller = createHomeFeedWindow({ state: 'loading', code: 'loading' }, async (input) => {
    requests.push(input);
    return page('returned');
  });
  await controller.load(readHomeFeedNavigationDescriptor(state, location, 'en')!.input);
  expect(requests).toEqual([selection]);
  expect(controller.snapshot().result).toEqual(page('returned'));
  expect(homeFeedHistoryState(state, undefined)).not.toHaveProperty('rezicsHomeFeed');
});

test('selection replacement retires the old page and ignores its late response', async () => {
  const requests = new Map<string, { resolve: (result: HomeFeedResult) => void; signal: AbortSignal }>();
  const controller = createHomeFeedWindow({ state: 'loading', code: 'loading' }, async (input, signal) => {
    return new Promise((resolve) => requests.set(input.kind!, { resolve, signal }));
  });
  const book = controller.load({ stream: 'home', kind: 'schema:Book' });
  const movie = controller.load({ stream: 'home', kind: 'schema:Movie' });
  expect(requests.get('schema:Book')!.signal.aborted).toBe(true);
  expect(controller.adoptSeed(page('unrelated-server-seed'))).toBe(false);
  requests.get('schema:Book')!.resolve(page('stale-book'));
  await book;
  expect(controller.snapshot()).toMatchObject({
    busy: true,
    result: { state: 'loading' },
    input: { kind: 'schema:Movie' },
  });
  requests.get('schema:Movie')!.resolve(page('current-movie'));
  await movie;
  expect(controller.snapshot().result).toEqual(page('current-movie'));
});

test('a mounted anonymous Home adopts a ready server seed and retires its late browser read', async () => {
  const { Window } = await import(
    Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
  );
  const browser = new Window({ url: 'https://example.test/en/' });
  const globals = {
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    HTMLButtonElement: browser.HTMLButtonElement,
    Element: browser.Element,
    Node: browser.Node,
    Document: browser.Document,
    ShadowRoot: browser.ShadowRoot,
    DocumentFragment: browser.DocumentFragment,
    MutationObserver: browser.MutationObserver,
    ResizeObserver: browser.ResizeObserver,
    getComputedStyle: browser.getComputedStyle.bind(browser),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const { createRoot } = await import('react-dom/client');
  const host = browser.document.createElement('div');
  browser.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  const rows = mixedRows();
  const readyPage = (feedItems: FeedItem[], following: 'ready' | 'not_requested'): HomeFeedResult => ({
    state: 'ready',
    page: {
      feedItems,
      next: null,
      asOf: '2026-11-03T00:00:00Z',
      sources: { discovery: 'ready', following, continue: 'not_requested' },
    },
  });
  const results = {
    anonymous: readyPage(
      rows.filter((item) => item.source === 'discovery'),
      'not_requested',
    ),
    member: readyPage(rows, 'ready'),
  } satisfies Record<'anonymous' | 'member', HomeFeedResult>;
  const pending: Array<{
    identity: 'anonymous' | 'member';
    signal: AbortSignal;
    resolve: (result: HomeFeedResult) => void;
  }> = [];
  const props = (
    identity: 'anonymous' | 'member',
    initial: HomeFeedResult = { state: 'loading', code: 'loading' },
  ) => ({
    initial,
    locale: 'en',
    signedIn: identity === 'member',
    reader: identity === 'member' ? 'reader' : null,
    credentialEpoch: identity === 'member' ? 'reader:prepared' : null,
    origin: 'https://example.test',
    read: (_input: FeedInput, signal: AbortSignal) =>
      new Promise<HomeFeedResult>((resolve) => pending.push({ identity, signal, resolve })),
    readKinds: async () => ({ status: 'unavailable' as const }),
    readRealm: async () => ({ status: 'unavailable' as const }),
    readQuestions: async () => ({ status: 'unavailable' as const, code: 'unavailable' }),
    readQuestion: async () => ({ status: 'unavailable' as const, code: 'unavailable' }),
  });
  try {
    await act(async () =>
      root.render(
        <>
          <div data-identity="seeded">
            <HomeFeedConsumer {...props('anonymous', results.anonymous)} />
          </div>
          <div data-identity="anonymous">
            <HomeFeedConsumer {...props('anonymous')} />
          </div>
          <div data-identity="member">
            <HomeFeedConsumer {...props('member')} />
          </div>
        </>,
      ),
    );
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(pending.map(({ identity }) => identity)).toEqual(['anonymous', 'member']);
    const seededReader = host.querySelector('[data-identity="seeded"] main')!;
    expect(seededReader.querySelector(`a[href="/en/collections/${collectionId}"]`)).not.toBeNull();
    expect(seededReader.querySelector(`a[href^="/en/threads/${reviewId}/"]`)).not.toBeNull();
    expect(seededReader.querySelector('a[href="/en/realms/by-address/quiet-room"]')).not.toBeNull();
    expect(seededReader.textContent).not.toContain('A followed review');
    expect(seededReader.getAttribute('aria-busy')).toBe('false');
    for (const identity of ['anonymous', 'member'] as const) {
      const reader = host.querySelector(`[data-identity="${identity}"] main`)!;
      expect(reader.getAttribute('aria-busy')).toBe('true');
    }
    expect(pending).toHaveLength(2);
    await act(async () =>
      root.render(
        <>
          <div data-identity="seeded">
            <HomeFeedConsumer {...props('anonymous', results.anonymous)} />
          </div>
          <div data-identity="anonymous">
            <HomeFeedConsumer {...props('anonymous', results.anonymous)} />
          </div>
          <div data-identity="member">
            <HomeFeedConsumer {...props('member')} />
          </div>
        </>,
      ),
    );
    const anonymousRead = pending.find(({ identity }) => identity === 'anonymous')!;
    const memberRead = pending.find(({ identity }) => identity === 'member')!;
    expect(anonymousRead.signal.aborted).toBe(true);
    expect(memberRead.signal.aborted).toBe(false);
    expect(pending).toHaveLength(2);
    const anonymousReader = host.querySelector('[data-identity="anonymous"] main')!;
    expect(anonymousReader.getAttribute('aria-busy')).toBe('false');
    expect(anonymousReader.getAttribute('data-home-feed-state')).toBe('ready');
    expect(
      [...anonymousReader.querySelectorAll('[data-feed-id]')].map((item) => item.getAttribute('data-feed-id')),
    ).toEqual(rows.filter((item) => item.source === 'discovery').map((item) => item.id));
    await act(async () => {
      anonymousRead.resolve(page('late-anonymous'));
      await Promise.resolve();
    });
    expect(anonymousReader.getAttribute('data-home-feed-state')).toBe('ready');
    await act(async () => {
      for (const request of pending) request.resolve(results[request.identity]);
      await Promise.resolve();
    });
    for (const identity of ['anonymous', 'member'] as const) {
      const reader = host.querySelector(`[data-identity="${identity}"] main`)!;
      const expected = identity === 'anonymous' ? rows.filter((item) => item.source === 'discovery') : rows;
      expect(reader.getAttribute('aria-busy')).toBe('false');
      expect(reader.getAttribute('data-home-feed-state')).toBe('ready');
      expect([...reader.querySelectorAll('[data-feed-id]')].map((item) => item.getAttribute('data-feed-id'))).toEqual(
        expected.map((item) => item.id),
      );
    }
  } finally {
    await act(async () => root.unmount());
    await browser.happyDOM.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

test('return revalidates Realm access and shows restart for an expired native frontier', async () => {
  const returnedRealm = {
    realmId,
    title: 'Quiet room',
    address: 'quiet-room',
    headRevisionId: '01a1a000-0000-7000-8000-000000000827',
  };
  let reads = 0;
  const outcomes: HomeRealmResult[] = [
    { status: 'ready', realm: returnedRealm },
    { status: 'denied', realmId },
  ];
  const realms = createHomeRealmSelection(
    async () => {
      reads++;
      return outcomes.shift()!;
    },
    () => undefined,
  );
  await realms.restore(realmId);
  expect(realms.snapshot().selected?.realmId).toBe(realmId);
  await realms.restore(realmId);
  expect(reads).toBe(2);
  expect(realms.snapshot()).toMatchObject({ status: 'denied', available: false });
  expect(realms.snapshot().selected).toBeUndefined();

  const expired = {
    feedItems: {
      get: async () => ({ status: 400, error: { value: { code: 'stale_cursor' } }, data: undefined }),
    },
  } as unknown as KernelClient;
  expect(await readHomeFeedPage(expired, selection)).toEqual({ state: 'cursor', code: 'stale_cursor' });
  const recovery = renderToStaticMarkup(
    <HomeFeed result={{ state: 'cursor', code: 'stale_cursor' }} locale="en" onRestart={() => undefined} />,
  );
  expect(recovery).toContain(m.home_feed_restart({}, { locale: 'en' }));
});

test('repeated Next shares one native read, replaces the page and rejects oversized responses', async () => {
  const rows = mixedRows().filter((item) => item.source === 'discovery');
  let nativePage: FeedPage = {
    feedItems: rows.slice(0, 1),
    next: 'opaque-next',
    asOf: '2026-11-03T00:00:00Z',
    sources: { discovery: 'ready', following: 'not_requested', continue: 'not_requested' },
  };
  const calls: unknown[] = [];
  const client = {
    feedItems: {
      get: async ({ query }: { query: unknown }) => {
        calls.push(query);
        return { status: 200, data: nativePage };
      },
    },
  } as unknown as KernelClient;
  const controller = createHomeFeedWindow({ state: 'loading', code: 'loading' }, (request, signal) =>
    readHomeFeedPage(client, request, undefined, signal),
  );
  await Promise.all([controller.load(selection), controller.load(selection)]);
  expect(calls).toEqual([{ ...selection, limit: 20 }]);
  expect(controller.snapshot().result).toMatchObject({ state: 'ready', page: { next: 'opaque-next' } });

  const next = { ...selection, cursor: 'opaque-next' };
  nativePage = { ...nativePage, feedItems: rows.slice(1), next: null };
  await controller.load(next);
  expect(calls).toEqual([
    { ...selection, limit: 20 },
    { ...next, limit: 20 },
  ]);
  expect(controller.snapshot().result).toEqual({ state: 'ready', page: nativePage });

  nativePage = { ...nativePage, feedItems: Array.from({ length: HOME_FEED_LIMIT + 1 }, () => rows[0]!) };
  expect(await readHomeFeedPage(client, next)).toEqual({ state: 'unavailable', code: 'invalid_feed_response' });
});
