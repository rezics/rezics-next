import { expect } from 'bun:test';
import type { Page, Route } from 'playwright';
import { expect as browserExpect } from 'playwright/test';
import { decodeInboxNotice, type ResolvedNotice } from '../../src/inbox/inbox-decode';
import type { NativeNotificationFixture } from './native-notifications-fixture';

export async function followAcknowledgedMention(
  fixture: NativeNotificationFixture,
  page: Page,
  actor: 'alice' | 'bob',
  notice: ResolvedNotice,
) {
  const { stack } = fixture;
  const accountId = actor === 'alice' ? fixture.aliceId : fixture.bobId;
  const resource = `/v1/accounts/${accountId}/notifications/${notice.id}`;
  const unread = async () => {
    const response = await stack.kernel(resource, undefined, actor);
    expect(response.status).toBe(200);
    return decodeInboxNotice(await response.json(), accountId, notice.id).unread;
  };
  if (notice.kind !== 'mention' || !notice.href || !notice.postId) throw new Error('Expected a delivered post mention');

  const before = (await stack.sampleKernelRequests()).length;
  const filter = '/en/inbox?selection=unread&kind=mention';
  await page.goto(new URL(filter, stack.web).href, { waitUntil: 'domcontentloaded' });
  const row = page.locator(`[data-notice-id="${notice.id}"]`);
  await browserExpect(row).toHaveAttribute('data-unread', 'true');
  const group = row.locator('xpath=ancestor::details[@data-inbox-conversation and not(@open)]/summary');
  if (await group.count()) await group.click();
  const options = row.locator('[data-inbox-reason]');
  await options.focus();
  await page.keyboard.press('Enter');
  const details = page.getByRole('dialog').getByRole('link', { name: 'Notification details', exact: true });
  await browserExpect(details).toBeVisible();
  await details.focus();
  await page.keyboard.press('Enter');
  const address = new URL('/en/inbox/notice', stack.web);
  address.search = new URLSearchParams({ noticeId: notice.id, selection: 'unread', kind: 'mention' }).toString();
  await browserExpect(page).toHaveURL(address.href);
  await browserExpect(page.getByRole('link', { name: 'Back to inbox', exact: true })).toHaveAttribute('href', filter);
  const mark = page.getByRole('button', { name: 'Mark as read', exact: true });
  await browserExpect(mark).toBeEnabled();
  expect(await unread()).toBe(true);

  const release = Promise.withResolvers<void>();
  let received = false;
  const holdReply = async (route: Route) => {
    const request = route.request();
    if (request.method() !== 'POST' || !request.postData()?.includes(notice.id)) return route.continue();
    const response = await route.fetch();
    received = true;
    await release.promise;
    await route.fulfill({ response });
  };
  const pattern = '**/_serverFn/**';
  await page.route(pattern, holdReply);
  try {
    await mark.focus();
    await page.keyboard.press('Enter');
    await browserExpect.poll(() => received).toBe(true);
    const pending = page.getByRole('button', { name: 'Marking as read…', exact: true });
    await browserExpect(pending).toBeFocused();
    await browserExpect(pending).toBeDisabled();
    expect(await unread()).toBe(false);
    await page.keyboard.press('Enter');
    release.resolve();
    const destination = page.getByRole('link', { name: 'Open post', exact: true });
    await browserExpect(destination).toBeFocused();
    await browserExpect(destination).toHaveAttribute('href', notice.href);
    await page.keyboard.press('Enter');
    await browserExpect(page).toHaveURL(new URL(notice.href, stack.web).href);
    await browserExpect(page.locator(`[id="post-${notice.postId}"]`)).toBeVisible();
  } finally {
    release.resolve();
    await page.unroute(pattern, holdReply);
  }

  await stack.refreshKernelRequests();
  const browserRequests = stack
    .kernelRequests()
    .slice(before)
    .filter((request) => !request.fixtureRequest);
  const reads = browserRequests.filter(({ method, url }) => method === 'GET' && url === resource);
  expect(reads.map(({ responseStatus }) => responseStatus)).toEqual([200]);
  const writes = browserRequests.filter(({ method, url }) => method === 'POST' && url.includes('/notifications'));
  expect(
    writes.map(({ url, responseStatus, idempotencyKey }) => [url, responseStatus, Boolean(idempotencyKey)]),
  ).toEqual([[`${resource}:markSeen`, 204, true]]);
}
