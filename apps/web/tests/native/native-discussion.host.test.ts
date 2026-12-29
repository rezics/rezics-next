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
import { createNativeDiscussionFixture } from './native-discussion-fixture.ts';
import { waitForRealmMembership } from './native-realms-spaces-fixture.ts';
import { startNativeWebStack, type NativeKernelRequest, type NativeWebStack } from './stack.ts';

const timeout = 900_000;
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

// Thread detail includes authors in the reading page, with at most one read per credential mode.
function expectReadingPage(requests: readonly NativeKernelRequest[], id: string, signedIn: boolean) {
  const reads = requests.filter(
    (request) => new URL(request.url, 'http://kernel.test').pathname === `/v1/threads/${id}/reading-page`,
  );
  expect(reads.filter((request) => Boolean(request.authorization) === signedIn)).toHaveLength(1);
  expect(reads.length).toBeLessThanOrEqual(signedIn ? 2 : 1);
  expect(reads.every((request) => request.responseStatus === 200)).toBe(true);
  expect(accountReadCount(requests)).toBe(0);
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

async function fillEditor(scope: Page | Locator, value: string): Promise<void> {
  const editor = scope.locator('[contenteditable="true"]').last();
  await editor.waitFor({ state: 'visible' });
  await editor.fill(value);
}

async function submitWithKeyboard(
  page: Page,
  button = page.getByRole('button', { name: 'Send', exact: true }).last(),
): Promise<void> {
  await button.waitFor({ state: 'visible' });
  await browserExpect(button).toBeEnabled();
  await button.focus();
  await page.keyboard.press('Enter');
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

async function sendPublicReply(composer: Locator, threadId: string, offset: number) {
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
  const positionStack = await startNativeWebStack();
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
  const { thread } = await responseJson<{ thread: { id: string; title: string } }>(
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
  const firstSession = await positionAuth.signIn('alice', { returnTo });
  const firstVisit = firstSession.context.pages().at(-1)!;
  try {
    await firstVisit.waitForURL((url) => url.pathname === returnTo);
    const reply = firstVisit.locator(`#post-${post.id}`);
    await reply.getByText(replyText, { exact: true }).waitFor();
    await reply.getByRole('button', { name: 'Save reading position', exact: true }).click();
    await firstVisit.getByRole('status').filter({ hasText: 'Reading position saved' }).waitFor();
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
    await secondVisit.getByRole('link', { name: 'Resume reading', exact: true }).click();
    await secondVisit.waitForURL((url) => url.searchParams.get('post') === post.id);
    await secondVisit.locator(`#post-${post.id}`).getByText(replyText, { exact: true }).waitFor();
    await secondVisit.getByRole('button', { name: 'Clear reading position', exact: true }).click();
    await secondVisit.getByRole('status').filter({ hasText: 'Reading position cleared' }).waitFor();
    expect(await responseJson(await positionStack.kernel(api, undefined, 'alice'))).toEqual({ state: 'none' });
  } finally {
    await secondDevice.close();
  }
});

nativeTest(
  'native public and protected discussion journeys use real sessions, bounded native pages, and current access',
  timeout,
  async () => {
    const priorPrivacyContact = process.env.PRIVACY_CONTACT_URL;
    process.env.PRIVACY_CONTACT_URL = 'mailto:privacy@example.test';
    try {
      stack = await startNativeWebStack();
      auth = await startAuthStack(stack);
    } finally {
      if (priorPrivacyContact === undefined) delete process.env.PRIVACY_CONTACT_URL;
      else process.env.PRIVACY_CONTACT_URL = priorPrivacyContact;
    }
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
    expect(accountReadCount((await requestsNow()).slice(pageRequests))).toBe(1);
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
    expect(nextPage.searchParams.get('cursor')).toBeTruthy();
    await next.click();
    await anonymousPage.waitForURL(nextPage.href);
    const placeReturn = nextPage.pathname + nextPage.search;
    await anonymousPage.getByRole('link', { name: fixture.publicThreads[0]!.title, exact: true }).waitFor();
    expect(await threadIdsOnPage(anonymousPage)).toEqual(nativeThreadIds.slice(20));
    expect(accountReadCount((await requestsNow()).slice(pageRequests))).toBe(1);
    expect(await anonymousPage.getByRole('link', { name: 'Next page', exact: true }).count()).toBe(0);

    // The reading page supplies both authors together.
    const publicThread = fixture.publicThreads[0]!;
    const publicThreadStart = (await requestsNow()).length;
    await anonymousPage.getByRole('link', { name: publicThread.title, exact: true }).click();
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
    const sentId = await sendPublicReply(composer, publicThread.id, signInStart);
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
    const discussionPath = (id: string) => `/v1/publication-places/${id}/threads`;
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
    const standaloneId = await sendPublicReply(composer, createdThreadId!, standaloneStart);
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
    await alicePage.locator('[data-slot="thread-reply-entry"][aria-controls="reply"]').waitFor({ state: 'visible' });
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
    await bobPage.locator('[data-slot="thread-reply-entry"][aria-controls="reply"]').waitFor({ state: 'visible' });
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

    // The Subject editor admits one place and a single review target before submission.
    const reviewUrl = `${stack.web}/en/subjects/${fixture.reviewSubjectId}/publish/${fixture.publicRealmId}/review`;
    await alicePage.goto(reviewUrl, { waitUntil: 'domcontentloaded' });
    await hydrate(alicePage);
    await alicePage.getByLabel('Title', { exact: true }).fill('Alice native review');
    await fillEditor(alicePage, 'Alice review body');
    await submitWithKeyboard(alicePage);
    await alicePage.waitForURL((url) => /\/en\/threads\/[0-9a-f-]{36}/i.test(url.pathname));
    const reviewId = new URL(alicePage.url()).pathname.match(/\/threads\/([0-9a-f-]{36})/i)?.[1];
    expect(reviewId).toBeTruthy();
    const review = await responseJson<{
      thread: { id: string; authorId: string; placeId: string; kind: string; subjectIds: string[] };
    }>(await stack.kernel(`/v1/threads/${reviewId}`));
    expect(review.thread).toMatchObject({
      id: reviewId,
      authorId: fixture.aliceId,
      kind: 'review',
      placeId: fixture.publicRealmId,
      subjectIds: [fixture.reviewSubjectId],
    });
    let unrelated = 0;
    let reviewOperationRequestCount: number | undefined;
    for (const target of [1, 8, 64]) {
      await fixture.createUnrelatedSubjects(target - unrelated);
      unrelated = target;
      const requestsBefore = (await requestsNow()).length;
      await alicePage.goto(reviewUrl, { waitUntil: 'domcontentloaded' });
      await hydrate(alicePage);
      await alicePage.getByLabel('Title', { exact: true }).fill(`Duplicate native review ${target}`);
      await fillEditor(alicePage, `Duplicate body with ${target} unrelated subjects`);
      const beforeSubmit = (await requestsNow()).length;
      await submitWithKeyboard(alicePage);
      const conflictAlert = alicePage.getByRole('alert');
      await conflictAlert.waitFor({ state: 'visible' });
      const existingReview = conflictAlert.getByRole('link', { name: 'Open your existing review', exact: true });
      await existingReview.waitFor({ state: 'visible' });
      expect(await existingReview.getAttribute('href')).toBe(`/en/threads/${reviewId}`);
      const operationRequests = (await requestsNow()).slice(requestsBefore);
      const createRequests = operationRequests.filter(
        (request) => request.method === 'POST' && new URL(request.url, 'http://kernel.test').pathname === '/v1/threads',
      );
      expect(createRequests).toHaveLength(1);
      const subjectReads = operationRequests.flatMap(({ url }, index) => {
        const target = new URL(url, 'http://kernel.test');
        return target.pathname === `/v1/subjects/${fixture.reviewSubjectId}/threads`
          ? [{ query: Object.fromEntries(target.searchParams), beforeSubmit: index + requestsBefore < beforeSubmit }]
          : [];
      });
      expect(subjectReads).toEqual([
        { query: { place: fixture.publicRealmId, kind: 'review', limit: '1' }, beforeSubmit: true },
      ]);
      expect(createRequests[0]!.failure?.status).toBe(409);
      const conflict = JSON.parse(createRequests[0]!.failure!.body) as { existingThreadId?: string };
      expect(conflict.existingThreadId).toBe(reviewId);
      reviewOperationRequestCount ??= operationRequests.length;
      expect(operationRequests).toHaveLength(reviewOperationRequestCount);
      console.info(
        `native-discussion-review-growth: unrelated-subjects=${target} kernel-requests=${operationRequests.length} POST-/v1/threads=1 admission-reads=1 conflict-scans=0`,
      );
    }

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
    await alicePage.goto(reviewUrl, { waitUntil: 'domcontentloaded' });
    await hydrate(alicePage);
    await alicePage.getByLabel('Title', { exact: true }).fill('Review conflict without extension');
    await fillEditor(alicePage, 'No extension must not invent an id');
    const missingExtensionStart = (await requestsNow()).length;
    await submitWithKeyboard(alicePage);
    const noExtensionAlert = alicePage.getByRole('alert');
    await noExtensionAlert.waitFor({ state: 'visible' });
    expect(await noExtensionAlert.getByRole('link').count()).toBe(0);
    const missingExtensionRequest = (await requestsNow())
      .slice(missingExtensionStart)
      .find(
        (request) => request.method === 'POST' && new URL(request.url, 'http://kernel.test').pathname === '/v1/threads',
      );
    expect(missingExtensionRequest?.failure?.status).toBe(409);
    expect(JSON.parse(missingExtensionRequest!.failure!.body)).not.toHaveProperty('existingThreadId');

    // Protected ban trumps independent Realm and thread grants for the same Bob cookies.
    await fixture.grant(fixture.banRealmId, fixture.bobId, ['realm:read']);
    await fixture.grant(fixture.banThread.id, fixture.bobId, ['post:create'], 'governor');
    await bobPage.goto(`${stack.web}/en/threads/${fixture.banThread.id}`, { waitUntil: 'domcontentloaded' });
    await hydrate(bobPage);
    await bobPage.getByText('Protected opening post', { exact: true }).waitFor();
    await bobPage.getByRole('button', { name: 'Write a reply', exact: true }).click();
    await fillEditor(bobPage, 'Bob reply before ban');
    await submitWithKeyboard(bobPage);
    await bobPage.getByText('Bob reply before ban', { exact: true }).waitFor();
    const banPostsBefore = await responseJson<{ posts: { id: string; authorId: string }[] }>(
      await stack.kernel(`/v1/threads/${fixture.banThread.id}/posts?limit=100`, undefined, 'alice'),
    );
    expect(banPostsBefore.posts.some((post) => post.authorId === fixture.bobId)).toBe(true);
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
    await fillEditor(bobPage, 'Rejected Bob reply after ban');
    await submitWithKeyboard(bobPage);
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
    expect(banPostsAfter.posts.map(({ id }) => id)).toEqual(banPostsBefore.posts.map(({ id }) => id));
    expect(await bob.context.cookies(stack.web)).toEqual(bobCookiesBeforeBan);
    expect((await stack.kernel(`/v1/threads/${fixture.banThread.id}`, undefined, 'bob')).status).toBe(404);
    expect((await bobPage.reload({ waitUntil: 'domcontentloaded' }))?.status()).toBe(404);

    // Membership departure has the same immediate effect while a direct post grant remains.
    await fixture.addMember(fixture.removalRealmId, fixture.bobId);
    await waitForRealmMembership(stack, fixture.removalRealmId, 'bob', 'member');
    await fixture.grant(fixture.removalThread.id, fixture.bobId, ['post:create'], 'governor');
    await bobPage.goto(`${stack.web}/en/threads/${fixture.removalThread.id}`, { waitUntil: 'domcontentloaded' });
    await hydrate(bobPage);
    await bobPage.getByText('Membership opening post', { exact: true }).waitFor();
    await bobPage.getByRole('button', { name: 'Write a reply', exact: true }).click();
    await fillEditor(bobPage, 'Bob reply before leaving');
    await submitWithKeyboard(bobPage);
    await bobPage.getByText('Bob reply before leaving', { exact: true }).waitFor();
    const removalPostsBefore = await responseJson<{ posts: { id: string }[] }>(
      await stack.kernel(`/v1/threads/${fixture.removalThread.id}/posts?limit=100`, undefined, 'alice'),
    );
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
    await fillEditor(bobPage, 'Rejected Bob reply after leaving');
    await submitWithKeyboard(bobPage);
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
    expect(removalPostsAfter.posts.map(({ id }) => id)).toEqual(removalPostsBefore.posts.map(({ id }) => id));
    expect((await stack.kernel(`/v1/threads/${fixture.removalThread.id}`, undefined, 'bob')).status).toBe(404);
    expect((await bobPage.reload({ waitUntil: 'domcontentloaded' }))?.status()).toBe(404);

    // A real Auth registration creates a public contribution; terminal deletion leaves only Deleted account attribution.
    const newcomer = await auth.signUp('newcomer');
    expect((await newcomer.response()).status()).toBe(200);
    const newcomerSession = await newcomer.context.request.get(`${auth.origin}/session`);
    const { account_id: newcomerId } = (await newcomerSession.json()) as { account_id: string };
    const newcomerPage = newcomer.context.pages().at(-1)!;
    await newcomerPage.goto(`${stack.web}/en/discussions/new/${fixture.publicRealmId}`, {
      waitUntil: 'domcontentloaded',
    });
    await hydrate(newcomerPage);
    await newcomerPage.getByLabel('Title', { exact: true }).fill('Retained contribution after deletion');
    await fillEditor(newcomerPage, 'The account should disappear from this byline');
    await submitWithKeyboard(newcomerPage);
    await newcomerPage.waitForURL((url) => /\/en\/threads\/[0-9a-f-]{36}/i.test(url.pathname));
    const retainedThreadId = new URL(newcomerPage.url()).pathname.match(/\/threads\/([0-9a-f-]{36})/i)?.[1];
    expect(retainedThreadId).toBeTruthy();
    const deletionPage = await newcomer.context.newPage();
    await deletionPage.goto(`${auth.origin}/account/delete`, { waitUntil: 'domcontentloaded' });
    await deletionPage.getByRole('heading', { name: 'Delete your account', exact: true }).waitFor();
    await deletionPage
      .getByRole('textbox', { name: 'Type “delete my account” to confirm.', exact: true })
      .fill('delete my account');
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
    await anonymousPage.getByText('The account should disappear from this byline', { exact: true }).waitFor();
    await anonymousPage.getByText('Deleted account', { exact: true }).waitFor();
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
