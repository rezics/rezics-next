import { afterAll, afterEach, expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { act, Suspense } from 'react';
import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import type { SearchPageData } from '../src/search/search';
import type { BookSearchPresentation } from '../src/search/search-query-contract';
import type { MatchEvidence } from '../src/search/match-evidence';
import type { SearchLoaderDeps } from '../src/search/search-params';
import { SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT } from '../src/search/search-input/intake';
import { parseSearch, stringifySearch } from '../src/router-search';
import { searchOverlayAt, searchOverlayHref, searchOverlayHrefForState } from '../src/search/search-overlay-address';
import { searchSessionLifetime } from '../src/search/scoped-search-lifetime';
import { SEARCH_WINDOW_STATE } from '../src/search/search-window/history';
import { discoveryExample } from '../src/kernel/fake/search-discovery';
import { readSearchOutcome, searchPageForRecovery, searchUnavailablePage } from '../src/search/search-recovery';
import { discoveryRequest } from '../src/search/search-request';
import type { FacetState, RequestedFacet } from '../src/search/refinement/request';

let checkedBook = false;
let emptyBook = false;
let delayBookPresentation = false;
const presentations: (() => void)[] = [];
const bookTag = '01a1a000-0000-7000-8000-000000000821';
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
  searchQueryOptions: (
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
                    ...(checkedBook ? { bookDisclosureChecked: true } : {}),
                    ...(delayBookPresentation && {
                      hits: discoveryExample.hits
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
                    next: emptyBook || params.cursor ? null : 'native-next',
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
  }),
}));

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://search.test/en/search?q=Mira' });
window.scrollTo = () => undefined;
const globals = {
  window,
  document: window.document,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  Node: window.Node,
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
const {
  createBrowserHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useLocation,
} = await import('@tanstack/react-router');
const { useSearchQuery } = await import('../src/search/use-search-query');
const { searchQueryOptions } = await import('../src/search/search-query-options');
const { searchLoaderDeps, searchParams } = await import('../src/search/search-params');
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
const { SearchOverlay } = await import('../src/search/search-overlay');
const { sessionQuery } = await import('../src/session/query');
const { deLocalizeUrl, localizeUrl, setLocale } = await import('../src/paraglide/runtime.js');
notifyManager.setScheduler((callback) => callback());
const host = document.createElement('main');
document.body.append(host);
let root: ReturnType<typeof createRoot> | undefined;
let client: InstanceType<typeof QueryClient>;
let router: ReturnType<typeof createRouter>;
let navigation: Promise<void> | undefined;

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
  overview?: { pendingMinMs: number | undefined; read: (id: string) => Promise<string> },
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
    component: () => {
      const address = searchOverlayAt(useLocation().publicHref);
      return address ? (
        <Suspense fallback={<p role="status">Loading search results</p>}>
          <SearchOverlay address={address} />
        </Suspense>
      ) : null;
    },
  });
  const route = createRoute({
    getParentRoute: () => parent,
    path: '/en/search',
    validateSearch: searchParams,
    loaderDeps: ({ search }) => searchLoaderDeps(search),
    loader: ({ deps }) => client.fetchQuery(searchQueryOptions('en', deps)),
    component: () => {
      const params = route.useLoaderDeps();
      const { data } = useSearchQuery('en', params);
      return <SearchPage query={params.query} cursor={params.cursor} locale="en" data={data} session="anonymous" />;
    },
  });
  const destination = createRoute({
    getParentRoute: () => parent,
    path: overview ? '/subjects/$id/$slug' : '/en/subjects/$id/$slug',
    ...(overview?.pendingMinMs === undefined ? {} : { pendingMinMs: overview.pendingMinMs }),
    ...(overview ? { pendingComponent: () => <p role="status">Loading the Book overview</p> } : {}),
    loader: ({ params }) => overview?.read(params.id),
    component: () => {
      const { id } = destination.useParams();
      const title = destination.useLoaderData();
      return <p>{title ?? `Native subject ${id}`}</p>;
    },
  });
  router = createRouter({
    routeTree: parent.addChildren([home, route, destination]),
    context: { queryClient: client },
    history: createBrowserHistory({ window: window as unknown as globalThis.Window }),
    parseSearch,
    stringifySearch,
    ...(overview && {
      rewrite: {
        input: ({ url }) => (url.pathname.startsWith('/en/subjects/') ? deLocalizeUrl(url) : url),
        output: ({ url }) => (url.pathname.startsWith('/subjects/') ? localizeUrl(url) : url),
      },
    }),
    defaultPendingMs: 0,
    defaultPendingMinMs: overview ? 500 : 0,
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
  const overlay = searchOverlayAt(search) !== undefined;
  const loading = router.load();
  if (window.location.pathname === '/en/search') {
    await act(async () => {
      await Promise.resolve();
    });
    await finish();
  }
  await loading;
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  );
  if (overlay) await finish();
}
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  client?.clear();
  host.replaceChildren();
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
      await router.navigate({ href: searchOverlayHref('/en', params, true) });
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
  const detail = host.querySelector<HTMLAnchorElement>(`a[data-slot="list-row-link"][href*="${book.key.id}"]`)!;
  await act(async () => {
    await router.navigate({ href: detail.getAttribute('href')! });
  });
  expect(host.textContent).toContain(`Native subject ${book.key.id}`);
  await act(async () => {
    router.history.back();
    await window.happyDOM.whenAsyncComplete();
  });
  expect(reads).toHaveLength(5);
  expect(reads[4]!.params.cursor).toBe('native-next');
  expect(host.querySelector('a[data-slot="list-row-link"]')).toBeNull();
  await finish();
  expect(host.querySelector(`a[data-slot="list-row-link"][href*="${book.key.id}"]`)).not.toBeNull();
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
  await show(searchOverlayHref('/en', params, true), undefined, { pendingMinMs: overview.options.pendingMinMs, read });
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

test('the checked Book overlay links the exact hit and pages before Definitions settles', async () => {
  checkedBook = true;
  delayBookPresentation = true;
  const params = new URLSearchParams({
    q: 'Mira',
    type: 'schema:Book',
    'f.schema:keywords': bookTag,
    'r.schema:wordCount': JSON.stringify({ unit: '1', gte: 90_000 }),
  });
  await show(searchOverlayHref('/en', params, true));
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
  expect(link('previous')).not.toBeNull();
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
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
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

test('a new publication timestamp preserves the previous page of a filtered Book search', async () => {
  const tag = '01a1a000-0000-7000-8000-000000000821';
  const range = { unit: '1', gte: 90_000, lte: 110_000 };
  const address = new URLSearchParams({
    q: 'Mira',
    type: 'schema:Book',
    'f.schema:keywords': tag,
    'r.schema:wordCount': JSON.stringify(range),
  });
  await show(`/en/search?${address}`);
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
  expect(host.querySelector('[data-search-window-current]')?.textContent).toContain('Window 2');
  expect(document.activeElement).toBe(host.querySelector('[data-search-results]'));
  const book = discoveryExample.hits.find(({ key }) => key.kind === 'schema:Book')!;
  const detail = host.querySelector<HTMLAnchorElement>(`a[data-slot="list-row-link"][href*="${book.key.id}"]`)!;
  await act(async () => {
    await router.navigate({ href: detail.getAttribute('href')! });
  });
  expect(host.textContent).toContain(`Native subject ${book.key.id}`);
  await act(async () => {
    router.history.back();
    await window.happyDOM.whenAsyncComplete();
  });
  expect(reads[2]!.params).toMatchObject({ ...search, cursor: 'native-next' });
  await finish(200, '2026-11-07T00:00:01Z');
  expect(host.querySelector('[data-search-window-current]')?.textContent).toContain('Window 2');
  await click('previous');
  expect(reads[3]!.params).toMatchObject(search);
  expect(reads[3]!.params.cursor).toBeUndefined();
  await finish(200, '2026-11-07T00:00:02Z');
  expect(host.querySelector('[data-search-window-current]')?.textContent).toContain('Window 1');
  expect(reads).toHaveLength(4);
});

test.each([undefined, crypto.randomUUID()])(
  'forward, return and native open/back re-read one address (rating basis %s)',
  async (ratingPopulation) => {
    const address = new URLSearchParams({ q: 'Mira', type: 'schema:Book', sort: 'rating' });
    address.append('language', 'ja');
    address.append('language', 'en');
    if (ratingPopulation) address.set('ratingPopulation', ratingPopulation);
    await show(`/en/search?${address}`);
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
    expect(host.textContent).toContain('Window 1');
    await click('next');
    expect(reads).toHaveLength(2);
    expect(reads[1]!.params).toMatchObject(expectedCriteria);
    await finish();
    expect(host.textContent).toContain('Window 2');
    expect(document.activeElement).toBe(host.querySelector('[data-search-results]'));
    await click('previous');
    await finish();
    expect(reads).toHaveLength(3);
    expect(reads.at(-1)!.params.cursor).toBeUndefined();
    expect(reads.at(-1)!.params).toMatchObject(expectedCriteria);
    expect(host.textContent).toContain('Window 1');
    expect(host.querySelector('[data-search-window-current]')!.textContent).toContain('Mira');
    const subject = host.querySelector<HTMLAnchorElement>('a[href*="/subjects/"]')!;
    await act(async () => {
      await router.navigate({ href: subject.getAttribute('href')! });
    });
    expect(host.textContent).toContain('Native subject');
    await act(async () => {
      router.history.back();
      await window.happyDOM.whenAsyncComplete();
    });
    expect(reads).toHaveLength(4);
    expect(reads.at(-1)!.params).toMatchObject(expectedCriteria);
    expect(host.textContent).not.toContain('Mira Reading Room');
    await finish();
    expect(host.textContent).toContain('Mira Reading Room');
    expect(host.textContent).toContain('Window 1');
  },
);

test('restart is explicit, duplicate activation is bounded and reader replacement retires pending focus', async () => {
  await show();
  await click('next');
  link('next')?.click();
  expect(reads).toHaveLength(2);
  await finish(503);
  expect(reads).toHaveLength(2);
  expect(host.textContent).not.toContain('Mira Reading Room');
  expect(link('previous').href).not.toContain('cursor=');
  await click('previous');
  await finish();
  await click('next');
  await finish(409);
  expect(reads).toHaveLength(4);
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

test('the Book overlay cancels replaced and closed searches and respects moved focus', async () => {
  const params = new URLSearchParams({
    q: 'Mira',
    type: 'schema:Book',
    'f.schema:keywords': '01a1a000-0000-7000-8000-000000000821',
    'r.schema:wordCount': JSON.stringify({ unit: '1', gte: 90_000 }),
  });
  await show(searchOverlayHref('/en', params));
  await click('next');
  const abandoned = reads.at(-1)!;
  expect(abandoned.params.cursor).toBe('native-next');
  expect(abandoned.bookFamilyRecovery).toBeUndefined();
  params.set('q', 'Atlas');
  await act(async () => {
    await router.navigate({ href: searchOverlayHref('/en', params) });
  });
  const replacement = reads.at(-1)!;
  expect(replacement.params.query).toBe('Atlas');
  expect(abandoned.signal?.aborted).toBe(true);
  await act(async () => {
    abandoned.finish();
  });
  expect(host.textContent).not.toContain('Mira Reading Room');
  await finish();
  expect(host.querySelector('[data-search-window-current]')!.textContent).toContain('Atlas');
  expect(link('previous')).toBeNull();
  await click('next');
  const outside = document.createElement('button');
  document.body.append(outside);
  outside.focus();
  await finish();
  expect(document.activeElement).toBe(outside);
  outside.remove();

  await click('previous');
  const closing = reads.at(-1)!;
  expect(closing.params).toMatchObject({ query: 'Atlas', cursor: undefined });
  await act(async () => {
    await router.navigate({ href: '/en' });
  });
  expect(closing.signal?.aborted).toBe(true);
  await act(async () => {
    closing.finish();
  });
  expect(host.querySelector('[data-search-results]')).toBeNull();
});

test('the mounted empty Book overlay only delegates recovery when its encoded family link fits', async () => {
  emptyBook = true;
  const params = new URLSearchParams({
    q: '海風航誌',
    type: 'schema:Book',
    language: 'zh-Hant',
    'f.schema:keywords': bookTag,
    'r.schema:wordCount': JSON.stringify({ unit: '1', gte: 90_000 }),
  });
  const original = searchLoaderDeps(parseSearch('?' + params));
  const broader = { ...original, type: undefined, facets: { ...original.facets, type: [...BOOK_CATALOGUE_TYPES] } };
  const address = (length: number) => searchOverlayHref(`/en?host=${'a'.repeat(length)}`, params, false, 'shelf');
  const padding = SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT - searchOverlayHrefForState(address(0), broader).length;
  const exact = address(padding);
  const linkAtLimit = searchOverlayHrefForState(exact, broader);
  expect(linkAtLimit.length).toBe(SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT);
  const tooLong = address(padding + 1);
  expect(tooLong.length).toBeLessThanOrEqual(SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT);
  expect(searchOverlayHrefForState(tooLong, broader).length).toBe(SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT + 1);

  await show(exact);
  expect(reads).toHaveLength(1);
  expect(reads[0]).toMatchObject({ params: original, bookFamilyRecovery: true });
  const family = [...host.querySelectorAll('a')].find((anchor) => anchor.getAttribute('href') === linkAtLimit);
  expect(family).toBeDefined();
  const overlay = searchOverlayAt(family!.href)!;
  expect(overlay.zone).toBe('shelf');
  expect(searchLoaderDeps(parseSearch(overlay.search))).toEqual(broader);
  expect(host.textContent).not.toContain('Suggested title');

  await act(async () => {
    await router.navigate({ href: tooLong });
  });
  expect(reads).toHaveLength(2);
  expect(reads[1]!.params).toEqual(original);
  expect(reads[1]!.bookFamilyRecovery).toBeUndefined();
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
  await show(searchOverlayHref('/en', params, true));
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
  expect(link('previous')).not.toBeNull();
  await act(async () => facetReads[1]!.finish({ status: 'restart', httpStatus: 409, code: 'search_restart_required' }));
  expect(link('previous')).not.toBeNull();
  expect(host.querySelector('[data-search-results]')?.textContent).toContain('Mira Reading Room');
  const retry = Array.from(host.querySelectorAll<HTMLButtonElement>('#header-search-filter-form button')).find(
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

  await click('previous');
  await finish();
  expect(link('next')).not.toBeNull();
  const retired = facetReads.at(-1)!;
  await click('next');
  await finish();
  expect(retired.signal.aborted).toBe(true);
  await act(async () => retired.finish({ status: 'refused', httpStatus: 403, code: 'forbidden' }));
  expect(link('previous')).not.toBeNull();
  expect(host.querySelector('[data-search-results]')?.textContent).toContain('Mira Reading Room');
  await act(async () => facetReads.at(-1)!.finish({ status: 'refused', httpStatus: 403, code: 'forbidden' }));
  expect(host.querySelector('[data-search-results]')?.textContent).not.toContain('Mira Reading Room');
});
