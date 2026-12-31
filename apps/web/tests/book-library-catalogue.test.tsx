import { installDomGlobals } from './support/dom-globals.ts';
import { afterAll, afterEach, expect, mock, spyOn, test } from 'bun:test';
import { act, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createKernelClient } from '@rezics/client';
import userEvent from '@testing-library/user-event';
import * as start from '../.storybook/react-start';
import type { ReadBookIsbn } from '../src/books/catalogue/isbn-intake';
import { bookEditions } from '../src/kernel/fixtures/book-showcase';
import type { PersonalLibraryEntry, LibraryMutationResult } from '../src/library/shelf/entries-read';
import type { PersonalLibraryCurrentRead } from '../src/library/shelf/personal-library-server';
import type { SearchPageData } from '../src/search/search';
import { literaryGrainExample, literaryGrainRow } from '../src/stories/support/literary-reader-examples';
import type { SessionEnv } from '../src/session/client';
import { newCsrfToken } from '../src/session/csrf';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/books' });
const globals: Record<string, unknown> = {
  window,
  document: window.document,
  getComputedStyle: window.getComputedStyle.bind(window),
  scrollTo: window.scrollTo.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
};
for (const key of [
  'navigator',
  'HTMLElement',
  'Element',
  'Node',
  'Document',
  'DocumentFragment',
  'MutationObserver',
  'ResizeObserver',
  'sessionStorage',
])
  globals[key] = Reflect.get(window, key);
const restoreDomGlobals = installDomGlobals(globals);
// Install the browser before live application imports capture browser-only read eligibility.
const actualStart = await import('@tanstack/react-start');
const actualServer = await import('@tanstack/react-start/server');
mock.module('@tanstack/react-start', () => ({ ...actualStart, ...start }));
mock.module('@tanstack/react-start/server', () => ({ ...actualServer, ...start }));
const { createRoot } = await import('react-dom/client');
const {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterContextProvider,
  RouterProvider,
} = await import('@tanstack/react-router');
const { BookCataloguePage } = await import('../src/books/catalogue/page');
const { bookCatalogueTypes, readBookCatalogue } = await import('../src/books/catalogue/model');
const { deLocalizeUrl, getLocale, locales, localizeUrl, setLocale } = await import('../src/paraglide/runtime.js');
const { m } = await import('../src/paraglide/messages.js');
const { bindPreviewNavigation } = await import('../src/stories/support/preview-navigation');
const { discoverySearchHref, searchLoaderDeps } = await import('../src/search/search-params');
const { discoveryRequest } = await import('../src/search/search-request');
const { readSearchOutcome, searchUnavailablePage } = await import('../src/search/search-recovery');
const { SearchResultsRegion } = await import('../src/search/search-regions/results');
const { useSearchWindow } = await import('../src/search/search-window');
const { discoveryExample } = await import('../src/kernel/fake/search-discovery');
const { rememberSearchDestination, restoreSearchDestination } = await import('../src/search/search-destination-return');
const { LiteraryReaderEntry } = await import('../src/features/catalogue/literary-reader/entry');
const { shelfHref, validateShelfSearch } = await import('../src/library/shelf/shelf-params');
const { resolveShelfPresentation } = await import('../src/library/shelf/shelf-preferences');
const { requirePrivatePageAccess } = await import('../src/session/guard');
const { PersonalLibraryCurrent } = await import('../src/library/shelf/personal-library-current');
const server = await import('../src/library/shelf/personal-library-server');
const rows = await import('../src/library/shelf/shelf-rows');
const actions = await import('../src/library/shelf/entries-actions');
const { changePersonalLibraryEntry } = await import('../src/library/shelf/entries-read');
const { libraryContinueQuery } = await import('../src/library/continue/continue-read');
const { PageVisitBinding } = await import('../src/subject/page-visit-binding');
const { LibraryApplicationBoundary } = await import('../src/session/library-application');
const { viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
const { browserObservation } = await import('../src/reader/lifetime/index');

const host = document.createElement('main');
document.body.append(host);
let root = createRoot(host);
let client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
let router = createRouter({
  routeTree: createRootRoute(),
  history: createMemoryHistory({ initialEntries: ['/en/books'] }),
});
await router.load();
const tick = () => new Promise<void>((done) => setTimeout(done, 0));
async function render(children: ReactNode) {
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <RouterContextProvider router={router}>
          <LibraryApplicationBoundary>
            <PageVisitBinding>{children}</PageVisitBinding>
          </LibraryApplicationBoundary>
        </RouterContextProvider>
      </QueryClientProvider>,
    );
    await tick();
  });
}
const viewer = (subject: string) => ({ state: 'signed-in', subject, csrfToken: `csrf-${subject}` });
const readyChoices = bookCatalogueTypes.map((type) => ({ type, state: 'ready' as const, label: type, language: 'en' }));
function Results({ data }: { data: SearchPageData }) {
  const state = data.queryState!;
  const visit = useSearchWindow({
    cursor: state.cursor,
    href: (cursor) => discoverySearchHref('ja', { ...state, cursor }),
    locale: 'ja',
    session: null,
    ready: data.recovery?.status === 'ready',
    settled: data.recovery?.status !== 'loading',
    recoverable: data.recovery?.status === 'unavailable',
  });
  return (
    <SearchResultsRegion
      query={state.query}
      locale="ja"
      selectedFacets={state.facets}
      data={data}
      windowNavigation={visit}
    />
  );
}
const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  root = createRoot(host);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  window.sessionStorage.clear();
});
afterAll(async () => {
  await act(async () => root.unmount());
  client.clear();
  await window.happyDOM.close();
  mock.restore();
  restoreDomGlobals();
});

test('Books withholds global frames for an authored or unavailable Zone', async () => {
  const { loadBookCatalogue } = await import('../src/books/catalogue/server');
  const zones = await import('../src/zones/directory/read.server');
  const frames = await import('../src/features/catalogue/type-frame');
  const resolve = spyOn(zones, 'resolveSiteZone');
  const read = spyOn(frames, 'readDirectoryFrame').mockResolvedValue({ ok: false, reason: 'missing' });
  try {
    for (const host of [{ kind: 'zone', id: id(1) }, { kind: 'unavailable' }] as const) {
      resolve.mockResolvedValue(host);
      expect(await loadBookCatalogue()).toEqual({ host, catalogue: null });
    }
    expect(resolve.mock.calls.map(([key]) => key)).toEqual(['books', 'books']);
    expect(read).not.toHaveBeenCalled();
  } finally {
    resolve.mockRestore();
    read.mockRestore();
  }
});

test('entry resolves exactly three released Types, preserves partial metadata and offers no missing destinations', async () => {
  const reads: string[] = [];
  const data = await readBookCatalogue('ja', async (type, locale) => {
    reads.push(`${locale}:${type}`);
    return type === 'schema:Book'
      ? { ok: true, frame: { typeId: type, label: '港', language: 'ja' } }
      : { ok: false, reason: type === 'schema:BookSeries' ? 'missing' : 'unavailable' };
  });
  expect(reads).toEqual(bookCatalogueTypes.map((type) => `ja:${type}`));
  client.setQueryData(['session'], viewer('A'));
  await render(<BookCataloguePage {...data} />);
  expect(host.querySelector('[data-book-type="schema:Book"] bdi')?.getAttribute('lang')).toBe('ja');
  expect(host.querySelector('[data-book-type="schema:Book"] bdi')?.textContent).toBe('港');
  for (const type of ['schema:BookSeries', 'bf:Instance'])
    expect(host.querySelector(`[data-book-type="${type}"] a`)).toBeNull();
  expect(host.querySelector('a[href="/ja/books"]')?.textContent).toBe(m.books_catalogue_retry({}, { locale: 'ja' }));
  expect(host.querySelector('form')?.getAttribute('action')).toBe('/ja/search');
  expect(host.querySelector('input[name="type"]')?.getAttribute('value')).toBe('schema:Book');
  expect(host.querySelector('[data-book-type="schema:Book"] a')?.getAttribute('href')).toBe(
    '/ja/books?view=catalogue&type=schema%3ABook',
  );
  expect(host.querySelector('[data-slot="book-catalogue-personal"] a[href*="type=schema"]')).not.toBeNull();
  await render(
    <BookCataloguePage locale="ja" choices={readyChoices.map((choice) => ({ ...choice, state: 'missing' }))} />,
  );
  expect(host.querySelector('form')).toBeNull();
  expect(host.querySelector('a[href="/ja/library/continue"]')).not.toBeNull();
  expect(host.querySelector('[data-slot="book-catalogue-personal"] a[href*="type="]')).toBeNull();
});

const bookForm = () => host.querySelector<HTMLFormElement>('[data-slot="book-catalogue-search"]')!;
const bookInput = () => bookForm().querySelector<HTMLInputElement>('input[name="q"]')!;

test('Books offers an on-demand contribution only for the current complete empty ISBN result', async () => {
  const normalized = '9780804429573';
  const editions = bookEditions.slice(0, 2).map(({ id, labels }) => ({ id, label: labels.en! }));
  const readIsbn = mock<ReadBookIsbn>()
    .mockResolvedValueOnce({ state: 'unavailable' })
    .mockResolvedValueOnce({ state: 'ready', complete: false, editions: [] })
    .mockResolvedValueOnce({ state: 'ready', complete: true, editions: [] })
    .mockResolvedValueOnce({ state: 'ready', complete: true, editions });
  await render(<BookCataloguePage locale="ja" choices={readyChoices} readIsbn={readIsbn} />);

  const user = userEvent.setup({ document });
  const intake = host.querySelector('[data-slot="book-catalogue"]')!;
  const input = bookInput();
  const contribution = () => intake.querySelector<HTMLAnchorElement>('a[href*="/catalogue/publication"]');
  const status = () => intake.querySelector('[role="status"]')?.textContent;
  const submit = () => act(async () => user.click(intake.querySelector('button[type="submit"]')!));
  const options = { locale: 'ja' } as const;
  const origin = window.location.href;

  await act(async () => user.type(input, '0-8044-2957-x'));
  for (let attempt = 0; attempt < 2; attempt++) {
    await submit();
    expect(status()).toBe(m.library_copy_lookup_unavailable({}, options));
    expect(contribution()).toBeNull();
  }

  await submit();
  expect(status()).toBe(m.search_no_results({}, options));
  expect(contribution()?.textContent).toBe(m.publication_add({}, options));
  expect(contribution()?.getAttribute('href')).toBe(`/ja/catalogue/publication?isbn=${normalized}`);
  expect(window.location.href).toBe(origin);

  await act(async () => user.type(input, ' '));
  expect(contribution()).toBeNull();
  await submit();
  expect(contribution()).toBeNull();
  expect([...intake.querySelectorAll('[data-isbn-action="edition"]')].map((link) => link.textContent)).toEqual(
    editions.map(({ label }) => label),
  );
  expect(readIsbn.mock.calls.map(([isbn, locale]) => [isbn, locale])).toEqual(
    Array.from({ length: 4 }, () => [normalized, 'ja']),
  );
});

test('editing a submitted ISBN retires a late unique match and keeps the title draft', async () => {
  const response = deferred<Awaited<ReturnType<ReadBookIsbn>>>();
  const read = mock<ReadBookIsbn>(() => response.promise);
  await render(<BookCataloguePage locale="en" choices={readyChoices} readIsbn={read} />);
  const user = userEvent.setup({ document });
  const input = bookInput();
  const origin = window.location.href;
  await act(async () => user.type(input, '0-8044-2957-X{Enter}'));
  await act(async () => {
    await user.clear(input);
    await user.type(input, '1984');
  });
  expect(read.mock.calls[0]![2].aborted).toBe(true);
  const edition = bookEditions[0]!;
  await act(async () =>
    response.resolve({
      state: 'ready',
      complete: true,
      editions: [{ id: edition.id, label: edition.labels.en! }],
    }),
  );
  expect(window.location.href).toBe(origin);
  expect(input.value).toBe('1984');
  expect(host.querySelector('[data-slot="book-isbn-intake"]')).toBeNull();
});

test('Books Back rechecks the ISBN and focuses the exact Edition or the withdrawal status', async () => {
  client.setQueryData(['session'], viewer('A'));
  const [first, second] = bookEditions;
  const chosen = { id: first!.id, label: first!.labels.en! };
  const other = { id: second!.id, label: second!.labels.en! };
  const normalized = '9780804429573';
  const reads: { isbn: string; locale: string; reply: (editions: (typeof chosen)[]) => void }[] = [];
  const readIsbn: ReadBookIsbn = (isbn, locale) => {
    const response = deferred<Awaited<ReturnType<ReadBookIsbn>>>();
    reads.push({ isbn, locale, reply: (editions) => response.resolve({ state: 'ready', complete: true, editions }) });
    return response.promise;
  };
  const original = { ...(await import('../src/books/catalogue/server')) };
  const previousLocale = getLocale();
  setLocale('en', { reload: false });
  mock.module('../src/books/catalogue/server', () => ({
    ...original,
    loadBookCatalogue: async () => ({ host: { kind: 'builtin' }, catalogue: { locale: 'en', choices: readyChoices } }),
    readBookIsbn: readIsbn,
  }));
  const { Route } = await import('../src/routes/books');
  const parent = createRootRoute({
    component: () => (
      <LibraryApplicationBoundary>
        <PageVisitBinding>
          <Outlet />
        </PageVisitBinding>
      </LibraryApplicationBoundary>
    ),
  });
  const books = Route.update({ id: '/books', path: '/books', getParentRoute: () => parent } as never);
  // These destinations witness the anchors' exact handoff. The fixture owns no private copy draft.
  const loadingEdition = deferred<void>();
  const edition = createRoute({
    getParentRoute: () => parent,
    path: '/subjects/$id/$slug',
    pendingMs: Infinity,
    loader: ({ params }) => (params.id === other.id ? loadingEdition.promise : undefined),
    component: () => <h1>{edition.useParams().id}</h1>,
  });
  const copies = createRoute({
    getParentRoute: () => parent,
    path: '/library/copies',
    component: () => <h1>Copy handoff</h1>,
  });
  const contribution = createRoute({
    getParentRoute: () => parent,
    path: '/catalogue/publication',
    component: () => <h1>Edition contribution</h1>,
  });
  const { parseSearch, stringifySearch } = await import('../src/router-search');
  const visit = createRouter({
    parseSearch,
    stringifySearch,
    routeTree: parent.addChildren([books, edition, copies, contribution]),
    history: createMemoryHistory({ initialEntries: ['/en/books'] }),
    defaultPendingMs: 0,
    defaultPendingMinMs: 0,
    rewrite: { input: ({ url }) => deLocalizeUrl(url).href, output: ({ url }) => localizeUrl(url).href },
  });
  const unbind = bindPreviewNavigation({
    router: visit,
    document,
    deLocalizeUrl,
    onLocation: () => {},
    onLimitation: () => {},
  });
  const user = userEvent.setup({ document });
  const intake = () => host.querySelector('[data-slot="book-isbn-intake"]');
  const input = bookInput;
  const row = (editionId: string) => intake()?.querySelector(`[data-isbn-edition="${editionId}"]`);
  const observeReads = (count: number) =>
    expect(reads.map(({ isbn, locale }) => [isbn, locale])).toEqual(
      Array.from({ length: count }, () => [normalized, 'en']),
    );
  const reply = async (editions: (typeof chosen)[]) => act(async () => reads.at(-1)!.reply(editions));
  const back = async () => {
    await act(async () => {
      window.history.back();
      await tick();
    });
    expect(visit.state.location.publicHref).toBe(`/en/books?isbn=${normalized}`);
    expect(input().value).toBe(normalized);
    expect(intake()?.querySelector('[data-isbn-edition]')).toBeNull();
    expect(intake()?.getAttribute('aria-busy')).toBe('true');
  };

  try {
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <RouterProvider router={visit} />
        </QueryClientProvider>,
      );
      await visit.load();
    });
    const initialInput = input();
    await act(async () => {
      await user.type(initialInput, '0-8044-2957-X');
      await user.keyboard('{Enter}');
    });
    observeReads(1);
    await reply([chosen, other]);
    expect(intake()?.querySelectorAll('[data-isbn-edition]')).toHaveLength(2);

    const opened = row(chosen.id)!.querySelector('a')!;
    await act(async () => user.click(opened));
    expect(visit.state.location.publicHref).toBe(opened.getAttribute('href')!);
    expect(host.querySelector('h1')?.textContent).toBe(chosen.id);
    expect(intake()).toBeNull();

    await back();
    expect(input()).not.toBe(initialInput);
    expect(Reflect.get(window.history.state!, 'bookIsbnReturn')).toEqual({
      isbn: normalized,
      action: 'edition',
      editionId: chosen.id,
    });
    observeReads(2);
    const current = { ...chosen, label: `${chosen.label} (current)` };
    await reply([other, current]);
    expect(intake()?.querySelectorAll('[data-isbn-edition]')).toHaveLength(2);
    const restored = row(chosen.id)!.querySelector('a')!;
    expect(restored.textContent).toBe(current.label);
    expect(document.activeElement).toBe(restored);

    const copyHref = `/en/library/copies?subjectId=${chosen.id}`;
    const copyLink = () => row(chosen.id)?.querySelector('a[href*="/library/copies?"]');
    await act(async () => user.click(copyLink()!));
    expect(visit.state.location.publicHref).toBe(copyHref);
    expect(host.querySelector('h1')?.textContent).toBe('Copy handoff');
    expect(intake()).toBeNull();

    await back();
    observeReads(3);
    await reply([current]);
    const restoredCopy = copyLink()!;
    expect(document.activeElement).toBe(restoredCopy);
    await act(async () => user.click(restoredCopy));
    await back();
    observeReads(4);
    await reply([other]);
    expect(visit.state.location.publicHref).toBe(`/en/books?isbn=${normalized}`);
    expect(intake()?.querySelectorAll('[data-isbn-edition]')).toHaveLength(1);
    expect(row(other.id)?.querySelector('a')?.textContent).toBe(other.label);
    expect(row(chosen.id)).toBeNull();
    expect(intake()?.querySelector(`a[href*="${chosen.id}"]`)).toBeNull();
    expect(document.activeElement).toBe(intake()?.querySelector('[role="status"]'));

    // Submit the only remaining Edition, then return while its destination is still loading.
    const retained = input();
    const destination = row(other.id)!.querySelector('a')!.getAttribute('href');
    await act(async () => {
      retained.focus();
      await user.keyboard('{Enter}');
    });
    await reply([other]);
    expect(visit.history.location.href).toBe(destination);
    expect(visit.state.status).toBe('pending');
    await back();
    expect(input()).toBe(retained);
    observeReads(6);
    await act(async () => loadingEdition.resolve());
    const updated = { ...other, label: `${other.label} (current)` };
    await reply([updated]);
    expect(row(other.id)?.querySelector('a')?.textContent).toBe(updated.label);
    expect(document.activeElement).toBe(retained);

    await act(async () => user.click(bookForm().querySelector('button[type="submit"]')!));
    await reply([]);
    const contribute = intake()!.querySelector('a[href*="/catalogue/publication"]')!;
    await act(async () => user.click(contribute));
    expect(visit.state.location.publicHref).toBe(`/en/catalogue/publication?isbn=${normalized}`);
    await back();
    observeReads(8);
    await reply([other]);
    expect(visit.state.location.publicHref).toBe(`/en/books?isbn=${normalized}`);
    expect(row(other.id)?.querySelector('a')?.textContent).toBe(other.label);
    expect(intake()?.querySelector('a[href*="/catalogue/publication"]')).toBeNull();
    expect(document.activeElement).toBe(intake()?.querySelector('[role="status"]'));

    await act(async () => user.click(row(other.id)!.querySelector('a')!));
    await back();
    observeReads(9);
    await act(async () => user.clear(input()));
    await reply([current, other]);
    expect(input().value).toBe('');
    expect(intake()).toBeNull();
    await act(async () => user.click(bookForm().querySelector('button[type="submit"]')!));
    expect(visit.state.location.publicHref).toBe('/en/books');

    // Change readers during a fresh submission, then switch away and back in one batch on resubmission.
    const replaceReader = (subjects: string[]) =>
      act(async () => {
        for (const subject of subjects) client.setQueryData(['session'], viewer(subject));
      });
    await act(async () => user.type(input(), '0-8044-2957-X'));
    for (const { submitting, returning } of [
      { submitting: ['B'], returning: ['A'] },
      { submitting: ['B', 'A'], returning: ['B', 'A'] },
    ]) {
      const before = reads.length;
      await act(async () => user.click(bookForm().querySelector('button[type="submit"]')!));
      observeReads(before + 1);
      await replaceReader(submitting);
      await reply([current]);
      expect(visit.history.location.href).toBe(`/en/books?isbn=${normalized}`);
      expect(input().value).toBe(normalized);
      expect(Reflect.get(window.history.state!, 'bookIsbnReturn')).toBeUndefined();
      expect(row(chosen.id)?.querySelector('a')?.textContent).toBe(current.label);

      await act(async () => user.click(copyLink()!));
      expect(visit.state.location.publicHref).toBe(copyHref);
      await back();
      observeReads(before + 2);
      expect(Reflect.get(window.history.state!, 'bookIsbnReturn')).toEqual({
        isbn: normalized,
        action: 'copy',
        editionId: chosen.id,
      });
      await replaceReader(returning);
      expect(document.activeElement).toBe(document.body);
      await reply([chosen]);
      expect(input().value).toBe(normalized);
      expect(row(chosen.id)?.querySelector('a')?.textContent).toBe(chosen.label);
      expect(copyLink()?.getAttribute('href')).toBe(copyHref);
      expect(document.activeElement).toBe(document.body);
      expect(reads).toHaveLength(before + 2);
    }
  } finally {
    await act(async () => root.render(null));
    unbind();
    visit.history.destroy();
    mock.module('../src/books/catalogue/server', () => original);
    setLocale(previousLocale, { reload: false });
  }
});

test('search precedes the type list, rows keep one browse action, and personal destinations follow', async () => {
  client.setQueryData(['session'], viewer('A'));
  const long = `${'港'.repeat(24)} 超長標題`;
  await render(
    <BookCataloguePage
      locale="ja"
      choices={[
        {
          type: 'schema:Book',
          state: 'ready',
          label: long,
          language: 'ja',
        },
        { type: 'schema:BookSeries', state: 'missing' },
        { type: 'bf:Instance', state: 'unavailable' },
      ]}
    />,
  );
  const root = host.querySelector('[data-slot="book-catalogue"]')!;
  const search = root.querySelector('[data-slot="book-catalogue-search"]')!;
  const types = root.querySelector('[data-slot="book-catalogue-types"]')!;
  const personal = root.querySelector('[data-slot="book-catalogue-personal"]')!;
  expect(search.compareDocumentPosition(types) & Node.DOCUMENT_POSITION_FOLLOWING).toBeGreaterThan(0);
  expect(types.compareDocumentPosition(personal) & Node.DOCUMENT_POSITION_FOLLOWING).toBeGreaterThan(0);
  expect(search.querySelector('input[name="type"]')?.getAttribute('value')).toBe('schema:Book');
  const book = types.querySelector('[data-book-type="schema:Book"]')!;
  expect(book.querySelector('a')?.textContent).toContain(long);
  expect(book.querySelector('a')?.getAttribute('title')).toBe(m.books_catalogue_work_hint({}, { locale: 'ja' }));
  expect([...book.querySelectorAll('a')].map((link) => link.getAttribute('href'))).toEqual([
    '/ja/books?view=catalogue&type=schema%3ABook',
  ]);
  expect(types.querySelector('[data-book-type="schema:BookSeries"]')?.textContent).toContain(
    m.books_catalogue_missing({}, { locale: 'ja' }),
  );
  expect(types.querySelector('[data-book-type="bf:Instance"]')?.textContent).toContain(
    m.books_catalogue_unavailable({}, { locale: 'ja' }),
  );
  expect(types.querySelector('[data-book-type="schema:BookSeries"] a')).toBeNull();
  expect(types.querySelector('[data-book-type="bf:Instance"] a')).toBeNull();
  expect([...personal.querySelectorAll<HTMLAnchorElement>('a')].map((link) => link.getAttribute('href'))).toEqual([
    shelfHref('ja', { type: 'schema:Book' }),
    '/ja/library/continue',
  ]);
  const focusable = [...root.querySelectorAll<HTMLElement>('a, button, input')].filter(
    (node) => node.getAttribute('aria-hidden') !== 'true',
  );
  expect(focusable[0]).toBe(search.querySelector('input[name="q"]'));
  expect(focusable.at(-2)?.getAttribute('href')).toBe(shelfHref('ja', { type: 'schema:Book' }));
  expect(focusable.at(-1)?.getAttribute('href')).toBe('/ja/library/continue');
});

test.each(locales)(
  'localized public entry and all three exact shelf destinations preserve native defaults: %s',
  async (locale) => {
    setLocale(locale, { reload: false });
    client.setQueryData(['session'], viewer('A'));
    await render(
      <BookCataloguePage
        locale={locale}
        choices={readyChoices}
        host={{ kind: 'builtin' }}
        search={{ view: 'catalogue' }}
      />,
    );
    const nav = host.querySelector('[data-slot="book-catalogue"] nav')!;
    expect(nav.getAttribute('aria-label')).toBe(m.rw_home_books({}, { locale }));
    expect(nav.querySelector('[aria-current="page"]')?.textContent).toBe(m.books_discovery_catalogue({}, { locale }));
    expect(nav.querySelector('a')?.getAttribute('href')).toBe(`/${locale}/books`);
    expect(nav.querySelector(`a[href="/${locale}/library"]`)?.textContent).toBe(m.nav_library({}, { locale }));
    expect(host.querySelector('[data-slot="book-interests"]')).toBeNull();
    const personal = [...host.querySelectorAll<HTMLAnchorElement>('[data-slot="book-catalogue-personal"] a')];
    expect(personal.map((link) => link.getAttribute('href'))).toEqual([
      ...bookCatalogueTypes.map((type) => shelfHref(locale, { type })),
      `/${locale}/library/continue`,
    ]);
    for (const type of bookCatalogueTypes) {
      const row = host.querySelector(`[data-book-type="${type}"]`)!;
      expect(row.querySelector('bdi')?.lang).toBe(locale);
      expect(row.querySelector('bdi')?.textContent).not.toBe(type);
      const browse = [...row.querySelectorAll<HTMLAnchorElement>('a')];
      expect(browse.map((link) => link.getAttribute('href'))).toEqual([
        `/${locale}/books?view=catalogue&type=${encodeURIComponent(type)}`,
      ]);
      expect(browse[0]!.target).toBe('');
      const shelf = personal.find((link) => link.getAttribute('href') === shelfHref(locale, { type }))!;
      expect(shelf.target).toBe('');
      const destination = new URL(shelf.href);
      expect([...destination.searchParams]).toEqual([['type', type]]);
      const search = validateShelfSearch(Object.fromEntries(destination.searchParams));
      expect(
        resolveShelfPresentation(search, { layouts: { [type]: 'table' }, gridSize: 'small' }).display,
      ).toMatchObject({ layout: 'table', size: 's', layoutExplicit: false });
    }
    expect(host.querySelector('form')?.target).toBe('');
    expect(new URL(host.querySelector<HTMLAnchorElement>('a[href$="/library/continue"]')!.href).search).toBe('');
    expect(libraryContinueQuery(locale).queryKey).toEqual(['library-continue', locale, '']);
  },
);

test('bounded Search renders sparse/empty continuation, repeats the exact failed page and restores its full address', async () => {
  const state = searchLoaderDeps({
    q: '港',
    type: 'schema:Book',
    'f.schema:inLanguage': ['ja'],
    language: ['ja', 'en'],
    cursor: 'opaque+/= book page',
  });
  const href = discoverySearchHref('ja', state);
  const requests: ReturnType<typeof discoveryRequest>[] = [];
  const read = (hits: typeof discoveryExample.hits, status = 200) =>
    readSearchOutcome(discoveryRequest(state, ['ja']), async (request) => {
      requests.push(request);
      return { status, data: { ...discoveryExample, hits, next: 'sparse+/= frontier' } };
    });
  const sparseRows = await read(discoveryExample.hits.slice(-1));
  await render(<Results data={{ ...searchUnavailablePage(state), ...sparseRows }} />);
  const next = host.querySelector<HTMLAnchorElement>('a[data-window-action="next"]')!;
  expect(new URL(next.href).searchParams.get('cursor')).toBe('sparse+/= frontier');
  const empty = await read([]);
  await render(<Results data={{ ...searchUnavailablePage(state), ...empty }} />);
  expect(host.querySelector('[data-search-recovery="sparse"] a')?.getAttribute('href')).toBe(
    discoverySearchHref('ja', { ...state, cursor: undefined }),
  );
  const outcome = await read([], 503);
  await render(<Results data={{ ...searchUnavailablePage(state), ...outcome }} />);
  const retry = host.querySelector<HTMLAnchorElement>('[data-search-recovery] a');
  expect(retry?.getAttribute('href')).toBe(href);
  await read([]);
  expect(requests).toHaveLength(4);
  expect(requests.every((request) => request.cursor === state.cursor && request.limit === 10)).toBe(true);
  expect(requests[0]?.filter).toEqual({
    and: [{ type: { in: ['schema:Book'] } }, { statement: { property: 'schema:inLanguage', in: ['ja'] } }],
  });
  rememberSearchDestination({ href, locale: 'ja', reader: null, cursor: state.cursor });
  expect(restoreSearchDestination({ href, locale: 'ja', reader: null })?.href).toBe(href);
  expect(restoreSearchDestination({ href, locale: 'ja', reader: 'replacement' })).toBeNull();
});

test.each(bookCatalogueTypes)(
  'literary reader keeps %s identity, directed bibliography and exact-type shelf, then retires it',
  async (type) => {
    client.setQueryData(['session'], viewer('A'));
    const input = literaryGrainExample(type);
    await render(<LiteraryReaderEntry {...input} />);
    const shelf = host.querySelector<HTMLAnchorElement>('a[href*="/library?"]')!;
    expect(shelf.getAttribute('href')).toBe(shelfHref('en', { type }));
    expect(shelf.target).toBe('');
    expect(host.querySelector('[data-type]')?.getAttribute('data-type')).toBe(type);
    expect(host.querySelectorAll('[data-slot="literary-window"] li[data-statement-id]').length).toBeLessThanOrEqual(
      input.windows.reduce((total, window) => total + (window.limit ?? 0), 0),
    );
    await act(async () => {
      client.setQueryData(['session'], viewer('B'));
    });
    expect(host.querySelector('a[href*="/library?"]')).toBeNull();
    expect(host.querySelector('[data-slot="literary-window"]')).toBeNull();
    await act(async () => {
      client.setQueryData(['session'], viewer('A'));
    });
    expect(host.querySelector('a[href*="/library?"]')).toBeNull();
  },
);

test('ordinary Editions page turns keep the picked printing in this router only', async () => {
  setLocale('en', { reload: false });
  client.setQueryData(['session'], { state: 'signed-out', subject: null, csrfToken: null });
  const en = { locale: 'en' } as const;
  const { parseSearch, stringifySearch } = await import('../src/router-search');
  const input = literaryGrainExample('schema:Book');
  const first = input.windows[0]!;
  const original = literaryGrainRow(first.rows[0]);
  const other = structuredClone(original);
  other.subject = other.summary.id = id(950);
  other.statement = other.assertion.id = 'another-printing';
  const { next, ...page } = first;
  const reads: (string | null)[] = [];
  const parent = createRootRoute();
  const editions = createRoute({
    getParentRoute: () => parent,
    path: '/en/subjects/$id/$slug/editions',
    loaderDeps: ({ search }) => search,
    gcTime: 0,
    shouldReload: true,
    loader: ({ location }) => {
      const cursor = new URLSearchParams(location.searchStr).get('cursor');
      reads.push(cursor);
      return { cursor };
    },
    component: function Editions() {
      const source = editions.useLoaderData();
      const { cursor } = source;
      return (
        <LiteraryReaderEntry
          {...input}
          view="editions"
          source={source}
          windows={[cursor ? { ...page, cursor, complete: true, rows: [other] } : first]}
          continuation={cursor ? { node: first.node, cursor } : undefined}
        />
      );
    },
  });
  const visit = createRouter({
    parseSearch,
    stringifySearch,
    routeTree: parent.addChildren([editions]),
    history: createMemoryHistory({ initialEntries: [`/en/subjects/${input.work.id}/harbour-work/editions`] }),
  });
  await visit.load();
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <RouterProvider router={visit} />
      </QueryClientProvider>,
    );
  });
  const selected = () => !!host.querySelector('[data-slot="edition-row"] [data-edition-selected]');
  expect(selected()).toBe(false);
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-slot="edition-row"] [data-slot="content-action-trigger"]')!.click();
    await tick();
  });
  await act(async () => {
    const keep = [...document.querySelectorAll<HTMLElement>('[role="menuitem"], [role="dialog"] button')].find(
      (item) => item.textContent === m.literary_edition_keep({}, en),
    );
    expect(keep).toBeDefined();
    keep!.click();
    await tick();
  });
  expect(selected()).toBe(true);

  const turn = async (label?: string, ctrlKey = false) => {
    const link = [...host.querySelectorAll<HTMLAnchorElement>('[data-slot="literary-window"] nav a')].find((a) =>
      label ? a.textContent === label : new URL(a.href).searchParams.get('cursor') === next,
    )!;
    const href = link.getAttribute('href')!;
    expect(href).not.toContain(original.subject);
    // Observe React's decision before stopping the test document from following a native link.
    let handled = false;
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
        new window.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey }) as unknown as MouseEvent,
      );
      await tick();
    });
    expect(handled).toBe(!ctrlKey);
    if (!ctrlKey) expect(visit.state.location.publicHref).toBe(href);
  };
  await turn(undefined, true);
  expect(reads).toEqual([null]);
  await turn();
  const count = m.literary_edition_selection({ count: 1, maximum: 3 }, en);
  expect(host.querySelector(`[data-slot="selection-bar"] button[aria-label="${count}"]`)).not.toBeNull();
  expect(selected()).toBe(false);
  await turn(m.search_window_previous({}, en));
  expect(selected()).toBe(true);
  await turn();
  await turn(m.search_window_previous({}, en));
  expect(selected()).toBe(true);
  expect(reads).toEqual([null, next, null, next, null]);
});

test('book shelf safe sign-in, native page bound, rendered entry command acknowledgement and viewer retirement', async () => {
  setLocale('en', { reload: false });
  const href = shelfHref('en', { type: 'schema:Book' });
  client.setQueryData(['session'], { state: 'signed-out', subject: null, csrfToken: null });
  const denied = await requirePrivatePageAccess({
    context: { queryClient: client },
    location: { publicHref: href },
  }).catch((error: unknown) => error);
  expect(denied).toMatchObject({ options: { href: `/auth/sign-in?return_to=${encodeURIComponent(href)}` } });
  const csrf = newCsrfToken();
  client.setQueryData(['session'], { ...viewer('A'), csrfToken: csrf });
  client.setQueryData(['exposure', 'anonymous'], []);
  const viewerLifetime = browserObservation(client);
  const releaseViewer = viewerLifetime.subscribe(() => {});
  const observation = viewerLifetime.getSnapshot();
  if (observation.state !== 'signed-in') throw new Error('The fixture viewer was not enrolled');
  client.setQueryData(viewerExposureQuery(observation.observation).queryKey, {
    subject: 'A',
    admitted: ['personal_library', 'reading_progress'],
  });
  const entry: PersonalLibraryEntry = {
    subjectId: id(1),
    state: 'planned',
    stateLabel: 'Planned',
    revision: 7,
    incarnationId: id(2),
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    changeKey: id(3),
    removeKey: id(4),
    stateOptions: ['planned', 'completed'].map((id) => ({
      id,
      label: { text: id === 'planned' ? 'Planned' : 'Completed', lang: 'en' },
    })),
    subject: { id: id(1), type: 'schema:Book', types: ['schema:Book'], label: 'The harbour', cover: null },
  };
  const search = validateShelfSearch(Object.fromEntries(new URL(href, 'https://site.test').searchParams));
  const initial: PersonalLibraryCurrentRead = {
    sessionSubject: 'A',
    requested: server.personalLibraryAddress(search, 'en'),
    page: { signedIn: true, entries: [entry], next: null },
    continueEntries: { state: 'unavailable' },
    navigation: { pins: { state: 'closed' }, collections: [], collectionsState: 'loaded' },
  };
  let controls!: ReturnType<typeof rows.useShelfRows>;
  const useRows = rows.useShelfRows;
  const observed = spyOn(rows, 'useShelfRows').mockImplementation((...args) => (controls = useRows(...args)));
  const pendingReads: ReturnType<typeof deferred<PersonalLibraryCurrentRead>>[] = [];
  const reads = spyOn(server, 'readPersonalLibraryCurrent').mockImplementation(() => {
    const pending = deferred<PersonalLibraryCurrentRead>();
    pendingReads.push(pending);
    return pending.promise;
  });
  const saved = deferred<LibraryMutationResult>();
  const credential = deferred<void>();
  const arrived = deferred<void>();
  const commands: { method: string; path: string; authorization: string | null; body: unknown }[] = [];
  const nativeFetch = globalThis.fetch.bind(globalThis);
  const native = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      commands.push({
        method: request.method,
        path: new URL(request.url).pathname,
        authorization: request.headers.get('authorization'),
        body: await request.json(),
      });
      arrived.resolve();
      const result = await saved.promise;
      return result.ok
        ? Response.json({ libraryEntry: { ...result.entry, createdAt: entry.createdAt } })
        : Response.json({}, { status: 503 });
    },
  });
  const sessionEnv = {
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'https://api.test',
    WEBSITE_SCOPES: 'openid',
    WEBSITE_CLIENT_ID: 'shelf-test',
    WEBSITE_CLIENT_KEY: 'unused-by-session-read',
    SITE_ORIGINS: 'https://site.test',
    SESSIONS: {
      idFromName: (value: string) => value,
      get: () => ({
        async credential() {
          await credential.promise;
          return { status: 'active', subject: 'A', accessToken: 'shelf-token', csrfToken: csrf };
        },
      }),
    },
  } as unknown as Partial<SessionEnv>;
  const nativeClient = createKernelClient(native.url.origin, { fetch: nativeFetch });
  let delivered: Promise<LibraryMutationResult> | undefined;
  const write = spyOn(actions, 'savePersonalLibraryEntry').mockImplementation((input) => {
    const headers = new Headers(input.headers);
    headers.set('cookie', `__Host-rezics_session=${'a'.repeat(43)}`);
    headers.set('origin', 'https://site.test');
    delivered = changePersonalLibraryEntry(
      nativeClient,
      new Request('https://site.test/en/library', { method: 'POST', headers }),
      sessionEnv,
      input.data,
    );
    return delivered;
  });
  const fetch = spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({}, { status: 503 }));
  try {
    await render(
      <PersonalLibraryCurrent initial={initial} search={search} locale="en" display={{ layout: 'list', size: 'm' }} />,
    );
    expect(host.textContent).toContain('The harbour');
    expect(reads).toHaveBeenCalledTimes(0);
    expect(host.textContent).toContain('Completed');
    expect(host.querySelector('[data-slot="shelf-list-row-status"]')?.textContent).toBe('Planned');
    await act(async () => {
      host.querySelector<HTMLButtonElement>('button[aria-label="Actions for The harbour"]')!.click();
      await tick();
    });
    await act(async () => {
      const status = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
        (item) => item.textContent === 'Change status',
      );
      expect(status).toBeDefined();
      status!.click();
      await tick();
    });
    await act(async () => {
      const completed = [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')].find(
        (item) => item.textContent === 'Completed',
      );
      expect(completed).toBeDefined();
      completed!.click();
      await tick();
    });
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0]?.[0].data).toMatchObject({ subjectId: id(1), state: 'completed', revision: 7 });
    // Summary navigation already names Completed while session preparation has not sent the command.
    expect(host.textContent).toContain('Completed');
    expect(commands).toHaveLength(0);
    expect(host.querySelector('[data-slot="shelf-list-row-status"]')?.textContent).toBe('Planned');
    await act(async () => {
      credential.resolve();
      await arrived.promise;
    });
    expect(commands).toEqual([
      {
        method: 'PUT',
        path: `/v1/libraryEntries/${id(1)}`,
        authorization: 'Bearer shelf-token',
        body: { state: 'completed', revision: 7, incarnationId: id(2) },
      },
    ]);
    expect(host.querySelector('[data-slot="shelf-list-row-status"]')?.textContent).toBe('Planned');
    await act(async () => {
      saved.resolve({
        ok: true,
        entry: { subjectId: id(1), state: 'completed', revision: 8, incarnationId: id(2), updatedAt: '2026-02-01' },
      });
      await delivered;
    });
    expect(controls.rows[0]?.entry).toMatchObject({ state: 'completed', revision: 8 });
    expect(host.querySelector('[data-slot="shelf-list-row-status"]')?.textContent).toBe('Completed');
    await act(async () => {
      void client.refetchQueries({ queryKey: ['personal-library-current'], type: 'active' });
      await tick();
    });
    expect(reads).toHaveBeenCalledTimes(1);
    expect(reads.mock.calls[0]?.[0].data).toMatchObject({ type: 'schema:Book' });
    const editionSearch = { type: 'bf:Instance' };
    await render(
      <PersonalLibraryCurrent
        initial={initial}
        search={editionSearch}
        locale="en"
        display={{ layout: 'list', size: 'm' }}
      />,
    );
    expect(reads).toHaveBeenCalledTimes(2);
    expect(reads.mock.calls[1]?.[0].data).toMatchObject({ type: 'bf:Instance' });
    await act(async () => {
      pendingReads[0]!.resolve(initial);
      await tick();
    });
    expect(host.textContent).not.toContain('The harbour');
    await act(async () => {
      client.setQueryData(['session'], viewer('B'));
      await tick();
    });
    await act(async () => {
      pendingReads[1]!.resolve({ ...initial, requested: server.personalLibraryAddress(editionSearch, 'en') });
      await tick();
    });
    expect(host.textContent).not.toContain('The harbour');
  } finally {
    credential.resolve();
    saved.resolve({ ok: false, reason: 'unavailable' });
    await native.stop(true);
    await delivered;
    observed.mockRestore();
    reads.mockRestore();
    write.mockRestore();
    fetch.mockRestore();
    releaseViewer();
  }
});
