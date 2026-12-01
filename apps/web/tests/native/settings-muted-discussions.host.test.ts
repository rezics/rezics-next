import { expect } from 'bun:test';
import type { Page } from 'playwright';
import { expect as browserExpect } from 'playwright/test';
import { routeOf } from '../../../../services/kernel/src/route/route.ts';
import { prepareNativeAuthMessages, startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { nativeAfterAll, nativeBeforeAll, NativeTestLifecycle, nativeTest } from './lifecycle.ts';
import { createNativePrivateAttachmentFixture } from './native-private-attachment-fixture.ts';
import { startNativeWebStack, type NativeWebStack } from './stack.ts';

const lifecycle = new NativeTestLifecycle('native muted discussion Settings');
const settingsPath = '/en/settings#watches';
let stack: NativeWebStack;
let auth: NativeAuthStack;

nativeBeforeAll(lifecycle, 900_000, async () => {
  await prepareNativeAuthMessages();
  stack = await startNativeWebStack();
  auth = await startAuthStack(stack, { preparedMessages: true });
});
nativeAfterAll(lifecycle, 180_000);

function inventoryPath(accountId: string): string {
  return `/v1/accounts/${accountId}/notification-mutes`;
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
    const fixture = await createNativePrivateAttachmentFixture(stack);
    const { aliceAccountId: aliceId, bobAccountId: bobId, boardId, threadId, threadTitle } = fixture;
    expect(aliceId).not.toBe(bobId);
    const path = inventoryPath(aliceId);
    const pointPath = `${path}/${threadId}`;
    const seed = await stack.kernel(
      pointPath,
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
    const link = aliceInventory.getByRole('link', { name: threadTitle, exact: true });
    await browserExpect(link).toBeVisible({ timeout: 30_000 });
    expect(await link.getAttribute('href')).toContain(threadId);
    await observeOwnerRequest(beforeAlice, 'GET', path, 200);

    const bobPath = inventoryPath(bobId);
    const beforeBob = (await stack.sampleKernelRequests()).length;
    const bobInventory = await openInventory(bob);
    await browserExpect(bobInventory.getByText('You have no muted discussions.', { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await browserExpect(bobInventory.getByText(threadTitle, { exact: true })).toHaveCount(0);
    await observeOwnerRequest(beforeBob, 'GET', bobPath, 200);
    expect((await stack.kernel(path, undefined, 'bob')).status).toBe(404);

    await fixture.revokeAliceRealmRead();
    const boardRoute = routeOf(boardId);
    if (boardRoute === null) throw new Error('The protected Board needs a native route');
    const boardRevocation = await stack.kernel(
      '/v1/grants:revoke',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) },
        body: JSON.stringify({
          resource: { route: boardRoute, id: boardId },
          subject: { kind: 'account', id: aliceId },
          actions: ['board:read'],
          valid: '(,)',
        }),
      },
      'bob',
    );
    expect(boardRevocation.status).toBe(200);
    expect((await stack.kernel(pointPath, undefined, 'alice')).status).toBe(404);
    await aliceInventory.getByRole('button', { name: 'Refresh muted discussions', exact: true }).click();
    const withheld = aliceInventory.getByRole('listitem').filter({ hasText: 'Unavailable discussion' });
    await browserExpect(withheld).toBeVisible({ timeout: 30_000 });
    await browserExpect(aliceInventory.getByRole('link')).toHaveCount(0);
    await browserExpect(aliceInventory.getByText(threadTitle, { exact: true })).toHaveCount(0);
    expect(await aliceInventory.innerHTML()).not.toContain(threadId);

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
