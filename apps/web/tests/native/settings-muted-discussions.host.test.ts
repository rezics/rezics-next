import { afterAll, expect } from 'bun:test';
import type { Page } from 'playwright';
import { expect as browserExpect } from 'playwright/test';
import { nativeAfterAll, nativeBeforeAll, NativeTestLifecycle, nativeTest } from './lifecycle.ts';
import { startNativeNotificationFixture, type NativeNotificationFixture } from './native-notifications-fixture.ts';

const lifecycle = new NativeTestLifecycle('native muted discussion Settings');
const settingsPath = '/en/settings#watches';
const initialTitle = 'Private mute inventory browser witness';
let fixture: NativeNotificationFixture;

nativeBeforeAll(lifecycle, 300_000, async () => {
  fixture = await startNativeNotificationFixture();
});
afterAll(async () => {
  await fixture?.close();
}, 180_000);
nativeAfterAll(lifecycle, 180_000);

function inventoryPath(accountId: string): string {
  return `/v1/accounts/${accountId}/notification-mutes`;
}

async function openInventory(page: Page) {
  const response = await page.goto(fixture.stack.web + settingsPath, { waitUntil: 'commit', timeout: 120_000 });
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
        (await fixture.stack.sampleKernelRequests())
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
    const { stack, auth, aliceId, bobId, aliceJourney, bobJourney } = fixture;
    const path = inventoryPath(aliceId);
    const thread = await fixture.createThread('alice', initialTitle);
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
    expect(freshContext).not.toBe(aliceJourney.context);
    expect((await freshContext.cookies(stack.web)).some(({ name }) => name === '__Host-rezics_session')).toBe(false);
    const alice = (await auth.signIn('alice', { context: freshContext, sessionOnly: true })).continueOnPage();
    await auth.settlePageApp();
    const beforeAlice = (await stack.sampleKernelRequests()).length;
    const aliceInventory = await openInventory(alice);
    const link = aliceInventory.getByRole('link', { name: initialTitle, exact: true });
    await browserExpect(link).toBeVisible({ timeout: 30_000 });
    expect(await link.getAttribute('href')).toContain(thread.id);
    await observeOwnerRequest(beforeAlice, 'GET', path, 200);

    const bobPath = inventoryPath(bobId);
    const beforeBob = (await stack.sampleKernelRequests()).length;
    const bobInventory = await openInventory(bobJourney.continueOnPage());
    await browserExpect(bobInventory.getByText('You have no muted discussions.', { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await browserExpect(bobInventory.getByText(initialTitle, { exact: true })).toHaveCount(0);
    await observeOwnerRequest(beforeBob, 'GET', bobPath, 200);
    expect((await stack.kernel(path, undefined, 'bob')).status).toBe(404);

    await fixture.takeDownThread(thread, 'Withdraw the exact discussion from the mute inventory witness.');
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
