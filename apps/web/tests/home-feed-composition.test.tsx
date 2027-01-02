import { installLayoutGlobals, installReactGlobals } from './support/dom-globals.ts';
import './support/ensure-document.ts';
import { afterAll, expect, expectTypeOf, mock, setSystemTime, test } from 'bun:test';
import type { FeedItem as InstalledFeedItem, FeedPage as InstalledFeedPage } from '@rezics/client';
import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import { bundledRelease } from '@rezics/definitions/bundled';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { within } from '@testing-library/dom';
import { AsyncLocalStorage } from 'node:async_hooks';
import { act } from 'react';
import { m } from '../src/paraglide/messages.js';
import { renderToStaticMarkup } from 'react-dom/server';
import pageData from '../../../scripts/page-data-sections.json';
import { createHomeFeedWindow, readHomeFeedNavigationDescriptor } from '../src/features/feed/home-feed-window';
import { homeFeedViewer, type FeedInput, type HomeFeedResult } from '../src/features/pages/home-feed-read';
import type { QuestionPointResult } from '../src/features/pages/home-feed-questions';
import {
  homeFeedStoryPage,
  homeKindStoryPage,
  homeQuestionStoryPage,
  homeStorySpace,
  type HomeFeedStory,
} from '../src/kernel/fake/home-feed-stories';
import { setLocale } from '../src/paraglide/runtime.js';
import homePageRecording from '../src/kernel/recorded/home-page.json';
import type { BrowserSession } from '../src/reader/lifetime/contract';
import { createReadingHistory } from '../src/shell/reading-history';
import { installPostReadingDom } from './post-reading-dom';
import { selectTrigger, selectValue } from './support/select';

type InstalledCollectionCard = Extract<
  InstalledFeedItem,
  { key: { owner: 'commerce'; kind: 'collection' } }
>['summary']['card'];
type InstalledViewerCurrent = Extract<NonNullable<InstalledFeedPage['viewerPersonalActions']>, { state: 'current' }>;
expectTypeOf<InstalledCollectionCard['destination']>().toEqualTypeOf<`/collections/${string}`>();
expectTypeOf<InstalledCollectionCard['preview']['state']>().toEqualTypeOf<
  'available' | 'empty' | 'withheld' | 'unavailable'
>();
expectTypeOf<InstalledViewerCurrent['rows'][number]['actions']['state']>().toEqualTypeOf<'current' | 'unavailable'>();

type HomeQueries = typeof import('../src/features/pages/home-queries');
type HomeQueryPage = Awaited<ReturnType<NonNullable<ReturnType<HomeQueries['homePageQuery']>['queryFn']>>>;
type PublicHomePage = Awaited<ReturnType<HomeQueries['readPublicHomePage']>>;
type PrivateHomePage = Awaited<ReturnType<HomeQueries['readPrivateHomePage']>>;
type ReadyHome = Extract<HomeFeedResult, { state: 'ready' }>;
type ReadyCollectionCard = Extract<
  ReadyHome['page']['feedItems'][number],
  { key: { owner: 'commerce'; kind: 'collection' } }
>['summary']['card'];
type ReadyViewerCurrent = Extract<NonNullable<ReadyHome['page']['viewerPersonalActions']>, { state: 'current' }>;
expectTypeOf<Extract<HomeQueryPage['feed'], { state: 'ready' }>['page']>().toEqualTypeOf<InstalledFeedPage>();
expectTypeOf<Extract<PublicHomePage, { state: 'ready' }>['page']>().toEqualTypeOf<InstalledFeedPage>();
expectTypeOf<Extract<PrivateHomePage, { state: 'ready' }>['page']>().toEqualTypeOf<InstalledFeedPage>();
expectTypeOf<ReadyCollectionCard['destination']>().toEqualTypeOf<`/collections/${string}`>();
expectTypeOf<ReadyViewerCurrent['rows'][number]['actions']['state']>().toEqualTypeOf<'current' | 'unavailable'>();

let request = new Request('https://rezics.example/en');
let sessionReads = 0;
const headers: Record<string, string> = {};
const env = {
  KERNEL_ORIGIN: 'https://kernel.example',
  PUBLIC_ORIGIN: 'https://rezics.example',
  AUTH_ISSUER: 'https://auth.example',
  API_RESOURCE: 'https://kernel.example',
  WEBSITE_SCOPES: 'openid',
  WEBSITE_CLIENT_ID: 'web',
  WEBSITE_CLIENT_KEY: '{}',
  SESSIONS: {
    idFromName: (id: string) => id,
    get: () => ({
      credentialIfFresh: async () => {
        sessionReads++;
        return { status: 'active', accessToken: 'private-token', subject: 'viewer-a', csrfToken: 'csrf-a' };
      },
    }),
  },
};
mock.module('cloudflare:workers', () => ({ env }));
// Server functions execute on the Worker even when a mounted browser component calls them.
const serverCall = new AsyncLocalStorage<boolean>();
mock.module('@tanstack/react-start', async () => {
  const story = await import('../.storybook/react-start');
  type Implementation = (...args: never[]) => unknown;
  return {
    ...story,
    createServerFn() {
      const chain = story.createServerFn();
      const handle = chain.handler;
      return Object.assign(chain, {
        handler<T extends Implementation>(handler: T): T {
          return handle(((...args: never[]) => serverCall.run(true, () => handler(...args))) as T);
        },
      });
    },
    createIsomorphicFn() {
      return {
        server(server: Implementation) {
          return {
            client(client: Implementation) {
              return (...args: never[]) =>
                (serverCall.getStore() || typeof window === 'undefined' ? server : client)(...args);
            },
          };
        },
      };
    },
  };
});
mock.module('@tanstack/react-start/server', async () => ({
  ...(await import('../.storybook/react-start')),
  getRequest: () => request,
  setResponseHeader: (name: string, value: string) => {
    headers[name] = value;
  },
}));
const { HomeFeed, HomeFeedConsumer } = await import('../src/features/feed/home-feed');
const { homePageQuery, readHomeKinds, readPrivateHomePage, readPublicHomePage, readHomeQuestions } =
  await import('../src/features/pages/home-queries');
const { Home } = await import('../src/routes/-home');
const liveFetch = globalThis.fetch;
afterAll(() => {
  globalThis.fetch = liveFetch;
  mock.restore();
});

async function mountHomeFixture() {
  const { Window } = await import('happy-dom');
  const browser = new Window({ url: 'https://rezics.example/en' });
  browser.HTMLElement.prototype.scrollIntoView = function () {};
  const restoreDomGlobals = installLayoutGlobals(browser, {
    HTMLInputElement: browser.HTMLInputElement,
    HTMLButtonElement: browser.HTMLButtonElement,
    ShadowRoot: browser.ShadowRoot,
    Event: browser.Event,
    NodeFilter: browser.NodeFilter,
    KeyboardEvent: browser.KeyboardEvent,
    FocusEvent: browser.FocusEvent,
    MouseEvent: browser.MouseEvent,
    PointerEvent: browser.PointerEvent,
    CSS: browser.CSS,
  });
  const { default: userEvent } = await import('@testing-library/user-event');
  const user = userEvent.setup({ document: browser.document });
  const { createRoot } = await import('react-dom/client');
  const host = browser.document.createElement('div') as unknown as HTMLDivElement;
  browser.document.body.append(host);
  const root = createRoot(host);
  const button = (label: string) => {
    const target = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (node) => node.textContent === label || node.getAttribute('aria-label') === label,
    );
    if (!target) throw new Error(`Missing Home control: ${label}`);
    return target;
  };
  const openFilters = async () => {
    const panel = host.querySelector<HTMLElement>('[data-home-filter-surface]');
    if (!panel?.hidden) return;
    const opener = host.querySelector<HTMLButtonElement>('[data-slot=filter-button]');
    if (!opener) throw new Error('Missing Home filter opener');
    await act(async () => opener.click());
  };
  const click = async (label: string) => {
    if (button(label).closest('[role="dialog"][hidden]')) await openFilters();
    await act(async () => button(label).click());
  };
  function trigger(label: string) {
    const section = [...host.querySelectorAll('section[aria-label]')].find(
      (node) => node.getAttribute('aria-label') === label,
    );
    if (!section) throw new Error(`Missing Home selection: ${label}`);
    return selectTrigger(section);
  }
  const openOptions = async (label: string) => {
    await openFilters();
    const control = trigger(label);
    await act(async () => {
      control.focus();
      await user.keyboard('{ArrowDown}');
    });
    const list = host.ownerDocument.getElementById(control.getAttribute('aria-controls')!);
    if (!list) throw new Error(`Missing options for ${label}`);
    return [...list.querySelectorAll<HTMLElement>('[role="option"]')];
  };
  return {
    browser,
    host,
    root,
    user,
    button,
    click,
    trigger,
    async choose(label: string, name: string) {
      const option = (await openOptions(label)).find((item) => item.textContent === name);
      if (!option) throw new Error(`Missing option ${name} for ${label}`);
      await act(async () => {
        option.focus();
        await user.keyboard('{Enter}');
      });
    },
    async options(label: string): Promise<string[]> {
      const names = (await openOptions(label)).map((item) => item.textContent ?? '');
      await act(async () => user.keyboard('{Escape}'));
      return names;
    },
    async close() {
      await act(async () => root.unmount());
      await browser.happyDOM.close();
      restoreDomGlobals();
    },
  };
}

test('Home kind choices send directory-only pages and refuse result and count fields', async () => {
  const sent: unknown[] = [];
  let invalid: 'hits' | 'count' | undefined;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = new Request(input, init);
    expect(new URL(call.url).pathname).toBe('/v1/subjects:search');
    expect(call.cache).toBe('no-store');
    expect(call.redirect).toBe('manual');
    expect(call.headers.has('authorization')).toBe(false);
    const body = await call.json();
    sent.push(body);
    const kinds = homeKindStoryPage(body.kindPage.cursor);
    if (invalid === 'count') kinds.values[0]!.count = { kind: kinds.values[0]!.id, unavailable: true };
    return Response.json({ as_of: '2026-11-01T00:00:00Z', kinds, ...(invalid === 'hits' ? { hits: [] } : {}) });
  }) as typeof fetch;
  try {
    const first = await readHomeKinds({ data: { locale: 'en' } });
    expect(first).toMatchObject({
      status: 'ready',
      kinds: {
        values: [{ id: 'schema:Book', descriptions: { en: expect.any(String) } }],
        next: 'illustrative-kind-frontier',
      },
    });
    expect(await readHomeKinds({ data: { locale: 'en', cursor: 'illustrative-kind-frontier' } })).toMatchObject({
      status: 'ready',
      kinds: { values: [{ id: 'account' }], next: null },
    });
    expect(sent).toEqual([
      { representation: 'discovery-v1', languages: ['en'], kindPage: { limit: 8, metadataOnly: true } },
      {
        representation: 'discovery-v1',
        languages: ['en'],
        kindPage: { limit: 8, metadataOnly: true, cursor: 'illustrative-kind-frontier' },
      },
    ]);
    for (const field of ['hits', 'count'] as const) {
      invalid = field;
      expect(await readHomeKinds({ data: { locale: 'en' } })).toEqual({ status: 'unavailable', retryable: false });
    }
  } finally {
    globalThis.fetch = liveFetch;
  }
});

test('Home kind choices use exact released catalogue Types with Search closed', async () => {
  const calls: string[] = [];
  let wrongType = false;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = new Request(input, init);
    const url = new URL(call.url);
    calls.push(decodeURIComponent(url.pathname));
    expect(call.headers.has('authorization')).toBe(false);
    if (url.pathname === '/v1/subjects:search') return Response.json({ code: 'platform_closed' }, { status: 403 });
    const typeId = decodeURIComponent(url.pathname.split('/').at(-2)!);
    const definition = bundledRelease.types[typeId]!;
    expect(call.method).toBe('GET');
    expect(url.searchParams.get('locale')).toBe('en');
    return Response.json({
      typeId: wrongType && typeId === BOOK_CATALOGUE_TYPES[0] ? BOOK_CATALOGUE_TYPES[1] : typeId,
      label: definition.labels.en,
      language: 'en',
    });
  }) as typeof fetch;
  try {
    expect(await readHomeKinds({ data: { locale: 'en' } })).toMatchObject({
      status: 'ready',
      kinds: {
        values: BOOK_CATALOGUE_TYPES.map((id) => ({ id, labels: { en: bundledRelease.types[id]!.labels.en } })),
        next: null,
      },
    });
    expect(await readHomeKinds({ data: { locale: 'en', cursor: 'previously-admitted' } })).toEqual({
      status: 'restart',
    });
    expect(calls).toEqual([
      '/v1/subjects:search',
      ...BOOK_CATALOGUE_TYPES.map((id) => `/v1/definitionTypes/${id}/frame`),
      '/v1/subjects:search',
    ]);
    wrongType = true;
    expect(await readHomeKinds({ data: { locale: 'en' } })).toEqual({ status: 'unavailable' });
  } finally {
    globalThis.fetch = liveFetch;
  }
});

test('The default home route renders a bounded mixed discovery Following and Continue stream with honest source states and private session isolation', async () => {
  setLocale('en', { reload: false });
  const calls: Request[] = [];
  let selected: HomeFeedStory = 'mixed';
  let pause: Promise<void> | undefined;
  let choicePause: Promise<void> | undefined;
  let feedStatus = 200;
  let choicesUnavailable = false;
  let questionStatus = 200;
  let pointStatus = 200;
  let questionRevision = 1;
  let pointLabel: string | undefined;
  let emptyQuestionPage = false;
  let oversizedQuestions = false;
  let repeatedQuestionCursor = false;
  let directoryPause: Promise<void> | undefined;
  let pointPause: Promise<void> | undefined;
  const firstQuestion = homeQuestionStoryPage().ratingQuestions[0]!;
  const secondQuestion = homeQuestionStoryPage('illustrative-question-frontier').ratingQuestions[0]!;
  // Selected HTTP source response for a consumer regression, not proof of native producer acceptance.
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = new Request(input, init);
    calls.push(call);
    const url = new URL(call.url);
    if (url.pathname === '/v1/pages:read') {
      expect(call.method).toBe('POST');
      expect(await call.json()).toEqual({ target: { route: '/' }, languages: ['en'] });
      expect(call.headers.has('authorization')).toBe(false);
      return Response.json(homePageRecording);
    }
    if (url.pathname === '/v1/rating-questions') {
      expect(url.searchParams.get('limit')).toBe('20');
      expect([...url.searchParams.keys()].sort()).toEqual(
        url.searchParams.has('cursor') ? ['cursor', 'limit'] : ['limit'],
      );
      expect(call.cache).toBe('no-store');
      expect(call.redirect).toBe('manual');
      if (directoryPause) await directoryPause;
      if (questionStatus !== 200)
        return Response.json(
          {
            code:
              questionStatus === 409
                ? 'stale_cursor'
                : questionStatus === 400
                  ? 'invalid_cursor'
                  : 'dependency_unavailable',
          },
          { status: questionStatus },
        );
      const page = homeQuestionStoryPage(url.searchParams.get('cursor') ?? undefined);
      return Response.json({
        ...page,
        ...(repeatedQuestionCursor ? { next: url.searchParams.get('cursor') } : {}),
        ratingQuestions: oversizedQuestions
          ? Array.from({ length: 21 }, (_, index) => ({
              ...firstQuestion,
              id: `00000000-0000-7000-8000-${String(index).padStart(12, '0')}`,
            }))
          : emptyQuestionPage
            ? []
            : page.ratingQuestions.map((question) => ({ ...question, revision: questionRevision })),
      });
    }
    if (url.pathname.startsWith('/v1/rating-questions/')) {
      expect([...url.searchParams.keys()]).toEqual([]); // No revision, counts or eligibility query.
      expect(call.cache).toBe('no-store');
      expect(call.redirect).toBe('manual');
      const id = url.pathname.split('/').at(-1);
      const question = id === firstQuestion.id ? firstQuestion : secondQuestion;
      const revision = questionRevision;
      if (pointPause) await pointPause;
      if (pointStatus !== 200)
        return Response.json(
          { code: pointStatus === 404 ? 'not_found' : 'permission_denied' },
          { status: pointStatus },
        );
      return Response.json({ ...question, revision, label: pointLabel ?? question.label });
    }
    if (url.pathname.startsWith('/v1/realmAddresses/')) {
      expect(call.cache).toBe('no-store');
      expect(call.redirect).toBe('manual');
      return Response.json({ realmId: homeStorySpace.realmId });
    }
    if (url.pathname === `/v1/realms/${homeStorySpace.realmId}`) {
      expect(call.cache).toBe('no-store');
      expect(call.redirect).toBe('manual');
      return Response.json({ realm: homeStorySpace });
    }
    if (url.pathname === '/v1/subjects:search') {
      const body = (await call.json()) as {
        representation: string;
        languages: string[];
        kindPage: { limit: number; cursor?: string; metadataOnly: true };
        limit?: number;
        cursor?: string;
        kindCountLeaf?: number;
      };
      expect(body.representation).toBe('discovery-v1');
      expect(body.languages).toEqual(['en']);
      expect(body.kindPage.limit).toBe(8);
      expect(body.kindPage.metadataOnly).toBe(true);
      expect(body.limit).toBeUndefined();
      expect(body.cursor).toBeUndefined();
      expect(body.kindCountLeaf).toBeUndefined();
      expect(call.headers.has('authorization')).toBe(false);
      if (choicePause) await choicePause;
      if (choicesUnavailable) return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
      const kinds = homeKindStoryPage(body.kindPage.cursor);
      return Response.json({ kinds, as_of: '2026-11-01T00:00:00Z' });
    }
    expect(url.pathname).toBe('/v1/feedItems');
    expect(new URL(call.url).searchParams.get('limit')).toBe('20');
    const personal = call.headers.has('authorization');
    expect(personal ? sessionReads > 0 : true).toBe(true);
    if (pause) await pause;
    if (feedStatus !== 200)
      return Response.json(
        {
          code:
            feedStatus === 409 ? 'invalid_cursor' : feedStatus === 422 ? 'unsupported_query' : 'dependency_unavailable',
        },
        { status: feedStatus },
      );
    const state = url.searchParams.get('stream') === 'following' ? 'following' : selected;
    const page = homeFeedStoryPage(
      'en',
      personal,
      state,
      url.searchParams.get('cursor') ?? undefined,
      url.searchParams.get('kind') ?? undefined,
      url.searchParams.get('realmId') ?? undefined,
      url.searchParams.get('ratingQuestionId') ?? undefined,
    );
    return Response.json(page, { headers: { 'cache-control': personal ? 'private, no-store' : 'public, max-age=60' } });
  }) as typeof fetch;

  const client = new QueryClient();
  const loaded = await client.fetchQuery(homePageQuery('en'));
  const publicHtml = serverCall.run(true, () =>
    renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <Home />
      </QueryClientProvider>,
    ),
  );
  expect(publicHtml).toContain('The Little Prince');
  expect(publicHtml).not.toContain('Letters from B-612');
  expect(publicHtml).not.toContain('data-feed-source="continue"');
  expect(publicHtml).not.toContain('id="home-catalogue"');
  expect(sessionReads).toBe(0);
  expect(calls.map((call) => [call.method, new URL(call.url).pathname])).toEqual([['GET', '/v1/feedItems']]);
  expect(calls.every((call) => !call.headers.has('authorization'))).toBe(true);

  const fallbackClient = new QueryClient();
  const beforeFallback = calls.length;
  selected = 'unavailable';
  try {
    await fallbackClient.fetchQuery(homePageQuery('en'));
    const fallback = serverCall.run(true, () =>
      renderToStaticMarkup(
        <QueryClientProvider client={fallbackClient}>
          <Home />
        </QueryClientProvider>,
      ),
    );
    expect(fallback).toContain('id="home-catalogue"');
    expect(fallback).not.toContain('data-feed-source="continue"');
    expect(calls.slice(beforeFallback).map((call) => [call.method, new URL(call.url).pathname])).toEqual([
      ['GET', '/v1/feedItems'],
      ['POST', '/v1/pages:read'],
    ]);
    expect(calls.slice(beforeFallback).every((call) => !call.headers.has('authorization'))).toBe(true);
    expect(sessionReads).toBe(0);
  } finally {
    selected = 'mixed';
    fallbackClient.clear();
  }

  request = new Request('https://rezics.example/en', {
    headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` },
  });
  const viewer = homeFeedViewer({ state: 'signed-in', subject: 'viewer-a', csrfToken: 'csrf-a' })!;
  const window = createHomeFeedWindow(loaded.feed, (input) =>
    readPrivateHomePage({ data: { locale: 'en', viewer: viewer.subject, ...input } }),
  );
  await window.load({ stream: 'home' });
  expect(headers['Cache-Control']).toBe('private, no-store');
  const mixed = window.snapshot().result;
  expect(mixed.state).toBe('ready');
  if (mixed.state !== 'ready') throw new Error('Expected mixed feed');
  const html = renderToStaticMarkup(<HomeFeed result={mixed} locale="en" signedIn />);
  const orderedIds = [...html.matchAll(/data-feed-id="([^"]+)"/g)].map((match) => match[1]);
  expect(orderedIds).toEqual(mixed.page.feedItems.map((item) => item.id));
  expect(orderedIds.length).toBeLessThanOrEqual(20);
  expect(html).toContain('following:ready');
  expect(html).toContain('data-feed-source="continue"');
  const continuation = html.split('data-feed-source="continue"')[1]!;
  expect(continuation).toContain(
    'href="/en/subjects/01a17ff1-7bf0-727b-b8b0-dd59cf6e7a7f/the-little-prince?open=read"',
  );
  expect(continuation).toContain('5 chapters read');
  expect(continuation).not.toContain('/en/library/progress/');
  expect(html).not.toContain('No recent activity');
  selected = 'partial';
  await window.load({ stream: 'home' });
  const partial = renderToStaticMarkup(<HomeFeed result={window.snapshot().result} locale="en" signedIn />);
  expect(partial).toContain('following:unavailable');
  expect(partial).toContain('data-feed-source="continue"');
  expect(partial).not.toContain('No recent activity');
  selected = 'mixed';
  const cursor = mixed.page.next!;
  await window.load({ stream: 'home', cursor });
  expect(new URL(calls.at(-1)!.url).searchParams.get('cursor')).toBe(cursor);
  const next = window.snapshot().result;
  if (next.state !== 'ready') throw new Error('Expected continuation');
  expect(next.page.feedItems).toHaveLength(1);
  expect(next.page.feedItems[0]!.destination.kind).toBe('collection');
  expect(renderToStaticMarkup(<HomeFeed result={next} locale="en" signedIn />)).not.toContain('Letters from B-612');

  await window.load({ stream: 'following' });
  const following = window.snapshot().result;
  if (following.state !== 'ready') throw new Error('Expected Following');
  expect(following.page.feedItems.every((item) => item.source === 'following')).toBe(true);
  expect(new URL(calls.at(-1)!.url).searchParams.has('cursor')).toBe(false);

  // The route's viewer key changes synchronously; clearing also invalidates an older in-flight response.
  expect(homeFeedViewer({ state: 'signed-in', subject: 'viewer-b', csrfToken: 'csrf-b' })!.scope).not.toBe(
    viewer.scope,
  );
  expect(homeFeedViewer({ state: 'signed-in', subject: 'viewer-a', csrfToken: 'rotated' })!.scope).not.toBe(
    viewer.scope,
  );
  expect(homeFeedViewer({ state: 'signed-out', subject: 'viewer-a', csrfToken: 'csrf-a' })).toBeNull();
  let resume!: () => void;
  pause = new Promise<void>((resolve) => {
    resume = resolve;
  });
  const pending = window.load({ stream: 'home' });
  window.clear();
  resume();
  await pending;
  pause = undefined;
  expect(window.snapshot().input).toEqual({ stream: 'home' });
  expect(window.snapshot().result).toEqual(loaded.feed);
  const countBeforeMismatch = calls.length;
  expect(await readPrivateHomePage({ data: { locale: 'en', viewer: 'viewer-b', stream: 'home' } })).toMatchObject({
    state: 'auth',
  });
  expect(calls).toHaveLength(countBeforeMismatch);
  const beforeInvalid = calls.length;
  await expect(
    Promise.resolve().then(() => readPublicHomePage({ data: { locale: 'en', kind: '' } })),
  ).rejects.toThrow();
  await expect(
    Promise.resolve().then(() =>
      readPrivateHomePage({ data: { locale: 'en', viewer: 'viewer-a', stream: 'home', kind: '界'.repeat(86) } }),
    ),
  ).rejects.toThrow();
  expect(calls).toHaveLength(beforeInvalid);
  // A concurrent request cannot supply or revoke another read's follow advice.
  selected = 'reading';
  const privateRequest = (token: string) =>
    new Request('https://rezics.example/en', {
      headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}`, 'X-CSRF-Token': token },
    });
  const readMember = () => readPrivateHomePage({ data: { locale: 'en', viewer: viewer.subject, stream: 'home' } });
  request = privateRequest('csrf-a');
  const matching = readMember();
  request = privateRequest('rotated');
  const mismatch = readMember();
  const [current, retired] = await Promise.all([matching, mismatch]);
  if (current.state !== 'ready' || retired.state !== 'ready') throw new Error('Expected both member reads');
  expect(current.page.viewerFollows).toEqual(homeFeedStoryPage('en', true, 'reading').viewerFollows);
  expect(current.page.viewerFollows?.state).toBe('current');
  expect(retired.page).not.toHaveProperty('viewerFollows');
  expect(retired.page.feedItems).toEqual(current.page.feedItems);
  selected = 'mixed';
  const personalReads = sessionReads;
  request = new Request('https://rezics.example/en');
  const anonymous = await readPublicHomePage({ data: { locale: 'en' } });
  expect(anonymous).toEqual(loaded.feed);
  expect(sessionReads).toBe(personalReads);
  // The only hydrated/cache result is still the original public page, never the private continuation.
  expect(client.getQueryData(homePageQuery('en').queryKey)).toEqual(loaded);
  expect(client.getQueryCache().getAll()).toHaveLength(1);
  // Continue the default-route regression through the installed labelled selectors.
  const fixture = await mountHomeFixture();
  const { browser, host, root, click, button } = fixture;
  const { sessionQuery } = await import('../src/session/query');
  const setSession = (session: BrowserSession) =>
    act(async () => {
      client.setQueryData(sessionQuery.queryKey, session);
    });
  const render = () =>
    act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <Home />
        </QueryClientProvider>,
      );
    });
  const settle = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  const waitForFollowing = async () => {
    const panel = host.querySelector<HTMLElement>('[data-home-filter-surface]');
    if (panel && !panel.hidden) await act(async () => fixture.user.keyboard('{Escape}'));
    for (let attempt = 0; attempt < 30 && !query().has('cursor'); attempt++) await settle();
    expect(query().get('cursor')).toBe('illustrative-signed-frontier');
  };
  const firstKind = homeKindStoryPage().values[0]!;
  const accountKind = homeKindStoryPage('illustrative-kind-frontier').values[0]!;
  const nativeKind = firstKind.id;
  const kind = () => fixture.trigger(m.home_kind_label());
  const choose = (value: string) =>
    fixture.choose(
      m.home_kind_label(),
      value === '' ? m.home_kind_all() : value === nativeKind ? firstKind.labels.en! : accountKind.labels.en!,
    );
  const questionControl = () => fixture.trigger(m.home_question_label());
  const chooseQuestion = (id: string) =>
    fixture.choose(m.home_question_label(), (id === firstQuestion.id ? firstQuestion : secondQuestion).label);
  const questionOptions = () => fixture.options(m.home_question_label());
  const lastFeed = () => [...calls].reverse().find((call) => new URL(call.url).pathname === '/v1/feedItems')!;
  const query = () => new URL(lastFeed().url).searchParams;
  const checkProbe = (id: string) => {
    const probe = pageData.pages.find((page) => page.id === 'home')!.sections.find((section) => section.id === id)!;
    const request = lastFeed();
    const url = new URL(request.url);
    expect(probe.native).toMatchObject({ method: request.method, path: url.pathname, items: '/feedItems' });
    expect('query' in probe.native && probe.native.query).toEqual(Object.fromEntries(url.searchParams));
    const region = host.querySelector(probe.selector);
    expect(region?.getAttribute('aria-label')).toBe('heading' in probe && probe.heading);
    expect(region?.querySelector(probe.itemSelector)).toBeTruthy();
  };
  try {
    await setSession({ state: 'signed-out', csrfToken: null, subject: null });
    await render();
    checkProbe('public-feed');
    const beforeChoices = calls.length;
    await fixture.options(m.home_kind_label());
    expect(calls.length).toBe(beforeChoices + 1);
    expect(host.querySelector(`label[for="${kind().id}"]`)?.textContent).toBe(m.home_kind_label());
    await choose(nativeKind);
    expect(query().get('kind')).toBe(nativeKind);
    expect(query().has('cursor')).toBe(false);
    expect(lastFeed().headers.has('authorization')).toBe(false);
    expect(sessionReads).toBe(personalReads);
    await click(m.home_feed_more());
    expect(query().get('kind')).toBe(nativeKind);
    expect(query().get('cursor')).toBe('illustrative-signed-frontier');
    // An empty final response keeps the admitted book in place.
    expect(host.querySelectorAll('[data-feed-id]')).toHaveLength(1);
    feedStatus = 503;
    await choose('');
    expect(query().has('kind')).toBe(false);
    await choose(nativeKind);
    expect(host.textContent).toContain(m.home_feed_page_failed());
    await click(m.home_feed_retry_page());
    expect(query().get('kind')).toBe(nativeKind);
    feedStatus = 200;
    await click(m.home_feed_retry_page());
    expect(host.querySelectorAll('[data-feed-id]')).toHaveLength(1);

    // One metadata page replaces another; the selected identity/label survives missing options.
    await click(m.home_kinds_next());
    expect(await fixture.options(m.home_kind_label())).toEqual([
      m.home_kind_all(),
      firstKind.labels.en,
      accountKind.labels.en,
    ]);
    expect(selectValue(kind())).toBe(nativeKind);
    expect(calls.filter((call) => new URL(call.url).pathname === '/v1/subjects:search')).toHaveLength(2);
    await choose('');
    request = new Request('https://rezics.example/en', {
      headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` },
    });
    // The first signed Home response arrives after Following, even if transport ignores abort.
    let releaseHome!: () => void;
    pause = new Promise<void>((resolve) => {
      releaseHome = resolve;
    });
    await setSession({ state: 'signed-in', csrfToken: 'csrf-a', subject: 'viewer-a' });
    await render();
    await settle();
    expect(query().get('stream')).toBe('home');
    expect(lastFeed().headers.get('authorization')).toBe('Bearer private-token');
    expect(button(m.feeds_tabs_for_you()).getAttribute('aria-disabled')).toBe('true');
    expect(button(m.home_feed_following()).getAttribute('aria-disabled')).not.toBe('true');
    pause = undefined;
    await click(m.home_feed_following());
    await settle();
    checkProbe('following-feed');
    const issued = calls.length;
    const followingRows = () =>
      [...host.querySelectorAll<HTMLElement>('[data-feed-id]')].map((row) => row.dataset.feedId);
    const expectedRows = following.page.feedItems.map((item) => item.id);
    expect(followingRows()).toEqual(expectedRows);
    await act(async () => {
      releaseHome();
    });
    await settle();
    expect(calls).toHaveLength(issued);
    expect(button(m.home_feed_following()).getAttribute('aria-pressed')).toBe('true');
    expect(followingRows()).toEqual(expectedRows);
    expect(host.querySelector('[data-feed-source="continue"]')).toBeNull();
    await click(m.feeds_tabs_for_you());
    await settle();
    checkProbe('home-feed');
    await choose(nativeKind);
    expect(query().get('kind')).toBe(nativeKind);
    expect(lastFeed().headers.get('authorization')).toBe('Bearer private-token');
    expect(headers['Cache-Control']).toBe('private, no-store');
    expect(host.querySelector('[data-feed-source="continue"]')).not.toBeNull();
    await click(m.home_feed_more());
    await click(m.home_feed_following());
    expect(query().get('stream')).toBe('following');
    expect(query().get('kind')).toBe(nativeKind);
    expect(query().has('cursor')).toBe(false);
    expect(host.querySelectorAll('[data-feed-id]')).toHaveLength(0);
    feedStatus = 409;
    await waitForFollowing();
    expect(host.textContent).toContain(m.home_feed_cursor());
    feedStatus = 200;
    await click(m.home_feed_restart());
    expect(query().get('kind')).toBe(nativeKind);
    expect(query().has('cursor')).toBe(false);
    await click(m.home_kinds_next());
    expect(selectValue(kind())).toBe(nativeKind);
    feedStatus = 422;
    const beforeAccount = calls.length;
    await choose('account');
    expect(host.textContent).toContain(m.home_feed_request());
    expect(calls).toHaveLength(beforeAccount + 1);
    expect(query().toString()).toBe('stream=following&kind=account&limit=20');
    expect(selectValue(kind())).toBe('account');
    expect(await fixture.options(m.home_kind_label())).toEqual([m.home_kind_all(), accountKind.labels.en]);
    feedStatus = 200;
    await click(m.home_feed_retry_page());
    expect(query().get('kind')).toBe('account');
    const beforeAllTypes = calls.length;
    await choose('');
    expect(calls).toHaveLength(beforeAllTypes + 1);
    expect(query().toString()).toBe('stream=following&limit=20');
    expect(selectValue(kind())).toBe('');
    await click(m.feeds_tabs_for_you());
    choicesUnavailable = true;
    // Remount on rotation keeps old private rows out and starts a fresh choices window.
    await setSession({ state: 'signed-in', csrfToken: 'rotated', subject: 'viewer-a' });
    await render();
    await settle();
    await fixture.options(m.home_kind_label());
    expect(host.textContent).toContain(m.home_kinds_unavailable());
    expect(host.textContent).toContain('Letters from B-612');
    choicesUnavailable = false;
    await click(m.home_kinds_retry());
    await choose(nativeKind);
    let releaseChoice!: () => void;
    choicePause = new Promise<void>((resolve) => {
      releaseChoice = resolve;
    });
    await click(m.home_kinds_next());
    await choose('');
    await act(async () => {
      releaseChoice();
    });
    choicePause = undefined;
    expect(await fixture.options(m.home_kind_label())).not.toContain(accountKind.labels.en);
    expect(selectValue(kind())).toBe('');

    // Delayed old selection cannot restore its rows, even when the transport ignores abort.
    let releaseFeed!: () => void;
    pause = new Promise<void>((resolve) => {
      releaseFeed = resolve;
    });
    const appliedRows = followingRows();
    expect(appliedRows.length).toBeGreaterThan(0);
    await choose(nativeKind);
    expect(followingRows()).toEqual(appliedRows);
    expect(host.querySelector('[data-feed-id]')!.closest('[inert]')).not.toBeNull();
    expect(button(m.home_feed_following()).getAttribute('aria-disabled')).toBe('true');
    await choose('');
    expect(followingRows()).toEqual(appliedRows);
    await act(async () => {
      releaseFeed();
    });
    pause = undefined;
    expect(host.textContent).toContain('Letters from B-612');
    // A late private read also cannot enter the public viewer after sign-out.
    pause = new Promise<void>((resolve) => {
      releaseFeed = resolve;
    });
    await choose(nativeKind);
    request = new Request('https://rezics.example/en');
    await setSession({ state: 'signed-out', csrfToken: null, subject: null });
    await render();
    await settle();
    await act(async () => {
      releaseFeed();
    });
    pause = undefined;
    expect(host.textContent).not.toContain('Letters from B-612');
    expect(host.querySelector('[data-feed-source="continue"]')).toBeNull();
    expect(client.getQueryData(homePageQuery('en').queryKey)).toEqual(loaded);
    expect(
      client
        .getQueryCache()
        .getAll()
        .filter((entry) => entry.queryKey[0] === 'home-page'),
    ).toHaveLength(1);
    // Public selectors belong to this history entry; the new reader fetches its own rows.
    expect(selectValue(kind())).toBe(nativeKind);

    // Default Home selects a real bounded-directory rating question and carries its exact identity
    // through public and private mixed-feed requests while retiring stale choices rows and cursors.
    const selectRealm = async () => {
      const label = [...host.querySelectorAll('label')].find((node) => node.textContent === m.home_realm_label())!;
      const input = host.querySelector<HTMLInputElement>(`[id="${label.htmlFor}"]`)!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, 'value')!.set!.call(
          input,
          'home-reading-room',
        );
        input.dispatchEvent(new browser.Event('input', { bubbles: true }) as unknown as Event);
        input.dispatchEvent(new browser.Event('change', { bubbles: true }) as unknown as Event);
      });
      await click(m.home_realm_lookup());
      await click(m.home_realm_select());
    };
    const questionCalls = () => calls.filter((call) => new URL(call.url).pathname === '/v1/rating-questions');
    const pointCalls = () => calls.filter((call) => new URL(call.url).pathname.startsWith('/v1/rating-questions/'));
    const feedCalls = () => calls.filter((call) => new URL(call.url).pathname === '/v1/feedItems');
    const beforeInvalidQuestion = calls.length;
    await expect(
      Promise.resolve().then(() => readPublicHomePage({ data: { locale: 'en', ratingQuestionId: 'invalid' } })),
    ).rejects.toThrow();
    await expect(
      Promise.resolve().then(() => readHomeQuestions({ data: { locale: 'en', questionId: '' } })),
    ).rejects.toThrow();
    expect(calls).toHaveLength(beforeInvalidQuestion);
    await choose(nativeKind);
    await selectRealm();
    expect(query().get('realmId')).toBe(homeStorySpace.realmId);
    let count = calls.length;
    await questionOptions();
    expect(calls).toHaveLength(count + 1);
    expect(questionCalls()).toHaveLength(1);
    expect(pointCalls()).toHaveLength(0); // No per-option point reads.
    expect(await questionOptions()).toEqual([m.home_question_all(), firstQuestion.label]);
    expect(host.querySelector(`label[for="${questionControl().id}"]`)?.textContent).toBe(m.home_question_label());
    count = feedCalls().length;
    const publicSessionReads = sessionReads;
    await chooseQuestion(firstQuestion.id);
    expect(pointCalls()).toHaveLength(1);
    expect(feedCalls()).toHaveLength(count + 1); // One mixed load; no per-dimension requests/refill.
    expect(query().get('ratingQuestionId')).toBe(firstQuestion.id);
    expect(query().get('realmId')).toBe(homeStorySpace.realmId);
    expect(query().get('kind')).toBe(nativeKind);
    expect(query().has('cursor')).toBe(false);
    expect(query().has('revision')).toBe(false);
    expect(lastFeed().headers.has('authorization')).toBe(false);
    expect(pointCalls().at(-1)!.headers.has('authorization')).toBe(false);
    expect(host.textContent).toContain(firstQuestion.label);
    expect(sessionReads).toBe(publicSessionReads);
    const beforeAnonymousMetadata = sessionReads;
    await click(m.home_questions_next());
    expect(sessionReads).toBe(beforeAnonymousMetadata);
    expect(questionCalls()).toHaveLength(2);
    expect(new URL(questionCalls()[1]!.url).searchParams.get('cursor')).toBe('illustrative-question-frontier');
    expect(await questionOptions()).toEqual([m.home_question_all(), firstQuestion.label, secondQuestion.label]);
    expect(selectValue(questionControl())).toBe(firstQuestion.id); // Absence from another page is not lost identity.
    expect(pointCalls()).toHaveLength(1);
    expect(host.textContent).not.toContain(m.home_questions_next()); // Actual next=null.
    const existing = [...host.querySelectorAll('[data-feed-id]')];
    await click(m.home_feed_more());
    expect(query().get('ratingQuestionId')).toBe(firstQuestion.id);
    expect(query().get('realmId')).toBe(homeStorySpace.realmId);
    expect(query().get('kind')).toBe(nativeKind);
    expect(query().get('cursor')).toBe('illustrative-signed-frontier');
    expect([...host.querySelectorAll('[data-feed-id]')]).toEqual(existing);
    const pointsBeforeRefresh = pointCalls().length;
    questionRevision = 2;
    await click(m.home_question_refresh());
    expect(pointCalls()).toHaveLength(pointsBeforeRefresh + 1);
    expect(query().has('cursor')).toBe(false);
    expect(query().get('ratingQuestionId')).toBe(firstQuestion.id);
    expect(query().get('realmId')).toBe(homeStorySpace.realmId);
    expect(host.textContent).toContain('Revision 2');

    // An actual point loss/refusal retains the selected identity, removes rows and offers refresh/clear.
    pointStatus = 404;
    count = feedCalls().length;
    await click(m.home_question_refresh());
    expect(host.textContent).toContain(m.home_questions_lost());
    expect(selectValue(questionControl())).toBe(firstQuestion.id);
    expect(host.querySelectorAll('[data-feed-id]')).toHaveLength(0);
    expect(feedCalls()).toHaveLength(count);
    pointStatus = 403;
    await click(m.home_question_refresh());
    expect(host.textContent).toContain(m.home_questions_denied());
    expect(feedCalls()).toHaveLength(count);
    pointStatus = 200;
    await click(m.home_question_refresh());
    expect(query().get('ratingQuestionId')).toBe(firstQuestion.id);
    expect(query().get('realmId')).toBe(homeStorySpace.realmId);
    const beforeQuestionSwitch = calls.length;
    await chooseQuestion(secondQuestion.id);
    expect(calls.slice(beforeQuestionSwitch).map((call) => [call.method, new URL(call.url).pathname])).toEqual([
      ['GET', `/v1/rating-questions/${secondQuestion.id}`],
      ['GET', '/v1/feedItems'],
    ]);
    expect(query().get('ratingQuestionId')).toBe(secondQuestion.id);
    expect(query().get('realmId')).toBe(homeStorySpace.realmId);
    expect(query().get('kind')).toBe(nativeKind);
    expect(query().has('cursor')).toBe(false);
    expect(selectValue(questionControl())).toBe(secondQuestion.id);
    expect(await questionOptions()).toEqual([m.home_question_all(), secondQuestion.label]);

    const beforeAllQuestions = calls.length;
    await fixture.choose(m.home_question_label(), m.home_question_all());
    expect(calls.slice(beforeAllQuestions).map((call) => [call.method, new URL(call.url).pathname])).toEqual([
      ['GET', '/v1/feedItems'],
    ]);
    expect(selectValue(questionControl())).toBe('');
    expect(query().has('ratingQuestionId')).toBe(false);
    expect(query().get('realmId')).toBe(homeStorySpace.realmId);
    expect(query().get('kind')).toBe(nativeKind);
    expect(query().has('cursor')).toBe(false);

    // A late selected feed cannot replace a newer cleared public selection, even if abort is ignored.
    let releaseQuestionFeed!: () => void;
    pause = new Promise<void>((resolve) => {
      releaseQuestionFeed = resolve;
    });
    count = feedCalls().length;
    await chooseQuestion(secondQuestion.id);
    expect(host.querySelectorAll('[data-feed-id]')).toHaveLength(0);
    pause = undefined;
    await click(m.home_question_clear());
    expect(feedCalls()).toHaveLength(count + 2);
    expect(query().has('ratingQuestionId')).toBe(false);
    expect(query().get('kind')).toBe(nativeKind);
    expect(query().get('realmId')).toBe(homeStorySpace.realmId);
    expect(host.querySelectorAll('[data-feed-id]')).toHaveLength(1);
    await act(async () => {
      releaseQuestionFeed();
    });
    expect(host.querySelectorAll('[data-feed-id]')).toHaveLength(1);
    expect(selectValue(questionControl())).toBe('');

    // A real metadata read observes changed revision and resets a selected feed frontier.
    // Start a fresh mounted directory because terminal pages do not invent more pages.
    request = new Request('https://rezics.example/en', {
      headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` },
    });
    await setSession({ state: 'signed-in', csrfToken: 'question-view', subject: 'viewer-a' });
    await render();
    await settle();
    await choose(nativeKind);
    expect(query().get('realmId')).toBe(homeStorySpace.realmId);
    expect(host.textContent).toContain(homeStorySpace.title);
    await chooseQuestion(firstQuestion.id);
    expect(lastFeed().headers.get('authorization')).toBe('Bearer private-token');
    expect(pointCalls().at(-1)!.headers.get('authorization')).toBe('Bearer private-token');
    expect(questionCalls().at(-1)!.headers.get('authorization')).toBe('Bearer private-token');
    expect(headers['Cache-Control']).toBe('private, no-store');
    await click(m.home_feed_more());
    expect(query().get('ratingQuestionId')).toBe(firstQuestion.id);
    expect(query().get('realmId')).toBe(homeStorySpace.realmId);
    await click(m.home_feed_following());
    expect(query().get('stream')).toBe('following');
    expect(query().get('ratingQuestionId')).toBe(firstQuestion.id);
    expect(query().get('realmId')).toBe(homeStorySpace.realmId);
    expect(query().get('kind')).toBe(nativeKind);
    expect(query().has('cursor')).toBe(false);
    expect(host.querySelectorAll('[data-feed-id]')).toHaveLength(0);
    feedStatus = 409;
    await waitForFollowing();
    feedStatus = 200;
    await click(m.home_feed_restart());
    expect(query().get('ratingQuestionId')).toBe(firstQuestion.id);
    expect(query().get('realmId')).toBe(homeStorySpace.realmId);
    expect(query().get('kind')).toBe(nativeKind);
    expect(query().has('cursor')).toBe(false);
    feedStatus = 503;
    await waitForFollowing();
    // A failed continuation is recoverable at the reading edge. It does not retire the question.
    expect(host.textContent).toContain(m.home_feed_more_failed());
    expect(button(m.home_feed_retry_more()).disabled).toBe(false);
    feedStatus = 200;
    await click(m.home_question_refresh()); // The question's own recovery re-reads and restarts the feed.
    expect(query().get('ratingQuestionId')).toBe(firstQuestion.id);
    expect(query().get('realmId')).toBe(homeStorySpace.realmId);
    expect(query().has('cursor')).toBe(false);
    await click(m.feeds_tabs_for_you());
    await click(m.home_feed_more());
    questionStatus = 409;
    await click(m.home_questions_next());
    expect(host.textContent).toContain(m.home_questions_restart());
    questionStatus = 200;
    questionRevision = 3;
    pointLabel = 'Current question point label';
    count = feedCalls().length;
    await click(m.home_questions_restart_action());
    expect(new URL(questionCalls().at(-1)!.url).searchParams.has('cursor')).toBe(false);
    expect(feedCalls()).toHaveLength(count + 1);
    expect(query().get('ratingQuestionId')).toBe(firstQuestion.id);
    expect(query().get('realmId')).toBe(homeStorySpace.realmId);
    expect(query().has('cursor')).toBe(false);
    expect(host.textContent).toContain('Revision 3');
    expect(questionControl().textContent).toContain(pointLabel);
    pointLabel = undefined;
    emptyQuestionPage = true;
    await click(m.home_questions_next());
    expect(host.textContent).toContain(m.home_questions_empty());
    expect(selectValue(questionControl())).toBe(firstQuestion.id);
    emptyQuestionPage = false;

    // A kind change fences a pending exact refresh without silently clearing its selected question or Realm.
    let releasePoint!: () => void;
    pointPause = new Promise<void>((resolve) => {
      releasePoint = resolve;
    });
    count = feedCalls().length;
    await click(m.home_question_refresh());
    await choose('');
    await act(async () => {
      releasePoint();
    });
    pointPause = undefined;
    expect(feedCalls()).toHaveLength(count);
    expect(selectValue(questionControl())).toBe(firstQuestion.id);
    expect(host.querySelectorAll('[data-feed-id]')).toHaveLength(0);
    expect(host.textContent).toContain(m.home_questions_unavailable());
    await click(m.home_question_refresh());
    expect(query().has('kind')).toBe(false);
    expect(query().get('realmId')).toBe(homeStorySpace.realmId);
    expect(query().get('ratingQuestionId')).toBe(firstQuestion.id);
    expect(query().has('cursor')).toBe(false);
    await choose(nativeKind);

    // Delayed selected metadata cannot restore a cleared question; the old cursor retires immediately.
    pointPause = new Promise<void>((resolve) => {
      releasePoint = resolve;
    });
    await click(m.home_question_refresh());
    expect(host.querySelectorAll('[data-feed-id]')).toHaveLength(0);
    await click(m.home_question_clear());
    await act(async () => {
      releasePoint();
    });
    pointPause = undefined;
    expect(selectValue(questionControl())).toBe('');
    expect(query().has('ratingQuestionId')).toBe(false);
    expect(query().get('realmId')).toBe(homeStorySpace.realmId);

    // A pending directory page is retired by selection; stale options cannot replace current metadata.
    await setSession({
      state: 'signed-in',
      csrfToken: 'question-view-2',
      subject: 'viewer-a',
    });
    await render();
    await settle();
    await questionOptions();
    let releaseDirectory!: () => void;
    directoryPause = new Promise<void>((resolve) => {
      releaseDirectory = resolve;
    });
    await click(m.home_questions_next());
    await chooseQuestion(firstQuestion.id);
    await act(async () => {
      releaseDirectory();
    });
    directoryPause = undefined;
    expect(await questionOptions()).not.toContain(secondQuestion.label);
    expect(selectValue(questionControl())).toBe(firstQuestion.id);

    let releaseSelectedFeed!: () => void;
    pause = new Promise<void>((resolve) => {
      releaseSelectedFeed = resolve;
    });
    await click(m.home_question_clear());
    await chooseQuestion(firstQuestion.id);
    expect(host.querySelectorAll('[data-feed-id]')).toHaveLength(0);
    await click(m.home_question_clear());
    await act(async () => {
      releaseSelectedFeed();
    });
    pause = undefined;
    expect(selectValue(questionControl())).toBe('');
    expect(query().has('ratingQuestionId')).toBe(false);

    // A delayed question-selected private feed cannot enter a different viewer's mounted window.
    pause = new Promise<void>((resolve) => {
      releaseSelectedFeed = resolve;
    });
    await chooseQuestion(firstQuestion.id);
    request = new Request('https://rezics.example/en');
    await setSession({ state: 'signed-in', csrfToken: 'viewer-b-csrf', subject: 'viewer-b' });
    await render();
    await settle();
    await act(async () => {
      releaseSelectedFeed();
    });
    pause = undefined;
    expect(selectValue(questionControl())).toBe(firstQuestion.id);
    expect(host.querySelector('[data-feed-source="continue"]')).toBeNull();
    request = new Request('https://rezics.example/en', {
      headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` },
    });
    await setSession({
      state: 'signed-in',
      csrfToken: 'question-view-3',
      subject: 'viewer-a',
    });
    await render();
    await settle();
    await questionOptions();
    directoryPause = new Promise<void>((resolve) => {
      releaseDirectory = resolve;
    });
    await click(m.home_questions_next());
    await setSession({
      state: 'signed-in',
      csrfToken: 'question-view-4',
      subject: 'viewer-a',
    });
    await render();
    await settle();
    await act(async () => {
      releaseDirectory();
    });
    directoryPause = undefined;
    // Rotation drops the old directory and revalidates only the selected public identity.
    expect(await questionOptions()).toEqual([m.home_question_all(), firstQuestion.label]);
    expect(selectValue(questionControl())).toBe(firstQuestion.id);
    expect(await questionOptions()).not.toContain(secondQuestion.label);
    await questionOptions();

    // Late private directory/point/feed results cannot reach another viewer or a public window.
    pointPause = new Promise<void>((resolve) => {
      releasePoint = resolve;
    });
    await chooseQuestion(firstQuestion.id);
    request = new Request('https://rezics.example/en');
    await setSession({ state: 'signed-out', csrfToken: null, subject: null });
    await render();
    await settle();
    await act(async () => {
      releasePoint();
    });
    pointPause = undefined;
    expect(selectValue(questionControl())).toBe(firstQuestion.id);
    expect(host.querySelector('[data-feed-source="continue"]')).toBeNull();
    expect(client.getQueryData(homePageQuery('en').queryKey)).toEqual(loaded);
    expect(
      client
        .getQueryCache()
        .getAll()
        .filter((entry) => entry.queryKey[0] === 'home-page'),
    ).toHaveLength(1);
    await click(m.home_question_clear());
    questionStatus = 403;
    await questionOptions();
    expect(host.textContent).toContain(m.home_questions_denied());
    questionStatus = 404;
    await click(m.home_questions_retry());
    expect(host.textContent).toContain(m.home_questions_unavailable());
    questionStatus = 503;
    await click(m.home_questions_retry());
    expect(host.textContent).toContain(m.home_questions_unavailable());
    questionStatus = 200;
    oversizedQuestions = true;
    await click(m.home_questions_retry());
    expect(host.textContent).toContain(m.home_questions_unavailable());
    expect(await questionOptions()).toEqual([m.home_question_all()]); // Oversized wire pages are refused, never truncated.
    oversizedQuestions = false;
    await click(m.home_questions_retry());
    expect(await questionOptions()).toEqual([m.home_question_all(), firstQuestion.label]);
    questionStatus = 400;
    await click(m.home_questions_next());
    expect(host.textContent).toContain(m.home_questions_invalid());
    questionStatus = 200;
    await click(m.home_questions_restart_action());
    expect(new URL(questionCalls().at(-1)!.url).searchParams.has('cursor')).toBe(false);
    expect(await questionOptions()).toEqual([m.home_question_all(), firstQuestion.label]);
    repeatedQuestionCursor = true;
    await click(m.home_questions_next());
    expect(host.textContent).toContain(m.home_questions_unavailable());
    expect(await questionOptions()).toEqual([m.home_question_all()]);
    repeatedQuestionCursor = false;
    await click(m.home_questions_retry());
    expect(new URL(questionCalls().at(-1)!.url).searchParams.get('cursor')).toBe('illustrative-question-frontier');
    expect(await questionOptions()).toEqual([m.home_question_all(), secondQuestion.label]);
    expect(host.textContent).not.toContain(m.home_questions_next());
    const beforeMismatchMetadata = calls.length;
    expect(await readHomeQuestions({ data: { locale: 'en', viewer: 'viewer-b' } })).toEqual({
      status: 'auth',
      code: 'authentication_required',
    });
    expect(calls).toHaveLength(beforeMismatchMetadata);
  } finally {
    await fixture.close();
    client.clear();
    request = new Request('https://rezics.example/en');
    globalThis.fetch = liveFetch;
  }
}, 15_000);

test('Home hides the previous Continue page until the original session is read again after an intervening account', async () => {
  const dom = installPostReadingDom();
  const { createRoot } = await import('react-dom/client');
  const { sessionQuery } = await import('../src/session/query');
  const client = new QueryClient();
  const owner = { state: 'signed-in', subject: 'viewer-a', csrfToken: 'csrf-a' } as const;
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const previousRequest = request;
  const previousFetch = globalThis.fetch;
  let privateRequests = 0;
  let releaseReplacement!: () => void;
  const replacementPage = new Promise<void>((resolve) => (releaseReplacement = resolve));
  const hasContinue = () => host.querySelector('[data-feed-source="continue"]') !== null;
  const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)));

  try {
    setLocale('en', { reload: false });
    request = new Request('https://rezics.example/en', {
      headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` },
    });
    client.setQueryData(homePageQuery('en').queryKey, {
      feed: { state: 'ready', page: homeFeedStoryPage('en', false, 'mixed') },
      origin: 'https://rezics.example',
    });
    client.setQueryData(sessionQuery.queryKey, owner);
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const call = new Request(input, init);
      expect(new URL(call.url).pathname).toBe('/v1/feedItems');
      expect(call.headers.get('authorization')).toBe('Bearer private-token');
      privateRequests++;
      if (privateRequests === 2) await replacementPage;
      return Response.json(homeFeedStoryPage('en', true, 'mixed'), {
        headers: { 'cache-control': 'private, no-store' },
      });
    }) as typeof fetch;
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <Home />
        </QueryClientProvider>,
      );
    });
    await settle();
    expect(privateRequests).toBe(1);
    expect(hasContinue()).toBe(true);

    await act(async () => {
      client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'viewer-b', csrfToken: 'csrf-b' });
      client.setQueryData(sessionQuery.queryKey, owner);
    });
    await settle();
    expect(hasContinue()).toBe(false);
    expect(privateRequests).toBe(2);
    await act(async () => releaseReplacement());
    await settle();
    expect(hasContinue()).toBe(true);

    await act(async () => client.invalidateQueries({ queryKey: sessionQuery.queryKey, refetchType: 'none' }));
    await settle();
    expect(hasContinue()).toBe(false);
    expect(privateRequests).toBe(2);
  } finally {
    releaseReplacement();
    await act(async () => root.unmount());
    client.clear();
    request = previousRequest;
    globalThis.fetch = previousFetch;
    await dom.restore();
  }
});

test.each([
  'same reader',
  'replacement reader',
  'missing binding',
  'storage denied',
  'confirmed sign-out',
  'unavailable session',
] as const)('Home holds the Following window through cold Back until it observes %s', async (observation) => {
  setLocale('en', { reload: false });
  const fixture = await mountHomeFixture();
  const { browser, host, root } = fixture;
  const { sessionQuery } = await import('../src/session/query');
  const client = new QueryClient();
  const coldClient = new QueryClient();
  const history = createReadingHistory(browser);
  const owner = { subject: 'viewer-a', csrfToken: 'csrf-a' };
  const previousRequest = request;
  const previousGet = env.SESSIONS.get;
  const sessionRead = Promise.withResolvers<
    { signedIn: false; csrfToken: null } | (typeof owner & { signedIn: true })
  >();
  const frontier = { stream: 'following', cursor: 'older-visible-window' } satisfies FeedInput;
  const publicPage = homeFeedStoryPage('en', false, 'mixed');
  const followingPage = homeFeedStoryPage('en', true, 'following');
  const discussion = followingPage.feedItems.find((item) => item.destination.kind === 'thread')!;
  const feedCalls: { authorization: string | null; stream: string | null; cursor: string | null }[] = [];
  const link = () =>
    host.querySelector(`[data-feed-id="${discussion.id}"] a[data-slot="list-row-link"]`)?.getAttribute('href');
  const historyInput = () => readHomeFeedNavigationDescriptor(browser.history.state, browser.location, 'en')?.input;
  const mount = (queryClient: QueryClient) =>
    act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <Home />
        </QueryClientProvider>,
      );
    });

  try {
    request = new Request('https://rezics.example/en', {
      headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` },
    });
    let active = owner;
    env.SESSIONS.get = () => ({
      ...previousGet(),
      signedIn: () => sessionRead.promise,
      credentialIfFresh: async () => ({ status: 'active', accessToken: 'private-token', ...active }),
    });
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const call = new Request(input, init);
      const url = new URL(call.url);
      expect(url.pathname).toBe('/v1/feedItems');
      const authorization = call.headers.get('authorization');
      const stream = url.searchParams.get('stream');
      const cursor = url.searchParams.get('cursor');
      feedCalls.push({ authorization, stream, cursor });
      return Response.json(
        authorization && stream === frontier.stream
          ? cursor === frontier.cursor
            ? { ...followingPage, feedItems: [discussion], next: null }
            : { ...followingPage, feedItems: [], next: frontier.cursor }
          : publicPage,
        { headers: { 'cache-control': 'private, no-store' } },
      );
    }) as typeof fetch;
    for (const queryClient of [client, coldClient]) {
      queryClient.setQueryData(homePageQuery('en').queryKey, {
        feed: { state: 'ready', page: publicPage },
        origin: browser.location.origin,
      });
    }
    client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', ...owner });
    await mount(client);
    await fixture.click(m.home_feed_following());
    await fixture.click(m.home_feed_older());
    const entry = browser.history.state;
    expect(entry.__TSR_key).toBeTruthy();
    expect(entry.__TSR_index).toBe(1);
    expect(historyInput()).toEqual(frontier);
    expect(JSON.stringify(entry)).not.toContain(owner.subject);
    expect(JSON.stringify(entry)).not.toContain(owner.csrfToken);
    const destination = link();
    expect(destination).toStartWith(`/en/threads/${discussion.key.id}/`);

    // Back restores the saved entry into a fresh Home mount with an empty session cache.
    await act(async () => root.render(null));
    browser.history.pushState({ __TSR_index: 3 }, '', destination!);
    browser.history.back();
    expect(browser.history.state).toEqual(entry);
    feedCalls.length = 0;
    if (observation === 'missing binding') browser.sessionStorage.clear();
    if (observation === 'storage denied')
      Object.defineProperty(browser, 'sessionStorage', {
        configurable: true,
        get() {
          throw new DOMException('Storage denied', 'SecurityError');
        },
      });
    await mount(coldClient);
    expect(coldClient.getQueryState(sessionQuery.queryKey)?.status).toBe('pending');
    expect(browser.history.state).toEqual(entry);
    expect(link()).toBeUndefined();
    expect(feedCalls).toEqual([]);

    const pending = coldClient.getQueryCache().find({ queryKey: sessionQuery.queryKey })?.promise;
    await act(async () => {
      if (observation === 'unavailable session') sessionRead.reject(new Error('Session unavailable'));
      else {
        if (observation === 'replacement reader') active = { subject: 'viewer-b', csrfToken: 'csrf-b' };
        sessionRead.resolve(
          observation === 'confirmed sign-out' ? { signedIn: false, csrfToken: null } : { signedIn: true, ...active },
        );
      }
      await pending;
    });
    if (observation === 'same reader') {
      expect(feedCalls).toEqual([{ authorization: 'Bearer private-token', ...frontier }]);
      expect(historyInput()).toEqual(frontier);
      expect(link()).toBe(destination);
    } else {
      expect(feedCalls).toEqual(
        observation !== 'unavailable session' && observation !== 'confirmed sign-out'
          ? [{ authorization: 'Bearer private-token', stream: 'home', cursor: null }]
          : [],
      );
      expect(historyInput()).toEqual(observation === 'unavailable session' ? frontier : { stream: 'home' });
      expect(browser.history.state.__TSR_index).toBe(1);
      expect(link()).toBeUndefined();
    }
  } finally {
    sessionRead.resolve({ signedIn: false, csrfToken: null });
    if (observation === 'storage denied') Reflect.deleteProperty(browser, 'sessionStorage');
    history.destroy();
    await fixture.close();
    client.clear();
    coldClient.clear();
    env.SESSIONS.get = previousGet;
    request = previousRequest;
    globalThis.fetch = liveFetch;
  }
});

test('tuning by the displayed Book label demotes a work only in the selected Home tab', async () => {
  setLocale('en', { reload: false });
  const { SidebarContext } = await import('../src/shell/sidebar-controls');
  const { defaultSidebar } = await import('../src/shell/sidebar-model');
  const page = homeFeedStoryPage('en', true, 'reading');
  const book = page.feedItems.find((item) => item.source === 'continue')!;
  const discussion = page.feedItems.find((item) => item.destination.kind === 'thread')!;
  const result = { state: 'ready' as const, page: { ...page, feedItems: [book, discussion] } };
  const mix = { id: '0193ca00-0000-7000-8000-000000000106', title: 'Other topics', stream: 'home' as const };
  const rule = { id: mix.id, less: ['Book'], keep: [], more: [], learning: 'off' as const, variety: false };
  const context = {
    settings: { ...defaultSidebar, feedMixes: [mix], feedTuning: [rule] },
    feedSession: {},
    enabled: true,
    pending: false,
    busy: false,
    failed: false,
    retry: () => {},
  };
  function order(tabId: string) {
    const html = renderToStaticMarkup(
      <SidebarContext value={context}>
        <HomeFeed result={result} locale="en" signedIn tabId={tabId} />
      </SidebarContext>,
    );
    return [...html.matchAll(/data-feed-id="([^"]+)"/g)].map((match) => match[1]);
  }
  expect(order(mix.id)).toEqual([discussion.id, book.id]);
  expect(order('home')).toEqual([book.id, discussion.id]);
});

test('Home waits for the saved default and a same-stream tab change can return without a second read', async () => {
  setLocale('en', { reload: false });
  const { SidebarContext } = await import('../src/shell/sidebar-controls');
  const { defaultSidebar } = await import('../src/shell/sidebar-model');
  const fixture = await mountHomeFixture();
  const history = createReadingHistory(fixture.browser);
  const mix = { id: '0193ca00-0000-7000-8000-000000000106', title: 'Evening reading', stream: 'following' as const };
  const initial = { state: 'ready' as const, page: homeFeedStoryPage('en', false, 'mixed') };
  const reads: FeedInput[] = [];
  const mount = (pending: boolean) =>
    act(async () => {
      fixture.root.render(
        <SidebarContext
          value={{
            enabled: true,
            settings: pending
              ? defaultSidebar
              : { ...defaultSidebar, feedMixes: [mix], feedTabs: [mix.id, 'following'] },
            pending,
            failed: false,
            busy: false,
            retry: () => {},
          }}
        >
          <HomeFeedConsumer
            initial={initial}
            locale="en"
            signedIn
            reader="viewer-a"
            origin="https://rezics.example"
            read={async (input) => {
              reads.push(input);
              return { state: 'ready', page: homeFeedStoryPage('en', true, 'following') };
            }}
            readKinds={async () => ({ status: 'unavailable' })}
            readRealm={async () => ({ status: 'unavailable' })}
            readQuestions={async () => ({ status: 'unavailable', code: 'unused' })}
            readQuestion={async () => ({ status: 'unavailable', code: 'unused' })}
          />
        </SidebarContext>,
      );
    });
  try {
    await mount(true);
    expect(reads).toHaveLength(0);
    await mount(false);
    expect(fixture.button(mix.title).getAttribute('aria-pressed')).toBe('true');
    await fixture.click(m.home_feed_following());
    expect(fixture.button(m.home_feed_following()).getAttribute('aria-pressed')).toBe('true');
    await act(async () => fixture.browser.history.back());
    expect(fixture.button(mix.title).getAttribute('aria-pressed')).toBe('true');
    expect(reads).toEqual([{ stream: 'following' }]);
  } finally {
    history.destroy();
    await fixture.close();
  }
});

test('Home fills only the waiting head and offers new items without replacing partial rows', async () => {
  setLocale('en', { reload: false });
  for (const member of [false, true]) {
    const fixture = await mountHomeFixture();
    const { host, root, browser } = fixture;
    const initial: ReadyHome = { state: 'ready', page: homeFeedStoryPage('en', false, 'preparing') };
    const ready: ReadyHome = { state: 'ready', page: homeFeedStoryPage('en', member, 'mixed') };
    const requests: FeedInput[] = [];
    let hidden = false;
    Object.defineProperty(browser.document, 'hidden', { get: () => hidden, configurable: true });
    const check = async (elapsed: number) => {
      setSystemTime(Date.now() + elapsed);
      await act(async () => {
        browser.document.dispatchEvent(new browser.Event('visibilitychange'));
        browser.document.dispatchEvent(new browser.Event('visibilitychange'));
      });
    };
    try {
      await act(async () => {
        root.render(
          <HomeFeedConsumer
            initial={initial}
            locale="en"
            signedIn={member}
            signedOut={false}
            reader={member ? 'reader' : null}
            origin="https://rezics.example"
            read={async (input) => {
              requests.push(input);
              if (requests.length > 1) return ready;
              return member
                ? { state: 'ready', page: homeFeedStoryPage('en', true, 'partial') }
                : { state: 'unavailable', code: 'overloaded' };
            }}
            readKinds={async () => ({ status: 'unavailable' })}
            readRealm={async () => ({ status: 'unavailable' })}
            readQuestions={async () => ({ status: 'unavailable', code: 'unavailable' })}
            readQuestion={async () => ({ status: 'unavailable', code: 'unavailable' })}
          />,
        );
      });
      const rows = () => [...host.querySelectorAll('[data-feed-id]')];
      const prior = rows();
      expect(prior).toHaveLength(member ? 2 : 0);
      hidden = true;
      await check(61_000);
      expect(requests).toHaveLength(member ? 1 : 0);
      hidden = false;
      await check(0);
      if (member) {
        expect(requests).toHaveLength(2);
        expect(rows()).toHaveLength(2);
        expect(rows()[0]).toBe(prior[0]);
        await fixture.click(m.feeds_reading_new());
        expect(requests).toHaveLength(3);
        expect(rows()).toHaveLength(3);
        expect(host.textContent).toContain(m.feeds_reading_return());
      } else {
        await check(61_000);
        expect(requests).toHaveLength(1);
        expect(rows()).toHaveLength(0);
        await check(61_000);
        expect(requests).toHaveLength(2);
        expect(rows()).toHaveLength(1);
        expect(host.textContent).not.toContain(m.feeds_reading_new());
        expect(browser.sessionStorage.getItem('rezics.feeds.places')).toBeNull();
      }
      expect(requests.every((input) => input.stream === 'home' && !input.cursor)).toBe(true);
    } finally {
      setSystemTime();
      await fixture.close();
    }
  }
});

test('Home restores each prior place after a released pull, keyboard refresh and reload', async () => {
  setLocale('en', { reload: false });
  const fixture = await mountHomeFixture();
  const { host, root, browser } = fixture;
  const canvas = within(host);
  const base = homeFeedStoryPage('en', false, 'continuous');
  const versions = ['original', 'replacement', 'latest'];
  const page = (replay: string): ReadyHome => ({
    state: 'ready',
    page: { ...base, feedItems: [base.feedItems[versions.indexOf(replay)]!], next: null, replay },
  });
  const reads: (string | undefined)[] = [];
  let head = 0;
  const mount = (version: string) =>
    act(async () => {
      root.render(
        <HomeFeedConsumer
          key={version}
          initial={page(version)}
          locale="en"
          signedIn={false}
          origin={browser.location.origin}
          read={async ({ cursor }) => {
            reads.push(cursor);
            return page(cursor ?? versions[++head]!);
          }}
          readKinds={async () => ({ status: 'unavailable' })}
          readRealm={async () => ({ status: 'unavailable' })}
          readQuestions={async () => ({ status: 'unavailable', code: 'unused' })}
          readQuestion={async () => ({ status: 'unavailable', code: 'unused' })}
        />,
      );
    });
  const row = () => host.querySelector<HTMLElement>('[data-feed-id]')!;
  const activate = (name: string) => act(async () => canvas.getByRole('button', { name }).click());
  const pull = (distance: number, end = 'touchend') =>
    act(async () => {
      const target = browser.document.querySelector('[data-feed-id]')!;
      function send(type: string, offset: number) {
        const point = new browser.Touch({ identifier: 1, target, clientY: 160 + offset });
        target.dispatchEvent(
          new browser.TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            touches: type === end ? [] : [point],
            changedTouches: [point],
          }),
        );
      }
      send('touchstart', 0);
      send('touchmove', distance);
      send(end, distance);
    });
  try {
    await mount('original');
    browser.scrollTo(0, 500);
    await pull(100);
    browser.scrollTo(0, 0);
    await pull(20);
    await pull(100, 'touchcancel');
    expect(reads).toHaveLength(0);
    row().getBoundingClientRect = () => new browser.DOMRect(0, 90, 360, 300) as DOMRect;
    await pull(100);
    expect(reads).toEqual([undefined]);
    browser.scrollTo(0, 500);
    row().getBoundingClientRect = () => new browser.DOMRect(0, 90, 360, 300) as DOMRect;
    await act(async () => {
      canvas.getByRole('button', { name: m.feeds_reading_refresh() }).focus();
      await fixture.user.keyboard('{Enter}');
    });
    await mount('latest');
    expect(row().dataset.feedId).toBe(base.feedItems[2]!.id);
    for (const index of [1, 0]) {
      await activate(m.feeds_reading_return());
      expect(row().dataset.feedId).toBe(base.feedItems[index]!.id);
      expect(host.ownerDocument.activeElement).toBe(row());
    }
    expect(canvas.queryByRole('button', { name: m.feeds_reading_return() })).toBeNull();
    expect(reads).toEqual([undefined, undefined, 'latest', 'replacement', 'original']);
  } finally {
    await fixture.close();
  }
});

test('Default Home keeps question details optional and recovers partial, refused and expired selections in place', async () => {
  setLocale('en', { reload: false });
  const fixture = await mountHomeFixture();
  const { host, root, click, user } = fixture;
  const initial: HomeFeedResult = {
    state: 'ready',
    page: { ...homeFeedStoryPage('en', true, 'partial'), next: 'illustrative-partial-frontier' },
  };
  const question = homeQuestionStoryPage().ratingQuestions[0]!;
  const feedInputs: FeedInput[] = [];
  let questionPoint: QuestionPointResult = { status: 'ready', question };
  const read = async (input: FeedInput): Promise<HomeFeedResult> => {
    feedInputs.push({ ...input });
    return input.cursor ? { state: 'cursor', code: 'invalid_cursor' } : initial;
  };
  const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)));

  try {
    await act(async () => {
      root.render(
        <HomeFeedConsumer
          initial={initial}
          locale="en"
          signedIn
          read={read}
          readKinds={async (cursor) => ({ status: 'ready', kinds: homeKindStoryPage(cursor) })}
          readRealm={async () => ({ status: 'unavailable' })}
          readQuestions={async (cursor) => ({ status: 'ready', page: homeQuestionStoryPage(cursor) })}
          readQuestion={async () => questionPoint}
          origin="https://rezics.example"
        />,
      );
    });
    await settle();
    expect(host.querySelectorAll('[data-feed-id]')).toHaveLength(2);
    expect(host.querySelector('[data-feed-result-state] > [role="status"]')?.textContent).toBe(
      m.home_feed_source_unavailable({ source: m.home_feed_following() }),
    );

    await fixture.choose(m.home_kind_label(), homeKindStoryPage().values[0]!.labels.en!);
    await fixture.choose(m.home_question_label(), question.label);
    await settle();

    const selected = [...host.querySelectorAll<HTMLUListElement>('ul')].find(
      (list) => list.getAttribute('aria-label') === m.refinement_selected(),
    )!;
    expect(selected.textContent).toContain(question.label);
    expect(selected.textContent).toContain('Book');
    expect(selected.textContent).not.toContain('Revision 1'); // Metadata stays in the closed disclosure.
    const details = host.querySelector('details')!;
    expect(details.querySelector('summary')?.textContent).toBe(m.home_presentation_question_information());
    expect(details.open).toBe(false);
    const information = details.querySelector('p')!;
    expect(information.textContent).toContain(question.label);
    expect(information.textContent).toContain(m.home_question_work());
    expect(information.textContent).toContain('Revision 1');
    expect(information.textContent).toContain('Scale 0–100, step 5');
    await act(async () => user.click(details.querySelector('summary')!));
    expect(details.open).toBe(true);

    const beforeRetry = feedInputs.length;
    await click(m.home_feed_retry_page());
    await settle();
    expect(feedInputs).toHaveLength(beforeRetry + 1);
    expect(feedInputs.at(-1)).toMatchObject({ kind: 'schema:Book', ratingQuestionId: question.id });
    expect(host.querySelectorAll('[data-feed-id]')).toHaveLength(2);
    expect(host.querySelectorAll('[data-feed-result-state] > [role="status"]')).toHaveLength(1);
    expect(host.querySelector('[data-feed-result-state] > [role="status"]')?.textContent).toBe(
      m.home_feed_source_unavailable({ source: m.home_feed_following() }),
    );

    questionPoint = { status: 'lost', code: 'not_found' };
    await click(m.home_question_refresh());
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(m.home_questions_lost());
    expect(host.querySelectorAll('[role="alert"]')).toHaveLength(1);
    expect(host.querySelectorAll('[data-feed-id]')).toHaveLength(0);
    expect(host.textContent).not.toContain(m.home_feed_unavailable());
    expect(selected.textContent).toContain(question.label);
    await click(m.home_question_clear());
    await settle();
    expect(selectValue(fixture.trigger(m.home_question_label()))).toBe('');

    await click(m.home_feed_more());
    expect(host.textContent).toContain(m.home_feed_cursor());
    expect(m.home_feed_cursor()).not.toMatch(/cursor/i);
    expect(selected.textContent).toContain('Book');
    await click(m.home_feed_restart());
    await settle();
    expect(feedInputs.at(-1)).toEqual({ stream: 'home', kind: 'schema:Book' });
    expect(host.querySelectorAll('[data-feed-id]')).toHaveLength(2);
    expect(selected.textContent).toContain('Book');
  } finally {
    await fixture.close();
  }
});

test('Default Home resolves one exact Realm and carries its identity through public and private mixed-feed requests while independently retiring changed head, address and viewer generations', async () => {
  const { createHomeRealmSelection, homeRealmGeneration } = await import('../src/features/feed/home-feed-realms');
  const { readHomeRealmChoice } = await import('../src/features/pages/home-queries');
  const { homeStorySpace } = await import('../src/kernel/fake/home-feed-stories');
  const calls: Request[] = [];
  const realm = { ...homeStorySpace };
  let returnedId: string | null = realm.realmId;
  let pointStatus = 200;
  let feedStatus = 200;
  let pauseFeed: Promise<void> | undefined;
  let pausePoint: Promise<void> | undefined;
  request = new Request('https://rezics.example/en');
  const initial = { state: 'ready' as const, page: homeFeedStoryPage('en', false) };
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = new Request(input, init);
    calls.push(call);
    expect(call.cache).toBe('no-store');
    expect(call.redirect).toBe('manual');
    const url = new URL(call.url);
    if (url.pathname.startsWith('/v1/realmAddresses/')) return Response.json({ realmId: realm.realmId });
    if (url.pathname === `/v1/realms/${realm.realmId}`) {
      const observed = { ...realm, realmId: returnedId };
      const status = pointStatus;
      if (pausePoint) await pausePoint;
      return status === 200 ? Response.json({ realm: observed }) : Response.json({ code: 'not_found' }, { status });
    }
    expect(url.pathname).toBe('/v1/feedItems');
    expect(url.searchParams.get('limit')).toBe('20');
    expect(url.searchParams.has('spaceId')).toBe(false);
    expect(url.searchParams.has('zoneId')).toBe(false);
    const status = feedStatus;
    const personal = call.headers.has('authorization');
    const page = homeFeedStoryPage('en', personal, 'mixed', url.searchParams.get('cursor') ?? undefined);
    if (pauseFeed) await pauseFeed;
    return status === 200 ? Response.json(page) : Response.json({ code: 'stale_cursor' }, { status });
  }) as typeof fetch;
  const question = '01a1a000-0000-7000-8000-000000000821';
  const selectionInput = { stream: 'home' as const, kind: 'schema:Book', ratingQuestionId: question };
  let viewer: string | undefined;
  const feed = createHomeFeedWindow(initial, (input, signal) =>
    viewer
      ? readPrivateHomePage({ data: { locale: 'en', viewer, ...input }, signal })
      : readPublicHomePage({ data: { locale: 'en', ...input }, signal }),
  );
  await feed.load(selectionInput);
  let applied: Promise<void> = Promise.resolve();
  const selection = createHomeRealmSelection(
    (input, signal) =>
      readHomeRealmChoice({
        data: { locale: 'en', ...(viewer ? { viewer } : {}), ...input },
        signal,
      }),
    (selected, available) => {
      feed.retire(available ? undefined : { state: 'unavailable', code: 'realm_unavailable' });
      if (!available) return;
      const { cursor: _cursor, realmId: _realmId, ...rest } = feed.snapshot().input;
      applied = feed.load({ ...rest, ...(selected ? { realmId: selected.realmId } : {}) });
    },
  );
  const lastFeed = () => [...calls].reverse().find((call) => new URL(call.url).pathname === '/v1/feedItems')!;
  const query = () => new URL(lastFeed().url).searchParams;
  const beforeInvalid = calls.length;
  for (const address of [
    'https://other.example/realms/by-address/room',
    '/subjects/room',
    '/realms/by-address/room/extra',
    '//other.example/realms/by-address/room',
    '/realms/by-address/room%2Fextra',
    '/other/../realms/by-address/room',
    '/realms/by-address/room/../other',
  ]) {
    await selection.lookup(address, 'https://rezics.example');
    expect(selection.snapshot().status).toBe('invalid');
    expect(await readHomeRealmChoice({ data: { locale: 'en', address } })).toEqual({ status: 'invalid' });
  }
  expect(calls.length).toBe(beforeInvalid);
  let before = calls.length;
  await selection.lookup('https://rezics.example/realms/by-address/Home-Reading-Room', 'https://rezics.example');
  expect(calls.length - before).toBe(2);
  expect(selection.snapshot().candidate?.realmId).toBe(realm.realmId);
  expect(selection.snapshot().selected).toBeUndefined();
  selection.select();
  expect(feed.snapshot().result.state).toBe('loading');
  await applied;
  expect(query().get('realmId')).toBe(realm.realmId);
  expect(query().get('kind')).toBe('schema:Book');
  expect(query().get('ratingQuestionId')).toBe(question);
  expect(lastFeed().headers.has('authorization')).toBe(false);
  const anonymousSessionReads = sessionReads;
  await selection.refresh();
  await applied;
  expect(sessionReads).toBe(anonymousSessionReads);

  viewer = 'viewer-a';
  request = new Request('https://rezics.example/en', {
    headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` },
  });
  await feed.load({ ...feed.snapshot().input, stream: 'following', cursor: 'next-private' });
  expect(lastFeed().headers.get('authorization')).toBe('Bearer private-token');
  expect(headers['Cache-Control']).toBe('private, no-store');
  expect(query().get('realmId')).toBe(realm.realmId);
  expect(query().get('ratingQuestionId')).toBe(question);
  expect(query().get('kind')).toBe('schema:Book');
  feedStatus = 409;
  await feed.load(feed.snapshot().input);
  expect(feed.snapshot().result.state).toBe('cursor');
  expect(query().get('realmId')).toBe(realm.realmId);
  feedStatus = 200;
  const { cursor: _cursor, ...restart } = feed.snapshot().input;
  await feed.load(restart);
  expect(query().has('cursor')).toBe(false);
  expect(query().get('realmId')).toBe(realm.realmId);

  for (const change of ['head', 'address'] as const) {
    await feed.load({ ...feed.snapshot().input, cursor: 'retire-me' });
    const oldGeneration = homeRealmGeneration(selection.snapshot().selected!);
    if (change === 'head') realm.headRevisionId = '01a1a000-0000-7000-8000-000000000822';
    else realm.address = 'other-reading-room';
    before = calls.length;
    const refresh = selection.refresh();
    expect(feed.snapshot().result.state).toBe('unavailable');
    expect(feed.snapshot().input.cursor).toBeUndefined();
    await refresh;
    await applied;
    expect(homeRealmGeneration(selection.snapshot().selected!)).not.toBe(oldGeneration);
    expect(selection.snapshot().changed).toBe(true);
    const reads = calls.slice(before);
    expect(reads.filter((call) => new URL(call.url).pathname.startsWith('/v1/realms/'))).toHaveLength(1);
    expect(reads.filter((call) => new URL(call.url).pathname.includes('realmAddresses'))).toHaveLength(0);
    expect(reads.filter((call) => new URL(call.url).pathname === '/v1/feedItems')).toHaveLength(1);
    expect(query().has('cursor')).toBe(false);
  }
  // A normal address lookup can also observe a changed address without a new head.
  realm.address = homeStorySpace.address;
  await selection.lookup('home-reading-room', 'https://rezics.example');
  await applied;
  expect(selection.snapshot().selected?.realmId).toBe(realm.realmId);
  expect(selection.snapshot().changed).toBe(true);
  expect(query().has('cursor')).toBe(false);
  // A mismatched Realm at the same head cannot broaden the selected feed.
  returnedId = '01a1a000-0000-7000-8000-000000000825';
  before = calls.length;
  await selection.refresh();
  expect(selection.snapshot().available).toBe(false);
  expect(selection.snapshot().selected?.realmId).toBe(realm.realmId);
  expect(feed.snapshot().result.state).toBe('unavailable');
  expect(calls.length - before).toBe(1);
  returnedId = realm.realmId;
  await selection.retry();
  await applied;
  expect(selection.snapshot().available).toBe(true);
  pointStatus = 404;
  await selection.refresh();
  expect(selection.snapshot().available).toBe(false);
  pointStatus = 200;
  await selection.retry();
  await applied;

  let releasePoint!: () => void;
  pausePoint = new Promise<void>((resolve) => {
    releasePoint = resolve;
  });
  const oldPoint = selection.refresh();
  selection.clear();
  await applied;
  expect(query().has('realmId')).toBe(false);
  expect(query().get('kind')).toBe('schema:Book');
  expect(query().get('ratingQuestionId')).toBe(question);
  releasePoint();
  await oldPoint;
  pausePoint = undefined;
  expect(selection.snapshot().selected).toBeUndefined();
  expect(query().has('realmId')).toBe(false);

  await selection.lookup('home-reading-room', 'https://rezics.example');
  let releaseFeed!: () => void;
  pauseFeed = new Promise<void>((resolve) => {
    releaseFeed = resolve;
  });
  selection.select();
  const oldFeed = applied;
  selection.clear();
  const clearedFeed = applied;
  expect(feed.snapshot().result.state).toBe('loading');
  releaseFeed();
  await oldFeed;
  await clearedFeed;
  pauseFeed = undefined;
  expect(feed.snapshot().input.realmId).toBeUndefined();

  // The production viewer remount's cleanup retires both in-flight private feed and Realm metadata.
  pausePoint = new Promise<void>((resolve) => {
    releasePoint = resolve;
  });
  const oldLookup = selection.lookup('home-reading-room', 'https://rezics.example');
  await Promise.resolve();
  await Promise.resolve();
  pauseFeed = new Promise<void>((resolve) => {
    releaseFeed = resolve;
  });
  const privatePending = feed.load({ ...selectionInput, realmId: realm.realmId });
  selection.retire();
  feed.clear();
  viewer = undefined;
  request = new Request('https://rezics.example/en');
  releasePoint();
  releaseFeed();
  await oldLookup;
  await privatePending;
  pausePoint = undefined;
  pauseFeed = undefined;
  expect(selection.snapshot().candidate).toBeUndefined();
  expect(feed.snapshot().result).toEqual(initial);
  expect(feed.snapshot().input).toEqual({ stream: 'home' });
  const beforeMismatch = calls.length;
  expect(await readHomeRealmChoice({ data: { locale: 'en', viewer: 'viewer-b', realmId: realm.realmId } })).toEqual({
    status: 'auth',
  });
  expect(calls.length).toBe(beforeMismatch);
  await expect(
    Promise.resolve().then(() => readPublicHomePage({ data: { locale: 'en', realmId: 'invalid' } })),
  ).rejects.toThrow();
  await expect(
    Promise.resolve().then(() =>
      readPrivateHomePage({ data: { locale: 'en', viewer: 'viewer-a', stream: 'home', ratingQuestionId: 'invalid' } }),
    ),
  ).rejects.toThrow();
  expect(calls.length).toBe(beforeMismatch);

  // Reuse the existing regression's DOM setup and actual default route, not an alternate Home harness.
  const { Window } = await import('happy-dom');
  const browser = new Window({ url: 'https://rezics.example/en' });
  const restoreDomGlobals = installReactGlobals(browser, {
    HTMLInputElement: browser.HTMLInputElement,
    HTMLSelectElement: browser.HTMLSelectElement,
    HTMLButtonElement: browser.HTMLButtonElement,
    Document: browser.Document,
    ShadowRoot: browser.ShadowRoot,
    DocumentFragment: browser.DocumentFragment,
    MutationObserver: browser.MutationObserver,
    ResizeObserver: browser.ResizeObserver,
    getComputedStyle: browser.getComputedStyle.bind(browser),
  });
  const { createRoot } = await import('react-dom/client');
  const { sessionQuery } = await import('../src/session/query');
  const client = new QueryClient();
  client.setQueryData(sessionQuery.queryKey, { state: 'signed-out', csrfToken: null, subject: null });
  const loaded = await client.fetchQuery(homePageQuery('en'));
  const host = browser.document.createElement('div') as unknown as HTMLDivElement;
  browser.document.body.append(host);
  const root = createRoot(host);
  const click = (text: string) =>
    act(async () => {
      [...host.querySelectorAll<HTMLButtonElement>('button')].find((node) => node.textContent === text)!.click();
    });
  const settle = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  try {
    setLocale('en', { reload: false });
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <Home />
        </QueryClientProvider>,
      );
    });
    const label = [...host.querySelectorAll('label')].find((node) => node.textContent === m.home_realm_label())!;
    const input = host.querySelector<HTMLInputElement>(`[id="${label.htmlFor}"]`)!;
    expect(input.getAttribute('aria-describedby')).toBeTruthy();
    await act(async () => {
      Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, 'value')!.set!.call(
        input,
        'home-reading-room',
      );
      input.dispatchEvent(new browser.Event('input', { bubbles: true }) as unknown as Event);
      input.dispatchEvent(new browser.Event('change', { bubbles: true }) as unknown as Event);
    });
    before = calls.length;
    await click(m.home_realm_lookup());
    await settle();
    expect(calls.length - before).toBe(2);
    expect(host.textContent).toContain(realm.title);
    await click(m.home_realm_select());
    await settle();
    expect(query().get('realmId')).toBe(realm.realmId);
    realm.headRevisionId = '01a1a000-0000-7000-8000-000000000824';
    pauseFeed = new Promise<void>((resolve) => {
      releaseFeed = resolve;
    });
    await click(m.home_realm_refresh());
    await settle();
    expect(host.querySelectorAll('[data-feed-id]')).toHaveLength(0);
    expect(host.textContent).toContain(m.home_realm_changed());
    releaseFeed();
    await settle();
    pauseFeed = undefined;
    expect(query().has('cursor')).toBe(false);
    returnedId = null;
    await click(m.home_realm_refresh());
    await settle();
    expect(host.textContent).toContain(m.home_realm_unavailable());
    expect(host.querySelectorAll('[data-feed-id]')).toHaveLength(0);
    returnedId = realm.realmId;
    await click(m.home_realm_retry());
    await settle();
    expect(query().get('realmId')).toBe(realm.realmId);
    await click(m.home_realm_clear());
    await settle();
    expect(query().has('realmId')).toBe(false);
    expect(client.getQueryData(homePageQuery('en').queryKey)).toEqual(loaded);
    expect(
      client
        .getQueryCache()
        .getAll()
        .filter((entry) => entry.queryKey[0] === 'home-page'),
    ).toHaveLength(1);
  } finally {
    await act(async () => root.unmount());
    client.clear();
    await browser.happyDOM.close();
    restoreDomGlobals();
  }
});
