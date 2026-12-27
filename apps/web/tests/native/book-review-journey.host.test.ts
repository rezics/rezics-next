import { expect } from 'bun:test';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { Pool } from 'pg';
import type { BrowserContext, Locator, Page } from 'playwright';
import { expect as browserExpect } from 'playwright/test';
import { grantOrdinaryOwnerActions } from '../../../../services/importer/src/dev-fixtures/seed/ordinary-owner-grants.ts';
import { questionRealmOwnerScopes, seedBookReviewRealm } from '../../scripts/first-public-scope-fixture.ts';
import { communityKernel, sourceRevision } from '../../scripts/first-public-scope-walk.ts';
import { createAndReadNativeBook, subjectHref, type KernelCall } from '../../scripts/semantic-first-public-native.ts';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { nativeRouteOf, requestNativeCommunity, waitForRealmMembership } from './native-realms-spaces-fixture.ts';
import { joinQuestionRealm } from './question-realm-browser.ts';
import { bundledWebFixtureTimeoutMs, startNativeWebStack, type NativeWebStack } from './stack.ts';

const lifecycle = new NativeTestLifecycle('first-public native Book review');
const evidencePath = resolve(import.meta.dir, '../../../../.temp/web-walk/book-review-native-host/evidence.json');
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

async function observeReviewProjection(
  stack: NativeWebStack,
  ids: { bookId: string; realmId: string; threadId: string },
) {
  const pool = new Pool({
    connectionString: stack.databaseUrl,
    max: 1,
    connectionTimeoutMillis: 1_500,
    query_timeout: 2_000,
  });
  const started = performance.now();
  const route = nativeRouteOf(ids.bookId);
  let indexed = false;
  try {
    // Observe the durable Subject/Realm index without writing it or substituting for Bob's authorized read.
    do {
      const result = await pool.query<{ indexed: boolean }>(
        `SELECT EXISTS (
          SELECT 1 FROM content.subject_thread
          WHERE route = $1 AND subject_id = $2 AND place_id = $3 AND kind = 'review' AND thread_id = $4
        ) AS indexed`,
        [route, ids.bookId, ids.realmId, ids.threadId],
      );
      indexed = result.rows[0]?.indexed === true;
      if (indexed) break;
      await Bun.sleep(250);
    } while (performance.now() - started < 20_000);
    return { indexed, elapsedMs: Math.round(performance.now() - started) };
  } finally {
    await pool.end();
  }
}

async function readReviewWindow(
  stack: NativeWebStack,
  ids: { bookId: string; realmId: string; threadId: string },
  q?: string,
) {
  const params = new URLSearchParams({
    place: ids.realmId,
    kind: 'review',
    limit: '5',
    reviewTotal: '1',
    ...(q ? { q } : {}),
  });
  const path = `/v1/subjects/${ids.bookId}/threads?${params}`;
  const { status, data } = await requestNativeCommunity(stack, 'bob', 'GET', path);
  const match = Array.isArray(data.threads) ? data.threads.find((row) => row?.id === ids.threadId) : undefined;
  return {
    status,
    matchesContext:
      data.context?.subject?.id === ids.bookId &&
      data.context?.place?.id === ids.realmId &&
      data.context?.kind === 'review',
    acknowledgedQuery: data.reviewQuery?.q ?? null,
    match,
  };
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
      threadId?: string;
      postId?: string;
      revisionId?: string;
      projection?: Awaited<ReturnType<typeof observeReviewProjection>>;
      nativeWindows: { filtered: boolean; status: number; acknowledgedQuery: string | null; exactThread: boolean }[];
      publicationId?: string;
      composedPage?: { status: number; exactRealm: boolean; exactFilteredThread: boolean };
      mountedReads: { width: number; regions: { state: string | null; exactThread: boolean }[] }[];
      returnedPath?: string;
      returnedViewports: Awaited<ReturnType<typeof measureReviewViewport>>[];
    } = {
      source,
      status: 'FAIL',
      stage: 'seed the first-public Book and Realm',
      nativeWindows: [],
      mountedReads: [],
      returnedViewports: [],
    };
    const contexts: BrowserContext[] = [];
    try {
      const editor = await stack.authPersona('editor');
      const author = await stack.authPersona('alice');
      const reader = await stack.authPersona('bob');
      expect(new Set([editor.accountId, author.accountId, reader.accountId]).size).toBe(3);

      await grantOrdinaryOwnerActions({
        accountId: editor.accountId,
        actions: ['realm:create'],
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
      const creator = await stack.authPersona('editor', [...questionRealmOwnerScopes, 'realm:publish']);
      expect(creator.accountId).toBe(editor.accountId);
      const bearer = creator.authorization.replace(/^Bearer /, '');
      const book = await createAndReadNativeBook(call, bearer, 'The Lantern Index');
      const realm = await seedBookReviewRealm(call, bearer);
      Object.assign(evidence, { bookId: book.id, realmId: realm.realmId });
      evidence.stage = 'adopt the native Book in the review Realm';
      const adopted = await call('POST', `/v1/realms/${realm.realmId}/publications`, {
        bearer,
        body: { subjectId: book.id },
      });
      expect(adopted.status).toBe(201);
      expect(adopted.body).toMatchObject({
        publication: {
          subjectId: book.id,
          realmId: realm.realmId,
          verdict: 'adopt',
          publicationId: expect.any(String),
        },
      });
      const publication = adopted.body.publication as { publicationId: string };
      evidence.publicationId = publication.publicationId;
      const destination = `/v1/subjects/${book.id}/threads?${new URLSearchParams({
        place: realm.realmId,
        kind: 'review',
        limit: '1',
      })}`;
      evidence.stage = 'verify the exact review scope offers sign-in to an anonymous reader';
      const anonymousDestination = await requestNativeCommunity(stack, 'anonymous', 'GET', destination);
      expect(anonymousDestination.status).toBe(200);
      expect(anonymousDestination.data).toMatchObject({
        entry: {
          state: 'current',
          request: { subjectId: book.id, placeId: realm.realmId, kind: 'review' },
          actions: { createThread: 'sign-in' },
        },
      });

      evidence.stage = 'verify the public review scope admits the ordinary author before Join';
      const authorDestination = await requestNativeCommunity(stack, 'alice', 'GET', destination);
      expect(authorDestination.status).toBe(200);
      expect(authorDestination.data).toMatchObject({
        context: { subject: { id: book.id }, place: { id: realm.realmId }, kind: 'review' },
        entry: {
          state: 'current',
          request: { subjectId: book.id, placeId: realm.realmId, kind: 'review' },
          actions: { createThread: 'allowed' },
        },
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
      // The author can switch to this joined Realm from the review editor.
      await joinQuestionRealm({
        page: writer,
        web: stack.web,
        fixture: realm,
        activate: (control) => control.click(),
        waitForMembership: (expected) => waitForRealmMembership(stack, realm.realmId, 'alice', expected),
        stage: (stage) => (evidence.stage = stage),
      });

      evidence.stage = 'open a review directly from the Book and choose its publication Realm';
      const overview = new URL(subjectHref(book.id, book.label), stack.web);
      await openBook(writer, overview, book.label);
      await writer.getByRole('link', { name: 'Write a Review', exact: true }).click();
      await writer.waitForURL(
        (url) => url.pathname === `/en/subjects/${book.id}/publish/${PAGE_GLOBAL_CONTEXT}/review`,
      );
      await hydrated(writer);
      const entry = new URL(writer.url()).searchParams.get('returnTo');
      expect(entry).toContain(book.id);
      await writer.getByRole('button', { name: 'Change destination', exact: true }).click();
      await writer.getByRole('button', { name: realm.realmTitle, exact: true }).click();
      evidence.stage = 'publish the mounted Book review composer';
      await writer.waitForURL(
        (url) =>
          url.origin === overview.origin && url.pathname === `/en/subjects/${book.id}/publish/${realm.realmId}/review`,
      );
      await hydrated(writer);
      const composer = new URL(writer.url());
      expect(composer.searchParams.has('board')).toBe(false);
      expect(composer.searchParams.get('returnTo')).toBe(entry);
      await browserExpect(writer.getByText(`Reviewing: ${book.label}`, { exact: true })).toBeVisible();
      const query = 'Lantern Index & marginal notes';
      const canonicalQuery = 'lantern index & marginal notes';
      const title = `${query} in the final chapter`;
      const body = 'The index turns each margin into a second path through the book.';
      await writer.getByRole('textbox', { name: 'Title', exact: true }).fill(title);
      await writer.getByRole('textbox', { name: 'Your review', exact: true }).fill(body);
      await writer.getByRole('button', { name: 'Publish review', exact: true }).click();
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
        placeId: realm.realmId,
        subjectIds: [book.id],
        firstPost: {
          id: opening.postId,
          revisionId: opening.revisionId,
          authorId: author.accountId,
          voteCitation: null,
        },
      });

      const reviewed = { bookId: book.id, realmId: realm.realmId, threadId };
      evidence.stage = 'observe the exact Book review in the durable Subject index';
      evidence.projection = await observeReviewProjection(stack, reviewed);
      expect(evidence.projection.indexed).toBe(true);

      for (const filter of [undefined, query]) {
        evidence.stage =
          filter === undefined
            ? 'read the projected Book review as Bob without a filter'
            : 'read the same Book review as Bob with the exact submitted filter';
        const native = await readReviewWindow(stack, reviewed, filter);
        evidence.nativeWindows.push({
          filtered: filter !== undefined,
          status: native.status,
          acknowledgedQuery: native.acknowledgedQuery,
          exactThread: native.match !== undefined,
        });
        expect(native.status).toBe(200);
        expect(native.matchesContext).toBe(true);
        expect(native.acknowledgedQuery).toBe(filter === undefined ? null : canonicalQuery);
        expect(native.match).toMatchObject({
          id: threadId,
          title,
          placeId: realm.realmId,
          firstPost: { id: opening.postId, revisionId: opening.revisionId },
        });
      }

      evidence.stage = 'compose the exact Realm-filtered Book Reviews page for Bob';
      const composed = await requestNativeCommunity(stack, 'bob', 'POST', '/v1/pages:read', {
        target: { subject: book.id, realm: realm.realmId, view: 'reviews', reviewQuery: { q: canonicalQuery } },
        languages: ['en'],
      });
      const population = composed.data.context?.population;
      const reads = Object.values<{
        status: number;
        body?: {
          reviewQuery?: { q?: string };
          context?: { subject?: { id?: string }; place?: { id?: string }; kind?: string };
          threads?: { id: string; firstPost?: { revisionId?: string } }[];
        };
      }>(composed.data.reads ?? {});
      evidence.composedPage = {
        status: composed.status,
        exactRealm:
          composed.data.subject === book.id && population?.kind === 'realm' && population.id === realm.realmId,
        exactFilteredThread: reads.some(
          ({ status, body: read }) =>
            status === 200 &&
            read?.context?.kind === 'review' &&
            read.context.subject?.id === book.id &&
            read.context.place?.id === realm.realmId &&
            read.reviewQuery?.q === canonicalQuery &&
            read.threads?.some(
              (thread) => thread.id === threadId && thread.firstPost?.revisionId === opening.revisionId,
            ),
        ),
      };
      expect(evidence.composedPage).toEqual({ status: 200, exactRealm: true, exactFilteredThread: true });

      for (const viewport of [
        { width: 1280, height: 900 },
        { width: 390, height: 844 },
      ]) {
        evidence.stage = `find the exact published Thread on the same Book Reviews page at ${viewport.width}px`;
        await reviewer.setViewportSize(viewport);
        overview.searchParams.set('realm', realm.realmId);
        await openBook(reviewer, overview, book.label);
        const reviewsPath = subjectHref(book.id, book.label, 'en', 'reviews');
        const more = reviewer.locator('[data-slot="subject-other-views"]');
        await more.locator(':scope > summary').click();
        await more.locator('a[data-view="reviews"]').click();
        await reviewer.waitForURL(
          (url) => url.pathname === reviewsPath && url.searchParams.get('realm') === realm.realmId,
        );
        await reviewer.locator('[data-slot="review-list"]').waitFor();
        const search = reviewer.getByRole('searchbox', { name: 'Search review text', exact: true });
        await search.fill(query);
        evidence.stage = `open the browser's exact filtered Book Reviews row at ${viewport.width}px`;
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
        const rowHref = await row.getAttribute('href').finally(async () => {
          const regions = await reviewer
            .locator('[data-slot="review-list"]')
            .evaluateAll(
              (sections, id) =>
                sections.map((section) => ({
                  state: section.getAttribute('data-state'),
                  exactThread: [...section.querySelectorAll<HTMLAnchorElement>('a[href]')].some(
                    (link) => new URL(link.href).pathname.split('/')[3] === id,
                  ),
                })),
              threadId,
            )
            .catch(() => []);
          evidence.mountedReads.push({ width: viewport.width, regions });
        });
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
        const fromThread = await reviewer
          .locator('[data-content-item-link="thread-subject-return"]')
          .getAttribute('href');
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
