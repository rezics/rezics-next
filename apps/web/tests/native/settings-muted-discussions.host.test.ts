import { expect } from 'bun:test';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromPlainText } from '@rezics/document';
import type { Page } from 'playwright';
import { expect as browserExpect } from 'playwright/test';
import { prepareNativeAuthMessages, startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { nativeAfterAll, nativeBeforeAll, NativeTestLifecycle, nativeTest } from './lifecycle.ts';
import { startNativeWebStack, type NativeWebStack } from './stack.ts';

const lifecycle = new NativeTestLifecycle('native muted discussion Settings');
const settingsPath = '/en/settings#watches';
const initialTitle = 'Private mute inventory browser witness';
let stack: NativeWebStack;
let auth: NativeAuthStack;

nativeBeforeAll(lifecycle, 300_000, async () => {
  await prepareNativeAuthMessages();
  stack = await startNativeWebStack({ localShowcaseBoardCreation: true });
  auth = await startAuthStack(stack, { preparedMessages: true });
});
nativeAfterAll(lifecycle, 180_000);

function inventoryPath(accountId: string): string {
  return `/v1/accounts/${accountId}/notification-mutes`;
}

async function write<T>(
  path: string,
  status: number,
  body: object,
  options: { persona: 'governor' } | { authorization: string },
): Promise<T> {
  const response = await stack.kernel(
    path,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'idempotency-key': JSON.stringify(crypto.randomUUID()),
        ...('authorization' in options ? { authorization: options.authorization } : {}),
      },
      body: JSON.stringify(body),
    },
    'persona' in options ? options.persona : undefined,
  );
  const result = await response.text();
  expect(response.status, `POST ${path}: ${result}`).toBe(status);
  return JSON.parse(result) as T;
}

async function publishOpening(accountId: string) {
  await write(
    '/v1/grants',
    201,
    {
      resource: { route: 0, id: PAGE_GLOBAL_CONTEXT },
      subject: { kind: 'account', id: accountId },
      actions: ['subject:create', 'board:create'],
      valid: '(,)',
    },
    { persona: 'governor' },
  );
  const author = await stack.authPersona('alice', [
    'subject:create',
    'board:create',
    'thread:create',
    'context:read',
    'realm:read',
  ]);
  expect(author.accountId).toBe(accountId);
  const { subject } = await write<{ subject: { id: string } }>(
    '/v1/subjects',
    201,
    { type: 'skos:Concept', labels: { en: 'Native mute inventory discussion' } },
    author,
  );
  const { board } = await write<{ board: { id: string } }>(
    '/v1/boards',
    201,
    {
      conceptId: subject.id,
      purpose: 'discussion',
      title: 'Native mute inventory discussion',
      visibility: 'published',
    },
    author,
  );
  const { thread } = await write<{ thread: { id: string; firstPost: { id: string; authorId: string } } }>(
    '/v1/threads',
    201,
    {
      boardId: board.id,
      kind: 'discussion',
      title: initialTitle,
      body: fromPlainText('Public fixture opening for Settings mute management.'),
      licence: 'CC-BY-4.0',
      subjectIds: [subject.id],
      visibility: 'published',
    },
    author,
  );
  expect(thread.firstPost.authorId).toBe(accountId);
  return thread;
}

async function openInventory(page: Page) {
  const response = await page.goto(stack.web + settingsPath, { waitUntil: 'commit', timeout: 120_000 });
  expect(response?.status()).toBe(200);
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
  const region = page.getByRole('region', { name: 'Muted discussions', exact: true });
  await region.getByRole('button', { name: 'Show muted discussions', exact: true }).click();
  return region;
}

async function observeOwnerRequest(since: number, method: string, path: string, status: number) {
  await browserExpect
    .poll(
      async () =>
        (await stack.sampleKernelRequests())
          .slice(since)
          .some(
            (request) =>
              !request.fixtureRequest &&
              request.authorization !== null &&
              request.method === method &&
              request.url.split('?')[0] === path &&
              request.responseStatus === status,
          ),
      { timeout: 30_000 },
    )
    .toBe(true);
}

nativeTest(
  'a fresh browser manages its own muted discussion after Content withdraws access',
  300_000,
  async () => {
    const [{ accountId: aliceId }, { accountId: bobId }] = await Promise.all([
      stack.authPersona('alice'),
      stack.authPersona('bob'),
    ]);
    expect(aliceId).not.toBe(bobId);
    const path = inventoryPath(aliceId);
    const thread = await publishOpening(aliceId);
    const seed = await stack.kernel(
      `${path}/${thread.id}`,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ muted: true }),
      },
      'alice',
    );
    expect(seed.status).toBe(200);
    expect(await seed.json()).toEqual({ muted: true });

    const freshContext = await auth.newContext('alice');
    expect((await freshContext.cookies(stack.web)).some(({ name }) => name === '__Host-rezics_session')).toBe(false);
    const alice = (await auth.signIn('alice', { context: freshContext, sessionOnly: true })).continueOnPage();
    const bob = (await auth.signIn('bob', { sessionOnly: true })).continueOnPage();
    expect(alice.context()).not.toBe(bob.context());
    await auth.settlePageApp();
    const beforeAlice = (await stack.sampleKernelRequests()).length;
    const aliceInventory = await openInventory(alice);
    const link = aliceInventory.getByRole('link', { name: initialTitle, exact: true });
    await browserExpect(link).toBeVisible({ timeout: 30_000 });
    expect(await link.getAttribute('href')).toContain(thread.id);
    await observeOwnerRequest(beforeAlice, 'GET', path, 200);

    const bobPath = inventoryPath(bobId);
    const beforeBob = (await stack.sampleKernelRequests()).length;
    const bobInventory = await openInventory(bob);
    await browserExpect(bobInventory.getByText('You have no muted discussions.', { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await browserExpect(bobInventory.getByText(initialTitle, { exact: true })).toHaveCount(0);
    await observeOwnerRequest(beforeBob, 'GET', bobPath, 200);
    expect((await stack.kernel(path, undefined, 'bob')).status).toBe(404);

    await write(
      `/v1/posts/${thread.firstPost.id}:takeDown`,
      200,
      { reason: 'Withdraw the exact opening from the mute inventory witness.' },
      { persona: 'governor' },
    );
    await aliceInventory.getByRole('button', { name: 'Refresh muted discussions', exact: true }).click();
    const withheld = aliceInventory.getByRole('listitem').filter({ hasText: 'Unavailable discussion' });
    await browserExpect(withheld).toBeVisible({ timeout: 30_000 });
    await browserExpect(aliceInventory.getByRole('link')).toHaveCount(0);
    await browserExpect(aliceInventory.getByText(initialTitle, { exact: true })).toHaveCount(0);
    expect(await aliceInventory.innerHTML()).not.toContain(thread.id);

    const beforeClear = (await stack.sampleKernelRequests()).length;
    await withheld.getByRole('button', { name: 'Unmute', exact: true }).click();
    await browserExpect(
      aliceInventory.getByText('Discussion unmuted. New notifications follow your preferences.', { exact: true }),
    ).toBeVisible({ timeout: 30_000 });
    await browserExpect(aliceInventory.getByText('You have no muted discussions.', { exact: true })).toBeVisible();
    await observeOwnerRequest(beforeClear, 'POST', `${path}:clear`, 204);
    await observeOwnerRequest(beforeClear, 'GET', path, 200);

    const readback = await stack.kernel(path, undefined, 'alice');
    expect(readback.status).toBe(200);
    expect(await readback.json()).toEqual({ viewer: { accountId: aliceId }, items: [], next: null });
  },
  lifecycle,
);
