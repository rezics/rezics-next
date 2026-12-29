import { expect } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromPlainText } from '@rezics/document';
import type { Locator, Page } from 'playwright';
import { expect as browserExpect } from 'playwright/test';
import { newId, routeOf } from '../../../../services/kernel/src/route/route.ts';
import { threadLocation } from '../../src/threads/thread-href';
import { prepareNativeAuthMessages, startAuthStack } from './auth-stack.ts';
import { nativeTest } from './lifecycle.ts';
import { createNativeDiscussionFixture, type NativeDiscussionFixture } from './native-discussion-fixture.ts';
import { waitForRealmMembership } from './native-realms-spaces-fixture.ts';
import { startNativeWebStack, type NativeKernelRequest, type NativeWebStack } from './stack.ts';

const timeout = 900_000;
const signedReplyEntry = '[data-slot="thread-reply-entry"][aria-controls="reply"]';
let stack: NativeWebStack | undefined;
let auth: Awaited<ReturnType<typeof startAuthStack>> | undefined;

async function responseJson<T>(response: Response, status = 200): Promise<T> {
  const body = await response
    .clone()
    .json()
    .catch(async () => await response.text());
  expect(response.status, JSON.stringify(body)).toBe(status);
  return body as T;
}

function accountReadCount(requests: readonly NativeKernelRequest[]): number {
  return requests.filter((request) => new URL(request.url, 'http://kernel.test').pathname === '/v1/accounts').length;
}

const discussionPath = (id: string) => `/v1/publication-places/${id}/threads`;

function expectGuestDiscussionPage(requests: readonly NativeKernelRequest[], realmId: string, cursor: string | null) {
  // A correct final row can conceal a second read of the previous window. Keep opaque cursors out of failures.
  const pages = requests.flatMap((request) => {
    const url = new URL(request.url, 'http://kernel.test');
    if (url.pathname !== discussionPath(realmId)) return [];
    const cursors = url.searchParams.getAll('cursor');
    return [
      {
        selected: cursor === null ? cursors.length === 0 : cursors.length === 1 && cursors[0] === cursor,
        guest: !request.authorization && !request.fixtureRequest,
        status: request.responseStatus,
      },
    ];
  });
  expect({ pages, authorBatches: accountReadCount(requests) }).toEqual({
    pages: [{ selected: true, guest: true, status: 200 }],
    authorBatches: 1,
  });
}

// Thread detail includes authors in the reading page, with at most one read per credential mode.
function expectReadingPage(requests: readonly NativeKernelRequest[], id: string, signedIn: boolean) {
  const reads = requests.filter(
    (request) => new URL(request.url, 'http://kernel.test').pathname === `/v1/threads/${id}/reading-page`,
  );
  expect(reads.filter((request) => Boolean(request.authorization) === signedIn)).toHaveLength(1);
  expect(reads.length).toBeLessThanOrEqual(signedIn ? 2 : 1);
  expect(reads.every((request) => request.responseStatus === 200)).toBe(true);
  expect(accountReadCount(requests)).toBe(0);
  return reads.length;
}

async function requestsNow(): Promise<readonly NativeKernelRequest[]> {
  await stack!.syncKernelRequests();
  return stack!.kernelRequests();
}

function threadIdsOnPage(page: Page): Promise<string[]> {
  return page
    .getByRole('region', { name: 'All discussions', exact: true })
    .locator('a[data-content-item-link][href*="/threads/"]')
    .evaluateAll((links) =>
      links
        .map((link) => new URL((link as HTMLAnchorElement).href).pathname.match(/\/threads\/([0-9a-f-]{36})/i)?.[1])
        .filter((id): id is string => Boolean(id)),
    );
}

async function hydrate(page: Page): Promise<void> {
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
}

async function submitWithKeyboard(page: Page, button: Locator): Promise<void> {
  await button.waitFor({ state: 'visible' });
  await browserExpect(button).toBeEnabled();
  await button.focus();
  await page.keyboard.press('Enter');
}

async function openPostPanel(post: Locator, name: 'Post details' | 'Discussion controls') {
  const page = post.page();
  await post.getByRole('button', { name: /^More actions: / }).click();
  await page.getByRole('menuitem', { name, exact: true }).click();
  const panel = page.getByRole('dialog', { name, exact: true });
  await browserExpect(panel).toBeVisible();
  return panel;
}

function threadCreates(requests: readonly NativeKernelRequest[]) {
  return requests.filter(({ method, url }) => method === 'POST' && url.split('?', 1)[0] === '/v1/threads');
}

async function publishedOpening(offset: number, threadId: string, authorId: string, placeId: string, title: string) {
  const writes = threadCreates((await requestsNow()).slice(offset));
  expect(writes).toHaveLength(1);
  const [write] = writes;
  expect(write?.url).toBe('/v1/threads');
  expect(write?.fixtureRequest).toBe(false);
  expect(write?.responseStatus).toBe(201);
  expect(write?.access?.actorId).toBe(authorId);
  const opening = write?.threadCreation;
  expect(opening).toMatchObject({ id: threadId, authorId, placeId, title, location: `/v1/threads/${threadId}` });
  if (!opening?.postId || !opening.revisionId) throw new Error('Missing published opening revision');
  return { id: opening.postId, revisionId: opening.revisionId, authorId };
}

async function guestReplyLink(scope: Page | Locator, name: string, returnTo: string) {
  const trigger = scope.getByRole('button', { name, exact: true });
  const page = trigger.page();
  await trigger.press('Enter');
  const dialog = page.getByRole('dialog', { name, exact: true });
  const login = dialog.getByRole('link', { name: 'Sign in', exact: true });
  const url = new URL((await login.getAttribute('href'))!, page.url());
  expect(url.origin).toBe(new URL(page.url()).origin);
  expect(url.pathname).toBe('/auth/sign-in');
  expect(url.searchParams.getAll('return_to')).toEqual([returnTo]);
  await page.keyboard.press('Escape');
  await browserExpect(trigger).toBeFocused();
  await browserExpect(page.getByRole('textbox', { name: 'Reply', exact: true })).toHaveCount(0);
  return url.href;
}

async function selectPassage(frame: Locator, text: string) {
  const paragraph = frame.locator('[data-slot="document-body"] p').filter({ hasText: text });
  await paragraph.click();
  // Select only the passage, with both ends in the rendered text node.
  await paragraph.evaluate((element, text) => {
    const node = element.firstChild;
    if (!(node instanceof Text)) throw new Error('Expected plain text in the opening paragraph');
    const start = node.data.indexOf(text);
    if (start < 0) throw new Error('Opening passage missing');
    element.ownerDocument.getSelection()!.setBaseAndExtent(node, start, node, start + text.length);
  }, text);
  await browserExpect(
    frame.getByRole('button', { name: 'Copy selection with revision link', exact: true }),
  ).toBeVisible();
  return frame.getByRole('button', { name: 'Quote in reply', exact: true });
}

async function sendReply(composer: Locator, threadId: string, offset: number) {
  const page = composer.page();
  const writes = async () =>
    (await requestsNow())
      .slice(offset)
      .filter(
        ({ fixtureRequest, method, url }) =>
          !fixtureRequest && method === 'POST' && /^\/v1\/threads\/[^/]+\/posts$/.test(url),
      )
      .map(({ url, responseStatus, authorization }) => ({
        url,
        status: responseStatus,
        authenticated: !!authorization,
      }));
  expect(await writes()).toEqual([]);
  await submitWithKeyboard(page, composer.getByRole('button', { name: 'Send', exact: true }));
  const receipt = page.getByRole('link', { name: 'View the reply you just posted', exact: true });
  await receipt.waitFor({ state: 'visible' });
  const target = new URL((await receipt.getAttribute('href'))!, page.url());
  const postId = target.searchParams.get('post')!;
  expect(postId).toMatch(/^[0-9a-f-]{36}$/i);
  const thread = new URL(page.url());
  expect(target.origin).toBe(thread.origin);
  expect(target.pathname).toBe(thread.pathname);
  expect(target.searchParams.get('placeReturn')).toBe(thread.searchParams.get('placeReturn'));
  expect(target.hash).toBe(`#post-${postId}`);
  expect(await writes()).toEqual([{ url: `/v1/threads/${threadId}/posts`, status: 201, authenticated: true }]);
  return postId;
}

async function waitFor<T>(
  read: () => Promise<T>,
  isReady: (value: T) => boolean,
  label: string,
  timeoutMs = 30_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let latest: T | undefined;
  do {
    latest = await read();
    if (isReady(latest)) return latest;
    await Bun.sleep(250);
  } while (Date.now() < deadline);
  throw new Error(`Timed out waiting for ${label}: ${JSON.stringify(latest)}`);
}

function withoutRequestId(body: unknown): unknown {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
  const normalized = { ...(body as Record<string, unknown>) };
  delete normalized.request_id;
  delete normalized.requestId;
  return normalized;
}

function documentText(value: unknown): string {
  const pending: unknown[] = [value];
  const text: string[] = [];
  while (pending.length) {
    const node = pending.pop();
    if (!node || typeof node !== 'object') continue;
    const record = node as Record<string, unknown>;
    if (typeof record.text === 'string') text.push(record.text);
    if (record.doc && typeof record.doc === 'object') pending.push(record.doc);
    const children = record.content;
    if (Array.isArray(children)) pending.push(...children.reverse());
  }
  return text.join('');
}

nativeTest('a second signed-in browser resumes and clears the exact private discussion position', timeout, async () => {
  await prepareNativeAuthMessages();
  const positionStack = await startNativeWebStack({ observePersonalAccess: true });
  const positionAuth = await startAuthStack(positionStack, { preparedMessages: true, useHeadlessShell: true });
  const replyText = 'A reply to continue reading on another device';
  const send = (path: string, value: object) =>
    positionStack.kernel(
      path,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'idempotency-key': JSON.stringify(crypto.randomUUID()),
        },
        body: JSON.stringify({ licence: 'CC-BY-4.0', subjectIds: [], ...value }),
      },
      'alice',
    );
  const { accountId } = await positionStack.authPersona('alice');
  const { thread } = await responseJson<{ thread: { id: string; title: string; firstPost: { id: string } } }>(
    await send('/v1/threads', {
      placeId: PAGE_GLOBAL_CONTEXT,
      title: 'Resume a discussion',
      body: fromPlainText('Opening a discussion'),
      visibility: 'published',
    }),
    201,
  );
  const { post } = await responseJson<{ post: { id: string } }>(
    await send(`/v1/threads/${thread.id}/posts`, { body: fromPlainText(replyText) }),
    201,
  );
  const returnTo = threadLocation('en', thread);
  const api = `/v1/threads/${thread.id}/reading-position`;
  const resumeHref = threadLocation('en', thread, undefined, post.id);
  const changePosition = async (button: Locator, confirmed: Locator) => {
    await browserExpect(button).toBeEnabled();
    await positionStack.syncKernelRequests();
    const offset = positionStack.kernelRequests().length;
    await button.click();
    await confirmed.waitFor({ state: 'visible' });
    await positionStack.syncKernelRequests();
    const positionRequests = positionStack
      .kernelRequests()
      .slice(offset)
      .filter(({ fixtureRequest, url }) => !fixtureRequest && url.endsWith('/reading-position'))
      .map(({ method, url, responseStatus, access }) => [method, url, responseStatus, access?.actorId]);
    expect(positionRequests).toEqual([
      ['PUT', api, 204, accountId],
      ['GET', api, 200, accountId],
    ]);
  };
  const firstSession = await positionAuth.signIn('alice', { returnTo });
  expect((await firstSession.response()).status()).toBe(200);
  const firstVisit = firstSession.context.pages().at(-1)!;
  try {
    await firstVisit.waitForURL((url) => url.pathname === returnTo);
    const reply = firstVisit.locator(`#post-${post.id}`);
    await reply.getByText(replyText, { exact: true }).waitFor();
    await firstVisit.locator(signedReplyEntry).waitFor({ state: 'visible' });
    const details = await openPostPanel(reply, 'Post details');
    await changePosition(
      details.getByRole('button', { name: 'Save reading position', exact: true }),
      details.getByRole('button', { name: 'Reading position saved', exact: true }),
    );
    await browserExpect(details.getByRole('status').filter({ hasText: 'Reading position saved' })).toHaveText(
      'Reading position saved',
    );
    await firstVisit.keyboard.press('Escape');
    await browserExpect(details).toBeHidden();
    await browserExpect(reply.locator('[data-slot="saved-reading-position"]')).toHaveText('Reading position saved');
    expect(await responseJson(await positionStack.kernel(api, undefined, 'alice'))).toEqual({
      state: 'saved',
      postId: post.id,
    });
    expect(await responseJson(await positionStack.kernel(api, undefined, 'bob'))).toEqual({ state: 'none' });
  } catch (cause) {
    await positionStack.syncKernelRequests();
    const requests = positionStack.kernelRequests().flatMap(({ method, url, responseStatus, authorization }) => {
      const path = new URL(url, positionStack.web).pathname;
      return path.startsWith(`/v1/threads/${thread.id}`)
        ? [{ method, path, responseStatus, authenticated: !!authorization }]
        : [];
    });
    throw new Error(
      `Discussion position was not saved at ${new URL(firstVisit.url()).pathname}: ${JSON.stringify(requests.slice(-12))}`,
      { cause },
    );
  }

  const secondDevice = await positionAuth.newContext('alice');
  try {
    const secondSession = await positionAuth.signIn('alice', { context: secondDevice, returnTo });
    expect((await secondSession.response()).status()).toBe(200);
    expect(secondSession.url).toBe(new URL(returnTo, positionStack.web).href);
    const secondVisit = secondSession.context.pages().at(-1)!;
    const resume = secondVisit.getByRole('link', { name: 'Resume reading', exact: true });
    await browserExpect(resume).toHaveAttribute('href', resumeHref);
    await resume.press('Enter');
    await secondVisit.waitForURL(new URL(resumeHref, positionStack.web).href);
    const resumedReply = secondVisit.locator(`#post-${post.id}`);
    await resumedReply.getByText(replyText, { exact: true }).waitFor();
    await browserExpect(resumedReply).toBeFocused();
    const marker = resumedReply.locator('[data-slot="saved-reading-position"]');
    await browserExpect(marker).toHaveText('Reading position saved');
    const controls = await openPostPanel(secondVisit.locator(`#post-${thread.firstPost.id}`), 'Discussion controls');
    await changePosition(
      controls.getByRole('button', { name: 'Clear reading position', exact: true }),
      controls.getByRole('status').filter({ hasText: 'Reading position cleared' }),
    );
    await secondVisit.keyboard.press('Escape');
    await browserExpect(controls).toBeHidden();
    await browserExpect(marker).toHaveCount(0);
    await browserExpect(resume).toHaveCount(0);
    expect(await responseJson(await positionStack.kernel(api, undefined, 'alice'))).toEqual({ state: 'none' });
  } finally {
    await secondDevice.close();
  }
});

async function verifyReviewPublication(stack: NativeWebStack, alicePage: Page, fixture: NativeDiscussionFixture) {
  // Admission sees a live review on a fresh visit. An already admitted editor can lose the race.
  const reviewUrl = `${stack.web}/en/subjects/${fixture.reviewSubjectId}/publish/${fixture.publicRealmId}/review`;
  const reviewTitle = 'Alice native review';
  const publishReview = (page: Page) => page.getByRole('button', { name: 'Publish review', exact: true });
  const reviewBody = (page: Page) => page.getByRole('textbox', { name: 'Your review', exact: true });
  const fillReview = async (page: Page, title: string, body: string) => {
    await page.getByRole('textbox', { name: 'Title', exact: true }).fill(title);
    await reviewBody(page).fill(body);
    await browserExpect(reviewBody(page)).toHaveText(body);
    await browserExpect(publishReview(page)).toBeEnabled();
  };
  const reviewReads = (requests: readonly NativeKernelRequest[]) =>
    requests.flatMap((request) => {
      const url = new URL(request.url, reviewUrl);
      if (
        request.method !== 'GET' ||
        !(
          url.pathname === `/v1/subjects/${fixture.reviewSubjectId}` ||
          /^\/v1\/(subjects|accounts)\/[^/]+\/threads$/.test(url.pathname)
        )
      )
        return [];
      url.searchParams.sort();
      return [
        [url.pathname + url.search, request.responseStatus, request.access?.actorId ?? null, !!request.authorization],
      ];
    });
  const publicWork = [`/v1/subjects/${fixture.reviewSubjectId}`, 200, null, false];
  const expectReviewAdmission = (requests: readonly NativeKernelRequest[]) => {
    const reads = reviewReads(requests);
    expect(reads).toHaveLength(3);
    expect(reads).toContainEqual([
      `/v1/subjects/${fixture.reviewSubjectId}/threads?kind=review&limit=1&place=${fixture.publicRealmId}`,
      200,
      fixture.aliceId,
      true,
    ]);
    expect(reads).toContainEqual([
      `/v1/accounts/${fixture.aliceId}/threads?kind=review&limit=1&reviewPlaceId=${fixture.publicRealmId}&reviewSubjectId=${fixture.reviewSubjectId}`,
      200,
      fixture.aliceId,
      true,
    ]);
    expect(reads).toContainEqual(publicWork);
    expect(threadCreates(requests)).toHaveLength(0);
  };
  const competing = await alicePage.context().newPage();
  try {
    const competingStart = (await requestsNow()).length;
    await competing.goto(reviewUrl, { waitUntil: 'domcontentloaded' });
    await hydrate(competing);
    const duplicateTitle = (target: number) => `Duplicate native review ${target}`;
    const duplicateBody = (target: number) => `Duplicate body with ${target} unrelated subjects`;
    await fillReview(competing, duplicateTitle(1), duplicateBody(1));
    expectReviewAdmission((await requestsNow()).slice(competingStart));

    const winnerStart = (await requestsNow()).length;
    await alicePage.goto(reviewUrl, { waitUntil: 'domcontentloaded' });
    await hydrate(alicePage);
    await fillReview(alicePage, reviewTitle, 'Alice review body');
    const returnTo = (await alicePage.locator('[data-slot="thread-create-return"]').getAttribute('href'))!;
    const subjectReturn = new URL(returnTo, stack.web);
    expect(subjectReturn.origin).toBe(new URL(stack.web).origin);
    expect(subjectReturn.pathname.split('/').slice(1, 4)).toEqual(['en', 'subjects', fixture.reviewSubjectId]);
    expect(subjectReturn.pathname.endsWith('/reviews')).toBe(true);
    expect(subjectReturn.searchParams.get('realm')).toBe(fixture.publicRealmId);
    expect(subjectReturn.hash).toBe('#subject-community-reviews');
    const beforePublish = await requestsNow();
    expectReviewAdmission(beforePublish.slice(winnerStart));
    await submitWithKeyboard(alicePage, publishReview(alicePage));
    await alicePage.waitForURL((url) => /^\/en\/threads\/[0-9a-f-]{36}\//i.test(url.pathname));
    const reviewId = new URL(alicePage.url()).pathname.split('/')[3]!;
    const returnQuery = `?subjectReturn=${encodeURIComponent(returnTo)}`;
    const reviewHref = threadLocation('en', { id: reviewId, title: reviewTitle }) + returnQuery;
    expect(alicePage.url()).toBe(new URL(reviewHref, stack.web).href);
    const opening = await publishedOpening(
      beforePublish.length,
      reviewId,
      fixture.aliceId,
      fixture.publicRealmId,
      reviewTitle,
    );
    const review = await responseJson<{ thread: unknown }>(await stack.kernel(`/v1/threads/${reviewId}`));
    expect(review.thread).toMatchObject({
      id: reviewId,
      authorId: fixture.aliceId,
      kind: 'review',
      title: reviewTitle,
      visibility: 'published',
      placeId: fixture.publicRealmId,
      subjectIds: [fixture.reviewSubjectId],
      firstPost: opening,
    });
    await hydrate(alicePage);
    await browserExpect(alicePage.locator('[data-content-item-link="thread-subject-return"]')).toHaveAttribute(
      'href',
      returnTo,
    );
    await alicePage
      .locator(`#post-${opening.id} [data-slot="post-reading-body"]`)
      .getByText('Alice review body', { exact: true })
      .waitFor();

    // The anonymous opening can appear before the signed reader finishes loading the same work.
    await alicePage.locator(signedReplyEntry).waitFor({ state: 'visible' });

    let unrelated = 0;
    let reviewOperationRequestCount: number | undefined;
    const growthKeys = new Set<string>();
    const submittedKeys = new Set<string>();
    const linkName = { name: 'Open your existing review', exact: true };
    const conflictAlert = competing
      .getByRole('alert')
      .filter({ hasText: 'This draft wasn’t published. You already have a review here.' });
    for (const target of [1, 8, 64]) {
      const growthStart = (await requestsNow()).length;
      await fixture.createUnrelatedSubjects(target - unrelated);
      const afterGrowth = await requestsNow();
      if (target === 1) {
        const publication = afterGrowth.slice(beforePublish.length);
        const pages = expectReadingPage(publication, reviewId, true);
        expect(reviewReads(publication)).toEqual(Array.from({ length: pages }, () => publicWork));
      }
      const growth = afterGrowth
        .slice(growthStart)
        .filter(({ fixtureRequest, method, url }) => fixtureRequest && method === 'POST' && url === '/v1/subjects');
      expect(growth).toHaveLength(target - unrelated);
      for (const { responseStatus, access, idempotencyKey } of growth) {
        expect(responseStatus).toBe(201);
        expect(access?.actorId).toBe(fixture.aliceId);
        if (!idempotencyKey) throw new Error('Missing unrelated Subject creation key');
        growthKeys.add(idempotencyKey);
      }
      expect(growthKeys.size).toBe(target);
      unrelated = growthKeys.size;

      const requestsBefore = afterGrowth.length;
      await alicePage.goto(reviewUrl, { waitUntil: 'domcontentloaded' });
      await hydrate(alicePage);
      await browserExpect(alicePage.getByText('You already reviewed this work here.', { exact: true })).toBeVisible();
      await browserExpect(alicePage.getByRole('heading', { name: reviewTitle, exact: true })).toBeVisible();
      const knownReview = alicePage.getByRole('link', linkName);
      await browserExpect(knownReview).toBeVisible();
      await browserExpect(knownReview).toHaveAttribute('href', reviewHref);
      await browserExpect(reviewBody(alicePage)).toHaveCount(0);
      await browserExpect(publishReview(alicePage)).toHaveCount(0);

      if (target !== 1) await fillReview(competing, duplicateTitle(target), duplicateBody(target));
      const beforeSubmit = (await requestsNow()).length;
      await submitWithKeyboard(competing, publishReview(competing));
      await browserExpect(conflictAlert).toBeVisible();
      const existingReview = conflictAlert.getByRole('link', linkName);
      await browserExpect(existingReview).toBeVisible();
      await browserExpect(existingReview).toHaveAttribute('href', `/en/threads/${reviewId}${returnQuery}`);
      await browserExpect(existingReview).toHaveAttribute('target', '_blank');
      await browserExpect(reviewBody(competing)).toHaveText(duplicateBody(target));
      const operationRequests = (await requestsNow()).slice(requestsBefore);
      const split = beforeSubmit - requestsBefore;
      expectReviewAdmission(operationRequests.slice(0, split));
      const command = operationRequests.slice(split);
      expect(reviewReads(command)).toEqual([]);
      const createRequests = threadCreates(command);
      expect(createRequests).toHaveLength(1);
      const create = createRequests[0]!;
      expect(create.url).toBe('/v1/threads');
      expect(create.fixtureRequest).toBe(false);
      expect(create.access?.actorId).toBe(fixture.aliceId);
      expect(create.failure?.status).toBe(409);
      const conflict = JSON.parse(create.failure!.body) as { code: string; existingThreadId?: string };
      expect(conflict.code).toBe('conflict');
      expect(conflict.existingThreadId).toBe(reviewId);
      if (!create.idempotencyKey) throw new Error('Missing review submission key');
      expect(submittedKeys.has(create.idempotencyKey)).toBe(false);
      submittedKeys.add(create.idempotencyKey);
      reviewOperationRequestCount ??= operationRequests.length;
      expect(operationRequests).toHaveLength(reviewOperationRequestCount);
      console.info(
        `native-discussion-review-growth: unrelated-subjects=${unrelated} kernel-requests=${operationRequests.length} POST-/v1/threads=1 admission-reads=1 own-review-reads=1 conflict-scans=0`,
      );
      await conflictAlert.getByRole('button', { name: 'Close and return to editor', exact: true }).click();
      await browserExpect(conflictAlert).toHaveCount(0);
    }

    // Keep the original missing-extension fixture separate from the native conflicts above.
    // A producer conflict without the optional extension remains a generic conflict and cannot invent a link.
    await stack.injectKernelFailureOnce({
      method: 'POST',
      path: '/v1/threads',
      status: 409,
      body: JSON.stringify({
        type: 'https://rezics.com/problems/conflict',
        title: 'Conflict',
        status: 409,
        code: 'conflict',
        request_id: crypto.randomUUID(),
        retryable: false,
        effect_status: 'not_applied',
        detail: 'Injected conflict without the optional existingThreadId extension.',
      }),
    });
    await fillReview(competing, 'Review conflict without extension', 'No extension must not invent an id');
    const missingExtensionStart = (await requestsNow()).length;
    await submitWithKeyboard(competing, publishReview(competing));
    const noExtensionAlert = competing.getByRole('alert').filter({ hasText: 'This post cannot be changed right now.' });
    await browserExpect(noExtensionAlert).toBeVisible();
    await browserExpect(noExtensionAlert.getByRole('link')).toHaveCount(0);
    await browserExpect(competing.getByRole('link', linkName)).toHaveCount(0);
    const missingExtensionRequests = (await requestsNow()).slice(missingExtensionStart);
    expect(reviewReads(missingExtensionRequests)).toEqual([]);
    const missingExtensionWrites = threadCreates(missingExtensionRequests);
    expect(missingExtensionWrites).toHaveLength(1);
    expect(missingExtensionWrites[0]!.failure?.status).toBe(409);
    expect(JSON.parse(missingExtensionWrites[0]!.failure!.body)).not.toHaveProperty('existingThreadId');
  } finally {
    await competing.close();
  }
}

nativeTest(
  'native public and protected discussion journeys use real sessions, bounded native pages, and current access',
  timeout,
  async () => {
    stack = await startNativeWebStack({ observePersonalAccess: true, observeThreadCreation: true });
    auth = await startAuthStack(stack, { privacyContactUrl: 'mailto:privacy@example.test' });
    const fixture = await createNativeDiscussionFixture(stack);
    const bob = await auth.signIn('bob');
    expect((await bob.response()).status()).toBe(200);
    expect((await bob.requestHeaders()).every((headers) => !headers.has('authorization'))).toBe(true);
    const bobCookies = await bob.context.cookies(stack.web);
    expect(bobCookies.some(({ name }) => name === '__Host-rezics_session')).toBe(true);
    const bobPage = bob.context.pages().at(-1)!;
    const anonymousContext = await auth.context('suspended');
    const anonymousPage = await anonymousContext.newPage();

    // The served New sort follows each native cursor in its emitted order.
    const nativeThreadIds: string[] = [];
    let cursor: string | undefined;
    do {
      const query = new URLSearchParams({ kind: 'discussion', sort: 'newest', limit: '20' });
      if (cursor) query.set('cursor', cursor);
      const page = await responseJson<{ threads: { id: string }[]; next: string | null }>(
        await stack.kernel(`/v1/publication-places/${fixture.publicRealmId}/threads?${query}`),
      );
      nativeThreadIds.push(...page.threads.map(({ id }) => id));
      cursor = page.next ?? undefined;
    } while (cursor);
    expect(nativeThreadIds).toEqual(fixture.publicThreads.map(({ id }) => id).reverse());

    let pageRequests = (await requestsNow()).length;
    await anonymousPage.goto(`${stack.web}/en/realms/${fixture.publicRealmId}/discussions`, {
      waitUntil: 'domcontentloaded',
    });
    await hydrate(anonymousPage);
    await anonymousPage.getByRole('heading', { name: 'All discussions', exact: true }).waitFor();
    await anonymousPage.getByRole('link', { name: fixture.publicThreads.at(-1)!.title, exact: true }).waitFor();
    const firstRenderedIds = await threadIdsOnPage(anonymousPage);
    expect(firstRenderedIds).toEqual(nativeThreadIds.slice(0, 20));
    expectGuestDiscussionPage((await requestsNow()).slice(pageRequests), fixture.publicRealmId, null);
    await mkdir(join(import.meta.dir, '../../../../.temp'), { recursive: true });
    await anonymousPage.screenshot({
      path: join(import.meta.dir, '../../../../.temp/native-discussion-public-realm.png'),
    });
    const startBoundary = anonymousPage.getByRole('button', { name: 'Start a new thread', exact: true });
    await startBoundary.press('Enter');
    const dialog = anonymousPage.getByRole('dialog', { name: 'Start a new thread' });
    const signIn = dialog.getByRole('link', { name: 'Sign in', exact: true });
    const signInUrl = new URL((await signIn.getAttribute('href'))!, stack.web);
    expect(signInUrl.pathname).toBe('/auth/sign-in');
    const resume = new URL(signInUrl.searchParams.get('return_to')!, stack.web);
    expect(resume.pathname).toBe(`/en/discussions/new/${fixture.publicRealmId}`);
    expect(resume.searchParams.get('returnTo')).toBe(`/en/realms/${fixture.publicRealmId}/discussions`);
    await anonymousPage.keyboard.press('Escape');
    await browserExpect(startBoundary).toBeFocused();

    pageRequests = (await requestsNow()).length;
    const next = anonymousPage
      .getByRole('navigation', { name: 'Discussion pages after the list', exact: true })
      .getByRole('link', { name: 'Next page', exact: true });
    const nextPage = new URL((await next.getAttribute('href'))!, stack.web);
    expect(nextPage.origin).toBe(new URL(stack.web).origin);
    expect(nextPage.pathname).toBe(`/en/realms/${fixture.publicRealmId}/discussions`);
    const nextCursor = nextPage.searchParams.get('cursor');
    expect(nextCursor).toBeTruthy();
    await next.click();
    await anonymousPage.waitForURL(nextPage.href);
    const placeReturn = nextPage.pathname + nextPage.search;
    await anonymousPage.getByRole('link', { name: fixture.publicThreads[0]!.title, exact: true }).waitFor();
    expect(await threadIdsOnPage(anonymousPage)).toEqual(nativeThreadIds.slice(20));
    expectGuestDiscussionPage((await requestsNow()).slice(pageRequests), fixture.publicRealmId, nextCursor);
    expect(await anonymousPage.getByRole('link', { name: 'Next page', exact: true }).count()).toBe(0);

    // The reading page supplies both authors together.
    const publicThread = fixture.publicThreads[0]!;
    const publicThreadStart = (await requestsNow()).length;
    // The primary link covers the whole row. Its midpoint can belong to a separate feed action.
    const threadLink = anonymousPage.getByRole('link', { name: publicThread.title, exact: true });
    await threadLink.click({ position: { x: 8, y: 8 } });
    const threadPath = threadLocation('en', publicThread);
    await anonymousPage.waitForURL(
      (url) => url.pathname === threadPath && url.searchParams.get('placeReturn') === placeReturn,
    );
    await hydrate(anonymousPage);
    const openingFrame = anonymousPage.locator(`#post-${publicThread.firstPost.id}`);
    await openingFrame.getByText('Opening post 01', { exact: true }).waitFor();
    await anonymousPage
      .locator('[data-slot="post-reading-body"]')
      .getByText('Attributed reply by Bob', { exact: true })
      .waitFor();
    expectReadingPage((await requestsNow()).slice(publicThreadStart), publicThread.id, false);
    const returnQuery = `placeReturn=${encodeURIComponent(placeReturn)}`;
    await guestReplyLink(anonymousPage, 'Write a reply', `${threadPath}?${returnQuery}#reply`);
    const publicPosts = await waitFor(
      async () =>
        responseJson<{ posts: { id: string; authorId: string; revisionId: string; body: unknown }[] }>(
          await stack!.kernel(`/v1/threads/${publicThread.id}/posts?limit=20`),
        ),
      ({ posts }) => posts.some((post) => documentText(post.body) === 'Attributed reply by Bob'),
      'Bob reply in the native thread post page',
    );
    const attributedReply = publicPosts.posts.find((post) => documentText(post.body) === 'Attributed reply by Bob');
    expect(attributedReply).toMatchObject({ authorId: fixture.bobId });
    const publicIdentities = await responseJson<{
      accounts: { id: string; displayName: string | null; handle: string; state: string }[];
    }>(await stack.kernel(`/v1/accounts?ids=${fixture.aliceId},${fixture.bobId}`));
    const bylineIdentities = new Map(publicIdentities.accounts.map((account) => [account.id, account]));
    expect(bylineIdentities.get(fixture.aliceId)?.state).toBe('active');
    expect(bylineIdentities.get(fixture.bobId)?.state).toBe('active');
    for (const [postId, accountId] of [
      [publicThread.firstPost.id, fixture.aliceId],
      [attributedReply!.id, fixture.bobId],
    ]) {
      const slotText = await anonymousPage.locator(`#post-${postId} [data-slot="post-reading-identity"]`).innerText();
      const account = bylineIdentities.get(accountId)!;
      expect(slotText).toContain(account.displayName || `@${account.handle}`);
    }

    // The quote source and the intended parent are different posts.
    const passage = 'Opening post';
    await browserExpect(await selectPassage(openingFrame, passage)).toHaveCount(0);
    const parentId = attributedReply!.id;
    const replyReturn = `${threadPath}?post=${parentId}&${returnQuery}#reply`;
    const login = await guestReplyLink(anonymousPage.locator(`#post-${parentId}`), 'Reply to this post', replyReturn);
    const signInStart = (await requestsNow()).length;
    const alice = await auth.signIn('alice', {
      openSignIn: async (page) => {
        await page.goto(login, { waitUntil: 'domcontentloaded' });
      },
    });
    expect((await alice.response()).status()).toBe(200);
    expect((await alice.requestHeaders()).every((headers) => !headers.has('authorization'))).toBe(true);
    const aliceCookies = await alice.context.cookies(stack.web);
    expect(aliceCookies.some(({ name }) => name === '__Host-rezics_session')).toBe(true);
    const alicePage = alice.context.pages().at(-1)!;
    const resumed = new URL(alicePage.url());
    expect(resumed.pathname).toBe(threadPath);
    expect(resumed.searchParams.get('post')).toBe(parentId);
    expect(resumed.searchParams.get('placeReturn')).toBe(placeReturn);
    const composer = alicePage.getByRole('region', { name: 'Reply', exact: true });
    const parent = composer.locator(`a[href="#post-${parentId}"]`);
    const editor = composer.getByRole('textbox', { name: 'Reply', exact: true });
    await browserExpect(parent).toBeVisible();
    await browserExpect(editor).toBeFocused();
    await browserExpect(composer.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
    expectReadingPage((await requestsNow()).slice(signInStart), publicThread.id, true);
    const opening = publicPosts.posts.find((post) => post.id === publicThread.firstPost.id)!;
    expect(opening.revisionId).toMatch(/^[0-9a-f-]{36}$/i);
    const citation = new URL(`/en/posts/${opening.id}/revisions/${opening.revisionId}`, stack.web).href;
    const draft = 'Alice quoting the opening for Bob';
    await editor.fill(draft);
    await browserExpect(composer.getByRole('button', { name: 'Send', exact: true })).toBeEnabled();
    const quote = await selectPassage(alicePage.locator(`#post-${opening.id}`), passage);
    await quote.click();
    await browserExpect(editor.locator('blockquote')).toHaveText(passage);
    await browserExpect(editor.getByText(draft, { exact: true })).toBeVisible();
    await browserExpect(parent).toBeVisible();
    const sentId = await sendReply(composer, publicThread.id, signInStart);
    const sentBody = alicePage.locator(`#post-${sentId} [data-slot="document-body"]`);
    await browserExpect(sentBody.getByText(draft, { exact: true })).toBeVisible();
    await browserExpect(sentBody.locator('blockquote')).toHaveText(passage);
    await browserExpect(sentBody.getByRole('link', { name: citation, exact: true })).toHaveAttribute('href', citation);
    const { post } = await responseJson<{ post: unknown }>(await stack.kernel(`/v1/posts/${sentId}`));
    expect(post).toMatchObject({
      id: sentId,
      threadId: publicThread.id,
      authorId: fixture.aliceId,
      parentId,
      availability: 'available',
      visibility: 'published',
      body: {
        doc: {
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: draft }] },
            { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: passage }] }] },
            {
              type: 'paragraph',
              content: [{ type: 'text', text: citation, marks: [{ type: 'link', attrs: { href: citation } }] }],
            },
            { type: 'paragraph' },
          ],
        },
      },
    });

    // The discussion list loads after hydration. Both concealed and missing places have the same refusal.
    const unknownRealm = newId(routeOf(fixture.banRealmId)!);
    const discussionUrl = (id: string) => `${stack!.web}/en/realms/${id}/discussions`;
    for (const [page, persona] of [
      [anonymousPage, undefined],
      [bobPage, 'bob'],
    ] as const) {
      const denied = async (id: string) => {
        const response = await stack!.kernel(
          `${discussionPath(id)}?kind=discussion&sort=newest&limit=20`,
          undefined,
          persona,
        );
        expect(response.status).toBe(404);
        const main = page.getByRole('main');
        await page.goto(discussionUrl(id));
        await main.getByRole('status').filter({ hasText: 'This page is unavailable.' }).waitFor();
        expect(await main.innerText()).not.toContain(fixture.banThread.title);
        expect(await main.locator('a[href*="/threads/"]').count()).toBe(0);
        expect(await main.getByText('Start a new thread', { exact: true }).count()).toBe(0);
        return { problem: withoutRequestId(await response.json()), body: await main.innerText() };
      };
      expect(await denied(fixture.banRealmId)).toEqual(await denied(unknownRealm));
    }
    await fixture.addMember(fixture.banRealmId, fixture.bobId);
    await waitForRealmMembership(stack, fixture.banRealmId, 'bob', 'member', 90_000);
    const memberPageRequestStart = (await requestsNow()).length;
    await bobPage.goto(discussionUrl(fixture.banRealmId), { waitUntil: 'domcontentloaded' });
    await hydrate(bobPage);
    await bobPage.getByRole('link', { name: fixture.banThread.title, exact: true }).waitFor();
    const memberPageRequests = (await requestsNow()).slice(memberPageRequestStart);
    for (const path of [`/v1/realms/${fixture.banRealmId}`, discussionPath(fixture.banRealmId)]) {
      expect(
        memberPageRequests.find((request) => new URL(request.url, 'http://kernel.test').pathname === path),
      ).toMatchObject({ authorization: expect.any(String) });
    }

    // Alice creates, replies, and revises through the served controls; native reads prove the stored revision.
    await alicePage.goto(discussionUrl(fixture.publicRealmId));
    await alicePage.getByRole('link', { name: 'Start a new thread', exact: true }).click();
    await alicePage.waitForURL((url) => url.pathname === `/en/discussions/new/${fixture.publicRealmId}`);
    await hydrate(alicePage);
    await alicePage.getByLabel('Title', { exact: true }).fill('Alice native thread');
    await alicePage.getByRole('textbox', { name: 'Thread body', exact: true }).fill('Alice opening body');
    await submitWithKeyboard(alicePage, alicePage.getByRole('button', { name: 'Publish', exact: true }));
    await alicePage.waitForURL((url) => /\/en\/threads\/[0-9a-f-]{36}/i.test(url.pathname));
    const createdThreadId = new URL(alicePage.url()).pathname.match(/\/threads\/([0-9a-f-]{36})/i)?.[1];
    expect(createdThreadId).toBeTruthy();
    const createdThread = await responseJson<{
      thread: {
        id: string;
        authorId: string;
        placeId: string;
        firstPost: { id: string; authorId: string; revisionId: string; body: unknown };
      };
    }>(await stack.kernel(`/v1/threads/${createdThreadId}`));
    expect(createdThread.thread).toMatchObject({
      id: createdThreadId,
      authorId: fixture.aliceId,
      placeId: fixture.publicRealmId,
    });
    expect(createdThread.thread.firstPost.authorId).toBe(fixture.aliceId);
    expect(documentText(createdThread.thread.firstPost.body)).toBe('Alice opening body');
    const standaloneStart = (await requestsNow()).length;
    await alicePage.getByRole('button', { name: 'Write a reply', exact: true }).click();
    await editor.fill('Alice native reply');
    const standaloneId = await sendReply(composer, createdThreadId!, standaloneStart);
    const postPage = await responseJson<{
      posts: { id: string; authorId: string; parentId: string | null; revisionId: string; body: unknown }[];
    }>(await stack.kernel(`/v1/threads/${createdThreadId}/posts?limit=100`));
    const aliceReply = postPage.posts.find((post) => documentText(post.body) === 'Alice native reply');
    expect(aliceReply).toMatchObject({ id: standaloneId, authorId: fixture.aliceId, parentId: null });
    const originalRevision = aliceReply!.revisionId;
    expect(originalRevision).toMatch(/^[0-9a-f-]{36}$/i);
    const aliceReplySlot = alicePage.locator(`#post-${aliceReply!.id}`);
    const aliceReplyBody = aliceReplySlot.locator('[data-slot="post-reading-body"]');
    await aliceReplyBody.getByText('Alice native reply', { exact: true }).waitFor();
    await browserExpect(composer).toHaveAttribute('aria-busy', 'false');
    await aliceReplySlot.getByRole('button', { name: 'More actions' }).click();
    await alicePage.getByRole('menuitem', { name: 'Edit', exact: true }).click();
    await aliceReplySlot.getByRole('textbox', { name: 'Reply body', exact: true }).fill('Alice revised native reply');
    await aliceReplySlot.getByRole('button', { name: 'Save changes', exact: true }).click();
    await aliceReplyBody.getByText('Alice revised native reply', { exact: true }).waitFor();
    const revisedPage = await responseJson<{
      posts: { id: string; authorId: string; revisionId: string; body: unknown }[];
    }>(await stack.kernel(`/v1/threads/${createdThreadId}/posts?limit=100`));
    const revisedReply = revisedPage.posts.find((post) => post.id === aliceReply!.id)!;
    expect(revisedReply.authorId).toBe(fixture.aliceId);
    expect(revisedReply.revisionId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(revisedReply.revisionId).not.toBe(originalRevision);
    expect(documentText(revisedReply.body)).toBe('Alice revised native reply');
    const aliceReloadStart = (await requestsNow()).length;
    await alicePage.reload({ waitUntil: 'domcontentloaded' });
    await hydrate(alicePage);
    await aliceReplyBody.getByText('Alice revised native reply', { exact: true }).waitFor();
    // The anonymous rendering can show the revision before Alice's personal reading has arrived.
    await alicePage.locator(signedReplyEntry).waitFor({ state: 'visible' });
    await browserExpect(aliceReplySlot.getByRole('button', { name: 'More actions' })).toBeVisible();
    const aliceAccount = bylineIdentities.get(fixture.aliceId)!;
    await browserExpect(aliceReplySlot.locator('[data-slot="post-reading-identity"]')).toContainText(
      aliceAccount.displayName || `@${aliceAccount.handle}`,
    );
    const aliceReloadRequests = (await requestsNow()).slice(aliceReloadStart);
    expectReadingPage(aliceReloadRequests, createdThreadId!, true);
    const revisedAfterReload = await responseJson<{
      post: { id: string; authorId: string; revisionId: string; body: unknown };
    }>(await stack.kernel(`/v1/posts/${aliceReply!.id}`));
    expect(revisedAfterReload.post).toMatchObject({
      id: aliceReply!.id,
      authorId: fixture.aliceId,
      revisionId: revisedReply.revisionId,
    });
    expect(documentText(revisedAfterReload.post.body)).toBe('Alice revised native reply');

    await bobPage.goto(`${stack.web}/en/threads/${createdThreadId}`, { waitUntil: 'domcontentloaded' });
    await hydrate(bobPage);
    await bobPage.locator(signedReplyEntry).waitFor({ state: 'visible' });
    const bobReplySlot = bobPage.locator(`#post-${aliceReply!.id}`);
    await bobReplySlot.getByRole('button', { name: 'More actions' }).click();
    await browserExpect(bobPage.getByRole('menuitem', { name: 'Copy link', exact: true })).toBeVisible();
    expect(await bobPage.getByRole('menuitem', { name: 'Edit', exact: true }).count()).toBe(0);
    const bobRevision = await stack.kernel(
      `/v1/posts/${aliceReply!.id}/revisions`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'idempotency-key': JSON.stringify(crypto.randomUUID()),
          'if-match': JSON.stringify(revisedReply.revisionId),
        },
        body: JSON.stringify({ body: fromPlainText('Bob cannot revise Alice') }),
      },
      'bob',
    );
    expect(bobRevision.status).toBe(403);

    await verifyReviewPublication(stack, alicePage, fixture);

    // Both Threads grant post:create to active accounts independently of Realm membership.
    const bobComposer = bobPage.getByRole('region', { name: 'Reply', exact: true });
    const bobEditor = bobComposer.getByRole('textbox', { name: 'Reply', exact: true });
    const bobSend = bobComposer.getByRole('button', { name: 'Send', exact: true });
    const replyBeforeRevocation = async (threadId: string, text: string) => {
      const start = (await requestsNow()).length;
      await bobPage
        .locator(signedReplyEntry)
        .and(bobPage.getByRole('button', { name: 'Write a reply', exact: true }))
        .click();
      await bobEditor.fill(text);
      const postId = await sendReply(bobComposer, threadId, start);
      // The reply can appear locally before the replacement reader has settled.
      await browserExpect(bobComposer).toHaveAttribute('aria-busy', 'false');
      await bobPage
        .locator(`#post-${postId} [data-slot="post-reading-body"]`)
        .getByText(text, { exact: true })
        .waitFor();
      const { posts } = await responseJson<{ posts: { id: string; authorId: string }[] }>(
        await stack!.kernel(`/v1/threads/${threadId}/posts?limit=100`, undefined, 'alice'),
      );
      expect(posts.find(({ id }) => id === postId)?.authorId).toBe(fixture.bobId);
      return posts.map(({ id }) => id);
    };

    // The protected ban must override Bob's independent Realm read grant on the same session.
    await fixture.grant(fixture.banRealmId, fixture.bobId, ['realm:read']);
    await bobPage.goto(`${stack.web}/en/threads/${fixture.banThread.id}`, { waitUntil: 'domcontentloaded' });
    await hydrate(bobPage);
    await bobPage.getByText('Protected opening post', { exact: true }).waitFor();
    const banPostIdsBefore = await replyBeforeRevocation(fixture.banThread.id, 'Bob reply before ban');
    const bobCookiesBeforeBan = await bob.context.cookies(stack.web);
    const banResponse = await stack.kernel(
      `/v1/realms/${fixture.banRealmId}/bans/${fixture.bobId}`,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) },
        body: JSON.stringify({ reason: 'Native access revocation receipt' }),
      },
      'alice',
    );
    expect(banResponse.status).toBe(200);
    await waitFor(
      async () => (await stack.kernel(`/v1/threads/${fixture.banThread.id}`, undefined, 'bob')).status,
      (status) => status === 404,
      'banned Bob to lose protected thread read access',
    );
    await waitForRealmMembership(stack, fixture.banRealmId, 'bob', 'none');
    const afterBanRequestStart = (await requestsNow()).length;
    await bobEditor.fill('Rejected Bob reply after ban');
    await submitWithKeyboard(bobPage, bobSend);
    await bobPage.getByRole('alert').waitFor({ state: 'visible' });
    const rejectedBanWrite = (await requestsNow())
      .slice(afterBanRequestStart)
      .find(
        (request) =>
          request.method === 'POST' &&
          new URL(request.url, 'http://kernel.test').pathname === `/v1/threads/${fixture.banThread.id}/posts`,
      );
    expect(rejectedBanWrite?.failure?.status).toBe(404);
    const banPostsAfter = await responseJson<{ posts: { id: string }[] }>(
      await stack.kernel(`/v1/threads/${fixture.banThread.id}/posts?limit=100`, undefined, 'alice'),
    );
    expect(banPostsAfter.posts.map(({ id }) => id)).toEqual(banPostIdsBefore);
    expect(await bob.context.cookies(stack.web)).toEqual(bobCookiesBeforeBan);
    expect((await stack.kernel(`/v1/threads/${fixture.banThread.id}`, undefined, 'bob')).status).toBe(404);
    expect((await bobPage.reload({ waitUntil: 'domcontentloaded' }))?.status()).toBe(404);

    // Here only membership supplies Realm read access. Leaving preserves the standing Thread role.
    await fixture.addMember(fixture.removalRealmId, fixture.bobId);
    await waitForRealmMembership(stack, fixture.removalRealmId, 'bob', 'member');
    await bobPage.goto(`${stack.web}/en/threads/${fixture.removalThread.id}`, { waitUntil: 'domcontentloaded' });
    await hydrate(bobPage);
    await bobPage.getByText('Membership opening post', { exact: true }).waitFor();
    const removalPostIdsBefore = await replyBeforeRevocation(fixture.removalThread.id, 'Bob reply before leaving');
    const leave = await stack.kernel(
      `/v1/realms/${fixture.removalRealmId}/membership`,
      { method: 'DELETE', headers: { 'idempotency-key': JSON.stringify(crypto.randomUUID()) } },
      'bob',
    );
    expect(leave.status).toBe(202);
    await waitForRealmMembership(stack, fixture.removalRealmId, 'bob', 'none');
    await waitFor(
      async () => (await stack.kernel(`/v1/threads/${fixture.removalThread.id}`, undefined, 'bob')).status,
      (status) => status === 404,
      'departed Bob to lose protected thread read access',
    );
    const afterRemovalRequestStart = (await requestsNow()).length;
    await bobEditor.fill('Rejected Bob reply after leaving');
    await submitWithKeyboard(bobPage, bobSend);
    await bobPage.getByRole('alert').waitFor({ state: 'visible' });
    const rejectedRemovalWrite = (await requestsNow())
      .slice(afterRemovalRequestStart)
      .find(
        (request) =>
          request.method === 'POST' &&
          new URL(request.url, 'http://kernel.test').pathname === `/v1/threads/${fixture.removalThread.id}/posts`,
      );
    expect(rejectedRemovalWrite?.failure?.status).toBe(404);
    const removalPostsAfter = await responseJson<{ posts: { id: string }[] }>(
      await stack.kernel(`/v1/threads/${fixture.removalThread.id}/posts?limit=100`, undefined, 'alice'),
    );
    expect(removalPostsAfter.posts.map(({ id }) => id)).toEqual(removalPostIdsBefore);
    expect((await stack.kernel(`/v1/threads/${fixture.removalThread.id}`, undefined, 'bob')).status).toBe(404);
    expect((await bobPage.reload({ waitUntil: 'domcontentloaded' }))?.status()).toBe(404);

    // A real Auth registration creates a public contribution; terminal deletion leaves only Deleted account attribution.
    const newcomer = await auth.signUp('newcomer');
    expect((await newcomer.response()).status()).toBe(200);
    const newcomerSession = await newcomer.context.request.get(`${auth.origin}/session`);
    expect(newcomerSession.status()).toBe(200);
    const { account_id: newcomerId } = (await newcomerSession.json()) as { account_id: string };
    expect(newcomerId).toBe(newcomer.registration.accountId);
    const newcomerPage = newcomer.context.pages().at(-1)!;
    await newcomerPage.goto(`${stack.web}/en/discussions/new/${fixture.publicRealmId}`, {
      waitUntil: 'domcontentloaded',
    });
    await hydrate(newcomerPage);
    const retainedTitle = 'Retained contribution after deletion';
    const retainedBody = 'The account should disappear from this byline';
    await newcomerPage.getByRole('textbox', { name: 'Title', exact: true }).fill(retainedTitle);
    await newcomerPage.getByRole('textbox', { name: 'Thread body', exact: true }).fill(retainedBody);
    const newcomerStart = (await requestsNow()).length;
    await submitWithKeyboard(newcomerPage, newcomerPage.getByRole('button', { name: 'Publish', exact: true }));
    await newcomerPage.waitForURL((url) => /\/en\/threads\/[0-9a-f-]{36}/i.test(url.pathname));
    const retainedThreadId = new URL(newcomerPage.url()).pathname.match(/\/threads\/([0-9a-f-]{36})/i)?.[1];
    expect(retainedThreadId).toBeTruthy();
    const retainedOpening = await publishedOpening(
      newcomerStart,
      retainedThreadId!,
      newcomerId,
      fixture.publicRealmId,
      retainedTitle,
    );
    const deletionPage = await newcomer.context.newPage();
    const confirmation = await newcomer.reviewDeletion(deletionPage);
    await confirmation.fill('delete my account');
    const accountDeleteResponse = deletionPage.waitForResponse(
      (response) => new URL(response.url()).pathname === '/account-operations/execute' && response.status() === 200,
    );
    await deletionPage.getByRole('button', { name: 'Delete account', exact: true }).click();
    await accountDeleteResponse;
    await deletionPage.getByRole('status').filter({ hasText: 'Your account has been deleted' }).waitFor();
    await waitFor(
      async () =>
        responseJson<{ accounts: { id: string; state: string; handle?: string }[] }>(
          await stack.kernel(`/v1/accounts?ids=${encodeURIComponent(newcomerId)}`),
        ),
      (result) => result.accounts[0]?.state === 'deleted',
      'native deleted account projection',
    );
    const deletedRead = await responseJson<{ accounts: { id: string; state: string; handle?: string }[] }>(
      await stack.kernel(`/v1/accounts?ids=${encodeURIComponent(newcomerId)}`),
    );
    expect(deletedRead.accounts[0]).toMatchObject({ id: newcomerId, state: 'deleted' });
    expect(deletedRead.accounts[0]).not.toHaveProperty('handle');
    const deletedPageStart = (await requestsNow()).length;
    await anonymousPage.goto(`${stack.web}/en/threads/${retainedThreadId}`, { waitUntil: 'domcontentloaded' });
    await hydrate(anonymousPage);
    const retainedPost = anonymousPage.locator(`#post-${retainedOpening.id}`);
    await retainedPost.locator('[data-slot="post-reading-body"]').getByText(retainedBody, { exact: true }).waitFor();
    await retainedPost
      .locator('[data-slot="post-reading-identity"]')
      .getByText('Deleted account', { exact: true })
      .waitFor();
    expect(await anonymousPage.locator('a[href*="/@"]').count()).toBe(0);
    expectReadingPage((await requestsNow()).slice(deletedPageStart), retainedThreadId!, false);

    const finalRequests = await requestsNow();
    const personResponses = finalRequests.filter((request) => request.failure);
    const developmentRevision = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: join(import.meta.dir, '../../../../'),
    })
      .toString()
      .trim();
    console.info(
      `native-discussion-receipt: dev-revision=${developmentRevision} requests=${finalRequests.length} observed-failures=${personResponses.map(({ method, url, failure }) => `${method} ${url} -> ${failure!.status}`).join('; ')}`,
    );
  },
);
