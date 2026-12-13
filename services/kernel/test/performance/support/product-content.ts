import { createHash } from 'node:crypto';
import { fromPlainText, serializeDocument, type DocumentSnapshot } from '@rezics/document';
import type { Account, CommunityDriver, Fixture, Realm } from '../../../../../specs/community-driver.ts';
import { GLOBAL_CONTEXT } from '../../../src/semantic/contract/global-context.ts';
import { communityFixtureRuntime } from '../../community/community-driver.ts';
import { cookies, password } from '../../access/native-account-bindings-fixture.ts';
import { accountDeletionRuntime } from '../../support/account-deletion.ts';
import { settleJourneyEffects } from './settle-journey-effects.ts';
import { sharedSubjectClient } from './shared-subject.ts';

type Post = { id: string; revisionId: string; sha256: string };
type Counts = { viewerReaction: string | null; reactions: { upvote?: number } };
type Entry = Post & Counts & { threadId: string; availability: string; body: DocumentSnapshot };
type Page = {
  viewer: { kind: string; id: string };
  target: { threadId: string };
  thread: Counts & { id: string; firstPost: Entry };
  replies: { items: Entry[] };
  currentness: Record<string, string>;
  watch: { state: string; watching: boolean };
  slowMode: { state: string; intervalSeconds: number };
  actions: {
    reply: { state: string };
    references: { id: string; state: string; operations: { operationId: string; state: string }[] }[];
  };
};

async function voters(fixture: Fixture) {
  // The ordinary member already holds the fixture's Global Book creation grant.
  const accounts = [fixture.member, fixture.outsider];
  const { system } = communityFixtureRuntime();
  while (accounts.length < 10) {
    const { actor, bearer } = await system.auth.registerOrdinary('reader-' + accounts.length);
    accounts.push({ id: actor.accountId, bearer });
  }
  if (new Set(accounts.map((account) => account.id)).size !== 10) throw new Error('Expected ten independent readers');
  return accounts;
}

// Each arm may spend longer than a token lifetime restoring the native indexes.
// Keep the same principals and consent. Sign in before scheduling arrivals.
export async function signInReaders(accounts: Account[]) {
  const { system } = communityFixtureRuntime();
  const { auth } = accountDeletionRuntime(system);
  const readers = [];
  for (const { id } of accounts) {
    const signed = await auth.request('/signin', {
      account_id: id,
      password,
      client_id: system.auth.ordinaryClient.id,
      scope: system.auth.ordinaryScopes,
    });
    if (!signed.ok) throw new Error('Reader sign-in failed: ' + signed.status);
    const response = await auth.request('/token', {}, cookies(signed));
    if (!response.ok) throw new Error('Reader token failed: ' + response.status);
    const { access_token: bearer } = (await response.json()) as { access_token: string };
    readers.push({ id, bearer });
  }
  return readers;
}

const digest = (body: DocumentSnapshot) => createHash('sha256').update(serializeDocument(body)).digest('hex');

function expectedPost({ id, revisionId, sha256 }: Post, body: DocumentSnapshot): Post {
  if (digest(body) !== sha256) throw new Error('Published Post differs from its submitted document');
  return { id, revisionId, sha256 };
}

async function verifyReader(driver: CommunityDriver, actor: Account, thread: string, posts: Post[]) {
  const path = '/v1/threads/' + thread + '/watch';
  // Prove the private control through its mounted operations. Leave the measured reader unwatched.
  if ((await driver.request({ method: 'PUT', path, actor })).status !== 204)
    throw new Error('Reader cannot watch this discussion');
  const watch = await driver.request({ method: 'GET', path, actor });
  if (watch.status !== 200 || ((await watch.json()) as { watching: boolean }).watching !== true)
    throw new Error('Reader did not see the private watch');
  if ((await driver.request({ method: 'DELETE', path, actor })).status !== 204)
    throw new Error('Reader cannot clear the private watch');
  const response = await driver.request({ method: 'GET', path: '/v1/threads/' + thread + '/reading-page', actor });
  if (response.status !== 200 || response.headers.get('cache-control') !== 'private, no-store')
    throw new Error('Expected a private signed reading page, HTTP ' + response.status);
  const page = (await response.json()) as Page;
  const entries = [page.thread.firstPost, ...page.replies.items];
  if (
    page.viewer.kind !== 'account' ||
    page.viewer.id !== actor.id ||
    page.target.threadId !== thread ||
    page.thread.id !== thread ||
    entries.length !== posts.length ||
    entries.some((entry, i) => {
      const expected = posts[i]!;
      return (
        entry.threadId !== thread ||
        entry.id !== expected.id ||
        entry.revisionId !== expected.revisionId ||
        entry.availability !== 'available' ||
        entry.sha256 !== expected.sha256 ||
        digest(entry.body) !== expected.sha256
      );
    })
  )
    throw new Error('Expected the exact published opening and twenty ordered replies');
  const available = (id: string, operation: string) =>
    page.actions.references
      .find((entry) => entry.id === id && entry.state === 'current')
      ?.operations.some((entry) => entry.operationId === operation && entry.state === 'available');
  if (
    !['authors', 'actions', 'reactions', 'slowMode', 'watch'].every((name) => page.currentness[name] === 'current') ||
    page.actions.reply.state !== 'available' ||
    page.watch.state !== 'current' ||
    page.watch.watching !== false ||
    page.slowMode.state !== 'current' ||
    page.slowMode.intervalSeconds !== 0 ||
    !available(posts[0]!.id, 'post.set_reaction')
  )
    throw new Error('Expected current reply, watch, voting and unrestricted posting controls');
  if ([page.thread, ...entries].some((entry) => entry.viewerReaction !== null || entry.reactions?.upvote !== 1))
    throw new Error('Expected one public vote and no private vote on every item');
}

/** Author setup, publication and first-read checks finish before any scored arrival. */
export async function productContent(driver: CommunityDriver, fixture: Fixture) {
  const { author, send, prepareChapter } = sharedSubjectClient(driver, fixture);
  const accounts = await voters(fixture);
  const { realm } = await author<{ realm: Realm }>('/v1/realms', {
    contextId: GLOBAL_CONTEXT,
    title: 'Chapter discussion',
    visibility: 'public',
  });
  const draft = await prepareChapter(realm.realmId, fixture.subject.id, 'Reading the opening chapter');
  const body = fromPlainText('Which detail in the opening chapter changes how you read the ending?');
  const { thread } = await author<{ thread: { id: string; firstPost: Post } }>('/v1/threads', {
    placeId: realm.realmId,
    kind: 'discussion',
    title: 'Rereading the opening chapter',
    body,
    visibility: 'published',
    licence: 'CC0-1.0',
  });
  const posts = [expectedPost(thread.firstPost, body)];
  const path = '/v1/threads/' + thread.id;
  for (let i = 1; i <= 20; i++) {
    const reply = fromPlainText('Reading note ' + i + '. Look again at the order of the names.');
    const { post } = await author<{ post: Post }>(path + '/posts', { body: reply, licence: 'CC0-1.0' });
    posts.push(expectedPost(post, reply));
  }
  // Coverage is per item, including the Thread itself. Keep all ten measured slots untouched.
  for (const target of [path, ...posts.map((post) => '/v1/posts/' + post.id)]) {
    await send({ actor: fixture.moderator, method: 'PUT', path: target + '/reaction', body: { kind: 'upvote' } });
  }
  await settleJourneyEffects();
  const published = await draft.publish();
  await settleJourneyEffects();
  await published.read();
  for (const actor of accounts) await verifyReader(driver, actor, thread.id, posts);
  const { address } = published;
  return {
    thread: thread.id,
    posts,
    accounts,
    chapter: {
      catalogue: address.catalogueId,
      occurrence: address.occurrenceId,
      publication: address.publicationRevisionId,
      post: address.targetPostId,
      revision: address.targetRevisionId,
      language: address.bodyLanguage,
      sha256: address.targetSha256,
    },
  };
}
