import { expect } from 'bun:test';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { BrowserContext, Locator, Page } from 'playwright';
import { expect as browserExpect } from 'playwright/test';
import { grantOrdinaryOwnerActions } from '../../../../services/importer/src/dev-fixtures/seed/ordinary-owner-grants.ts';
import { questionRealmOwnerScopes, seedBookReviewRealm } from '../../scripts/first-public-scope-fixture.ts';
import { communityKernel, sourceRevision } from '../../scripts/first-public-scope-walk.ts';
import { createAndReadNativeBook, subjectHref, type KernelCall } from '../../scripts/semantic-first-public-native.ts';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { requestNativeCommunity, waitForRealmMembership } from './native-realms-spaces-fixture.ts';
import { joinQuestionRealm } from './question-realm-browser.ts';
import { bundledWebFixtureTimeoutMs, startNativeWebStack, type NativeWebStack } from './stack.ts';

const lifecycle = new NativeTestLifecycle('first-public native Book review');
const evidencePath = resolve(import.meta.dir, '../../../../.temp/goal/web/book-review-native-host/evidence.json');
let stack: NativeWebStack;
let auth: NativeAuthStack;

nativeBeforeAll(lifecycle, bundledWebFixtureTimeoutMs + 120_000, async () => {
  stack = await startNativeWebStack({
    bundledClient: true,
    localShowcaseBoardCreation: true,
    observeThreadCreation: true,
    semanticFirstPublicEditor: true,
  });
  auth = await startAuthStack(stack);
});
nativeAfterAll(lifecycle, 240_000);

async function hydrated(page: Page) {
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
}

async function openBook(page: Page, url: URL, label: string) {
  const response = await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  expect(response?.status()).toBe(200);
  await hydrated(page);
  await browserExpect(page.getByRole('heading', { name: label, exact: true, level: 1 })).toBeVisible();
}

async function measureReviewViewport(review: Locator) {
  await review.page().waitForLoadState('load');
  return review.evaluate(async (link) => {
    // Wait for the returning document to settle without scrolling or focusing its link from the harness.
    const window = link.ownerDocument.defaultView!;
    await link.ownerDocument.fonts.ready;
    await new Promise<void>((resolve) =>
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve())),
    );
    return new Promise<{
      viewport: { width: number; height: number };
      top: number;
      bottom: number;
      scrollY: number;
      intersectionRatio: number;
      navigation?: string;
    }>((resolve) => {
      const observer = new IntersectionObserver(([entry]) => {
        observer.disconnect();
        const navigation = window.performance.getEntriesByType('navigation')[0] as
          | PerformanceNavigationTiming
          | undefined;
        resolve({
          viewport: { width: window.innerWidth, height: window.innerHeight },
          top: entry!.boundingClientRect.top,
          bottom: entry!.boundingClientRect.bottom,
          scrollY: window.scrollY,
          intersectionRatio: entry!.intersectionRatio,
          ...(navigation ? { navigation: navigation.type } : {}),
        });
      });
      observer.observe(link);
    });
  });
}

nativeTest(
  'WEB-BOOK-NATIVE-REVIEW publishes from a Book and returns from the exact filtered review',
  300_000,
  async () => {
    const source = await sourceRevision();
    const evidence: {
      source: string;
      status: 'PASS' | 'FAIL';
      stage: string;
      bookId?: string;
      realmId?: string;
      boardId?: string;
      threadId?: string;
      postId?: string;
      revisionId?: string;
      returnedPath?: string;
      returnedViewports: Awaited<ReturnType<typeof measureReviewViewport>>[];
    } = { source, status: 'FAIL', stage: 'seed the first-public Book and Realm', returnedViewports: [] };
    const contexts: BrowserContext[] = [];
    try {
      const editor = await stack.authPersona('editor');
      const author = await stack.authPersona('alice');
      const reader = await stack.authPersona('bob');
      expect(new Set([editor.accountId, author.accountId, reader.accountId]).size).toBe(3);

      await grantOrdinaryOwnerActions({
        accountId: editor.accountId,
        actions: ['space:create', 'realm:create'],
        async post({ path, body, idempotencyKey }) {
          const response = await stack.kernel(
            path,
            {
              method: 'POST',
              headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(idempotencyKey) },
              body: JSON.stringify(body),
            },
            'governor',
          );
          await response.body?.cancel();
          return { status: response.status, text: '' };
        },
      });

      const origins = { web: stack.web, kernel: stack.kernelOrigin, native: stack.authIssuer, issuer: auth.origin };
      const call: KernelCall = (method, path, options) => communityKernel(origins, method, path, options);
      const creator = await stack.authPersona('editor', [...questionRealmOwnerScopes]);
      expect(creator.accountId).toBe(editor.accountId);
      const bearer = creator.authorization.replace(/^Bearer /, '');
      const book = await createAndReadNativeBook(call, bearer, 'The Lantern Index');
      const realm = await seedBookReviewRealm(call, bearer);
      Object.assign(evidence, { bookId: book.id, realmId: realm.realmId, boardId: realm.boardId });
      const destination = `/v1/realms/${realm.realmId}/review-destinations?${new URLSearchParams({
        subjectId: book.id,
        boardId: realm.boardId,
      })}`;
      evidence.stage = 'verify the exact review destination refuses an anonymous caller';
      const anonymousDestination = await requestNativeCommunity(stack, 'anonymous', 'GET', destination);
      expect(anonymousDestination.status).toBe(200);
      expect(anonymousDestination.data).toEqual({
        state: 'denied',
        viewer: { state: 'denied' },
        context: null,
        items: [],
        next: null,
      });

      evidence.stage = 'verify the public review Board admits the ordinary author before Join';
      const authorDestination = await requestNativeCommunity(stack, 'alice', 'GET', destination);
      expect(authorDestination.status).toBe(200);
      expect(authorDestination.data).toMatchObject({
        state: 'choices',
        viewer: { state: 'current' },
        context: { subject: { id: book.id }, realm: { id: realm.realmId } },
      });
      expect(authorDestination.data.items).toHaveLength(1);
      expect(authorDestination.data.items[0]).toMatchObject({
        id: realm.boardId,
        actions: { createReview: 'allowed' },
        native: { kind: 'review', boardId: realm.boardId, subjectIds: [book.id] },
      });

      evidence.stage = 'sign in the ordinary author and separate reader';
      const authorVisit = await auth.signIn('alice', { sessionOnly: true });
      contexts.push(authorVisit.context);
      const readerVisit = await auth.signIn('bob', { sessionOnly: true });
      contexts.push(readerVisit.context);
      const writer = authorVisit.continueOnPage();
      const reviewer = readerVisit.continueOnPage();
      writer.setDefaultTimeout(30_000);
      reviewer.setDefaultTimeout(30_000);
      // Join establishes membership for the Book picker's joined-Realm list.
      await joinQuestionRealm({
        page: writer,
        web: stack.web,
        fixture: realm,
        activate: (control) => control.click(),
        waitForMembership: (expected) => waitForRealmMembership(stack, realm.realmId, 'alice', expected),
        stage: (stage) => (evidence.stage = stage),
      });

      evidence.stage = 'choose the exact Realm and review Board from Book Overview';
      const overview = new URL(subjectHref(book.id, book.label), stack.web);
      await openBook(writer, overview, book.label);
      await writer.getByRole('button', { name: 'Write a review', exact: true }).click();
      await writer.getByRole('button', { name: realm.realmTitle, exact: true }).click();
      await writer
        .getByRole('list', { name: 'Choose a review Board', exact: true })
        .getByRole('listitem')
        .filter({ hasText: realm.boardTitle })
        .getByRole('button', { name: 'Select this Board', exact: true })
        .click();

      evidence.stage = 'publish the mounted Book review composer';
      await writer.waitForURL(
        (url) => url.origin === overview.origin && url.pathname === `/en/boards/${realm.boardId}/new`,
      );
      await hydrated(writer);
      const composer = new URL(writer.url());
      expect(composer.searchParams.get('subject')).toBe(book.id);
      expect(composer.searchParams.get('subjectTitle')).toBe(book.label);
      await browserExpect(writer.getByText(`Reviewing: ${book.label}`, { exact: true })).toBeVisible();
      const query = 'Lantern Index & marginal notes';
      const canonicalQuery = 'lantern index & marginal notes';
      const title = `${query} in the final chapter`;
      const body = 'The index turns each margin into a second path through the book.';
      await writer.getByRole('textbox', { name: 'Title', exact: true }).fill(title);
      await writer.getByRole('textbox', { name: 'Thread body', exact: true }).fill(body);
      await writer.getByRole('button', { name: 'Send', exact: true }).click();
      await writer.waitForURL(
        (url) => url.origin === overview.origin && /^\/en\/threads\/[0-9a-f-]{36}\//i.test(url.pathname),
      );
      const threadId = new URL(writer.url()).pathname.split('/')[3]!;
      const posted = (await stack.sampleKernelRequests()).filter(
        ({ fixtureRequest, method, url, responseStatus }) =>
          !fixtureRequest && method === 'POST' && url === '/v1/threads' && responseStatus === 201,
      );
      expect(posted).toHaveLength(1);
      const opening = posted[0]?.threadCreation;
      expect(opening).toMatchObject({
        id: threadId,
        authorId: author.accountId,
        boardId: realm.boardId,
        title,
        location: `/v1/threads/${threadId}`,
      });
      if (!opening?.postId || !opening.revisionId) throw new Error('Native publication omitted its opening revision');
      Object.assign(evidence, { threadId, postId: opening.postId, revisionId: opening.revisionId });
      const published = await requestNativeCommunity(stack, 'bob', 'GET', `/v1/threads/${threadId}`);
      expect(published.status).toBe(200);
      expect(published.data.thread).toMatchObject({
        id: threadId,
        kind: 'review',
        visibility: 'published',
        boardId: realm.boardId,
        subjectIds: [book.id],
        firstPost: {
          id: opening.postId,
          revisionId: opening.revisionId,
          authorId: author.accountId,
          voteCitation: null,
        },
      });

      for (const viewport of [
        { width: 1280, height: 900 },
        { width: 390, height: 844 },
      ]) {
        evidence.stage = `find the exact published Thread from the same Book Reviews tab at ${viewport.width}px`;
        await reviewer.setViewportSize(viewport);
        overview.searchParams.set('realm', realm.realmId);
        await openBook(reviewer, overview, book.label);
        const reviewsPath = subjectHref(book.id, book.label, 'en', 'reviews');
        await reviewer.locator('[data-slot="view-tabs"] a[data-view="reviews"]').click();
        await reviewer.waitForURL(
          (url) => url.pathname === reviewsPath && url.searchParams.get('realm') === realm.realmId,
        );
        await hydrated(reviewer);
        const search = reviewer.getByRole('searchbox', { name: 'Search review text', exact: true });
        await search.fill(query);
        await search.press('Enter');
        await reviewer.waitForURL(
          (url) =>
            url.pathname === reviewsPath &&
            url.searchParams.get('realm') === realm.realmId &&
            url.searchParams.get('q') === query,
        );
        await hydrated(reviewer);
        const filtered = reviewer.url();
        const row = reviewer.locator('[data-slot="review-list"]').getByRole('link', { name: title, exact: true });
        const rowHref = await row.getAttribute('href');
        if (!rowHref) throw new Error('The matching Book review omitted its Thread link');
        const target = new URL(rowHref, filtered);
        expect(target.origin).toBe(overview.origin);
        expect(target.pathname.split('/')[3]).toBe(threadId);
        await row.focus();
        await browserExpect(row).toBeFocused();
        await row.press('Enter');
        await reviewer.waitForURL((url) => url.origin === target.origin && url.pathname === target.pathname);
        await hydrated(reviewer);
        await browserExpect(reviewer.getByRole('heading', { name: title, exact: true, level: 1 })).toBeVisible();
        await browserExpect(
          reviewer.locator(`[id="post-${opening.postId}"]`).getByText(body, { exact: true }),
        ).toBeVisible();
        const fromThread = await reviewer.locator('[data-slot="thread-subject-return"]').getAttribute('href');
        if (!fromThread) throw new Error('The exact Thread omitted its filtered Subject return link');
        const subjectReturn = new URL(fromThread, filtered);
        expect(subjectReturn.origin).toBe(overview.origin);
        expect(subjectReturn.pathname).toBe(reviewsPath);
        expect(subjectReturn.searchParams.get('realm')).toBe(realm.realmId);
        expect(subjectReturn.searchParams.get('q')).toBe(canonicalQuery);

        evidence.stage = `restore the filtered Book Reviews and its exact row on browser Back at ${viewport.width}px`;
        await reviewer.goBack({ waitUntil: 'domcontentloaded' });
        await browserExpect(reviewer).toHaveURL(filtered);
        await hydrated(reviewer);
        await browserExpect(search).toHaveValue(canonicalQuery);
        await browserExpect(row).toBeFocused();
        evidence.returnedViewports.push(await measureReviewViewport(row));
        const returned = new URL(reviewer.url());
        evidence.returnedPath = `${returned.pathname}${returned.search}${returned.hash}`;
      }
      evidence.stage = 'check that Back left the exact focused review within both viewports';
      for (const { viewport, intersectionRatio } of evidence.returnedViewports)
        expect(
          intersectionRatio,
          `Focused review in the ${viewport.width} × ${viewport.height} viewport`,
        ).toBeGreaterThan(0);
      evidence.status = 'PASS';
    } finally {
      await Promise.allSettled(contexts.map((context) => context.close()));
      await mkdir(dirname(evidencePath), { recursive: true, mode: 0o700 });
      await writeFile(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`, { mode: 0o600 });
    }
  },
);
