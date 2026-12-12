import { afterAll, afterEach, expect, mock, test } from 'bun:test';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { queryOptions } from '@tanstack/react-query';
import { act, Suspense } from 'react';
import { parseSearch, stringifySearch } from '../src/router-search';
import { searchOverlayAt, searchOverlayHref } from '../src/search/search-overlay-address';
import * as start from '../.storybook/react-start';
import { discoveryExample } from '../src/kernel/fake/search-discovery';
import type { SearchPageData } from '../src/search/search';
import type { SearchLoaderDeps } from '../src/search/search-params';
import { searchSessionLifetime } from '../src/search/scoped-search-lifetime';
import { searchPageForRecovery, searchUnavailablePage } from '../src/search/search-recovery';
import type { BrowserSession } from '../src/session/browser-state';

mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);

const reads: { params: SearchLoaderDeps; reader?: string | undefined; resolve: (value: SearchPageData) => void }[] = [];
mock.module('../src/search/search-query-options', () => ({
  validateSearchInput: (input: unknown) => input,
  searchApplication: {
    queryKey: (locale: string, params: SearchLoaderDeps, reader?: string) => [
      'search',
      'discovery-v1',
      searchSessionLifetime(locale, params, reader),
    ],
    loadingPage: (params: SearchLoaderDeps) =>
      searchPageForRecovery(searchUnavailablePage(params), { status: 'loading' }),
    unavailablePage: (params: SearchLoaderDeps) => searchUnavailablePage(params),
  },
  searchQueryOptions: (
    _locale: string,
    params: SearchLoaderDeps,
    reader: string | undefined,
    queryKey: readonly unknown[],
  ) =>
    queryOptions({
      queryKey,
      queryFn: () =>
        new Promise<SearchPageData>((resolve) => {
          reads.push({ params, reader, resolve });
        }),
      staleTime: 0,
      retry: false,
      refetchOnMount: false,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    }),
}));

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://search.test/en#search?q=Mira' });
window.scrollTo = () => undefined;
const globals = {
  window,
  document: window.document,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  Node: window.Node,
  HTMLInputElement: window.HTMLInputElement,
  HTMLTextAreaElement: window.HTMLTextAreaElement,
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  scrollTo: window.scrollTo,
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider, notifyManager } = await import('@tanstack/react-query');
const { createMemoryHistory, createRootRouteWithContext, createRouter, RouterProvider, useLocation } =
  await import('@tanstack/react-router');
const { SearchOverlay } = await import('../src/search/search-overlay');
type TestRouter = ReturnType<typeof createRouter>;
const { sessionQuery } = await import('../src/session/query');
const { setLocale } = await import('../src/paraglide/runtime.js');
const { m } = await import('../src/paraglide/messages.js');
const require = createRequire(import.meta.url);
const storybook = createRequire(require.resolve('storybook/test'));
const { default: userEvent } = await import(storybook.resolve('@testing-library/user-event'));
const user = userEvent.setup({ document: window.document });
notifyManager.setScheduler((callback) => callback());

const state: SearchLoaderDeps = { query: 'Mira', type: undefined, facets: {}, cursor: undefined, sort: undefined };
const unavailable = searchUnavailablePage(state);
const ready: SearchPageData = {
  ...unavailable,
  recovery: { status: 'ready' },
  discovery: {
    status: 'ready',
    page: { hits: [], kinds: { values: [], next: null }, next: null, as_of: discoveryExample.as_of },
  },
};
const viewer = (subject = 'one', csrfToken: string | null = 'csrf'): BrowserSession => ({
  state: 'signed-in',
  subject,
  csrfToken,
});

const host = document.createElement('div');
host.setAttribute('data-search-overlay-results', '');
document.body.append(host);
let root: ReturnType<typeof createRoot>;

function focusedResults() {
  return document.activeElement?.hasAttribute('data-search-results') === true;
}

async function settle(page: SearchPageData) {
  await act(async () => {
    reads.at(-1)!.resolve(page);
  });
}

async function mount(path: string, session: BrowserSession = viewer()) {
  reads.length = 0;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(sessionQuery.queryKey, session);
  const home = createRootRouteWithContext<{ queryClient: InstanceType<typeof QueryClient> }>()({
    component: () => {
      const address = searchOverlayAt(useLocation().publicHref);
      return address ? (
        <Suspense fallback={null}>
          <SearchOverlay address={address} />
        </Suspense>
      ) : null;
    },
  });
  const router = createRouter({
    routeTree: home,
    context: { queryClient: client },
    history: createMemoryHistory({ initialEntries: [path] }),
    parseSearch,
    stringifySearch,
  });
  await router.load();
  root = createRoot(host);
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  );
  await act(async () => {
    await Promise.resolve();
  });
  return { client, router };
}

async function show(session: BrowserSession, path = '/#search?q=Mira', initialPage = unavailable) {
  const { client } = await mount(path, session);
  expect(reads).toHaveLength(1);
  await settle(initialPage);
  return client;
}

async function retryCurrent() {
  const retry = [...host.querySelectorAll('button')].find((button) => button.textContent === m.search_facet_retry())!;
  retry.focus();
  expect(document.activeElement).toBe(retry);
  await act(async () => user.keyboard('{Enter}'));
  expect(host.querySelector('[data-search-recovery="loading"]')).not.toBeNull();
}

afterEach(async () => {
  if (root) await act(async () => root.unmount());
  root = undefined!;
  host.replaceChildren();
  setLocale('en', { reload: false });
});

afterAll(() => {
  window.happyDOM.abort();
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

test('the Search overlay retires pending Retry focus when the observed session changes', async () => {
  setLocale('en', { reload: false });
  const client = await show(viewer());
  await retryCurrent();
  await act(async () => {
    client.setQueryData(sessionQuery.queryKey, viewer('two'));
  });
  await settle(ready);
  expect(focusedResults()).toBe(false);
});

test('the exact public Book link survives signed-in reader enrollment', async () => {
  setLocale('en', { reload: false });
  const type = 'schema:Book';
  const id = '5a522c45-d94f-4d36-8b2a-3ac80d988cff';
  const client = await show(
    { state: 'signed-out', subject: null, csrfToken: null },
    '/#search?q=Mira&type=schema%3ABook',
    {
      ...unavailable,
      type,
      queryState: { ...state, type },
      recovery: { status: 'ready' },
      result: {
        subjects: [{ id, type, summary: null, labels: { en: 'Mira' } }],
        next: null,
        as_of: discoveryExample.as_of,
      },
    },
  );
  const selector = `[data-search-results] a[href^="/en/subjects/${id}/mira"]`;
  const link = host.querySelector<HTMLAnchorElement>(selector);
  expect(link?.textContent).toBe('Mira');
  link!.focus();
  const readsBefore = reads.length;
  await act(async () => {
    client.setQueryData(sessionQuery.queryKey, viewer());
  });
  expect(host.querySelector(selector) === link).toBe(true);
  expect(document.activeElement === link).toBe(true);
  expect(reads).toHaveLength(readsBefore);
});

test('a stable session restores keyboard focus to results after retry', async () => {
  setLocale('en', { reload: false });
  const client = await show(viewer());
  await retryCurrent();
  await act(async () => {
    client.setQueryData(sessionQuery.queryKey, viewer('one', 'rotated'));
  });
  await settle(ready);
  expect(focusedResults()).toBe(true);
});

test('sign-out retires a retained scoped request and quarantines its late response', async () => {
  setLocale('en', { reload: false });
  const filter = JSON.stringify({ realm: { id: '5a522c45-d94f-4d36-8b2a-3af80d988cff' } });
  const { client } = await mount(searchOverlayHref('/', new URLSearchParams({ q: 'Mira', filter })));
  expect(reads).toHaveLength(1);
  const original = reads[0]!;
  expect(original.params.resourceScope).toEqual({ kind: 'realm', id: '5a522c45-d94f-4d36-8b2a-3af80d988cff' });

  await act(async () => {
    client.setQueryData(sessionQuery.queryKey, { state: 'signed-out', subject: null, csrfToken: null });
  });
  expect(reads).toHaveLength(2);
  expect(original.reader).toBe(JSON.stringify(['signed-in', 'one']));
  expect(reads[1]!.reader).toBe(JSON.stringify(['signed-out']));
  expect(reads[1]!.params).toEqual(original.params);
  await settle(searchPageForRecovery(searchUnavailablePage(original.params), { status: 'session' }));

  const late: SearchPageData = {
    ...ready,
    queryState: original.params,
    discovery: {
      status: 'ready',
      page: {
        hits: discoveryExample.hits,
        kinds: { values: [], next: null },
        next: null,
        as_of: discoveryExample.as_of,
      },
    },
  };
  await act(async () => original.resolve(late));
  expect(host.textContent).not.toContain('Mira Reading Room');
  expect(reads).toHaveLength(2);
  expect(host.querySelector('[data-search-recovery="session"]')).not.toBeNull();
});

test('mounted Search refresh retires its page and restores focus after a sparse fresh observation', async () => {
  await show(viewer());
  await retryCurrent();
  await settle({
    ...ready,
    discovery: {
      status: 'ready',
      page: {
        hits: [],
        kinds: { values: [], next: null },
        next: 'sparse-frontier',
        as_of: discoveryExample.as_of,
        freshness: { state: 'catching-up' },
      },
    },
  });
  expect(host.querySelector('[data-search-coverage]')?.textContent).toContain(m.search_context_catching_up());
  const refresh = [...host.querySelectorAll('button')].find(
    (button) => button.textContent === m.search_context_refresh(),
  )!;
  refresh.focus();
  await act(async () => user.keyboard('{Enter}'));
  expect(host.querySelector('[data-search-coverage]')).toBeNull();
  expect(host.querySelector('[data-search-recovery="loading"]')).not.toBeNull();
  await settle(ready);
  expect(host.querySelector('[data-search-coverage]')?.textContent).toContain(m.search_context_unavailable());
  expect(focusedResults()).toBe(true);
});

function nextRouteResolution(router: TestRouter): Promise<void> {
  return new Promise((resolve) => {
    let unsubscribe: () => void = () => {};
    unsubscribe = router.subscribe('onResolved', () => {
      unsubscribe();
      resolve();
    });
  });
}

async function replaceValue(router: TestRouter, article: Element, value: string) {
  const input = article.querySelector<HTMLTextAreaElement>('textarea')!;
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  const apply = [...article.querySelectorAll('button')].find(
    (button) => button.textContent === m.search_input_recovery_apply(),
  )!;
  const resolved = nextRouteResolution(router);
  await act(async () => user.click(apply));
  await act(async () => resolved);
  await act(async () => {
    await Promise.resolve();
  });
  await act(async () => {
    await window.happyDOM.waitUntilComplete();
  });
}

async function removeIssue(router: TestRouter, key: string) {
  const article = host.querySelector(`[data-search-input-key="${key}"]`)!;
  const button = [...article.querySelectorAll('button')].find(
    (candidate) => candidate.textContent === m.search_input_restart_first_window(),
  )!;
  const resolved = nextRouteResolution(router);
  await act(async () => user.click(button));
  await act(async () => resolved);
  await act(async () => {
    await Promise.resolve();
  });
}

test('the Search overlay retains multiple errors and a protected filter through correction, Back and reload', async () => {
  setLocale('en', { reload: false });
  const params = new URLSearchParams();
  params.append('language', 'ja');
  params.append('language', 'bad_tag');
  params.append('language', 'zh-Hant');
  params.append('kinds', 'schema:Book');
  params.append('kinds', 'catalogue:Atlas');
  params.append('f.schema:genre', 'mystery');
  params.append('f.schema:genre', 'mystery');
  params.set('sort', 'popular');
  params.set('cursor', 'opaque'.repeat(900));
  params.set('condition', '{bad json');
  params.set(
    'filter',
    JSON.stringify({
      and: [
        { realm: { id: '018f0000-0000-7000-8000-00a000000001' } },
        { statement: { property: 'schema:genre', in: ['fantasy'] } },
      ],
    }),
  );
  const { router } = await mount(searchOverlayHref('/?cursor=host', params));
  const current = () => parseSearch(searchOverlayAt(router.state.location.publicHref)!.search);
  expect(reads).toHaveLength(0);
  for (const key of ['language', 'sort', 'condition', 'cursor'])
    expect(host.querySelector(`[data-search-input-key="${key}"]`)).not.toBeNull();
  expect(host.querySelector('[data-search-input-key="filter"]')).toBeNull();
  expect(current().filter).toBe(params.get('filter'));
  expect(host.contains(document.activeElement)).toBe(false);

  const languageIssue = host.querySelector('[data-search-input-key="language"][data-search-input-occurrence="1"]')!;
  await replaceValue(router, languageIssue, 'fr');
  expect(reads).toHaveLength(0);
  expect(current().language).toEqual(['ja', 'fr', 'zh-Hant']);
  expect(current().kinds).toEqual(['schema:Book', 'catalogue:Atlas']);
  expect(current()['f.schema:genre']).toEqual(['mystery', 'mystery']);
  expect(current().filter).toBe(params.get('filter'));
  const firstRemainingInput = host.querySelector('[data-search-input-first] button');
  expect(firstRemainingInput).not.toBeNull();
  expect(document.activeElement === firstRemainingInput).toBe(true);
  expect(current().cursor).toBeUndefined();
  expect(router.state.location.search.cursor).toBe('host');

  router.history.back();
  await act(async () => {
    await router.load();
    await Promise.resolve();
  });
  const returnedLanguage = host.querySelector<HTMLTextAreaElement>(
    '[data-search-input-key="language"][data-search-input-occurrence="1"] textarea',
  )!;
  expect(returnedLanguage.value).toBe('bad_tag');
  expect(document.activeElement !== returnedLanguage).toBe(true);
  expect(reads).toHaveLength(0);

  await removeIssue(router, 'cursor');
  const languageAgain = host.querySelector('[data-search-input-key="language"][data-search-input-occurrence="1"]')!;
  await replaceValue(router, languageAgain, 'zh-CN');
  const orderIssue = host.querySelector('[data-search-input-key="sort"]')!;
  await replaceValue(router, orderIssue, 'rating');
  const conditionIssue = host.querySelector('[data-search-input-key="condition"]')!;
  await replaceValue(
    router,
    conditionIssue,
    JSON.stringify({ statement: { property: 'schema:genre', in: ['mystery'] } }),
  );
  expect(
    Array.from(
      host.querySelectorAll<HTMLElement>('[data-search-input-key]'),
      (element) => element.dataset.searchInputKey,
    ),
  ).toEqual([]);
  expect(reads).toHaveLength(1);
  expect(reads[0]?.params.languages).toEqual(['ja', 'zh-CN', 'zh-Hant']);
  expect(reads[0]?.params.kinds).toEqual(['schema:Book', 'catalogue:Atlas']);
  expect(reads[0]?.params.facets['schema:genre']).toEqual(['mystery', 'mystery']);
  expect(reads[0]?.params.resourceScope).toEqual({ kind: 'realm', id: '018f0000-0000-7000-8000-00a000000001' });

  const repairedAddress = router.state.location.publicHref;
  await act(async () => root!.unmount());
  root = undefined!;
  host.replaceChildren();
  await mount(repairedAddress);
  expect(reads).toHaveLength(1);
  expect(host.querySelector('[data-search-input-recovery]')).toBeNull();
});

test('over-budget visits hide the submitted payload and offer only an explicit request restart', async () => {
  setLocale('en', { reload: false });
  const payload = 'payload-secret-'.repeat(9000);
  const { router } = await mount(searchOverlayHref('/', new URLSearchParams({ q: payload })));
  expect(reads).toHaveLength(0);
  expect(host.textContent).toContain(m.search_input_recovery_over_budget());
  expect(host.textContent).not.toContain('payload-secret');
  const restart = host.querySelector<HTMLButtonElement>('[data-search-input-restart]')!;
  const resolved = nextRouteResolution(router);
  await act(async () => user.click(restart));
  await act(async () => resolved);
  await act(async () => {
    await Promise.resolve();
  });
  expect(reads).toHaveLength(1);
  expect(host.querySelector('[data-search-input-recovery]')).toBeNull();
});
