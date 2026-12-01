import { expect } from 'bun:test';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { prepareNativeAuthMessages, startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { startNativeWebStack, type NativeWebStack } from './stack.ts';

const lifecycle = new NativeTestLifecycle('exact account staff entry');
let stack: NativeWebStack;
let auth: NativeAuthStack;

nativeBeforeAll(lifecycle, 600_000, async () => {
  await prepareNativeAuthMessages();
  stack = await startNativeWebStack();
  auth = await startAuthStack(stack, { preparedMessages: true, useHeadlessShell: true });
});
nativeAfterAll(lifecycle, 180_000);

nativeTest(
  'the exact public account opens the admitted lifecycle review without an erasure link',
  240_000,
  async () => {
    const [{ accountId }, { accountId: staffId }] = await Promise.all([
      stack.authPersona('alice'),
      stack.authPersona('bob'),
    ]);
    const identityResponse = await stack.kernel(`/v1/accounts?ids=${encodeURIComponent(accountId)}`);
    expect(identityResponse.status).toBe(200);
    const identity = (await identityResponse.json()) as { accounts: { id: string; handle: string }[] };
    expect(identity.accounts).toHaveLength(1);
    expect(identity.accounts[0]?.id).toBe(accountId);
    const handle = identity.accounts[0]?.handle;
    if (!handle) throw new Error('The exact public target has no handle');

    const grant = await stack.kernel(
      '/v1/grants',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) },
        body: JSON.stringify({
          resource: { route: 0, id: PAGE_GLOBAL_CONTEXT },
          subject: { kind: 'account', id: staffId },
          actions: ['account:suspend'],
          valid: '(,)',
        }),
      },
      'governor',
    );
    expect(grant.ok).toBe(true);
    await grant.body?.cancel();

    const path = `/en/@${encodeURIComponent(handle)}`;
    const address = `/en/platform/accounts/${accountId}`;
    const journey = await auth.signIn('bob', { returnTo: path, sessionOnly: true });
    const page = journey.continueOnPage();
    if ('settlePageApp' in auth && typeof auth.settlePageApp === 'function') await auth.settlePageApp();
    const profile = await page.goto(stack.web + path, { waitUntil: 'domcontentloaded' });
    expect(profile?.status()).toBe(200);
    expect(await profile?.text()).not.toContain(`href="${address}"`);
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
    const link = page.getByRole('link', { name: 'Account access', exact: true });
    await link.waitFor({ state: 'visible' });
    expect(await link.getAttribute('href')).toBe(address);
    expect(await page.getByRole('link', { name: 'Account deletion progress', exact: true }).count()).toBe(0);
    await link.click();
    await page.waitForURL(stack.web + address);
    await page.getByRole('heading', { name: 'Account access', exact: true }).waitFor({ state: 'visible' });
    await page.getByText(`@${handle}`, { exact: true }).first().waitFor({ state: 'visible' });
  },
  lifecycle,
);
