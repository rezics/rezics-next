import { afterAll, beforeAll, beforeEach, expect, setDefaultTimeout, test } from 'bun:test';
import { createContentReadingCardBatch, type SelectedReadingCardReference } from '../../src/content/reading-page.ts';
import { locateThreadPost } from '../../src/content/post-location.ts';
import {
  discloseThreads,
  listThreadPosts,
  postReadableByAccount,
  readInboxPostContexts,
  readPost,
  readThreadPositionTargets,
} from '../../src/content/reads.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/contract/global-context.ts';
import { changeRealmFixture } from '../community/support/realm-state.ts';
import { seedGovernanceAuthority } from './support/disclosure-fixtures.ts';
import { recordDiscussionPost, seedDiscussionPlace } from './support/discussion-place-seed.ts';
import counts from '../../src/content/reaction-count-page.sql';
import { newId, routeOf } from '../../src/route/route.ts';
import { observeSql } from './support/sql-observer.ts';
import { createThreadReadingPageFixture } from './support/thread-reading-page-fixture.ts';

let f: Awaited<ReturnType<typeof createThreadReadingPageFixture>>;
setDefaultTimeout(120_000);
const anonymous = { kind: 'anonymous' } as const;
const deadline = () => Date.now() + 120_000;
beforeAll(async () => {
  f = await createThreadReadingPageFixture();
}, 240_000);
afterAll(async () => {
  await f?.close();
});
let window = 0;
beforeEach(async () => {
  // Give each journey its own command timestamps.
  await f.setTime(Date.now() + ++window * 60_000);
});

// Given: a published thread and 22 replies with exact revisions.
// When: read and continue as guest, compare signed-in controls, then apply a native takedown.
// Then: retain exact revision keys and conceal the moderated thread as missing.
test('mounted personas retain exact opening/reply revisions, cursor, guest controls and concealment', async () => {
  const thread = await f.thread();
  const posts: Array<{ id: string; revisionId: string }> = [];
  for (let i = 0; i < 22; i++) posts.push(await f.post(thread.id, `Exact reply ${i}`));
  const first = await f.page(thread.id);
  expect(first.response.status, first.text).toBe(200);
  expect(first.value.thread.firstPost.revisionId).toBe(thread.firstPost.revisionId);
  expect(first.value.replies.items.map((post: any) => [post.id, post.revisionId])).toEqual(
    posts.slice(0, 20).map((post) => [post.id, post.revisionId]),
  );
  expect(first.value.actions.reply).toEqual({ state: 'sign_in_required' });
  expect(first.value.watch).toEqual({ state: 'sign_in_required' });
  const next = await f.page(thread.id, undefined, first.value.replies.next);
  expect(next.response.status, next.text).toBe(200);
  expect(next.value.query.cursor).toBe(first.value.replies.next);
  expect(next.value.replies.items.map((post: any) => post.id)).toEqual(posts.slice(20).map((post) => post.id));
  expect(next.value.replies.next).toBeNull();
  // Reversing just the first window loses the two newest replies. The locator must seek in that same order.
  const newest = `/v1/threads/${thread.id}/reading-page?sort=new`;
  const recent = await f.call('GET', newest);
  expect(recent.response.status, recent.text).toBe(200);
  const cursor = recent.value.replies.next;
  const older = await f.call('GET', `${newest}&cursor=${encodeURIComponent(cursor)}`);
  expect(older.response.status, older.text).toBe(200);
  expect([...recent.value.replies.items, ...older.value.replies.items].map((post) => post.id)).toEqual(
    posts.map((post) => post.id).reverse(),
  );
  expect(older.value.replies.next).toBeNull();
  expect((await f.page(thread.id, undefined, cursor)).value.code).toBe('invalid_cursor');
  const target = posts[1]!.id;
  const location = await f.call('GET', `/v1/threads/${thread.id}/posts/${target}/location?sort=new`);
  const exact = await f.call('GET', `${newest}&cursor=${encodeURIComponent(location.value.cursor)}`);
  expect(exact.value.replies.items[0].id).toBe(target);
  const author = await f.page(thread.id, f.author.bearer);
  expect(author.response.status, author.text).toBe(200);
  expect(author.response.headers.get('cache-control')).toBe('private, no-store');
  expect(author.value.actions.reply.state).toBe('available');
  const exactAction = author.value.actions.references.find((reference: any) => reference.id === posts[0]!.id);
  expect(exactAction.sourceRevisionId).toBe(posts[0]!.revisionId);
  const moderator = f.system.actors.moderator;
  await f.grant(thread.id, moderator.actor.accountId, ['post:create', 'moderation:takedown']);
  const moderated = await f.page(thread.id, moderator.bearer);
  expect(moderated.response.status, moderated.text).toBe(200);
  expect(moderated.value.actions.reply.state).toBe('available');
  const suspended = await f.page(thread.id, f.system.actors.suspended.bearer);
  expect(suspended.response.status, suspended.text).toBe(401);
  expect(suspended.value.code).toBe('invalid_credentials');
  await f.checked(
    'POST',
    `/v1/threads/${thread.id}:takeDown`,
    {
      bearer: moderator.bearer,
      body: { reason: 'Conceal the reading target' },
    },
    200,
  );
  const concealed = await f.page(thread.id);
  const missing = await f.page(newId(routeOf(thread.id)!));
  expect(concealed.response.status).toBe(404);
  expect(missing.response.status).toBe(404);
  expect(concealed.value.code).toBe(missing.value.code);
  expect(concealed.text).not.toContain('Exact opening');
}, 240_000);

test('native signed reply cursors bind account, client and authentication epoch', async () => {
  const thread = await f.thread();
  await f.post(thread.id, 'Cursor remainder');
  const target = await f.post(thread.id, 'Located reply');
  const actor = f.system.actors.author.actor;
  const clientId = `reading-page-${crypto.randomUUID()}`;
  await f.system.nativeAuth.internal.registerClient({
    clientId,
    firstParty: true,
    scopes: [...f.system.auth.ordinaryScopes],
  });
  const otherClient = await f.system.auth.issue({
    accountId: actor.accountId,
    clientId,
    scopes: f.system.auth.ordinaryScopes,
  });
  const selected = await listThreadPosts(f.dependencies, thread.id, { actor, deadline: deadline() }, undefined, 1);
  expect(selected.nextCursor).not.toBeNull();
  for (const switched of [f.system.actors.other.actor, otherClient.actor]) {
    await expect(
      listThreadPosts(f.dependencies, thread.id, { actor: switched, deadline: deadline() }, selected.nextCursor!, 1),
    ).rejects.toThrow('Invalid content cursor');
  }
  await expect(
    listThreadPosts(
      f.dependencies,
      thread.id,
      { actor: { ...actor, authnEpoch: actor.authnEpoch + 1 }, deadline: deadline() },
      selected.nextCursor!,
      1,
    ),
  ).rejects.toThrow();
  const resumed = await listThreadPosts(
    f.dependencies,
    thread.id,
    { actor, deadline: deadline() },
    selected.nextCursor!,
    1,
  );
  expect(resumed.entries).toHaveLength(1);
  for (const viewer of [actor, anonymous]) {
    const context = { actor: viewer, deadline: deadline() };
    const location = await locateThreadPost(f.dependencies, thread.id, target.id, context);
    expect(location.value.cursor).not.toBeNull();
    const located = await listThreadPosts(f.dependencies, thread.id, context, location.value.cursor!, 1);
    expect(located.entries[0]?.id).toBe(target.id);
  }
});

test('selected exact cards detect ancestor changes and keep original keys on retry', async () => {
  const thread = await f.thread();
  const parent = await f.post(thread.id, 'Original parent');
  const child = await f.post(thread.id, 'Selected child', parent.id);
  const selected: SelectedReadingCardReference[] = [
    {
      type: 'content.post',
      id: child.id,
      threadId: thread.id,
      placeId: f.placeId,
      threadRevisionId: thread.firstPost.revisionId,
      sourceRevisionId: child.revisionId,
    },
  ];
  const prepare = () => createContentReadingCardBatch(f.dependencies, selected, anonymous, deadline());
  const pending = await prepare();
  await f.revise(parent.id, parent.revisionId, 'Revised ancestor');
  await expect(pending.finish()).rejects.toMatchObject({ code: 'dependency_unavailable' });
  expect(pending.selected).toEqual(selected);
  const retry = await (await prepare()).finish();
  expect(retry.selected[0]).toMatchObject({
    reference: selected[0],
    state: 'current',
    source: { sourceRevisionId: child.revisionId },
  });
  expect(retry.anchors.length).toBeGreaterThan(0);
  const beforeEdit = await prepare();
  await f.revise(child.id, child.revisionId, 'New selected revision');
  await expect(beforeEdit.finish()).rejects.toMatchObject({ code: 'dependency_unavailable' });
  await expect(prepare()).rejects.toMatchObject({ code: 'dependency_unavailable' });
  expect(selected[0]!.sourceRevisionId).toBe(child.revisionId);
});

test('mounted withheld and erased replies disclose no protected body, identity or controls', async () => {
  const thread = await f.thread();
  const hidden = await f.post(thread.id, 'Hidden reply bytes');
  const erased = await f.post(thread.id, 'Erased reply bytes');
  const moderator = f.system.actors.moderator;
  await f.grant(hidden.id, moderator.actor.accountId, ['moderation:takedown']);
  await f.checked(
    'POST',
    `/v1/posts/${hidden.id}:takeDown`,
    {
      bearer: moderator.bearer,
      body: { reason: 'Hide exact reply' },
    },
    200,
  );
  await f.checked('DELETE', `/v1/posts/${erased.id}`, { bearer: f.author.bearer }, 204);
  const page = await f.page(thread.id);
  expect(page.response.status, page.text).toBe(200);
  for (const id of [hidden.id, erased.id]) {
    const entry = page.value.replies.items.find((post: any) => post.id === id);
    expect(entry).toMatchObject({ body: null, sha256: null, removed: true });
    for (const key of ['authorId', 'revisionId', 'decisionId', 'reactions', 'viewerReaction'])
      expect(entry).not.toHaveProperty(key);
    expect(page.value.actions.references.some((reference: any) => reference.id === id)).toBe(false);
  }
  expect(JSON.stringify(page.value)).not.toContain('Hidden reply bytes');
  expect(JSON.stringify(page.value)).not.toContain('Erased reply bytes');
});

test('an off-page parent point read and its reply respect a branch takedown', async () => {
  const thread = await f.thread();
  const parent = await f.post(thread.id, 'Earlier parent writing');
  const child = await f.post(thread.id, 'Later child writing', parent.id);
  const replies = `/v1/threads/${thread.id}/posts?limit=2`;
  const first = await f.call('GET', replies);
  expect(first.response.status, first.text).toBe(200);
  expect(first.value.posts).toMatchObject([{ id: thread.firstPost.id }, { id: parent.id }]);
  const cursor = first.value.next;
  expect(cursor).toEqual(expect.any(String));
  const continuation = await f.call('GET', `${replies}&cursor=${encodeURIComponent(cursor)}`);
  expect(continuation.response.status, continuation.text).toBe(200);
  expect(continuation.value.posts).toMatchObject([{ id: child.id, parentId: parent.id }]);
  const path = `/v1/posts/${parent.id}`;
  const childPath = `/v1/posts/${child.id}`;
  const disclosed = await f.call('GET', path);
  expect(disclosed.response.status, disclosed.text).toBe(200);
  expect(disclosed.value.post).toMatchObject({ id: parent.id, threadId: thread.id, revisionId: parent.revisionId });
  expect(disclosed.text).toContain('Earlier parent writing');
  await f.checked('GET', childPath, {}, 200);

  const moderator = f.system.actors.moderator;
  await f.grant(parent.id, moderator.actor.accountId, ['moderation:takedown']);
  await f.checked(
    'POST',
    `${path}:takeDown`,
    { bearer: moderator.bearer, body: { reason: 'Withdraw parent disclosure' } },
    200,
  );
  const hidden = await f.call('GET', path);
  expect(hidden.response.status).toBe(404);
  expect(hidden.value.code).toBe('not_found');
  expect(hidden.text).not.toContain('Earlier parent writing');
  expect(await f.checked('GET', childPath, {}, 404)).toMatchObject({ code: 'not_found' });
}, 240_000);

test('a raw invisible candidate inserted during hydration cannot certify a different original frontier', async () => {
  const now = Date.now() + 10 * 60_000;
  await f.setTime(now);
  const thread = await f.thread();
  await f.setTime(now + 30_000);
  const reply = await f.post(thread.id, 'Stable disclosed reply');
  const observer = observeSql(f.system.database.pool);
  let pending: ReturnType<typeof f.page> | undefined;
  const barrier = observer.hold({ statement: counts.sql }, 'before');
  try {
    pending = f.page(thread.id);
    await Promise.race([
      barrier.entered,
      pending.then((result) => {
        throw new Error(`Reading page missed hydration barrier: ${result.response.status} ${result.text}`);
      }),
    ]);
    await f.setTime(now + 15_000);
    await f.post(thread.id, 'Invisible draft candidate', undefined, 'draft');
    barrier.release();
    const result = await pending;
    expect(result.response.status, result.text).toBe(503);
    expect(result.value.code).toBe('dependency_unavailable');
    const retry = await f.page(thread.id);
    expect(retry.response.status, retry.text).toBe(200);
    expect(retry.value.replies.items.map((post: any) => post.id)).toEqual([reply.id]);
    expect(JSON.stringify(retry.value)).not.toContain('Invisible draft candidate');
  } finally {
    barrier.release();
    await pending?.catch(() => {});
    await observer.close();
    await f.setTime(Date.now());
  }
}, 240_000);

test('making a Realm public keeps pilot replies, positions and inbox contexts inside the direct audience', async () => {
  const route = 0x3147;
  const author = f.author.accountId;
  const place = await seedDiscussionPlace(f.admin, 0x41a8, author, 'protected');
  const presentation = { kind: 'web', version: 1, packageVersionId: newId(route), byteCount: 100 } as const;
  const at = Date.now();
  const opening = await recordDiscussionPost(f.system.database.pool, place, {
    route,
    author,
    text: 'Pilot opening',
    at: new Date(at).toISOString(),
    presentation,
  });
  const reply = await recordDiscussionPost(f.system.database.pool, place, {
    route,
    author,
    text: 'A plain reply in the pilot',
    at: new Date(at + 1).toISOString(),
    replyTo: opening,
  });
  await changeRealmFixture(f.admin, place.realmId, 'public');
  const { bearer } = await f.system.auth.issue({
    accountId: f.other.accountId,
    clientId: f.system.auth.ordinaryClient.id,
    scopes: f.system.auth.ordinaryScopes,
  });
  const until = deadline();
  const actor = await f.system.access.authenticate(bearer, { pool: f.system.database.pool, deadline: until });
  if (actor.kind !== 'account') throw new Error('Expected an authenticated reader');
  const context = { actor, deadline: until };
  const targets = [{ threadId: opening.id, postId: reply.post }];
  const inbox = () => readInboxPostContexts(f.dependencies, targets, context);
  const positions = () => readThreadPositionTargets(f.dependencies, targets, context);
  const deliver = () => postReadableByAccount(f.dependencies, actor.accountId, opening.id, reply.post, context);
  const batch = () => discloseThreads(f.dependencies, [opening.id], context);
  const grant = 'gate:interactive_post_read';
  const remove = async (action: string) => {
    await f.admin.query(
      "DELETE FROM access.resource_grant WHERE route=0 AND resource_id=$1 AND subject_kind='identity' AND subject_id=$2 AND action=$3",
      [GLOBAL_CONTEXT, actor.accountId, action],
    );
  };
  await seedGovernanceAuthority(f.admin, 0, GLOBAL_CONTEXT, actor.accountId, ['gate:any']);
  try {
    expect((await f.page(opening.id)).response.status).toBe(404);
    expect((await f.page(opening.id, bearer)).response.status).toBe(404);
    expect((await readPost(f.dependencies, opening.id, reply.post, context, reply.revision)).value).toBeNull();
    expect((await batch())[0]?.value).toBeNull();
    expect((await inbox()).size).toBe(0);
    expect(await positions()).toEqual([]);
    expect(await deliver()).toBeFalse();

    await seedGovernanceAuthority(f.admin, 0, GLOBAL_CONTEXT, actor.accountId, [grant]);
    const page = await f.page(opening.id, bearer);
    expect(page.response.status, page.text).toBe(200);
    expect(page.value.thread).toMatchObject({ interactivePilot: true, firstPost: { presentation } });
    expect(page.value.replies.items[0].id).toBe(reply.post);
    expect(page.value.replies.items[0].presentation).toBeUndefined();
    expect((await batch())[0]?.value?.firstPost).toMatchObject({ presentation });
    expect((await inbox()).size).toBe(1);
    expect((await positions())[0]?.item.position).toEqual({ state: 'saved', postId: reply.post });
    expect(await deliver()).toBeTrue();

    const revoked = await readPost(
      { ...f.dependencies, disclosureBarrier: () => remove(grant) },
      opening.id,
      reply.post,
      context,
    );
    expect(revoked.value).toBeNull();
    expect((await inbox()).size).toBe(0);
    expect(await deliver()).toBeFalse();
  } finally {
    await remove(grant);
    await remove('gate:any');
  }
});
