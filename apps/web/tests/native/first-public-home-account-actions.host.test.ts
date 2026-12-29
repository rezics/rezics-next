import { expect } from 'bun:test';
import type { Page } from 'playwright';
import { expect as browserExpect } from 'playwright/test';
import en from '../../messages/en.json';
import { subjectHref } from '../../scripts/semantic-first-public-native.ts';
import { prepareNativeAuthMessages, startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { prepareLibraryContinue } from './library-directory-readiness.ts';
import { prepareLibraryEntryCreator } from './library-navigation-fixture.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { exactCookie, visitLibrarySignIn } from './native-auth-security-fixture.ts';
import { prepareNativeWebSearch } from './search-fixture.ts';
import { bundledWebFixtureTimeoutMs, startNativeWebStack, type NativeWebStack } from './stack.ts';

const lifecycle = new NativeTestLifecycle('first-public Home account actions');
const check = browserExpect.configure({ timeout: 45_000 });
const homePath = '/en';
const standardQuestion = '00000000-0000-7000-8000-000000000001';
const sessionCookie = '__Host-rezics_session';
const mountedFeed = '[data-home-feed-mounted="true"]';
const continueCards = '[data-feed-source="continue"]';
let stack: NativeWebStack;
let auth: NativeAuthStack;

type Reader = 'alice' | 'bob';
type Book = { id: string; label: string };
type Entry = { subjectId: string; state: string; revision: number };

nativeBeforeAll(lifecycle, bundledWebFixtureTimeoutMs, async () => {
  await prepareNativeAuthMessages();
  await prepareNativeWebSearch('first-public-home-account');
  stack = await startNativeWebStack({ bundledClient: true, mixedDiscovery: true });
  auth = await startAuthStack(stack, { preparedMessages: true, useHeadlessShell: true });
});

nativeAfterAll(lifecycle, 180_000);

function isHome(url: URL, signedOut = false) {
  return (
    url.origin === new URL(stack.web).origin &&
    (url.pathname === homePath || url.pathname === `${homePath}/` || (signedOut && url.pathname === '/'))
  );
}

function entryPath(book: Book) {
  return `/v1/libraryEntries/${book.id}?view=FULL`;
}

async function readEntry(book: Book, reader: Reader): Promise<Entry> {
  const response = await stack.kernel(entryPath(book), {}, reader);
  expect(response.status, `exact Library Entry read as ${reader}`).toBe(200);
  return ((await response.json()) as { libraryEntry: Entry }).libraryEntry;
}

function continueCard(page: Page, book: Book) {
  return page.locator(`${continueCards}[data-feed-id="continue:${book.id}"]`);
}

async function expectNativeContinue(reader: Reader, book: Book) {
  const response = await stack.kernel(
    '/v1/libraryContinue?view=FULL&limit=6',
    { headers: { 'accept-language': 'en' } },
    reader,
  );
  const payload = (await response.json()) as { subjects?: { subjectId: string }[]; code?: string };
  expect(response.status, `native Continue for ${reader}${payload.code ? ` (${payload.code})` : ''}`).toBe(200);
  expect(payload.subjects?.find(({ subjectId }) => subjectId === book.id)).toMatchObject({
    state: 'in_progress',
    activeProgressSession: null,
  });
}

async function waitForHomeBook(page: Page, book: Book) {
  await page.waitForURL((url) => isHome(url));
  await check(page.locator('#account-menu-button')).toBeVisible();
  const ready = page.locator(`${mountedFeed}[data-home-feed-state="ready"][data-feed-source-state~="continue:ready"]`);
  try {
    await check(ready.locator(continueCard(page, book))).toBeVisible();
  } catch (cause) {
    const requests = (await stack.sampleKernelRequests().catch(() => []))
      .filter(
        ({ fixtureRequest, method, url }) => !fixtureRequest && method === 'GET' && url.startsWith('/v1/feedItems?'),
      )
      .slice(-4)
      .map(({ authorization, responseStatus }) => ({ authenticated: Boolean(authorization), status: responseStatus }));
    console.info('W12 mounted Home requests for missing Continue row', JSON.stringify({ bookId: book.id, requests }));
    throw cause;
  }
}

function subjectAddress(book: Book) {
  return new URL(subjectHref(book.id, book.label), stack.web).href;
}

async function openHomeBook(page: Page, book: Book) {
  const name = `${en.book_subject_read} · ${book.label}`;
  const link = continueCard(page, book).getByRole('link', { name, exact: true });
  await check(link).toHaveAttribute('href', `${subjectHref(book.id, book.label)}?open=read`);
  await link.click({ position: { x: 8, y: 8 } });
  // These Books have no hosted release, so activation consumes the read intent and opens the exact Work.
  await check(page).toHaveURL(subjectAddress(book));
  await check(page.getByRole('heading', { level: 1, name: book.label, exact: true })).toBeVisible();
}

async function entryTrigger(page: Page, expected: string) {
  const library = page.getByRole('region', { name: 'Library', exact: true });
  const trigger = library.getByRole('combobox', { name: 'Library state', exact: true });
  await check(trigger).toContainText(expected);
  return trigger;
}

async function changeEntry(page: Page, from: string, to: string) {
  const trigger = await entryTrigger(page, from);
  await trigger.click();
  await page.getByRole('option', { name: to, exact: true }).click();
  await check(trigger).toContainText(to);
  await check(trigger).toBeFocused();
}

function waitForWebsiteCallback(page: Page) {
  return page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.origin === new URL(stack.web).origin && url.pathname === '/auth/callback';
  });
}

async function signInOnPage(page: Page, reader: Reader) {
  await visitLibrarySignIn(page, stack, auth, homePath, reader === 'alice' ? 'alice-password' : 'bob-password');
  await page.waitForURL((url) => url.origin === auth.origin && url.pathname === '/login');
  const [callback] = await Promise.all([waitForWebsiteCallback(page), auth.submitSignIn(page, reader)]);
  expect(callback.status(), 'Website session issued by native Auth callback').toBe(303);
  await page.waitForURL((url) => isHome(url), { waitUntil: 'domcontentloaded' });
}

async function signOutOnPage(page: Page) {
  await page.locator('#account-menu-button').click();
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        candidate.url() === new URL('/auth/sign-out', stack.web).href && candidate.request().method() === 'POST',
    ),
    page.getByRole('button', { name: 'Sign out', exact: true }).click(),
  ]);
  expect(response.status(), 'Website sign-out').toBe(303);
  const logout = new URL(response.headers().location ?? '/', stack.web);
  expect({ origin: logout.origin, path: logout.pathname }).toEqual({ origin: auth.origin, path: '/logout' });
  await page.waitForURL((url) => isHome(url, true) || (url.origin === auth.origin && url.pathname === '/logout'), {
    waitUntil: 'domcontentloaded',
  });
  if (new URL(page.url()).origin === auth.origin)
    await Promise.all([
      page.waitForURL((url) => isHome(url, true), { waitUntil: 'domcontentloaded' }),
      page.getByRole('button', { name: 'Confirm logout', exact: true }).click(),
    ]);
  await check(
    page.locator(mountedFeed).getByRole('heading', { level: 2, name: 'Discover', exact: true }),
  ).toBeVisible();
  await check(page.locator('#account-menu-button')).toHaveCount(0);
  expect(Boolean(await exactCookie(page.context(), stack.web, sessionCookie)), 'Website cookie removed').toBe(false);

  const issuerPage = await page.context().newPage();
  try {
    const session = await issuerPage.goto(new URL('/session', auth.origin).href, { waitUntil: 'domcontentloaded' });
    expect(session?.status(), 'Issuer session ended').toBe(401);
  } finally {
    await issuerPage.close();
  }
}

nativeTest(
  'W12 opens an exact Continue Subject, saves personal actions and returns after Website session replacement',
  420_000,
  async (signal) => {
    const exposure = await stack.kernel(
      '/v1/platform/exposure/reading_progress:open',
      { method: 'POST', headers: { 'idempotency-key': JSON.stringify(crypto.randomUUID()) } },
      'governor',
    );
    expect(exposure.status).toBe(200);

    const createBook = async (reader: Reader, label: string) => {
      const { accountId, authorization } = await stack.authPersona(reader);
      const createEntry = await prepareLibraryEntryCreator(stack, reader, authorization);
      const book = { ...(await createEntry(label)), label };
      await prepareLibraryContinue(stack, accountId, signal);
      await expectNativeContinue(reader, book);
      return { book, accountId };
    };
    const alice = await createBook('alice', 'W12 Alice reading the Island Almanac');
    const { book: aliceBook } = alice;
    const { book: bobBook } = await createBook('bob', 'W12 Bob reading the Orchard Atlas');
    const votePath = `/v1/subjects/${aliceBook.id}/ratings/${standardQuestion}/vote`;

    const context = await auth.newContext('alice');
    const page = (await auth.signIn('alice', { context, returnTo: homePath })).continueOnPage();
    page.setDefaultTimeout(45_000);
    await waitForHomeBook(page, aliceBook);
    await check(continueCard(page, bobBook)).toHaveCount(0);
    await openHomeBook(page, aliceBook);
    const original = await readEntry(aliceBook, 'alice');
    expect(original).toMatchObject({ subjectId: aliceBook.id, state: 'in_progress' });
    await changeEntry(page, 'Currently reading', 'Paused');
    const paused = await readEntry(aliceBook, 'alice');
    expect(paused).toMatchObject({ subjectId: aliceBook.id, state: 'paused', revision: original.revision + 1 });
    await changeEntry(page, 'Paused', 'Currently reading');
    expect(await readEntry(aliceBook, 'alice')).toMatchObject({
      subjectId: aliceBook.id,
      state: 'in_progress',
      revision: paused.revision + 1,
    });
    await prepareLibraryContinue(stack, alice.accountId, signal);
    await expectNativeContinue('alice', aliceBook);

    const rating = page.locator('[data-slot="subject-primary-actions"] [data-slot="rating-control-reserved"]');
    const editor = page.getByRole('dialog');
    const star = editor.getByRole('slider');
    const ownRating = rating.getByText('Your rating: 8.00 / 10', { exact: true });
    await rating.locator('[data-slot="personal-rating-trigger"]').click();
    await star.press('End');
    for (let step = 0; step < 4; step++) await star.press('ArrowLeft');
    await check(star).toHaveAttribute('aria-valuetext', '8 / 10');
    await editor.getByRole('button', { name: 'Save rating', exact: true }).click();
    await check(ownRating).toBeVisible();
    const saved = await stack.kernel(votePath, {}, 'alice');
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ units: 16 });

    await page.goBack({ waitUntil: 'domcontentloaded' });
    await waitForHomeBook(page, aliceBook);
    const originalCookie = await exactCookie(context, stack.web, sessionCookie);
    expect(Boolean(originalCookie?.httpOnly && originalCookie.value), 'Original HttpOnly Website session').toBe(true);
    const [renewal] = await Promise.all([
      waitForWebsiteCallback(page),
      visitLibrarySignIn(page, stack, auth, homePath, 'renew-website'),
    ]);
    expect(renewal.status(), 'Existing issuer session renews the Website through its callback').toBe(303);
    await waitForHomeBook(page, aliceBook);
    const renewedCookie = await exactCookie(context, stack.web, sessionCookie);
    expect(
      Boolean(renewedCookie?.httpOnly && renewedCookie.value && renewedCookie.value !== originalCookie?.value),
      'Website renewal replaces the HttpOnly session',
    ).toBe(true);
    await openHomeBook(page, aliceBook);
    await check(ownRating).toBeVisible();

    await signOutOnPage(page);
    await signInOnPage(page, 'bob');
    await waitForHomeBook(page, bobBook);
    await check(continueCard(page, aliceBook)).toHaveCount(0);
    expect((await stack.kernel(entryPath(aliceBook), {}, 'bob')).status).toBe(404);
    expect((await stack.kernel(votePath, {}, 'bob')).status).toBe(404);
    await page.goto(subjectAddress(aliceBook), { waitUntil: 'domcontentloaded' });
    await check(page.getByRole('heading', { level: 1, name: aliceBook.label, exact: true })).toBeVisible();
    await entryTrigger(page, 'Add to library');
    await check(rating.getByRole('button', { name: 'Rate this book', exact: true })).toBeVisible();
    await check(page.getByText('Your rating: 8.00 / 10', { exact: true })).toHaveCount(0);

    await signOutOnPage(page);
    await signInOnPage(page, 'alice');
    await waitForHomeBook(page, aliceBook);
    await check(continueCard(page, bobBook)).toHaveCount(0);
    await openHomeBook(page, aliceBook);
    await entryTrigger(page, 'Currently reading');
    await check(ownRating).toBeVisible();

    await signOutOnPage(page);
    await check(page.locator(continueCards)).toHaveCount(0);
    await page.goto(subjectAddress(aliceBook), { waitUntil: 'domcontentloaded' });
    await check(page.getByRole('heading', { level: 1, name: aliceBook.label, exact: true })).toBeVisible();
    await check(page.locator('html[data-hydrated]')).toHaveCount(1);
    await check(page.getByRole('button', { name: 'Add to library', exact: true })).toBeVisible();
    await check(page.locator('[data-entry-state-trigger]')).toHaveCount(0);
    await check(rating.getByRole('link', { name: 'Rate this book', exact: true })).toBeVisible();
    await check(page.getByText('Your rating: 8.00 / 10', { exact: true })).toHaveCount(0);
    await check(rating.locator('button[data-slot="personal-rating-trigger"]')).toHaveCount(0);
  },
  lifecycle,
);
