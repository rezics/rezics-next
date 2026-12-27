import { testRouteKey } from '../support/test-kernel.ts';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createContentWorkAccess } from '../../src/content/register.ts';
import { createReplyNoticeEffect } from '../../src/content/reply-notices.ts';
import { contentNoticeEffects } from '../../src/content/relays.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { replyNoticeFixture } from './support/reply-notice-fixture.ts';
import { installRealmMember } from './support/native-board-host.ts';

let f: Awaited<ReturnType<typeof replyNoticeFixture>>;
beforeAll(async () => {
  f = await replyNoticeFixture();
});
afterAll(async () => {
  await f?.close();
});

test('the registered worker Access sends public replies without recipient credentials', async () => {
  let thread: Awaited<ReturnType<typeof f.thread>> | undefined;
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = await f.thread();
    if (routeOf(candidate.id) !== routeOf(f.boardId)) {
      thread = candidate;
      break;
    }
  }
  expect(thread).toBeDefined();
  const independentThread = thread!;
  expect(routeOf(independentThread.id)).not.toBe(routeOf(f.boardId));
  const post = await f.post(independentThread.id);
  const access = createContentWorkAccess(() => new Date(), f.db.pool);
  const effect = contentNoticeEffects(f.db.pool, access, testRouteKey()).find((candidate) => candidate.name === 'content_reply_notice');
  expect(effect).toBeDefined();
  await effect!.run((await f.envelope(post.id)).events.find(Boolean)!);
  expect((await f.notices(post.id)).map((row) => row.recipient_id)).toEqual([f.accounts.recipient]);
});

test('the real standing port observes a containing Realm read revocation at send time', async () => {
  const route = routeOf(f.boardId)!;
  const board = newId(route);
  const realm = newId(route),

    realmRevision = newId(route);
  const client = await f.db.admin.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO community.realm(route,realm_id,state,visibility,context_id,head_revision_id,created_at,creator)
      VALUES ($1,$2,'active','public',$3,$4,clock_timestamp(),$5)`,
      [route, realm,  newId(route), realmRevision, f.accounts.recipient],
    );
    await client.query(
      `INSERT INTO community.realm_revision(route,realm_id,revision_id,title,summary,visibility,context_id,created_at,author)
      SELECT route,realm_id,head_revision_id,'Reply Realm','','public',context_id,clock_timestamp(),creator
      FROM community.realm WHERE route=$1 AND realm_id=$2`,
      [route, realm],
    );
    await client.query(
      `INSERT INTO content.publication_policy(route,board_id,title,realm_id,visibility,security_revision,recorded_transaction_id)
      VALUES ($1,$2,'Realm reply policy',$3,'published',1,$4)`,
      [route, board, realm, crypto.randomUUID()],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  try {
    for (const account of [f.accounts.actor, f.accounts.principal, f.accounts.recipient]) {
      await f.accounts.grant(account, 'realm:read', { route, id: realm });
      await f.accounts.grant(account, 'realm:participate', { route, id: realm });
      await f.accounts.grant(account, 'board:read', { route, id: board });
      await f.accounts.grant(account, 'thread:create', { route, id: realm });
      await installRealmMember(f.db.pool, realm, account);
    }
    const thread = await f.thread(f.accounts.recipient, 'published', realm);
    const control = await f.post(thread.id);
    await createReplyNoticeEffect(f.db.pool, f.accounts.access).run(
      (await f.envelope(control.id)).events.find(Boolean)!,
    );
    expect(await f.notices(control.id)).toHaveLength(1);
    const post = await f.post(thread.id);
    expect((await f.call(f.accounts.recipient, 'GET', `/v1/posts/${post.id}`)).status).toBe(200);
    await f.db.admin.query(
      `INSERT INTO access.resource_denial(route,resource_id,subject_id,action,reason,valid,transaction_id)
      VALUES ($1,$2,$3,'realm:read','resource','(,)',$3)`,
      [route, realm, f.accounts.recipient],
    );
    expect((await f.call(f.accounts.recipient, 'GET', `/v1/posts/${post.id}`)).status).toBe(404);
    await createReplyNoticeEffect(f.db.pool, f.accounts.access).run((await f.envelope(post.id)).events.find(Boolean)!);
    expect(await f.notices(post.id)).toEqual([]);
  } finally {
    await f.db.admin.query('DELETE FROM access.resource_denial WHERE resource_id=$1 AND subject_id=$2', [
      realm,
      f.accounts.recipient,
    ]);
  }
});

test('domain read denial completes without retrying or writing a reply notice', async () => {
  const thread = await f.thread();
  const parent = await f.post(thread.id, f.accounts.recipient);
  const post = await f.post(thread.id, f.accounts.actor, parent.id);
  await f.db.admin.query(
    "UPDATE content.post SET visibility='taken_down',security_revision=security_revision+1 WHERE route=$1 AND post_id=$2",
    [routeOf(parent.id), parent.id],
  );
  await createReplyNoticeEffect(f.db.pool, f.accounts.access).run((await f.envelope(post.id)).events.find(Boolean)!);
  expect(await f.notices(post.id)).toEqual([]);
});
