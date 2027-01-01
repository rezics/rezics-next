import { installDomGlobals } from './support/dom-globals.ts';
import { afterAll, afterEach, expect, mock, test } from 'bun:test';
import { act, Suspense, type ComponentType } from 'react';
import { planReads, platformRegistry } from '@rezics/composition';
import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import { createIsomorphicFn } from '../.storybook/react-start';
import type { SubjectPageData } from '../src/features/pages/page-model';
import { literaryGrainExample, literaryIds } from '../src/stories/support/literary-reader-examples';
import type { SearchPageData } from '../src/search/search';
import type { BookSearchPresentation } from '../src/search/search-query-contract';
import type { MatchEvidence } from '../src/search/match-evidence';
import type { SearchLoaderDeps } from '../src/search/search-params';
import { SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT } from '../src/search/search-input/intake';
import { parseSearch, stringifySearch } from '../src/router-search';
import { searchPageHref } from '../src/search/search-address';
import { searchSessionLifetime } from '../src/search/scoped-search-lifetime';
import { SEARCH_WINDOW_STATE } from '../src/search/search-window/history';
import { discoveryExample } from '../src/kernel/fake/search-discovery';
import { readSearchOutcome, searchPageForRecovery, searchUnavailablePage } from '../src/search/search-recovery';
import { discoveryRequest } from '../src/search/search-request';
import type { FacetState, RequestedFacet } from '../src/search/refinement/request';

let nativeNext = 'native-next';
let checkedBook = false;
let emptyBook = false;
let delayBookPresentation = false;
const presentations: (() => void)[] = [];
const bookTag = '01a1a000-0000-7000-8000-000000000821';
const series = literaryGrainExample();
const seriesHit = {
  key: { owner: 'semantic', kind: series.work.type, route: 0, id: series.work.id },
  matchEvidence: { state: 'unavailable' },
  summary: {
    kind: 'subject',
    value: {
      id: series.work.id,
      type: series.work.type,
      types: [series.work.type],
      label: { value: series.work.labels.en!, language: 'en' },
      creativeWork: true,
      cover: null,
    },
  },
} satisfies (typeof discoveryExample.hits)[number];
const facetReads: {
  data: { query: string; facets: RequestedFacet[]; conditions: { facetValues: Record<string, string[]> } };
  signal: AbortSignal;
  finish: (state: FacetState) => void;
}[] = [];
mock.module('../src/search/refinement/server', () => ({
  readRefinement: ({ data, signal }: Pick<(typeof facetReads)[number], 'data' | 'signal'>) =>
    new Promise<FacetState>((finish) => facetReads.push({ data, signal, finish })),
}));

const reads: {
  params: SearchLoaderDeps;
  signal?: AbortSignal;
  bookFamilyRecovery?: true;
  finish: (status?: number, asOf?: string) => void;
}[] = [];
const secondHit = {
  key: { owner: 'semantic', kind: 'schema:Book', route: 0, id: '01a1a000-0000-7000-8000-000000001245' },
  matchEvidence: { state: 'unavailable' },
  summary: {
    kind: 'subject',
    value: {
      id: '01a1a000-0000-7000-8000-000000001245',
      type: 'schema:Book',
      types: ['schema:Book'],
      label: { value: 'Mira at Sea', language: 'en' },
      creativeWork: true,
      cover: null,
    },
  },
} satisfies (typeof discoveryExample.hits)[number];
const searchQueryOptions = (
  locale: string,
  params: SearchLoaderDeps,
  reader?: string,
  queryKey = ['search', 'discovery-v1', searchSessionLifetime(locale, params, reader)],
  presentation: { bookFamilyRecovery?: true } = {},
) => ({
  queryKey,
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    new Promise<SearchPageData>((resolve, reject) =>
      reads.push({
        params,
        signal,
        ...presentation,
        finish: async (status = 200, asOf?: string) => {
          try {
            const outcome = await readSearchOutcome(
              discoveryRequest(params, ['en']),
              async () => ({
                status,
                data: {
                  ...discoveryExample,
                  ...(params.cursor && { hits: [secondHit] }),
                  ...(params.type === 'schema:BookSeries' && { hits: [seriesHit] }),
                  ...(checkedBook ? { bookDisclosureChecked: true } : {}),
                  ...(delayBookPresentation && {
                    hits: (params.cursor ? [secondHit] : discoveryExample.hits)
                      .filter(({ key }) => key.kind === 'schema:Book')
                      .map((hit) => ({
                        ...hit,
                        matchEvidence: {
                          state: 'current',
                          source: { id: hit.key.id, revision: 7 },
                          query: '1'.repeat(64),
                          reasons: [
                            { field: 'title', language: 'en', text: 'Mira’s Atlas', spans: [{ start: 0, end: 4 }] },
                          ],
                        } satisfies MatchEvidence,
                      })),
                  }),
                  ...(asOf === undefined ? {} : { as_of: asOf, freshness: { state: 'current' } }),
                  next: emptyBook || params.cursor ? null : nativeNext,
                  ...(emptyBook && {
                    hits: [],
                    ...(!presentation.bookFamilyRecovery && {
                      emptyRecovery: {
                        status: 'ready',
                        alternatives: [{ label: 'Suggested title', query: 'Suggested title' }],
                        actions: [{ kind: 'edit-query' }],
                      },
                    }),
                  }),
                },
                error: status === 409 ? { code: 'search_restart_required' } : undefined,
              }),
              signal,
            );
            const display: BookSearchPresentation | undefined = outcome.bookDisclosureChecked
              ? {
                  facetsAvailable: true,
                  yearProperties: [],
                  refinement: {
                    key: 'book-refinement',
                    properties: [
                      {
                        property: 'schema:keywords',
                        mode: 'values',
                        datatype: 'wikibase-item',
                        labels: { en: 'Tags' },
                        units: [],
                      },
                    ],
                    deferred: [{ property: 'schema:keywords', size: 10 }],
                  },
                }
              : undefined;
            resolve({
              ...searchUnavailablePage(params),
              ...outcome,
              ...(display
                ? {
                    refinementApplicability: { type: 'all', statement: 'all' },
                    ...(delayBookPresentation
                      ? {
                          bookPresentation: new Promise<BookSearchPresentation>((complete) =>
                            presentations.push(() => complete(display)),
                          ),
                        }
                      : display),
                  }
                : {}),
            });
          } catch (error) {
            reject(error);
          }
        },
      }),
    ),
});
mock.module('../src/search/search-query-options', () => ({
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
  searchQueryOptions,
  readSearchResults: (
    locale: string,
    params: SearchLoaderDeps,
    reader: string | undefined,
    _client: unknown,
    signal: AbortSignal,
    presentation: { bookFamilyRecovery?: true },
  ) => searchQueryOptions(locale, params, reader, undefined, presentation).queryFn({ signal }),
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
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  scrollTo: window.scrollTo,
  IS_REACT_ACT_ENVIRONMENT: true,
});
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider, notifyManager } = await import('@tanstack/react-query');
const { createBrowserHistory, createRootRouteWithContext, createRoute, createRouter, Outlet, RouterProvider } =
  await import('@tanstack/react-router');
// Bun skips Start's client transform. The server session is unknown and cannot own a Search return.
const start = await import('@tanstack/react-start');
mock.module('@tanstack/react-start', () => ({ ...start, createIsomorphicFn }));
const { discoverySearchHref, searchLoaderDeps } = await import('../src/search/search-params');
const presenters = await import('../src/search/search');
const { SearchPage } = presenters;
let resultViewGate: ReturnType<typeof Promise.withResolvers<void>> | undefined;
mock.module('../src/search/search', () => ({
  ...presenters,
  SearchPage(props: Parameters<typeof SearchPage>[0]) {
    if (resultViewGate) throw resultViewGate.promise;
    return <SearchPage {...props} />;
  },
}));
const { SearchVisit } = await import('../src/search/search-visit');
const { sessionQuery } = await import('../src/session/query');
const { deLocalizeUrl, localizeUrl, setLocale } = await import('../src/paraglide/runtime.js');
notifyManager.setScheduler((callback) => callback());
const host = document.createElement('main');
host.id = 'main-content';
host.tabIndex = -1;
document.body.append(host);
let root: ReturnType<typeof createRoot> | undefined;
let client: InstanceType<typeof QueryClient>;
let router: ReturnType<typeof createRouter>;
let navigation: Promise<void> | undefined;

function appended() {
  return host.querySelector<HTMLAnchorElement>(`a[data-slot="list-row-link"][href*="${secondHit.key.id}"]`)!;
}
function link(action: string) {
  return host.querySelector<HTMLAnchorElement>(`[data-window-action="${action}"]`)!;
}
async function finish(status = 200, asOf?: string) {
  await act(async () => {
    reads.at(-1)!.finish(status, asOf);
    await navigation;
    navigation = undefined;
  });
}
async function click(action: string) {
  const anchor = link(action);
  anchor.focus();
  await act(async () => anchor.click());
}
async function show(
  search = '/en/search?q=Mira',
  onWindowReplace?: () => void,
  overview?: { pendingMinMs?: number | undefined; read?: (id: string) => Promise<string>; component?: ComponentType },
) {
  reads.length = 0;
  window.history.replaceState({}, '', search);
  setLocale('en', { reload: false });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(sessionQuery.queryKey, { state: 'signed-out', subject: null, csrfToken: null });
  const parent = createRootRouteWithContext<{ queryClient: QueryClient }>()({ component: Outlet });
  const home = createRoute({
    getParentRoute: () => parent,
    path: '/en',
    component: () => null,
  });
  const results = createRoute({
    getParentRoute: () => parent,
    path: '/en/search',
    component: () => (
      <Suspense fallback={<p role="status">Loading search results</p>}>
        <SearchVisit />
      </Suspense>
    ),
  });
  const destination = createRoute({
    getParentRoute: () => parent,
    path: '/subjects/$id/$slug',
    ...(overview?.pendingMinMs === undefined ? {} : { pendingMinMs: overview.pendingMinMs }),
    ...(overview?.read ? { pendingComponent: () => <p role="status">Loading the Book overview</p> } : {}),
    loader: ({ params }) => overview?.read?.(params.id),
    component:
      overview?.component ??
      (() => {
        const { id } = destination.useParams();
        const title = destination.useLoaderData();
        return <p>{title ?? `Native subject ${id}`}</p>;
      }),
  });
  router = createRouter({
    routeTree: parent.addChildren([home, results, destination]),
    context: { queryClient: client },
    history: createBrowserHistory({ window: window as unknown as globalThis.Window }),
    parseSearch,
    stringifySearch,
    rewrite: {
      input: ({ url }) => (url.pathname.startsWith('/en/subjects/') ? deLocalizeUrl(url) : url),
      output: ({ url }) => (url.pathname.startsWith('/subjects/') ? localizeUrl(url) : url),
    },
    defaultPendingMs: 0,
    defaultPendingMinMs: overview?.read ? 500 : 0,
    defaultViewTransition: false,
  });
  if (onWindowReplace)
    router.history.subscribe(({ action, location }) => {
      if (action.type === 'REPLACE' && location.state[SEARCH_WINDOW_STATE]) onWindowReplace();
    });
  const navigate = router.navigate.bind(router);
  router.navigate = (options) => {
    navigation = navigate(options);
    return navigation;
  };
  await router.load();
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  );
  if (search !== '/en') await finish();
}
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  client?.clear();
  host.replaceChildren();
  nativeNext = 'native-next';
  checkedBook = false;
  emptyBook = false;
  delayBookPresentation = false;
  resultViewGate = undefined;
  presentations.length = 0;
  facetReads.length = 0;
});

test('Home starts one current filtered Book search while the results view is loading', async () => {
  checkedBook = true;
  delayBookPresentation = true;
  await show('/en');
  const gate = Promise.withResolvers<void>();
  resultViewGate = gate;
  const params = new URLSearchParams({
    q: 'Atlas',
    type: 'schema:Book',
    'f.schema:keywords': bookTag,
    'r.schema:wordCount': JSON.stringify({ unit: '1', gte: 90_000 }),
  });
  const submit = () =>
    act(async () => {
      await router.navigate({ href: searchPageHref('en', params) });
    });
  try {
    await submit();
    expect(host.querySelector('[role="status"]')).not.toBeNull();
    expect(reads).toHaveLength(1);
    const replaced = reads[0]!;
    expect(replaced.params.query).toBe('Atlas');
    params.set('q', 'Harbor');
    await submit();
    expect(replaced.signal?.aborted).toBe(true);
    expect(reads).toHaveLength(2);
    const dismissed = reads[1]!;
    await act(async () => {
      await router.navigate({ href: '/en' });
    });
    expect(dismissed.signal?.aborted).toBe(true);
    await act(async () => {
      replaced.finish();
      dismissed.finish();
    });
    expect(host.querySelector('[data-search-results]')).toBeNull();

    params.set('q', 'Mira');
    await submit();
    expect(reads).toHaveLength(3);
    expect(reads[2]!.params).toMatchObject({
      query: 'Mira',
      type: 'schema:Book',
      facets: { 'schema:keywords': [bookTag] },
      ranges: { 'schema:wordCount': { unit: '1', gte: 90_000 } },
    });
    await finish();
    expect(host.querySelector('[data-search-results]')).toBeNull();
  } finally {
    resultViewGate = undefined;
    await act(async () => gate.resolve());
  }
  expect(reads).toHaveLength(3);
  const result = host.querySelector('[data-search-results]')!;
  const book = discoveryExample.hits.find(({ key }) => key.kind === 'schema:Book')!;
  expect(result.querySelector(`a[data-slot="list-row-link"][href*="${book.key.id}"]`)).not.toBeNull();
  expect(result.querySelector('mark')?.textContent).toBe('Mira');
  expect(link('next')).not.toBeNull();
  await click('next');
  expect(reads[3]!.params.cursor).toBe('native-next');
  await finish();
  const detail = appended();
  expect(document.activeElement).toBe(detail);
  await act(async () => detail.click());
  expect(host.textContent).toContain(`Native subject ${secondHit.key.id}`);
  await act(async () => {
    router.history.back();
    await window.happyDOM.whenAsyncComplete();
  });
  expect(reads).toHaveLength(5);
  expect(reads[4]!.params.cursor).toBe('native-next');
  expect(host.querySelector('a[data-slot="list-row-link"]')).toBeNull();
  await finish();
  expect(appended()).not.toBeNull();
});

test('a ready Book overview replaces its loading state as soon as a ranked result opens', async () => {
  const { Route: overview } = await import('../src/routes/subjects/$id_.$slug');
  const book = discoveryExample.hits.find(({ key }) => key.kind === 'schema:Book')!;
  const visibleTitle = `Readable Book ${book.key.id}`;
  const reading = Promise.withResolvers<string>();
  const read = mock((_id: string) => reading.promise);
  const params = new URLSearchParams({
    q: 'Mira',
    type: 'schema:Book',
    'f.schema:keywords': bookTag,
    'r.schema:wordCount': JSON.stringify({ unit: '1', gte: 90_000 }),
  });
  checkedBook = true;
  await show(searchPageHref('en', params), undefined, { pendingMinMs: overview.options.pendingMinMs, read });
  const detail = host.querySelector<HTMLAnchorElement>(`a[data-slot="list-row-link"][href*="${book.key.id}"]`);
  expect(detail).not.toBeNull();
  expect(read).not.toHaveBeenCalled();

  const now = Date.now();
  const clock = Date.now;
  Date.now = () => now;
  try {
    await act(async () => detail!.click());
    expect(read.mock.calls).toEqual([[book.key.id]]);
    expect(host.querySelector('[role="status"]')?.textContent).toBe('Loading the Book overview');

    await act(async () => reading.resolve(visibleTitle));
    expect(host.textContent).toContain(visibleTitle);
  } finally {
    Date.now = clock;
    await act(async () => {
      reading.resolve(visibleTitle);
      await navigation;
      navigation = undefined;
    });
  }
  expect(read.mock.calls).toEqual([[book.key.id]]);
});

test('the checked Book search page links the exact hit and pages before Definitions settles', async () => {
  checkedBook = true;
  delayBookPresentation = true;
  const params = new URLSearchParams({
    q: 'Mira',
    type: 'schema:Book',
    'f.schema:keywords': bookTag,
    'r.schema:wordCount': JSON.stringify({ unit: '1', gte: 90_000 }),
  });
  await show(searchPageHref('en', params));
  const result = host.querySelector('[data-search-results]')!;
  const book = discoveryExample.hits.find(({ key }) => key.kind === 'schema:Book')!;
  expect(result.querySelector(`a[data-slot="list-row-link"][href*="${book.key.id}"]`)).not.toBeNull();
  expect(result.querySelector('mark')?.textContent).toBe('Mira');
  expect(link('next')).not.toBeNull();
  expect(presentations).toHaveLength(1);
  expect(facetReads).toHaveLength(0);

  await click('next');
  await finish();
  expect(reads[1]!.params.cursor).toBe('native-next');
  expect(appended()).not.toBeNull();
  expect(presentations).toHaveLength(2);
  await act(async () => presentations[0]!());
  expect(facetReads).toHaveLength(0);
  await act(async () => presentations[1]!());
  expect(facetReads).toHaveLength(1);
  expect(reads).toHaveLength(2);
  await act(async () => facetReads[0]!.finish({ status: 'refused', httpStatus: 403, code: 'forbidden' }));
  expect(host.querySelector(`[data-search-results] a[href*="${book.key.id}"]`)).toBeNull();
});

afterAll(() => {
  window.happyDOM.abort();
  restoreDomGlobals();
  mock.restore();
});

test('persisting a ready Search window keeps the browser entry without notifying the router', async () => {
  let replacements = 0;
  await show('/en/search?q=Mira&type=schema%3ABook', () => replacements++);
  expect(window.history.state?.[SEARCH_WINDOW_STATE]).toMatchObject({
    history: { windows: [{ cursor: null, number: 1 }] },
  });
  expect(replacements).toBe(0);
  expect(reads).toHaveLength(1);
});

test('Back to a refreshed filtered Book page restores the row, its viewport position and the previous window', async () => {
  const tag = '01a1a000-0000-7000-8000-000000000821';
  const range = { unit: '1', gte: 90_000, lte: 110_000 };
  const address = new URLSearchParams({
    q: 'Mira',
    type: 'schema:Book',
    'f.schema:keywords': tag,
    'r.schema:wordCount': JSON.stringify(range),
  });
  await show(searchPageHref('en', address));
  const search = {
    query: 'Mira',
    type: 'schema:Book',
    facets: { 'schema:keywords': [tag] },
    ranges: { 'schema:wordCount': range },
  };
  expect(reads[0]!.params).toMatchObject(search);
  await click('next');
  expect(reads[1]!.params).toMatchObject({ ...search, cursor: 'native-next' });
  await finish(200, '2026-11-07T00:00:00Z');
  expect(host.querySelectorAll('[data-search-batch]')).toHaveLength(2);
  expect(router.state.location.search.cursor).toBeUndefined();
  const detail = appended();
  expect(document.activeElement).toBe(detail);
  detail.focus();
  detail.getBoundingClientRect = () => ({ top: 160 }) as DOMRect;
  await act(async () => detail.click());
  expect(host.textContent).toContain(`Native subject ${secondHit.key.id}`);
  await act(async () => {
    router.history.back();
    await window.happyDOM.whenAsyncComplete();
  });
  expect(reads[2]!.params).toMatchObject({ ...search, cursor: 'native-next' });
  host.focus();
  const scroll = mock((_options?: ScrollToOptions | number) => undefined);
  const previous = window.scrollBy;
  window.scrollBy = scroll;
  try {
    await finish(200, '2026-11-07T00:00:01Z');
    expect(document.activeElement).toBe(appended());
    expect(scroll).toHaveBeenCalledWith({ top: -160, behavior: 'instant' });
  } finally {
    window.scrollBy = previous;
  }
  // Forward and Back select the same batch but do not transfer keyboard focus a second time.
  await act(async () => {
    router.history.forward();
    await window.happyDOM.whenAsyncComplete();
  });
  expect(host.textContent).toContain(`Native subject ${secondHit.key.id}`);
  await act(async () => {
    router.history.back();
    await window.happyDOM.whenAsyncComplete();
  });
  expect(reads[3]!.params).toMatchObject({ ...search, cursor: 'native-next' });
  host.focus();
  await finish();
  expect(appended()).not.toBeNull();
  expect(document.activeElement).toBe(host);

  // A facet change keeps the region mounted. Only Back to its exact entry can recover the prior trail.
  address.delete('f.schema:keywords');
  await act(async () => {
    await router.navigate({ href: searchPageHref('en', address) });
  });
  expect(reads[4]!.params.cursor).toBeUndefined();
  await finish();
  expect(link('previous')).toBeNull();
  expect(appended()).toBeNull();
  await act(async () => {
    router.history.back();
    await window.happyDOM.whenAsyncComplete();
  });
  expect(reads[5]!.params).toMatchObject({ ...search, cursor: 'native-next' });
  await finish();
  expect(appended()).not.toBeNull();
  expect(link('previous').href).not.toContain('cursor=');
  await click('previous');
  expect(reads[6]!.params).toMatchObject(search);
  expect(reads[6]!.params.cursor).toBeUndefined();
  nativeNext = 'renewed-next';
  await finish(200, '2026-11-07T00:00:02Z');
  expect(reads[7]!.params).toMatchObject({ ...search, cursor: 'renewed-next' });
  await finish();
  expect(host.querySelectorAll('[data-search-batch]')).toHaveLength(2);
  expect(reads).toHaveLength(8);
});

test('a Series membership reuses its browser entry so one Back restores the filtered Search title', async () => {
  const { useLocation } = await import('@tanstack/react-router');
  const { defaultReader } = await import('../src/subject/reader');
  const { SubjectLink } = await import('../src/features/pages/route-support');
  const { subjectVisitReturn } = await import('../src/features/pages/subject-visit-navigation');
  const { SeriesMembershipProvider } = await import('../src/features/pages/series-membership');
  const { LiterarySeriesPreview, useSeriesReturn } =
    await import('../src/features/catalogue/literary-reader/series-preview');
  const { work, context, definitions, digest, directions, related, windows } = series;
  const members = windows[0]!;
  const documentPlan = {
    root: { props: {} },
    content: [
      { type: 'SubjectHeader', props: { id: 'identity' } },
      {
        type: 'SubjectList',
        props: { id: members.node, title: { en: 'Works' }, property: members.property, limit: members.limit },
      },
    ],
  };
  const { nodes } = planReads(platformRegistry, documentPlan, { subject: work.id, context });
  const page: SubjectPageData = {
    subject: work.id,
    context,
    profile: 'fixture',
    template: { scope: 'type', key: work.type },
    document: documentPlan,
    catalogue: { type: work.type, state: 'released', definitions, digest, directions },
    reads: {
      [nodes.identity!]: { status: 200, body: { subject: work, related } },
      [nodes[members.node]!]: { status: 200, body: { links: members.rows, next: members.next } },
    },
  };
  function Overview() {
    const location = useLocation();
    const back = useSeriesReturn();
    if (location.pathname.includes(literaryIds.member)) {
      const via = subjectVisitReturn(new URLSearchParams(location.searchStr).get('via'), 'en');
      return (
        <a href={via} onClick={back}>
          Back to the series
        </a>
      );
    }
    return (
      <SeriesMembershipProvider page={page} locale="en" reader={defaultReader}>
        <LiterarySeriesPreview page={page} locale="en" reader={defaultReader} link={SubjectLink} />
      </SeriesMembershipProvider>
    );
  }
  const address = '/en/search?q=Harbour&type=schema%3ABookSeries&language=en';
  await show(address, undefined, { component: Overview });
  const entry = () => [router.state.location.publicHref, router.state.location.state.__TSR_key];
  const origin = entry();
  const result = () => host.querySelector<HTMLAnchorElement>(`a[data-slot="list-row-link"][href*="${work.id}"]`)!;
  result().focus();
  await act(async () => result().click());
  const opened = entry();
  const volume = host.querySelector<HTMLAnchorElement>(
    '[data-slot="literary-series-preview"] a[data-slot="cover-card-title"]',
  )!;
  const href = volume.getAttribute('href')!;
  expect(href).toContain(`/subjects/${literaryIds.member}/`);
  const via = new URL(volume.href).searchParams.get('via');
  expect(via).toContain('#literary-reader');

  async function activate(link: HTMLAnchorElement, ctrlKey = false) {
    // Observe after React. Suppress only happy-dom's document load, never navigate on behalf of a link.
    let handled: boolean | undefined;
    host.addEventListener(
      'click',
      (event) => {
        handled = event.defaultPrevented;
        event.preventDefault();
      },
      { once: true },
    );
    await act(async () => {
      link.dispatchEvent(
        new window.MouseEvent('click', {
          bubbles: true,
          cancelable: true,
          detail: 1,
          ctrlKey,
        }) as unknown as MouseEvent,
      );
      await window.happyDOM.whenAsyncComplete();
    });
    return handled;
  }
  expect(await activate(volume, true)).toBe(false);
  expect(entry()).toEqual(opened);
  expect(await activate(volume)).toBe(true);
  expect(router.state.location.publicHref).toBe(href);
  expect(reads).toHaveLength(1);
  const back = host.querySelector<HTMLAnchorElement>('a')!;
  expect(back.getAttribute('href')).toBe(via);
  expect(await activate(back, true)).toBe(false);
  expect(await activate(back)).toBe(true);
  expect(entry()).toEqual(opened);
  await act(async () => {
    router.history.back();
    await window.happyDOM.whenAsyncComplete();
  });
  expect(entry()).toEqual(origin);
  expect(reads).toHaveLength(2);
  await finish();
  expect(document.activeElement).toBe(result());

  // Opening the same public URL from Search has a previous entry but no paired Series.
  await act(async () => {
    await router.navigate({ href });
  });
  const direct = host.querySelector<HTMLAnchorElement>('a')!;
  expect(direct.getAttribute('href')).toBe(via);
  expect(await activate(direct)).toBe(false);
  expect(router.state.location.publicHref).toBe(href);
});

test.each([undefined, crypto.randomUUID()])(
  'forward, return and native open/back re-read one address (rating basis %s)',
  async (ratingPopulation) => {
    const address = new URLSearchParams({ q: 'Mira', type: 'schema:Book', sort: 'rating' });
    address.append('language', 'ja');
    address.append('language', 'en');
    if (ratingPopulation) address.set('ratingPopulation', ratingPopulation);
    await show(searchPageHref('en', address));
    const expectedCriteria = {
      query: 'Mira',
      type: 'schema:Book',
      sort: 'rating',
      languages: ['ja', 'en'],
      ...(ratingPopulation === undefined ? {} : { ratingPopulation }),
    };
    expect(reads).toHaveLength(1);
    expect(reads[0]!.params).toMatchObject(expectedCriteria);
    expect(reads[0]!.params.ratingPopulation).toBe(ratingPopulation);
    const first = host.querySelector('[data-search-hit]');
    const origin = router.state.location;
    await click('next');
    expect(reads).toHaveLength(2);
    expect(reads[1]!.params).toMatchObject({ ...expectedCriteria, cursor: 'native-next' });
    await finish();
    expect(document.activeElement).toBe(appended());
    expect(host.querySelector('[data-search-hit]')).toBe(first);
    expect(router.state.location).toBe(origin);
    const subject = host.querySelector<HTMLAnchorElement>('a[data-slot="list-row-link"][href*="/subjects/"]')!;
    subject.focus();
    await act(async () => subject.click());
    expect(host.textContent).toContain('Native subject');
    await act(async () => {
      router.history.back();
      await window.happyDOM.whenAsyncComplete();
    });
    expect(reads).toHaveLength(3);
    expect(reads.at(-1)!.params.cursor).toBeUndefined();
    expect(reads.at(-1)!.params).toMatchObject(expectedCriteria);
    expect(host.textContent).not.toContain('Mira Reading Room');
    host.focus();
    document.dispatchEvent(new window.Event('wheel'));
    await finish();
    expect(document.activeElement).toBe(host);
    expect(host.textContent).toContain('Mira Reading Room');
    expect(appended()).toBeNull();
  },
);

test('restart is explicit, duplicate activation is bounded and reader replacement retires pending focus', async () => {
  await show();
  await click('next');
  link('next')?.click();
  expect(reads).toHaveLength(2);
  await finish(503);
  expect(reads).toHaveLength(2);
  expect(host.textContent).toContain('Mira Reading Room');
  const retry = host.querySelector<HTMLButtonElement>('[data-search-recovery="unavailable"] button')!;
  expect(document.activeElement).toBe(retry);
  await act(async () => retry.click());
  expect(reads[2]!.params).toEqual(reads[1]!.params);
  await finish(409);
  expect(reads).toHaveLength(3);
  expect(host.querySelector('[data-search-recovery="restart"]')).not.toBeNull();
  expect(host.textContent).not.toContain('Mira Reading Room');
  expect(link('first').href).not.toContain('cursor=');
  await click('first');
  await finish();
  await click('next');
  await act(async () => {
    client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'replacement', csrfToken: 'new' });
  });
  await finish();
  expect(document.activeElement).not.toBe(host.querySelector('[data-search-results]'));
});

test('the Book search page cancels replaced and abandoned searches and respects moved focus', async () => {
  const params = new URLSearchParams({
    q: 'Mira',
    type: 'schema:Book',
    'f.schema:keywords': '01a1a000-0000-7000-8000-000000000821',
    'r.schema:wordCount': JSON.stringify({ unit: '1', gte: 90_000 }),
  });
  await show(searchPageHref('en', params));
  await click('next');
  const abandoned = reads.at(-1)!;
  expect(abandoned.params.cursor).toBe('native-next');
  expect(abandoned.bookFamilyRecovery).toBeUndefined();
  params.set('q', 'Atlas');
  await act(async () => {
    await router.navigate({ href: searchPageHref('en', params) });
  });
  const replacement = reads.at(-1)!;
  expect(replacement.params.query).toBe('Atlas');
  expect(abandoned.signal?.aborted).toBe(true);
  await act(async () => {
    abandoned.finish();
  });
  expect(appended()).toBeNull();
  await finish();
  expect(router.state.location.publicHref).toContain('q=Atlas');
  expect(link('previous')).toBeNull();
  await click('next');
  const outside = document.createElement('button');
  document.body.append(outside);
  outside.focus();
  await finish();
  expect(document.activeElement).toBe(outside);
  outside.remove();

  params.set('q', 'Harbor');
  await act(async () => {
    await router.navigate({ href: searchPageHref('en', params) });
  });
  await finish();
  await click('next');
  const closing = reads.at(-1)!;
  expect(closing.params).toMatchObject({ query: 'Harbor', cursor: 'native-next' });
  await act(async () => {
    await router.navigate({ href: '/en' });
  });
  expect(closing.signal?.aborted).toBe(true);
  await act(async () => {
    closing.finish();
  });
  expect(host.querySelector('[data-search-results]')).toBeNull();
});

test('the empty Book search page only delegates recovery when its encoded family link fits', async () => {
  emptyBook = true;
  const params = new URLSearchParams({
    q: '海風航誌',
    type: 'schema:Book',
    language: 'zh-Hant',
    'f.schema:keywords': bookTag,
    'r.schema:wordCount': JSON.stringify({ unit: '1', gte: 90_000 }),
  });
  const original = searchLoaderDeps(parseSearch('?' + params));
  // Exercise the encoded Web address ceiling with a synthetic facet value, independent of native admission.
  const page = (padding: number) => ({
    ...original,
    facets: { 'schema:keywords': [bookTag + 'a'.repeat(padding)] },
  });
  const family = (state: SearchLoaderDeps) => ({
    ...state,
    type: undefined,
    facets: { ...state.facets, type: [...BOOK_CATALOGUE_TYPES] },
  });
  const padding = SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT - discoverySearchHref('en', family(original)).length;
  const exact = page(padding);
  const linkAtLimit = discoverySearchHref('en', family(exact));
  expect(linkAtLimit.length).toBe(SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT);
  const tooLong = page(padding + 1);
  const over = discoverySearchHref('en', tooLong);
  expect(over.length).toBeLessThanOrEqual(SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT);
  expect(discoverySearchHref('en', family(tooLong)).length).toBe(SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT + 1);

  await show(discoverySearchHref('en', exact));
  expect(reads).toHaveLength(1);
  expect(reads[0]).toMatchObject({ params: exact, bookFamilyRecovery: true });
  const link = [...host.querySelectorAll('a')].find((anchor) => anchor.getAttribute('href') === linkAtLimit);
  expect(link).toBeDefined();
  expect(searchLoaderDeps(parseSearch(new URL(link!.href).search))).toEqual(family(exact));
  expect(host.textContent).not.toContain('Suggested title');
  const spelling = [...host.querySelectorAll('button')].find((button) => button.textContent === 'Check spelling');
  await act(async () => spelling!.click());
  expect(reads[1]!.params).toEqual(exact);
  expect(reads[1]!.bookFamilyRecovery).toBeUndefined();
  await finish();
  expect(host.textContent).toContain('Suggested title');

  await act(async () => {
    await router.navigate({ href: over });
  });
  expect(reads).toHaveLength(3);
  expect(reads[2]!.params).toEqual(tooLong);
  expect(reads[2]!.bookFamilyRecovery).toBeUndefined();
  await finish();
  expect(host.textContent).toContain('Suggested title');
});

test('checked Book results can page while options load and only current authority refusals retire their window', async () => {
  checkedBook = true;
  const params = new URLSearchParams({
    q: 'Mira',
    type: 'schema:Book',
    'f.schema:keywords': bookTag,
    'r.schema:wordCount': JSON.stringify({ unit: '1', gte: 90_000 }),
  });
  await show(searchPageHref('en', params));
  expect(Boolean(link('next'))).toBe(true);
  expect(facetReads).toHaveLength(1);
  expect(facetReads[0]!.data).toMatchObject({
    query: 'Mira',
    conditions: { facetValues: { 'schema:keywords': [bookTag] } },
    facets: [{ property: 'schema:keywords', size: 10 }],
  });
  await act(async () =>
    facetReads[0]!.finish({
      status: 'ready',
      page: {
        as_of: discoveryExample.as_of,
        facets: [
          { property: 'schema:keywords', next: null, values: [{ value: bookTag, labels: { en: 'Sea stories' } }] },
        ],
      },
    }),
  );
  expect(host.textContent).toContain('Sea stories');

  await click('next');
  await finish();
  expect(appended()).not.toBeNull();
  await act(async () => facetReads[1]!.finish({ status: 'restart', httpStatus: 409, code: 'search_restart_required' }));
  expect(appended()).not.toBeNull();
  expect(host.querySelector('[data-search-results]')?.textContent).toContain('Mira Reading Room');
  await act(async () => host.querySelector<HTMLButtonElement>('#search-filter-entry')!.click());
  const retry = Array.from(document.querySelectorAll<HTMLButtonElement>('#desktop-filter-form button')).find(
    (button) => button.textContent?.trim() === 'Try again',
  );
  const requests = reads.length;
  expect(Boolean(retry)).toBe(true);
  await act(async () => retry!.click());
  expect(facetReads.at(-1)!.data.facets).toEqual([{ property: 'schema:keywords', size: 10 }]);
  expect(reads).toHaveLength(requests);
  await act(async () =>
    facetReads.at(-1)!.finish({
      status: 'ready',
      page: {
        as_of: discoveryExample.as_of,
        facets: [
          { property: 'schema:keywords', next: null, values: [{ value: bookTag, labels: { en: 'Sea stories' } }] },
        ],
      },
    }),
  );
  expect(host.textContent).toContain('Sea stories');

  params.set('q', 'Atlas');
  await act(async () => {
    await router.navigate({ href: searchPageHref('en', params) });
  });
  await finish();
  expect(link('next')).not.toBeNull();
  const retired = facetReads.at(-1)!;
  await click('next');
  await finish();
  expect(retired.signal.aborted).toBe(true);
  await act(async () => retired.finish({ status: 'refused', httpStatus: 403, code: 'forbidden' }));
  expect(appended()).not.toBeNull();
  expect(host.querySelector('[data-search-results]')?.textContent).toContain('Mira Reading Room');
  await act(async () => facetReads.at(-1)!.finish({ status: 'refused', httpStatus: 403, code: 'forbidden' }));
  expect(host.querySelector('[data-search-results]')?.textContent).not.toContain('Mira Reading Room');
});
