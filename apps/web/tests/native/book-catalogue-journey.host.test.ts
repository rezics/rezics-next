import { expect } from 'bun:test';
import { expect as browserExpect } from 'playwright/test';
import type { Page, Response } from 'playwright';
import { resolve } from 'node:path';
import { parseCatalogueSearchPage } from '../../src/search/discovery.ts';
import {
  startBookCatalogueJourneyFixture,
  type BookCatalogueIdentity,
  type BookCatalogueJourneyFixture,
  type BookCatalogueType,
} from './book-catalogue-journey-fixture.ts';
import {
  assertAppliedSearch,
  assertPrivateBookState,
  assertSearchAddress,
  assertSeriesSearchReturn,
  assertShelfPage,
  bookCatalogueStage as stage,
  bookShelfActions,
  exactSearchLink,
  exactShelfRow,
  exactType,
  followBookLink,
  openBooksCatalogue,
  openPrivateBookStatus,
  pageReady,
  problemCode,
  searchResultLinkSelector,
  searchResultsSelector,
  subjectPathPrefix,
} from './book-catalogue-browser.ts';
import { assertBookIsbnReturn } from './book-isbn-return.ts';
import { assertAnonymousBookDetail, assertBookShelfSignInReturn } from './book-shelf-return.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest, settledWithin } from './lifecycle.ts';
import { sampleNativeMemory, sampleOwnedWebRunMemory } from './native-memory.ts';
import {
  bookFailure,
  completeBookCatalogueAcceptance,
  writeBookCatalogueVerdicts,
  type BookCatalogueVerdicts,
} from './book-catalogue-acceptance.ts';

const lifecycle = new NativeTestLifecycle('native Book catalogue journey');
let fixture: BookCatalogueJourneyFixture;
let coldFailure: Error | undefined;
const verdicts: BookCatalogueVerdicts = {
  coldSearch: { outcome: 'unreached' },
  ui: { outcome: 'unreached' },
};
const verdictPath = resolve(import.meta.dir, '../../../../.temp/book-catalogue-journey/verdicts.json');
const persistVerdicts = () => writeBookCatalogueVerdicts(verdictPath, verdicts);

nativeBeforeAll(lifecycle, 600_000, async (signal) => {
  const setupDeadline = Date.now() + 600_000;
  await persistVerdicts();
  try {
    fixture = await startBookCatalogueJourneyFixture({
      setupDeadline,
      signal,
      async recordColdSearch(verdict) {
        if (verdict.outcome === 'failed') {
          coldFailure = verdict.error instanceof Error ? verdict.error : new Error(bookFailure(verdict.error));
          verdicts.coldSearch = { outcome: 'failed', failure: bookFailure(verdict.error) };
        } else verdicts.coldSearch = { outcome: verdict.outcome };
        await persistVerdicts();
      },
    });
  } catch (error) {
    verdicts.ui = { outcome: 'unreached' };
    verdicts.setupFailure = bookFailure(error);
    await persistVerdicts();
    if (coldFailure)
      throw new AggregateError(
        error === coldFailure ? [coldFailure] : [coldFailure, error],
        'Required Book catalogue setup failed',
      );
    throw error;
  }
});
nativeAfterAll(lifecycle, 240_000);

const types = ['schema:Book', 'schema:BookSeries', 'bf:Instance'] as const;

function readerMemory(stageName: string, page: Page): void {
  if (process.env.NATIVE_WEB_BOOK_MEMORY !== '1') return;
  const browser = fixture.auth.browserMemoryObservation();
  const { sampledAt, cgroup } = sampleNativeMemory([]);
  stage(stageName, {
    pages: page.context().pages().length,
    browser,
    sampledAt,
    command: cgroup.command,
    run: sampleOwnedWebRunMemory('other'),
  });
}

function bookTitleByAuthor(page: Page, author: string) {
  const results = page.locator(searchResultsSelector);
  return results.locator(searchResultLinkSelector).and(results.getByRole('link', { name: author }));
}

async function assertSearchResult(page: Page, subject: BookCatalogueIdentity, query: string): Promise<void> {
  await assertAppliedSearch(page, query, subject.type);
  const results = page.locator(searchResultsSelector);
  const expected = Object.values(fixture.subjects);
  await browserExpect(async () => {
    // Hydration can replace the current result list. Match and exclude identities in one rendered snapshot.
    const rendered = await results.locator(searchResultLinkSelector).evaluateAll(
      (links, paths) =>
        paths.map((path) =>
          links
            .filter((link) => link.getAttribute('href')?.startsWith(path))
            .map((link) => ({
              text: (link as HTMLElement).innerText,
              visible: link.getClientRects().length > 0 && getComputedStyle(link).visibility === 'visible',
            })),
        ),
      expected.map(({ id }) => subjectPathPrefix(id)),
    );
    for (const [index, other] of expected.entries()) {
      const matching = rendered[index]!;
      if (other.type === subject.type) {
        expect(matching, `exact result for ${subject.type}`).toHaveLength(1);
        expect(matching[0]).toMatchObject({ visible: true, text: expect.stringContaining(other.label) });
      } else {
        expect(matching, `${subject.type} Search excludes ${other.type} ${other.id}`).toHaveLength(0);
      }
    }
  }).toPass({ timeout: 5_000 });
  if (subject.type !== 'schema:Book') return;
  for (const key of ['book', 'namesake'] as const) {
    const work = fixture.subjects[key];
    const author = fixture.authors[key];
    const title = bookTitleByAuthor(page, author.label);
    await browserExpect(title).toHaveAttribute('href', new RegExp(`^${subjectPathPrefix(work.id)}`));
    const credit = results.locator(`[data-search-hit="${work.id}"] [data-property="schema:author"] a`);
    await browserExpect(credit).toBeVisible();
    await browserExpect(credit).toHaveText(author.label);
    await browserExpect(credit).toHaveAttribute('href', new RegExp(`^${subjectPathPrefix(author.id)}`));
  }
}

type SearchResponse = { status: number } & (
  | { boundary: 'document'; path: string; method: string }
  | { boundary: 'server function' }
);

async function reportBookSearchFailure(browserResponses: readonly SearchResponse[]) {
  const { stack, marker, subjects } = fixture;
  await stack.syncKernelRequests();
  const kernelRequests = stack
    .kernelRequests()
    .filter((request) => !request.fixtureRequest && request.method === 'POST' && request.url === '/v1/subjects:search');
  const browserToKernel = kernelRequests.slice(-6).map((request) => ({
    status: request.responseStatus ?? null,
    hasBearer: request.authorization !== null,
    code: problemCode(request.failure?.body),
  }));
  stage('Books search transport', { browserResponses, browserToKernel });
  const control = await stack.kernel('/v1/subjects:search', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      filter: { type: { in: [subjects.book.type] } },
      languages: ['en'],
      descriptions: true,
      limit: 20,
      text: marker,
    }),
    signal: AbortSignal.timeout(5_000),
  });
  const body: unknown = await control.json().catch(() => undefined);
  const page = parseCatalogueSearchPage(body);
  stage('Books search exact typed Kernel control', {
    status: control.status,
    code: problemCode(body),
    parsed: page !== undefined,
    expectedBook: page?.subjects.some(({ id, type }) => id === subjects.book.id && type === subjects.book.type),
  });
}

async function assertPlannedShelf(shelf: Page, type: BookCatalogueType): Promise<void> {
  const { subjects, states } = fixture;
  await assertShelfPage(shelf, type);
  const subject = type === 'schema:Book' ? subjects.book : type === 'bf:Instance' ? subjects.edition : subjects.series;
  const state =
    type === 'schema:Book' ? states.bookPlanned : type === 'bf:Instance' ? states.editionPlanned : states.seriesPlanned;
  if (!state) return;
  if (type === 'bf:Instance') {
    // Edition links include identifying details in their accessible name beside the exact visible title.
    const link = shelf
      .getByRole('link', { name: subject.label })
      .and(shelf.locator(`a[href^="${subjectPathPrefix(subject.id)}"]`));
    const row = shelf.getByRole('main').locator('[data-slot="cover-card"]').filter({ has: link });
    await browserExpect(link).toBeVisible();
    await browserExpect(link).toHaveText(subject.label);
    await browserExpect(row.getByText(`${state.label} · Private`, { exact: true })).toBeVisible();
    return;
  }
  await assertPrivateBookState(shelf, subject, state);
}

async function revealShelfLink(page: Page) {
  const more = page.getByRole('main').locator('[data-slot="subject-other-views"]');
  await more.locator(':scope > summary').click();
  return more.locator('a[href*="/library?"]');
}

async function waitForBookReader(page: Page, subject: BookCatalogueIdentity) {
  await page.waitForURL((url) => url.pathname.startsWith(subjectPathPrefix(subject.id)), {
    waitUntil: 'domcontentloaded',
  });
  await pageReady(page, `reader ${subject.type}`);
  // A client navigation keeps the hydrated document while the shell replaces the old reading.
  const started = performance.now();
  try {
    await page.locator('main [data-route-pending]').waitFor({ state: 'hidden' });
  } finally {
    stage('Book reader pending', { type: subject.type, elapsedMs: Math.round(performance.now() - started) });
  }
}

async function openReaderShelf(page: Page, subject: BookCatalogueIdentity, observeClick = false) {
  const link =
    subject.type === 'schema:Book'
      ? bookTitleByAuthor(page, fixture.authors.book.label)
      : exactSearchLink(page, subject.id);
  await browserExpect(link).toBeVisible();
  const destination = await link.getAttribute('href');
  expect(destination, `canonical Search supplied a destination for ${subject.id}`).toBeTruthy();
  const searchDocument = page.url().split('#', 1)[0];
  let searchDocuments = 0;
  const observeDocument = (response: Response) => {
    if (response.request().isNavigationRequest() && response.url().split('#', 1)[0] === searchDocument)
      searchDocuments++;
  };
  if (observeClick) page.on('response', observeDocument);
  const witness = observeClick
    ? await settledWithin(watchBookResult(page, destination!), 1_000).catch(() => undefined)
    : undefined;
  let clicked = false;
  try {
    await link.click();
    clicked = true;
  } finally {
    if (observeClick) page.off('response', observeDocument);
    const dom =
      witness &&
      (await settledWithin(
        witness.evaluate((stop) => stop()),
        1_000,
      ).catch(() => undefined));
    void witness?.dispose().catch(() => {});
    if (observeClick && !clicked) {
      const { stack } = fixture;
      const reader = await settledWithin(
        stack.syncKernelRequests().then(() =>
          stack
            .kernelRequests()
            .filter(
              (request) =>
                !request.fixtureRequest &&
                request.method === 'GET' &&
                request.url.split('?')[0] === `/v1/subjects/${subject.id}`,
            )
            .slice(-4)
            .map((request) => ({
              status: request.responseStatus ?? 'pending',
              code: problemCode(request.failure?.body),
            })),
        ),
        2_000,
      ).catch(() => undefined);
      stage('Book Search pointer', {
        dom: dom ?? 'observation unavailable',
        searchDocuments,
        reader: reader ?? 'observation unavailable',
      });
    }
  }
  await waitForBookReader(page, subject);
  const reader = page.getByRole('main');
  await browserExpect(reader.locator('[data-slot="literary-overview-destinations"]')).toHaveCount(0);
  await browserExpect(reader.getByRole('heading', { level: 1, name: subject.label, exact: true })).toBeVisible();
  await browserExpect(reader.getByText(subject.text, { exact: true })).toBeVisible();
  const readerUrl = page.url();
  const { type } = subject;
  stage('literary reader', {
    id: subject.id,
    type,
    url: new URL(readerUrl).pathname,
    originalText: subject.text,
  });

  const shelfLink = await revealShelfLink(page);
  await browserExpect(shelfLink).toBeVisible();
  const href = await shelfLink.getAttribute('href');
  expect(href).toBeTruthy();
  expect(exactType(new URL(href!, fixture.stack.web).href)).toBe(type);
  readerMemory('before reader Library visit', page);
  await followBookLink(page, shelfLink, `reader shelf handoff ${type}`);
  const shelf = page;
  readerMemory('reader Library hydrated', shelf);
  await assertPlannedShelf(shelf, type);
  stage('reader exact-type shelf', {
    type,
    subjectId: subject.id,
    address: `${new URL(shelf.url()).pathname}${new URL(shelf.url()).search}`,
  });
  return { readerUrl, shelf };
}

function watchBookResult(page: Page, href: string) {
  const watch = ({ resultLinks, href }: { resultLinks: string; href: string }) => {
    const selector = `${resultLinks}[href=${CSS.escape(href)}]`;
    const report = {
      replacements: 0,
      detachments: 0,
      frames: 0,
      missingFrames: 0,
      layoutChanges: 0,
      longestStableRun: 0,
    };
    let current: Element | null = null;
    let previous: Element | null = null;
    let box: number[] | undefined;
    let stableRun = 0;
    let frameId: number;
    const observe = () => {
      const next = document.querySelector(selector);
      if (next === current) return;
      if (current && !current.isConnected) report.detachments++;
      if (next && previous && next !== previous) report.replacements++;
      if (next) previous = next;
      current = next;
      box = undefined;
      stableRun = 0;
    };
    const sample = () => {
      observe();
      report.frames++;
      if (current) {
        const { x, y, width, height } = current.getBoundingClientRect();
        const next = [x, y, width, height];
        const unchanged = box && next.every((value, index) => value === box![index]);
        if (box && !unchanged) report.layoutChanges++;
        stableRun = width && height ? (unchanged ? stableRun + 1 : 1) : 0;
        report.longestStableRun = Math.max(report.longestStableRun, stableRun);
        box = next;
      } else report.missingFrames++;
      frameId = requestAnimationFrame(sample);
    };
    const observer = new MutationObserver(observe);
    observe();
    observer.observe(document.documentElement, { childList: true, subtree: true });
    frameId = requestAnimationFrame(sample);
    const stop = () => {
      clearTimeout(deadline);
      observer.disconnect();
      cancelAnimationFrame(frameId);
      return { ...report, visibility: document.visibilityState, focused: document.hasFocus() };
    };
    const deadline = window.setTimeout(stop, 45_000);
    return stop;
  };
  return page.evaluateHandle(watch, { resultLinks: `${searchResultsSelector} ${searchResultLinkSelector}`, href });
}

async function returnToSearch(page: Page, subject: BookCatalogueIdentity, marker: string, searchUrl: string) {
  const { type } = subject;
  await page.goBack({ waitUntil: 'domcontentloaded' });
  if (type === 'schema:Book') readerMemory('reader Back arrived at Search', page);
  await browserExpect(page).toHaveURL(new URL(searchUrl, fixture.stack.web).href);
  await pageReady(page, `Search return after ${type} reader`);
  const url = assertSearchAddress(page.url(), fixture.stack.web, type, marker);
  await assertSearchResult(page, subject, marker);
  if (type === 'schema:Book') readerMemory('reader Back restored typed Search', page);
  return { type, url, subjectId: subject.id };
}

async function readNativeEntry(
  subjectId: string,
  persona: string,
): Promise<{ subjectId: string; state: string; revision: number }> {
  const path = `/v1/libraryEntries/${encodeURIComponent(subjectId)}?view=FULL`;
  const response = await fixture.stack.kernel(path, undefined, persona);
  const text = await response.text();
  if (response.status !== 200)
    throw new Error(`GET ${path} as ${persona} expected HTTP 200, received HTTP ${response.status}: ${text}`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`GET ${path} as ${persona} returned invalid JSON: ${text.slice(0, 400)}`, { cause: error });
  }
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !('libraryEntry' in parsed) ||
    !parsed.libraryEntry ||
    typeof parsed.libraryEntry !== 'object'
  )
    throw new Error(`GET ${path} as ${persona} returned no Library entry`);
  const entry = parsed.libraryEntry as { subjectId?: unknown; state?: unknown; revision?: unknown };
  if (
    typeof entry.subjectId !== 'string' ||
    typeof entry.state !== 'string' ||
    typeof entry.revision !== 'number' ||
    !Number.isSafeInteger(entry.revision)
  )
    throw new Error(`GET ${path} as ${persona} returned an invalid Library entry`);
  return { subjectId: entry.subjectId, state: entry.state, revision: entry.revision };
}

async function runBookCatalogueJourney(): Promise<void> {
  const { stack, auth, marker, subjects, states } = fixture;
  const alice = await auth.signIn('alice', { returnTo: '/en/books' });
  const books = alice.continueOnPage();
  await auth.settlePageApp();
  expect(auth.pageAppProcess(), 'Auth UI retired before opening the Books shelves').toBeUndefined();
  await pageReady(books, 'localized Books entry');
  expect(new URL(books.url()).pathname).toBe('/en/books');
  await browserExpect(books.locator('[data-slot="book-catalogue"]')).toBeVisible();
  stage('Books entry', { hydrated: true, url: new URL(books.url()).pathname, locale: 'en' });

  await openBooksCatalogue(books, stack.web);
  const bookPageShelfLinks = books.locator('[data-slot="book-catalogue-personal"] a[href*="type="]');
  await browserExpect(bookPageShelfLinks).toHaveCount(3);
  for (const type of types) {
    const link = bookPageShelfLinks.nth(types.indexOf(type));
    const href = await link.getAttribute('href');
    expect(href).toBeTruthy();
    expect(exactType(new URL(href!, stack.web).href)).toBe(type);
    await followBookLink(books, link, `Books shelf handoff ${type}`);
    const shelf = books;
    await assertPlannedShelf(shelf, type);
    stage('Books exact-type shelf', {
      type,
      address: `${new URL(shelf.url()).pathname}${new URL(shelf.url()).search}`,
    });
    const catalogueStart = type === types.at(-1) ? (await stack.sampleKernelRequests()).length : undefined;
    await shelf.goBack({ waitUntil: 'domcontentloaded' });
    await browserExpect(books.locator('[data-slot="book-catalogue"]')).toBeVisible();
    if (catalogueStart !== undefined) {
      for (const work of [subjects.book, subjects.namesake]) {
        const card = exactSearchLink(books, work.id);
        await browserExpect(card).toBeVisible({ timeout: 20_000 });
        await browserExpect(card).toContainText(work.label);
      }
      const reads = (await stack.sampleKernelRequests())
        .slice(catalogueStart)
        .filter(({ fixtureRequest, url }) => !fixtureRequest && url === '/v1/subjects:search')
        .map(({ responseStatus }) => ({ responseStatus }));
      stage('Books Catalogue on Back', { reads });
    }
  }

  const searchForm = books.locator('[data-header-search] form');
  await searchForm.getByRole('searchbox').fill(marker);
  const origin = new URL(stack.web).origin;
  const browserResponses: SearchResponse[] = [];
  const observeSearchResponse = (response: Response) => {
    const url = new URL(response.url());
    if (url.origin !== origin) return;
    const request = response.request();
    if ((url.pathname === '/en/search' || url.pathname === '/en') && request.isNavigationRequest())
      browserResponses.push({
        boundary: 'document',
        path: `${url.pathname}${url.search}`,
        method: request.method(),
        status: response.status(),
      });
    else if (url.pathname.startsWith('/_serverFn/') && browserResponses.length < 12)
      browserResponses.push({ boundary: 'server function', status: response.status() });
  };
  const formSearch = books;
  let formSearchUrl: string;
  const beforeSubmit = (await stack.sampleKernelRequests()).length;
  books.context().on('response', observeSearchResponse);
  try {
    await searchForm.getByRole('searchbox').press('Enter');
    await formSearch.waitForURL((url) => url.pathname === '/en/search', { waitUntil: 'domcontentloaded' });
    await pageReady(formSearch, 'Books search handoff');
    formSearchUrl = assertSearchAddress(formSearch.url(), stack.web, subjects.book.type, marker);
    const documents = browserResponses.filter((response) => response.boundary === 'document');
    const entry = documents.find(({ path }) => new URL(path, origin).pathname === '/en/search');
    if (!entry) throw new Error('The Books search form did not reach the /en/search document');
    expect(entry).toMatchObject({ method: 'GET', status: 200 });
    const submittedFields = new URL(entry.path, origin).searchParams;
    expect(submittedFields.getAll('q')).toEqual([marker]);
    expect(submittedFields.getAll('type')).toEqual([subjects.book.type]);
    expect(documents).toHaveLength(1);
    await assertSearchResult(formSearch, subjects.book, marker);
    const reads = (await stack.sampleKernelRequests())
      .slice(beforeSubmit)
      .filter(
        ({ url, fixtureRequest }) =>
          !fixtureRequest && (url === '/v1/subjects:search' || url === '/v1/subjects:facets'),
      )
      .map(({ method, url, responseStatus }) => ({ method, url, responseStatus }));
    if (reads.length !== 1) stage('Books submitted Search reads', { reads });
    expect(reads).toEqual([{ method: 'POST', url: '/v1/subjects:search', responseStatus: 200 }]);
    stage('Books search', {
      reads,
      url: formSearchUrl,
      query: marker,
      type: subjects.book.type,
      documents,
      fixtureIdentity: { id: subjects.book.id, type: subjects.book.type },
      nativeDefaultHits: fixture.search.subjects.map(({ id, type }) => ({ id, type })),
    });
  } catch (error) {
    await reportBookSearchFailure(browserResponses).catch((diagnosticError) =>
      stage('Books search diagnostic', {
        error: diagnosticError instanceof Error ? diagnosticError.name : 'unknown',
      }),
    );
    throw error;
  } finally {
    books.context().off('response', observeSearchResponse);
  }

  const { readerUrl: bookReaderUrl, shelf: bookShelf } = await openReaderShelf(formSearch, subjects.book, true);
  await bookShelf.goBack({ waitUntil: 'domcontentloaded' });
  await browserExpect(books).toHaveURL(bookReaderUrl);
  const searches = [await returnToSearch(formSearch, subjects.book, marker, formSearchUrl)];
  await books.goForward({ waitUntil: 'domcontentloaded' });
  await browserExpect(books).toHaveURL(bookReaderUrl);
  await books.goForward({ waitUntil: 'domcontentloaded' });
  await assertPlannedShelf(books, subjects.book.type);

  const actions = bookShelfActions(bookShelf, subjects.book);
  await browserExpect(actions).toBeVisible();
  await stack.syncKernelRequests();
  const requestStart = stack.kernelRequests().length;
  await openPrivateBookStatus(bookShelf, subjects.book);
  const completedChoice = bookShelf.getByRole('menuitemradio', { name: states.bookCompleted.label, exact: true });
  await browserExpect(completedChoice).toBeVisible();
  await browserExpect(completedChoice).toHaveAttribute('aria-checked', 'false');
  await completedChoice.click();
  await browserExpect(
    exactShelfRow(bookShelf, subjects.book).getByText(`Saved as ${states.bookCompleted.label} in Library`, {
      exact: true,
    }),
  ).toBeVisible();
  await assertPrivateBookState(bookShelf, subjects.book, states.bookCompleted);
  await stack.syncKernelRequests();
  const changePath = `/v1/libraryEntries/${encodeURIComponent(subjects.book.id)}`;
  const change = stack
    .kernelRequests()
    .slice(requestStart)
    .find((request) => !request.fixtureRequest && request.method === 'PUT' && request.url === changePath);
  if (!change) throw new Error(`The shelf command UI did not send PUT ${changePath} to the native API`);
  const command = change.libraryStateCommand;
  expect(command).toEqual({ state: states.bookCompleted.id, revision: fixture.initialBookEntry.revision });
  expect(change.responseStatus).toBe(200);
  const acknowledgement = change.libraryStateAcknowledgement;
  expect(acknowledgement).toEqual({ state: states.bookCompleted.id, revision: fixture.initialBookEntry.revision + 1 });

  const readback = await readNativeEntry(subjects.book.id, 'alice');
  expect(readback.subjectId).toBe(subjects.book.id);
  expect(readback.state).toBe(states.bookCompleted.id);
  expect(readback.revision).toBe(fixture.initialBookEntry.revision + 1);
  stage('Library command and independent native readback', {
    command: { method: change.method, path: change.url, ...command },
    acknowledgement: { status: change.responseStatus, ...acknowledgement },
    readback: { subjectId: readback.subjectId, state: readback.state, revision: readback.revision },
  });

  await actions.click();
  await bookShelf.getByRole('menuitem', { name: 'Work details', exact: true }).click();
  await waitForBookReader(bookShelf, subjects.book);
  await browserExpect(
    bookShelf.getByRole('heading', { level: 1, name: subjects.book.label, exact: true }),
  ).toBeVisible();
  const updatedShelfLink = await revealShelfLink(bookShelf);
  await followBookLink(bookShelf, updatedShelfLink, 'return to current Book shelf');
  const currentShelf = bookShelf;
  await assertShelfPage(currentShelf, 'schema:Book');
  await assertPrivateBookState(currentShelf, subjects.book, states.bookCompleted);
  await books.goto(new URL('/en/books', origin).href, { waitUntil: 'domcontentloaded' });
  await openBooksCatalogue(books, stack.web);
  stage('return to current personal state', {
    book: subjects.book.id,
    exactType: 'schema:Book',
    state: states.bookCompleted,
    revision: readback.revision,
    originalBooksVisit: new URL(books.url()).pathname,
  });

  for (const type of types) {
    const scope = books.locator('[data-slot="book-catalogue"] [data-search-scope]');
    await scope.click();
    const row = books.locator(`[data-book-type="${type}"]`);
    const browse = row.getByRole('link');
    await browserExpect(browse).toBeVisible();
    const href = await browse.getAttribute('href');
    expect(href).toBeTruthy();
    const browseAddress = new URL(href!, stack.web);
    expect(browseAddress.pathname).toBe('/en/books');
    expect(browseAddress.searchParams.get('view')).toBe('catalogue');
    expect(browseAddress.searchParams.getAll('type')).toEqual([type]);
    await followBookLink(books, browse, `released-type browse ${type}`);
    const browsePage = books;
    await scope.click();
    await browserExpect(browse).toHaveAttribute('aria-current', 'page');
    await books.keyboard.press('Escape');
    await browserExpect(scope).toBeFocused();
    await browserExpect(browsePage.locator(searchResultsSelector)).toBeVisible();
    // Submit the title through the current catalogue's header to exercise the real GET and Back.
    const input = browsePage.locator('[data-header-search] form').getByRole('searchbox');
    await input.fill(marker);
    const [queryResponse] = await Promise.all([
      browsePage.waitForResponse(
        (response) => response.request().isNavigationRequest() && new URL(response.url()).pathname === '/en/search',
      ),
      input.press('Enter'),
    ]);
    if (queryResponse?.status() !== 200)
      throw new Error(`canonical Search for ${type} expected HTTP 200, received ${queryResponse?.status() ?? 'none'}`);
    await pageReady(browsePage, `canonical Search for ${type}`);
    const subject =
      type === 'schema:Book' ? subjects.book : type === 'schema:BookSeries' ? subjects.series : subjects.edition;
    const searchUrl = assertSearchAddress(browsePage.url(), stack.web, type, marker);
    await assertSearchResult(browsePage, subject, marker);
    stage('released-type Search', {
      type,
      url: searchUrl,
      query: marker,
      identity: { id: subject.id, type: subject.type },
      response: queryResponse.status(),
    });
    if (type === 'schema:BookSeries') await assertSeriesSearchReturn(browsePage, subjects);
    if (type !== 'schema:Book') {
      const { shelf } = await openReaderShelf(browsePage, subject);
      await shelf.goBack({ waitUntil: 'domcontentloaded' });
      searches.push(await returnToSearch(browsePage, subject, marker, searchUrl));
    }
    await browsePage.goBack({ waitUntil: 'domcontentloaded' });
    await browserExpect(books).toHaveURL(new URL(href!, stack.web).href);
    await browsePage.goBack({ waitUntil: 'domcontentloaded' });
    await browserExpect(books.locator('[data-slot="book-catalogue"]')).toBeVisible();
  }

  await browserExpect(books.locator('[data-slot="book-catalogue"]')).toBeVisible();
  expect(new URL(books.url()).pathname).toBe('/en/books');
  stage('returned through Search to Books', {
    books: new URL(books.url()).pathname,
    searches,
  });
  await assertBookIsbnReturn(books, fixture);
  // Retire Alice's browser context and drain the host observer before taking the anonymous baseline.
  await alice.context.close();
  await assertAnonymousBookDetail(stack, auth, bookReaderUrl, subjects.book, [
    states.bookCompleted.label,
    states.bookPlanned.label,
  ]);
  await assertBookShelfSignInReturn(stack, auth, subjects.book, states.bookPlanned);
}

nativeTest(
  'Books uses canonical Search, exact literary identities and exact-type personal Library visits',
  720_000,
  async () => {
    verdicts.ui = { outcome: 'running' };
    await persistVerdicts();
    await completeBookCatalogueAcceptance(coldFailure, runBookCatalogueJourney, async (verdict) => {
      verdicts.ui = verdict;
      await persistVerdicts();
    });
  },
  lifecycle,
);
