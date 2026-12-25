import { expect } from 'bun:test';
import type { FeedPage } from '@rezics/client';
import type { Page } from 'playwright';
import { homeFeedDestination } from '../../src/features/pages/home-feed-destination.ts';
import { m } from '../../src/paraglide/messages.js';
import { threadLocation } from '../../src/threads/thread-href.ts';
import { publishCharacterThread, type ReadingFixture } from './linked-reading-fixture.ts';
import { clickVote } from './linked-reading-reaction.ts';
import { fixtureKey, nativeFollowingJson } from './native-following-fixture.ts';
import type { NativeWebStack } from './stack.ts';

type Thread = ReadingFixture['thread'];
type Step = (action: string, run: () => Promise<void>) => Promise<void>;

/** The fixture author publishes after the follow. Only production delivery can fill this reader's inbox. */
export async function prepareFollowing(stack: NativeWebStack, fixture: ReadingFixture) {
  // These setup identities may outlive their original short-lived bearer during the public browser matrix.
  for (const actor of ['governor', 'alice', 'bob']) await stack.authPersona(actor, 'renew');
  await nativeFollowingJson(stack, 'governor', '/v1/platform/exposure/personal_library:open', {
    method: 'POST',
    key: fixtureKey(),
  });
  await nativeFollowingJson(stack, 'bob', `/v1/follows/${fixture.realmId}`, { method: 'PUT', key: fixtureKey() });
  const published = [];
  for (let index = 0; index < 24; index++) {
    const title = `Tide archive discussion ${index + 1}`;
    published.unshift(await publishCharacterThread(stack, fixture.realmId, fixture.character.id, title));
  }
  const start = performance.now();
  let attempts = 0;
  let count = 0;
  let ready = false;
  const read = async (cursor?: string) => {
    const query = new URLSearchParams({ stream: 'following', limit: '20' });
    if (cursor !== undefined) query.set('cursor', cursor);
    attempts++;
    return nativeFollowingJson<FeedPage>(stack, 'bob', `/v1/feedItems?${query}`);
  };
  const matches = (page: FeedPage, threads: Thread[]) =>
    page.sources.following === 'ready' &&
    threads.every((thread, i) => {
      const row = page.feedItems[i];
      return row?.source === 'following' && row.key.kind === 'thread' && row.key.id === thread.id;
    });
  try {
    while (performance.now() - start < 120_000) {
      const first = await read();
      count = first.feedItems.length;
      if (first.next && matches(first, published.slice(0, 20))) {
        const second = await read(first.next);
        const remaining = published.slice(20);
        if (matches(second, remaining)) {
          // Earlier Realm activity can fill the rest of the second page, including exact reply links.
          const older = second.feedItems.slice(remaining.length).map((item) => {
            const href = homeFeedDestination(item, 'en');
            if (item.source !== 'following' || !href) throw new Error('Invalid older Following destination');
            return href;
          });
          ready = true;
          return { newest: published, older };
        }
      }
      await Bun.sleep(750);
    }
    throw new Error('The real worker has not delivered both Following pages in native order');
  } finally {
    console.info(
      'linked-reading-inbox',
      JSON.stringify({ count, attempts, ready, afterLastPublishMs: performance.now() - start }),
    );
  }
}

async function frame(page: Page) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

export async function followAndReturn(
  stack: NativeWebStack,
  page: Page,
  { newest, older }: Awaited<ReturnType<typeof prepareFollowing>>,
  device: 'desktop' | 'phone',
  visit: number,
  step: Step,
) {
  const home = page.locator('[data-home-feed-mounted="true"]');
  const following = home.getByRole('button', { name: m.home_feed_following({}, { locale: 'en' }), exact: true });
  const rows = home.locator('[data-feed-source="following"]');
  const title = (thread: Thread) => rows.getByRole('link', { name: thread.title, exact: true });
  const target = newest[(device === 'phone' ? 10 : 14) + visit]!;
  const link = title(target);
  const homeUrl = page.url();
  const expectThreads = async (threads: Thread[], tail: string[] = []) => {
    await title(threads[0]!).waitFor({ state: 'visible' });
    expect(page.url()).toBe(homeUrl);
    expect(await following.getAttribute('aria-pressed')).toBe('true');
    const destinations = await rows.evaluateAll((cells) =>
      cells.map((node) => node.querySelector('a[data-content-item-link="home-activity"]')?.getAttribute('href')),
    );
    expect(destinations).toEqual([...threads.map((thread) => threadLocation('en', thread)), ...tail]);
  };
  const first = () => expectThreads(newest.slice(0, 20));
  await step('following', async () => {
    await following.click();
    await first();
  });
  await step('continue-following', async () => {
    const entries = await page.evaluate(() => history.length);
    await rows.nth(18).evaluate((node) => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await title(newest[20]!).waitFor({ state: 'visible' });
    await expectThreads(newest, older);
    expect(await link.count()).toBe(1);
    expect(await page.evaluate(() => history.length)).toBe(entries);
  });
  await link.evaluate((node) => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
  if (device === 'desktop') await link.focus();
  await frame(page);
  const position = () =>
    link.evaluate((node) => {
      const { top, bottom } = node.getBoundingClientRect();
      return { focused: node === document.activeElement, top, scrollY, inView: top < innerHeight && bottom > 0 };
    });
  const before = await position();
  expect(before.inView).toBe(true);
  await step('thread', async () => {
    if (device === 'desktop') await link.press('Enter');
    else await link.tap();
    await page.waitForURL(new URL(threadLocation('en', target), homeUrl).href);
    await page.locator(`#post-${target.firstPost.id}`).waitFor({ state: 'visible' });
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
  });
  let voteFailure: unknown;
  try {
    await step('thread-upvote', async () => {
      const choice = page
        .locator(`#post-${target.firstPost.id} [data-slot="reactions"] button[aria-label^="Upvote"]`)
        .first();
      await clickVote(page, choice, device);
      const current = await nativeFollowingJson<{ thread: { id: string; viewerReaction: string | null } }>(
        stack,
        'bob',
        `/v1/threads/${target.id}`,
      );
      expect(current.thread).toMatchObject({ id: target.id, viewerReaction: 'upvote' });
    });
  } catch (error) {
    // A vote failure must not erase the independent Back, focus and scroll observations.
    voteFailure = error;
  }
  await step('back-to-voted-thread', async () => {
    await page.goBack({ waitUntil: 'commit' });
    await first();
    const row = rows.filter({ has: page.getByRole('link', { name: target.title, exact: true }) });
    const selected = row.locator('button[aria-label^="Upvote"][aria-pressed="true"]');
    await frame(page);
    const after = await position();
    console.info(
      'linked-reading-return',
      JSON.stringify({ device, visit, before, after, deltaPx: after.top - before.top }),
    );
    if (!voteFailure) await selected.first().waitFor({ state: 'visible' });
    expect(after.inView).toBe(true);
    expect(Math.abs(after.top - before.top)).toBeLessThanOrEqual(8);
    if (before.focused) expect(after.focused).toBe(true);
    expect(voteFailure).toBeUndefined();
  });
}
