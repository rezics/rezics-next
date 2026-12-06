import { expect } from 'bun:test';
import { nativeTest } from './lifecycle.ts';
import { startNativeModerationFixture } from './native-moderation-fixture.ts';

nativeTest('a Board moderator finds their exact reports queue from Staff tools', 600_000, async () => {
  const { stack, auth, boardId, realmId, unrelatedBoardId } = await startNativeModerationFixture();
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
    await page.waitForURL((url) => url.pathname === workbenchPath && !url.searchParams.has('board'));
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });

    const directory = page.getByRole('heading', { name: 'Available moderation queues', exact: true }).locator('..');
    const board = directory.getByRole('link', { name: 'Open Moderation reports board', exact: true });
    await board.waitFor({ state: 'visible' });
    expect(await board.getAttribute('href')).toBe(`/en/audiences/${boardId}`);
    expect(await directory.getByRole('heading', { level: 3 }).allTextContents()).toEqual(['Moderation reports board']);
    expect(await directory.locator(`a[href="/en/audiences/${unrelatedBoardId}"]`).count()).toBe(0);
    expect(await directory.getByRole('link', { name: 'Open Global catalogue', exact: true }).count()).toBe(0);

    const reports = directory.getByRole('link', { name: 'Moderation reports board: Submitted reports', exact: true });
    const exactQueue = (url: URL) =>
      url.pathname === workbenchPath &&
      url.searchParams.get('board') === boardId &&
      url.searchParams.get('realm') === realmId &&
      url.searchParams.get('directory') === 'true' &&
      !url.searchParams.has('scope');
    const href = await reports.getAttribute('href');
    expect(href && exactQueue(new URL(href, stack.web))).toBe(true);
    await reports.click();
    await page.waitForURL(exactQueue);
    await page.getByRole('heading', { name: 'Submitted reports', exact: true }).waitFor({ state: 'visible' });
    await page.getByText('Queue access checked', { exact: true }).waitFor({ state: 'visible' });
    await page.getByText(boardId, { exact: true }).waitFor({ state: 'visible' });

    await stack.syncKernelRequests();
    const nativeReads = stack
      .kernelRequests()
      .filter((request) => request.method === 'GET' && !request.fixtureRequest && request.responseStatus === 200)
      .map(({ url }) => url.split('?')[0]);
    expect(nativeReads).toContain('/v1/me/moderation-directory');
    expect(nativeReads).toContain(`/v1/audiences/${boardId}/reports`);
    expect(nativeReads).not.toContain(`/v1/audiences/${unrelatedBoardId}/reports`);
  } finally {
    await context.close();
  }
});
