import { expect, setDefaultTimeout } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { Locator, Page, Request, Response } from 'playwright';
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
import { bundledWebFixtureTimeoutMs, startNativeWebStack, type NativeKernelRequest, type NativeWebStack } from './stack.ts';
import { observeWebDocumentModules } from './web-document-modules.ts';
import { browserComplete, currentOwner, ReturnRequests, withinReturn } from './j4-return-requests.ts';

setDefaultTimeout(900_000);

const lifecycle = new NativeTestLifecycle('hosted Book member resume');
let stack: NativeWebStack;
let auth: NativeAuthStack;

nativeBeforeAll(lifecycle, bundledWebFixtureTimeoutMs + 120_000, async () => {
  await prepareBookCatalogueSearch();
  // Drive the shipped browser bundle, not Vite's cold graph of individual source modules.
  stack = await startNativeWebStack({ localShowcaseBoardCreation: true, bundledClient: true, observePersonalAccess: true });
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

function observeReturn(page: Page) {
  const counts = new ReturnRequests<Request>();
  const server = (r: Request) => new URL(r.url()).pathname.startsWith('/_serverFn/');
  page.on('request', (r) => {
    if (r.isNavigationRequest() && r.frame() === page.mainFrame()) counts.active.navigation++;
    if (r.resourceType() === 'script') counts.active.scriptLoads++;
    if (!server(r)) return;
    const has = (...keys: string[]) =>
      [...new URL(r.url()).searchParams.values()].some((value) => keys.every((key) => value.includes(key)));
    counts.begin(r, has('currentReleaseRevisionId', 'currentStructureRevisionId') ? 'bodies'
      : has('catalogueId', 'locale', 'search') ? 'admissions'
      : has('viewer', 'subjectId', 'locale') ? 'positions' : 'other');
  });
  page.on('response', (r) => {
    if (server(r.request()) && r.status() >= 400) counts.reject(r.request());
  });
  page.on('requestfinished', (r) => { if (server(r)) counts.finish(r, false); });
  page.on('requestfailed', (r) => { if (server(r)) counts.finish(r, true); });
  page.on('pageerror', () => counts.active.errors++);
  return counts;
}

// This browser clock starts at the actual click. Host activation and Playwright waits remain separate.
async function startReturnClock(page: Page, title: string, id: string, text: string) {
  await page.evaluate(({ title, id, text }) => {
    performance.setResourceTimingBufferSize(2_048);
    document.addEventListener('click', () => {
      const start = performance.now();
      performance.mark('j4-activation');
      let heading = false;
      let previous: Element | null = null;
      let priorPanel: Element | null = null;
      const observe = () => {
        if (performance.now() - start > 25_000 || performance.getEntriesByName('j4-follow-activation').length) return;
        const reader = document.querySelector('[data-slot="hosted-book-reader"]');
        const h = reader?.querySelector('h1');
        if (!heading && h && h.textContent?.trim() === title && h.getClientRects().length &&
          getComputedStyle(h).visibility === 'visible') {
          performance.mark('j4-heading');
          heading = true;
        }
        const block = reader?.querySelector('article.book-reading-display [data-block-id="' + CSS.escape(id) + '"]');
        const panel = document.querySelector('[data-slot="reading-position"]');
        const box = block?.getBoundingClientRect();
        const bottom = panel?.getBoundingClientRect().bottom;
        if (block && panel && box && bottom && bottom > 0 && box.height > 0 && block.textContent?.trim() === text &&
            window.scrollY > 0 && box.top >= bottom && box.top <= bottom + 40 && box.top < innerHeight &&
            getComputedStyle(block).visibility === 'visible') {
          if (previous === block && priorPanel === panel && heading) {
            performance.mark('j4-aligned');
            return;
          }
          previous = block;
          priorPanel = panel;
        } else previous = priorPanel = null;
        requestAnimationFrame(observe);
      };
      requestAnimationFrame(observe);
    }, { once: true, capture: true });
  }, { title, id, text });
}

async function returnPhases(page: Page, follow: boolean) {
  return page.evaluate((follow) => {
    const start = performance.getEntriesByName(follow ? 'j4-follow-activation' : 'j4-activation', 'mark');
    if (start.length !== 1) return null;
    const time = start[0]!.startTime;
    const until = follow ? Infinity : performance.getEntriesByName('j4-follow-activation', 'mark')[0]?.startTime ?? Infinity;
    const inWindow = (r: PerformanceEntry) => r.startTime >= time && r.startTime < until;
    const mark = (key: string) => {
      const found = performance.getEntriesByName(key, 'mark').filter(inWindow);
      return found.length === 1 ? found[0]!.startTime - time : null;
    };
    const resources = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter(inWindow);
    const all = resources.filter((r) => new URL(r.name).pathname.startsWith('/_serverFn/'));
    const has = (r: PerformanceResourceTiming, ...keys: string[]) =>
      [...new URL(r.name).searchParams.values()].some((value) => keys.every((key) => value.includes(key)));
    const bodies = all.filter((r) => has(r, 'currentReleaseRevisionId', 'currentStructureRevisionId'));
    const entries = all.filter((r) => !bodies.includes(r) && has(r, 'catalogueId', 'locale', 'search'));
    const positions = all.filter((r) => !bodies.includes(r) && !entries.includes(r) && has(r, 'viewer', 'subjectId', 'locale'));
    const scripts = resources.filter((r) => r.initiatorType === 'script' || new URL(r.name).pathname.endsWith('.js'));
    const summary = (calls: PerformanceResourceTiming[]) => ({
      count: calls.length,
      intervals: calls.slice(0, 4).map((r) => [
        r.startTime - time, r.responseEnd >= r.startTime ? r.responseEnd - time : null,
      ] as const),
    });
    return {
      refreshes: performance.getEntriesByName('j4-session-reload', 'mark').filter(inWindow).length,
      refreshMs: mark('j4-session-reload'),
      headingFrameMs: mark('j4-heading'),
      alignedFrameMs: mark('j4-aligned'),
      entries: summary(entries), bodies: summary(bodies), positions: summary(positions),
      scripts: summary(scripts), resources: all.length,
    };
  }, follow);
}

// A late response must finish in its issuing bucket. Only this diagnostic drain follows the user clocks.
async function finishReturn(page: Page, meter: ReturnRequests<Request>, follow: boolean) {
  const until = performance.now() + 2_000;
  while (performance.now() < until) {
    if (meter.unsettled) {
      await Bun.sleep(10);
      continue;
    }
    const submitted = meter.entry.submitted + meter.follow.submitted;
    const phases = await returnPhases(page, false);
    const followPhases = follow ? await returnPhases(page, true) : null;
    if (!meter.unsettled && submitted === meter.entry.submitted + meter.follow.submitted &&
        phases && phases.alignedFrameMs !== null && performance.now() <= until) return { phases, followPhases, submitted };
    await Bun.sleep(10);
  }
  return null;
}

function observed(phases: Awaited<ReturnType<typeof returnPhases>>, browser: ReturnRequests<Request>['entry'], follow: boolean) {
  if (!phases || !browserComplete(browser) || phases.entries.count !== 1 || phases.bodies.count !== 1 ||
    phases.positions.count !== 1 || phases.resources !== browser.submitted) return false;
  const admission = phases.entries.intervals[0]!;
  const page = phases.bodies.intervals[0]!;
  const position = phases.positions.intervals[0]!;
  if (admission[1] === null || page[1] === null || position[1] === null ||
    admission[1] > page[0] || page[1] > position[0]) return false;
  return follow || (phases.headingFrameMs !== null && phases.headingFrameMs >= page[1] &&
    withinReturn({ begin: position[0], end: position[1] }, phases.alignedFrameMs));
}

function returnCharges(
  requests: readonly NativeKernelRequest[],
  fixture: Awaited<ReturnType<typeof createPrepublishedReaderControl>>,
  language: string | null,
) {
  const totals = {
    all: 0, fixture: 0, outstanding: 0, rejected: 0, writes: 0, wrongActor: 0, catalogue: 0, titles: 0,
    metadata: 0, exactBody: 0, otherBody: 0, previous: 0, next: 0, positions: 0, ownerPositions: 0,
    openingHead: 0, closingHead: 0, children: 0, unknownOwner: 0, wrongBinding: 0,
    entry: 0, guardRequests: 0, guardedBody: 0, closingAfterGuard: 0, positionAfterGuard: 0,
  };
  const base = '/v1/hostedCatalogues/' + fixture.catalogueId;
  const chapter = base + '/occurrences/' + fixture.occurrenceId;
  for (const r of requests) {
    if (r.fixtureRequest) {
      totals.fixture++;
      continue;
    }
    const { pathname, searchParams: query } = new URL(r.url, stack.web);
    totals.all++;
    if (r.responseStatus === undefined) totals.outstanding++;
    else if (r.responseStatus >= 400) totals.rejected++;
    if (!['GET', 'HEAD', 'OPTIONS'].includes(r.method)) totals.writes++;
    const owner = currentOwner(r.access, fixture.memberAccountId);
    if (r.access?.actorId && r.access.actorId !== fixture.memberAccountId) totals.wrongActor++;
    const success = r.method === 'GET' && r.responseStatus === 200;
    const publication = success && query.get('kind') === 'publication';
    const frozen = publication && query.get('revisionId') === fixture.publicationRevisionId;
    const target = query.get('targetPostId') === fixture.chapter.postId && !query.has('targetDocumentId') &&
      query.get('targetRevisionId') === fixture.chapter.revisionId &&
      query.get('targetSha256') === fixture.chapter.sha256 && query.get('language') === language;
    const exact = frozen && target;
    if (pathname === base || pathname.startsWith(base + '/')) {
      if (!owner) totals.unknownOwner++;
      if (!publication || (query.has('revisionId') && !frozen)) totals.wrongBinding++;
    }
    if (pathname === base) {
      totals.catalogue++;
      if (query.get('includeTitle') === '1' && !query.has('revisionId')) {
        totals.titles++;
        if (query.has('ifReleaseId')) {
          if (owner && publication && target && !totals.exactBody &&
              query.get('ifReleaseId') === fixture.publicationRevisionId &&
              query.get('occurrenceId') === fixture.occurrenceId) totals.entry++;
          else totals.wrongBinding++;
        }
      } else if (!query.has('revisionId') && !query.has('includeTitle')) {
        if (totals.metadata && !totals.exactBody && !totals.children) totals.openingHead++;
        if ((totals.exactBody && totals.previous && totals.next) || (totals.children && totals.metadata === 2)) {
          totals.closingHead++;
          if (totals.guardedBody === 1 && owner && publication) totals.closingAfterGuard++;
        }
      }
    }
    if (pathname === chapter + '/metadata') {
      totals.metadata++;
      if (!exact) totals.wrongBinding++;
    }
    if (pathname === base + '/children') {
      totals.children++;
      if (!frozen) totals.wrongBinding++;
    }
    if (pathname === chapter + '/navigation') {
      if (!frozen) totals.wrongBinding++;
      if (query.get('direction') === 'previous') totals.previous++;
      if (query.get('direction') === 'next') totals.next++;
    }
    if (pathname.startsWith('/v1/hostedCatalogues/') && pathname.endsWith('/body')) {
      if (query.has('currentStructureRevisionId')) totals.guardRequests++;
      if (pathname === chapter + '/body' && exact && owner) {
        totals.exactBody++;
        if (totals.entry === 1 && !totals.previous && !totals.next &&
            query.get('currentStructureRevisionId') === fixture.structureRevisionId) totals.guardedBody++;
      } else totals.otherBody++;
    }
    if (pathname === '/v1/libraryHostedReading/metadata') {
      totals.positions++;
      if (success && query.get('subjectId') === fixture.subjectId && owner) {
        totals.ownerPositions++;
        if (totals.closingAfterGuard === 1) totals.positionAfterGuard++;
      }
    }
  }
  return totals;
}

function admitted(cost: ReturnType<typeof returnCharges>, follow: boolean) {
  return !cost.outstanding && !cost.rejected && !cost.writes && !cost.wrongActor && !cost.otherBody &&
    !cost.unknownOwner && !cost.wrongBinding && cost.closingHead === 1 &&
    cost.titles === 1 && cost.positions === 1 && cost.ownerPositions === 1 &&
    (follow
      ? !cost.entry && !cost.guardRequests && cost.openingHead === 1 && cost.metadata === 2 &&
        cost.children === 1 && !cost.exactBody && !cost.previous && !cost.next
      : cost.entry === 1 && cost.guardRequests === 1 && cost.guardedBody === 1 &&
        cost.closingAfterGuard === 1 && cost.positionAfterGuard === 1 && cost.catalogue === 2 &&
        !cost.openingHead && !cost.metadata && !cost.children && cost.exactBody === 1 &&
        cost.previous === 1 && cost.next === 1);
}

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
    console.info('j4-plan', JSON.stringify({ offers: 2, additionalDesktopContents: 1 }));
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

    const returnResults: boolean[] = [];
    async function checkResume(resumed: Page, visit: string) {
      resumed.setDefaultTimeout(25_000);
      const link = resumed.locator(`a[href*="occurrence=${fixture.occurrenceId}"]`).filter({ hasText: chapterTitle });
      await link.waitFor();
      const ready = performance.now();
      timing(visit + ' to exact Continue link', ready - started);
      const before = (await stack.sampleKernelRequests()).length;
      const browser = observeReturn(resumed);
      await startReturnClock(resumed, chapterTitle, blockId!, targetText);
      const origin = performance.now();
      let restored = false;
      try {
        await verifyReturn(resumed, link, visit, origin);
        restored = true;
      } finally {
        const sampledAt = performance.now();
        const openAtVisible = browser.unsettled;
        const follow = restored && visit === 'new desktop sign-in';
        const split = follow ? (await stack.sampleKernelRequests()).length : undefined;
        let followed = false;
        let followMs: number | undefined;
        if (follow) {
          browser.active = browser.follow;
          await resumed.evaluate(() => {
            document.addEventListener('click', () => performance.mark('j4-follow-activation'), { once: true, capture: true });
          });
          const from = performance.now();
          try {
            const reader = resumed.locator('[data-slot="hosted-book-reader"]');
            await reader.getByRole('link', { name: 'All contents', exact: true }).click();
            const row = reader
              .locator(`[data-occurrence="${fixture.occurrenceId}"] a[href*="view=chapter"]`)
              .filter({ hasText: chapterTitle });
            await row.waitFor();
            const location = new URL(resumed.url());
            const href = await row.getAttribute('href');
            const destination = href ? new URL(href, location) : undefined;
            followed =
              location.pathname === chapterAddress.pathname && location.searchParams.get('view') === 'contents' &&
              destination?.pathname === chapterAddress.pathname &&
              destination.searchParams.get('subject') === fixture.subjectId &&
              destination.searchParams.get('bodyLanguage') === chapterAddress.searchParams.get('bodyLanguage') &&
              !destination.searchParams.has('bodyDocument') &&
              destination.searchParams.get('release') === fixture.publicationRevisionId &&
              destination.searchParams.get('occurrence') === fixture.occurrenceId &&
              destination.searchParams.get('bodyPost') === fixture.chapter.postId &&
              destination.searchParams.get('bodyRevision') === fixture.chapter.revisionId &&
              destination.searchParams.get('bodySha256') === fixture.chapter.sha256 &&
              !destination.href.includes(blockId!);
          } catch {
            followed = false;
          }
          followMs = performance.now() - from;
        }
        const drainAt = performance.now();
        const drained = await settledWithin(finishReturn(resumed, browser, follow), 2_100).catch(() => null);
        const drainMs = performance.now() - drainAt;
        const openBeforeClose = browser.unsettled;
        const closed = await resumed.close().then(() => true, () => false);
        const flushed = await stack.syncKernelRequests().then(() => true, () => false);
        const paid = stack.kernelRequests();
        const language = chapterAddress.searchParams.get('bodyLanguage');
        const kernel = returnCharges(paid.slice(before, split), fixture, language);
        const complete = !!drained && !openBeforeClose && !browser.unsettled &&
          drained.submitted === browser.entry.submitted + browser.follow.submitted;
        const witnessed = complete && observed(drained!.phases, browser.entry, false) && admitted(kernel, false);
        console.info('j4-return', JSON.stringify({
          phone: visit === 'new phone tab', restored, witnessed, closed, flushed, preparationMs: origin - ready,
          verificationMs: sampledAt - origin, throughFollowAndCloseMs: performance.now() - sampledAt,
          drainMs, openAtVisible, openBeforeClose, outstanding: browser.unsettled, outsideFinished: browser.outsideFinished,
          outsideRejected: browser.outsideRejected, outsideFailed: browser.outsideFailed,
          browser: browser.entry, phases: drained?.phases ?? null, kernel,
        }));
        if (split !== undefined) {
          const cost = returnCharges(paid.slice(split), fixture, language);
          const confirmed = complete && observed(drained!.followPhases, browser.follow, true) && admitted(cost, true);
          console.info('j4-follow', JSON.stringify({
            followed, followMs, closed, flushed, confirmed, phases: drained?.followPhases ?? null,
            browser: browser.follow, kernel: cost,
          }));
          returnResults.push(followed && confirmed);
        }
        returnResults.push(closed && flushed && restored && witnessed);
      }
    }

    async function verifyReturn(resumed: Page, link: Locator, visit: string, origin: number) {
      let documents = 0;
      resumed.on('request', (request) => {
        if (request.isNavigationRequest() && request.frame() === resumed.mainFrame()) documents++;
      });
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
      expect(url.searchParams.has('bodyDocument')).toBe(false);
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
    expect(returnResults).toEqual([true, true, true]);
  },
  lifecycle,
);
