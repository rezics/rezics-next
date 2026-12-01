import { expect, setDefaultTimeout } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { PLATFORM_RESOURCE } from '../../../../services/kernel/src/access/bootstrap-governance.ts';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { fixtureKey, nativeFollowingJson, readAllNativeFollows } from './native-following-fixture.ts';
import { bundledWebFixtureTimeoutMs, startNativeWebStack, type NativeWebStack } from './stack.ts';

setDefaultTimeout(900_000);

const lifecycle = new NativeTestLifecycle('Realm follow to Home Following');
let stack: NativeWebStack;
let auth: NativeAuthStack;

nativeBeforeAll(lifecycle, bundledWebFixtureTimeoutMs + 120_000, async () => {
  stack = await startNativeWebStack({ bundledClient: true });
  auth = await startAuthStack(stack);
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

nativeTest(
  'following a Realm’s carrier without joining delivers a new thread to Home Following, and unfollowing removes it',
  300_000,
  async () => {
    for (const group of ['personal_library', 'reading_progress', 'search'])
      await write('governor', `/v1/platform/exposure/${group}:open`);
    const { accountId } = await stack.authPersona('bob');
    await write('governor', '/v1/grants', {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: accountId },
      actions: ['space:create', 'realm:create', 'context:create', 'subject:create'],
      valid: '(,)',
    });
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
    const { board } = await write<{ board: { id: string } }>('bob', `/v1/realms/${realm.realmId}/boards`, {
      conceptId: concept.id,
      title: 'Reading discussion',
      visibility: 'published',
      purpose: 'discussion',
    });

    const realmPath = `/en/realms/${realm.realmId}`;
    const journey = await auth.signIn('alice', { returnTo: realmPath });
    const realmPage = journey.continueOnPage();
    realmPage.setDefaultTimeout(30_000);
    await realmPage.waitForURL((url) => url.pathname === `/en/spaces/${address}`);
    const membership = realmPage.locator('[data-member-state="none"]');
    await membership.waitFor({ state: 'visible' });
    const subscriptions = async () =>
      (await readAllNativeFollows(stack, 'alice'))
        .flatMap(({ follows }) => follows)
        .filter(({ state }) => state === 'following');
    expect(await subscriptions()).toHaveLength(0);
    const follow = realmPage.getByRole('region', { name: 'Space following' });
    await follow.getByRole('button', { name: 'Follow', exact: true }).click();
    const unfollow = follow.getByRole('button', { name: 'Unfollow', exact: true });
    await unfollow.waitFor({ state: 'visible' });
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
    await unfollow.click();
    await follow.getByRole('button', { name: 'Follow', exact: true }).waitFor({ state: 'visible' });
    await waitFor(async () => {
      const feed = await readThreadFromFeed();
      return feed.ready && !feed.found && (await subscriptions()).length === 0 ? true : undefined;
    }, 'Unfollowing did not remove the previously delivered thread from a fresh, ready Following response');
    expect(await membership.isVisible()).toBe(true);
    // Exercise the persisted-document handler without depending on Chromium's BFCache eligibility.
    await home.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await home.getByText('No recent updates from your follows', { exact: true }).waitFor({ state: 'visible' });
    expect(await home.getByRole('button', { name: 'Following', exact: true }).getAttribute('aria-pressed')).toBe('true');
    expect(await home.getByRole('link', { name: title, exact: true }).count()).toBe(0);
    await home.close();
    const freshHome = await openFollowing();
    await freshHome.getByText('No recent updates from your follows', { exact: true }).waitFor({ state: 'visible' });
    expect(await freshHome.getByRole('link', { name: title, exact: true }).count()).toBe(0);
  },
  lifecycle,
);
