import { expect, setDefaultTimeout } from 'bun:test';
import { isDeepStrictEqual } from 'node:util';
import type { FeedPage } from '@rezics/client';
import type { Page } from 'playwright';
import { fromPlainText } from '@rezics/document';
import { expect as browserExpect } from 'playwright/test';
import { PLATFORM_RESOURCE } from '../../../../services/kernel/src/access/bootstrap-governance.ts';
import { m } from '../../src/paraglide/messages.js';
import { threadLocation } from '../../src/threads/thread-href.ts';
import { waitForRealmMembership } from './native-realms-spaces-fixture.ts';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import {
  createAddressedFollowingRealm,
  createFollowingRealm,
  fixtureKey,
  nativeFollowingJson,
  readAllNativeFollows,
} from './native-following-fixture.ts';
import { bundledWebFixtureTimeoutMs, startNativeWebStack, type NativeWebStack } from './stack.ts';

setDefaultTimeout(900_000);

const lifecycle = new NativeTestLifecycle('Realm Following');
const en = { locale: 'en' } as const;
let stack: NativeWebStack;
let auth: NativeAuthStack;

nativeBeforeAll(lifecycle, bundledWebFixtureTimeoutMs + 120_000, async () => {
  stack = await startNativeWebStack({ bundledClient: true });
  auth = await startAuthStack(stack);
  await write('governor', '/v1/platform/exposure/personal_library:open');
  await write('governor', '/v1/platform/exposure/reading_progress:open');
  const reader = await stack.authPersona('alice');
  await write('governor', '/v1/grants', {
    resource: PLATFORM_RESOURCE,
    subject: { kind: 'account', id: reader.accountId },
    actions: ['gate:content_favorites'],
    valid: '(,)',
  });
  const { accountId } = await stack.authPersona('bob');
  const key = fixtureKey();
  await nativeFollowingJson(stack, 'governor', `/v1/accounts/${accountId}:setRateTier`, {
    method: 'POST',
    key,
    body: { key, tier: 'trusted' },
  });
  await write('governor', '/v1/grants', {
    resource: PLATFORM_RESOURCE,
    subject: { kind: 'account', id: accountId },
    actions: ['realm:create'],
    valid: '(,)',
  });
});
nativeAfterAll(lifecycle, 180_000);

function write<T>(persona: string, path: string, body?: unknown) {
  return nativeFollowingJson<T>(stack, persona, path, {
    method: 'POST',
    key: fixtureKey(),
    ...(body === undefined ? {} : { body }),
  });
}

async function waitFor<T>(observe: () => Promise<T | undefined>, reason: string, timeoutMs = 30_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const result = await observe();
    if (result !== undefined) return result;
    await Bun.sleep(350);
  }
  throw new Error(reason);
}

async function joinPublisher(realmId: string) {
  const membership = await nativeFollowingJson<{ state: string }>(stack, 'bob', `/v1/realms/${realmId}/members/me`);
  if (membership.state !== 'member') await write('bob', `/v1/realms/${realmId}/membership`);
  await waitForRealmMembership(stack, realmId, 'bob', 'member');
}

async function publish(placeId: string, title: string) {
  const { thread } = await write<{ thread: { id: string; placeId: string } }>('bob', '/v1/threads', {
    placeId,
    title,
    body: fromPlainText('The publisher is not the follower.'),
    licence: 'CC-BY-4.0',
    visibility: 'published',
  });
  expect(thread.placeId).toBe(placeId);
  return thread;
}

function realmActions(page: Page, title: string) {
  return page
    .locator('[data-slot="community-home-actions"]')
    .getByRole('button', { name: `${m.report_more({}, en)}: ${title}`, exact: true });
}

nativeTest(
  'following a Realm without joining delivers a new thread to Home Following, and unfollowing removes it',
  300_000,
  async () => {
    const { realm, address, suffix } = await createAddressedFollowingRealm(stack, 'Reader public Realm');
    await joinPublisher(realm.realmId);
    const realmPath = `/en/realms/${realm.realmId}`;
    const journey = await auth.signIn('alice', { returnTo: realmPath });
    const realmPage = journey.continueOnPage();
    realmPage.setDefaultTimeout(30_000);
    await realmPage.waitForURL((url) => url.pathname === `/en/realms/by-address/${address}`);
    const membership = realmPage.locator('[data-member-state="none"]');
    await membership.waitFor({ state: 'visible' });
    const subscriptions = async () =>
      (await readAllNativeFollows(stack, 'alice'))
        .flatMap(({ follows }) => follows)
        .filter(({ state }) => state === 'following');
    expect(await subscriptions()).toHaveLength(0);
    const more = realmActions(realmPage, realm.title);
    const bell = realmPage.getByRole('button', { name: m.realm_follow_notifications({}, en), exact: true });
    await more.click();
    await realmPage.getByRole('menuitem', { name: m.library_follow({}, en), exact: true }).click();
    await bell.waitFor({ state: 'visible' });
    const edges = await waitFor(async () => {
      const records = await subscriptions();
      return records.some(({ targetId }) => targetId === realm.realmId) ? records : undefined;
    }, 'The Realm page did not produce an explicit follow for it');
    expect(edges.map(({ targetId, targetType, reason }) => ({ targetId, targetType, reason }))).toEqual([
      { targetId: realm.realmId, targetType: 'realm', reason: 'explicit' },
    ]);
    expect(await membership.isVisible()).toBe(true);

    // Publish only after the follow. No fixture writes a feed row or follows the thread.
    const title = `An update from the Realm ${suffix}`;
    const thread = await publish(realm.realmId, title);
    const readThreadFromFeed = async () => {
      const page = await nativeFollowingJson<FeedPage>(stack, 'alice', '/v1/feedItems?stream=following&limit=20');
      return {
        ready: page.sources.following === 'ready',
        found: page.feedItems.some(
          ({ source, key }) => source === 'following' && key.kind === 'thread' && key.id === thread.id,
        ),
      };
    };
    await waitFor(
      async () => {
        const feed = await readThreadFromFeed();
        return feed.ready && feed.found ? true : undefined;
      },
      'The real worker did not deliver the published thread through the followed Realm',
      90_000,
    );

    const openFollowing = async () => {
      const page = await journey.context.newPage();
      page.setDefaultTimeout(30_000);
      const response = await page.goto(new URL('/en/', stack.web).href, { waitUntil: 'domcontentloaded' });
      expect(response?.status()).toBe(200);
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
      const following = page.getByRole('button', { name: m.home_feed_following({}, en), exact: true });
      if ((await following.getAttribute('aria-pressed')) !== 'true') await following.click();
      expect(await following.getAttribute('aria-pressed')).toBe('true');
      return page;
    };
    const home = await openFollowing();
    const delivered = home.getByRole('link', { name: title, exact: true });
    await delivered.waitFor({ state: 'visible' });
    expect(await delivered.getAttribute('href')).toBe(threadLocation('en', { id: thread.id, title }));

    // First use and reopen must work with a single keyboard gesture. No Save or Watch is submitted.
    const row = home.locator('[data-feed-source="following"]').filter({
      has: home.getByRole('link', { name: title, exact: true }),
    });
    const save = row.locator('button[data-slot="feed-save"]');
    const cardMenu = row.getByRole('button', { name: `More actions: ${title}`, exact: true });
    const picker = home.getByRole('dialog', { name: m.favorites_save_to({}, en), exact: true });
    const watch = home.getByRole('dialog', { name: 'Watch', exact: true });
    for (let attempt = 0; attempt < 2; attempt++) {
      await save.press('Enter');
      await browserExpect(picker).toBeVisible();
      await browserExpect(picker.getByRole('radio', { name: m.favorites_heading({}, en) })).toBeChecked();
      await browserExpect(picker.getByRole('button', { name: m.favorites_save({}, en), exact: true })).toBeEnabled();
      if (attempt === 0) await home.keyboard.press('Escape');
      else await picker.getByRole('button', { name: m.action_cancel({}, en) }).press('Enter');
      await browserExpect(picker).toBeHidden();
      await browserExpect(save).toBeFocused();

      await cardMenu.press('Enter');
      await home.getByRole('menuitem', { name: 'Watch', exact: true }).press('Enter');
      await browserExpect(watch).toBeVisible();
      await browserExpect(watch).toContainText(title);
      await home.keyboard.press('Escape');
      await browserExpect(watch).toBeHidden();
      await browserExpect(cardMenu).toBeFocused();
    }

    // The card saves the discussion. Its opening post remains a separate destination.
    await save.click();
    await picker.getByRole('button', { name: m.favorites_save({}, en), exact: true }).click();
    await browserExpect(save).toBeFocused();
    const discussion = await journey.context.newPage();
    try {
      await discussion.goto(new URL(threadLocation('en', { id: thread.id, title }), stack.web).href);
      const opening = discussion.locator('[data-slot="conversation-opening"]');
      await browserExpect(opening.locator('[data-slot="thread-save"]')).toHaveAccessibleName(m.favorites_save({}, en));
      await opening.locator('button[data-slot="content-action-trigger"]').click();
      await discussion.getByText(m.conversation_reader_tools({}, en), { exact: true }).click();
      const header = discussion.locator('[data-slot="thread-reader-actions"] [data-slot="thread-save"]');
      await browserExpect(header).toHaveAccessibleName(m.favorites_saved({}, en));
      await header.press('Enter');
      const edit = discussion.getByRole('dialog', { name: m.favorites_save_to({}, en) });
      await edit.getByRole('button', { name: m.favorites_unsave({}, en), exact: true }).click();
      await browserExpect(header).toBeFocused();
      await browserExpect(header).toHaveAccessibleName(m.favorites_save({}, en));
    } finally {
      await discussion.close();
    }

    // Establish a fresh native read only after the item was positively observed.
    await bell.click();
    await realmPage.getByRole('menuitem', { name: m.library_follow_unfollow({}, en), exact: true }).click();
    await bell.waitFor({ state: 'hidden' });
    await waitFor(async () => {
      const feed = await readThreadFromFeed();
      return feed.ready && !feed.found && (await subscriptions()).length === 0 ? true : undefined;
    }, 'Unfollowing did not remove the previously delivered thread from a fresh, ready Following response');
    expect(await membership.isVisible()).toBe(true);
    // Exercise the persisted-document handler without depending on Chromium's BFCache eligibility.
    await home.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await home.getByText(m.home_empty_following_title({}, en), { exact: true }).waitFor({ state: 'visible' });
    const selected = home.getByRole('button', { name: m.home_feed_following({}, en), exact: true });
    await browserExpect(selected).toHaveAttribute('aria-pressed', 'true');
    expect(await delivered.count()).toBe(0);
    await home.close();
    const freshHome = await openFollowing();
    await freshHome.getByText(m.home_empty_following_title({}, en), { exact: true }).waitFor({ state: 'visible' });
    expect(await freshHome.getByRole('link', { name: title, exact: true }).count()).toBe(0);
  },
  lifecycle,
);

nativeTest(
  '16C Realm Following: same-tab Back rereads the Realms window and restores row focus before unfollow',
  300_000,
  async () => {
    const viewer = 'editor';
    const { realm, address } = await createAddressedFollowingRealm(stack, 'Reader public Realm');
    const { realmId } = realm;
    const realmUrl = new URL(`/en/realms/by-address/${address}`, stack.web).href;
    const followPath = `/v1/follows/${realm.realmId}`;
    const membershipPath = `/v1/realms/${realmId}/membership`;
    const readMembership = () =>
      nativeFollowingJson<{ state: string }>(stack, viewer, `/v1/realms/${realmId}/members/me`);
    const readFollow = () =>
      nativeFollowingJson<{ follow: { targetId: string; state: string; reason: string } }>(stack, viewer, followPath);

    // Cross the real 20-row Realms boundary by placing newer follow edges before the Realm edge.
    // Create the fillers before sign-in so the browser only waits for the follow journey.
    const fillerIds: string[] = [];
    for (let index = 1; index <= 20; index++) {
      const filler = await createFollowingRealm(stack, `Following window Realm ${index}`);
      fillerIds.push(filler.realmId);
    }

    const journey = await auth.signIn(viewer, { returnTo: `/en/realms/${realmId}` });
    const page = journey.continueOnPage();
    page.setDefaultTimeout(30_000);
    const membership = page.locator('[data-member-state="none"]');
    const more = realmActions(page, realm.title);
    const bell = page.getByRole('button', { name: m.realm_follow_notifications({}, en), exact: true });
    await browserExpect(page).toHaveURL(realmUrl);
    await browserExpect(membership).toBeVisible();
    expect((await readMembership()).state).toBe('none');
    const actionStart = (await stack.sampleKernelRequests()).length;
    await more.click();
    await page.getByRole('menuitem', { name: m.library_follow({}, en), exact: true }).click();
    await browserExpect(bell).toBeVisible();
    expect((await readFollow()).follow).toMatchObject({
      targetId: realm.realmId,
      state: 'following',
      reason: 'explicit',
    });

    for (const targetId of fillerIds)
      await nativeFollowingJson(stack, viewer, `/v1/follows/${targetId}`, { method: 'PUT', key: fixtureKey() });

    const manageUrl = new URL('/en/library/following?kind=realm', stack.web).href;
    await bell.click();
    const manage = page.getByRole('menuitem', { name: m.shell_manage_following({}, en), exact: true });
    await browserExpect(manage).toHaveAttribute('href', '/en/library/following?kind=realm');
    await manage.click();
    await browserExpect(page).toHaveURL(manageUrl);
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });

    await page.getByRole('link', { name: m.library_next_page({}, en), exact: true }).click();
    await page.waitForURL((url) => url.searchParams.get('kind') === 'realm' && url.searchParams.has('cursor'));
    const followingUrl = new URL(page.url());
    const cursor = followingUrl.searchParams.get('cursor');
    expect(cursor).toBeTruthy();

    const row = page.locator(`li[data-follow-target-type="realm"][data-follow-target="${realm.realmId}"]`);
    const inspect = row.getByRole('button', {
      name: m.following_reading_inspect_target({ title: realm.title }, en),
      exact: true,
    });
    const open = row.getByRole('link', { name: realm.title, exact: true });
    await browserExpect(open).toHaveAttribute('href', new URL(realmUrl).pathname);
    await open.click();
    await browserExpect(page).toHaveURL(realmUrl);
    await browserExpect(page.locator('[data-slot="realm-home-presentation"]')).toBeVisible();
    await browserExpect(membership).toBeVisible();

    const beforeBack = (await stack.sampleKernelRequests()).length;
    await page.goBack({ waitUntil: 'domcontentloaded' });
    await browserExpect(page).toHaveURL(followingUrl.href);
    await waitFor(
      async () =>
        (await stack.sampleKernelRequests()).slice(beforeBack).find((request) => {
          const url = new URL(request.url, stack.kernelOrigin);
          return (
            !request.fixtureRequest &&
            !!request.authorization &&
            request.method === 'GET' &&
            request.responseStatus === 200 &&
            url.pathname === '/v1/follows' &&
            url.searchParams.get('view') === 'FULL' &&
            url.searchParams.get('limit') === '20' &&
            url.searchParams.get('targetType') === 'realm' &&
            url.searchParams.get('cursor') === cursor
          );
        }),
      'Back did not complete an authenticated FULL read of the original Realms cursor',
    );
    await browserExpect(open).toBeVisible();
    await browserExpect(inspect).toBeFocused();

    await row
      .getByRole('button', { name: m.library_follow_more_actions({ title: realm.title }, en), exact: true })
      .click();
    await page.getByRole('menuitem', { name: m.library_follow_unfollow({}, en), exact: true }).click();
    await browserExpect(row).toHaveCount(0);
    await browserExpect(page.getByText(m.library_following_page_empty({}, en), { exact: true })).toBeVisible();
    await browserExpect(page).toHaveURL(followingUrl.href);
    expect((await readFollow()).follow.state).toBe('unfollowed');
    expect((await readMembership()).state).toBe('none');

    const writes = (await stack.sampleKernelRequests())
      .slice(actionStart)
      .filter(({ fixtureRequest, method }) => !fixtureRequest && method !== 'GET');
    expect(
      writes.filter(({ url }) => new URL(url, stack.kernelOrigin).pathname === followPath).map(({ method }) => method),
    ).toEqual(['PUT', 'DELETE']);
    expect(writes.some(({ url }) => new URL(url, stack.kernelOrigin).pathname === membershipPath)).toBe(false);
  },
  lifecycle,
);

async function followingReads(start: number) {
  return (await stack.sampleKernelRequests()).slice(start).flatMap((request) => {
    const url = new URL(request.url, stack.kernelOrigin);
    if (request.fixtureRequest || url.pathname !== '/v1/feedItems' || url.searchParams.get('stream') !== 'following')
      return [];
    return [
      {
        authenticated: Boolean(request.authorization),
        method: request.method,
        limit: url.searchParams.get('limit'),
        cursor: url.searchParams.get('cursor'),
        status: request.responseStatus,
      },
    ];
  });
}

nativeTest(
  'CI-HOME-01: cold Back restores the older Following row only for the original reader',
  420_000,
  async () => {
    const { realmId } = await createFollowingRealm(stack, 'Following history readers');
    await joinPublisher(realmId);
    const viewer = 'outsider';
    await nativeFollowingJson(stack, viewer, `/v1/follows/${realmId}`, { method: 'PUT', key: fixtureKey() });
    const title = `Older discussion ${fixtureKey().slice(0, 8)}`;
    const older = await publish(realmId, title);
    for (let index = 1; index <= 20; index++) await publish(realmId, `Newer discussion ${index}`);

    // Let the real worker deliver the complete sequence before opening a browser snapshot.
    const read = (cursor?: string) => {
      const query = new URLSearchParams({ stream: 'following', limit: '20' });
      if (cursor) query.set('cursor', cursor);
      return nativeFollowingJson<FeedPage>(stack, viewer, `/v1/feedItems?${query}`);
    };
    const item = await waitFor(
      async () => {
        const first = await read();
        if (first.feedItems.length !== 20 || !first.next) return;
        const second = await read(first.next);
        return second.feedItems.find(({ source, key }) => source === 'following' && key.id === older.id);
      },
      'The real Following worker did not deliver the older thread on page two',
      120_000,
    );

    const context = await auth.newContext(viewer);
    const account = (await auth.signIn(viewer, { context, returnTo: '/en/' })).continueOnPage();
    const olderLink = (page: Page) =>
      page
        .locator(`[data-feed-source="following"][data-feed-id="${item.id}"]`)
        .getByRole('link', { name: title, exact: true });
    const privateRows = '[data-feed-source="following"], [data-feed-source="continue"]';
    const descriptor = (page: Page) => page.evaluate(() => history.state?.rezicsHomeFeed);
    const homeKey = (page: Page) => page.evaluate(() => history.state?.__TSR_key);
    const documentStart = (page: Page) => page.evaluate(() => performance.timeOrigin);
    const visitOlder = async (page: Page, home: URL) => {
      const link = olderLink(page);
      await link.waitFor({ state: 'visible' });
      const destination = await link.getAttribute('href');
      expect(destination).toBe(threadLocation('en', { id: older.id, title }));
      const href = new URL(destination!, home).href;
      // The row click pushes a same-document route. Navigate directly from the genuine Home
      // entry so its reader-bound history key and older cursor remain the immediate Back target.
      const start = await documentStart(page);
      const response = await page.goto(href, { waitUntil: 'domcontentloaded' });
      expect({
        status: response?.status(),
        changedDocument: (await documentStart(page)) !== start,
        destinationMatches: page.url() === href,
      }).toEqual({ status: 200, changedDocument: true, destinationMatches: true });
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
      expect(page.url() === href).toBe(true);
    };
    const coldBack = async (tab: Page, home: URL) => {
      const start = await documentStart(tab);
      const response = await tab.goBack({ waitUntil: 'domcontentloaded' });
      const navigation = await tab.evaluate(
        (previous) => ({
          changedDocument: performance.timeOrigin !== previous,
          type: (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type,
        }),
        start,
      );
      expect({
        status: response?.status(),
        homeMatches: tab.url() === home.href,
        ...navigation,
      }).toEqual({ status: 200, homeMatches: true, changedDocument: true, type: 'back_forward' });
    };
    const openOlder = async () => {
      const page = await context.newPage();
      page.setDefaultTimeout(30_000);
      await page.goto(new URL('/en/', stack.web).href, { waitUntil: 'domcontentloaded' });
      const home = new URL(page.url());
      expect(home.search === '').toBe(true);
      const feed = page.locator('[data-home-feed-mounted="true"]');
      await feed.getByRole('button', { name: m.home_feed_following({}, en), exact: true }).click();
      await browserExpect(feed.locator('[data-feed-source="following"]')).toHaveCount(20, { timeout: 30_000 });
      await browserExpect(olderLink(page)).toHaveCount(0);
      const start = (await stack.sampleKernelRequests()).length;
      const more = feed.getByRole('button', { name: m.home_feed_older({}, en), exact: true });
      await more.focus();
      await more.press('Enter');
      await olderLink(page).waitFor({ state: 'visible' });
      const reads = await followingReads(start);
      const cursor = reads[0]?.cursor;
      expect(Boolean(cursor)).toBe(true);
      expect(isDeepStrictEqual(reads, [{ authenticated: true, method: 'GET', limit: '20', cursor, status: 200 }])).toBe(
        true,
      );
      const entry = {
        version: 1,
        origin: home.origin,
        pathname: home.pathname,
        locale: 'en',
        input: { stream: 'following', cursor },
      };
      expect(isDeepStrictEqual(await descriptor(page), entry)).toBe(true);
      const key = await homeKey(page);
      expect(typeof key === 'string' && key.length > 0).toBe(true);
      expect(page.url() === home.href).toBe(true);
      await visitOlder(page, home);
      return { page, home, entry, reads, key };
    };

    const original = await openOlder();
    const { page, home, entry, reads } = original;
    const start = (await stack.sampleKernelRequests()).length;
    // Delay dispatch, leaving the Website's actual session response and Kernel reads intact.
    const release = Promise.withResolvers<void>();
    const waiting = new AbortController();
    const serverFunctions = '**/_serverFn/**';
    await page.route(serverFunctions, async (route) => {
      await release.promise;
      await route.continue();
    });
    try {
      await Promise.all([page.waitForRequest(serverFunctions, { signal: waiting.signal }), coldBack(page, home)]);
      await page.locator('[data-home-feed-mounted="true"]').waitFor();
      await browserExpect(page.locator('[data-session-pending]')).toBeAttached();
      await browserExpect(page.locator(privateRows)).toHaveCount(0);
      expect((await homeKey(page)) === original.key).toBe(true);
      expect(isDeepStrictEqual(await descriptor(page), entry)).toBe(true);
      expect((await followingReads(start)).length).toBe(0);
    } finally {
      waiting.abort();
      release.resolve();
      // This tab owns only the dispatch gate. Removing its interceptor before the callbacks
      // finish would let Playwright continue the same requests a second time.
      await page.unrouteAll({ behavior: 'wait' });
    }
    await olderLink(page).waitFor({ state: 'visible' });
    expect(isDeepStrictEqual(await followingReads(start), reads)).toBe(true);
    expect(isDeepStrictEqual(await descriptor(page), entry)).toBe(true);

    // Keep two older entries in separate tabs while the account changes in a third.
    await visitOlder(page, home);
    const replacement = await openOlder();
    await account.locator('#account-menu-button').click();
    const [logout] = await Promise.all([
      account.waitForResponse((response) => new URL(response.url()).pathname === '/auth/sign-out'),
      account.getByRole('button', { name: 'Sign out', exact: true }).click(),
    ]);
    expect(logout.status()).toBe(303);
    const confirm = account.getByRole('button', { name: 'Confirm logout', exact: true });
    await confirm.or(account.locator('[data-shell-sign-in]').first()).first().waitFor({ state: 'attached' });
    if (await confirm.count()) await confirm.click();
    await account.locator('[data-shell-sign-in]').first().waitFor({ state: 'attached' });

    const clearedBack = async ({ page: tab, home }: typeof original, signedIn: boolean) => {
      const before = (await stack.sampleKernelRequests()).length;
      await coldBack(tab, home);
      await tab.waitForFunction(() => history.state?.rezicsHomeFeed?.input?.stream === 'home');
      expect(isDeepStrictEqual((await descriptor(tab)).input, { stream: 'home' })).toBe(true);
      if (signedIn) {
        const following = tab.getByRole('button', { name: m.home_feed_following({}, en), exact: true });
        await browserExpect(following).toHaveAttribute('aria-pressed', 'false');
        await tab.locator('[data-home-feed-mounted="true"][aria-busy="false"]').waitFor();
      } else await browserExpect(tab.locator('[data-shell-sign-in]').first()).toBeAttached();
      await browserExpect(tab.locator(privateRows)).toHaveCount(0);
      expect((await followingReads(before)).length).toBe(0);
    };
    await clearedBack(original, false);
    await auth.signIn('alice', { context, returnTo: '/en/' });
    await clearedBack(replacement, true);
  },
  lifecycle,
);
