import { afterEach, beforeEach, expect, setDefaultTimeout, test } from 'bun:test';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  BAN_PRECEDENCE_MISSING_DRIVER,
  type BanPrecedenceDriver,
  type BanPrecedenceFixture,
  type Contribution,
  type GrantKind,
  type Principal,
} from './ban-precedence-driver.ts';

setDefaultTimeout(240_000);
let driver: BanPrecedenceDriver | undefined;
beforeEach(async () => {
  const location = process.env.BAN_PRECEDENCE_DRIVER;
  if (!location) throw new Error(BAN_PRECEDENCE_MISSING_DRIVER);
  if (!isAbsolute(location) && !location.startsWith('file:'))
    throw new Error('BAN_PRECEDENCE_DRIVER must be absolute or a file URL');
  const url = isAbsolute(location) ? pathToFileURL(location) : new URL(location);
  if (url.protocol !== 'file:') throw new Error('BAN_PRECEDENCE_DRIVER must use a file URL');
  const binding = await import(url.href);
  if (typeof binding.createBanPrecedenceDriver !== 'function')
    throw new Error('Expected createBanPrecedenceDriver factory');
  driver = await binding.createBanPrecedenceDriver();
});
afterEach(async () => {
  const current = driver;
  driver = undefined;
  await current?.close();
});
const native = () => driver!;
const reason = 'private-ban-reason-not-for-read-responses';

type Scenario = BanPrecedenceFixture & Contribution & { delegate: Principal | null };
const realmPath = (f: BanPrecedenceFixture) => `/v1/realms/${f.realmId}`;
const paths = (f: Scenario) => ({
  realm: realmPath(f),
  thread: `/v1/threads/${f.threadId}`,
  post: `/v1/posts/${f.postId}`,
  threads: `/v1/publication-places/${f.realmId}/threads?kind=discussion&sort=newest`,
  posts: `/v1/threads/${f.threadId}/posts`,
});

async function read(viewer: Principal | null, path: string, status: 200 | 404) {
  const response = await native().request(viewer?.credential ?? null, path);
  expect(response.status).toBe(status);
  const contentType = response.headers.get('content-type');
  expect(contentType).toContain(status === 200 ? 'application/json' : 'application/problem+json');
  const text = await response.text();
  const wire = `${text}\n${JSON.stringify([...response.headers])}`;
  expect(wire).not.toContain(reason);
  const body = JSON.parse(text);
  const headers = {
    contentType,
    cacheControl: response.headers.get('cache-control'),
    etag: response.headers.get('etag'),
    vary: response.headers.get('vary'),
  };
  return { body, headers, wire };
}

async function readable(viewer: Principal | null, path: string) {
  const { body, headers } = await read(viewer, path, 200);
  return { body, headers };
}

async function refusal(viewer: Principal | null, path: string, secrets: string[]) {
  const { body, headers, wire } = await read(viewer, path, 404);
  for (const secret of secrets) expect(wire).not.toContain(secret);
  const { request_id, ...stable } = body;
  expect(request_id).toEqual(expect.any(String));
  // No ban-specific detail, partial page, counts or cursor.
  expect(stable).toEqual({
    status: 404,
    code: 'not_found',
    type: 'https://rezics.com/problems/not_found',
    title: 'Not Found',
    retryable: false,
    effect_status: 'not_applicable',
  });
  return { body: stable, headers };
}

async function hidden(f: Scenario, viewer: Principal | null) {
  const denied = [];
  for (const path of Object.values(paths(f))) {
    denied.push(await refusal(viewer, path, [f.realmId, f.policyId, f.threadId, f.postId, f.text]));
  }
  return denied;
}

async function visible(f: Scenario, viewer: Principal | null) {
  const path = paths(f);
  const realm = await readable(viewer, path.realm);
  const thread = await readable(viewer, path.thread);
  const post = await readable(viewer, path.post);
  const threads = await readable(viewer, path.threads);
  const posts = await readable(viewer, path.posts);
  const opening = { id: f.postId, threadId: f.threadId, authorId: f.member.accountId, boardId: f.policyId };
  const discussion = { id: f.threadId, placeId: f.realmId, kind: 'discussion', firstPost: opening };
  expect(realm.body.realm).toMatchObject({ realmId: f.realmId, visibility: f.visibility });
  expect(thread.body.thread).toMatchObject(discussion);
  expect(post.body.post).toMatchObject(opening);
  expect(threads.body).toMatchObject({ placeId: f.realmId, threads: [discussion] });
  expect(posts.body.posts).toMatchObject([opening]);
  for (const response of [thread, post, threads, posts]) expect(JSON.stringify(response.body)).toContain(f.text);
  if (!viewer) {
    expect(thread.body).not.toHaveProperty('authorErasure');
    for (const item of [thread.body.thread, post.body.post, posts.body.posts[0]]) {
      expect(item).not.toHaveProperty('viewerReaction');
    }
  }
  return { realm, thread, post, threads, posts };
}

// The entire public representation must match. Only signed-in point reads have
// private cache headers and thread erasure advice. Fresh viewers have no reaction.
async function publicFloor(f: Scenario, viewer: Principal, anonymous: Awaited<ReturnType<typeof visible>>) {
  const actual = await visible(f, viewer);
  const { thread, post, posts } = anonymous;
  expect(actual.realm).toEqual(anonymous.realm);
  expect(actual.threads).toEqual(anonymous.threads);
  expect(actual.thread).toEqual({
    headers: { ...thread.headers, cacheControl: 'private, no-store' },
    body: {
      ...thread.body,
      thread: { ...thread.body.thread, viewerReaction: null },
      authorErasure: { authorId: viewer.accountId, mayErase: viewer.accountId === f.member.accountId },
    },
  });
  expect(actual.post).toEqual({
    headers: { ...post.headers, cacheControl: 'private, no-store' },
    body: { ...post.body, post: { ...post.body.post, viewerReaction: null } },
  });
  expect(actual.posts).toEqual({
    headers: posts.headers,
    body: { ...posts.body, posts: [{ ...posts.body.posts[0], viewerReaction: null }] },
  });
  return actual;
}

async function grantEvidence(f: Scenario, kind: GrantKind) {
  const { body } = await readable(f.owner, `/v1/grants?resourceId=${f.realmId}`);
  expect(body).toMatchObject({ resource: { id: f.realmId, type: 'community.realm' }, next: null });
  const grants = body.grants.filter(
    (row: { kind: string; actions: string[] }) => row.kind === 'direct' && row.actions.includes('realm:read'),
  );
  const account = (person: Principal) => ({ kind: 'account', id: person.accountId });
  const subjects = [
    account(f.reader),
    kind === 'organization' ? { kind: 'organization', id: f.organizationId, role: 'owner' } : account(f.member),
    ...(f.delegate ? [account(f.delegate)] : []),
  ];
  expect(grants).toHaveLength(subjects.length);
  for (const subject of subjects) {
    expect(grants).toContainEqual(expect.objectContaining({ state: 'active', subject, actions: ['realm:read'] }));
  }
  return grants;
}

async function granted(kind: GrantKind, visibility: BanPrecedenceFixture['visibility']) {
  const f = await native().fixture(visibility);
  expect(f.visibility).toBe(visibility);
  const delegate = kind === 'delegation' ? await native().delegate() : null;
  if (kind === 'delegation') {
    expect(delegate?.accountId).toEqual(expect.any(String));
    expect(delegate?.accountId).not.toBe(f.member.accountId);
  }
  const affected = delegate ? [delegate, f.member] : [f.member];
  // Observe the independent path before membership can itself supply realm:read.
  const path = realmPath(f);
  if (visibility === 'protected') {
    for (const viewer of affected) await refusal(viewer, path, [f.realmId]);
  }
  if (delegate) {
    expect((await native().grantRead(f, 'direct')).status).toBe(201);
    if (visibility === 'protected') {
      await readable(f.member, path);
      await refusal(delegate, path, [f.realmId]);
    }
  }
  expect((await native().grantRead(f, kind)).status).toBe(201);
  for (const viewer of affected) {
    expect((await readable(viewer, path)).body.realm).toMatchObject({ realmId: f.realmId, visibility });
  }
  const contribution = await native().contribute(f);
  expect(contribution.text.length).toBeGreaterThan(0);
  expect((await readable(f.member, `${path}/members/me`)).body).toMatchObject({ state: 'member' });
  const scenario = { ...f, ...contribution, delegate };
  return { scenario, affected, grants: await grantEvidence(scenario, kind) };
}

async function ban(f: Scenario) {
  const response = await native().ban(f, reason);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    ban: { realmId: f.realmId, accountId: f.member.accountId, reason, workflowId: expect.any(String) },
  });
}

for (const kind of ['direct', 'organization', 'delegation'] as const) {
  test(`${kind} grants yield to a protected Realm ban and return immediately on lift with the same bearer`, async () => {
    const { scenario: f, affected, grants } = await granted(kind, 'protected');
    const before = [];
    for (const viewer of affected) before.push(await visible(f, viewer));
    const reader = await visible(f, f.reader);
    const anonymous = await hidden(f, null);
    const outsider = await hidden(f, f.outsider);

    await ban(f);
    for (const viewer of affected) expect(await hidden(f, viewer)).toEqual(outsider);
    expect(await visible(f, f.reader)).toEqual(reader);
    expect(await hidden(f, null)).toEqual(anonymous);
    expect(await hidden(f, f.outsider)).toEqual(outsider);
    expect(await grantEvidence(f, kind)).toEqual(grants);

    expect((await native().lift(f)).status).toBe(204);
    for (const [index, viewer] of affected.entries()) expect(await visible(f, viewer)).toEqual(before[index]);
    expect(await grantEvidence(f, kind)).toEqual(grants);
  });

  test(`${kind} grants preserve the anonymous floor and past contributions in the banned public Realm`, async () => {
    const { scenario: f, affected, grants } = await granted(kind, 'public');
    const anonymous = await visible(f, null);
    const observers = [f.reader, f.outsider];
    const before = [];
    for (const viewer of observers) before.push(await publicFloor(f, viewer, anonymous));

    await ban(f);
    for (const viewer of affected) await publicFloor(f, viewer, anonymous);
    expect(await visible(f, null)).toEqual(anonymous);
    for (const [index, viewer] of observers.entries()) {
      expect(await publicFloor(f, viewer, anonymous)).toEqual(before[index]);
    }
    expect(await grantEvidence(f, kind)).toEqual(grants);
  });
}
