import { installDomGlobals } from './support/dom-globals.ts';
import { afterAll, afterEach, expect, mock, test } from 'bun:test';
import { queryOptions } from '@tanstack/react-query';
import { act, Suspense } from 'react';
import { selectValue } from './support/select';
import { parseSearch, stringifySearch } from '../src/router-search';
import { searchPageHref } from '../src/search/search-address';
import * as start from '../.storybook/react-start';
import { discoveryExample } from '../src/kernel/fake/search-discovery';
import release from '../src/kernel/recorded/definitions-release.json';
import { conditionMetadata } from '../src/search/condition-editor-model';
import type { SearchPageData } from '../src/search/search';
import type { SearchLoaderDeps } from '../src/search/search-params';
import { searchSessionLifetime } from '../src/search/scoped-search-lifetime';
import { searchPageForRecovery, searchUnavailablePage } from '../src/search/search-recovery';
import type { BrowserSession } from '../src/session/browser-state';

mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);

const reads: { params: SearchLoaderDeps; reader?: string | undefined; resolve: (value: SearchPageData) => void }[] = [];
function readSearchResults(_locale: string, params: SearchLoaderDeps, reader?: string) {
  return new Promise<SearchPageData>((resolve) => {
    reads.push({ params, reader, resolve });
  });
}
mock.module('../src/search/search-query-options', () => ({
  validateSearchInput: (input: unknown) => input,
  readSearchResults,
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
      queryFn: () => readSearchResults(_locale, params, reader),
      staleTime: 0,
      retry: false,
      refetchOnMount: false,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    }),
}));

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://search.test/en/search?q=Mira', width: 1280 });
window.scrollTo = () => undefined;
const restoreDomGlobals = installDomGlobals({
  window,
  document: window.document,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  Node: window.Node,
  HTMLInputElement: window.HTMLInputElement,
  HTMLFormElement: window.HTMLFormElement,
  HTMLButtonElement: window.HTMLButtonElement,
  Document: window.Document,
  NodeFilter: window.NodeFilter,
  ShadowRoot: window.ShadowRoot,
  DocumentFragment: window.DocumentFragment,
  getComputedStyle: window.getComputedStyle.bind(window),
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  HTMLTextAreaElement: window.HTMLTextAreaElement,
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  scrollTo: window.scrollTo,
  IS_REACT_ACT_ENVIRONMENT: true,
});

const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider, notifyManager } = await import('@tanstack/react-query');
const { createMemoryHistory, createRootRouteWithContext, createRoute, createRouter, RouterProvider } =
  await import('@tanstack/react-router');
const { CurrentReadingOutlet } = await import('../src/shell/current-reading');
const { SearchVisit } = await import('../src/search/search-visit');
const { searchReadingFields } = await import('../src/search/search-params');
const { EditionResults } = await import('../src/features/catalogue/literary-reader/edition-results');
const { useEditionFilterVisit } = await import('../src/features/catalogue/literary-reader/edition-filter-visit');
type TestRouter = ReturnType<typeof createRouter>;
const { sessionQuery } = await import('../src/session/query');
const { setLocale } = await import('../src/paraglide/runtime.js');
const { m } = await import('../src/paraglide/messages.js');
const { default: userEvent } = await import('@testing-library/user-event');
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
  const parent = createRootRouteWithContext<{ queryClient: InstanceType<typeof QueryClient> }>()({
    component: CurrentReadingOutlet,
  });
  const results = createRoute({
    getParentRoute: () => parent,
    path: '/en/search',
    staticData: { readingWindowSearch: searchReadingFields },
    component: () => (
      <Suspense fallback={null}>
        <SearchVisit />
      </Suspense>
    ),
  });
  const router = createRouter({
    routeTree: parent.addChildren([results]),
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

async function show(session: BrowserSession, path = '/en/search?q=Mira', initialPage = unavailable) {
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
  restoreDomGlobals();
});

test('the Search page retires pending Retry focus when the observed session changes', async () => {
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
    '/en/search?q=Mira&type=schema%3ABook',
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

test('Search keeps the accepted Book list through rapid changes within one reading scope', async () => {
  const path = '/en/search?type=schema%3ABook';
  const { client, router } = await mount(path);
  const page = (request: SearchLoaderDeps, title: string): SearchPageData => ({
    ...searchUnavailablePage(request),
    recovery: { status: 'ready' },
    typeLabels: { en: 'Book' },
    result: {
      subjects: [
        { id: '0193b000-0000-7000-8000-000000000002', type: 'schema:Book', summary: null, labels: { en: title } },
      ],
      next: null,
      as_of: discoveryExample.as_of,
    },
  });
  await settle(page(reads[0]!.params, 'First result'));
  const region = host.querySelector('[data-search-results]')!;
  const sort = host.querySelector('[data-search-order]')!;
  const first = region.querySelector('[data-search-hit]')!;
  expect(sort).not.toBeNull();
  const ordered = path + '&sort=rating';
  await act(() => router.navigate({ href: ordered }));
  const earlier = reads.at(-1)!;
  expect(earlier.params.sort).toBe('rating');
  await act(() => router.navigate({ href: ordered + '&f.schema%3Agenre=fiction' }));
  expect(reads.at(-1)!.params).toMatchObject({ sort: 'rating', facets: { 'schema:genre': ['fiction'] } });
  expect(host.querySelector('[data-search-results]') === region).toBe(true);
  expect(host.querySelector('[data-search-order]') === sort).toBe(true);
  expect(region.getAttribute('aria-busy')).toBe('true');
  expect(region.querySelector('[data-search-hit]') === first).toBe(true);
  expect(first.closest('[inert]')).not.toBeNull();
  expect(host.querySelector('[data-search-coverage]')).toBeNull();
  await settle(page(reads.at(-1)!.params, 'Most recent'));
  await act(async () => earlier.resolve(page(earlier.params, 'Obsolete')));
  expect(region.textContent).toContain('Most recent');
  expect(region.textContent).not.toContain('Obsolete');
  expect(region.querySelector('[data-search-hit]')?.closest('[inert]')).toBeNull();

  await act(() => router.navigate({ href: ordered }));
  expect(region.textContent).toContain('Most recent');
  const pending = reads.at(-1)!;
  await act(async () => {
    client.setQueryData(sessionQuery.queryKey, viewer('two'));
    pending.resolve(page(pending.params, 'Previous account'));
  });
  expect(host.textContent).not.toContain('Most recent');
  expect(host.textContent).not.toContain('Previous account');
  expect(reads.at(-1)!.reader).toBe(JSON.stringify(['signed-in', 'two']));
  await settle(page(reads.at(-1)!.params, 'New account'));
  expect(host.textContent).toContain('New account');
  await act(() => router.navigate({ href: path + 'Series' }));
  expect(reads.at(-1)!.params.type).toBe('schema:BookSeries');
  expect(host.textContent).not.toContain('New account');
  expect(host.querySelector('[data-search-hit]')).toBeNull();
});

test('a repeated Edition filter hides an earlier printing and next cursor through a fresh read', async () => {
  reads.length = 0;
  const client = new QueryClient();
  client.setQueryData(sessionQuery.queryKey, viewer());
  const work = '0193b000-0000-7000-8000-000000000001';
  const edition = '0193b000-0000-7000-8000-000000000002';
  function Embedded({ language }: { language: string }) {
    const visit = useEditionFilterVisit(undefined);
    return (
      <EditionResults
        reader='["signed-in","one"]'
        visit={visit}
        revoke={() => {
          throw new Error('Unexpected grant loss');
        }}
        request={{
          ...state,
          query: '',
          type: 'bf:Instance',
          facets: { 'schema:exampleOfWork': [work], 'schema:inLanguage': [language] },
        }}
        locale="en"
        returnTo="/en/search"
        search={{ language }}
        change={visit.setSearch}
        renderEdition={({ row }) => row.label.text}
      />
    );
  }
  root = createRoot(host);
  const select = (language: string) =>
    act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <Embedded language={language} />
        </QueryClientProvider>,
      ),
    );
  const prior: SearchPageData = {
    ...ready,
    discovery: {
      status: 'ready',
      page: {
        hits: [
          {
            key: { owner: 'semantic', kind: 'bf:Instance', route: 0, id: edition },
            matchEvidence: { state: 'unavailable' },
            summary: {
              kind: 'subject',
              value: {
                id: edition,
                type: 'bf:Instance',
                types: ['bf:Instance'],
                creativeWork: true,
                label: { value: 'Old printing', language: 'en' },
                cover: null,
              },
            },
          },
        ],
        kinds: { values: [], next: null },
        next: 'previously-offered',
        as_of: discoveryExample.as_of,
      },
    },
  };
  await select('ja');
  await settle(prior);
  expect(host.textContent).toContain('Old printing');
  expect(host.querySelector('nav button')).not.toBeNull();
  await select('en');
  await settle(ready);
  await select('ja');
  expect(reads.map(({ params }) => params.facets['schema:inLanguage'])).toEqual([['ja'], ['en'], ['ja']]);
  expect(host.textContent).not.toContain('Old printing');
  expect(host.querySelector('nav')).toBeNull();
  await settle(prior);
  for (const type of ['pagehide', 'pageshow']) {
    await act(async () => {
      window.dispatchEvent(Object.assign(new window.Event(type), { persisted: true }));
    });
    expect(host.textContent).not.toContain('Old printing');
    expect(host.querySelector('nav')).toBeNull();
  }
  expect(reads).toHaveLength(4);
  await settle(ready);
  expect(host.textContent).toContain(m.search_no_results());
  expect(host.querySelector('nav')).toBeNull();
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

test.each(['realm', 'edition'])('sign-out retires the %s request and quarantines its late response', async (kind) => {
  setLocale('en', { reload: false });
  const id = '5a522c45-d94f-4d36-8b2a-3af80d988cff';
  const params = new URLSearchParams({ q: 'Mira' });
  if (kind === 'realm') params.set('filter', JSON.stringify({ realm: { id } }));
  else {
    params.set('type', 'bf:Instance');
    params.set('f.schema:exampleOfWork', id);
  }
  const { client } = await mount(searchPageHref('en', params));
  expect(reads).toHaveLength(1);
  const original = reads[0]!;
  if (kind === 'realm') expect(original.params.resourceScope).toEqual({ kind: 'realm', id });
  else expect(original.params.facets).toEqual({ 'schema:exampleOfWork': [id] });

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
  await act(async () => user.click(host.querySelector('[data-search-coverage] button')!));
  const refresh = [...document.querySelectorAll<HTMLButtonElement>('[data-search-criteria] button')].find(
    (button) => button.textContent === m.search_context_refresh(),
  )!;
  refresh.focus();
  await act(async () => user.keyboard('{Enter}'));
  await act(async () => {
    await window.happyDOM.waitUntilComplete();
  });
  expect(host.querySelector('[data-search-coverage]')).toBeNull();
  expect(host.querySelector('[data-search-recovery="loading"]')).not.toBeNull();
  await settle(ready);
  expect(focusedResults()).toBe(true);
  await act(async () => user.click(host.querySelector('[data-search-coverage] button')!));
  expect(document.querySelector('[data-search-criteria]')?.textContent).toContain(m.search_context_unavailable());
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

test('the Search page retains multiple errors and a protected filter through correction, Back and reload', async () => {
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
  const { router } = await mount(searchPageHref('en', params));
  const current = () => parseSearch(router.state.location.searchStr);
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
  expect(router.state.location.pathname).toBe('/en/search');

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
  const { router } = await mount(searchPageHref('en', new URLSearchParams({ q: payload })));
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

async function showKinds() {
  const request = reads.at(-1)!.params;
  await settle({
    ...searchUnavailablePage(request, conditionMetadata(release.release)),
    recovery: { status: 'ready' },
    discovery: {
      status: 'ready',
      page: {
        ...discoveryExample,
        applicability: { type: 'partial', statement: 'partial' },
        next: 'signed-next+/=',
        kinds: { ...discoveryExample.kinds, next: 'signed-kind-page+/=' },
      },
    },
  });
}

function kindLink(label: string) {
  return [...host.querySelectorAll<HTMLAnchorElement>('nav[aria-labelledby] a')].find(
    (link) => link.textContent === label,
  )!;
}

test('an exact kind preserves repeated inputs and drops the result cursor until Back', async () => {
  setLocale('en', { reload: false });
  const params = new URLSearchParams({
    q: '  Mira | 星 + / =  ',
    type: 'schema:CreativeWork',
    filter: JSON.stringify({ not: { type: { in: ['schema:Movie'] } } }),
    condition: JSON.stringify({ type: { in: ['schema:Book'] } }),
    'r.schema:datePublished': JSON.stringify({ gte: 1900 }),
    cursor: 'signed-result+/=',
    sort: 'rating',
  });
  for (const tag of ['ja', 'en']) params.append('language', tag);
  for (const genre of ['fiction', 'science + / =']) params.append('f.schema:genre', genre);
  for (const kind of ['schema:Book', 'catalogue:Atlas']) params.append('kinds', kind);
  const path = searchPageHref('en', params);
  const { router } = await mount(path);
  expect(reads).toHaveLength(1);
  await showKinds();
  const original = reads[0]!.params;
  const all = kindLink(m.search_kind_navigation_all());
  const nav = all.closest('nav')!;
  expect(nav.querySelector('[aria-current]')).toBeNull();
  const missing = `${m.search_constraint_identity_kind_unavailable()} · 2`;
  expect(kindLink(missing).closest('details')).toBeNull();
  expect(new URL(kindLink(missing).href).searchParams.getAll('kinds')).toEqual(['catalogue:Atlas']);
  const descriptions = nav
    .getAttribute('aria-describedby')!
    .split(' ')
    .map((id) => document.getElementById(id)!.textContent);
  expect(descriptions).toContain(m.search_kind_navigation_selected({ kinds: `Book, ${missing}` }));
  expect(descriptions).toContain(m.search_kind_navigation_more());

  const account = kindLink('Account');
  const target = new URL(account.href);
  expect(target.pathname).toBe('/en/search');
  expect(target.hash).toBe('');
  const destination = target.searchParams;
  expect(destination.has('cursor')).toBe(false);
  expect(destination.getAll('kinds')).toEqual(['account']);
  for (const key of new Set(params.keys())) {
    if (key !== 'cursor' && key !== 'kinds') expect(destination.getAll(key)).toEqual(params.getAll(key));
  }

  // Prevent native navigation only after the router has had a chance to intercept the modified click.
  let intercepted: boolean | undefined;
  document.addEventListener(
    'click',
    (event) => {
      intercepted = event.defaultPrevented;
      event.preventDefault();
    },
    { once: true },
  );
  await act(async () => {
    account.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
  });
  expect(intercepted).toBe(false);
  expect(reads).toHaveLength(1);
  const resolved = nextRouteResolution(router);
  account.focus();
  await act(async () => user.keyboard('{Enter}'));
  await act(async () => resolved);
  expect(reads).toHaveLength(2);
  expect(reads[1]!.params).toEqual({ ...original, cursor: undefined, kinds: ['account'] });
  await showKinds();
  expect(kindLink('Account').getAttribute('aria-current')).toBe('page');
  expect(kindLink(m.search_kind_navigation_all()).hasAttribute('aria-current')).toBe(false);

  router.history.back();
  await act(async () => {
    await router.load();
  });
  expect(parseSearch(router.state.location.searchStr)).toEqual(parseSearch('?' + params));
  expect(router.state.location.search.cursor).toBe('signed-result+/=');
});

test('result kinds stay in the filter draft until Apply and retain the independent Book type through continuation', async () => {
  setLocale('en', { reload: false });
  const params = new URLSearchParams({ q: 'reading', type: 'schema:Book', language: 'ja', cursor: 'signed+/=' });
  const { router } = await mount(searchPageHref('en', params));
  await showKinds();
  await act(async () => user.click(host.querySelector<HTMLButtonElement>('#search-filter-entry')!));
  const panel = document.querySelector<HTMLFormElement>('#desktop-filter-form')!;
  const typeLabel = [...panel.querySelectorAll('label')].find(
    (label) => label.textContent === m.search_subject_type(),
  )!;
  const subjectType = document.getElementById(typeLabel.htmlFor);
  expect(selectValue(subjectType)).toBe('schema:Book');
  const disclosure = [...panel.querySelectorAll('summary')].find(
    (node) => node.textContent === m.search_choose_kinds(),
  )!;
  await act(async () => user.click(disclosure));
  const account = panel.querySelector<HTMLInputElement>('input[name="kinds"][value="account"]')!;
  expect(account.getAttribute('aria-label')).toBe(m.search_kind_choice({ value: 'Account' }));
  await act(async () => user.click(account));
  expect(account.checked).toBe(true);
  expect(selectValue(subjectType)).toBe('schema:Book');
  expect(reads).toHaveLength(1);
  const resolved = nextRouteResolution(router);
  await act(async () => user.click(panel.querySelector<HTMLButtonElement>('button[type="submit"]')!));
  await act(async () => resolved);
  expect(reads).toHaveLength(2);
  expect(reads[1]!.params).toMatchObject({
    query: 'reading',
    languages: ['ja'],
    kinds: ['account'],
    type: 'schema:Book',
  });
  expect(reads[1]!.params.cursor).toBeUndefined();
  await showKinds();
  const next = host.querySelector<HTMLAnchorElement>('[data-window-action="next"]')!;
  const continuation = new URL(next.href).searchParams;
  expect(continuation.getAll('kinds')).toEqual(['account']);
  expect(continuation.get('type')).toBe('schema:Book');
  expect(continuation.get('cursor')).toBe('signed-next+/=');
});
