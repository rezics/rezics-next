import { expect } from 'bun:test';
import { expect as browserExpect } from 'playwright/test';
import type { Locator, Page } from 'playwright';
import { bookCatalogueStage as stage, followBookLink, pageReady, subjectPathPrefix } from './book-catalogue-browser.ts';
import { createBookCatalogueEdition, type BookCatalogueJourneyFixture } from './book-catalogue-journey-fixture.ts';
import { closeGeneralSearch, pickerSubjectIds } from './book-picker.ts';
import { createSubject } from './catalogue-relations-fixture.ts';
import { launchPrivateBrowser } from './private-browser.ts';
import type { NativeWebStack } from './stack.ts';

const isbn = '9780306406157';
const intake = '[data-slot="book-isbn-intake"][aria-busy="false"]';
const field = (page: Page) => page.locator('[data-header-search] form').getByRole('searchbox');
const action = (page: Page, id: string, kind: 'edition' | 'copy') =>
  page.locator(`[data-isbn-edition="${id}"] a[data-isbn-action="${kind}"]`);

// Keep the native page small and give every candidate the same label prefix.
async function checkPickerScope({ stack, marker, subjects }: BookCatalogueJourneyFixture) {
  const prefix = `Native Book Catalogue ${marker}`;
  const movie = await createSubject(stack, 'schema:Movie', prefix + ': A crossing');
  const person = await createSubject(stack, 'schema:Person', prefix + ': Mara');
  const books = Object.values(subjects).map(({ id }) => id);
  async function choices(picker: 'subject' | 'work', ids: string[]) {
    await browserExpect
      .poll(() => pickerSubjectIds(stack, prefix, picker), {
        timeout: 60_000,
        message: `current ${picker} picker choices`,
      })
      .toEqual([...ids].sort());
  }
  await choices('subject', [...books, movie.id, person.id]);
  await choices('work', [...books, movie.id]);
  await closeGeneralSearch(stack);
  await choices('subject', books);
  await choices('work', books);
  return prefix;
}

async function withdraw(stack: NativeWebStack, id: string) {
  const response = await stack.kernel(
    `/v1/subjects/${id}:takedown`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) },
      body: JSON.stringify({
        notice: { complaint: 'Withdraw this ISBN edition', received_at: new Date().toISOString() },
      }),
    },
    'governor',
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ subject: id, visibility: 'taken_down' });
}

async function publicEditions(stack: NativeWebStack, ids: string[]) {
  await browserExpect
    .poll(
      async () => {
        const answer = await stack.kernel('/v1/subjects/isbn?isbn=' + isbn);
        expect(answer.status).toBe(200);
        const result = (await answer.json()) as { complete: boolean; editions: { id: string }[] };
        return result.complete && result.editions.map(({ id }) => id).sort();
      },
      { timeout: 60_000, message: 'current anonymous ISBN resolution' },
    )
    .toEqual([...ids].sort());
}

async function resultRows(page: Page, ids: string[]) {
  const result = page.locator(intake);
  await browserExpect(result.getByRole('heading', { level: 2 })).toContainText(isbn, { timeout: 30_000 });
  await browserExpect(result.locator('[data-isbn-edition]')).toHaveCount(ids.length);
  for (const id of ids) {
    await browserExpect(action(page, id, 'edition')).toBeVisible();
    await browserExpect(action(page, id, 'copy')).toBeVisible();
  }
  return page.evaluate(() => performance.timeOrigin);
}

async function backToBooks(page: Page, stack: NativeWebStack, ids: string[], focus: Locator, priorDocument?: number) {
  await stack.syncKernelRequests();
  const start = stack.kernelRequests().length;
  const destination = new URL('/en/books?isbn=' + isbn, stack.web).href;
  await page.goBack({ waitUntil: 'commit' });
  await page.waitForURL(destination, { waitUntil: 'commit' });
  await pageReady(page, 'Back to ISBN results');
  const documentTime = await resultRows(page, ids);
  if (priorDocument !== undefined) expect(documentTime).not.toBe(priorDocument);
  await browserExpect(focus).toBeFocused();
  await browserExpect(page).toHaveURL(destination);
  await stack.syncKernelRequests();
  const reads = stack
    .kernelRequests()
    .slice(start)
    .filter((request) => !request.fixtureRequest && new URL(request.url, stack.web).pathname === '/v1/subjects/isbn');
  expect(reads).toHaveLength(1);
  expect(reads[0]).toMatchObject({
    method: 'GET',
    url: '/v1/subjects/isbn?isbn=' + isbn,
    responseStatus: 200,
    authorization: null,
    session: null,
  });
  return documentTime;
}

export async function assertBookIsbnReturn(page: Page, fixture: BookCatalogueJourneyFixture) {
  const {
    stack,
    subjects: { book },
    marker,
  } = fixture;
  const prefix = await checkPickerScope(fixture);
  const edition = (name: string) =>
    createBookCatalogueEdition(
      stack,
      book.id,
      'The Last Ferry, ' + name,
      'The ' + name + ' printing of The Last Ferry.',
      marker,
      isbn,
    );
  const first = (await edition('hardcover')).id;
  const second = (await edition('paperback')).id;
  const both = [first, second];
  await publicEditions(stack, both);
  await field(page).fill('0-306-40615-2');
  await field(page).press('Enter');
  let documentTime = await resultRows(page, both);
  const open = async (reader: Page) => {
    await followBookLink(reader, action(reader, first, 'edition'), 'ISBN Edition');
    expect(new URL(reader.url()).pathname.startsWith(subjectPathPrefix(first))).toBe(true);
  };
  await open(page);
  documentTime = await backToBooks(page, stack, both, action(page, first, 'edition'), documentTime);

  await followBookLink(page, action(page, second, 'copy'), 'ISBN copy');
  expect(new URL(page.url()).searchParams.getAll('subjectId')).toEqual([second]);
  await page.getByRole('button', { name: 'Add a copy', exact: true }).click();
  const draft = page.getByRole('form', { name: 'Add a copy', exact: true });
  await browserExpect(draft.locator('input[name=subjectId]')).toHaveValue(second);
  await page.keyboard.press('Escape');
  await browserExpect(draft).toBeHidden();
  documentTime = await backToBooks(page, stack, both, action(page, second, 'copy'), documentTime);

  const status = (reader: Page) => reader.locator(intake + ' > [role=status]');
  const cache = await launchPrivateBrowser([stack.web], undefined, false, true);
  try {
    const guest = await cache.browser.newPage();
    await guest.addInitScript(() => {
      window.addEventListener('pageshow', (event) => {
        document.documentElement.dataset.isbnPersisted = String(event.persisted);
      });
    });
    await guest.goto(page.url(), { waitUntil: 'domcontentloaded' });
    await pageReady(guest, 'anonymous ISBN link');
    await resultRows(guest, both);
    await open(guest);
    await open(page);
    await withdraw(stack, first);
    await publicEditions(stack, [second]);
    await backToBooks(page, stack, [second], status(page), documentTime);
    await backToBooks(guest, stack, [second], status(guest));
    const persisted = await guest.locator('html').getAttribute('data-isbn-persisted');
    expect(['true', 'false']).toContain(persisted);
    stage('ISBN withdrawal on Back', { first, second, persisted: persisted === 'true' });
  } finally {
    await cache.close();
  }

  // Only a fresh submission should now open the single surviving Edition.
  await field(page).press('Enter');
  await page.waitForURL((url) => url.pathname.startsWith(subjectPathPrefix(second)));
  await pageReady(page, 'single ISBN match');
  documentTime = await backToBooks(page, stack, [second], action(page, second, 'edition'));
  await followBookLink(page, action(page, second, 'edition'), 'last ISBN Edition');
  await withdraw(stack, second);
  await publicEditions(stack, []);
  documentTime = await backToBooks(page, stack, [], status(page), documentTime);

  const contribute = page.locator(intake + ' a[href*="/catalogue/publication?"]');
  await followBookLink(page, contribute, 'ISBN contribution');
  await backToBooks(page, stack, [], contribute, documentTime);
  await followBookLink(page, contribute, 'choose a Book');
  await page.getByRole('main').getByRole('combobox').fill(prefix);
  const choices = page.getByRole('listbox').getByRole('option');
  await browserExpect(choices).toHaveCount(1, { timeout: 30_000 });
  await browserExpect(choices).toContainText(book.label);
  await choices.click();
  await browserExpect(page).toHaveURL(
    new URL(`/en/catalogue/publication?work=${book.id}&isbn=${isbn}`, stack.web).href,
  );
  await browserExpect(
    page.locator('[data-publication-property="schema:isbn"]').getByRole('textbox', { name: 'Value', exact: true }),
  ).toHaveValue(isbn, {
    timeout: 30_000,
  });
  stage('ISBN contribution with general Search closed', { isbn, book: book.id });
}
