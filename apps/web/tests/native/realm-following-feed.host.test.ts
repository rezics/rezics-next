import { expect, setDefaultTimeout } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { expect as browserExpect } from 'playwright/test';
import { PLATFORM_RESOURCE } from '../../../../services/kernel/src/access/bootstrap-governance.ts';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { fixtureKey, nativeFollowingJson, readAllNativeFollows } from './native-following-fixture.ts';
import { bundledWebFixtureTimeoutMs, startNativeWebStack, type NativeWebStack } from './stack.ts';

setDefaultTimeout(900_000);

const lifecycle = new NativeTestLifecycle('Realm Following');
let stack: NativeWebStack;
let auth: NativeAuthStack;

nativeBeforeAll(lifecycle, bundledWebFixtureTimeoutMs + 120_000, async () => {
  stack = await startNativeWebStack({ bundledClient: true });
  auth = await startAuthStack(stack);
  await write('governor', '/v1/platform/exposure/personal_library:open');
  const { accountId } = await stack.authPersona('bob');
  await write('governor', '/v1/grants', {
    resource: PLATFORM_RESOURCE,
    subject: { kind: 'account', id: accountId },
    actions: ['space:create', 'realm:create', 'context:create', 'subject:create'],
    valid: '(,)',
  });
});
nativeAfterAll(lifecycle, 180_000);

function write<T>(persona: string, path: string, body?: unknown, revision?: string) {
  return nativeFollowingJson<T>(stack, persona, path, {
    method: revision === undefined ? 'POST' : 'PUT',
    key: fixtureKey(),
    ...(body === undefined ? {} : { body }),
    ...(revision === undefined ? {} : { headers: { 'if-match': JSON.stringify(revision) } }),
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

async function createAddressedRealm() {
  const { context } = await write<{ context: { id: string } }>('bob', '/v1/contexts', {
    labels: { en: 'Realm Following witness' },
  });
  const { space } = await write<{ space: { spaceId: string } }>('bob', '/v1/spaces', {
    title: 'Reader discussion Space',
  });
  const { realm } = await write<{ realm: { realmId: string; headRevisionId: string } }>('bob', '/v1/realms', {
    spaceId: space.spaceId,
    title: 'Reader public Realm',
    visibility: 'public',
    contextId: context.id,
  });
  const suffix = fixtureKey().slice(0, 8);
  const current = await nativeFollowingJson<{ space: { headRevisionId: string } }>(
    stack,
    'bob',
    `/v1/spaces/${space.spaceId}`,
  );
  const address = `reader-realm-${suffix}`;
  await write('bob', `/v1/spaces/${space.spaceId}/address`, { address }, current.space.headRevisionId);
  return { realm, address, suffix };
}

nativeTest(
  'following a Realm’s carrier without joining delivers a new thread to Home Following, and unfollowing removes it',
  300_000,
  async () => {
    for (const group of ['reading_progress', 'search']) await write('governor', `/v1/platform/exposure/${group}:open`);
    const { realm, space, address, suffix } = await createAddressedRealm();
    const { subject: scheme } = await write<{ subject: { id: string } }>('bob', '/v1/subjects', {
      type: 'skos:ConceptScheme',
      labels: { en: 'Discussion types' },
    });
    await write('bob', `/v1/realms/${realm.realmId}/boardScheme`, { schemeId: scheme.id }, realm.headRevisionId);
    const { subject: concept } = await write<{ subject: { id: string } }>('bob', '/v1/subjects', {
      type: 'skos:Concept',
      labels: { en: 'Reader discussion' },
      statements: {
        'skos:inScheme': [{ property: { id: 'skos:inScheme' }, value: { type: 'value', content: scheme.id } }],
      },
    });
    const { board } = await write<{ board: { id: string } }>('bob', `/v1/realms/${realm.realmId}/audiences`, {
      conceptId: concept.id,
      title: 'Reading discussion',
      visibility: 'published',
      purpose: 'discussion',
    });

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
    const more = realmPage.getByRole('button', { name: 'Space actions', exact: true });
    const bell = realmPage.getByRole('button', { name: 'Manage notifications', exact: true });
    await more.click();
    await realmPage.getByRole('menuitem', { name: 'Follow', exact: true }).click();
    await bell.waitFor({ state: 'visible' });
    const edges = await waitFor(async () => {
      const records = await subscriptions();
      return records.some(({ targetId }) => targetId === space.spaceId) ? records : undefined;
    }, 'The Realm page did not produce an explicit follow for its carrying Space');
    expect(edges.map(({ targetId, targetType, reason }) => ({ targetId, targetType, reason }))).toEqual([
      { targetId: space.spaceId, targetType: 'space', reason: 'explicit' },
    ]);
    expect(await membership.isVisible()).toBe(true);

    // Publish only after the follow. No fixture writes a feed row or follows the thread or its Board.
    const title = `An update from the Realm ${suffix}`;
    const { thread } = await write<{ thread: { id: string } }>('bob', '/v1/threads', {
      boardId: board.id,
      title,
      body: fromPlainText('The publisher is not the follower.'),
      licence: 'CC-BY-4.0',
      subjectIds: [],
      visibility: 'published',
    });
    const readThreadFromFeed = async () => {
      const page = await nativeFollowingJson<{
        feedItems: { source: string; key: { kind: string; id: string } }[];
        sources: { following: string };
      }>(stack, 'alice', '/v1/feedItems?stream=following&kind=thread&limit=20');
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
      'The real worker did not deliver the published thread through the followed Space',
      90_000,
    );

    const openFollowing = async () => {
      const page = await journey.context.newPage();
      page.setDefaultTimeout(30_000);
      const response = await page.goto(new URL('/en/', stack.web).href, { waitUntil: 'domcontentloaded' });
      expect(response?.status()).toBe(200);
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
      const following = page.getByRole('button', { name: 'Following', exact: true });
      if ((await following.getAttribute('aria-pressed')) !== 'true') await following.click();
      expect(await following.getAttribute('aria-pressed')).toBe('true');
      return page;
    };
    const home = await openFollowing();
    await home.getByRole('link', { name: title, exact: true }).waitFor({ state: 'visible' });

    // Establish a fresh native read only after the item was positively observed.
    await bell.click();
    await realmPage.getByRole('menuitem', { name: 'Unfollow', exact: true }).click();
    await bell.waitFor({ state: 'hidden' });
    await waitFor(async () => {
      const feed = await readThreadFromFeed();
      return feed.ready && !feed.found && (await subscriptions()).length === 0 ? true : undefined;
    }, 'Unfollowing did not remove the previously delivered thread from a fresh, ready Following response');
    expect(await membership.isVisible()).toBe(true);
    // Exercise the persisted-document handler without depending on Chromium's BFCache eligibility.
    await home.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await home.getByText('No recent updates from your follows', { exact: true }).waitFor({ state: 'visible' });
    expect(await home.getByRole('button', { name: 'Following', exact: true }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(await home.getByRole('link', { name: title, exact: true }).count()).toBe(0);
    await home.close();
    const freshHome = await openFollowing();
    await freshHome.getByText('No recent updates from your follows', { exact: true }).waitFor({ state: 'visible' });
    expect(await freshHome.getByRole('link', { name: title, exact: true }).count()).toBe(0);
  },
  lifecycle,
);

nativeTest(
  '16C Realm Following: same-tab Back rereads the Spaces window and restores row focus before unfollow',
  300_000,
  async () => {
    const viewer = 'editor';
    const { realm, space, address } = await createAddressedRealm();
    const { realmId } = realm;
    const realmUrl = new URL(`/en/realms/by-address/${address}`, stack.web).href;
    const followPath = `/v1/follows/${space.spaceId}`;
    const membershipPath = `/v1/realms/${realmId}/membership`;
    const readMembership = () =>
      nativeFollowingJson<{ state: string }>(stack, viewer, `/v1/realms/${realmId}/members/me`);
    const readFollow = () =>
      nativeFollowingJson<{ follow: { targetId: string; state: string; reason: string } }>(stack, viewer, followPath);

    // Cross the real 20-row Spaces boundary by placing newer follow edges before the Realm edge.
    // Create the fillers before sign-in so the browser only waits for the follow journey.
    const fillerIds: string[] = [];
    for (let index = 1; index <= 20; index++) {
      const { space } = await write<{ space: { spaceId: string } }>('bob', '/v1/spaces', {
        title: `Following window Space ${index}`,
      });
      fillerIds.push(space.spaceId);
    }

    const journey = await auth.signIn(viewer, { returnTo: `/en/realms/${realmId}` });
    const page = journey.continueOnPage();
    page.setDefaultTimeout(30_000);
    const membership = page.locator('[data-member-state="none"]');
    const more = page.getByRole('button', { name: 'Space actions', exact: true });
    const bell = page.getByRole('button', { name: 'Manage notifications', exact: true });
    await browserExpect(page).toHaveURL(realmUrl);
    await browserExpect(membership).toBeVisible();
    expect((await readMembership()).state).toBe('none');
    const actionStart = stack.kernelRequests().length;
    await more.click();
    await page.getByRole('menuitem', { name: 'Follow', exact: true }).click();
    await browserExpect(bell).toBeVisible();
    expect((await readFollow()).follow).toMatchObject({
      targetId: space.spaceId,
      state: 'following',
      reason: 'explicit',
    });

    for (const targetId of fillerIds)
      await nativeFollowingJson(stack, viewer, `/v1/follows/${targetId}`, { method: 'PUT', key: fixtureKey() });

    const manageUrl = new URL('/en/library/following?kind=space', stack.web).href;
    await bell.click();
    const manage = page.getByRole('menuitem', { name: 'Manage following', exact: true });
    await browserExpect(manage).toHaveAttribute('href', '/en/library/following?kind=space');
    await manage.click();
    await browserExpect(page).toHaveURL(manageUrl);
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });

    await page.getByRole('link', { name: 'More', exact: true }).click();
    await page.waitForURL((url) => url.searchParams.get('kind') === 'space' && url.searchParams.has('cursor'));
    const followingUrl = new URL(page.url());
    const cursor = followingUrl.searchParams.get('cursor');
    expect(cursor).toBeTruthy();

    const row = page.locator(`li[data-follow-target-type="space"][data-follow-target="${space.spaceId}"]`);
    const inspect = row.locator('button[data-following-inspect]');
    const open = row.getByRole('link', { name: 'Open Reader discussion Space', exact: true });
    await browserExpect(open).toHaveAttribute('href', new URL(realmUrl).pathname);
    await open.click();
    await browserExpect(page).toHaveURL(realmUrl);
    await browserExpect(page.locator('[data-slot="realm-home-presentation"]')).toBeVisible();
    await browserExpect(membership).toBeVisible();

    const beforeBack = stack.kernelRequests().length;
    await page.goBack({ waitUntil: 'domcontentloaded' });
    await browserExpect(page).toHaveURL(followingUrl.href);
    await waitFor(
      async () =>
        stack
          .kernelRequests()
          .slice(beforeBack)
          .find((request) => {
            const url = new URL(request.url, stack.kernelOrigin);
            return (
              !request.fixtureRequest &&
              !!request.authorization &&
              request.method === 'GET' &&
              request.responseStatus === 200 &&
              url.pathname === '/v1/follows' &&
              url.searchParams.get('view') === 'FULL' &&
              url.searchParams.get('limit') === '20' &&
              url.searchParams.get('targetType') === 'space' &&
              url.searchParams.get('cursor') === cursor
            );
          }),
      'Back did not complete an authenticated FULL read of the original Spaces cursor',
    );
    await browserExpect(open).toBeVisible();
    await browserExpect(inspect).toBeFocused();

    await row.getByRole('button', { name: 'More actions for Reader discussion Space', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Unfollow', exact: true }).click();
    await browserExpect(row).toHaveCount(0);
    await browserExpect(page.getByText('No active follows are shown on this page.', { exact: true })).toBeVisible();
    await browserExpect(page).toHaveURL(followingUrl.href);
    expect((await readFollow()).follow.state).toBe('unfollowed');
    expect((await readMembership()).state).toBe('none');

    const writes = stack
      .kernelRequests()
      .slice(actionStart)
      .filter(({ fixtureRequest, method }) => !fixtureRequest && method !== 'GET');
    expect(
      writes.filter(({ url }) => new URL(url, stack.kernelOrigin).pathname === followPath).map(({ method }) => method),
    ).toEqual(['PUT', 'DELETE']);
    expect(writes.some(({ url }) => new URL(url, stack.kernelOrigin).pathname === membershipPath)).toBe(false);
  },
  lifecycle,
);
