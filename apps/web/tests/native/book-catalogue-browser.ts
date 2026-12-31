import { expect } from 'bun:test';
import { expect as browserExpect } from 'playwright/test';
import type { Locator, Page } from 'playwright';
import type {
  BookCatalogueIdentity,
  BookCatalogueJourneyFixture,
  BookCatalogueType,
  NativeState,
} from './book-catalogue-journey-fixture.ts';

export const searchResultsSelector = '[data-search-page] [data-search-results]';
export const searchResultLinkSelector = 'a:is([data-slot="list-row-link"], [data-slot="cover-card-title"])[href]';

export function subjectPathPrefix(id: string): string {
  return `/en/subjects/${encodeURIComponent(id)}/`;
}

export function assertSearchAddress(href: string, web: string, type: BookCatalogueType, query?: string): string {
  const address = new URL(href);
  expect(address.origin).toBe(new URL(web).origin);
  expect(address.pathname).toBe('/en/search');
  expect(address.hash).toBe('');
  const fields = address.searchParams;
  expect(fields.getAll('q')).toEqual(query === undefined ? [] : [query]);
  expect(fields.getAll('type')).toEqual([type]);
  return `${address.pathname}${address.search}`;
}

export function exactSearchLink(page: Page, id: string): Locator {
  return page.locator(searchResultsSelector).locator(`${searchResultLinkSelector}[href^="${subjectPathPrefix(id)}"]`);
}

export async function assertAppliedSearch(page: Page, query: string, type: BookCatalogueType): Promise<void> {
  await browserExpect(page.locator(searchResultsSelector)).toBeVisible();
  const coverage = page.locator('[data-search-page] [data-search-coverage]');
  const options = coverage.locator('button').first();
  await browserExpect(options).toBeVisible({ timeout: 20000 });
  if (query) {
    await options.click();
    await browserExpect(page.locator('[data-search-criteria]')).toContainText(query);
    await page.keyboard.press('Escape');
    await browserExpect(options).toBeFocused();
  }
  // Ordering resubmits the executed type even when the Filters draft has changed.
  const sort = page.locator('button[data-search-order]');
  await sort.click();
  const ranked = page.locator('[role="menu"], [role="dialog"]').locator('a[href*="sort=rating"]');
  await browserExpect(ranked).toBeVisible();
  const target = new URL((await ranked.getAttribute('href'))!, page.url()).searchParams;
  expect(target.get('type')).toBe(type);
  expect(target.get('q') ?? '').toBe(query);
  expect(target.has('cursor')).toBe(false);
  await page.keyboard.press('Escape');
  await browserExpect(sort).toBeFocused();
}

export function bookCatalogueStage(name: string, evidence: Record<string, unknown>): void {
  console.info('book-catalogue-journey-stage', JSON.stringify({ stage: name, ...evidence }));
}

export async function pageReady(page: Page, stageName: string): Promise<void> {
  page.setDefaultTimeout(45_000);
  try {
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
  } catch (error) {
    const body = await page
      .locator('body')
      .innerText()
      .catch(() => 'body unavailable');
    throw new Error(`${stageName}: page did not hydrate at ${page.url()}; body=${body.slice(0, 500)}`, {
      cause: error,
    });
  }
}

export function exactType(address: string): string | null {
  return new URL(address).searchParams.get('type');
}

export function problemCode(body: unknown): string | undefined {
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return;
    }
  }
  if (body === null || typeof body !== 'object' || !('code' in body)) return;
  return typeof body.code === 'string' && /^[a-z0-9_]{1,64}$/u.test(body.code) ? body.code : undefined;
}

export async function openBooksCatalogue(page: Page, web: string): Promise<void> {
  await browserExpect(page).toHaveURL(new URL('/en/books', web).href);
  const catalogue = page
    .getByRole('navigation', { name: 'Books', exact: true })
    .getByRole('link', { name: 'Catalogue', exact: true });
  await followBookLink(page, catalogue, 'Books Catalogue');
  await browserExpect(page).toHaveURL(new URL('/en/books?view=catalogue', web).href);
  await browserExpect(page.locator('[data-slot="book-catalogue"] [data-search-scope]')).toBeVisible();
}

export async function followBookLink(page: Page, link: Locator, label: string): Promise<void> {
  const href = await link.getAttribute('href');
  if (!href) throw new Error(`Missing destination for ${label}`);
  const destination = new URL(href, page.url());
  await link.click();
  await page.waitForURL(destination.href, { waitUntil: 'domcontentloaded' });
  await pageReady(page, label);
}

/** A copied Series address can focus the same volume. Only the original entry preserves Back to Search. */
export async function assertSeriesSearchReturn(
  page: Page,
  { series, book, namesake }: BookCatalogueJourneyFixture['subjects'],
) {
  const result = exactSearchLink(page, series.id).and(page.locator('a[data-slot="list-row-link"]'));
  const volume = (id: string) =>
    page.locator(
      `[data-slot="literary-series-preview"] [role="listitem"] a[data-slot="cover-card-title"][href^="${subjectPathPrefix(id)}"]`,
    );
  const original = await page.evaluateHandle(() => document);
  const entry = async (step: string) => {
    const same = await page.evaluate((source) => source === document, original).catch(() => false);
    expect(same, `${step} keeps the filtered Search document`).toBe(true);
    const visit = await page.evaluate(() => ({
      url: location.href,
      key: history.state?.__TSR_key,
      index: history.state?.__TSR_index,
    }));
    expect(visit.key).toBeTruthy();
    expect(Number.isSafeInteger(visit.index)).toBe(true);
    return visit;
  };
  const open = async (link: Locator, step: string) => {
    await browserExpect(link).toBeVisible();
    const origin = await entry(step);
    const href = await link.getAttribute('href');
    const top = await link.evaluate((title) => {
      title.scrollIntoView({ block: 'center', behavior: 'instant' });
      return title.getBoundingClientRect().top;
    });
    await followBookLink(page, link, step);
    const next = await entry(step);
    expect(next.index).toBe(origin.index + 1);
    expect(next.key !== origin.key, `${step} has its own history entry`).toBe(true);
    return async () => {
      await browserExpect(page).toHaveURL(origin.url);
      const restored = await entry(`Return from ${step}`);
      expect(restored.key === origin.key, `Return from ${step} restores its opener`).toBe(true);
      expect(restored.index).toBe(origin.index);
      await browserExpect(link).toHaveAttribute('href', href!);
      await browserExpect(link).toBeFocused();
      await browserExpect
        .poll(async () => Math.abs((await link.evaluate((title) => title.getBoundingClientRect().top)) - top))
        .toBeLessThan(2);
    };
  };
  try {
    const searchRestored = await open(result, 'ranked Series');
    // Both membership titles are identical. Only the selected Work's link names its statement and target.
    await browserExpect(volume(namesake.id)).toHaveText(namesake.label);
    const seriesRestored = await open(volume(book.id), 'Series Work');
    const via = new URL(page.url()).searchParams.get('via');
    expect(via).toBeTruthy();
    const fallback = new URL(via!, page.url());
    expect(fallback.pathname.startsWith(subjectPathPrefix(series.id))).toBe(true);
    expect(fallback.searchParams.get('focus')?.endsWith(`:${book.id}`)).toBe(true);
    const back = page.getByRole('link', { name: 'Back to the series', exact: true });
    await browserExpect(back).toHaveAttribute('href', via!);
    await back.click();
    await seriesRestored();
    await page.goBack({ waitUntil: 'domcontentloaded' });
    await searchRestored();
    bookCatalogueStage('Series membership returned to filtered Search', { sameDocument: true, restoredEntries: 2 });
  } finally {
    await original.dispose();
  }
}

/** Follow the installed Books, Search and bibliography controls to the Work that owns the Reader visit. */
export async function openBookThroughEdition(
  books: Page,
  web: string,
  book: Pick<BookCatalogueIdentity, 'id' | 'label'>,
  editions: readonly [BookCatalogueIdentity, BookCatalogueIdentity],
  observe?: (step: string, elapsedMs: number) => void,
): Promise<Page> {
  const booksUrl = new URL('/en/books', web).href;
  await browserExpect(books).toHaveURL(booksUrl);
  const form = books.locator('[data-header-search] form');
  await form.getByRole('searchbox').fill(book.label);
  let started = performance.now();
  await form.getByRole('searchbox').press('Enter');
  const search = books;
  await search.waitForURL((url) => url.pathname === '/en/search', { waitUntil: 'domcontentloaded' });
  await pageReady(search, 'Books title search');
  const searchUrl = search.url();
  const searchAddress = assertSearchAddress(searchUrl, web, 'schema:Book', book.label);
  const result = exactSearchLink(search, book.id);
  const checkResult = async () => {
    await assertAppliedSearch(search, book.label, 'schema:Book');
    await browserExpect(result).toHaveText(book.label);
    await browserExpect(result).toBeVisible();
    for (const edition of editions) await browserExpect(exactSearchLink(search, edition.id)).toHaveCount(0);
  };
  await checkResult();
  observe?.('title to exact work result', performance.now() - started);
  const workHeading = search.getByRole('heading', { level: 1, name: book.label, exact: true });
  started = performance.now();
  await result.click();
  await browserExpect(workHeading).toBeVisible();
  const workUrl = search.url();
  expect(new URL(workUrl).pathname.startsWith(subjectPathPrefix(book.id))).toBe(true);
  observe?.('result to Work', performance.now() - started);
  started = performance.now();
  await search.goBack({ waitUntil: 'domcontentloaded' });
  await browserExpect(search).toHaveURL(searchUrl);
  await checkResult();
  observe?.('Back to exact result', performance.now() - started);
  started = performance.now();
  await search.goForward({ waitUntil: 'domcontentloaded' });
  await browserExpect(search).toHaveURL(workUrl);
  await browserExpect(workHeading).toBeVisible();
  observe?.('Forward to Work', performance.now() - started);

  started = performance.now();
  const moreViews = search.locator('[data-slot="subject-other-views"]');
  await moreViews.locator(':scope > summary').click();
  await moreViews.locator('a[data-view="editions"]').click();
  await search.waitForURL(
    (url) => url.pathname.startsWith(subjectPathPrefix(book.id)) && url.pathname.endsWith('/editions'),
  );
  const editionsUrl = search.url();
  const bibliography = search.locator('[data-slot="literary-window"][data-direction="inverse"]');
  const choices = editions.map(({ id, label }) =>
    bibliography
      .getByRole('link', { name: label, exact: true })
      .and(search.locator(`a[href^="${subjectPathPrefix(id)}"]`)),
  );
  for (const link of choices) await browserExpect(link).toBeVisible();
  observe?.('Work to both Editions', performance.now() - started);
  const selected = editions[1];
  const selectedLink = choices[1]!;
  started = performance.now();
  await followBookLink(search, selectedLink, 'selected exact Edition');
  const edition = search;
  await browserExpect(edition.getByRole('heading', { level: 1, name: selected.label, exact: true })).toBeVisible();
  const editionUrl = new URL(edition.url());
  expect(editionUrl.pathname.startsWith(subjectPathPrefix(selected.id))).toBe(true);
  const via = editionUrl.searchParams.get('via');
  expect(via).toBeTruthy();
  expect(new URL(via!, web).pathname).toBe(new URL(editionsUrl).pathname);
  observe?.('selected Edition', performance.now() - started);

  await edition.locator('[data-slot="book-more-actions"] [data-slot="content-action-trigger"]').click();
  await edition
    .locator('[data-slot="menu-entry-label"]')
    .and(edition.getByText('Details', { exact: true }))
    .click();
  const details = edition.getByRole('dialog', { name: 'Details', exact: true });
  const workLink = details
    .getByRole('link', { name: book.label, exact: true })
    .and(edition.locator(`a[href^="${subjectPathPrefix(book.id)}"]`));
  await browserExpect(workLink, 'The selected Edition discloses its exact Work link').toBeVisible();
  started = performance.now();
  await workLink.click();
  await edition.waitForURL((url) => url.pathname === new URL(workUrl).pathname);
  await browserExpect(edition.getByRole('heading', { level: 1, name: book.label, exact: true })).toBeVisible();
  observe?.('Edition to original Work', performance.now() - started);
  bookCatalogueStage('Book title and exact Edition returned to Work', {
    search: searchAddress,
    work: book.id,
    editions: editions.map(({ id, type, label }) => ({ id, type, label })),
    selectedEdition: selected.id,
    editionAddress: editionUrl.pathname,
    editionReturn: via,
    workReturn: new URL(edition.url()).pathname,
  });
  return edition;
}

export async function assertShelfPage(page: Page, type: BookCatalogueType): Promise<void> {
  expect(new URL(page.url()).pathname).toBe('/en/library');
  expect(exactType(page.url())).toBe(type);
  await browserExpect(page.getByRole('main')).toBeVisible();
}

/** Shelf navigation names every state; only the exact subject row witnesses its personal state. */
export function exactShelfRow(page: Page, subject: Pick<BookCatalogueIdentity, 'id' | 'label'>): Locator {
  const primary = page
    .getByRole('link', { name: subject.label, exact: true })
    .and(page.locator(`a[href^="/en/subjects/${encodeURIComponent(subject.id)}/"]`));
  return page
    .getByRole('main')
    .locator('[data-slot="list-row"], [data-slot="cover-card"], tr')
    .filter({ has: primary });
}

export function bookShelfActions(page: Page, book: BookCatalogueIdentity): Locator {
  return exactShelfRow(page, book).getByRole('button', { name: `Actions for ${book.label}`, exact: true });
}

export async function openPrivateBookStatus(page: Page, book: BookCatalogueIdentity) {
  await bookShelfActions(page, book).click();
  const status = page.getByRole('menuitem', { name: 'Change status · Private', exact: true });
  // The desktop submenu opens on hover and ignores mouse presses.
  await status.hover();
  await browserExpect(status).toHaveAttribute('aria-expanded', 'true');
  return status;
}

/** Book tiles expose the current state through the checked menu choice. Leave it untouched. */
export async function assertPrivateBookState(page: Page, book: BookCatalogueIdentity, state: NativeState) {
  const title = exactShelfRow(page, book).getByRole('link', { name: book.label, exact: true });
  await browserExpect(title).toBeVisible();
  const status = await openPrivateBookStatus(page, book);
  const current = page.getByRole('menuitemradio', { name: state.label, exact: true });
  await browserExpect(current).toBeVisible();
  await browserExpect(current).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await browserExpect(current).toBeHidden();
  await page.keyboard.press('Escape');
  await browserExpect(status).toBeHidden();
  return title;
}
