import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { threadTarget } from '../../src/content/commands.ts';
import insertPost from '../../src/content/create-post.sql';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';
import { observeSql } from './support/sql-observer.ts';

type World = Awaited<ReturnType<typeof realmBoardWorld>>;
const stale = { code: 'precondition_failed', effect_status: 'not_applied', retryable: false };
function opening(world: World) {
  return {
    title: 'A shared reading',
    body: fromPlainText('Which edition should we read?'),
    licence: 'MIT',
    visibility: 'published',
    placeId: world.realm.realmId,
    precondition: { authorId: world.owner.accountId, realmHeadRevisionId: world.realm.headRevisionId },
  };
}

test('an approved opening pins the actor and current place without invalidating an authorized receipt', async () => {
  const world = await realmBoardWorld();
  try {
    const path = '/v1/threads';
    const body = opening(world);
    const key = crypto.randomUUID();
    const { thread } = await world.checked('POST', path, body, 201, { key });
    const { realm } = await world.checked(
      'PATCH',
      '/v1/realms/' + body.placeId,
      { summary: 'New reading rules' },
      200,
      {
        headers: { 'if-match': JSON.stringify(body.precondition.realmHeadRevisionId) },
      },
    );
    expect((await world.checked('POST', path, body, 201, { key })).thread.id).toBe(thread.id);
    expect(await world.checked('POST', path, body, 412)).toMatchObject(stale);
    const precondition = { ...body.precondition, realmHeadRevisionId: realm.headRevisionId };
    expect((await world.checked('POST', path, { ...body, precondition }, 422, { key })).code).toBe(
      'idempotency_conflict',
    );
    await world.checked('POST', path, { ...body, precondition: { ...precondition, authorId: newId(0) } }, 412);
    await world.checked('POST', path, { ...body, precondition: { authorId: world.owner.accountId } }, 400);
    const global = { ...body, placeId: GLOBAL_CONTEXT };
    await world.checked('POST', path, global, 412);
    await world.checked('POST', path, { ...global, precondition: { ...precondition, realmHeadRevisionId: null } });
    await world.checked('POST', path, body, 403, { key, bearer: await world.owner.signIn(['thread:create']) });
  } finally {
    await world.close();
  }
}, 60_000);

test('a reviewed reply holds both approved heads and the place across partitions until publication', async () => {
  const world = await realmBoardWorld();
  try {
    const { checked, owner, db } = world;
    const body = opening(world);
    const placeRoute = routeOf(body.placeId)!;
    let key = crypto.randomUUID();
    while (partitionOf(threadTarget(world.routeKey, owner.accountId, key).route) === partitionOf(placeRoute))
      key = crypto.randomUUID();
    const created = await checked('POST', '/v1/threads', body, 201, { key });
    const path = '/v1/threads/' + created.thread.id;
    const { target, thread } = await checked('GET', path + '/reading-page', undefined, 200);
    const route = routeOf(thread.id)!;
    expect(partitionOf(route)).not.toBe(partitionOf(placeRoute));
    const posts = path + '/posts';
    const reply = (parent: { id: string; revisionId: string; securityRevision: string }) => ({
      boardId: thread.boardId,
      parentId: parent.id,
      licence: 'MIT',
      body: fromPlainText('I suggest the illustrated edition.'),
      precondition: {
        ...body.precondition,
        placeId: body.placeId,
        openingRevisionId: thread.firstPost.revisionId,
        parentRevisionId: parent.revisionId,
        boardSecurityRevision: target.boardSecurityRevision,
        threadSecurityRevision: thread.securityRevision,
        parentSecurityRevision: parent.securityRevision,
      },
    });
    const { post: parent } = await checked('POST', posts, reply(thread.firstPost));
    const nested = reply(parent);
    const expected = nested.precondition;
    for (const changed of [
      { placeId: GLOBAL_CONTEXT },
      { realmHeadRevisionId: null },
      { openingRevisionId: parent.revisionId },
      { parentRevisionId: thread.firstPost.revisionId },
      { boardSecurityRevision: '999' },
      { threadSecurityRevision: '999' },
      { parentSecurityRevision: '999' },
    ]) {
      expect(await checked('POST', posts, { ...nested, precondition: { ...expected, ...changed } }, 412)).toMatchObject(
        stale,
      );
    }
    await checked('POST', posts, { ...nested, boardId: newId(placeRoute) }, 412);
    await checked('POST', posts, { ...nested, parentId: null }, 400);

    // The same command can proceed once both homes are again on the same writer.
    const replyKey = crypto.randomUUID();
    const home = partitionOf(placeRoute);
    const original = (await db.admin.query('SELECT node FROM core.partition WHERE partition_no=$1', [home])).rows[0]!
      .node;
    try {
      await db.admin.query('UPDATE core.partition SET node=$2 WHERE partition_no=$1', [home, original + '-remote']);
      expect((await checked('POST', posts, nested, 503, { key: replyKey })).code).toBe('partition_unavailable');
    } finally {
      await db.admin.query('UPDATE core.partition SET node=$2 WHERE partition_no=$1', [home, original]);
    }
    // A concurrent writer cannot change even a non-key column between the comparisons and INSERT.
    const observer = observeSql(db.pool);
    const barrier = observer.hold({ statement: insertPost.sql }, 'before');
    const pending = checked('POST', posts, nested, 201, { key: replyKey });
    try {
      await Promise.race([
        barrier.entered,
        pending.then(() => {
          throw new Error('Reply missed the insert barrier');
        }),
      ]);
      const writer = await db.admin.connect();
      try {
        const held = (sql: string, args: unknown[] = []) =>
          expect(writer.query(sql + ' FOR NO KEY UPDATE NOWAIT', args)).rejects.toMatchObject({ code: '55P03' });
        await held('SELECT 1 FROM core.partition_coverage WHERE singleton');
        await held('SELECT 1 FROM community.realm WHERE route=$1 AND realm_id=$2', [placeRoute, body.placeId]);
        await held('SELECT 1 FROM content.publication_policy WHERE route=$1 AND board_id=$2', [
          placeRoute,
          thread.boardId,
        ]);
        await held('SELECT 1 FROM content.thread WHERE route=$1 AND thread_id=$2', [route, thread.id]);
        for (const id of [thread.firstPost.id, parent.id])
          await held('SELECT 1 FROM content.post WHERE route=$1 AND post_id=$2', [route, id]);
      } finally {
        writer.release();
      }
    } finally {
      barrier.release();
      await pending.catch(() => {});
      await observer.close();
    }
    const { post } = await pending;
    expect(post.parentId).toBe(parent.id);
    const edit = (entry: { id: string; revisionId: string }) =>
      checked('POST', '/v1/posts/' + entry.id + '/revisions', { body: fromPlainText('A revised selection.') }, 200, {
        headers: { 'if-match': JSON.stringify(entry.revisionId) },
      });
    const revised = await edit(parent);
    expect(await checked('POST', posts, nested, 412)).toMatchObject(stale);
    expect((await checked('POST', posts, nested, 201, { key: replyKey })).post.id).toBe(post.id);
    const renewed = reply(revised.post);
    await checked('POST', posts, renewed, 422, { key: replyKey });
    const restricted = await checked('POST', posts, { ...renewed, visibility: 'protected' });
    const protectedReply = reply(restricted.post);
    await checked('POST', posts, protectedReply, 412);
    const protectedChild = await checked('POST', posts, { ...protectedReply, visibility: 'protected' });
    expect(protectedChild.post.visibility).toBe('protected');

    await edit(thread.firstPost);
    expect(await checked('POST', posts, renewed, 412)).toMatchObject(stale);
    const remaining = await checked('GET', path + '/reading-page', undefined, 200);
    expect(remaining.replies.items.map((entry: { id: string }) => entry.id).sort()).toEqual(
      [parent.id, post.id, restricted.post.id, protectedChild.post.id].sort(),
    );
  } finally {
    await world.close();
  }
}, 120_000);
