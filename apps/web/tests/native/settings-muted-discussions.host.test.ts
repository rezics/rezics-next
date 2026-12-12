import { expect } from 'bun:test';
import type { Page } from 'playwright';
import { expect as browserExpect } from 'playwright/test';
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

async function showInventory(page: Page) {
  await browserExpect(page).toHaveURL(stack.web + settingsPath, { timeout: 120_000 });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
  const region = page.getByRole('region', { name: 'Muted discussions', exact: true });
  await region.getByRole('button', { name: 'Show muted discussions', exact: true }).click();
  return region;
}

async function expectMuteRequests(since: number, expected: string[]) {
  await stack.syncKernelRequests();
  const requests = stack
    .kernelRequests()
    .slice(since)
    .filter((request) => !request.fixtureRequest && request.url.includes('/notification-mutes'));
  for (const request of requests) expect(request.authorization).not.toBeNull();
  const observed = requests.map(({ method, url, responseStatus }) => `${method} ${url.split('?')[0]} ${responseStatus}`);
  expect(observed).toEqual(expected);
}

nativeTest(
  'a fresh browser manages its own muted discussion after Content withdraws access',
  300_000,
  async () => {
    const fixture = await createNativePrivateAttachmentFixture(stack);
    const { aliceAccountId: aliceId, bobAccountId: bobId, threadId, threadTitle } = fixture;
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
    await alice.bringToFront();
    const thread = await alice.goto(fixture.threadUrl, { waitUntil: 'commit', timeout: 120_000 });
    expect(thread?.status()).toBe(200);
    await alice.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
    await alice.locator('[data-slot="conversation-opening"] button[data-slot="content-action-trigger"]').click();
    await alice.getByText('Discussion controls', { exact: true }).click();
    await alice.getByRole('button', { name: 'Discussion notifications', exact: true }).click();
    await browserExpect(alice.getByRole('button', { name: 'Unmute discussion', exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await alice.getByRole('link', { name: 'Muted discussions', exact: true }).click();
    const aliceInventory = await showInventory(alice);
    const link = aliceInventory.getByRole('link', { name: threadTitle, exact: true });
    await browserExpect(link).toBeVisible({ timeout: 30_000 });
    await browserExpect(link).toHaveAttribute('href', new URL(fixture.threadUrl).pathname);
    await expectMuteRequests(beforeAlice, [`GET ${pointPath} 200`, `GET ${path} 200`]);

    const bobPath = inventoryPath(bobId);
    const beforeBob = (await stack.sampleKernelRequests()).length;
    const settings = await bob.goto(stack.web + settingsPath, { waitUntil: 'commit', timeout: 120_000 });
    expect(settings?.status()).toBe(200);
    const bobInventory = await showInventory(bob);
    await browserExpect(bobInventory.getByText('You have no muted discussions.', { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await browserExpect(bobInventory.getByText(threadTitle, { exact: true })).toHaveCount(0);
    await expectMuteRequests(beforeBob, [`GET ${bobPath} 200`]);
    expect((await stack.kernel(path, undefined, 'bob')).status).toBe(404);

    await fixture.revokeAliceRealmRead();
    expect((await stack.kernel(pointPath, undefined, 'alice')).status).toBe(404);
    const beforeRefresh = (await stack.sampleKernelRequests()).length;
    const refresh = aliceInventory.getByRole('button', { name: 'Refresh muted discussions', exact: true });
    await refresh.click();
    const withheld = aliceInventory.getByRole('listitem').filter({ hasText: 'Unavailable discussion' });
    await browserExpect(withheld).toBeVisible({ timeout: 30_000 });
    await browserExpect(aliceInventory.getByRole('link')).toHaveCount(0);
    const markup = await aliceInventory.innerHTML();
    expect(markup).not.toContain(threadId);
    expect(markup).not.toContain(threadTitle);
    await expectMuteRequests(beforeRefresh, [`GET ${path} 200`]);

    const beforeClear = (await stack.sampleKernelRequests()).length;
    await withheld.getByRole('button', { name: 'Unmute', exact: true }).press('Enter');
    await browserExpect(
      aliceInventory.getByText('Discussion unmuted. New notifications follow your preferences.', { exact: true }),
    ).toBeVisible({ timeout: 30_000 });
    await browserExpect(aliceInventory.getByText('You have no muted discussions.', { exact: true })).toBeVisible();
    await browserExpect(refresh).toBeFocused();
    await expectMuteRequests(beforeClear, [`POST ${path}:clear 204`, `GET ${path} 200`]);

    const readback = await stack.kernel(path, undefined, 'alice');
    expect(readback.status).toBe(200);
    expect(await readback.json()).toEqual({ viewer: { accountId: aliceId }, items: [], next: null });
  },
  lifecycle,
);
