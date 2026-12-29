import { expect } from 'bun:test';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { expect as browserExpect } from 'playwright/test';
import type { Locator, Page, Request } from 'playwright';
import { parseRetryAfterDeadline } from '../../src/kernel/retry-after.ts';
import { settledWithin } from './lifecycle.ts';
import {
  bookCatalogueStage as stage,
  followBookLink,
  pageReady,
  problemCode,
  subjectPathPrefix,
} from './book-catalogue-browser.ts';
import { createBookCatalogueEdition, type BookCatalogueJourneyFixture } from './book-catalogue-journey-fixture.ts';
import { closeGeneralSearch, pickerSubjectIds } from './book-picker.ts';
import { createSubject } from './catalogue-relations-fixture.ts';
import { launchPrivateBrowser } from './private-browser.ts';
import type { NativeKernelRequest, NativeWebStack } from './stack.ts';

const isbn = '9780306406157';
const intake = '[data-slot="book-isbn-intake"][aria-busy="false"]';
const contributionHref = '/en/catalogue/publication?isbn=' + isbn;
const contribution = (page: Page) => page.locator(intake + ' a[href="' + contributionHref + '"]');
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
  const isLookup = (request: NativeKernelRequest) =>
    !request.fixtureRequest && new URL(request.url, stack.web).pathname === '/v1/subjects/isbn';
  const destination = new URL('/en/books?isbn=' + isbn, stack.web).href;
  await page.goBack({ waitUntil: 'commit' });
  await page.waitForURL(destination, { waitUntil: 'commit' });
  await pageReady(page, 'Back to ISBN results');
  const documentTime = await resultRows(page, ids);
  if (priorDocument !== undefined) expect(documentTime).not.toBe(priorDocument);
  const focusStart = performance.now();
  try {
    await browserExpect(focus).toBeFocused();
    // An incomplete or unavailable read also has zero Edition rows. It must never offer contribution.
    if (!ids.length) expect(await contribution(page).isVisible()).toBe(true);
  } catch (error) {
    const elapsedMs = Math.round(performance.now() - focusStart);
    const [view, lookup] =
      (await settledWithin(
        Promise.allSettled([
          page.evaluate(
            ({ isbn, intake, href }) => {
              const result = document.querySelector(intake);
              const link = result?.querySelector('a[href="' + href + '"]');
              const active = document.activeElement;
              const bookmark = window.history.state?.bookIsbnReturn;
              return {
                contribution: !!link,
                retry: !!result?.querySelector('button'),
                focusedLink: !!link && active === link,
                focusedStatus: !!active && active === result?.querySelector('[role=status]'),
                resting: active === document.body || active === document.getElementById('main-content'),
                bookmarked: bookmark?.isbn === isbn && bookmark?.action === 'contribute',
              };
            },
            { isbn, intake, href: contributionHref },
          ),
          stack.sampleKernelRequests().then((requests) => {
            const reads = requests.slice(start).filter(isLookup);
            const read = reads[0];
            const code = problemCode(read?.failure?.body);
            return {
              count: reads.length,
              status: read?.responseStatus ?? 0,
              exact: read?.url === '/v1/subjects/isbn?isbn=' + isbn,
              refusal: [
                'semantic_not_ready',
                'overloaded',
                'partition_unavailable',
                'transaction_retry_exhausted',
                'deadline_exceeded',
                'rate_limited',
              ].find((value) => value === code),
            };
          }),
        ]),
        5_000,
      )) ?? [];
    stage('ISBN return focus failure', {
      elapsedMs,
      ...(view?.status === 'fulfilled' && view.value),
      ...(lookup?.status === 'fulfilled' && lookup.value),
    });
    throw error;
  }
  await browserExpect(page).toHaveURL(destination);
  await stack.syncKernelRequests();
  const reads = stack.kernelRequests().slice(start).filter(isLookup);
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

// A fresh ISBN answer can arrive before the Book suggestions reflect both withdrawals.
async function chooseBooks(page: Page, stack: NativeWebStack, prefix: string) {
  const picker = page.locator('main [data-slot="entity-picker"]');
  const input = picker.getByRole('combobox');
  const choices = page.getByRole('listbox').getByRole('option');
  const retry = picker.getByRole('button', { name: 'Try again', exact: true });
  const destination = new URL(contributionHref, stack.web);
  const filter = JSON.stringify({ type: { in: ['schema:Book'] } });
  const suggestions = (url: URL) => url.origin === destination.origin && url.pathname === '/api/search/suggestions';
  let attempts = 0;
  const count = (request: Request) => {
    if (suggestions(new URL(request.url()))) attempts++;
  };
  const controller = new AbortController();
  const deadline = performance.now() + 30_000;
  function remaining() {
    const timeout = Math.floor(deadline - performance.now());
    if (timeout <= 0) throw new Error('Book choices exceeded 30 seconds');
    return { timeout };
  }
  async function read(action: () => Promise<void>) {
    const [response] = await Promise.all([
      page.waitForResponse((answer) => suggestions(new URL(answer.url())), {
        ...remaining(),
        signal: controller.signal,
      }),
      action(),
    ]);
    const query = new URL(response.url()).searchParams;
    expect(response.request().method()).toBe('GET');
    expect(
      query.size === 3 && query.get('q') === prefix && query.get('locale') === 'en' && query.get('filter') === filter,
    ).toBe(true);
    return response;
  }

  page.on('request', count);
  try {
    const first = await read(() => input.fill(prefix, remaining()));
    stage('ISBN Work suggestions', { attempts, status: first.status() });
    if (first.status() === 503) {
      const { startTime, responseStart } = first.request().timing();
      expect(responseStart).toBeGreaterThanOrEqual(0);
      const receivedAt = startTime + responseStart;
      const retryAt = parseRetryAfterDeadline(first.headers()['retry-after'] ?? null, receivedAt);
      if (retryAt === undefined || retryAt <= receivedAt) throw new Error('Missing positive suggestion retry delay');
      const code = await settledWithin(
        first.json().then(problemCode, () => undefined),
        remaining().timeout,
      );
      expect(code === 'index_not_ready').toBe(true);
      await browserExpect(retry).toBeDisabled(remaining());
      await browserExpect(
        picker.getByText('Results are not ready yet. Your search is unchanged.', { exact: true }),
      ).toBeVisible(remaining());
      await browserExpect(retry).toBeVisible(remaining());
      await browserExpect(retry).toBeEnabled(remaining());
      expect(page.url() === destination.href).toBe(true);
      expect((await input.inputValue(remaining())) === prefix).toBe(true);
      expect(attempts).toBe(1);
      const next = await read(() => retry.click(remaining()));
      const sentAt = next.request().timing().startTime;
      stage('ISBN Work recovery', {
        attempts,
        status: next.status(),
        elapsedMs: Math.floor(sentAt - receivedAt),
        retryAfterMs: Math.ceil(retryAt - receivedAt),
      });
      expect(sentAt).toBeGreaterThanOrEqual(retryAt);
      expect(next.status()).toBe(200);
    } else {
      expect(first.status()).toBe(200);
    }
    await browserExpect(choices).toHaveCount(2, remaining());
    expect(performance.now()).toBeLessThan(deadline);
    expect(attempts).toBe(first.status() === 503 ? 2 : 1);
    return choices;
  } finally {
    controller.abort();
    page.off('request', count);
  }
}

export async function assertBookIsbnReturn(page: Page, fixture: BookCatalogueJourneyFixture) {
  const {
    stack,
    subjects: { book, namesake },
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
    // This separate guest browser also visits the private Book fixture's HTTPS origin.
    const guest = await cache.browser.newPage({
      ignoreHTTPSErrors: new URL(fixture.auth.origin).hostname === 'auth.native.rezics.com',
    });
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

  const contribute = contribution(page);
  await followBookLink(page, contribute, 'ISBN contribution');
  await backToBooks(page, stack, [], contribute, documentTime);
  await followBookLink(page, contribute, 'choose a Book');
  const choices = await chooseBooks(page, stack, prefix);
  const peers = [book.id, namesake.id];
  const choice = (id: string) => choices.filter({ has: page.getByText(shortenIdentifier(id, peers), { exact: true }) });
  for (const work of [book, namesake]) {
    await browserExpect(choice(work.id)).toBeVisible();
    await browserExpect(choice(work.id)).toContainText(work.label);
  }
  await choice(book.id).click();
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
