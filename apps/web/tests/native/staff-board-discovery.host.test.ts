import { expect } from 'bun:test';
import { nativeTest } from './lifecycle.ts';
import { startNativeModerationFixture } from './native-moderation-fixture.ts';

nativeTest('a Realm moderator finds only their discussion reports queue from Staff tools', 600_000, async () => {
  const { stack, auth, realmId, unrelatedRealmId } = await startNativeModerationFixture();
  const staffPath = '/en/platform/staff';
  const workbenchPath = '/en/moderation/workbench';
  const context = await auth.newContext('appeal-moderator');
  try {
    const journey = await auth.signIn('appeal-moderator', {
      context,
      sessionOnly: true,
      returnTo: staffPath,
    });
    const page = journey.continueOnPage();
    page.setDefaultTimeout(45_000);
    const response = await page.goto(stack.web + staffPath, { waitUntil: 'domcontentloaded' });
    expect(response?.status()).toBe(200);

    const tools = page.getByRole('region', { name: 'Staff tools', exact: true });
    const workbench = tools.getByRole('link', { name: 'Moderator workbench', exact: true });
    await workbench.waitFor({ state: 'visible' });
    expect(await workbench.getAttribute('href')).toBe(workbenchPath);
    expect(await tools.getByRole('link', { name: 'Open catalogue reports', exact: true }).count()).toBe(0);
    await workbench.click();
    await page.waitForURL((url) => url.pathname === workbenchPath && !url.searchParams.has('place'));
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });

    const directory = page.getByRole('heading', { name: 'Available moderation queues', exact: true }).locator('..');
    const realm = directory.getByRole('link', { name: 'Open Moderation reports Realm', exact: true });
    await realm.waitFor({ state: 'visible' });
    expect(await realm.getAttribute('href')).toBe(`/en/realms/${realmId}`);
    expect(await directory.getByRole('heading', { level: 3 }).allTextContents()).toEqual(['Moderation reports Realm']);
    expect(await directory.locator(`a[href="/en/realms/${unrelatedRealmId}"]`).count()).toBe(0);
    expect(await directory.getByRole('link', { name: 'Open Catalogue', exact: true }).count()).toBe(0);

    const reports = directory.getByRole('link', { name: 'Moderation reports Realm: Submitted reports', exact: true });
    const exactQueue = (url: URL) =>
      url.pathname === workbenchPath &&
      url.searchParams.get('place') === realmId &&
      url.searchParams.get('realm') === realmId &&
      url.searchParams.get('queue') === 'reports' &&
      !url.searchParams.has('publicationKind') &&
      url.searchParams.get('directory') === 'true' &&
      !url.searchParams.has('scope');
    const href = await reports.getAttribute('href');
    expect(href && exactQueue(new URL(href, stack.web))).toBe(true);
    await reports.click();
    await page.waitForURL(exactQueue);
    await page.getByRole('heading', { name: 'Submitted reports', exact: true }).waitFor({ state: 'visible' });
    await page.getByText('Queue access checked', { exact: true }).waitFor({ state: 'visible' });
    await page.getByText(realmId, { exact: true }).waitFor({ state: 'visible' });

    await stack.syncKernelRequests();
    const nativeReads = stack
      .kernelRequests()
      .filter((request) => request.method === 'GET' && !request.fixtureRequest)
      .map(({ url, responseStatus }) => ({ url: new URL(url, stack.web), responseStatus }));
    const reportsPath = (id: string) => `/v1/publication-places/${id}/reports`;
    expect(
      nativeReads.some(
        ({ url, responseStatus }) => url.pathname === '/v1/me/moderation-directory' && responseStatus === 200,
      ),
    ).toBe(true);
    expect(
      nativeReads.some(
        ({ url, responseStatus }) =>
          url.pathname === reportsPath(realmId) &&
          url.searchParams.get('kind') === 'discussion' &&
          responseStatus === 200,
      ),
    ).toBe(true);
    expect(nativeReads.some(({ url }) => url.pathname === reportsPath(unrelatedRealmId))).toBe(false);

    // A direct request for the other public Realm must still conceal its queue.
    const refused = await stack.kernel(`${reportsPath(unrelatedRealmId)}?kind=discussion`, {}, 'appeal-moderator');
    expect(refused.status).toBe(404);
  } finally {
    await context.close();
  }
});
