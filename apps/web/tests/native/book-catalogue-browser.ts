import { expect } from 'bun:test';
import { expect as browserExpect } from 'playwright/test';
import type { Locator, Page } from 'playwright';
import { readSearchOverlay } from '../../src/search/search-overlay-address.ts';
import type { BookCatalogueIdentity, BookCatalogueType } from './book-catalogue-journey-fixture.ts';

export const searchResultsSelector = '#header-search-results';
export const searchResultLinkSelector = 'a:is([data-slot="list-row-link"], [data-slot="cover-card-title"])[href]';

export function subjectPathPrefix(id: string): string {
  return `/en/subjects/${encodeURIComponent(id)}/`;
}

export function assertSearchAddress(href: string, web: string, type: BookCatalogueType, query?: string): string {
  const address = new URL(href);
  expect(address.origin).toBe(new URL(web).origin);
  expect(address.pathname).toBe('/en');
  expect(address.search).toBe('');
  const overlay = readSearchOverlay(address.hash);
  if (!overlay) throw new Error(`Expected a Home Search overlay at ${href}`);
  expect(overlay.filters).toBe(false);
  expect(overlay.zone).toBeUndefined();
  const fields = new URLSearchParams(overlay.search);
  expect(fields.getAll('q')).toEqual(query === undefined ? [] : [query]);
  expect(fields.getAll('type')).toEqual([type]);
  return `${address.pathname}${address.hash}`;
}

export function exactSearchLink(page: Page, id: string): Locator {
  return page.locator(searchResultsSelector).locator(`${searchResultLinkSelector}[href^="${subjectPathPrefix(id)}"]`);
}

export async function assertAppliedSearch(page: Page, query: string, type: BookCatalogueType): Promise<void> {
  await browserExpect(page.locator(searchResultsSelector)).toBeVisible();
  const coverage = page.locator('[data-search-overlay-results] [data-search-coverage]');
  // Search renders this disclosure from the completed response and retains the raw Type.
  await browserExpect(coverage.locator('code'), 'executed Search query and Type').toHaveText([query, type], {
    timeout: 20_000,
  });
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

export async function openNewTabFromLink(
  page: Page,
  link: Locator,
  label: string,
  onOpen?: (popup: Page) => void,
): Promise<Page> {
  const [opened] = await Promise.all([page.context().waitForEvent('page'), link.click()]);
  onOpen?.(opened);
  await opened.waitForLoadState('domcontentloaded');
  await pageReady(opened, label);
  return opened;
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
  const form = books.locator('form[data-slot="book-catalogue-search"]');
  await form.locator('input[name="q"]').fill(book.label);
  let started = performance.now();
  const [search] = await Promise.all([
    books.context().waitForEvent('page'),
    form.locator('button[type="submit"]').click(),
  ]);
  await search.waitForLoadState('domcontentloaded');
  await pageReady(search, 'Books title search');
  await browserExpect(books).toHaveURL(booksUrl);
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
  await books.close();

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
  await browserExpect(selectedLink).toHaveAttribute('target', '_blank');
  started = performance.now();
  const edition = await openNewTabFromLink(search, selectedLink, 'selected exact Edition');
  await browserExpect(edition.getByRole('heading', { level: 1, name: selected.label, exact: true })).toBeVisible();
  const editionUrl = new URL(edition.url());
  expect(editionUrl.pathname.startsWith(subjectPathPrefix(selected.id))).toBe(true);
  const via = editionUrl.searchParams.get('via');
  expect(via).toBeTruthy();
  expect(new URL(via!, web).pathname).toBe(new URL(editionsUrl).pathname);
  await browserExpect(search).toHaveURL(editionsUrl);
  observe?.('selected Edition', performance.now() - started);
  await search.close();

  await edition.locator('[data-slot="book-more-actions"] [data-slot="content-action-trigger"]').click();
  await edition.locator('[data-slot="menu-entry-label"]').and(edition.getByText('Details', { exact: true })).click();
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
