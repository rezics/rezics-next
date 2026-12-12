import { expect, setDefaultTimeout } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { Page, Response } from 'playwright';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { openBookThroughEdition } from './book-catalogue-browser.ts';
import {
  createBookCatalogueEdition,
  prepareBookCatalogueSearch,
  readCreatedSubject,
  waitForNativeSearch,
} from './book-catalogue-journey-fixture.ts';
import { createPrepublishedReaderControl } from './hosted-book-journey-fixture.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest, settledWithin } from './lifecycle.ts';
import { bundledWebFixtureTimeoutMs, startNativeWebStack, type NativeWebStack } from './stack.ts';
import { observeWebDocumentModules } from './web-document-modules.ts';

setDefaultTimeout(900_000);

const lifecycle = new NativeTestLifecycle('hosted Book member resume');
let stack: NativeWebStack;
let auth: NativeAuthStack;

nativeBeforeAll(lifecycle, bundledWebFixtureTimeoutMs + 120_000, async () => {
  await prepareBookCatalogueSearch();
  // Drive the shipped browser bundle, not Vite's cold graph of individual source modules.
  stack = await startNativeWebStack({ localShowcaseBoardCreation: true, bundledClient: true });
  // The isolated native stack starts with product exposure closed. Use its real platform
  // commands, leaving the member's own-account and checkpoint authorization unchanged.
  for (const group of ['personal_library', 'reading_progress']) {
    const opened = await stack.kernel(
      `/v1/platform/exposure/${group}:open`,
      { method: 'POST', headers: { 'idempotency-key': JSON.stringify(randomUUID()) } },
      'governor',
    );
    expect(opened.status, `Enable ${group} in the isolated native fixture`).toBe(200);
  }
  auth = await startAuthStack(stack, { traceModules: true });
});
nativeAfterAll(lifecycle, 180_000);

function timing(step: string, elapsedMs: number) {
  console.info('reader-step', JSON.stringify({ step, elapsedMs }));
}

// Record stage boundaries from the real login. Fixture and browser startup are
// infrastructure time. The reader starts with the signed-out entry navigation.
function signInTimings(device: 'phone' | 'desktop') {
  let current: string | undefined;
  let started = performance.now();
  return (stage: string) => {
    const now = performance.now();
    if (current) timing(device + ' sign-in ' + current, now - started);
    current = stage;
    started = now;
  };
}

async function openMemberBooks() {
  const returnTo = '/en/books';
  const entry = new URL(returnTo, stack.web);
  const trace = auth.moduleFailureTrace;
  // Observe the ordinary Books document after the member's Auth return.
  let documentStatus: number | undefined;
  const runtimeErrors = new Set<string>();
  let detachEvents: (() => void) | undefined;
  try {
    const onStage = signInTimings('phone');
    const signedIn = await auth.signIn('bob', {
      onStage,
      returnTo,
      context: await auth.newContext('bob', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }),
      observePage: async (page) => {
        const observeResponse = (response: Response) => {
          if (
            response.url() === entry.href &&
            response.request().isNavigationRequest() &&
            response.frame() === page.mainFrame()
          )
            documentStatus = response.status();
        };
        // Browser error messages may contain URLs or credentials. Report only fixed error classes.
        const observeError = (error: Error) => {
          if (page.url() === entry.href)
            runtimeErrors.add(
              /^(?:TypeError|ReferenceError|SyntaxError|RangeError)$/u.test(error.name) ? error.name : 'other',
            );
        };
        page.on('response', observeResponse);
        page.on('pageerror', observeError);
        detachEvents = () => {
          page.off('response', observeResponse);
          page.off('pageerror', observeError);
        };
        if (trace)
          trace.document = await observeWebDocumentModules(page, entry, (url) => {
            if (url.origin !== entry.origin) return 'outside-web';
            if (url.pathname === '/@vite/client') return 'vite-client';
            if (url.pathname === '/@id/__x00__virtual:tanstack-start-dev-client-entry') return 'start-dev-client-entry';
            if (url.pathname.includes('/deps/')) return 'vite-optimized-dependency';
            if (url.pathname.startsWith('/assets/')) return 'built-asset';
            return 'other-web';
          });
      },
    });
    onStage('ready');
    return signedIn;
  } catch (cause) {
    const document = trace?.document;
    const modules = document?.snapshot();
    const bootstrap = document && (await settledWithin(document.bootstrap(), 500).catch(() => null));
    throw new Error(
      `Books entry startup: ${JSON.stringify({ documentStatus, runtimeErrors: [...runtimeErrors], modules, bootstrap })}`,
      { cause },
    );
  } finally {
    detachEvents?.();
    if (trace?.document) {
      const document = trace.document;
      delete trace.document;
      await settledWithin(document.close(), 500).catch(() => {});
    }
  }
}

nativeTest(
  'member saves a mid-chapter block and Library Continue restores that block',
  240_000,
  async () => {
    const chapterTitle = 'Control chapter · Beside the harbor steps';
    const paragraphs = Array.from(
      { length: 28 },
      (_, i) =>
        `Ferry stop ${i + 1}. The lantern keeper watched the evening boats cross the harbor. A light in each window marked the way home.`,
    );
    const targetText = paragraphs[14]!;
    const fixture = await createPrepublishedReaderControl(stack, paragraphs.join('\n'));
    const [contents, directPost, checkpoint] = await Promise.all([
      fixture.member.hostedCatalogues({ id: fixture.catalogueId }).children.get({
        query: { kind: 'publication', revisionId: fixture.publicationRevisionId, limit: '20' },
      }),
      fixture.anonymous.posts({ id: fixture.chapter.postId }).get(),
      fixture.member.libraryHostedReading.metadata.get({ query: { subjectId: fixture.subjectId } }),
    ]);
    expect(checkpoint.status, 'The member can read private checkpoint metadata').toBe(200);
    expect(checkpoint.data).toEqual({ state: 'none', subjectId: fixture.subjectId });
    expect(directPost.status, 'The source remains private outside its Book').toBe(404);
    expect(contents.status).toBe(200);
    expect(contents.data?.items).toContainEqual(
      expect.objectContaining({ occurrenceId: fixture.occurrenceId, kind: 'chapter', availability: 'available' }),
    );
    console.info('hosted-book-resume: member can read the exact hosted occurrence without exposing its source Post');

    const book = { id: fixture.subjectId, label: fixture.subjectTitle, type: 'schema:Book' } as const;
    const [first, revised] = await Promise.all([
      createBookCatalogueEdition(
        stack,
        book.id,
        `${book.label} · First printing`,
        'The first printing has the original foreword.',
      ),
      createBookCatalogueEdition(
        stack,
        book.id,
        `${book.label} · Revised printing`,
        'The revised printing adds a new foreword.',
      ),
    ]);
    await Promise.all([
      waitForNativeSearch(stack, book.label, [book]),
      ...[first, revised].map((edition) =>
        readCreatedSubject(stack, edition, { property: 'schema:exampleOfWork', target: book.id }),
      ),
    ]);

    const journey = await openMemberBooks();
    const books = journey.continueOnPage();
    const page = await openBookThroughEdition(books, stack.web, book, [first, revised], timing);
    page.setDefaultTimeout(25_000);

    let started = performance.now();
    await page.getByRole('link', { name: 'Read hosted books', exact: true }).click();
    await page.waitForURL(
      (url) => url.pathname === `/en/books/${book.id}/read` && url.searchParams.get('view') === 'catalogues',
    );
    console.info(`hosted-book-resume: selected Edition led to the exact Work chooser for ${book.id}`);
    const chooser = page.locator('[data-slot="hosted-book-catalogues"]');
    const chosen = chooser.locator(`[data-book-catalogue="${fixture.catalogueId}"]`);
    await chosen.waitFor();
    timing('Work to available catalogues', performance.now() - started);
    started = performance.now();
    const beforeChoice = stack.kernelRequests().length;
    await chosen.click();
    const reader = page.locator('[data-slot="hosted-book-reader"]');
    const chapter = reader
      .locator(`[data-occurrence="${fixture.occurrenceId}"] a[href*="view=chapter"]`)
      .filter({ hasText: chapterTitle });
    try {
      await chapter.waitFor();
      timing('catalogue to chapter link', performance.now() - started);
      started = performance.now();
      await chapter.click();
    } catch (error) {
      const root = await fixture.member.hostedCatalogues({ id: fixture.catalogueId }).children.get({
        query: { kind: 'publication', revisionId: fixture.publicationRevisionId, limit: '20' },
      });
      const state = await page.evaluate(() => ({
        path: location.pathname,
        heading: document.querySelector('main h1')?.textContent?.trim(),
        outline: document.querySelector('main [data-slot="book-outline"]') !== null,
        statuses: [...document.querySelectorAll('main [role="status"]')].map((element) => element.textContent?.trim()),
      }));
      await stack.syncKernelRequests();
      const requests = stack
        .kernelRequests()
        .slice(beforeChoice)
        .filter(({ fixtureRequest }) => !fixtureRequest)
        .map(({ url, responseStatus }) => ({ path: url.split('?')[0], status: responseStatus }));
      throw new Error(
        `Cannot open the published chapter: ${JSON.stringify({ ...state, requests, rootStatus: root.status, rootItems: root.data?.items.map(({ kind, availability }) => ({ kind, availability })) })}`,
        { cause: error },
      );
    }
    const chapterHeading = page.getByRole('heading', { name: chapterTitle, exact: true });
    await chapterHeading.waitFor();
    const article = page.locator('article.book-reading-display');
    await article.getByText(paragraphs[0]!, { exact: true }).waitFor();
    timing('chapter to first readable paragraph', performance.now() - started);
    started = performance.now();
    await page.evaluate(() => history.back());
    await chapter.waitFor();
    timing('Back to chapter list', performance.now() - started);
    started = performance.now();
    await page.evaluate(() => history.forward());
    await chapterHeading.waitFor();
    const chapterAddress = new URL(page.url());
    expect(chapterAddress.pathname).toBe(`/en/books/${fixture.catalogueId}/read`);
    expect(chapterAddress.searchParams.get('subject')).toBe(book.id);
    expect(chapterAddress.searchParams.get('occurrence')).toBe(fixture.occurrenceId);
    console.info('hosted-book-resume: browser Back and Forward restored the exact chapter');

    const target = article.getByText(targetText, { exact: true });
    await target.waitFor({ state: 'attached' });
    timing('Forward to exact chapter', performance.now() - started);
    const blockId = await target.evaluate((node) => node.closest('[data-block-id]')?.getAttribute('data-block-id'));
    if (!blockId) throw new Error('The mid-chapter paragraph did not expose a stable block ID');
    expect(await article.locator('[data-block-id]').first().getAttribute('data-block-id')).not.toBe(blockId);

    const save = page.getByRole('button', { name: 'Save visible block', exact: true });
    try {
      const checkpoint = page.locator('[data-slot="reading-position"]');
      const retry = checkpoint.getByRole('button', { name: 'Retry', exact: true });
      await save.or(retry).first().waitFor();
      await save.and(page.locator(':enabled')).waitFor({ timeout: 5_000 });
    } catch (cause) {
      const [direct] = await Promise.all([
        fixture.member.libraryHostedReading.metadata.get({ query: { subjectId: fixture.subjectId } }),
        stack.syncKernelRequests(),
      ]);
      const browserReads = stack
        .kernelRequests()
        .filter((request) => !request.fixtureRequest && request.url.startsWith('/v1/libraryHostedReading/metadata?'))
        .slice(-4)
        .map(({ responseStatus, access }) => ({
          responseStatus,
          authenticated: access?.authenticated,
          authorized: access?.authorized,
        }));
      const panel = await page.evaluate(() => {
        const section = document.querySelector('[data-slot="reading-position"]');
        return { present: Boolean(section), status: section?.querySelector('[role="status"]')?.textContent?.trim() };
      });
      throw new Error(
        `Hosted Book checkpoint unavailable: ${JSON.stringify({ directStatus: direct.status, directState: direct.data?.state, browserReads, panel })}`,
        { cause },
      );
    }
    await target.evaluate((node) => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await target.evaluate((node) => {
      const panel = document.querySelector('[data-slot="reading-position"]');
      if (!panel) throw new Error('The chapter has no reading position panel');
      window.scrollBy({
        top: node.getBoundingClientRect().top - panel.getBoundingClientRect().bottom - 12,
        behavior: 'instant',
      });
    });
    // Playwright's normal click can first scroll an offscreen button back to the start.
    // Require that the control is already hit-testable where the reader is.
    expect(
      await save.evaluate((button) => {
        const box = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
      }),
    ).toBe(true);
    started = performance.now();
    await save.click();
    await page.getByText('Reading position saved.', { exact: true }).waitFor();
    const acknowledged = performance.now();
    timing('save to acknowledgement', acknowledged - started);
    const saved = await fixture.member.libraryHostedReading.metadata.get({ query: { subjectId: fixture.subjectId } });
    expect(saved.status).toBe(200);
    expect(saved.data).toMatchObject({
      state: 'saved',
      address: {
        occurrenceId: fixture.occurrenceId,
        publicationRevisionId: fixture.publicationRevisionId,
        targetPostId: fixture.chapter.postId,
        targetRevisionId: fixture.chapter.revisionId,
        targetSha256: fixture.chapter.sha256,
        documentPosition: { blockId, offset: 0 },
      },
    });
    timing('acknowledgement to exact private readback', performance.now() - acknowledged);

    async function checkResume(resumed: Page, visit: string) {
      resumed.setDefaultTimeout(25_000);
      const link = resumed.locator(`a[href*="occurrence=${fixture.occurrenceId}"]`).filter({ hasText: chapterTitle });
      await link.waitFor();
      const ready = performance.now();
      timing(visit + ' to exact Continue link', ready - started);
      let documents = 0;
      resumed.on('request', (request) => {
        if (request.isNavigationRequest() && request.frame() === resumed.mainFrame()) documents++;
      });
      const origin = performance.now();
      await link.click();
      await resumed.getByRole('heading', { name: chapterTitle, exact: true }).waitFor();
      const heading = performance.now();
      const url = new URL(resumed.url());
      expect(url.pathname).toBe(chapterAddress.pathname);
      for (const field of [
        'subject',
        'release',
        'occurrence',
        'bodyLanguage',
        'bodyPost',
        'bodyRevision',
        'bodySha256',
      ]) {
        expect(url.searchParams.get(field), `restored chapter ${field}`).toBe(chapterAddress.searchParams.get(field));
      }
      expect(url.searchParams.get('bodyRevision')).toBe(fixture.chapter.revisionId);
      expect(url.href).not.toContain(blockId);
      // Check the actual saved text and its placement over consecutive animation frames.
      await resumed.waitForFunction(
        async ({ id, text }) => {
          const block = [...document.querySelectorAll('article.book-reading-display [data-block-id]')].find(
            (node) => node.getAttribute('data-block-id') === id,
          );
          const panel = document.querySelector('[data-slot="reading-position"]');
          if (!block || !panel || block.textContent?.trim() !== text) return false;
          const restored = () => {
            const top = block.getBoundingClientRect().top;
            const inset = panel.getBoundingClientRect().bottom;
            return (
              block.isConnected &&
              panel.isConnected &&
              window.scrollY > 0 &&
              inset > 0 &&
              top >= inset &&
              top <= inset + 40 &&
              top < window.innerHeight
            );
          };
          if (!restored()) return false;
          await new Promise(requestAnimationFrame);
          return restored();
        },
        { id: blockId, text: targetText },
      );
      const aligned = performance.now();
      timing(visit + ' Continue to exact paragraph', aligned - origin);
      timing(visit + ' Continue to chapter heading', heading - origin);
      timing(visit + ' chapter heading to paragraph alignment', aligned - heading);
      expect(documents, 'The reader reopens the exact chapter without reloading the application').toBe(0);
      await resumed.close();
    }

    await page.close();
    const phone = await journey.context.newPage();
    started = performance.now();
    await phone.goto(`${stack.web}/en/library/continue`, { waitUntil: 'domcontentloaded' });
    await checkResume(phone, 'new phone tab');

    const desktop = await auth.newContext('bob', { viewport: { width: 1365, height: 800 } });
    expect(desktop).not.toBe(journey.context);
    expect(await desktop.cookies()).toHaveLength(0);
    started = performance.now();
    const onStage = signInTimings('desktop');
    const signedIn = await auth.signIn('bob', { context: desktop, returnTo: '/en/library/continue', onStage });
    onStage('ready');
    await checkResume(signedIn.continueOnPage(), 'new desktop sign-in');
  },
  lifecycle,
);
