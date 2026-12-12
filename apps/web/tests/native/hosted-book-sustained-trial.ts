import { chapterWall } from './hosted-book-sustained-wall.ts';
import { randomUUID } from 'node:crypto';
import { serializeDocument } from '@rezics/document';
import type { KernelClient } from '@rezics/client';
import type { Locator, Page, Request } from 'playwright';
import { hostedBookHref } from '../../src/books/reader/address.ts';
import { hostedOccurrenceId } from '../../src/studio/hosted-structure.ts';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { createJourneyPost, nativeKernelClient, type JourneyPost } from './hosted-book-journey-fixture.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { createPublishAttachmentWorkPlace } from './publish-attachment-reply-fixture.ts';
import { bundledWebFixtureTimeoutMs, startNativeWebStack, type NativeKernelRequest, type NativeWebStack } from './stack.ts';

// Every registration owns its stack, browser, fixtures, lifecycle, telemetry and proof variables.
export function registerSustainedVisit(trial: 'A1' | 'B1' | 'B2' | 'A2') {
const pathArm = trial === 'A1' || trial === 'A2' ? 'scalar' : 'batch';
const lifecycle = new NativeTestLifecycle('Sustained hosted chapter transitions ' + trial);
let stack: NativeWebStack;
let auth: NativeAuthStack;
const headers = () => ({ 'idempotency-key': JSON.stringify(randomUUID()) });
const runs = 5;
const width = 5;
const depth = 15;

function requireProof(value: unknown): asserts value {
  if (!value) throw new Error('Required reader proof missing');
}

function data<T>(reply: { status: number; data?: T | null; error?: unknown }, status = 200): T {
  requireProof(reply.status === status && !reply.error && reply.data != null);
  return reply.data;
}

function report(event: string, fields: Record<string, unknown>) {
  console.info('j3-observation', JSON.stringify({ event, trial, ...fields }));
}

nativeBeforeAll(lifecycle, bundledWebFixtureTimeoutMs + 120_000, async () => {
  stack = await startNativeWebStack({
    localShowcaseBoardCreation: true,
    bundledClient: true,
    observePersonalAccess: true,
    j3PathArm: pathArm,
  });
  for (const group of ['personal_library', 'reading_progress']) {
    const opened = await stack.kernel('/v1/platform/exposure/' + group + ':open', { method: 'POST', headers: headers() }, 'governor');
    requireProof(opened.status === 200);
  }
  auth = await startAuthStack(stack);
});
nativeAfterAll(lifecycle, 180_000);

type Chapter = {
  occurrenceId: string;
  title: string;
  paragraphs: string[];
  post: JourneyPost;
  language?: string;
};

function target({ post }: Chapter) {
  return { threadId: post.threadId, postId: post.postId, revisionId: post.revisionId, sha256: post.sha256 };
}

let stage = 'initial';
let began = 0;
function phase(name: string, index?: number) {
  stage = name;
  report('phase', { stage, index, elapsedMs: performance.now() - began });
}

async function fixture() {
  phase('place');
  const { placeId } = await createPublishAttachmentWorkPlace(stack);
  phase('credentials');
  const owner = await stack.authPersona('alice', 'renew');
  const member = await stack.authPersona('bob', 'renew');
  requireProof(member.accountId !== owner.accountId);
  const author = nativeKernelClient(stack, 'alice', owner.authorization);
  const guest = nativeKernelClient(stack, 'anonymous');
  phase('subject');
  const subject = data(await author.subjects.post(
    { type: 'schema:Book', labels: { en: 'The Ferry Log' } },
    { headers: headers() },
  ), 201).subject;
  requireProof(subject.type === 'schema:Book' && subject.id);
  phase('opening');
  const opening = await createJourneyPost(author, placeId, subject.id, 'The Ferry Log', 'A spring voyage.', 'published');
  const catalogueId = opening.postId;
  const catalogue = author.hostedCatalogues({ id: catalogueId });
  const id = () => hostedOccurrenceId(catalogueId, randomUUID());
  phase('ancestry');
  const parts: { occurrenceId: string; kind: 'part'; title: string; parentId: string | null; position: number }[] = [];
  let parentId: string | null = null;
  for (let i = 1; i <= depth; i++) {
    const occurrenceId = await id();
    parts.push({ occurrenceId, kind: 'part' as const, title: 'Voyage ' + i, parentId, position: 0 });
    parentId = occurrenceId;
  }
  async function makeChapter(title: string, occurrenceId: string, language?: string): Promise<Chapter> {
    const paragraphs = Array.from({ length: 28 }, (_, n) =>
      title + ' · ' + (n + 1) + (language === 'fr'
        ? '. Le bac remonta le courant. Une lampe indiquait le chenal entre les collines.'
        : '. The ferry turned into the tide. A single lamp showed the channel between the dark hills.'),
    );
    phase('chapter', chapters.length);
    const post = await createJourneyPost(author, placeId, subject.id, title, paragraphs.join('\n'));
    phase('draft', chapters.length);
    const own = data(await author.posts({ id: post.postId }).get()).post;
    requireProof(own.availability === 'available' && own.authorId === owner.accountId &&
      own.revisionId === post.revisionId && own.sha256 === post.sha256 && own.visibility === 'draft');
    requireProof((await guest.posts({ id: post.postId }).get()).status === 404);
    return { title, occurrenceId, post, paragraphs, ...(language && { language }) };
  }
  const chapters: Chapter[] = [];
  for (let i = 0; i < width; i++)
    chapters.push(await makeChapter('Crossing ' + (i + 1), await id(), i === 1 ? 'en' : undefined));
  const first = chapters[0]!;
  const second = chapters[1]!;
  const alternate = await makeChapter('La traversée', second.occurrenceId, 'fr');
  const placements = [...parts, ...chapters.map((chapter, position) => ({
    occurrenceId: chapter.occurrenceId, title: chapter.title, kind: 'chapter' as const,
    position, parentId, target: target(chapter),
  }))];
  phase('structure');
  const structure = data(await author.hostedCatalogues.post({
    postId: catalogueId, threadId: opening.threadId, placements,
  }, { headers: headers() }), 201) as { catalogueId: string; revisionId: string };
  requireProof(structure.catalogueId === catalogueId);
  let head = structure.revisionId;
  for (const choice of [second, alternate]) {
    phase('language', Number(choice !== second));
    const bound = data(await catalogue.occurrences({ occurrenceId: second.occurrenceId }).$bindLanguage.post({
      expectedRevisionId: head, title: choice.title, language: choice.language!,
      target: target(choice), ...(choice === second ? { makeDefault: true } : {}),
    }, { headers: headers() }));
    head = bound.revisionId;
  }
  let consent: string | undefined;
  for (const chapter of [...chapters, alternate]) {
    phase('grant', chapters.indexOf(chapter));
    const permission = data(await author.posts({ id: chapter.post.postId }).$issueRevisionDisclosure.post(
      { catalogueId, target: target(chapter) }, { headers: headers() },
    ));
    requireProof(permission.state === 'issued' && permission.catalogueId === catalogueId);
    if (chapter === second) consent = permission.disclosureId;
  }
  requireProof(consent);
  const coordinator = async (persona: 'bob' | 'alice') => {
    const credential = await stack.authPersona(persona, 'renew');
    requireProof(credential.accountId === (persona === 'bob' ? member.accountId : owner.accountId));
    // The scoped Eden proxy synthesizes a route for 'then'. Keep it inside a plain record
    // so that async resolution cannot invoke a request instead of returning the client.
    return { client: nativeKernelClient(stack, persona, credential.authorization) };
  };
  const publish = async (client: KernelClient, previous: string | null) => {
    const published = data(await client.hostedCatalogues({ id: catalogueId }).$publish.post({
      expectedRevisionId: head, expectedPublicationId: previous,
      occurrenceIds: placements.filter((p) => !previous || p.occurrenceId !== second.occurrenceId)
        .map((p) => p.occurrenceId),
    }, { headers: headers() })) as { catalogueId: string; revisionId: string };
    requireProof(published.catalogueId === catalogueId && published.revisionId && published.revisionId !== previous);
    return published.revisionId;
  };
  phase('publish');
  const release = await publish(author, null);
  const href = (chapter: Chapter, version = release) => hostedBookHref(catalogueId, 'en', {
    view: 'chapter', release: version, occurrence: chapter.occurrenceId, subject: subject.id,
    bodyPost: chapter.post.postId, bodyRevision: chapter.post.revisionId, bodySha256: chapter.post.sha256,
    ...(chapter.language && { bodyLanguage: chapter.language }),
  });
  const exact = (actual: string, chapter: Chapter, version = release) => {
    const address = new URL(actual, stack.web);
    const wanted = new URL(href(chapter, version), stack.web);
    return address.origin === wanted.origin && address.pathname === wanted.pathname &&
      [...wanted.searchParams].every(([key, value]) =>
        address.searchParams.getAll(key).length === 1 && address.searchParams.get(key) === value) &&
      !address.searchParams.has('bodyDocument') &&
      address.searchParams.get('bodyLanguage') === (chapter.language ?? null);
  };
  const verify = async (client: KernelClient, chapter: Chapter, version = release, denied = false) => {
    const response = await client.hostedCatalogues({ id: catalogueId })
      .occurrences({ occurrenceId: chapter.occurrenceId }).body.get({ query: {
        kind: 'publication', revisionId: version, ...(chapter.language && { language: chapter.language }),
        targetPostId: chapter.post.postId, targetRevisionId: chapter.post.revisionId, targetSha256: chapter.post.sha256,
      } });
    if (denied && response.status === 404 && !response.data) return;
    const read = data(response) as {
      catalogueId: string; revisionId: string; selectedLanguage?: string | null;
      occurrence: { occurrenceId: string; availability: string; target?: ReturnType<typeof target> };
      document?: { sha256: string; canonicalBytes: string; authorId: string } | null;
    };
    requireProof(read.catalogueId === catalogueId && read.revisionId === version &&
      read.occurrence.occurrenceId === chapter.occurrenceId);
    if (denied) {
      requireProof(read.occurrence.availability === 'unavailable' && !read.document && !read.occurrence.target);
      return;
    }
    const pin = read.occurrence.target;
    requireProof(read.occurrence.availability === 'available' && pin &&
      pin.threadId === chapter.post.threadId && pin.postId === chapter.post.postId &&
      pin.revisionId === chapter.post.revisionId && pin.sha256 === chapter.post.sha256 &&
      (read.selectedLanguage ?? null) === (chapter.language ?? null) &&
      read.document?.sha256 === chapter.post.sha256 && read.document.authorId === owner.accountId &&
      Buffer.from(read.document.canonicalBytes, 'base64').toString('utf8') === serializeDocument(chapter.post.body));
  };
  for (const chapter of [...chapters, alternate]) {
    phase('guest', chapters.indexOf(chapter));
    await verify(guest, chapter);
    requireProof((await guest.posts({ id: chapter.post.postId }).get()).status === 404);
  }
  phase('reader');
  const { client: visitor } = await coordinator('bob');
  requireProof((await visitor.posts({ id: second.post.postId }).get()).status === 404);
  phase('metadata');
  const checkpoint = data(await visitor.libraryHostedReading.metadata.get({ query: { subjectId: subject.id } }));
  requireProof(checkpoint.state === 'none' && checkpoint.subjectId === subject.id);
  return {
    chapters, first, second, alternate, catalogueId, release, head, guest, href, exact, verify,
    member: member.accountId, subjectId: subject.id, coordinator, publish, consent, parts,
  };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;

type Frames = {
  firstUsefulMs: number | null;
  stableMs: number | null;
  firstParagraph: boolean;
  firstParagraphMs: number | null;
  beforeBodyFrames: number;
  blankFrames: number;
  pendingFrames: number;
  pendingShows: number;
  pendingStartMs: number | null;
  pendingEndMs: number | null;
  pendingHasStatus: boolean;
  largestFrameGapMs: number;
  denialLeak: boolean;
  focusMoved: boolean;
  headingFocus: boolean;
  focusVisible: boolean;
  transport: {
    visits: number; bodies: number; requests: number;
    admissionEndMs: number | null; bodyStartMs: number | null; bodyEndMs: number | null;
    entryStartMs: number | null; entrySentMs: number | null; entryHeadersMs: number | null;
    bodySentMs: number | null; bodyHeadersMs: number | null;
    wireBytes: number;
  };
};
type Tracking = Window & { __j3Observation?: Promise<Frames> };
type Action = 'next' | 'previous' | 'keyboard' | 'back' | 'forward' | 'language' | 'saved-previous' | 'old-next' | 'old-previous' | 'current-next' | 'denied';

async function watch(page: Page, chapter: Chapter, action: Action, priorText: string) {
  // A real click starts this clock, even for Enter. History has no click.
  await page.evaluate(({ text, action, priorText }) => {
    const track = window as Tracking;
    const back = action === 'back' || action === 'forward';
    track.__j3Observation = new Promise<Frames>((resolve) => {
      const start = () => {
        const origin = performance.now();
        const denied = action === 'denied';
        let firstUsefulMs: number | null = null;
        let firstParagraph = false;
        let firstParagraphMs: number | null = null;
        let beforeBodyFrames = 0;
        let blankFrames = 0;
        let pendingFrames = 0;
        let pendingShows = 0;
        let pendingStartMs: number | null = null;
        let pendingEndMs: number | null = null;
        let pendingHasStatus = true;
        let wasPending = false;
        let last = 0;
        let largestFrameGapMs = 0;
        let focusMoved = false;
        let denialLeak = false;
        let owner: Element | null = null;
        let previous: Element | null = null;
        let previousTop = 0;
        let stable = 0;
        const visible = (node: Element) => {
          const r = node.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0 || r.top < 0 || r.top + Math.min(r.height, 24) > innerHeight) return false;
          return node.contains(document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 12)));
        };
        const frame = () => {
          const ms = performance.now() - origin;
          largestFrameGapMs = Math.max(largestFrameGapMs, ms - last);
          last = ms;
          const loading = document.querySelector('[aria-busy="true"] > h1')?.parentElement;
          const pending = Boolean(loading?.getClientRects().length);
          if (pending) {
            pendingFrames++;
            pendingStartMs ??= ms;
            if (!wasPending) pendingShows++;
            pendingHasStatus &&= !!loading?.querySelector('[role="status"]')?.textContent?.trim();
          }
          if (wasPending && !pending) pendingEndMs = ms;
          wasPending = pending;
          const article = document.querySelector('article.book-reading-display');
          const first = article?.querySelector('[data-block-id]');
          const exact = first?.textContent?.trim() === text;
          if (denied && first && first.textContent?.trim() !== priorText) denialLeak = true;
          if (!article) {
            beforeBodyFrames++;
            if (!pending && !document.querySelector('[data-slot="hosted-book-reader"] [role="status"],[data-slot="hosted-book-visit"] [role="status"]'))
              blankFrames++;
          }
          let target: Element | null = null;
          if (denied && !article) {
            const status = document.querySelector('[data-slot="hosted-book-visit"] [role="status"]');
            if (status && visible(status) &&
                ['This reading is not available to the current viewer.', 'This publication, occurrence or exact revision was not found.']
                  .includes(status.textContent?.trim() ?? '')) target = status;
          } else if (!denied && article && exact) {
            target = [...article.querySelectorAll('[data-block-id]')].find(visible) ?? null;
          }
          if (target && !pending && document.visibilityState === 'visible') {
            const top = target.getBoundingClientRect().top;
            if (target === first) firstParagraphMs ??= ms;
            if (firstUsefulMs === null) {
              firstUsefulMs = ms;
              firstParagraph = target === first;
            }
            if (stable && owner !== document.activeElement) focusMoved = true;
            owner = document.activeElement;
            stable = previous === target && Math.abs(previousTop - top) <= 2 ? stable + 1 : 1;
            previous = target;
            previousTop = top;
          } else {
            stable = 0;
            previous = null;
          }
          if (stable < 4 && ms < 18_000) {
            requestAnimationFrame(frame);
            return;
          }
          const resources = (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
            .filter((r) => r.startTime >= origin && new URL(r.name).pathname.startsWith('/_serverFn/'));
          const has = (r: PerformanceResourceTiming, names: string[]) =>
            [...new URL(r.name).searchParams.values()].some((s) => names.every((name) => s.includes(name)));
          const bodies = resources.filter((r) => has(r, ['currentReleaseRevisionId', 'currentStructureRevisionId']));
          const visits = resources.filter((r) => has(r, ['catalogueId', 'locale', 'search']) && !bodies.includes(r));
          const body = bodies.length === 1 ? bodies[0] : undefined;
          const visit = visits.length === 1 ? visits[0] : undefined;
          resolve({
            firstUsefulMs, firstParagraph, firstParagraphMs, stableMs: stable >= 4 ? ms : null, beforeBodyFrames, blankFrames,
            pendingFrames, pendingShows, pendingStartMs, pendingEndMs, pendingHasStatus, largestFrameGapMs, denialLeak,
            focusMoved, headingFocus: !!owner?.matches('h1,h2,[role="heading"]'),
            focusVisible: owner === document.body || (!!owner?.isConnected && owner.getClientRects().length > 0),
            transport: {
              visits: visits.length, bodies: bodies.length, requests: resources.length,
              admissionEndMs: visit ? visit.responseEnd - origin : null,
              entryStartMs: visit ? visit.startTime - origin : null,
              entrySentMs: visit?.requestStart ? visit.requestStart - origin : null,
              entryHeadersMs: visit?.responseStart ? visit.responseStart - origin : null,
              bodySentMs: body?.requestStart ? body.requestStart - origin : null,
              bodyHeadersMs: body?.responseStart ? body.responseStart - origin : null,
              bodyStartMs: body ? body.startTime - origin : null,
              bodyEndMs: body ? body.responseEnd - origin : null,
              wireBytes: resources.reduce((sum, r) => sum + r.transferSize, 0),
            },
          });
        };
        requestAnimationFrame(frame);
      };
      if (back) start();
      else window.addEventListener('click', start, { capture: true, once: true });
    });
    if (action === 'back') history.back();
    if (action === 'forward') history.forward();
  }, { text: chapter.paragraphs[0]!, action, priorText });
}

async function outcome(page: Page) {
  return page.evaluate(async () => {
    const tracking = window as Tracking;
    const pending = tracking.__j3Observation;
    delete tracking.__j3Observation;
    if (!pending) return null;
    let timer = 0;
    try {
      return await Promise.race([pending, new Promise<null>((done) => {
        timer = window.setTimeout(() => done(null), 20_000);
      })]);
    } finally {
      clearTimeout(timer);
    }
  });
}

function observe(page: Page) {
  const counts = { documents: 0, submissions: 0, finished: 0, failed: 0, badStatus: 0, errors: 0 };
  const eligible = (r: Request) => new URL(r.url()).pathname.startsWith('/_serverFn/');
  page.on('request', (r) => {
    if (r.isNavigationRequest() && r.frame() === page.mainFrame()) counts.documents++;
    if (eligible(r)) counts.submissions++;
  });
  page.on('response', (r) => {
    if (eligible(r.request()) && r.status() >= 400) counts.badStatus++;
  });
  page.on('requestfinished', (r) => { if (eligible(r)) counts.finished++; });
  page.on('requestfailed', (r) => { if (eligible(r)) counts.failed++; });
  page.on('pageerror', () => { counts.errors++; });
  return counts;
}
type Counts = ReturnType<typeof observe>;

// Proofs stay inside this driver. Export only the fixed reason names and counts.
function descriptor(row: NativeKernelRequest, path: string, params: Record<string, string>) {
  const { pathname, searchParams } = new URL(row.url, stack.web);
  return row.method === 'GET' && pathname === path && searchParams.size === Object.keys(params).length &&
    Object.entries(params).every(([k, v]) => searchParams.getAll(k).length === 1 && searchParams.get(k) === v);
}

// A language switch can leave an explicit preference on later navigation.
// It never changes the selected publication or the navigated occurrence.
function neighbour(row: NativeKernelRequest, slot: string, version: string, direction: string) {
  const url = new URL(row.url, stack.web);
  const params: Record<string, string> = { kind: 'publication', direction, revisionId: version, limit: '1' };
  for (const key of ['language', 'preferredLanguages']) {
    const value = url.searchParams.get(key);
    if (value) params[key] = value;
  }
  return descriptor(row, slot + '/navigation', params);
}

function belongsToReader(row: NativeKernelRequest, f: Fixture) {
  return row.method === 'GET' && !!row.authorization &&
    row.access?.authenticated === true && row.access.actorId === f.member;
}

function exactSelection(chapter: Chapter) {
  return { targetPostId: chapter.post.postId, targetRevisionId: chapter.post.revisionId,
    targetSha256: chapter.post.sha256, ...(chapter.language ? { language: chapter.language } : {}) };
}

// This link is emitted only after unavailable saved metadata and a successful
// independent public catalogue read. Inspect the actual panel after timing.
async function showsRecovery(page: Page, f: Fixture) {
  const wanted = hostedBookHref(f.catalogueId, 'en', { subject: f.subjectId, view: 'contents' });
  return save(page).evaluate((button, href) => {
    const panel = button.closest('section');
    const links = panel?.querySelectorAll('a[href]');
    return links?.length === 1 && links[0]!.getAttribute('href') === href &&
      links[0]!.getClientRects().length > 0 && links[0]!.textContent?.trim() === 'All contents' &&
      !!panel?.querySelector('[role="status"]')?.textContent?.includes(
        'Your saved chapter is currently unavailable. The checkpoint is kept.',
      );
  }, wanted);
}

function recoveryProof(
  rows: readonly NativeKernelRequest[], f: Fixture, chapter: Chapter, action: Action,
  version: string, current: string, rendered: boolean,
) {
  if (action !== 'current-next') return 'not-offered';
  if (current === f.release || version !== current || chapter !== f.chapters[2]) return 'selection';
  if (!rendered) return 'panel';
  if (rows.length !== 8) return 'count';
  if (rows.slice(0, 7).some(row => !belongsToReader(row, f) || row.responseStatus !== 200)) return 'reader';
  const base = '/v1/hostedCatalogues/' + f.catalogueId;
  const slot = base + '/occurrences/' + chapter.occurrenceId;
  const exact = exactSelection(chapter);
  if (!descriptor(rows[0]!, base, { kind: 'publication', includeTitle: '1', ifReleaseId: version,
    occurrenceId: chapter.occurrenceId, ...exact }) ||
    !descriptor(rows[1]!, slot + '/body', { kind: 'publication', revisionId: version,
      currentStructureRevisionId: f.head, ...exact })) return 'admission';
  const middle = rows.slice(2, 5);
  if (!middle.some(row => descriptor(row, base + '/occurrences/' + f.parts.at(-1)!.occurrenceId + '/partPath',
    { revisionId: version })) || !['previous', 'next'].every(direction => middle.some(row =>
    neighbour(row, slot, version, direction))))
    return 'neighbours';
  if (!descriptor(rows[5]!, base, { kind: 'publication' })) return 'closure';
  if (!descriptor(rows[6]!, '/v1/libraryHostedReading/metadata', { subjectId: f.subjectId })) return 'owner';
  const last = rows[7]!;
  // Kernel actorOf returns anonymous on a missing Authorization header. A
  // missing access tap on a credentialed request is never anonymous proof.
  if (!descriptor(last, base, { kind: 'publication' }) || last.responseStatus !== 200 ||
      last.authorization !== null || last.session !== null || last.idempotencyKey !== null ||
      last.ifMatch !== null || last.body !== undefined ||
      (last.access !== undefined && (last.access.authenticated !== false || last.access.actorId !== null)))
    return 'public';
  return 'proved';
}

// The selected release still owns exact bytes and navigation. The ancestor
// path follows current placement unless the selected occurrence is omitted.
function placementProof(
  rows: readonly NativeKernelRequest[], path: NativeKernelRequest, f: Fixture, chapter: Chapter,
  action: Action, version: string, current: string,
) {
  if (action !== 'old-next' && action !== 'old-previous') return version === current;
  const omitted = action === 'old-next';
  if (version !== f.release || version === current || chapter !== (omitted ? f.second : f.first)) return false;
  const slot = '/v1/hostedCatalogues/' + f.catalogueId + '/occurrences/' + chapter.occurrenceId;
  const exact = { kind: 'publication', revisionId: version, ...exactSelection(chapter) };
  const placed = { kind: 'publication', revisionId: current, ...(chapter.language ? { language: chapter.language } : {}) };
  const at = rows.indexOf(path);
  const body = rows.findIndex(row => descriptor(row, slot + '/body', exact));
  const admission = rows.findIndex(row => descriptor(row, slot + '/metadata', exact));
  const placement = rows.findIndex(row => descriptor(row, slot + '/metadata', placed));
  if (!(0 <= admission && admission < body && body < placement && placement < at)) return false;
  if (![admission, body, placement].every(i => belongsToReader(rows[i]!, f) &&
      rows[i]!.responseStatus === (i === placement && omitted ? 404 : 200))) return false;
  const nav = rows.filter(row => new URL(row.url, stack.web).pathname === slot + '/navigation');
  return nav.length === 2 && ['previous', 'next'].every(direction => nav.some(row =>
    belongsToReader(row, f) && row.responseStatus === 200 && rows.indexOf(row) > placement &&
    neighbour(row, slot, version, direction)));
}

function paid(rows: readonly NativeKernelRequest[], f: Fixture, chapter: Chapter, version: string,
              recovery?: NativeKernelRequest) {
  const cost = {
    openingHead: 0, closingHead: 0, openingPinned: 0, closingPinned: 0,
    requestedEntry: 0, guardRequests: 0, guardedBody: 0, finalAfterGuard: 0, unknownReader: 0, publicRecovery: 0,
    all: 0, catalogue: 0, title: 0, metadata: 0, exactBody: 0, otherBody: 0, previous: 0, next: 0,
    path: 0, languages: 0, privateRead: 0, ownerRead: 0, writes: 0, unexpectedActor: 0, outstanding: 0, refusals: 0,
  };
  const base = '/v1/hostedCatalogues/' + f.catalogueId;
  for (const row of rows) {
    if (row.fixtureRequest) continue;
    cost.all++;
    const { pathname, searchParams: query } = new URL(row.url, stack.web);
    if (row.responseStatus === undefined) cost.outstanding++;
    else if (row.responseStatus >= 400) cost.refusals++;
    if (!['GET', 'HEAD', 'OPTIONS'].includes(row.method)) cost.writes++;
    if (row.access?.actorId && row.access.actorId !== f.member) cost.unexpectedActor++;
    // Keep the proved recovery in both totals. It never satisfies a reader cut.
    if (row === recovery) {
      cost.publicRecovery++;
      cost.catalogue++;
      continue;
    }
    const member = row.access?.authenticated === true && row.access.actorId === f.member;
    if ((pathname === base || pathname.startsWith(base + '/') || pathname === '/v1/libraryHostedReading/metadata') &&
        !member) cost.unknownReader++;
    if (pathname === '/v1/libraryHostedReading/metadata') {
      cost.privateRead++;
      if (query.get('subjectId') === f.subjectId && row.access?.actorId === f.member && row.responseStatus === 200)
        cost.ownerRead++;
    }
    if (pathname === base) {
      cost.catalogue++;
      if (query.get('includeTitle') === '1') cost.title++;
      if (row.method === 'GET' && row.responseStatus === 200 && row.access?.actorId === f.member &&
          query.get('kind') === 'publication' && query.get('includeTitle') === '1' && !query.has('revisionId') &&
          query.get('ifReleaseId') === version && query.get('occurrenceId') === chapter.occurrenceId &&
          query.get('targetPostId') === chapter.post.postId && query.get('targetRevisionId') === chapter.post.revisionId &&
          query.get('targetSha256') === chapter.post.sha256 && query.get('language') === (chapter.language ?? null) &&
          !query.has('targetDocumentId') && cost.exactBody === 0) cost.requestedEntry++;
      if (row.method === 'GET' && row.responseStatus === 200 && query.get('kind') === 'publication' &&
          !query.has('includeTitle')) {
        // Bracket the exact body in the ordered request ledger. Exclude loader
        // descriptors before occurrence admission and control traffic before the path.
        const opening = cost.metadata > 0 && cost.exactBody === 0;
        const closing = cost.exactBody === 1 && cost.previous > 0 && cost.next > 0 && cost.path > 0;
        if (!query.has('revisionId')) {
          if (opening) cost.openingHead++;
          if (closing) cost.closingHead++;
          if (closing && cost.guardedBody === 1 && row.access?.actorId === f.member) cost.finalAfterGuard++;
        } else if (query.get('revisionId') === version) {
          if (opening) cost.openingPinned++;
          if (closing) cost.closingPinned++;
        }
      }
    }
    if (pathname.startsWith('/v1/hostedCatalogues/') && pathname.endsWith('/body')) {
      if (query.has('currentStructureRevisionId')) cost.guardRequests++;
      if (!pathname.startsWith(base + '/occurrences/')) cost.otherBody++;
    }
    if (!pathname.startsWith(base + '/occurrences/')) continue;
    if (pathname.endsWith('/partPath')) cost.path++;
    if (pathname.endsWith('/languages')) cost.languages++;
    if (pathname.endsWith('/metadata')) cost.metadata++;
    if (pathname.endsWith('/navigation')) {
      if (query.get('direction') === 'previous') cost.previous++;
      if (query.get('direction') === 'next') cost.next++;
    }
    if (pathname.endsWith('/body')) {
      if (member && row.method === 'GET' && query.get('kind') === 'publication' && !query.has('targetDocumentId') &&
          pathname === base + '/occurrences/' + chapter.occurrenceId + '/body' &&
          query.get('revisionId') === version && query.get('targetPostId') === chapter.post.postId &&
          query.get('targetRevisionId') === chapter.post.revisionId && query.get('targetSha256') === chapter.post.sha256 &&
          query.get('language') === (chapter.language ?? null) && row.responseStatus === 200) {
        cost.exactBody++;
        if (row.method === 'GET' && row.access?.actorId === f.member && query.get('kind') === 'publication' &&
            query.get('currentStructureRevisionId') === f.head && cost.requestedEntry === 1 &&
            cost.previous === 0 && cost.next === 0 && cost.path === 0) cost.guardedBody++;
      } else cost.otherBody++;
    }
  }
  return cost;
}

function anchor(page: Page, action: Action) {
  const label = action === 'previous' || action === 'old-previous' || action === 'saved-previous' ? 'Previous chapter' : 'Next chapter';
  return page.locator('a:has(.book-step-label)').filter({ hasText: label });
}

const article = (page: Page) => page.locator('article.book-reading-display');
const save = (page: Page) => page.getByRole('button', { name: 'Save visible block', exact: true });

async function settled(page: Page, f: Fixture, chapter: Chapter, version: string) {
  await page.getByRole('heading', { name: chapter.title, exact: true }).waitFor();
  await article(page).getByText(chapter.paragraphs[0]!, { exact: true }).waitFor();
  await save(page).and(page.locator(':enabled')).waitFor();
  requireProof(f.exact(page.url(), chapter, version));
  requireProof(await article(page).evaluate((element, wanted) => {
    const blocks = [...element.querySelectorAll('[data-block-id]')];
    return blocks.length === wanted.length && blocks.every((node, i) =>
      !!node.getAttribute('data-block-id') && node.textContent?.trim() === wanted[i]);
  }, chapter.paragraphs));
  requireProof(await page.locator('[data-slot="hosted-book-reader"] nav').evaluateAll((navs, ids) =>
    navs.some((nav) => {
      const values = [...nav.querySelectorAll('a')].map((link) => new URL(link.href).searchParams.get('parent')).filter(Boolean);
      return values.length === ids.length && ids.every((id, index) => id === values[index]);
    }), f.parts.map((part) => part.occurrenceId)));
  if (chapter.language)
    requireProof(await page.locator('[lang="' + chapter.language + '"]').filter({ hasText: chapter.paragraphs[0]! }).count() > 0);
}

async function turn(
  page: Page,
  f: Fixture,
  counts: Counts,
  action: Action,
  chapter: Chapter,
  version = f.release,
  current = f.release,
) {
  await stack.syncKernelRequests();
  const before = stack.kernelRequests().length;
  const prior = { ...counts };
  const origin = await page.evaluate(() => performance.timeOrigin);
  const start = performance.now();
  let frames: Frames | null = null;
  let activation = false;
  let valid = false;
  let ended: number | null = null;
  let elapsed: number | null = null;
  try {
    let click: Locator | undefined;
    if (action === 'language') {
      const panel = page.locator('[data-slot="book-language-controls"]');
      const summary = panel.locator('summary');
      if (!(await summary.evaluate((e) => e.parentElement?.hasAttribute('open')))) await summary.click();
      click = panel.getByRole('button').filter({ hasText: chapter.title });
      await click.waitFor();
    } else if (action !== 'back' && action !== 'forward') {
      click = anchor(page, action);
      const href = await click.getAttribute('href');
      requireProof(href && f.exact(href, chapter, version));
    }
    await watch(page, chapter, action, f.first.paragraphs[0]!);
    if (click) {
      if (action === 'keyboard') await click.press('Enter');
      else await click.click();
    }
    activation = true;
    frames = await outcome(page);
    ended = performance.now() - start;
    requireProof(frames && frames.stableMs !== null && !frames.denialLeak);
    if (action === 'denied') {
      requireProof(f.exact(page.url(), chapter, version) && (await article(page).count()) === 0);
    } else {
      await settled(page, f, chapter, version);
    }
    elapsed = performance.now() - start;
    requireProof((await page.evaluate(() => performance.timeOrigin)) === origin && counts.documents === prior.documents);
    // Navigation must not leave focus in detached reader controls or move it again after settlement.
    const focus = await page.evaluate(async () => {
      const active = document.activeElement;
      await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
      return active === document.activeElement && !!active?.isConnected &&
        (active === document.body || active.getClientRects().length > 0);
    });
    // History may restore a prior position. A fresh Next must show the first paragraph.
    const opening = !['next', 'keyboard', 'old-next', 'current-next'].includes(action) ||
      (frames.firstParagraph && frames.firstParagraphMs !== null);
    valid = opening && focus && frames.pendingHasStatus && frames.focusVisible && (action !== 'keyboard' || frames.headingFocus);
  } finally {
    let flushed = true;
    await stack.syncKernelRequests().catch(() => { flushed = false; });
    const requests = stack.kernelRequests().slice(before);
    const traffic = requests.filter(row => !row.fixtureRequest);
    const rendered = action === 'current-next' && elapsed !== null && await showsRecovery(page, f).catch(() => false);
    const recovery = recoveryProof(traffic, f, chapter, action, version, current, rendered);
    const cost = paid(requests, f, chapter, version, recovery === 'proved' ? traffic.at(-1) : undefined);
    const paths = traffic.filter(row => new URL(row.url, stack.web).pathname.endsWith('/partPath'));
    const pathCost = { submitted: paths.length, confirmed: 0, sql: 0, closedSql: 0, readMs: 0, handleMs: 0 };
    const omitted = action === 'old-next';
    const historical = omitted || action === 'old-previous';
    const expectedPath = omitted ? version : current;
    const reasons = { count: Number(paths.length !== (action === 'denied' ? 0 : 1)), unflushed: Number(!flushed),
      missing: 0, arm: 0, lifecycle: 0, sql: 0, status: 0, actor: 0, ancestor: 0, placement: 0, revision: 0 };
    for (const row of paths) {
      const observation = row.j3Path;
      if (!observation) {
        reasons.missing++;
        continue;
      }
      pathCost.sql += observation.sql;
      pathCost.readMs += observation.readMs;
      pathCost.handleMs += observation.handleMs;
      const url = new URL(row.url, stack.web);
      const ancestor = '/v1/hostedCatalogues/' + f.catalogueId + '/occurrences/' +
        f.parts.at(-1)!.occurrenceId + '/partPath';
      if (observation.arm !== pathArm) reasons.arm++;
      else if (observation.started !== 1 || observation.closed !== 1) reasons.lifecycle++;
      else if (!Number.isSafeInteger(observation.sql) || observation.sql <= 0) reasons.sql++;
      else if (row.method !== 'GET' || row.responseStatus !== 200) reasons.status++;
      else if (!belongsToReader(row, f)) reasons.actor++;
      else if (url.pathname !== ancestor) reasons.ancestor++;
      else if (!placementProof(traffic, row, f, chapter, action, version, current)) reasons.placement++;
      else if (!descriptor(row, ancestor, { revisionId: expectedPath })) reasons.revision++;
      else {
        pathCost.confirmed++;
        pathCost.closedSql += observation.sql;
      }
    }
    // Missing measurements stay visible without changing the underlying visit outcome.
    const measured = action === 'denied' ? paths.length === 0 : paths.length === 1 && pathCost.confirmed === 1;
    const coordinate = action === 'denied' ? 'none' : !historical ? 'current' : omitted ? 'retained' : 'current-placement';
    report('path-price', { action, ...pathCost, measured, flushed, coordinate, reasons });
    report('wall', { action, ...chapterWall(requests, action, f, chapter, version, flushed) });
    const browser = Object.fromEntries(Object.keys(counts).map((k) =>
      [k, counts[k as keyof Counts] - prior[k as keyof Counts]]));
    const oldRelease = action === 'old-next' || action === 'old-previous' || action === 'denied';
    // Historical admission requests the current title but no current occurrence
    // is selected on a different head. Both old-release checks stay independent.
    const ordinary = !oldRelease && action !== 'language' && action !== 'current-next';
    const cuts = oldRelease
      ? cost.openingHead > 0 && cost.closingHead > 0 && cost.openingPinned > 0 &&
        cost.closingPinned > 0 && cost.catalogue >= 6 && cost.metadata >= 2 && cost.guardedBody === 0
      : cost.guardedBody === 1 && cost.finalAfterGuard >= 1 && cost.closingHead > 0 &&
        (ordinary ? cost.catalogue === 2 && cost.metadata === 0 : cost.catalogue >= 2);
    // Count every submitted guard even when an unrelated or failed body never qualified.
    const confirmedRecovery = action === 'current-next'
      ? recovery === 'proved' && cost.publicRecovery === 1 && cost.catalogue === 3 && cost.closingHead === 1 &&
        cost.finalAfterGuard === 1 && cost.privateRead === 1 && cost.ownerRead === 1
      : recovery === 'not-offered' && cost.publicRecovery === 0;
    const paidBody = confirmedRecovery && cost.unknownReader === 0 && cost.requestedEntry === 1 &&
      cost.guardRequests === (oldRelease ? 0 : 1) && (action === 'denied'
      ? cost.exactBody === 0 && cost.otherBody === 0 && cost.metadata > 0 && cost.title > 0 && cost.catalogue >= 2
      : cost.exactBody === 1 && cost.path > 0 && cost.previous > 0 && cost.next > 0 && cost.privateRead > 0 &&
        cost.title > 0 && cuts);
    const safe = flushed && paidBody && cost.unexpectedActor === 0 && cost.writes === 0 &&
      cost.outstanding === 0 && counts.errors === prior.errors && counts.documents === prior.documents &&
      cost.otherBody === 0 && (action === 'denied' || cost.ownerRead > 0);
    valid &&= safe;
    report('turn', { action, activation, valid, throughFramesMs: ended, throughControlsMs: elapsed, frames, browser, cost, recovery });
    requireProof(safe);
  }
  return valid;
}

async function saveAndVerify(page: Page, f: Fixture) {
  const paragraph = article(page).getByText(f.second.paragraphs[14]!, { exact: true });
  const block = await paragraph.evaluate((node) => {
    const panel = document.querySelector('[data-slot="reading-position"]');
    if (!panel) return null;
    node.scrollIntoView({ block: 'center', behavior: 'instant' });
    window.scrollBy({ top: node.getBoundingClientRect().top - panel.getBoundingClientRect().bottom - 12, behavior: 'instant' });
    return node.closest('[data-block-id]')?.getAttribute('data-block-id');
  });
  requireProof(block);
  const button = save(page);
  requireProof(await button.evaluate((b) => {
    const r = b.getBoundingClientRect();
    return b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  }));
  await stack.syncKernelRequests();
  const before = stack.kernelRequests().length;
  const { client: member } = await f.coordinator('bob');
  const started = performance.now();
  await button.click();
  await page.getByText('Reading position saved.', { exact: true }).waitFor();
  const acknowledged = performance.now();
  const saved = data(await member.libraryHostedReading.metadata.get({ query: { subjectId: f.subjectId } }));
  const read = performance.now();
  requireProof(saved.state === 'saved' && saved.subjectId === f.subjectId);
  const pin = saved.address;
  requireProof(pin.catalogueId === f.catalogueId && pin.occurrenceId === f.second.occurrenceId &&
    pin.publicationRevisionId === f.release && 'targetPostId' in pin && pin.targetPostId === f.second.post.postId &&
    pin.targetRevisionId === f.second.post.revisionId && pin.targetSha256 === f.second.post.sha256 &&
    pin.bodyLanguage === 'en' && pin.documentPosition?.blockId === block && pin.documentPosition.offset === 0);
  requireProof(!page.url().includes(block));
  const other = data(await (await f.coordinator('alice')).client.libraryHostedReading.metadata.get({ query: { subjectId: f.subjectId } }));
  requireProof(other.state === 'none');
  await stack.syncKernelRequests();
  const writes = stack.kernelRequests().slice(before).filter((r) =>
    !r.fixtureRequest && r.method === 'PUT' && r.url === '/v1/libraryHostedReading');
  requireProof(writes.length === 1 && writes[0]!.responseStatus === 200 && writes[0]!.idempotencyKey &&
    writes[0]!.hostedReadingSubjectId === f.subjectId && writes[0]!.access?.actorId === f.member);
  report('checkpoint', { ackMs: acknowledged - started, readMs: read - acknowledged, keyedPuts: writes.length, exact: true });
  return { pin, revision: saved.revision };
}

async function run() {
  const f = await fixture();
  phase('context');
  const context = await auth.newContext('bob', {
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
  });
  try {
    await f.coordinator('bob');
    phase('signin');
    const signedIn = await auth.signIn('bob', { context, sessionOnly: true });
    await signedIn.continueOnPage().close();
    phase('page');
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false, latency: 40, downloadThroughput: 10_000_000 / 8, uploadThroughput: 2_000_000 / 8,
    });
    await cdp.send('Performance.enable');
    const counts = observe(page);
    const memory = async (cycle: number) => {
      const totals = (await cdp.send('Performance.getMetrics')).metrics;
      const metric = (name: string) => totals.find((m) => m.name === name)?.value ?? null;
      const current = await page.evaluate(() => ({
        nodes: document.querySelectorAll('*').length,
        bodies: document.querySelectorAll('article.book-reading-display').length,
        blocks: document.querySelectorAll('article.book-reading-display [data-block-id]').length,
      }));
      report('memory', { cycle, ...current, usedHeap: metric('JSHeapUsedSize'), allNodes: metric('Nodes'),
        listeners: metric('JSEventListeners'), documents: metric('Documents') });
      requireProof(current.bodies === 1 && current.blocks === f.first.paragraphs.length);
    };
    const direct = async (version: string) => {
      const now = performance.now();
      await page.goto(new URL(f.href(f.first, version), stack.web).href, { waitUntil: 'domcontentloaded' });
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
      await page.evaluate(() => performance.setResourceTimingBufferSize(4096));
      await settled(page, f, f.first, version);
      await stack.syncKernelRequests();
      report('open', { replaced: version !== f.release, throughControlsMs: performance.now() - now });
    };
    phase('navigate');
    await direct(f.release);
    phase('memory');
    await memory(0);
    const windowStart = stack.kernelRequests().length;
    let presentationFailures = 0;
    let currentPublication = f.release;
    const step = async (action: Action, chapter: Chapter, version?: string) => {
      if (!(await turn(page, f, counts, action, chapter, version, currentPublication))) presentationFailures++;
    };
    phase('navigation');
    for (let cycle = 1; cycle <= runs; cycle++) {
      for (let i = 1; i < width; i++) {
        await article(page).getByText(f.chapters[i - 1]!.paragraphs.at(-1)!, { exact: true }).scrollIntoViewIfNeeded();
        await step('next', f.chapters[i]!);
      }
      for (let i = width - 2; i >= 0; i--) await step('previous', f.chapters[i]!);
      await memory(cycle);
    }
    await step('keyboard', f.second);
    await step('back', f.first);
    await step('forward', f.second);
    await step('language', f.alternate);
    await step('language', f.second);
    phase('save');
    const saved = await saveAndVerify(page, f);
    await step('saved-previous', f.first);

    // The saved release remains exact even after that chapter leaves the current publication.
    phase('supersede');
    const { client: fresh } = await f.coordinator('alice');
    const changed = await f.publish(fresh, f.release);
    currentPublication = changed;
    const omitted = await f.guest.hostedCatalogues({ id: f.catalogueId })
      .occurrences({ occurrenceId: f.second.occurrenceId }).metadata.get({ query: { kind: 'publication', revisionId: changed } });
    requireProof(omitted.status === 404);
    await f.verify(f.guest, f.second);
    await step('old-next', f.second);
    await step('old-previous', f.first);
    phase('withdraw');
    const revoked = data(await fresh.posts({ id: f.second.post.postId }).$revokeRevisionDisclosure.post({
      disclosureId: f.consent, catalogueId: f.catalogueId, target: target(f.second),
    }, { headers: headers() }));
    requireProof(revoked.state === 'revoked');
    // Activate the previously rendered exact link. Neither an alternate language nor a later neighbour may replace it.
    await step('denied', f.second);
    const { client: reader } = await f.coordinator('bob');
    await f.verify(reader, f.second, f.release, true);
    await f.verify(f.guest, f.second, f.release, true);
    const current = data(await reader.libraryHostedReading.get({ query: { subjectId: f.subjectId } }));
    requireProof(current.state === 'saved' && current.revision === saved.revision &&
      current.subjectId === f.subjectId && current.address.catalogueId === f.catalogueId &&
      current.address.occurrenceId === f.second.occurrenceId && current.address.bodyLanguage === 'en' &&
      current.address.documentPosition?.blockId === saved.pin.documentPosition?.blockId &&
      current.address.documentPosition?.offset === 0 && 'targetPostId' in current.address &&
      current.address.targetPostId === f.second.post.postId && current.address.targetRevisionId === f.second.post.revisionId &&
      current.address.targetSha256 === f.second.post.sha256 && current.address.publicationRevisionId === f.release &&
      current.resume.availability === 'unavailable' && !('document' in current.resume));
    requireProof((await f.guest.posts({ id: f.second.post.postId }).get()).status === 404);
    phase('current');
    await direct(changed);
    await step('current-next', f.chapters[2]!, changed);
    await stack.syncKernelRequests();
    const all = stack.kernelRequests().slice(windowStart);
    const traffic = all.filter((r) => !r.fixtureRequest);
    const puts = traffic.filter((r) => r.method === 'PUT' && r.url === '/v1/libraryHostedReading');
    const progress = traffic.filter((r) => r.url.startsWith('/v1/progressSessions'));
    report('total', { fixture: all.length - traffic.length, kernel: traffic.length, puts: puts.length,
      ordinaryProgress: progress.length, browser: counts });
    requireProof(puts.length === 1 && progress.length === 0 && counts.errors === 0 && presentationFailures === 0);
  } finally {
    await context.close();
  }
}

nativeTest(
  'warm Next, exact history and withdrawal across a sustained published Book session ' + trial,
  900_000,
  async () => {
    report('plan', { next: runs * (width - 1), previous: runs * (width - 1), keyboard: 1, back: 1,
      forward: 1, languages: 2, saved: 1, afterSave: 1, oldRelease: 2, denied: 1, changed: 1, depth, width });
    began = performance.now();
    try {
      await run();
      report('complete', { valid: true });
    } catch (error) {
      // Never render an exception, URL, identity, key, title, address, body or DOM fragment in the receipt.
      const frames = error instanceof Error ? error.stack?.split('\n').slice(1).flatMap((line) => {
        const here = /hosted-book-sustained-trial\.ts:(\d+):\d+/.exec(line);
        return here ? [Number(here[1])] : [];
      }).slice(0, 5) : [];
      report('complete', { valid: false, stage, frames, elapsedMs: performance.now() - began });
      throw new Error('The sustained reader proof did not finish');
    }
  },
  lifecycle,
);
}
