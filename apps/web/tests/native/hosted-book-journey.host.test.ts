import { inspectStudioDetails, studioDraftSaved } from './studio-details.ts';
import { expect, setDefaultTimeout } from 'bun:test';
import type { Locator, Page, Response as PlaywrightResponse } from 'playwright';
import { documentText, fromPlainText, serializeDocument } from '@rezics/document';
import { createTextEpub } from '@rezics/document/epub-publication';
import type { KernelClient } from '@rezics/client';
import { bundledRelease } from '@rezics/definitions/bundled';
import { PLATFORM_RESOURCE } from '../../../../services/kernel/src/access/governance-reach.ts';
import { partitionOf, routeOf } from '../../../../services/kernel/src/route/route.ts';
import { hostedBookHref } from '../../src/books/reader/address.ts';
import { m } from '../../src/paraglide/messages.js';
import type { Locale } from '../../src/paraglide/runtime.js';
import { subjectViewHref } from '../../src/subject/subject-href.ts';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { closeGeneralSearch, waitForBookPicker } from './book-picker.ts';
import {
  createHostedBookJourneySeed,
  createPrepublishedReaderControl,
  createUnlinkedHostedBookJourneySeed,
  lanternFerryCoverPng,
  readNativePost,
  type HostedBookJourneySeed,
  type HostedReaderControl,
  type JourneyPost,
} from './hosted-book-journey-fixture.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest, settledWithin } from './lifecycle.ts';
import { prepareNativeWebSearch } from './search-fixture.ts';
import { startNativeBookStack } from './book-stack.ts';
import { type NativeWebStack } from './stack.ts';

setDefaultTimeout(900_000);

const lifecycle = new NativeTestLifecycle('hosted Book author-to-reader journey');
let stack: NativeWebStack;
let auth: NativeAuthStack;

nativeBeforeAll(lifecycle, 600_000, async () => {
  await prepareNativeWebSearch('hosted-book-journey');
  stack = await startNativeBookStack({
    bookCatalogue: true,
    localShowcaseBoardCreation: true,
    observePersonalAccess: true,
  });
  const progress = await stack.kernel(
    '/v1/platform/exposure/reading_progress:open',
    { method: 'POST', headers: { 'idempotency-key': JSON.stringify(crypto.randomUUID()) } },
    'governor',
  );
  if (progress.status !== 200) throw new Error(`Opening native reading progress returned HTTP ${progress.status}`);
  const personalLibrary = await stack.kernel(
    '/v1/platform/exposure/personal_library:open',
    { method: 'POST', headers: { 'idempotency-key': JSON.stringify(crypto.randomUUID()) } },
    'governor',
  );
  expect(personalLibrary.status, 'Enable personal Library in the isolated native fixture').toBe(200);
  auth = await startAuthStack(stack);
});

nativeAfterAll(lifecycle, 180_000);

type StageState = 'passed' | 'failed' | 'unreached';
type Stage = Readonly<{ label: string; state: StageState; observation: string }>;

class StageJournal {
  private readonly stages: Stage[] = [];

  async run<T>(
    label: string,
    operation: () => Promise<{ value: T; observation: string }>,
    onFailure?: () => Promise<string>,
    unmetPrerequisite?: string,
  ): Promise<T | undefined> {
    if (unmetPrerequisite) {
      this.unreached(label, unmetPrerequisite);
      return;
    }
    try {
      const result = await operation();
      this.stages.push({ label, state: 'passed', observation: result.observation });
      return result.value;
    } catch (cause) {
      let context = '';
      try {
        context = onFailure ? await onFailure() : '';
      } catch (observationError) {
        context = ` failure-observation=${errorText(observationError)}`;
      }
      this.stages.push({
        label,
        state: 'failed',
        observation: `${errorText(cause)}${context ? `; ${context}` : ''}`,
      });
      return undefined;
    }
  }

  unreached(label: string, reason: string) {
    this.stages.push({ label, state: 'unreached', observation: reason });
  }

  async finish(reportName: string) {
    const report = [
      reportName,
      ...this.stages.map(({ label, state, observation }) => `- ${state} | ${label} | ${observation}`),
    ].join('\n');
    console.info(report);
    if (this.stages.some(({ state }) => state !== 'passed')) throw new Error(report);
  }
}

type NativeOccurrence = {
  occurrenceId: string;
  parentId: string | null;
  position: number;
  kind: 'part' | 'chapter';
  availability: 'available' | 'unavailable';
  title?: string;
  target?: { threadId: string; postId: string; revisionId: string; sha256: string };
};
type NativeRevision = { catalogueId: string; revisionId: string; kind: string; sourceRevisionId: string | null };
type NativePage = NativeRevision & { items: NativeOccurrence[]; nextCursor: string | null };
type PrivateActivationOperands = Readonly<{
  catalogueId: string;
  ownerAccountId: string;
  authnEpoch: number;
  expectedDraftHeadRevisionId: string;
  expectedPublicationId: null;
  stageId: string;
  selectedOccurrenceId: string;
  target: Readonly<Pick<JourneyPost, 'postId' | 'threadId' | 'revisionId' | 'sha256'>>;
}>;

function errorText(cause: unknown): string {
  if (cause instanceof Error) return `${cause.name}: ${cause.message}`;
  return String(cause);
}

async function pageObservation(page: Page): Promise<string> {
  const alerts = await page
    .getByRole('alert')
    .allInnerTexts()
    .catch(() => [] as string[]);
  const statuses = await page
    .getByRole('status')
    .allInnerTexts()
    .catch(() => [] as string[]);
  return `url=${page.url()} alerts=${JSON.stringify(alerts.slice(-4))} statuses=${JSON.stringify(statuses.slice(-6))}`;
}

async function observeCheckpointFailure(page: Page, { subjectId, memberAccountId }: HostedReaderControl) {
  const [browser, sampled] = await Promise.all([
    pageObservation(page),
    settledWithin(stack.sampleKernelRequests(), 1_200).catch(() => undefined),
  ]);
  const requests = (sampled ?? stack.kernelRequests()).flatMap((request) => {
    if (request.fixtureRequest || (request.method !== 'GET' && request.method !== 'PUT')) return [];
    const url = new URL(request.url, stack.kernelOrigin);
    const matches =
      request.method === 'GET'
        ? url.pathname === '/v1/libraryHostedReading/metadata' && url.searchParams.get('subjectId') === subjectId
        : url.pathname === '/v1/libraryHostedReading' && request.hostedReadingSubjectId === subjectId;
    if (!matches) return [];
    return [
      {
        method: request.method,
        status: request.responseStatus ?? null,
        authorization: !!request.authorization,
        idempotencyKey: !!request.idempotencyKey,
        authenticated: request.access?.authenticated ?? null,
        authorized: request.access?.authorized ?? null,
        expectedMember: request.access ? request.access.actorId === memberAccountId : null,
      },
    ];
  });
  const reads = requests.filter(({ method }) => method === 'GET').slice(-4);
  const writes = requests.filter(({ method }) => method === 'PUT').slice(-4);
  return `${browser}; checkpoint trace sampled=${sampled !== undefined} metadata reads=${JSON.stringify(reads)} saves=${JSON.stringify(writes)}`;
}

async function hydrate(page: Page) {
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
  await page.getByRole('main').waitFor({ state: 'attached' });
}

async function readAnonymousChapter(
  href: string,
  { chapter, chapterTitle }: Pick<HostedReaderControl, 'chapter' | 'chapterTitle'>,
): Promise<string> {
  const page = await (await auth.context('anonymous')).newPage();
  let status: number | undefined;
  try {
    page.setDefaultTimeout(30_000);
    status = (await page.goto(href, { waitUntil: 'domcontentloaded' }))?.status();
    await hydrate(page);
    await page.getByRole('heading', { name: chapterTitle, exact: true }).waitFor({ state: 'visible' });
    await page.getByText(documentText(chapter.body), { exact: true }).waitFor({ state: 'visible' });
    return page.url();
  } catch (cause) {
    const [browser, headings, mounted] = await Promise.all([
      pageObservation(page),
      page
        .getByRole('heading', { level: 1 })
        .allInnerTexts()
        .catch(() => [] as string[]),
      page
        .locator('[data-slot="hosted-book-reader"]')
        .count()
        .catch(() => 0),
    ]);
    throw new Error(
      `Anonymous exact reader status=${status ?? 'unknown'} mounted=${mounted > 0} ${browser} headings=${JSON.stringify(headings.slice(0, 3))}: ${errorText(cause)}`,
      { cause },
    );
  } finally {
    await page.close();
  }
}

function pageFrom(journey: { context: { pages(): Page[] } }): Page {
  const page = journey.context.pages().at(-1);
  if (!page) throw new Error('Native sign-in did not retain its private browser page');
  page.setDefaultTimeout(30_000);
  return page;
}

async function hostedSignIn(persona: 'alice' | 'bob', returnTo?: string) {
  return auth.signIn(persona, {
    ...(returnTo === undefined ? {} : { returnTo }),
    context: await auth.newContext(persona),
  });
}

async function saveBookAndFindReadAction(
  page: Page,
  control: Pick<HostedBookJourneySeed, 'subjectId' | 'subjectTitle' | 'author' | 'member'>,
  locale: Locale,
) {
  const profileId = bundledRelease.types['schema:Book']?.library?.profileId;
  const planned = profileId
    ? bundledRelease.libraryProfiles[profileId]?.entryStateSet?.states.find(({ role }) => role === 'planned')
    : undefined;
  const plannedLabel = planned?.labels[locale];
  if (!planned || !plannedLabel)
    throw new Error(`The released Book Library profile lacks a planned state for ${locale}`);

  const subject = { id: control.subjectId, label: control.subjectTitle };
  await page.goto(new URL(subjectViewHref(subject, locale, 'overview'), stack.web).href, {
    waitUntil: 'domcontentloaded',
  });
  await hydrate(page);

  const options = { locale };
  const library = page.getByRole('region', { name: m.library_subject_heading({}, options), exact: true });
  await library.getByRole('combobox', { name: m.library_subject_entry({}, options), exact: true }).click();
  await page.getByRole('option', { name: plannedLabel, exact: true }).click();
  const receipt = library.locator('[data-slot="book-library-save-result"]').getByRole('status');
  await receipt.waitFor({ state: 'visible' });
  expect(await receipt.innerText()).toContain(m.library_subject_state_saved({ state: plannedLabel }, options));

  const query = { view: 'FULL' as const };
  const [memberEntry, authorEntry] = await Promise.all([
    control.member.libraryEntries({ subjectId: control.subjectId }).get({ query }),
    control.author.libraryEntries({ subjectId: control.subjectId }).get({ query }),
  ]);
  expect(memberEntry.status).toBe(200);
  expect(memberEntry.data?.libraryEntry).toMatchObject({ subjectId: control.subjectId, state: planned.id });
  expect(await receipt.innerText()).toContain(
    memberEntry.data?.libraryEntry.audience === 'public'
      ? m.library_visibility_public({}, options)
      : m.library_visibility_private({}, options),
  );
  expect(authorEntry.status).toBe(404);

  return bookReadAction(page, control.subjectId, locale);
}

async function bookReadAction(page: Page, subjectId: string, locale: Locale) {
  const link = page
    .locator('[data-slot="subject-primary-actions"]')
    .getByRole('link', { name: m.book_subject_read({}, { locale }), exact: true });
  const chapter = new URL((await link.getAttribute('href')) ?? '', page.url());
  expect(chapter.origin).toBe(new URL(stack.web).origin);
  expect(chapter.searchParams.get('view')).toBe('chapter');
  expect(chapter.searchParams.get('catalogueReturn')).toBe('1');
  expect(chapter.searchParams.get('subject')).toBe(subjectId);
  const workReturn = chapter.searchParams.get('workReturn');
  expect(workReturn).toBeTruthy();
  expect(new URL(workReturn!, page.url()).pathname).toBe(new URL(page.url()).pathname);
  return link;
}

nativeTest(
  'Reader Discussion resolves only on activation for the exact current published chapter',
  300_000,
  async () => {
    const discussionThread = new StageJournal();
    const control = await createPrepublishedReaderControl(stack, undefined, {
      publicationTitle: 'Reader discussion entry',
    });
    const directPost = await control.member.posts({ id: control.chapter.postId }).get();
    expect(directPost.status, 'The member can read this chapter only through its Book').toBe(404);
    const unrelated = await control.author.subjects.post(
      { type: 'schema:Book', labels: { en: 'No associated published Book' } },
      { headers: { 'idempotency-key': JSON.stringify(crypto.randomUUID()) } },
    );
    if (unrelated.status !== 201 || unrelated.error || !unrelated.data?.subject)
      throw new Error('The native control needs an unrelated literary Subject');
    const unrelatedId = unrelated.data.subject.id;
    const page = pageFrom(await hostedSignIn('bob'));
    const locale = 'zh-Hant';
    const exactBody = page.getByText(documentText(control.chapter.body), { exact: true });
    const action = page.getByRole('button', { name: '本書討論', exact: true });
    const unavailable = page.getByRole('status').filter({ hasText: '來源目前無法提供此導覽資訊。' });
    const trace = async () => {
      await stack.syncKernelRequests();
      return stack.kernelRequests().filter(({ fixtureRequest, method }) => !fixtureRequest && method === 'GET');
    };
    const targetMetadata = `/v1/hostedCatalogues/${control.catalogueId}/occurrences/${control.occurrenceId}/metadata`;
    const subjectReads = (requests: Awaited<ReturnType<typeof trace>>, id: string) =>
      requests
        .map(({ url }) => url.split('?')[0])
        .filter((path) => path === `/v1/subjects/${id}` || path === `/v1/subjects/${id}/hostedCatalogues`);
    try {
      const read = await saveBookAndFindReadAction(page, control, locale);
      const overviewReads = (await trace()).length;
      await read.click();
      await hydrate(page);
      await exactBody.waitFor({ state: 'visible' });
      await action.waitFor({ state: 'visible' });
      expect(subjectReads((await trace()).slice(overviewReads), control.subjectId)).toEqual([]);
      const chapterUrl = new URL(page.url());
      expect(chapterUrl.pathname).toBe(`/${locale}/books/${control.catalogueId}/read`);
      expect(chapterUrl.searchParams.get('catalogueReturn')).toBe('1');
      expect(chapterUrl.searchParams.get('release')).toBe(control.publicationRevisionId);
      expect(chapterUrl.searchParams.get('occurrence')).toBe(control.occurrenceId);
      expect(chapterUrl.searchParams.get('bodyRevision')).toBe(control.chapter.revisionId);
      expect(chapterUrl.searchParams.get('bodySha256')).toBe(control.chapter.sha256);

      const beforeDiscussion = (await trace()).length;
      const discussionPath = subjectViewHref(
        { id: control.subjectId, label: control.subjectTitle },
        locale,
        'discussion',
      );
      await action.click();
      await page.waitForURL((url) => url.pathname === discussionPath);
      const openingLink = page.getByRole('link', { name: control.opening.title, exact: true });
      await openingLink.waitFor({ state: 'visible' });
      expect(await openingLink.getAttribute('href')).toContain(`/threads/${control.opening.threadId}`);
      const activated = (await trace()).slice(beforeDiscussion);
      expect(subjectReads(activated, control.subjectId).slice(0, 2)).toEqual([
        `/v1/subjects/${control.subjectId}/hostedCatalogues`,
        `/v1/subjects/${control.subjectId}`,
      ]);
      const exactAccess = activated.find(({ url }) => url.split('?')[0] === targetMetadata);
      expect(exactAccess?.responseStatus).toBe(200);
      expect(new URLSearchParams(exactAccess?.url.split('?')[1]).get('targetRevisionId')).toBe(
        control.chapter.revisionId,
      );
      await page.goBack();
      await page.waitForURL(chapterUrl.href);
      await exactBody.waitFor({ state: 'visible' });
      console.info('Reader Discussion opens the original Subject and Back restores the exact localized chapter.');

      await page.goForward();
      await page.waitForURL((url) => url.pathname === discussionPath);
      await openingLink.waitFor({ state: 'visible' });
      const subjectUrl = page.url();
      const threadPath = `/${locale}/threads/${control.opening.threadId}`;
      const threadDocuments: { path: string; status: number }[] = [];
      const observeThreadDocument = (response: PlaywrightResponse) => {
        if (response.request().resourceType() !== 'document') return;
        const path = new URL(response.url()).pathname;
        if (path === threadPath || path.startsWith(`${threadPath}/`))
          threadDocuments.push({ path, status: response.status() });
      };
      page.on('response', observeThreadDocument);
      await discussionThread.run(
        'read the original discussion thread and return to the exact chapter through browser history',
        async () => {
          await openingLink.click();
          await page.waitForURL((url) => url.pathname === threadPath || url.pathname.startsWith(`${threadPath}/`), {
            waitUntil: 'domcontentloaded',
            timeout: 15_000,
          });
          await page
            .getByText(documentText(control.opening.body), { exact: true })
            .waitFor({ state: 'visible', timeout: 15_000 });
          await page.goBack({ waitUntil: 'domcontentloaded' });
          await page.waitForURL(subjectUrl);
          await openingLink.waitFor({ state: 'visible' });
          await page.goBack({ waitUntil: 'domcontentloaded' });
          await page.waitForURL(chapterUrl.href);
          await exactBody.waitFor({ state: 'visible' });
          return { value: true, observation: `thread=${control.opening.threadId} chapter-return=${chapterUrl.href}` };
        },
        async () => `documents=${JSON.stringify(threadDocuments)} ${await pageObservation(page)}`,
      );
      page.off('response', observeThreadDocument);

      const direct = new URL(chapterUrl);
      direct.searchParams.delete('catalogueReturn');
      direct.searchParams.delete('catalogueCursor');
      const beforeDirect = (await trace()).length;
      await page.goto(direct.href, { waitUntil: 'domcontentloaded' });
      await hydrate(page);
      try {
        await exactBody.waitFor({ state: 'visible' });
      } catch (cause) {
        const requests = (await trace()).slice(beforeDirect).map(({ url, responseStatus }) => ({
          path: url.split('?')[0],
          status: responseStatus,
        }));
        const statuses = await page.locator('main [role="status"]').allTextContents();
        throw new Error(`Direct chapter did not render ${JSON.stringify({ requests, statuses })}`, { cause });
      }
      expect(await action.count()).toBe(0);
      expect(subjectReads((await trace()).slice(beforeDirect), control.subjectId)).toEqual([]);

      const mismatched = new URL(chapterUrl);
      mismatched.searchParams.set('subject', unrelatedId);
      await page.goto(mismatched.href, { waitUntil: 'domcontentloaded' });
      await hydrate(page);
      await exactBody.waitFor({ state: 'visible' });
      const beforeMismatch = (await trace()).length;
      await action.click();
      await unavailable.waitFor({ state: 'visible' });
      expect(page.url()).toBe(mismatched.href);
      expect(await exactBody.isVisible()).toBe(true);
      const mismatch = (await trace()).slice(beforeMismatch);
      expect(subjectReads(mismatch, unrelatedId)).toEqual([`/v1/subjects/${unrelatedId}/hostedCatalogues`]);
      expect(mismatch.some(({ url }) => url.split('?')[0] === targetMetadata)).toBe(false);
      console.info('Reader Discussion leaves ordinary chapter loads unchanged and refuses an unrelated Subject.');

      await page.goto(chapterUrl.href, { waitUntil: 'domcontentloaded' });
      await hydrate(page);
      await exactBody.waitFor({ state: 'visible' });
      const revoked = await control.author.posts({ id: control.chapter.postId }).$revokeRevisionDisclosure.post(
        {
          disclosureId: control.disclosureId,
          catalogueId: control.catalogueId,
          target: {
            threadId: control.chapter.threadId,
            postId: control.chapter.postId,
            revisionId: control.chapter.revisionId,
            sha256: control.chapter.sha256,
          },
        },
        { headers: { 'idempotency-key': JSON.stringify(crypto.randomUUID()) } },
      );
      expect(revoked.status).toBe(200);
      expect(revoked.data?.state).toBe('revoked');
      await action.click();
      await unavailable.waitFor({ state: 'visible' });
      expect(page.url()).toBe(chapterUrl.href);
      console.info('Reader Discussion refuses navigation after revocation of the exact chapter disclosure.');
      await discussionThread.finish('HOSTED READER ORIGINAL DISCUSSION THREAD');
    } finally {
      await page.close();
    }
  },
  lifecycle,
);

function studioDraftPath(draft: JourneyPost) {
  return `/en/studio?postId=${encodeURIComponent(draft.postId)}`;
}

function authorTiming(step: string, start: number) {
  const at = performance.now();
  console.info('studio-step', JSON.stringify({ step, elapsedMs: at - start }));
  return at;
}

async function saveChapterDraft(
  page: Page,
  author: KernelClient,
  draft: JourneyPost,
  bodyText: string,
  includeCover: boolean,
) {
  await page.goto(new URL(studioDraftPath(draft), stack.web).href, { waitUntil: 'domcontentloaded' });
  await hydrate(page);
  const editor = page.locator('.ProseMirror[contenteditable="true"]').last();
  await editor.waitFor({ state: 'visible' });
  await editor.fill(bodyText);

  let mediaId: string | undefined;
  if (includeCover) {
    const reservationPromise = page.waitForResponse(
      (response) => new URL(response.url()).pathname === '/media' && response.request().method() === 'POST',
    );
    const uploadPromise = page.waitForResponse(
      (response) =>
        /^\/media\/[0-9a-f-]+$/i.test(new URL(response.url()).pathname) && response.request().method() === 'PUT',
    );
    await page.getByRole('button', { name: 'Image', exact: true }).click();
    await page.getByLabel('Choose image file', { exact: true }).setInputFiles({
      name: 'lantern-ferry-cover.png',
      mimeType: 'image/png',
      buffer: lanternFerryCoverPng(),
    });
    await page.getByLabel('Alt text', { exact: true }).fill('Original Lantern Ferry cover');
    await page.getByRole('button', { name: 'Insert image', exact: true }).click();
    const reservation = await reservationPromise;
    expect(reservation.status(), 'the native editor reserves the deterministic cover').toBe(201);
    const result = (await reservation.json()) as { media: { id: string } };
    mediaId = result.media.id;
    const mediaPath = `/media/${mediaId}`;
    const polls: PlaywrightResponse[] = [];
    let preview: { method: string; status: number } | undefined;
    const observeCover = (response: PlaywrightResponse) => {
      const method = response.request().method();
      const pathname = new URL(response.url()).pathname;
      if (method === 'GET' && pathname === mediaPath) {
        if (polls.length === 3) polls.shift();
        polls.push(response);
      } else if ((method === 'GET' || method === 'HEAD') && pathname.startsWith(`${mediaPath}/`)) {
        preview = { method, status: response.status() };
      }
    };
    page.on('response', observeCover);
    try {
      const upload = await uploadPromise;
      expect(new URL(upload.url()).pathname).toBe(mediaPath);
      expect(upload.status(), 'the browser uploads the original cover bytes').toBe(200);
      try {
        await page
          .getByRole('img', { name: 'Original Lantern Ferry cover', exact: true })
          .waitFor({ state: 'visible' });
      } catch (cause) {
        const selected = [upload, ...polls];
        const [work, states] = await Promise.all([
          observeCoverWork(mediaId),
          settledWithin(
            Promise.all(
              selected.map(async (response) => {
                const body = (await response.json().catch(() => null)) as { media?: { state?: unknown } } | null;
                const state = body?.media?.state;
                const knownState =
                  state === 'reserved' || state === 'uploaded' || state === 'available' || state === 'rejected';
                return {
                  method: response.request().method(),
                  status: response.status(),
                  state: knownState ? state : null,
                };
              }),
            ),
            1_000,
          ).catch(() => undefined),
        ]);
        throw new Error(
          `${errorText(cause)}; exact cover responses=${JSON.stringify(states ?? selected.map((response) => ({ method: response.request().method(), status: response.status() })))}; preview response=${JSON.stringify(preview ?? null)}; exact image work=${work}`,
          { cause },
        );
      }
    } finally {
      page.off('response', observeCover);
    }
  }

  const save = page.getByRole('button', { name: 'Save draft', exact: true });
  await save.waitFor({ state: 'visible' });
  const readyBy = Date.now() + 30_000;
  while (!(await save.isEnabled()) && Date.now() < readyBy) await Bun.sleep(100);
  expect(await save.isEnabled(), 'the changed exact draft can be saved after its image upload').toBe(true);
  const changed = performance.now();
  await save.click();
  await studioDraftSaved(page, draft.title).waitFor({ state: 'visible', timeout: 60_000 });
  const acknowledged = authorTiming(includeCover ? 'save draft with cover' : 'save draft', changed);

  const post = await readNativePost(author, draft.postId);
  expect(post.revisionId).not.toBe(draft.revisionId);
  expect(post.sha256).toMatch(/^[a-f0-9]{64}$/);
  expect(documentText(post.body)).toContain(bodyText);
  if (mediaId) {
    const withMedia = post as typeof post & { mediaIds: readonly string[] };
    expect(withMedia.mediaIds).toContain(mediaId);
  }
  authorTiming('acknowledgement to exact draft readback', acknowledged);
  return { post, mediaId };
}

async function readStructure(client: KernelClient, catalogueId: string, signal?: AbortSignal) {
  const options = signal ? { fetch: { signal } } : {};
  const headResult = await client
    .hostedCatalogues({ id: catalogueId })
    .get({ query: { kind: 'structure' }, ...options });
  if (headResult.status !== 200 || headResult.error || !headResult.data)
    throw new Error(`Generated current Book structure read returned ${headResult.status}`);
  const head = headResult.data as NativeRevision;
  const rootResult = await client.hostedCatalogues({ id: catalogueId }).children.get({
    query: { kind: 'structure', revisionId: head.revisionId, limit: '20' },
    ...options,
  });
  if (rootResult.status !== 200 || rootResult.error || !rootResult.data)
    throw new Error(`Generated Book root occurrence read returned ${rootResult.status}`);
  const root = rootResult.data as NativePage;
  if (root.nextCursor !== null) throw new Error('The Book witness fixture unexpectedly exceeded its root page');
  const items = [...root.items];
  for (const part of root.items.filter((item) => item.kind === 'part' && item.availability === 'available')) {
    const children = await client.hostedCatalogues({ id: catalogueId }).children.get({
      query: { kind: 'structure', revisionId: head.revisionId, parentId: part.occurrenceId, limit: '20' },
      ...options,
    });
    if (children.status !== 200 || children.error || !children.data)
      throw new Error(`Generated Book part read returned ${children.status} for ${part.occurrenceId}`);
    const childPage = children.data as NativePage;
    if (childPage.nextCursor !== null) throw new Error(`Book part ${part.occurrenceId} exceeded its witness page`);
    items.push(...childPage.items);
  }
  return { head, items };
}

async function readMovedPlacement(
  client: KernelClient,
  catalogueId: string,
  occurrenceId: string,
  partTitle: string,
  relation: 'under' | 'before',
) {
  const signal = AbortSignal.timeout(30_000);
  while (!signal.aborted) {
    const { items } = await readStructure(client, catalogueId, signal);
    const part = items.find((item) => item.kind === 'part' && item.title === partTitle);
    const moved = items.find((item) => item.occurrenceId === occurrenceId);
    if (part && moved) {
      const matches =
        relation === 'under'
          ? moved.parentId === part.occurrenceId
          : moved.parentId === null && part.parentId === null && moved.position < part.position;
      if (matches) return { part, moved };
    }
    await Bun.sleep(250);
  }
  throw new Error(`Generated Book structure did not place ${occurrenceId} ${relation} ${partTitle}`);
}

async function findCurrentCatalogue(client: KernelClient, subjectId: string, catalogueId: string, revisionId: string) {
  const signal = AbortSignal.timeout(30_000);
  while (!signal.aborted) {
    const listing = await client.subjects({ id: subjectId }).hostedCatalogues.get({
      query: { includeTitle: '1', limit: '20' },
      fetch: { signal },
    });
    if (listing.status === 200 && !listing.error && listing.data) {
      const index = listing.data.items.findIndex(
        (item) => item.catalogueId === catalogueId && item.revisionId === revisionId,
      );
      if (index >= 0)
        return { index, title: listing.data.items[index]!.title?.trim() || `Published book ${index + 1}` };
    } else {
      const problem = listing.error?.value;
      if (
        listing.status !== 503 ||
        !problem ||
        typeof problem !== 'object' ||
        !('retryable' in problem) ||
        problem.retryable !== true
      )
        throw new Error(`Generated member Book discovery returned HTTP ${listing.status}`);
    }
    // The Subject-thread effect becomes visible independently of the Book release receipt.
    await Bun.sleep(1_000);
  }
  throw new Error(`Generated Book discovery omitted ${catalogueId} at revision ${revisionId}`);
}

async function selectReaderLanguage(page: Page, title: string, language: string) {
  await page.locator('[data-slot="chapter-tools"] > summary').press('Enter');
  const languageControls = page.locator('[data-slot="book-language-controls"]');
  await languageControls.locator('summary').click();
  await languageControls.getByRole('button').filter({ hasText: title }).click();
  await page.waitForURL((url) => url.searchParams.get('bodyLanguage') === language);
  await page.getByRole('heading', { name: title, exact: true }).waitFor({ state: 'visible' });
}

async function observeContentFailure(statement: string, parameters: (number | string)[]): Promise<string> {
  const { Pool } = await import('pg');
  const pool = new Pool({
    connectionString: stack.databaseUrl,
    connectionTimeoutMillis: 750,
    statement_timeout: 750,
    query_timeout: 1_000,
    options: '-c default_transaction_read_only=on',
    max: 1,
  });
  try {
    const { rows } = await pool.query(statement, parameters);
    return JSON.stringify(rows[0] ?? null);
  } finally {
    await settledWithin(pool.end(), 1_000);
  }
}

async function observeCoverWork(mediaId: string): Promise<string> {
  const route = routeOf(mediaId);
  if (route === null) return 'unavailable';
  return observeContentFailure(
    `SELECT m.state,b.transaction_id IS NOT NULL AS upload_basis,
       o.event_seq IS NOT NULL AS upload_event,
       CASE WHEN o.event_seq IS NULL OR c.epoch IS NULL THEN NULL
            WHEN c.epoch<>o.epoch THEN 'other-epoch'
            WHEN c.position>=o.position THEN 'reached'
            ELSE 'behind' END AS effects_checkpoint,
       relay.status AS image_effect,s.status AS image_work,
       (SELECT count(*)::int FROM (
          SELECT 1 FROM content.media_variant v WHERE (v.route,v.media_id)=(m.route,m.media_id) LIMIT 13
        ) variants) AS variant_count
     FROM content.media m
     LEFT JOIN editorial.write_basis b ON (b.partition_no,b.transaction_id)=($3,m.transaction_id)
     LEFT JOIN core.outbox o ON (o.partition_no,o.position,o.epoch)=(b.partition_no,b.position,b.epoch)
       AND o.type='com.rezics.content.media.uploaded.v1' AND o.subject=m.media_id::text
     LEFT JOIN core.consumer_checkpoint c ON c.partition_no=o.partition_no AND c.consumer='effects'
     LEFT JOIN dbos.workflow_status relay
       ON relay.workflow_uuid=concat('fx:',o.epoch,':',o.partition_no,':',o.position,':',o.event_seq,':content_media_image')
       AND o.event_seq IS NOT NULL
     LEFT JOIN dbos.workflow_status s
       ON s.workflow_uuid=concat('fx:',o.epoch,':',o.partition_no,':',o.position,':',o.event_seq,':content_image')
       AND o.event_seq IS NOT NULL
     WHERE (m.route,m.media_id)=($1,$2) LIMIT 1`,
    [route, mediaId, partitionOf(route)],
  ).catch(() => 'unavailable');
}

async function observeSavedDraft(authorId: string, postId: string, revisionId: string): Promise<string> {
  const authorRoute = routeOf(authorId);
  const postRoute = routeOf(postId);
  if (authorRoute === null || postRoute === null) return 'unavailable';
  // Read the browser fixture's exact saved revision and the locator work triggered by that revision.
  return observeContentFailure(
    `SELECT p.head_revision_id = $5 AS saved_revision_is_head,
         r.revision_id IS NOT NULL AS saved_revision_recorded,
         p.draft_locator_pending, a.draft_state, a.draft_revision_id = $5 AS saved_revision_projected,
         o.position::text AS saved_revision_event_position,
         CASE
           WHEN o.event_seq IS NULL OR cp.epoch IS NULL THEN NULL
           WHEN cp.epoch <> o.epoch THEN 'other-epoch'
           WHEN cp.position >= o.position THEN 'reached'
           ELSE 'behind'
         END AS effects_checkpoint,
         l.state AS locator_obligation, h.state AS locator_consumer, w.status AS locator_workflow
       FROM content.post p
       LEFT JOIN content.revision r ON (r.route, r.thread_id, r.post_id, r.revision_id) =
         (p.route, p.thread_id, p.post_id, $5)
       LEFT JOIN content.author_item a ON (a.route, a.author_account_id, a.item_kind, a.item_id) =
         ($1, $2, 'post', p.post_id) AND a.thread_id = p.thread_id
       LEFT JOIN editorial.write_basis b ON (b.partition_no, b.transaction_id) = ($6, r.recorded_transaction_id)
       LEFT JOIN core.outbox o ON (o.partition_no, o.epoch, o.position) = (b.partition_no, b.epoch, b.position)
         AND o.type = 'com.rezics.content.revision.created.v1' AND o.subject = p.post_id::text
         AND o.data->>'itemId' = p.post_id::text
         AND o.data->>'threadId' = p.thread_id::text AND o.data->>'revisionId' = r.revision_id::text
       LEFT JOIN core.consumer_checkpoint cp ON cp.partition_no = o.partition_no AND cp.consumer = 'effects'
       LEFT JOIN LATERAL (
         SELECT concat('fx:', o.epoch, ':', o.partition_no, ':', o.position, ':', o.event_seq, ':content_author_item') AS id
         WHERE o.event_seq IS NOT NULL
       ) fx ON true
       LEFT JOIN access.erasure_locator_work l ON l.workflow_id = fx.id
       LEFT JOIN core.history_event_consumer h ON (h.partition_no, h.position, h.event_seq, h.consumer) =
         (o.partition_no, o.position, o.event_seq, 'content_author_item') AND h.workflow_id = fx.id
       LEFT JOIN dbos.workflow_status w ON w.workflow_uuid = fx.id
       WHERE (p.route, p.post_id, p.author_account_id) = ($3, $4, $2) LIMIT 1`,
    [authorRoute, authorId, postRoute, postId, revisionId, partitionOf(postRoute)],
  ).catch(() => 'unavailable');
}

async function observeBookDiscovery(
  book: Pick<HostedReaderControl, 'subjectId' | 'catalogueId'>,
  publicationId: string,
): Promise<string> {
  const subjectRoute = routeOf(book.subjectId);
  const catalogueRoute = routeOf(book.catalogueId);
  if (subjectRoute === null || catalogueRoute === null) return 'unavailable';
  // Observe only this fixture's catalogue and the opening's exact creation envelope.
  return observeContentFailure(
    `SELECT (c.route = $1 AND $2::uuid = ANY(r.subject_ids)) AS same_route_reference,
         c.publication_id = $5 AS exact_current_release,
         p.availability, p.visibility, p.author_erased, s.placement_count::text AS publication_placements,
         st.source_epoch AS subject_thread_epoch, st.source_position::text AS subject_thread_position,
         o.epoch AS source_epoch, o.position::text AS source_position,
         (o.data->'subjectIds' ? ($2::uuid)::text) AS source_names_subject,
         CASE
           WHEN o.event_seq IS NULL OR cp.epoch IS NULL THEN NULL
           WHEN cp.epoch <> o.epoch THEN 'other-epoch'
           WHEN cp.position >= o.position THEN 'reached'
           ELSE 'behind'
         END AS effects_checkpoint,
         h.state AS subject_thread_consumer, w.status AS subject_thread_workflow, w.queue_name AS subject_thread_queue
       FROM content.hosted_catalogue c
       LEFT JOIN content.post p ON (p.route, p.thread_id, p.post_id) = (c.route, c.thread_id, c.catalogue_id)
       LEFT JOIN content.revision r ON (r.route, r.thread_id, r.post_id, r.revision_id) =
         (p.route, p.thread_id, p.post_id, p.head_revision_id)
       LEFT JOIN content.subject_thread st ON (st.route, st.subject_id, st.thread_id) = ($1, $2, c.thread_id)
         AND st.thread_route = c.route
       LEFT JOIN content.hosted_version_revision v ON (v.route, v.catalogue_id, v.revision_id) =
         (c.route, c.catalogue_id, c.publication_id) AND v.revision_kind = 'publication' AND v.generation_kind = 'candidate'
       LEFT JOIN content.hosted_tree_snapshot_version s ON (s.route, s.catalogue_id, s.generation_id, s.sequence) =
         (v.route, v.catalogue_id, v.generation_id, v.sequence)
       LEFT JOIN editorial.write_basis b ON (b.partition_no, b.transaction_id) = ($6, p.recorded_transaction_id)
       LEFT JOIN core.outbox o ON (o.partition_no, o.epoch, o.position) = (b.partition_no, b.epoch, b.position)
         AND o.type = 'com.rezics.content.thread.created.v1' AND o.subject = c.catalogue_id::text
         AND o.data->>'threadId' = c.thread_id::text
       LEFT JOIN core.consumer_checkpoint cp ON cp.partition_no = o.partition_no AND cp.consumer = 'effects'
       LEFT JOIN core.history_event_consumer h ON (h.partition_no, h.position, h.event_seq, h.consumer) =
         (o.partition_no, o.position, o.event_seq, 'content_subject_thread')
       LEFT JOIN dbos.workflow_status w ON o.event_seq IS NOT NULL AND w.workflow_uuid =
         concat('fx:', o.epoch, ':', o.partition_no, ':', o.position, ':', o.event_seq, ':content_subject_thread')
       WHERE (c.route, c.catalogue_id) = ($3, $4) LIMIT 1`,
    [subjectRoute, book.subjectId, catalogueRoute, book.catalogueId, publicationId, partitionOf(catalogueRoute)],
  ).catch(() => 'unavailable');
}

async function pickDraft(page: Page, title: string) {
  await page.getByRole('button', { name: 'Open a saved account draft', exact: true }).click();
  const picker = page.getByRole('region', { name: 'Server-saved drafts', exact: true });
  const loaded = picker.and(page.locator('[aria-busy="false"]'));
  const draft = picker.getByRole('button', { name: title, exact: true });
  const preparing = picker.getByText(
    'This list is still being prepared. An empty page does not mean there are no drafts.',
    {
      exact: true,
    },
  );
  const restart = picker.getByRole('button', { name: 'Restart list', exact: true });
  const deadline = performance.now() + 30_000;
  const remaining = () => {
    const timeout = Math.ceil(deadline - performance.now());
    if (timeout <= 0) throw new Error(`Server-saved drafts did not show ${title} within 30 seconds`);
    return timeout;
  };

  for (;;) {
    await loaded.waitFor({ state: 'visible', timeout: remaining() });
    if ((await draft.isVisible()) || !(await preparing.isVisible())) {
      await draft.click({ timeout: remaining() });
      return;
    }
    // The settled response describes one snapshot. Use the visible action to request a fresh page.
    await Bun.sleep(Math.min(1_000, remaining()));
    await restart.click({ timeout: remaining() });
  }
}

async function chapterLanguageForm(page: Page, chapterTitle: string) {
  const outline = page.getByRole('region', { name: 'Book table of contents', exact: true });
  await outline.getByRole('button', { name: `Organize ${chapterTitle}`, exact: true }).click();
  await page.getByRole('menuitem', { name: 'Chapter body languages', exact: true }).click();
  return page.getByRole('form', { name: 'Chapter body languages', exact: true });
}

async function chooseChapterLanguageSource(
  form: Locator,
  draftTitle: string,
  saved: Awaited<ReturnType<typeof readNativePost>>,
) {
  await form.getByRole('button', { name: `Use saved version · Post · ${draftTitle}`, exact: true }).click();
  const selected = form.getByRole('region', { name: 'Selected saved version', exact: true });
  await inspectStudioDetails(selected, [saved.id, saved.revisionId, saved.sha256]);
}

async function permitChapterLanguageSource(form: Locator) {
  const consent = form.getByRole('region', { name: 'Permission for this saved version', exact: true });
  await consent.getByRole('button', { name: 'Permit this version for this Book', exact: true }).click();
  await consent
    .getByText('Permission was granted for this saved version and this Book. This action did not publish anything.', {
      exact: true,
    })
    .waitFor({ state: 'visible' });
}

async function associateChapterLanguage(
  page: Page,
  chapterTitle: string,
  language: string,
  title: string,
  {
    draftTitle,
    saved,
    makeDefault,
    permit,
  }: {
    draftTitle: string;
    saved: Awaited<ReturnType<typeof readNativePost>>;
    makeDefault?: boolean;
    permit?: boolean;
  },
) {
  const form = await chapterLanguageForm(page, chapterTitle);
  await form.getByLabel('Language code', { exact: true }).fill(language);
  await form.getByLabel('Chapter title in this language', { exact: true }).fill(title);
  await chooseChapterLanguageSource(form, draftTitle, saved);
  if (makeDefault) {
    const name = 'Declare this language as the default';
    await form.getByRole('button', { name, exact: true, pressed: false }).click();
    await form.getByRole('button', { name, exact: true, pressed: true }).waitFor({ state: 'visible' });
  }
  if (permit) await permitChapterLanguageSource(form);
  await form.getByRole('button', { name: 'Review edit', exact: true }).click();
  const review = form.getByRole('region', { name: 'Review edit', exact: true });
  await review.getByRole('heading', { name: `Selected saved version · ${language}`, exact: true }).waitFor();
  await review.getByRole('button', { name: 'Attach or replace for this language', exact: true }).click();
  await form.waitFor({ state: 'hidden' });
}

async function revealExactVersion(scope: Locator, version: Pick<JourneyPost, 'revisionId' | 'sha256'>) {
  await inspectStudioDetails(scope, [version.revisionId, version.sha256]);
}

async function publishCatalogueOpening(page: Page, opening: JourneyPost) {
  await page.goto(new URL(studioDraftPath(opening), stack.web).href, { waitUntil: 'domcontentloaded' });
  await hydrate(page);
  const publication = page.getByRole('region', { name: 'Prepare and publish', exact: true });
  await publication.getByRole('button', { name: 'Prepare and publish', exact: true }).click();
  await publication.getByRole('button', { name: 'Review publication…', exact: true }).click();
  const review = publication.getByRole('region', { name: 'Review before publishing', exact: true });
  await review.getByRole('heading', { name: opening.title, exact: true }).waitFor({ state: 'visible' });
  await revealExactVersion(review, opening);
  await review
    .getByRole('checkbox', {
      name: 'I have reviewed this exact saved revision and want to publish it.',
      exact: true,
    })
    .check();
  await review.getByRole('button', { name: 'Publish reviewed article', exact: true }).click();
  const acknowledged = page
    .getByRole('region', { name: 'Publication acknowledged', exact: true })
    .getByRole('article', { name: opening.title, exact: true })
    .getByRole('status')
    .filter({ hasText: /^The reviewed revision was published\.$/u });
  const retry = publication.getByRole('button', { name: 'Retry this publication', exact: true });
  await acknowledged.or(retry).first().waitFor({ state: 'visible' });
  if (await retry.isVisible()) await retry.click();
  await acknowledged.waitFor({ state: 'visible' });
}

function preparedActivation(page: Page) {
  return page.getByRole('region', { name: 'Activate this prepared Book release', exact: true });
}

async function assertActivationRefusal(page: Page, message: string) {
  const activation = preparedActivation(page);
  await activation.getByRole('button', { name: 'Check this sealed candidate', exact: true }).click();
  await activation.getByRole('button', { name: 'Check next targets', exact: true }).click();
  await activation.getByRole('alert').filter({ hasText: message }).waitFor({ state: 'visible' });
  expect(await activation.getByRole('button', { name: 'Activate this exact release', exact: true }).count()).toBe(0);
}

async function checkPreparedBook(page: Page) {
  const activation = preparedActivation(page);
  await activation.getByRole('button', { name: 'Check this sealed candidate', exact: true }).click();
  const confirm = activation.getByRole('button', { name: 'Activate this exact release', exact: true });
  const next = activation.getByRole('button', { name: 'Check next targets', exact: true });
  const restart = activation.getByRole('button', { name: 'Restart authority checks', exact: true });
  for (let step = 0; step < 4; step++) {
    await confirm.or(next).or(restart).first().waitFor({ state: 'visible' });
    if (await confirm.isVisible()) return confirm;
    if (await restart.isVisible()) await restart.click();
    else await next.click();
    await activation.locator(':scope > div[aria-busy="false"]').waitFor({ state: 'visible' });
  }
  await confirm.waitFor({ state: 'visible' });
  return confirm;
}

async function verifyActivatedBook(page: Page) {
  const activation = preparedActivation(page);
  await activation
    .getByText('Activation acknowledged for this exact release.', { exact: true })
    .first()
    .waitFor({ state: 'visible' });
  await activation.getByRole('button', { name: 'Read current publication and verify reader', exact: true }).click();
  await activation
    .getByText('The current publication and anonymous exact reader are verified.', { exact: true })
    .waitFor({ state: 'visible' });
}

async function assertPublishedLanguage(
  client: KernelClient,
  catalogueId: string,
  release: string,
  occurrenceId: string,
  language: string,
  expected: JourneyPost,
) {
  const result = await client
    .hostedCatalogues({ id: catalogueId })
    .occurrences({ occurrenceId })
    .body.get({
      query: {
        kind: 'publication',
        revisionId: release,
        language,
        targetPostId: expected.postId,
        targetRevisionId: expected.revisionId,
        targetSha256: expected.sha256,
      },
    });
  if (result.status !== 200 || result.error || !result.data)
    throw new Error(`Exact ${language} body returned HTTP ${result.status}`);
  const value = result.data as {
    selectedLanguage: string | null;
    occurrence: {
      availability: string;
      title?: string;
      target?: { postId: string; revisionId: string; sha256: string };
    };
    document: { canonicalBytes: string; sha256: string; licence: string } | null;
  };
  expect(value.selectedLanguage).toBe(language);
  expect(value.occurrence.availability).toBe('available');
  expect(value.occurrence.title).toBe(expected.title);
  expect(value.occurrence.target).toMatchObject({
    postId: expected.postId,
    revisionId: expected.revisionId,
    sha256: expected.sha256,
  });
  expect(value.document?.sha256).toBe(expected.sha256);
  expect(value.document?.licence).toBe('LicenseRef-rezics-terms');
  expect(Buffer.from(value.document!.canonicalBytes, 'base64').toString('utf8')).toBe(serializeDocument(expected.body));
  return value;
}

async function openBookPlacementForm(page: Page) {
  const outline = page.getByRole('region', { name: 'Book table of contents', exact: true });
  await outline.getByRole('button', { name: 'Add part or chapter', exact: true }).click();
  return page.getByRole('form', { name: 'Add part or chapter', exact: true });
}

async function addChapterFromPicker(page: Page, title: string, draftTitle: string) {
  await pickDraft(page, draftTitle);
  const form = await openBookPlacementForm(page);
  await form.getByLabel('Placement title', { exact: true }).fill(title);
  await form.getByRole('button', { name: 'Add chapter', exact: true }).click();
  await page.getByRole('button', { name: title, exact: true }).waitFor({ state: 'visible' });
}

async function addPartInStudio(page: Page, title: string) {
  const organizer = page.getByRole('region', { name: 'Book table of contents', exact: true });
  const form = await openBookPlacementForm(page);
  await form.getByRole('combobox', { name: 'Add', exact: true }).click();
  await page.getByRole('option', { name: 'Part', exact: true }).click();
  await form.getByLabel('Placement title', { exact: true }).fill(title);
  await form.getByRole('button', { name: 'Add part', exact: true }).click();
  await organizer.getByText(title, { exact: true }).waitFor({ state: 'visible' });
}

async function movePlacementUnderPart(page: Page, placementTitle: string, partTitle: string) {
  const organizer = page.getByRole('region', { name: 'Book table of contents', exact: true });
  await organizer.getByRole('button', { name: `Organize ${placementTitle}`, exact: true }).click();
  await page.getByRole('menuitem', { name: 'Move to…', exact: true }).click();
  const form = page.getByRole('form', { name: 'Move to…', exact: true });
  await form.getByRole('combobox', { name: 'Destination', exact: true }).click();
  await page.getByRole('option', { name: new RegExp(partTitle) }).click();
  await form.getByRole('button', { name: 'Move placement', exact: true }).click();
  await organizer.getByText(partTitle, { exact: true }).waitFor({ state: 'visible' });
}

async function movePlacementUp(page: Page, placementTitle: string) {
  const organizer = page.getByRole('region', { name: 'Book table of contents', exact: true });
  await organizer.getByRole('button', { name: `Organize ${placementTitle}`, exact: true }).click();
  await page.getByRole('menuitem', { name: `Move up ${placementTitle}`, exact: true }).click();
}

async function openBookStudio(page: Page, catalogueId: string) {
  await page.goto(`${stack.web}/en/studio?catalogueId=${encodeURIComponent(catalogueId)}`, {
    waitUntil: 'domcontentloaded',
  });
  await hydrate(page);
  await page.getByRole('region', { name: 'Book table of contents', exact: true }).waitFor({ state: 'visible' });
}

async function readOwnedBook(client: KernelClient, accountId: string, catalogueId: string) {
  const result = await client.accounts({ accountId }).hostedCatalogues({ id: catalogueId }).get();
  if (result.status !== 200 || result.error || !result.data)
    throw new Error(`Generated exact Book owner read returned ${result.status}`);
  const owner = result.data as {
    viewer: { accountId: string; authnEpoch: number };
    item: {
      catalogueId: string;
      threadId: string;
      postRevisionId: string;
      headRevisionId: string;
      publicationId: string | null;
    };
  };
  if (owner.viewer.accountId !== accountId || owner.item.catalogueId !== catalogueId)
    throw new Error('Generated exact Book owner read changed its account or catalogue identity');
  return owner;
}

async function startSelectedBookPreparation(page: Page, owner: Awaited<ReturnType<typeof readOwnedBook>>) {
  const preparation = page.getByRole('region', { name: 'Prepare and publish', exact: true });
  await preparation.getByRole('button', { name: 'Prepare and publish', exact: true }).click();
  await preparation.getByRole('link', { name: 'Prepare the whole Book', exact: true }).click();
  await page.waitForURL((url) => url.searchParams.get('prepare') === '1');
  const route = new URL(page.url());
  expect(route.searchParams.get('catalogueId')).toBe(owner.item.catalogueId);
  expect(route.searchParams.get('ownerAccount')).toBe(owner.viewer.accountId);
  expect(route.searchParams.get('ownerEpoch')).toBe(String(owner.viewer.authnEpoch));
  expect(route.searchParams.has('stageId')).toBe(false);
  const review = page.getByRole('main');
  await review.getByRole('heading', { name: 'Prepare a private Book release', exact: true }).waitFor({
    state: 'visible',
  });
  const { catalogueId, headRevisionId, publicationId } = owner.item;
  const fields: Record<string, string> = { Book: catalogueId, 'Exact draft': headRevisionId };
  if (publicationId === null) {
    await review
      .getByText('Latest release record', { exact: true })
      .locator('xpath=following-sibling::dd[1]')
      .and(review.getByText('No current release', { exact: true }))
      .waitFor({ state: 'visible' });
  } else {
    fields['Latest release record'] = publicationId;
  }
  await inspectStudioDetails(review, fields, 'Technical details');
  await page.getByRole('button', { name: 'Use these exact versions', exact: true }).click();
  const issuedFrom = stack.kernelRequests().length;
  const started = performance.now();
  await page.getByRole('button', { name: 'Choose chapters across draft pages', exact: true }).click();
  await page.waitForURL((url) => url.searchParams.has('stageId'));
  const stageId = new URL(page.url()).searchParams.get('stageId');
  if (!stageId) throw new Error('Selected preparation did not retain its stage locator in the URL');
  // Start must survive its own address replacement. A recovery read of a
  // never-created locator cannot stand in for the original authoring command.
  const selection = selectedPlacements(page);
  try {
    await acknowledgedSelectionInputs(selection, 0).waitFor({ state: 'visible', timeout: 90_000 });
  } finally {
    const requests = await settledWithin(stack.sampleKernelRequests(), 1_200).catch(() => stack.kernelRequests());
    const statuses = requests.slice(issuedFrom).flatMap(({ url, fixtureRequest, responseStatus }) => {
      if (fixtureRequest) return [];
      const path = new URL(url, stack.kernelOrigin).pathname;
      if (path === `/v1/hostedCatalogues/${owner.item.catalogueId}:prepareRelease`)
        return [{ action: 'start', status: responseStatus }];
      if (path === `/v1/hostedCatalogues/${owner.item.catalogueId}/publicationPreparations/${stageId}:progress`)
        return [{ action: 'progress', status: responseStatus }];
      return [];
    });
    console.info('book-preparation', JSON.stringify({ elapsedMs: Math.round(performance.now() - started), statuses }));
  }
  return { catalogueId, expectedDraftHeadRevisionId: headRevisionId, stageId };
}

function selectedPlacements(page: Page) {
  return page.getByRole('region', { name: 'Selected draft placements', exact: true });
}

function acknowledgedSelectionInputs(selection: Locator, count: 0 | 1) {
  return selection
    .locator('dt')
    .filter({ hasText: /^Acknowledged inputs$/u })
    .locator('xpath=following-sibling::dd[1]')
    .filter({ hasText: new RegExp(`^${count}$`, 'u') });
}

async function acknowledgeSelectedChapter(
  selection: Locator,
  chapter: { title: string; occurrenceId: string; revisionId: string },
) {
  await acknowledgedSelectionInputs(selection, 0).waitFor({ state: 'visible' });
  const row = selection.getByRole('listitem').filter({ has: selection.page().getByText(chapter.title, { exact: true }) });
  await inspectStudioDetails(row, [chapter.occurrenceId, chapter.revisionId], 'Technical details');
  const checkbox = row.getByRole('checkbox');
  expect(await selection.getByRole('checkbox', { checked: true }).count()).toBe(0);
  await checkbox.click();
  expect(await checkbox.isChecked()).toBe(true);
  expect(await selection.getByRole('checkbox', { checked: true }).count()).toBe(1);
  await selection.getByRole('button', { name: 'Add checked placements from this page', exact: true }).click();
  await acknowledgedSelectionInputs(selection, 1).waitFor({ state: 'visible' });
}

type BookPreparation = Awaited<ReturnType<typeof startSelectedBookPreparation>>;

async function inspectSealedBook(page: Page, preparation: BookPreparation) {
  await inspectStudioDetails(
    preparedActivation(page),
    {
      Book: preparation.catalogueId,
      'Exact draft': preparation.expectedDraftHeadRevisionId,
      'Preparation stage': preparation.stageId,
    },
    'Technical details',
  );
  const route = new URL(page.url());
  expect(route.searchParams.get('catalogueId')).toBe(preparation.catalogueId);
  expect(route.searchParams.get('stageId')).toBe(preparation.stageId);
}

async function sealSelectedBookPreparation(page: Page, preparation: BookPreparation) {
  await selectedPlacements(page).getByRole('button', { name: 'Freeze stored selection', exact: true }).click();
  await page.getByRole('button', { name: 'Resume preparation', exact: true }).click({ timeout: 90_000 });
  await page.getByRole('button', { name: 'Seal private candidate', exact: true }).click({ timeout: 120_000 });
  const activation = preparedActivation(page);
  await activation
    .getByRole('button', { name: 'Check this sealed candidate', exact: true })
    .waitFor({ state: 'visible', timeout: 90_000 });
  expect(await activation.innerText()).toMatch(/Candidate chapters\s+1/u);
  await inspectSealedBook(page, preparation);
}

async function assertPublishedBody(
  anonymous: KernelClient,
  catalogueId: string,
  revisionId: string,
  occurrenceId: string,
  target: JourneyPost,
) {
  const result = await anonymous.hostedCatalogues({ id: catalogueId }).occurrences({ occurrenceId }).get({
    query: { revisionId },
  });
  if (result.status !== 200 || result.error || !result.data)
    throw new Error(`Generated anonymous exact occurrence read returned ${result.status}`);
  const response = result.data as {
    occurrence: { occurrenceId: string; kind: string; target: { postId: string; revisionId: string; sha256: string } };
    document: { encoding: string; canonicalBytes: string; sha256: string } | null;
  };
  const bytes = Buffer.from(serializeDocument(target.body), 'utf8');
  expect(response.occurrence.occurrenceId).toBe(occurrenceId);
  expect(response.occurrence.kind).toBe('chapter');
  expect(response.occurrence.target).toMatchObject({
    postId: target.postId,
    revisionId: target.revisionId,
    sha256: target.sha256,
  });
  expect(response.document).toMatchObject({
    encoding: 'base64',
    canonicalBytes: bytes.toString('base64'),
    sha256: target.sha256,
  });
  const root = await anonymous.hostedCatalogues({ id: catalogueId }).children.get({
    query: { kind: 'publication', revisionId, limit: '20' },
  });
  if (root.status !== 200 || root.error || !root.data)
    throw new Error(`Generated anonymous release occurrence list returned ${root.status}`);
  const publicRoot = root.data as { items: { availability: string; kind: string; occurrenceId: string }[] };
  expect(
    publicRoot.items
      .filter((item) => item.kind === 'chapter' && item.availability === 'available')
      .map((item) => item.occurrenceId),
  ).toContain(occurrenceId);
  return response;
}

function nativeStatus(result: { status: number }) {
  return result.status;
}

nativeTest(
  'Studio binds an unlinked Book across Subject homes and opens its exact published chapter',
  480_000,
  async () => {
    const commandHeaders = () => ({ 'idempotency-key': JSON.stringify(crypto.randomUUID()) });
    await closeGeneralSearch(stack);
    const { author, authorAccountId, anonymous, subjectId, subjectTitle, opening, chapter } =
      await createUnlinkedHostedBookJourneySeed(stack);
    const catalogueId = opening.postId;
    const chapterTitle = 'Where the channel turns';
    const locale = 'en';
    const options = { locale } as const;
    await waitForBookPicker(stack, subjectTitle, subjectId);
    expect(await readNativePost(author, catalogueId)).toMatchObject({
      id: catalogueId,
      threadId: opening.threadId,
      revisionId: opening.revisionId,
      subjectIds: [],
      visibility: 'draft',
    });

    const owner = await hostedSignIn('alice', studioDraftPath(opening));
    const page = pageFrom(owner);
    const readerContext = await auth.newContext('anonymous');
    try {
      await hydrate(page);
      await page.getByRole('button', { name: 'Start a Book', exact: true }).click();
      await page.waitForURL((url) => url.searchParams.get('catalogueId') === catalogueId, { timeout: 90_000 });
      await page.getByRole('region', { name: 'Book table of contents', exact: true }).waitFor({ state: 'visible' });
      const unlinkedBook = await readOwnedBook(author, authorAccountId, catalogueId);
      expect(unlinkedBook.item.publicationId).toBeNull();

      const write = page.getByRole('region', { name: m.studio_workspace_write_region({}, options), exact: true });
      const subjectLabel = m.own_drafts_subjects({}, options);
      const subjectField = write.getByRole('group', { name: subjectLabel, exact: true });
      await subjectField.getByRole('combobox', { name: subjectLabel, exact: true }).fill(subjectTitle);
      await page
        .getByRole('listbox', { name: subjectLabel, exact: true })
        .getByRole('option')
        .filter({ has: page.getByText(subjectTitle, { exact: true }) })
        .click();
      const saveSubjects = subjectField.getByRole('button', {
        name: m.studio_book_catalogue_subjects_save({}, options),
        exact: true,
      });
      const nativeWrites = async () =>
        (await stack.sampleKernelRequests())
          .filter(
            ({ fixtureRequest, method, url }) =>
              !fixtureRequest &&
              method === 'POST' &&
              new URL(url, stack.kernelOrigin).pathname === `/v1/posts/${catalogueId}/revisions`,
          )
          .map(({ responseStatus, ifMatch, idempotencyKey }) => ({
            status: responseStatus,
            ifMatch,
            hasIdempotencyKey: Boolean(idempotencyKey),
          }));
      let bound: Awaited<ReturnType<typeof readNativePost>>;
      try {
        const [response] = await Promise.all([
          page.waitForResponse((response) => {
            const request = response.request();
            const data = request.postData();
            return (
              request.method() === 'POST' &&
              new URL(request.url()).pathname.startsWith('/_serverFn/') &&
              data?.includes(catalogueId) === true &&
              data.includes(opening.revisionId) &&
              data.includes(subjectId)
            );
          }),
          saveSubjects.click(),
        ]);
        console.info(`Studio Subject save browser response HTTP ${response.status()}`);
        expect(await nativeWrites()).toEqual([
          { status: 200, ifMatch: JSON.stringify(opening.revisionId), hasIdempotencyKey: true },
        ]);
        bound = await readNativePost(author, catalogueId);
        expect(bound).toMatchObject({
          id: catalogueId,
          threadId: opening.threadId,
          subjectIds: [subjectId],
          visibility: 'draft',
          sha256: opening.sha256,
        });
        expect(bound.revisionId).not.toBe(opening.revisionId);
        expect(serializeDocument(bound.body)).toBe(serializeDocument(opening.body));
        expect(await readOwnedBook(author, authorAccountId, catalogueId)).toMatchObject({
          viewer: unlinkedBook.viewer,
          item: {
            catalogueId,
            threadId: opening.threadId,
            postRevisionId: bound.revisionId,
            headRevisionId: unlinkedBook.item.headRevisionId,
            publicationId: null,
          },
        });

        await subjectField.and(page.locator('[aria-busy="false"]')).waitFor({ state: 'visible' });
        await saveSubjects.waitFor({ state: 'hidden' });
        await subjectField.getByRole('button', { name: `Remove ${subjectTitle}`, exact: true }).waitFor({
          state: 'visible',
        });
        const draftActions = write.getByRole('region', { name: 'Draft actions', exact: true });
        const actionsToggle = draftActions.getByRole('button', { name: 'Draft actions', exact: true });
        if ((await actionsToggle.getAttribute('aria-expanded')) === 'false') await actionsToggle.click();
        await revealExactVersion(draftActions, bound);
      } catch (cause) {
        const [browser, writes, head] = await Promise.all([
          pageObservation(page),
          settledWithin(nativeWrites(), 1_200).catch(() => undefined),
          settledWithin(readNativePost(author, catalogueId), 3_000).catch(() => undefined),
        ]);
        const saved = head && { revisionId: head.revisionId, subjectIds: head.subjectIds, sha256: head.sha256 };
        throw new Error(
          `Studio Subject save ${browser}; native writes=${JSON.stringify(writes)} head=${JSON.stringify(saved)}: ${errorText(cause)}`,
          { cause },
        );
      }

      const removeSubject = (revisionId: string) =>
        author
          .posts({ id: catalogueId })
          .revisions.post(
            { body: bound.body, subjectIds: [] },
            { headers: { ...commandHeaders(), 'if-match': JSON.stringify(revisionId) } },
          );
      expect((await removeSubject(opening.revisionId)).status, 'a stale opening cannot remove the saved Subject').toBe(
        412,
      );

      const reader = await readerContext.newPage();
      reader.setDefaultTimeout(30_000);
      const openSubjectBooks = async () => {
        const href = subjectViewHref({ id: subjectId, label: subjectTitle }, locale, 'overview');
        await reader.goto(new URL(href, stack.web).href, { waitUntil: 'domcontentloaded' });
        await hydrate(reader);
      };
      const listing = () => anonymous.subjects({ id: subjectId }).hostedCatalogues.get({ query: { limit: '20' } });
      const assertUnlisted = async () => {
        const result = await listing();
        expect(result.status).toBe(200);
        expect(result.data).toMatchObject({ items: [], nextCursor: null });
        expect((await anonymous.hostedCatalogues({ id: catalogueId }).get()).status).toBe(404);
      };
      await assertUnlisted();
      expect((await anonymous.posts({ id: catalogueId }).get()).status).toBe(404);
      await openSubjectBooks();
      const overview = reader.url();
      await reader.locator('[role="tab"][data-view="contents"]').click();
      await reader
        .locator('[data-slot="hosted-subject-contents"]')
        .getByRole('status')
        .filter({ hasText: m.book_contents_no_chapters({}, options) })
        .waitFor({ state: 'visible' });

      expect(new URL(reader.url()).pathname).toBe(new URL(overview).pathname);
      expect(await reader.locator('[data-book-action="read"]').count()).toBe(0);

      await addChapterFromPicker(page, chapterTitle, chapter.title);
      const structure = await readStructure(author, catalogueId);
      const placement = structure.items.find(
        (item) => item.kind === 'chapter' && item.target?.postId === chapter.postId,
      );
      if (!placement) throw new Error('The Book draft omitted its selected chapter');
      const { occurrenceId } = placement;
      const { threadId, postId, revisionId, sha256 } = chapter;
      const target = { threadId, postId, revisionId, sha256 };
      expect(placement.target).toMatchObject(target);
      const consent = await author
        .posts({ id: postId })
        .$issueRevisionDisclosure.post({ catalogueId, target }, { headers: commandHeaders() });
      expect(consent.status).toBe(200);
      expect(consent.data).toMatchObject({ catalogueId, state: 'issued' });

      await publishCatalogueOpening(page, { ...opening, revisionId: bound.revisionId });
      const publishedOpening = await readNativePost(anonymous, catalogueId);
      expect(publishedOpening).toMatchObject({
        threadId: opening.threadId,
        visibility: 'published',
        subjectIds: [subjectId],
        sha256: opening.sha256,
      });
      expect(publishedOpening.revisionId).not.toBe(bound.revisionId);
      await assertUnlisted();

      await openBookStudio(page, catalogueId);
      const book = await readOwnedBook(author, authorAccountId, catalogueId);
      expect(book.item.publicationId).toBeNull();
      const preparation = await startSelectedBookPreparation(page, book);
      await acknowledgeSelectedChapter(selectedPlacements(page), { title: chapterTitle, occurrenceId, revisionId });
      await sealSelectedBookPreparation(page, preparation);
      await (await checkPreparedBook(page)).click();
      await verifyActivatedBook(page);
      const release = (await readOwnedBook(author, authorAccountId, catalogueId)).item.publicationId;
      if (!release) throw new Error('Studio did not activate the selected Book release');

      expect((await removeSubject(publishedOpening.revisionId)).status, 'a published opening keeps its Subject').toBe(
        412,
      );
      expect(await readNativePost(anonymous, catalogueId)).toEqual(publishedOpening);
      const { title } = await findCurrentCatalogue(anonymous, subjectId, catalogueId, release);
      expect(title).toBe(opening.title);
      await assertPublishedBody(anonymous, catalogueId, release, occurrenceId, chapter);

      await openSubjectBooks();
      await (await bookReadAction(reader, subjectId, locale)).click();
      await reader.waitForURL((url) => url.searchParams.get('bodyRevision') === revisionId);
      await reader.getByRole('heading', { name: chapterTitle, exact: true }).waitFor({ state: 'visible' });
      await reader
        .locator('article.book-reading-display')
        .getByText(documentText(chapter.body), { exact: true })
        .waitFor({ state: 'visible' });
      const exact = new URL(reader.url());
      expect(exact.pathname).toBe(`/${locale}/books/${catalogueId}/read`);
      expect(exact.searchParams.get('subject')).toBe(subjectId);
      expect(exact.searchParams.get('catalogueReturn')).toBe('1');
      expect(exact.searchParams.get('release')).toBe(release);
      expect(exact.searchParams.get('occurrence')).toBe(occurrenceId);
      expect(exact.searchParams.get('bodyPost')).toBe(postId);
      expect(exact.searchParams.get('bodySha256')).toBe(sha256);
      console.info(
        `Book catalogue binding subject=${subjectId} book=${catalogueId} bound=${bound.revisionId} release=${release} occurrence=${occurrenceId} chapter=${revisionId} sha256=${sha256}`,
      );
    } finally {
      await readerContext.close();
      await owner.context.close();
    }
  },
);

nativeTest(
  'grant-bound Studio imports ordered chapter drafts and publishes their original exact revisions',
  300_000,
  async () => {
    const seed = await createHostedBookJourneySeed(stack, 'Manuscript import');
    const catalogueId = seed.opening.postId;
    const command = () => ({ headers: { 'idempotency-key': JSON.stringify(crypto.randomUUID()) } });
    const created = await seed.author.hostedCatalogues.post(
      { postId: catalogueId, threadId: seed.opening.threadId, placements: [] },
      command(),
    );
    expect(created.status).toBe(201);
    const empty = await readStructure(seed.author, catalogueId);
    expect(empty.items).toEqual([]);
    const grant = {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: seed.authorAccountId },
      actions: ['gate:studio_book_import'],
      valid: '(,)',
    };
    const setGrant = async (allowed: boolean) => {
      const response = await stack.kernel(
        allowed ? '/v1/grants' : '/v1/grants:revoke',
        {
          method: 'POST',
          headers: { ...command().headers, 'content-type': 'application/json' },
          body: JSON.stringify(grant),
        },
        'governor',
      );
      expect(response.status, await response.text()).toBe(allowed ? 201 : 200);
    };
    const readAdmission = async () => {
      const response = await stack.kernel(
        '/v1/platform/exposure',
        { headers: { 'x-rezics-studio-feature': 'studio_book_import' } },
        'alice',
      );
      expect(response.status).toBe(200);
      return (await response.json()) as { admitted: string[] };
    };
    const url = `${stack.web}/en/studio?catalogueId=${encodeURIComponent(catalogueId)}&import=1`;
    const page = pageFrom(await hostedSignIn('alice'));
    const openImport = async () => {
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await hydrate(page);
    };
    const importer = page.locator('[data-slot="hosted-book-import"]');
    let granted = false;
    try {
      expect(await readAdmission()).toEqual({ admitted: [] });
      await openImport();
      await page.getByText('Chapter import is unavailable.', { exact: true }).waitFor({ state: 'visible' });
      expect(await importer.count()).toBe(0);
      await setGrant(true);
      granted = true;
      expect(await readAdmission()).toEqual({ admitted: ['studio_book_import'] });
      await openImport();
      await importer.waitFor({ state: 'visible' });
      const files = importer.getByLabel('EPUB or chapter Markdown files', { exact: true });
      const preview = importer.getByRole('button', { name: 'Preview chapters', exact: true });
      const submit = importer.getByRole('button', { name: 'Import selected chapters', exact: true });
      const rows = importer.locator('[data-slot="hosted-import-chapter"]');
      const epub = createTextEpub({
        identifier: 'urn:rezics:test:manuscript-import',
        title: 'Whole-book import preview',
        language: 'en',
        rights: 'CC0-1.0',
        contents: [
          {
            kind: 'chapter',
            title: 'First proposed chapter',
            language: 'en',
            document: fromPlainText('The first EPUB chapter.'),
          },
          {
            kind: 'chapter',
            title: 'Second proposed chapter',
            language: 'en',
            document: fromPlainText('The second EPUB chapter.'),
          },
        ],
      });
      await files.setInputFiles({
        name: 'manuscript.epub',
        mimeType: 'application/epub+zip',
        buffer: Buffer.from(epub),
      });
      await preview.click();
      await rows.nth(1).waitFor({ state: 'visible' });
      expect(await rows.nth(0).getByLabel('Chapter title', { exact: true }).inputValue()).toBe(
        'First proposed chapter',
      );
      expect(await rows.nth(1).getByLabel('Chapter title', { exact: true }).inputValue()).toBe(
        'Second proposed chapter',
      );
      expect(await readStructure(seed.author, catalogueId)).toEqual(empty);

      const contents = [
        { title: 'A blue light', text: 'Two blue lights crossed the water.' },
        { title: 'Beyond the ferry', text: 'The ferry returned before dawn.' },
      ];
      await files.setInputFiles(
        contents.map(({ title, text }, index) => ({
          name: `${index + 1}-chapter.md`,
          mimeType: 'text/markdown',
          buffer: Buffer.from(`---\ntitle: ${title}\nlang: en\n---\n${text}\n`),
        })),
      );
      await preview.click();
      await importer.getByText('1-chapter.md', { exact: true }).waitFor({ state: 'visible' });
      await importer.getByText('2-chapter.md', { exact: true }).waitFor({ state: 'visible' });
      expect(await readStructure(seed.author, catalogueId)).toEqual(empty);
      await submit.click();
      await importer
        .getByRole('status')
        .filter({ hasText: '2 of 2 chapters added to the private Book.' })
        .waitFor({ state: 'visible', timeout: 90_000 });

      const imported = await readStructure(seed.author, catalogueId);
      expect(imported.head.revisionId).not.toBe(empty.head.revisionId);
      expect(
        imported.items.map(({ kind, parentId, position, title }) => ({ kind, parentId, position, title })),
      ).toEqual(contents.map(({ title }, position) => ({ kind: 'chapter', parentId: null, position, title })));
      const exact = await Promise.all(
        imported.items.map(async (occurrence) => {
          const target = occurrence.target;
          if (occurrence.availability !== 'available' || !target || !occurrence.title)
            throw new Error('Imported chapter has no exact native target');
          const saved = await readNativePost(seed.author, target.postId);
          expect(saved).toMatchObject({ revisionId: target.revisionId, sha256: target.sha256 });
          expect(documentText(saved.body)).toBe(contents[occurrence.position]!.text);
          expect((await seed.anonymous.posts({ id: target.postId }).get()).status).toBe(404);
          return {
            occurrenceId: occurrence.occurrenceId,
            chapter: { ...target, title: occurrence.title, body: saved.body },
          };
        }),
      );
      expect(new Set(exact.map(({ chapter }) => chapter.postId)).size).toBe(2);
      expect((await readOwnedBook(seed.author, seed.authorAccountId, catalogueId)).item.publicationId).toBeNull();

      await setGrant(false);
      granted = false;
      expect(await readAdmission()).toEqual({ admitted: [] });
      await openImport();
      await page.getByText('Chapter import is unavailable.', { exact: true }).waitFor({ state: 'visible' });
      expect(await importer.count()).toBe(0);
      expect(await readStructure(seed.author, catalogueId)).toEqual(imported);

      await publishCatalogueOpening(page, seed.opening);
      for (const { chapter } of exact) {
        const { threadId, postId, revisionId, sha256 } = chapter;
        const permission = await seed.author
          .posts({ id: postId })
          .$issueRevisionDisclosure.post({ catalogueId, target: { threadId, postId, revisionId, sha256 } }, command());
        expect(permission.status).toBe(200);
        expect(permission.data).toMatchObject({ catalogueId, state: 'issued' });
      }
      const published = await seed.author.hostedCatalogues({ id: catalogueId }).$publish.post(
        {
          expectedRevisionId: imported.head.revisionId,
          expectedPublicationId: null,
          occurrenceIds: exact.map(({ occurrenceId }) => occurrenceId),
        },
        command(),
      );
      expect(published.status).toBe(200);
      const release = published.data?.revisionId;
      if (!release) throw new Error('Native Book publication returned no release revision');
      for (const { occurrenceId, chapter } of exact) {
        await assertPublishedBody(seed.anonymous, catalogueId, release, occurrenceId, chapter);
        expect((await seed.anonymous.posts({ id: chapter.postId }).get()).status).toBe(404);
      }
      const first = exact[0]!;
      const href = hostedBookHref(catalogueId, 'en', {
        view: 'chapter',
        release,
        occurrence: first.occurrenceId,
        bodyPost: first.chapter.postId,
        bodyRevision: first.chapter.revisionId,
        bodySha256: first.chapter.sha256,
      });
      await readAnonymousChapter(new URL(href, stack.web).href, {
        chapter: first.chapter,
        chapterTitle: first.chapter.title,
      });
    } finally {
      if (granted) await setGrant(false);
      await page.close();
    }
  },
  lifecycle,
);

nativeTest(
  'mounted private Book drafts bind published languages, activate exact nested selection and preserve frozen reader checkpoints',
  900_000,
  async () => {
    const journal = new StageJournal();
    let seed: HostedBookJourneySeed | undefined;
    let chapterOne: Awaited<ReturnType<typeof readNativePost>> | undefined;
    let chapterTwo: Awaited<ReturnType<typeof readNativePost>> | undefined;
    let chapterFrench: Awaited<ReturnType<typeof readNativePost>> | undefined;
    let authorRelease: string | undefined;
    let frenchExactHref: string | undefined;
    let catalogueId: string | undefined;
    let partTitle: string | undefined;
    let chapterOneTitle: string | undefined;
    let chapterTwoTitle: string | undefined;
    let chapterOneOccurrence: string | undefined;
    let chapterTwoOccurrence: string | undefined;
    let stageId: string | undefined;
    let preparationOperands: string | undefined;
    let activationOperands: PrivateActivationOperands | undefined;
    let candidateSealed = false;
    seed = await journal.run('generated private manuscript setup', async () => {
      const value = await createHostedBookJourneySeed(stack, 'Private draft journey');
      return {
        value,
        observation:
          'subject=' +
          value.subjectId +
          ' author=' +
          value.authorAccountId +
          ' member=' +
          value.memberAccountId +
          ' opening=' +
          value.opening.postId +
          ' chapters=' +
          value.chapterOne.postId +
          ',' +
          value.chapterTwo.postId,
      };
    });

    const frenchText =
      'Mara comptait les lanternes depuis le pont du bac et dessinait le port silencieux sur sa carte.';
    const frenchTitle = 'Les lanternes du port';
    const oneText = 'Mara counted the lanterns from the ferry deck and marked the quiet harbor on her chart.';
    const historyStage =
      'author checks the current release in Publication history and returns from its exact Reader tab';
    if (seed) {
      const owner = await hostedSignIn('alice', studioDraftPath(seed.chapterOne));
      const ownerViewport = { width: 1440, height: 1000 };
      let page = pageFrom(owner);
      await page.setViewportSize(ownerViewport);
      const reopenAuthorPage = async () => {
        await page.close();
        page = await owner.context.newPage();
        page.setDefaultTimeout(30_000);
        await page.setViewportSize(ownerViewport);
      };
      const saved = await journal.run(
        'save chapter one and upload the deterministic original cover in Studio',
        async () => {
          const result = await saveChapterDraft(page, seed!.author, seed!.chapterOne, oneText, true);
          chapterOne = result.post;
          return {
            value: result.post,
            observation:
              'post=' +
              result.post.id +
              ' revision=' +
              result.post.revisionId +
              ' sha256=' +
              result.post.sha256 +
              ' media=' +
              result.mediaId,
          };
        },
        () => pageObservation(page),
      );
      if (!saved)
        journal.unreached('chapter one saved-version readback', 'Studio save and generated readback did not complete');

      if (saved) {
        await journal.run(
          'preview the saved chapter privately through the mounted Studio view',
          async () => {
            const started = performance.now();
            await page.getByRole('button', { name: 'Preview', exact: true }).click();
            const preview = page.getByRole('region', { name: 'Private draft preview', exact: true });
            await preview.getByText(oneText, { exact: true }).waitFor({ state: 'visible' });
            await preview.getByText('Private preview · saved draft version', { exact: true }).waitFor({
              state: 'visible',
            });
            authorTiming('preview saved revision', started);
            return {
              value: true,
              observation: 'saved-revision=' + chapterOne!.revisionId + ' preview-body-visible=true',
            };
          },
          () => pageObservation(page),
        );

        await journal.run(
          'compare the original and current saved chapter revisions in Studio',
          async () => {
            await page.getByRole('button', { name: 'Version history', exact: true }).click();
            const versions = page.getByRole('region', { name: 'Document versions', exact: true });
            await versions.waitFor({ state: 'visible' });
            const rows = versions.locator('.studio-version-list > li');
            const original = rows.filter({ hasNotText: 'Current saved draft' });
            await original.getByRole('button', { name: /^Compare /u }).click();
            await versions.getByRole('heading', { name: 'Selected version', exact: true }).waitFor({
              state: 'visible',
            });
            await versions.getByRole('heading', { name: 'Current saved draft', exact: true }).waitFor({
              state: 'visible',
            });
            await versions.getByText(documentText(seed!.chapterOne.body), { exact: true }).waitFor({
              state: 'visible',
            });
            await versions.getByText(oneText, { exact: true }).waitFor({ state: 'visible' });
            await revealExactVersion(original, seed!.chapterOne);
            await revealExactVersion(rows.filter({ hasText: 'Current saved draft' }), chapterOne!);
            return {
              value: true,
              observation:
                'compared=' +
                seed!.chapterOne.revisionId +
                ' against=' +
                chapterOne!.revisionId +
                ' original-and-current-bodies-visible=true',
            };
          },
          () => pageObservation(page),
        );
      } else {
        journal.unreached(
          'private saved chapter preview and revision comparison',
          'Chapter one did not save a native exact version',
        );
      }

      const twoText = 'At first light, the ferryman found Mara’s map tucked beneath the warm brass lantern.';
      const second = await journal.run(
        'save chapter two as a separate private exact draft in Studio',
        async () => {
          const result = await saveChapterDraft(page, seed!.author, seed!.chapterTwo, twoText, false);
          chapterTwo = result.post;
          return {
            value: result.post,
            observation:
              'post=' + result.post.id + ' revision=' + result.post.revisionId + ' sha256=' + result.post.sha256,
          };
        },
        () => pageObservation(page),
      );
      if (!second)
        journal.unreached('chapter two saved-version readback', 'Studio save and generated readback did not complete');

      const frenchSaved = await journal.run(
        'save an actual French chapter body as a separate private exact Post in Studio',
        async () => {
          const result = await saveChapterDraft(page, seed!.author, seed!.chapterFrench, frenchText, false);
          chapterFrench = result.post;
          return {
            value: result.post,
            observation: `post=${result.post.id} revision=${result.post.revisionId} sha256=${result.post.sha256} language=fr`,
          };
        },
        () => pageObservation(page),
      );
      if (!frenchSaved)
        journal.unreached('French saved-version readback', 'The French Post did not save through mounted Studio');

      await journal.run('anonymous direct reads conceal private chapter drafts before release', async () => {
        const firstDirect = await seed!.anonymous.posts({ id: seed!.chapterOne.postId }).get();
        const secondDirect = await seed!.anonymous.posts({ id: seed!.chapterTwo.postId }).get();
        const frenchDirect = await seed!.anonymous.posts({ id: seed!.chapterFrench.postId }).get();
        expect(frenchDirect.status).toBe(404);
        expect(nativeStatus(firstDirect)).toBe(404);
        expect(nativeStatus(secondDirect)).toBe(404);
        return {
          value: true,
          observation: 'chapter-one=' + firstDirect.status + ' chapter-two=' + secondDirect.status,
        };
      });

      const book = await journal.run(
        'start the private Book from the saved opening in Studio',
        async () => {
          await page.goto(stack.web + '/en/studio?postId=' + encodeURIComponent(seed!.opening.postId), {
            waitUntil: 'domcontentloaded',
          });
          await hydrate(page);
          await page.getByRole('button', { name: 'Start a Book', exact: true }).click();
          await page.waitForURL((url) => url.searchParams.has('catalogueId'), { timeout: 90_000 });
          await page.getByRole('region', { name: 'Book table of contents', exact: true }).waitFor({ state: 'visible' });
          const id = new URL(page.url()).searchParams.get('catalogueId');
          if (!id) throw new Error('Start a Book did not navigate to the admitted owner Book');
          catalogueId = id;
          const owner = await readOwnedBook(seed!.author, seed!.authorAccountId, id);
          const structure = await readStructure(seed!.author, id);
          expect(owner.item.headRevisionId).toBe(structure.head.revisionId);
          expect(owner.item.publicationId).toBeNull();
          return {
            value: id,
            observation:
              'catalogue=' +
              id +
              ' owner=' +
              owner.viewer.accountId +
              '@' +
              owner.viewer.authnEpoch +
              ' draft=' +
              owner.item.headRevisionId +
              ' publication=null',
          };
        },
        () => pageObservation(page),
      );
      if (!book)
        journal.unreached(
          'Book Studio chapter placement and selected preparation',
          'Book start did not reach its admitted owner route',
        );

      if (book && chapterOne) {
        chapterOneTitle = 'Lanterns at Low Tide';
        await journal.run(
          'place the saved chapter one version through the Book Studio picker',
          async () => {
            await addChapterFromPicker(page, chapterOneTitle!, seed!.chapterOne.title);
            const outline = await readStructure(seed!.author, catalogueId!);
            const placement = outline.items.find(
              (item) => item.kind === 'chapter' && item.target?.postId === chapterOne!.id,
            );
            if (!placement) throw new Error('Book structure readback omitted the saved chapter one Post');
            expect(placement.target).toMatchObject({
              revisionId: chapterOne!.revisionId,
              sha256: chapterOne!.sha256,
            });
            chapterOneOccurrence = placement.occurrenceId;
            return {
              value: placement,
              observation:
                'occurrence=' +
                placement.occurrenceId +
                ' parent=' +
                placement.parentId +
                ' exact=' +
                placement.target?.revisionId,
            };
          },
          () => pageObservation(page),
        );
      } else {
        journal.unreached(
          'Book Studio chapter one placement',
          'Book start or chapter one saved-version readback failed',
        );
      }

      if (book) {
        await journal.run(
          'create a part through the Book Studio outline',
          async () => {
            const title = 'Under the Lanterns';
            await addPartInStudio(page, title);
            const outline = await readStructure(seed!.author, catalogueId!);
            const part = outline.items.find((item) => item.kind === 'part' && item.title === title);
            if (!part) throw new Error('Generated Book structure readback omitted part ' + title);
            partTitle = title;
            return { value: part, observation: 'part=' + part.occurrenceId + ' position=' + part.position };
          },
          () => pageObservation(page),
        );
      } else {
        journal.unreached('Book Studio part creation', 'Book start did not reach its admitted owner route');
      }

      if (book && chapterTwo) {
        chapterTwoTitle = 'The Ferry Map';
        await journal.run(
          'append the second saved draft at Book root through the mounted Root Append route',
          async () => {
            await page.goto(stack.web + '/en/studio?catalogueId=' + encodeURIComponent(catalogueId!) + '&append=1', {
              waitUntil: 'domcontentloaded',
            });
            await hydrate(page);
            await page.getByRole('heading', { name: seed!.opening.title, level: 1, exact: true }).waitFor({
              state: 'visible',
            });
            await page.getByRole('region', { name: 'Selected saved draft', exact: true }).waitFor({ state: 'visible' });
            await pickDraft(page, seed!.chapterTwo.title);
            await page.getByLabel('Chapter title', { exact: true }).fill(chapterTwoTitle!);
            await page.getByRole('button', { name: 'Review append', exact: true }).click();
            await page.getByRole('button', { name: 'Append this saved chapter', exact: true }).click();
            await page.getByText(/Chapter append acknowledged/u).waitFor({ state: 'visible' });
            await openBookStudio(page, catalogueId!);
            const outline = await readStructure(seed!.author, catalogueId!);
            const placement = outline.items.find(
              (item) => item.kind === 'chapter' && item.target?.postId === chapterTwo!.id,
            );
            if (!placement) throw new Error('Generated Book structure omitted the root-appended second Post');
            expect(placement.parentId).toBeNull();
            expect(placement.target).toMatchObject({
              revisionId: chapterTwo!.revisionId,
              sha256: chapterTwo!.sha256,
            });
            chapterTwoOccurrence = placement.occurrenceId;
            return {
              value: placement,
              observation:
                'occurrence=' +
                placement.occurrenceId +
                ' parent=' +
                placement.parentId +
                ' exact=' +
                placement.target?.revisionId,
            };
          },
          async () => {
            const [browser, draft] = await Promise.all([
              pageObservation(page),
              observeSavedDraft(seed!.authorAccountId, chapterTwo!.id, chapterTwo!.revisionId),
            ]);
            return `${browser}; exact saved-draft readiness=${draft}`;
          },
        );
      } else {
        journal.unreached('mounted Root Append', 'Book start or chapter two saved-version readback failed');
      }

      if (book && chapterTwo && partTitle && chapterTwoTitle && chapterTwoOccurrence) {
        await journal.run(
          'reorder the appended root chapter before its part in Book Studio',
          async () => {
            await openBookStudio(page, catalogueId!);
            await movePlacementUp(page, chapterTwoTitle!);
            const { moved, part } = await readMovedPlacement(
              seed!.author,
              catalogueId!,
              chapterTwoOccurrence!,
              partTitle!,
              'before',
            );
            return {
              value: moved,
              observation:
                'occurrence=' + moved.occurrenceId + ' position=' + moved.position + ' before-part=' + part.position,
            };
          },
          () => pageObservation(page),
        );
      } else {
        journal.unreached('chapter reorder before nesting', 'The appended exact root chapter was not read back');
      }

      if (book && chapterTwo && partTitle && chapterTwoTitle && chapterTwoOccurrence) {
        await journal.run(
          'move the reordered exact placement into its part in Book Studio',
          async () => {
            await openBookStudio(page, catalogueId!);
            await movePlacementUnderPart(page, chapterTwoTitle!, partTitle!);
            const { moved, part } = await readMovedPlacement(
              seed!.author,
              catalogueId!,
              chapterTwoOccurrence!,
              partTitle!,
              'under',
            );
            expect(moved.target).toMatchObject({
              revisionId: chapterTwo!.revisionId,
              sha256: chapterTwo!.sha256,
            });
            return {
              value: moved,
              observation:
                'occurrence=' + moved.occurrenceId + ' parent=' + moved.parentId + ' part=' + part.occurrenceId,
            };
          },
          () => pageObservation(page),
        );
      } else {
        journal.unreached('move and nest the second placement', 'The reordered root chapter or part was unavailable');
      }

      if (book && chapterOne && chapterFrench && chapterOneOccurrence && chapterOneTitle) {
        await journal.run(
          'associate exact English default and saved French body through the mounted Book language form',
          async () => {
            await openBookStudio(page, catalogueId!);
            await page.getByRole('button', { name: chapterOneTitle!, exact: true }).click();
            await associateChapterLanguage(page, chapterOneTitle!, 'en', chapterOneTitle!, {
              draftTitle: seed!.chapterOne.title,
              saved: chapterOne!,
              makeDefault: true,
              permit: true,
            });
            await pickDraft(page, seed!.chapterFrench.title);
            await associateChapterLanguage(page, chapterOneTitle!, 'fr', frenchTitle, {
              draftTitle: seed!.chapterFrench.title,
              saved: chapterFrench!,
            });
            const current = await readStructure(seed!.author, catalogueId!);
            const languages = await seed!.author
              .hostedCatalogues({ id: catalogueId! })
              .occurrences({ occurrenceId: chapterOneOccurrence! })
              .languages.get({ query: { kind: 'structure', revisionId: current.head.revisionId, limit: '20' } });
            if (languages.status !== 200 || languages.error || !languages.data)
              throw new Error(`Draft language readback returned ${languages.status}`);
            const rows = languages.data.items;
            expect(rows.find((row) => row.language === 'en')).toMatchObject({
              title: chapterOneTitle!,
              isDefault: true,
              target: { postId: chapterOne!.id, revisionId: chapterOne!.revisionId, sha256: chapterOne!.sha256 },
            });
            expect(rows.find((row) => row.language === 'fr')).toMatchObject({
              title: frenchTitle,
              isDefault: false,
              target: {
                postId: chapterFrench!.id,
                revisionId: chapterFrench!.revisionId,
                sha256: chapterFrench!.sha256,
              },
            });
            expect(current.items.find((row) => row.occurrenceId === chapterOneOccurrence)?.target?.postId).toBe(
              chapterOne!.id,
            );
            return {
              value: true,
              observation: `chapter=${chapterOneOccurrence} languages=en,fr canonicalPost=${chapterOne!.id} FrenchPost=${chapterFrench!.id} head=${current.head.revisionId}`,
            };
          },
          () => pageObservation(page),
        );
      } else
        journal.unreached(
          'mounted language association',
          'The canonical chapter or saved French source was unavailable',
        );

      if (book && chapterOne && chapterOneOccurrence && chapterOneTitle && chapterTwo && chapterTwoOccurrence) {
        const prepared = await journal.run(
          'review, recover, and seal the exact selected private candidate',
          async () => {
            await openBookStudio(page, catalogueId!);
            const owner = await readOwnedBook(seed!.author, seed!.authorAccountId, catalogueId!);
            const outline = await readStructure(seed!.author, catalogueId!);
            expect(owner.item.headRevisionId).toBe(outline.head.revisionId);
            expect(owner.item.publicationId).toBeNull();
            expect(outline.items.find((item) => item.occurrenceId === chapterOneOccurrence)?.target).toMatchObject({
              postId: chapterOne!.id,
              revisionId: chapterOne!.revisionId,
              sha256: chapterOne!.sha256,
            });
            const preparation = await startSelectedBookPreparation(page, owner);
            stageId = preparation.stageId;
            const selection = selectedPlacements(page);
            await acknowledgeSelectedChapter(selection, {
              title: chapterOneTitle!,
              occurrenceId: chapterOneOccurrence!,
              revisionId: chapterOne!.revisionId,
            });
            await page.reload({ waitUntil: 'domcontentloaded' });
            await hydrate(page);
            await acknowledgedSelectionInputs(selection, 1).waitFor({ state: 'visible', timeout: 90_000 });
            expect(new URL(page.url()).searchParams.get('stageId')).toBe(stageId);
            expect(await preparedActivation(page).count()).toBe(0);
            expect((await seed!.anonymous.hostedCatalogues({ id: catalogueId! }).get()).status).toBe(404);
            activationOperands = {
              ...preparation,
              ownerAccountId: owner.viewer.accountId,
              authnEpoch: owner.viewer.authnEpoch,
              expectedPublicationId: null,
              selectedOccurrenceId: chapterOneOccurrence!,
              target: {
                postId: chapterOne!.id,
                threadId: seed!.chapterOne.threadId,
                revisionId: chapterOne!.revisionId,
                sha256: chapterOne!.sha256,
              },
            };
            preparationOperands =
              `catalogue=${activationOperands.catalogueId}` +
              ` owner=${activationOperands.ownerAccountId}@${activationOperands.authnEpoch}` +
              ` expectedHeadRevisionId=${activationOperands.expectedDraftHeadRevisionId}` +
              ` expectedPublicationId=null mode=selection stageId=${activationOperands.stageId}` +
              ` selectedOccurrence=${activationOperands.selectedOccurrenceId}` +
              ` targetPost=${activationOperands.target.postId}` +
              ` targetThread=${activationOperands.target.threadId}` +
              ` targetRevision=${activationOperands.target.revisionId}` +
              ` targetSha256=${activationOperands.target.sha256}` +
              ` unselectedOccurrence=${chapterTwoOccurrence ?? 'unavailable'}` +
              ` unselectedRevision=${chapterTwo?.revisionId ?? 'unavailable'}`;
            await sealSelectedBookPreparation(page, preparation);
            const sealed = await seed!.author
              .hostedCatalogues({ id: catalogueId! })
              .publicationPreparations({ stageId })
              .$progress.post({}, { headers: { 'idempotency-key': JSON.stringify(crypto.randomUUID()) } });
            expect(sealed.status).toBe(200);
            expect(sealed.data).toMatchObject({
              catalogueId,
              stageId,
              stage: { state: 'sealed', inputCount: '1', inputVersion: '1' },
              candidateReady: true,
              candidate: { sealed: true, chapterCount: '1' },
            });
            const afterSeal = await readOwnedBook(seed!.author, seed!.authorAccountId, catalogueId!);
            expect(afterSeal.item.headRevisionId).toBe(preparation.expectedDraftHeadRevisionId);
            expect(afterSeal.item.publicationId).toBeNull();
            const omittedDraft = await seed!.member.posts({ id: chapterTwo!.id }).get();
            expect(omittedDraft.status).toBe(404);
            candidateSealed = true;
            return {
              value: stageId,
              observation:
                preparationOperands +
                ' resumedAcknowledgedInputs=1 inputVersion=1 unsealedAnonymous=404 candidateReady=true candidateChapters=1 currentPublication=null memberUnselectedPost=' +
                omittedDraft.status,
            };
          },
          async () => {
            const [browser, requests] = await Promise.all([
              pageObservation(page),
              settledWithin(stack.sampleKernelRequests(), 1_200).catch(() => undefined),
            ]);
            if (!stageId) return browser;
            const prefix = `/v1/hostedCatalogues/${catalogueId}/publicationPreparations/${stageId}:`;
            const operations = (requests ?? stack.kernelRequests()).flatMap(
              ({ url, fixtureRequest, responseStatus }) => {
                const path = new URL(url, stack.kernelOrigin).pathname;
                return !fixtureRequest && path.startsWith(prefix)
                  ? [{ operation: path.slice(prefix.length), status: responseStatus ?? null }]
                  : [];
              },
            );
            return `${browser}; selected stage operations=${JSON.stringify(operations.slice(-8))}`;
          },
        );
        if (!prepared)
          journal.unreached(
            'selected private candidate seal',
            'The current preparation route did not acknowledge a sealed candidate',
          );
      } else {
        journal.unreached(
          'review, selected-stage recovery, and private candidate seal',
          'The selected and unselected exact chapter occurrences are required before preparation',
        );
      }

      if (
        catalogueId &&
        chapterOne &&
        chapterTwo &&
        chapterFrench &&
        chapterOneOccurrence &&
        chapterTwoOccurrence &&
        partTitle &&
        chapterOneTitle &&
        preparationOperands &&
        candidateSealed
      ) {
        const preparationUrl = page.url();
        const openingPublished = await journal.run(
          'publish the catalogue opening explicitly and keep the same sealed candidate',
          async () => {
            await assertActivationRefusal(
              page,
              'Publish the catalogue opening as an article in Studio, then reopen this sealed candidate.',
            );
            const beforeOpening = await readOwnedBook(seed!.author, seed!.authorAccountId, catalogueId!);
            expect(beforeOpening.item.publicationId).toBeNull();
            expect((await seed!.anonymous.posts({ id: catalogueId! }).get()).status).toBe(404);
            await reopenAuthorPage();
            await publishCatalogueOpening(page, seed!.opening);
            const opening = await readNativePost(seed!.anonymous, catalogueId!);
            expect(opening.revisionId).not.toBe(seed!.opening.revisionId);
            expect(opening.sha256).toBe(seed!.opening.sha256);
            const owner = await readOwnedBook(seed!.author, seed!.authorAccountId, catalogueId!);
            expect(owner.item.headRevisionId).toBe(activationOperands!.expectedDraftHeadRevisionId);
            expect(owner.item.publicationId).toBeNull();
            expect((await seed!.anonymous.hostedCatalogues({ id: catalogueId! }).get()).status).toBe(404);
            return {
              value: opening,
              observation: `openingRevision=${opening.revisionId} currentRelease=null`,
            };
          },
          () => pageObservation(page),
        );
        const frenchPermitted = await journal.run(
          'permit the already bound French version after the sealed check refuses it',
          async () => {
            await reopenAuthorPage();
            await page.goto(preparationUrl, { waitUntil: 'domcontentloaded' });
            await hydrate(page);
            await inspectSealedBook(page, activationOperands!);
            await assertActivationRefusal(
              page,
              'Review permission for the exact saved chapter versions in this Book, then reopen this sealed candidate.',
            );
            expect(
              (await readOwnedBook(seed!.author, seed!.authorAccountId, catalogueId!)).item.publicationId,
            ).toBeNull();
            await reopenAuthorPage();
            await openBookStudio(page, catalogueId!);
            await pickDraft(page, seed!.chapterFrench.title);
            const form = await chapterLanguageForm(page, chapterOneTitle!);
            await chooseChapterLanguageSource(form, seed!.chapterFrench.title, chapterFrench!);
            await permitChapterLanguageSource(form);
            const owner = await readOwnedBook(seed!.author, seed!.authorAccountId, catalogueId!);
            expect(owner.item.headRevisionId).toBe(activationOperands!.expectedDraftHeadRevisionId);
            expect(owner.item.publicationId).toBeNull();
            expect((await seed!.anonymous.posts({ id: chapterFrench!.id }).get()).status).toBe(404);
            return {
              value: true,
              observation: `exactFrench=${chapterFrench!.revisionId} directPost=404 currentRelease=null`,
            };
          },
          () => pageObservation(page),
          openingPublished ? undefined : 'The exact catalogue opening did not publish',
        );
        const currentOwner = await journal.run(
          'refuse explicit activation when another authorized Studio visit advances the draft',
          async () => {
            await reopenAuthorPage();
            await page.goto(preparationUrl, { waitUntil: 'domcontentloaded' });
            await hydrate(page);
            const stale = activationOperands!;
            await inspectSealedBook(page, stale);
            const secondVisit = await hostedSignIn('alice');
            const activation = preparedActivation(page);
            const refusal = activation.getByRole('alert');
            let current: Awaited<ReturnType<typeof readOwnedBook>>;
            try {
              const secondPage = pageFrom(secondVisit);
              await secondPage.setViewportSize(ownerViewport);
              await openBookStudio(secondPage, catalogueId!);
              const confirm = await checkPreparedBook(page);
              expect(await confirm.isEnabled()).toBe(true);
              const newPartTitle = 'Notes for a later release';
              await addPartInStudio(secondPage, newPartTitle);
              const outline = await readStructure(seed!.author, catalogueId!);
              expect(outline.items.find((item) => item.title === newPartTitle)).toMatchObject({
                kind: 'part',
                parentId: null,
              });
              expect(outline.items.find((item) => item.occurrenceId === stale.selectedOccurrenceId)).toMatchObject({
                kind: 'chapter',
                parentId: null,
                target: stale.target,
              });
              current = await readOwnedBook(seed!.author, seed!.authorAccountId, catalogueId!);
              expect(current.item.headRevisionId).toBe(outline.head.revisionId);
              expect(current.item.headRevisionId).not.toBe(stale.expectedDraftHeadRevisionId);
              expect(current.item.publicationId).toBeNull();

              await confirm.click();
              await refusal.waitFor({ state: 'visible' });
              expect(await confirm.count()).toBe(0);
              expect(await activation.getByText('Acknowledged release', { exact: true }).count()).toBe(0);
            } finally {
              await secondVisit.context.close();
            }
            const stalePath = `/v1/hostedCatalogues/${catalogueId}/publicationPreparations/${stale.stageId}:activate`;
            const statuses = (await stack.sampleKernelRequests())
              .filter(
                ({ url, method, fixtureRequest }) =>
                  !fixtureRequest && method === 'POST' && new URL(url, stack.kernelOrigin).pathname === stalePath,
              )
              .map(({ responseStatus }) => responseStatus);
            const after = await readOwnedBook(seed!.author, seed!.authorAccountId, catalogueId!);
            const anonymous = await seed!.anonymous.hostedCatalogues({ id: catalogueId! }).get();
            expect({
              statuses,
              ownerHead: after.item.headRevisionId,
              publication: after.item.publicationId,
              anonymousStatus: anonymous.status,
              studioAlert: await refusal.innerText(),
            }).toEqual({
              statuses: [412],
              ownerHead: current.item.headRevisionId,
              publication: null,
              anonymousStatus: 404,
              studioAlert:
                'This command was not accepted. Reopen the Book and review its native preparation before continuing.',
            });
            return {
              value: current,
              observation: `staleStage=${stale.stageId} reviewedHead=${stale.expectedDraftHeadRevisionId} currentHead=${current.item.headRevisionId} nativeActivation=412 currentRelease=null anonymous=404`,
            };
          },
          () => pageObservation(page),
          frenchPermitted ? undefined : 'The exact French source permission was not acknowledged',
        );

        authorRelease = await journal.run(
          'reopen the Book, explicitly select exact versions again, and activate the new candidate',
          async () => {
            await page.getByRole('link', { name: 'Return to your Books', exact: true }).click();
            const books = page.getByRole('region', { name: 'Your books', exact: true });
            await books.getByRole('link', { name: seed!.opening.title, exact: true }).click();
            await page.waitForURL((url) => url.searchParams.get('catalogueId') === catalogueId);
            await hydrate(page);
            const replacement = await startSelectedBookPreparation(page, currentOwner!);
            const newStageId = replacement.stageId;
            expect(newStageId).not.toBe(activationOperands!.stageId);
            await acknowledgeSelectedChapter(selectedPlacements(page), {
              title: chapterOneTitle!,
              occurrenceId: chapterOneOccurrence!,
              revisionId: chapterOne!.revisionId,
            });
            await sealSelectedBookPreparation(page, replacement);
            const confirm = await checkPreparedBook(page);
            expect((await readOwnedBook(seed!.author, seed!.authorAccountId, catalogueId!)).item).toMatchObject({
              headRevisionId: currentOwner!.item.headRevisionId,
              publicationId: null,
            });
            expect((await seed!.anonymous.hostedCatalogues({ id: catalogueId! }).get()).status).toBe(404);
            const confirmed = performance.now();
            await confirm.click();
            await verifyActivatedBook(page);
            const acknowledged = authorTiming('confirm to verified activation', confirmed);
            const activatedOwner = await readOwnedBook(seed!.author, seed!.authorAccountId, catalogueId!);
            const release = activatedOwner.item.publicationId;
            if (!release) throw new Error('Mounted activation did not produce a current release');
            expect(activatedOwner.item.headRevisionId).toBe(currentOwner!.item.headRevisionId);
            const published = await seed!.anonymous.hostedCatalogues({ id: catalogueId! }).get({
              query: { kind: 'publication', revisionId: release, includeTitle: '1' },
            });
            expect(published.status).toBe(200);
            expect(published.data).toMatchObject({
              title: seed!.opening.title,
              revisionId: release,
              sourceRevisionId: currentOwner!.item.headRevisionId,
            });
            const frozenContents = await seed!.anonymous.hostedCatalogues({ id: catalogueId! }).children.get({
              query: { kind: 'publication', revisionId: release, limit: '20' },
            });
            expect(frozenContents.status).toBe(200);
            expect(frozenContents.data?.items.map(({ occurrenceId }) => occurrenceId)).toEqual([chapterOneOccurrence]);
            expect(frozenContents.data?.nextCursor).toBeNull();
            authorTiming('activation to owner and exact guest readback', acknowledged);
            return {
              value: release,
              observation: `replacementStage=${newStageId} initialInputs=0 confirmedBeforeActivation=private activatedRelease=${release} sourceHead=${activatedOwner.item.headRevisionId} selected=${chapterOneOccurrence} languages=en,fr`,
            };
          },
          () => pageObservation(page),
          currentOwner ? undefined : 'The original activation did not confirm a stale draft refusal',
        );

        const laterText = 'Mara revised the chart after sunrise, adding the ferry’s quiet western landing in blue ink.';
        const changed = await journal.run(
          'save a later private chapter revision after publication',
          async () => {
            const revised = await saveChapterDraft(page, seed!.author, seed!.chapterOne, laterText, false);
            return {
              value: revised.post,
              observation:
                'candidateRevision=' +
                chapterOne!.revisionId +
                ' laterPrivateRevision=' +
                revised.post.revisionId +
                ' laterSha256=' +
                revised.post.sha256,
            };
          },
          () => pageObservation(page),
          authorRelease ? undefined : 'The selected private release did not activate',
        );
        if (changed) {
          await journal.run(
            'move the selected source placement after publication',
            async () => {
              await openBookStudio(page, catalogueId!);
              await movePlacementUnderPart(page, chapterOneTitle!, partTitle!);
              const { moved } = await readMovedPlacement(
                seed!.author,
                catalogueId!,
                chapterOneOccurrence!,
                partTitle!,
                'under',
              );
              const currentPost = await readNativePost(seed!.author, chapterOne!.id);
              const owner = await readOwnedBook(seed!.author, seed!.authorAccountId, catalogueId!);
              expect(moved.target).toMatchObject({
                revisionId: chapterOne!.revisionId,
                sha256: chapterOne!.sha256,
              });
              expect(currentPost.revisionId).toBe(changed.revisionId);
              expect(owner.item.headRevisionId).not.toBe(currentOwner!.item.headRevisionId);
              expect(owner.item.publicationId).toBe(authorRelease ?? null);
              return {
                value: moved,
                observation:
                  'selectedOccurrence=' +
                  moved?.occurrenceId +
                  ' remainsPinned=' +
                  moved?.target?.revisionId +
                  ' laterPostHead=' +
                  currentPost.revisionId +
                  ' newDraftHead=' +
                  owner.item.headRevisionId +
                  ' currentPublication=' +
                  authorRelease,
              };
            },
            () => pageObservation(page),
          );
        } else {
          journal.unreached(
            'move after later private revision and candidate source readback',
            'The later chapter version did not save',
          );
        }
        if (authorRelease && chapterFrench) {
          const privateFrenchMarker = 'Brouillon privé ultérieur';
          const revisedFrench = await journal.run(
            'later private French edits do not change either frozen published language',
            async () => {
              const privateText = `${privateFrenchMarker} : la carte du port reste secrète après la publication.`;
              const laterFrench = await saveChapterDraft(page, seed!.author, seed!.chapterFrench, privateText, false);
              expect(laterFrench.post.revisionId).not.toBe(chapterFrench!.revisionId);
              const frozenEnglish = {
                ...seed!.chapterOne,
                title: chapterOneTitle!,
                revisionId: chapterOne!.revisionId,
                sha256: chapterOne!.sha256,
                body: chapterOne!.body,
              };
              const frozenFrench = {
                ...seed!.chapterFrench,
                title: frenchTitle,
                revisionId: chapterFrench!.revisionId,
                sha256: chapterFrench!.sha256,
                body: chapterFrench!.body,
              };
              await assertPublishedLanguage(
                seed!.anonymous,
                catalogueId!,
                authorRelease!,
                chapterOneOccurrence!,
                'en',
                frozenEnglish,
              );
              await assertPublishedLanguage(
                seed!.anonymous,
                catalogueId!,
                authorRelease!,
                chapterOneOccurrence!,
                'fr',
                frozenFrench,
              );
              expect((await seed!.anonymous.posts({ id: seed!.chapterOne.postId }).get()).status).toBe(404);
              expect((await seed!.anonymous.posts({ id: seed!.chapterFrench.postId }).get()).status).toBe(404);
              const publishedLanguages = await seed!.anonymous
                .hostedCatalogues({ id: catalogueId! })
                .occurrences({ occurrenceId: chapterOneOccurrence! })
                .languages.get({ query: { kind: 'publication', revisionId: authorRelease!, limit: '20' } });
              if (publishedLanguages.status !== 200 || publishedLanguages.error || !publishedLanguages.data)
                throw new Error(`Published language page returned ${publishedLanguages.status}`);
              expect(publishedLanguages.data.items.map((row) => row.language).sort()).toEqual(['en', 'fr']);
              expect(publishedLanguages.data.nextCursor).toBeNull();
              expect(JSON.stringify(publishedLanguages.data)).not.toContain(seed!.chapterTwo.postId);

              const excluded = await seed!.anonymous
                .hostedCatalogues({ id: catalogueId! })
                .occurrences({ occurrenceId: chapterTwoOccurrence! })
                .metadata.get({ query: { kind: 'publication', revisionId: authorRelease! } });
              expect(excluded.status).toBe(404);
              return {
                value: laterFrench.post,
                observation: `publishedFrench=${chapterFrench!.revisionId} laterPrivateFrench=${laterFrench.post.revisionId} English=${chapterOne!.revisionId} excludedChapter=${excluded.status}`,
              };
            },
            () => pageObservation(page),
          );

          // The author and guest enter independently. Both must see exactly the selected chapter and saved bodies.
          async function readFrozenChapters(reader: Page) {
            const chapter = reader
              .locator(`[data-occurrence="${chapterOneOccurrence}"]`)
              .getByRole('link', { name: `${m.book_reader_open_chapter()} · ${chapterOneTitle}`, exact: true });
            await chapter.waitFor({ state: 'visible' });
            expect(await reader.locator('[data-occurrence]').count()).toBe(1);
            if (chapterTwoTitle) expect(await reader.getByRole('main').innerText()).not.toContain(chapterTwoTitle);
            await chapter.click();
            await reader.waitForURL((url) => url.searchParams.get('bodyRevision') === chapterOne!.revisionId);
            await reader.getByRole('heading', { name: chapterOneTitle!, exact: true }).waitFor({ state: 'visible' });
            const article = reader.locator('article.book-reading-display');
            for (const [language, post, text] of [
              ['en', chapterOne!, oneText],
              ['fr', chapterFrench!, frenchText],
            ] as const) {
              if (language === 'fr') await selectReaderLanguage(reader, frenchTitle, language);
              await article.getByText(text, { exact: true }).waitFor({ state: 'visible' });
              const exact = new URL(reader.url()).searchParams;
              expect(exact.get('release')).toBe(authorRelease);
              expect(exact.get('occurrence')).toBe(chapterOneOccurrence);
              expect(exact.get('bodyLanguage')).toBe(language);
              expect(exact.get('bodyPost')).toBe(post.id);
              expect(exact.get('bodyRevision')).toBe(post.revisionId);
              expect(exact.get('bodySha256')).toBe(post.sha256);
              const visible = await reader.getByRole('main').innerText();
              for (const withheld of [privateFrenchMarker, laterText, twoText]) expect(visible).not.toContain(withheld);
            }
            expect(await article.getAttribute('lang')).toBe('fr');
            expect(await reader.locator('html').getAttribute('lang')).toBe('en');
            return reader.url();
          }

          await journal.run(
            historyStage,
            async () => {
              await page.goto(`${stack.web}/en/studio?section=history`, { waitUntil: 'domcontentloaded' });
              await hydrate(page);
              await page.bringToFront();
              const inventory = page.getByRole('region', { name: m.studio_books_heading(), exact: true });
              const book = inventory.getByRole('link', { name: seed!.opening.title, exact: true });
              const row = book.locator('xpath=ancestor::li[1]');
              const browse = row.getByRole('button', { name: m.studio_book_history_show() });
              await browse.waitFor({ state: 'visible' });

              // Listing and inspection each request one author page. Only Check reader access may probe the release.
              const catalogue = `/v1/hostedCatalogues/${catalogueId}`;
              const own = `/v1/accounts/${seed!.authorAccountId}/hostedCatalogues/${catalogueId}`;
              await stack.syncKernelRequests();
              let offset = stack.kernelRequests().length;
              async function reads() {
                await stack.syncKernelRequests();
                const requests = stack.kernelRequests().slice(offset);
                offset += requests.length;
                return requests.flatMap(({ method, url, fixtureRequest, authorization, session }) => {
                  if (fixtureRequest || method !== 'GET') return [];
                  const { pathname, searchParams } = new URL(url, stack.kernelOrigin);
                  if (pathname !== own && pathname !== catalogue && !pathname.startsWith(catalogue + '/')) return [];
                  return [
                    { path: pathname, query: Object.fromEntries(searchParams), signedIn: !!(authorization || session) },
                  ];
                });
              }
              const current = { title: m.studio_book_history_current_release() };
              const release = { kind: 'publication', revisionId: authorRelease };
              await browse.press('Enter');
              const inspect = row.getByRole('button', { name: m.studio_book_history_inspect_title(current) });
              await inspect.waitFor({ state: 'visible' });
              expect(await reads()).toEqual([{ path: catalogue + '/history', query: { limit: '20' }, signedIn: true }]);
              await inspect.press('Enter');
              const panel = row.getByRole('region', { name: m.studio_book_history_inspector_title(current) });
              await panel.getByText(m.studio_book_history_outline_complete()).waitFor({ state: 'visible' });
              expect(await panel.evaluate((element) => element === document.activeElement)).toBe(true);
              const selected = panel.getByRole('listitem');
              await selected.getByText(chapterOneTitle!, { exact: true }).waitFor({ state: 'visible' });
              await inspectStudioDetails(
                selected,
                [chapterOneOccurrence!, chapterOne!.revisionId, chapterOne!.sha256],
                m.catalogue_technical_details(),
              );
              const link = panel.getByRole('link', { name: m.studio_hosted_view_published_book() });
              expect(await link.count()).toBe(0);
              expect(await reads()).toEqual([
                { path: catalogue + '/outline', query: { ...release, limit: '20' }, signedIn: true },
              ]);
              await panel.getByRole('button', { name: m.arc_history_check_reader() }).press('Enter');
              await link.waitFor({ state: 'visible' });
              expect(await reads()).toEqual([
                { path: own, query: {}, signedIn: true },
                { path: catalogue, query: release, signedIn: false },
              ]);
              const href = await link.getAttribute('href');
              expect(href).toBe(`/en/books/${catalogueId}/read?release=${authorRelease}`);
              const [reader] = await Promise.all([
                page.context().waitForEvent('page', { timeout: 30_000 }),
                link.press('Enter'),
              ]);
              let french: URLSearchParams;
              try {
                await hydrate(reader);
                expect(reader.url()).toBe(new URL(href!, stack.web).href);
                french = new URL(await readFrozenChapters(reader)).searchParams;
              } finally {
                await reader.close();
              }
              await row
                .getByRole('button', { name: m.arc_history_back_to_book({ title: seed!.opening.title }) })
                .press('Enter');
              expect(await book.evaluate((element) => element === document.activeElement)).toBe(true);
              expect(await link.isVisible()).toBe(true);
              await panel.getByRole('button', { name: m.studio_book_history_close_title(current) }).press('Enter');
              await panel.waitFor({ state: 'hidden' });
              expect(await inspect.evaluate((element) => element === document.activeElement)).toBe(true);
              return {
                value: href,
                observation: `checked=${href} occurrence=${french.get('occurrence')} frozenFrench=${french.get('bodyRevision')} sha256=${french.get('bodySha256')} omitted=${chapterTwoOccurrence} privateEdits=absent focus=book,release`,
              };
            },
            () => pageObservation(page),
            changed && revisedFrench ? undefined : 'The later private English and French edits were not both confirmed',
          );

          await page.close();
          await journal.run(
            'anonymous reader opens the frozen contents, then chooses French and Automatic with exact browser history',
            async () => {
              const context = await auth.newContext('anonymous');
              try {
                const reader = await context.newPage();
                reader.setDefaultTimeout(60_000);
                const contents = hostedBookHref(catalogueId!, 'en', {
                  view: 'contents',
                  release: authorRelease!,
                  subject: seed!.subjectId,
                  language: 'en',
                  preferred: 'en',
                });
                await reader.goto(stack.web + contents, { waitUntil: 'domcontentloaded' });
                await hydrate(reader);
                frenchExactHref = await readFrozenChapters(reader);
                await reader.goBack({ waitUntil: 'domcontentloaded' });
                await reader
                  .getByRole('heading', { name: chapterOneTitle!, exact: true })
                  .waitFor({ state: 'visible' });
                await reader.goForward({ waitUntil: 'domcontentloaded' });
                await reader.getByRole('heading', { name: frenchTitle, exact: true }).waitFor({ state: 'visible' });
                await reader.locator('[data-slot="chapter-tools"] > summary').press('Enter');
                await reader.locator('[data-slot="book-language-controls"] summary').click();
                await reader
                  .locator('[data-slot="book-language-controls"]')
                  .getByRole('button', { name: 'Automatic', exact: true })
                  .click();
                await reader.waitForURL(
                  (url) =>
                    url.searchParams.get('language') === 'automatic' && url.searchParams.get('bodyLanguage') === 'en',
                );
                await reader
                  .getByRole('heading', { name: chapterOneTitle!, exact: true })
                  .waitFor({ state: 'visible' });
                expect(await reader.locator('article.book-reading-display').innerText()).toContain(oneText);
                expect(await reader.locator('html').getAttribute('lang')).toBe('en');
                await reader.goto(frenchExactHref, { waitUntil: 'domcontentloaded' });
                await reader.getByRole('heading', { name: frenchTitle, exact: true }).waitFor({ state: 'visible' });
                expect(await reader.locator('article.book-reading-display').innerText()).toContain(frenchText);
                return {
                  value: frenchExactHref,
                  observation: `frozenContents=${authorRelease} exactEnglish=${chapterOne!.revisionId} exactFrench=${frenchExactHref} automatic=en UI=en backward/forward=true privateLaterBodies=absent`,
                };
              } finally {
                await context.close();
              }
            },
          );

          if (frenchExactHref)
            await journal.run(
              'member saves the published Book to Library and resumes its exact French chapter through Library Continue',
              async () => {
                const { title } = await findCurrentCatalogue(
                  seed!.member,
                  seed!.subjectId,
                  catalogueId!,
                  authorRelease!,
                );
                expect(title).toBe(seed!.opening.title);
                const member = await hostedSignIn('bob');
                const reader = pageFrom(member);
                const read = await saveBookAndFindReadAction(reader, seed!, 'en');
                await read.click();
                await hydrate(reader);
                await reader
                  .getByRole('heading', { name: chapterOneTitle!, exact: true })
                  .waitFor({ state: 'visible' });
                const chapterUrl = new URL(reader.url());
                expect(chapterUrl.pathname).toBe(`/en/books/${catalogueId}/read`);
                expect(chapterUrl.searchParams.get('subject')).toBe(seed!.subjectId);
                expect(chapterUrl.searchParams.get('catalogueReturn')).toBe('1');
                expect(chapterUrl.searchParams.get('release')).toBe(authorRelease);
                expect(chapterUrl.searchParams.get('occurrence')).toBe(chapterOneOccurrence);
                await selectReaderLanguage(reader, frenchTitle, 'fr');
                const selectedBody = new URL(reader.url()).searchParams;
                const anonymousBody = new URL(frenchExactHref!).searchParams;
                for (const field of ['release', 'occurrence', 'bodyPost', 'bodyRevision', 'bodySha256']) {
                  expect(selectedBody.get(field)).toBe(anonymousBody.get(field));
                }
                expect(await reader.locator('article.book-reading-display').innerText()).toContain(frenchText);
                const anchor = reader.locator('article.book-reading-display [data-block-id]').first();
                const blockId = await anchor.getAttribute('data-block-id');
                if (!blockId) throw new Error('French body did not expose its authored block identity');
                await reader.locator('[data-slot="checkpoint-panel"] > summary').press('Enter');
                await reader.getByRole('button', { name: 'Save position', exact: true }).click();
                await reader.getByText('Reading position saved.', { exact: true }).waitFor({ state: 'visible' });
                const current = await seed!.member.libraryHostedReading.metadata.get({
                  query: { subjectId: seed!.subjectId },
                });
                if (current.status !== 200 || current.error || !current.data)
                  throw new Error(`French checkpoint readback returned ${current.status}`);
                expect(current.data).toMatchObject({
                  state: 'saved',
                  address: {
                    catalogueId,
                    publicationRevisionId: authorRelease,
                    occurrenceId: chapterOneOccurrence,
                    bodyLanguage: 'fr',
                    targetPostId: chapterFrench!.id,
                    targetRevisionId: chapterFrench!.revisionId,
                    targetSha256: chapterFrench!.sha256,
                    documentPosition: { blockId, offset: 0 },
                  },
                });
                await reader.evaluate(() => {
                  const page = window as Window & { __bookLanguageScrollCalls?: unknown[] };
                  page.__bookLanguageScrollCalls = [];
                  const original = window.scrollBy.bind(window);
                  window.scrollBy = ((...args: Parameters<typeof window.scrollBy>) => {
                    page.__bookLanguageScrollCalls!.push(args);
                    return Reflect.apply(original, window, args);
                  }) as typeof window.scrollBy;
                });
                await reader.locator('[data-slot="chapter-tools"] > summary').press('Enter');
                await reader.locator('[data-slot="book-language-controls"] summary').click();
                await reader
                  .locator('[data-slot="book-language-controls"]')
                  .getByRole('button', { name: 'Automatic', exact: true })
                  .click();
                await reader.waitForURL((url) => url.searchParams.get('bodyLanguage') === 'en');
                await reader
                  .getByRole('heading', { name: chapterOneTitle!, exact: true })
                  .waitFor({ state: 'visible' });
                await reader.locator('[data-slot="checkpoint-panel"] > summary').press('Enter');
                const resume = reader
                  .getByRole('region', { name: 'Reading checkpoint', exact: true })
                  .getByRole('link', { name: 'Continue reading', exact: true });
                await resume.waitFor({ state: 'visible' });
                expect(
                  await reader.evaluate(
                    () => (window as Window & { __bookLanguageScrollCalls?: unknown[] }).__bookLanguageScrollCalls,
                  ),
                ).toEqual([]);
                const stillFrench = await seed!.member.libraryHostedReading.metadata.get({
                  query: { subjectId: seed!.subjectId },
                });
                expect(stillFrench.data).toMatchObject({
                  address: {
                    bodyLanguage: 'fr',
                    targetRevisionId: chapterFrench!.revisionId,
                    documentPosition: { blockId, offset: 0 },
                  },
                });
                await resume.click();
                await reader.waitForURL((url) => url.searchParams.get('bodyLanguage') === 'fr');
                await reader.getByRole('heading', { name: frenchTitle, exact: true }).waitFor({ state: 'visible' });
                await reader.goto(`${stack.web}/en/library/continue`, { waitUntil: 'domcontentloaded' });
                await hydrate(reader);
                const continuation = reader
                  .locator('a[href*="/books/"][href*="bodyLanguage=fr"]')
                  .filter({ hasText: frenchTitle });
                await continuation.click();
                await reader.getByRole('heading', { name: frenchTitle, exact: true }).waitFor({ state: 'visible' });
                const resumed = new URL(reader.url()).searchParams;
                for (const field of [
                  'release',
                  'occurrence',
                  'bodyLanguage',
                  'bodyPost',
                  'bodyRevision',
                  'bodySha256',
                ]) {
                  expect(resumed.get(field)).toBe(selectedBody.get(field));
                }
                expect(await reader.locator('article.book-reading-display').innerText()).toContain(frenchText);
                return {
                  value: current.data,
                  observation: `subject=${seed!.subjectId} catalogue=${catalogueId} release=${authorRelease} memberLibrary=planned authorLibrary=absent occurrence=${chapterOneOccurrence} savedLanguage=fr savedRevision=${chapterFrench!.revisionId} block=${blockId} EnglishOffsetReuse=false resumed/Continue=fr`,
                };
              },
            );
          else
            journal.unreached(
              'member Book Library save, French checkpoint and Continue',
              'The anonymous exact French reader was not admitted',
            );
        } else {
          journal.unreached(historyStage, 'The selected private release did not activate');
          journal.unreached(
            'published language reader, private edits and checkpoints',
            'The selected private release did not activate',
          );
        }
      } else {
        for (const stage of [
          'refuse explicit activation when another authorized Studio visit advances the draft',
          'reopen the Book, explicitly select exact versions again, and activate the new candidate',
          historyStage,
        ]) {
          journal.unreached(stage, 'The selected private candidate was not sealed with recorded immutable operands');
        }
        journal.unreached(
          'later private edit, move isolation, anonymous frozen contents and member Library',
          'No acknowledged initial activation receipt is available',
        );
      }
      if (!page.isClosed()) await page.close();
    } else {
      for (const label of [
        'private saved chapter preview and revision comparison',
        'save chapter two as a separate private exact draft in Studio',
        'save an actual French chapter body as a separate private exact Post in Studio',
        'associate exact English default and saved French body through the mounted Book language form',
        'anonymous direct reads conceal private chapter drafts before release',
        'start Book, add and reorder chapters, create a part, and move chapters under it',
        'review, recover, and seal an exact selected private candidate',
        'publish the catalogue opening explicitly and keep the same sealed candidate',
        'permit the already bound French version after the sealed check refuses it',
        'refuse explicit activation when another authorized Studio visit advances the draft',
        'reopen the Book, explicitly select exact versions again, and activate the new candidate',
        'later private edit and move isolation',
        'later private French edits do not change either frozen published language',
        historyStage,
        'anonymous reader opens the frozen contents, then chooses French and Automatic with exact browser history',
        'member saves the published Book to Library and resumes its exact French chapter through Library Continue',
      ])
        journal.unreached(label, 'Generated private fixture setup did not complete');
    }

    await journal.finish('PRIVATE BOOK AUTHOR-TO-READER LANGUAGE JOURNEY');
  },
  lifecycle,
);

nativeTest(
  'separate prepublished control exercises exact point consent, anonymous reader, Library continue, old links, and withdrawal',
  900_000,
  async () => {
    const journal = new StageJournal();
    let exactReaderHref: string | undefined;
    let currentReleaseRevisionId: string | undefined;
    let pointOccurrenceId: string | undefined;
    let partTitle = 'Later control contents';

    const control = await journal.run('separate one-chapter prepublished control setup', async () => {
      // Prior browser journeys can outlive the separate native clients' credentials.
      // Renew those clients at control setup, before any observation or write.
      await Promise.all([stack.authPersona('alice', 'renew'), stack.authPersona('bob', 'renew')]);
      const value = await createPrepublishedReaderControl(stack);
      return {
        value,
        observation:
          `control=catalogue:${value.catalogueId} subject:${value.subjectId}` +
          ` author=${value.authorAccountId} member=${value.memberAccountId}` +
          ` one-selected-occurrence:${value.occurrenceId} release:${value.publicationRevisionId}` +
          ` post=${value.chapter.postId} thread=${value.chapter.threadId}` +
          ` revision=${value.chapter.revisionId} sha256=${value.chapter.sha256}`,
      };
    });
    if (!control) {
      for (const label of [
        'anonymous public occurrence and exact body',
        'member saves and resumes a reading checkpoint',
        'anonymous direct exact-reader link after a later move',
        'ordinary Studio withdrawal removes current discovery and preserves history',
      ])
        journal.unreached(label, 'The separate generated one-chapter reader control was not created');
      await journal.finish('PREPUBLISHED READER CONTROL');
      return;
    }
    currentReleaseRevisionId = control.publicationRevisionId;

    await journal.run('control chapter Post remains private behind the public Book occurrence', async () => {
      const anonymousPost = await control!.anonymous.posts({ id: control!.chapter.postId }).get();
      expect(anonymousPost.status).toBe(404);
      return {
        value: true,
        observation: `direct-post=${anonymousPost.status} hosted-occurrence=${control!.occurrenceId}`,
      };
    });

    const occurrence = await journal.run('control anonymous occurrence returns its original exact body', async () => {
      const data = await assertPublishedBody(
        control!.anonymous,
        control!.catalogueId,
        control!.publicationRevisionId,
        control!.occurrenceId,
        control!.chapter,
      );
      return {
        value: data,
        observation: `occurrence=${control!.occurrenceId} release=${control!.publicationRevisionId} sha256=${data.document?.sha256}`,
      };
    });

    const ownerJourney = await hostedSignIn('alice', studioDraftPath(control.chapter));
    const ownerViewport = { width: 1440, height: 1000 };
    const ownerPage = pageFrom(ownerJourney);
    await ownerPage.setViewportSize(ownerViewport);
    let pointRevision: Awaited<ReturnType<typeof readNativePost>> | undefined;
    const revisedText = 'A later saved version adds a westward tide mark to the harbor map.';
    const revised = await journal.run(
      'save a later private source version through mounted Studio',
      async () => {
        const result = await saveChapterDraft(ownerPage, control!.author, control!.chapter, revisedText, false);
        pointRevision = result.post;
        return {
          value: result.post,
          observation:
            'post=' +
            result.post.id +
            ' oldRevision=' +
            control!.chapter.revisionId +
            ' selectedRevision=' +
            result.post.revisionId +
            ' sha256=' +
            result.post.sha256,
        };
      },
      () => pageObservation(ownerPage),
    );

    if (revised) {
      await journal.run(
        'add the later exact source version as a separate draft occurrence',
        async () => {
          await openBookStudio(ownerPage, control!.catalogueId);
          const title = 'Control chapter · Later tide map';
          await addChapterFromPicker(ownerPage, title, control!.chapter.title);
          const outline = await readStructure(control!.author, control!.catalogueId);
          const placement = outline.items.find(
            (item) =>
              item.kind === 'chapter' && item.title === title && item.target?.revisionId === pointRevision!.revisionId,
          );
          if (!placement) throw new Error('Current Book draft omitted the exact later chapter occurrence');
          expect(placement.target).toMatchObject({
            threadId: control!.chapter.threadId,
            postId: pointRevision!.id,
            revisionId: pointRevision!.revisionId,
            sha256: pointRevision!.sha256,
          });
          pointOccurrenceId = placement.occurrenceId;
          return {
            value: placement,
            observation:
              'occurrence=' +
              placement.occurrenceId +
              ' post=' +
              placement.target?.postId +
              ' revision=' +
              placement.target?.revisionId +
              ' sha256=' +
              placement.target?.sha256,
          };
        },
        async () => {
          const [browser, draft] = await Promise.all([
            pageObservation(ownerPage),
            observeSavedDraft(control!.authorAccountId, revised.id, revised.revisionId),
          ]);
          return `${browser}; exact saved-draft readiness=${draft}`;
        },
      );
    } else {
      journal.unreached(
        'add a later exact source version as a separate draft occurrence',
        'The mounted Studio source revision did not save',
      );
    }

    if (revised && pointOccurrenceId && pointRevision) {
      const pointPublication = await journal.run(
        'permit the exact private version, then publish that selected occurrence through point review',
        async () => {
          await ownerPage.goto(
            stack.web + '/en/studio?catalogueId=' + encodeURIComponent(control!.catalogueId) + '&points=1',
            { waitUntil: 'domcontentloaded' },
          );
          await hydrate(ownerPage);
          await ownerPage.getByRole('heading', { name: 'Edit this Book draft', exact: true }).waitFor({
            state: 'visible',
          });
          await ownerPage.getByRole('button', { name: 'Review one chapter for publication', exact: true }).click();
          await ownerPage
            .getByRole('heading', { name: 'Review one chapter for publication', exact: true })
            .waitFor({ state: 'visible' });
          await ownerPage.getByRole('button', { name: 'Add a public chapter', exact: true }).click();
          await ownerPage
            .getByRole('button', {
              name: 'Select saved chapter “Control chapter · Later tide map”',
              exact: true,
            })
            .click();
          await ownerPage.getByRole('button', { name: 'Reread this exact saved version', exact: true }).click();
          await ownerPage.getByText(revisedText, { exact: true }).waitFor({ state: 'visible' });
          await ownerPage.getByRole('button', { name: 'Top level', exact: true }).click();
          await ownerPage.getByRole('button', { name: 'Set public placement for the chapter', exact: true }).click();
          await ownerPage.getByRole('button', { name: 'At the end', exact: true }).click();
          const previousOwner = await readOwnedBook(control!.author, control!.authorAccountId, control!.catalogueId);
          expect(previousOwner.item.publicationId).toBe(control!.publicationRevisionId);
          const previousOutline = await readStructure(control!.author, control!.catalogueId);
          expect(previousOwner.item.headRevisionId).toBe(previousOutline.head.revisionId);
          const selectedDraft = previousOutline.items.find(
            (item) => item.occurrenceId === pointOccurrenceId && item.kind === 'chapter',
          );
          expect(selectedDraft?.target).toMatchObject({
            postId: control!.chapter.postId,
            revisionId: pointRevision!.revisionId,
            sha256: pointRevision!.sha256,
          });
          const pointOperands =
            'catalogue=' +
            control!.catalogueId +
            ' owner=' +
            previousOwner.viewer.accountId +
            '@' +
            previousOwner.viewer.authnEpoch +
            ' expectedHeadRevisionId=' +
            previousOwner.item.headRevisionId +
            ' expectedPublicationId=' +
            previousOwner.item.publicationId +
            ' occurrence=' +
            pointOccurrenceId +
            ' post=' +
            control!.chapter.postId +
            ' thread=' +
            control!.chapter.threadId +
            ' revision=' +
            pointRevision!.revisionId +
            ' sha256=' +
            pointRevision!.sha256;
          await ownerPage.getByRole('button', { name: 'Review edit', exact: true }).click();
          const consent = ownerPage.getByRole('region', { name: 'Permission for this saved version', exact: true });
          await consent.getByRole('button', { name: 'Permit this version for this Book', exact: true }).waitFor({
            state: 'visible',
          });
          await consent.getByRole('button', { name: 'Permit this version for this Book', exact: true }).click();
          await consent
            .getByText(
              'Permission was granted for this saved version and this Book. This action did not publish anything.',
              { exact: true },
            )
            .waitFor({ state: 'visible', timeout: 90_000 });
          const afterPermission = await readOwnedBook(control!.author, control!.authorAccountId, control!.catalogueId);
          expect(afterPermission.item.publicationId).toBe(previousOwner.item.publicationId);
          await ownerPage.getByRole('button', { name: 'Confirm this exact publication', exact: true }).click();
          await ownerPage.getByRole('heading', { name: 'Published snapshot', exact: true }).waitFor({
            state: 'visible',
            timeout: 90_000,
          });
          const afterPublication = await readOwnedBook(control!.author, control!.authorAccountId, control!.catalogueId);
          if (
            !afterPublication.item.publicationId ||
            afterPublication.item.publicationId === previousOwner.item.publicationId
          )
            throw new Error('Point review did not return a new current Book release');
          const selected: JourneyPost = {
            ...control!.chapter,
            revisionId: pointRevision!.revisionId,
            sha256: pointRevision!.sha256,
            body: pointRevision!.body,
          };
          const exact = await assertPublishedBody(
            control!.anonymous,
            control!.catalogueId,
            afterPublication.item.publicationId,
            pointOccurrenceId!,
            selected,
          );
          const direct = await control!.anonymous.posts({ id: selected.postId }).get();
          expect(direct.status).toBe(404);
          currentReleaseRevisionId = afterPublication.item.publicationId;
          return {
            value: currentReleaseRevisionId,
            observation:
              pointOperands +
              ' exactRevision=' +
              selected.revisionId +
              ' sha256=' +
              exact.document?.sha256 +
              ' permissionIssuedBeforePublication=true directPost=' +
              direct.status +
              ' oldRelease=' +
              previousOwner.item.publicationId +
              ' newRelease=' +
              currentReleaseRevisionId,
          };
        },
        () => pageObservation(ownerPage),
      );
      if (!pointPublication)
        journal.unreached(
          'exact source consent and selected point publication readback',
          'The mounted point review did not acknowledge the exact selected revision',
        );
    } else {
      journal.unreached(
        'exact source consent and selected point publication readback',
        'The later source revision or its exact draft occurrence was unavailable',
      );
    }

    await ownerPage.close();
    const discoveryPath = subjectViewHref({ id: control.subjectId, label: control.subjectTitle }, 'en', 'overview');
    const memberJourney = await hostedSignIn('bob', discoveryPath);
    const memberPage = pageFrom(memberJourney);
    await memberPage.setViewportSize({ width: 1280, height: 900 });
    const discovery = await journal.run(
      'member opens the control through current Book subject discovery',
      async () => {
        const { index } = await findCurrentCatalogue(
          control!.member,
          control!.subjectId,
          control!.catalogueId,
          currentReleaseRevisionId!,
        );
        // Auth may have rendered the overview before native Subject discovery settled.
        await memberPage.goto(new URL(discoveryPath, stack.web).href, { waitUntil: 'domcontentloaded' });
        await hydrate(memberPage);
        const read = await bookReadAction(memberPage, control.subjectId, 'en');
        await read.click();
        await memberPage.getByRole('heading', { name: control.chapterTitle, exact: true }).waitFor({
          state: 'visible',
        });
        await memberPage.getByText(documentText(control!.chapter.body), { exact: true }).waitFor({ state: 'visible' });
        exactReaderHref = memberPage.url();
        return { value: exactReaderHref, observation: `discovery-index=${index + 1} exact-url=${exactReaderHref}` };
      },
      async () => {
        const [browser, native] = await Promise.all([
          pageObservation(memberPage),
          observeBookDiscovery(control!, currentReleaseRevisionId ?? control!.publicationRevisionId),
        ]);
        return `${browser}; exact discovery readiness=${native}`;
      },
    );

    if (discovery && occurrence) {
      await journal.run(
        'member saves and resumes the exact hosted chapter through the Library checkpoint',
        async () => {
          const visibleBlock = memberPage
            .locator('article.book-reading-display [data-block-id]')
            .filter({ visible: true })
            .first();
          const visibleBlockId = await visibleBlock.getAttribute('data-block-id');
          if (!visibleBlockId) throw new Error('The mounted chapter has no visible stable document block');
          await memberPage.locator('[data-slot="checkpoint-panel"] > summary').press('Enter');
          await memberPage.getByRole('button', { name: 'Save position', exact: true }).click();
          await memberPage.getByText('Reading position saved.', { exact: true }).waitFor({ state: 'visible' });
          const checkpoint = await control!.member.libraryHostedReading.metadata.get({
            query: { subjectId: control!.subjectId },
          });
          if (checkpoint.status !== 200 || checkpoint.error || !checkpoint.data)
            throw new Error(`Generated member checkpoint readback returned ${checkpoint.status}`);
          const saved = checkpoint.data as {
            state: string;
            subjectId: string;
            address: {
              catalogueId: string;
              publicationRevisionId: string;
              occurrenceId: string;
              targetPostId: string;
              targetRevisionId: string;
              targetSha256: string;
              documentPosition: { blockId: string; offset: number } | null;
            };
          };
          expect(saved).toMatchObject({
            state: 'saved',
            subjectId: control!.subjectId,
            address: {
              catalogueId: control!.catalogueId,
              publicationRevisionId: currentReleaseRevisionId,
              occurrenceId: control!.occurrenceId,
              targetPostId: control!.chapter.postId,
              targetRevisionId: control!.chapter.revisionId,
              targetSha256: control!.chapter.sha256,
              documentPosition: { blockId: visibleBlockId, offset: 0 },
            },
          });
          await memberPage.reload({ waitUntil: 'domcontentloaded' });
          await hydrate(memberPage);
          await memberPage.locator('[data-slot="checkpoint-panel"] > summary').press('Enter');
          await memberPage
            .getByRole('region', { name: 'Reading checkpoint', exact: true })
            .getByRole('link', { name: 'Continue reading', exact: true })
            .click();
          await memberPage.waitForURL((url) => url.searchParams.get('occurrence') === control!.occurrenceId);
          await memberPage.getByRole('heading', { name: control.chapterTitle, exact: true }).waitFor({
            state: 'visible',
          });
          exactReaderHref = memberPage.url();
          return {
            value: saved,
            observation: `state=${saved.state} subject=${saved.subjectId} occurrence=${saved.address.occurrenceId} block=${saved.address.documentPosition?.blockId} resumed=${exactReaderHref}`,
          };
        },
        () => observeCheckpointFailure(memberPage, control),
      );
    } else {
      journal.unreached(
        'member save and continue checkpoint',
        'Control occurrence or visible discovery reader did not open',
      );
    }

    await memberPage.close();

    if (discovery && exactReaderHref) {
      await journal.run('anonymous direct exact-reader address returns the selected control body', async () => {
        const { anonymous, catalogueId, occurrenceId, chapter } = control!;
        const release = new URL(exactReaderHref!).searchParams.get('release');
        if (!release) throw new Error('The exact reader address omitted its publication revision');
        expect(release).toBe(currentReleaseRevisionId);
        const metadata = await anonymous
          .hostedCatalogues({ id: catalogueId })
          .occurrences({ occurrenceId })
          .metadata.get({
            query: {
              kind: 'publication',
              revisionId: release,
              targetPostId: chapter.postId,
              targetRevisionId: chapter.revisionId,
              targetSha256: chapter.sha256,
            },
            fetch: { redirect: 'manual' },
          });
        expect(metadata.status).toBe(200);
        expect(metadata.data).toMatchObject({
          catalogueId,
          revisionId: release,
          kind: 'publication',
          occurrence: {
            occurrenceId,
            availability: 'available',
            target: { postId: chapter.postId, revisionId: chapter.revisionId, sha256: chapter.sha256 },
          },
        });
        const url = await readAnonymousChapter(exactReaderHref!, control);
        return {
          value: url,
          observation: `status=mounted visible-body=true exact-url=${url} metadata=${metadata.status}`,
        };
      });

      const movePage = await ownerJourney.context.newPage();
      movePage.setDefaultTimeout(30_000);
      await movePage.setViewportSize(ownerViewport);
      await journal.run(
        'move the control placement after publication through Book Studio',
        async () => {
          await openBookStudio(movePage, control!.catalogueId);
          await addPartInStudio(movePage, partTitle);
          await movePlacementUnderPart(movePage, control.chapterTitle, partTitle);
          const { part, moved } = await readMovedPlacement(
            control!.author,
            control!.catalogueId,
            control!.occurrenceId,
            partTitle,
            'under',
          );
          return {
            value: moved,
            observation: `occurrence=${moved.occurrenceId} parent=${moved.parentId} part=${part.occurrenceId}`,
          };
        },
        async () => {
          const [browser, outline] = await Promise.all([
            pageObservation(movePage),
            readStructure(control.author, control.catalogueId, AbortSignal.timeout(1_200)).catch(() => null),
          ]);
          const part = outline?.items.find((item) => item.kind === 'part' && item.title === partTitle);
          const chapter = outline?.items.find((item) => item.occurrenceId === control.occurrenceId);
          const move = { read: outline !== null, part: part?.occurrenceId, chapterParent: chapter?.parentId };
          return `${browser}; exact move readback=${JSON.stringify(move)}`;
        },
      );
      await movePage.close();

      await journal.run('the emitted old reader URL still serves its exact release after a later move', async () => {
        await readAnonymousChapter(exactReaderHref!, control);
        const exact = await assertPublishedBody(
          control!.anonymous,
          control!.catalogueId,
          currentReleaseRevisionId!,
          control!.occurrenceId,
          control!.chapter,
        );
        return {
          value: exact,
          observation: `old-url=${exactReaderHref} historical-occurrence=${control!.occurrenceId} sha256=${exact.document?.sha256}`,
        };
      });

      const withdrawalPage = await ownerJourney.context.newPage();
      withdrawalPage.setDefaultTimeout(30_000);
      await withdrawalPage.setViewportSize(ownerViewport);
      await journal.run(
        'withdraw the control through Studio and preserve its old exact release',
        async () => {
          await openBookStudio(withdrawalPage, control!.catalogueId);
          const before = await readOwnedBook(control!.author, control!.authorAccountId, control!.catalogueId);
          expect(before.item.publicationId).toBe(currentReleaseRevisionId);
          const disclosure = withdrawalPage.getByRole('button', { name: 'Prepare and publish', exact: true });
          if ((await disclosure.getAttribute('aria-expanded')) !== 'true') await disclosure.click();
          const publication = withdrawalPage.getByRole('region', { name: 'Publication', exact: true });
          await publication.getByRole('button', { name: 'Withdraw current chapter release…', exact: true }).click();
          await publication
            .getByRole('heading', { name: 'Withdraw current chapter release', exact: true })
            .waitFor({ state: 'visible' });
          await publication.locator('summary').filter({ hasText: 'Current release' }).click();
          await publication.locator('summary').filter({ hasText: 'Structure version' }).click();
          await publication.getByText(`Current release: ${currentReleaseRevisionId}`, { exact: true }).waitFor({
            state: 'visible',
          });
          await publication
            .getByText(`Structure revision: ${before.item.headRevisionId}`, { exact: true })
            .waitFor({ state: 'visible' });
          const withdraw = publication.getByRole('button', { name: 'Withdraw chapter release', exact: true });
          expect(await withdraw.isEnabled()).toBe(false);
          await publication
            .getByRole('checkbox', {
              name: 'I want to withdraw this exact current release from discovery.',
              exact: true,
            })
            .click();
          await withdraw.click();
          await withdrawalPage.getByText('Chapter release withdrawn. The opening keeps its current visibility.', { exact: true }).waitFor({
            state: 'visible',
            timeout: 90_000,
          });
          const [current, owner, draft, direct] = await Promise.all([
            control!.anonymous.subjects({ id: control!.subjectId }).hostedCatalogues.get({ query: { limit: '20' } }),
            readOwnedBook(control!.author, control!.authorAccountId, control!.catalogueId),
            readNativePost(control!.author, control!.chapter.postId),
            control!.anonymous.posts({ id: control!.chapter.postId }).get(),
          ]);
          if (current.status !== 200 || current.error || !current.data)
            throw new Error(`Generated post-withdrawal control discovery returned ${current.status}`);
          const discoveryPage = current.data as { items: { catalogueId: string }[]; nextCursor: string | null };
          expect(discoveryPage.items.some((item) => item.catalogueId === control!.catalogueId)).toBe(false);
          expect(discoveryPage.nextCursor).toBeNull();
          expect(owner.item.publicationId).toBeTruthy();
          expect(owner.item.publicationId).not.toBe(currentReleaseRevisionId);
          expect(owner.item.headRevisionId).toBe(before.item.headRevisionId);
          const retained = pointRevision ?? control!.chapter;
          expect(draft).toMatchObject({ revisionId: retained.revisionId, sha256: retained.sha256 });
          expect(serializeDocument(draft.body)).toBe(serializeDocument(retained.body));
          expect(direct.status).toBe(404);
          const historical = await assertPublishedBody(
            control!.anonymous,
            control!.catalogueId,
            currentReleaseRevisionId!,
            control!.occurrenceId,
            control!.chapter,
          );
          await withdrawalPage.close();
          await readAnonymousChapter(exactReaderHref!, control);
          return {
            value: true,
            observation: `current-discovery=${discoveryPage.items.length} historical-occurrence=${control!.occurrenceId} sha256=${historical.document?.sha256} old-url=${exactReaderHref}`,
          };
        },
        () =>
          withdrawalPage.isClosed()
            ? Promise.resolve('Studio withdrawal and native readback completed')
            : pageObservation(withdrawalPage),
      );
      if (!withdrawalPage.isClosed()) await withdrawalPage.close();
    } else {
      for (const label of [
        'anonymous direct exact-reader address after a later move',
        'move the control placement after publication through Book Studio',
        'old reader link after a later move',
        'withdrawal of the prepublished control through Studio',
      ])
        journal.unreached(label, 'Member discovery did not establish the exact control reader link');
    }

    await journal.finish('PREPUBLISHED READER CONTROL (separate from private-draft outcome)');
  },
  lifecycle,
);
