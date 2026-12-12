import { afterAll, beforeAll, expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { fromPlainText } from '@rezics/document';
import { routeOf } from '../../src/route/route.ts';
import { bootstrapRelease } from '../../src/semantic/definitions.ts';
import { provisionNativeDiscussionPlace } from './support/native-board-host.ts';
import { createNativeContentSystem, type NativeContentSystem } from './support/native-system.ts';

let system: NativeContentSystem;

beforeAll(async () => {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');
  system = await createNativeContentSystem({ databaseUrl });
  await bootstrapRelease(system.database.pool, bundledRelease);
}, 60_000);

afterAll(async () => system?.close());

async function request(method: 'POST' | 'PUT', path: string, body: unknown, bearer?: string) {
  return system.kernel.handle(
    new Request(`https://content.test${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        'idempotency-key': JSON.stringify(crypto.randomUUID()),
        ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
}

async function reportCount() {
  const result = await system.database.pool.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM content.report',
  );
  return result.rows[0]!.count;
}

test('active accounts without target grants report on standing content and react to a standing post', async () => {
  const { author, other, moderator, suspended } = system.actors;
  const pool = system.database.pool;
  const { realmId, policyId } = await provisionNativeDiscussionPlace(system.kernel, pool, author, {
    label: 'Standing roles',
  });
  const created = await request(
    'POST',
    '/v1/threads',
    {
      placeId: realmId,
      title: 'Standing role thread',
      body: fromPlainText('Standing role report and reaction fixture'),
      licence: 'MIT',
      subjectIds: [],
      visibility: 'published',
    },
    author.bearer,
  );
  expect(created.status).toBe(201);
  const { thread } = (await created.json()) as { thread: { id: string; firstPost: { id: string } } };
  const postId = thread.firstPost.id;
  const report = (target: { kind: string; id: string }, bearer: string) =>
    request('POST', '/v1/reports', { target, reason: 'spam' }, bearer);
  const reports = [
    { target: { kind: 'realm', id: realmId }, actor: author, role: 'community.realm.standing' },
    { target: { kind: 'thread', id: thread.id }, actor: other, role: 'content.thread.standing' },
    { target: { kind: 'post', id: postId }, actor: moderator, role: 'content.post.standing' },
  ];
  for (const { target, actor, role } of reports) {
    const grants = await pool.query(
      `SELECT
         (SELECT count(*)::int FROM access.resource_grant
          WHERE route=$1 AND resource_id=$2 AND subject_id=$3) AS direct,
         (SELECT grant_role FROM access.resource_role_grant
          WHERE route=$1 AND resource_id=$2 AND subject_kind='active_accounts' AND valid @> now()) AS standing`,
      [routeOf(target.id), target.id, actor.actor.accountId],
    );
    expect(grants.rows).toEqual([{ direct: 0, standing: role }]);
    const result = await report(target, actor.bearer);
    expect(result.status).toBe(201);
    expect(await result.json()).toMatchObject({ reportId: expect.any(String) });
  }

  const reactionGrant = await pool.query(
    `SELECT 1 FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$3 AND action='reaction:set'`,
    [routeOf(postId), postId, author.actor.accountId],
  );
  expect(reactionGrant.rowCount).toBe(0);
  const path = `/v1/posts/${postId}/reaction`;
  const reaction = await request('PUT', path, { kind: 'upvote' }, author.bearer);
  expect(reaction.status).toBe(200);
  expect(await reaction.json()).toEqual({ kind: 'upvote' });

  const beforeDenied = await reportCount();
  const anonymous = await request('PUT', path, { kind: 'downvote' });
  expect(anonymous.status).toBe(401);
  const denied = await report({ kind: 'post', id: postId }, suspended.bearer);
  expect(denied.status).toBe(401);
  // An installed policy is internal. Even the Realm owner cannot submit it as a report target.
  const retired = await report({ kind: 'board', id: policyId }, author.bearer);
  expect(retired.status).toBe(400);
  expect(await reportCount()).toBe(beforeDenied);
});
