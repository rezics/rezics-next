import { afterAll, beforeAll, expect, test } from 'bun:test';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { createReplyNoticeEffect } from '../../src/content/reply-notices.ts';
import { launchWork, registerEffects, shutdownWork } from '../../src/events/effects.ts';
import { effectWorkflowId } from '../../src/events/effect-workflow-id.ts';
import { BATCH_ENVELOPES, readCommittedProjectionEnvelope } from '../../src/events/log.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { replyNoticeFixture } from './support/reply-notice-fixture.ts';

let f: Awaited<ReturnType<typeof replyNoticeFixture>>;
let effects: ReturnType<typeof registerEffects>;
beforeAll(async () => {
  f = await replyNoticeFixture();
  // Native Auth provisioned the accounts and credentials. Release its
  // in-process executor before registering Content's durable workflows.
  await DBOS.shutdown({ deregister: true });
  effects = registerEffects([createReplyNoticeEffect(f.db.pool, f.accounts.access)], f.db.pool);
  await launchWork({ databaseUrl: f.db.url, systemDatabasePool: f.db.pool });
});
afterAll(async () => {
  try {
    await shutdownWork();
  } finally {
    await f?.close();
  }
});
async function deliver(postId: string) {
  // The point fixture contains the publication at its original sequence.
  // DBOS dispatch consumes the complete transaction, including earlier events.
  const published = await f.envelope(postId);
  const index = published.events.findIndex(Boolean);
  const envelope = await readCommittedProjectionEnvelope(f.db.pool, published, BATCH_ENVELOPES, 'projector');
  if (!envelope || index < 0) throw new Error('Missing committed publication envelope');
  expect(envelope.events[index]?.id).toBe(published.events[index]!.id);
  expect(envelope.events[index]?.type).toBe('com.rezics.content.post.published.v1');
  await effects.enqueue([envelope]);
  await DBOS.retrieveWorkflow(effectWorkflowId(envelope, index, 'content_reply_notice')).getResult();
}

test("a reply notifies the parent post's author and a top-level post notifies the thread's author, once each, never the actor", async () => {
  const thread = await f.thread();
  const top = await f.post(thread.id);
  const parent = await f.post(thread.id, f.accounts.principal);
  const reply = await f.post(thread.id, f.accounts.actor, parent.id);
  const self = await f.post(thread.id, f.accounts.recipient);
  // Dispatch and verify each durable notice after the post is already committed.
  // This includes the native envelope read and the registered DBOS workflow.
  for (const [recipient, post, count] of [
    ['thread-author', top, 1],
    ['parent-author', reply, 1],
    ['self', self, 0],
  ] as const) {
    const started = performance.now();
    await deliver(post.id);
    const settled = performance.now();
    const confirmed = await f.notices(post.id);
    if (process.env.REZICS_DISCUSSION_TIMING === '1')
      console.info(
        'discussion-notice',
        JSON.stringify({
          recipient,
          path: 'registered-workflow',
          settleMs: settled - started,
          confirmedMs: performance.now() - started,
          count: confirmed.length,
        }),
      );
    expect(confirmed).toHaveLength(count);
  }
  expect(await f.notices(top.id)).toEqual([
    {
      recipient_id: f.accounts.recipient,
      kind: 'reply',
      actor_id: f.accounts.actor,
      thread_id: thread.id,
      post_id: top.id,
      source_id: top.id,
    },
  ]);
  expect((await f.notices(reply.id)).map((row) => row.recipient_id)).toEqual([f.accounts.principal]);
  expect(await f.notices(self.id)).toEqual([]);
  // Opening-post events, when present, cannot notify their own actor.
  const opening = await f.db.admin.query(
    "SELECT 1 FROM core.outbox WHERE type='com.rezics.content.post.published.v1' AND data->>'itemId'=$1",
    [thread.firstPost.id],
  );
  if (opening.rowCount) {
    await deliver(thread.firstPost.id);
    expect(await f.notices(thread.firstPost.id)).toEqual([]);
  }
}, 60_000);

test('a recipient who cannot read the post at send time, who turned replies off, or who is deleted receives nothing', async () => {
  const controlThread = await f.thread();
  const control = await f.post(controlThread.id);
  await deliver(control.id);
  expect(await f.notices(control.id)).toHaveLength(1);
  for (const denial of [
    'realm',
    'thread',
    'ancestor',
    'post',
    'preference',
    'suspended',
    'fenced',
    'deleted',
    'draft',
  ] as const) {
    const thread = await f.thread();
    const parent = await f.post(thread.id, f.accounts.recipient);
    const post = await f.post(thread.id, f.accounts.actor, parent.id);
    const recipient = f.accounts.recipient;
    const target =
      denial === 'realm' ? f.placeId : denial === 'thread' ? thread.id : denial === 'ancestor' ? parent.id : post.id;
    const action = denial === 'realm' ? 'realm:read' : denial === 'thread' ? 'thread:read' : 'post:read';
    // Prove the recipient could read before the send-time change.
    expect((await f.call(recipient, 'GET', `/v1/posts/${post.id}`)).status).toBe(200);
    if (['realm', 'thread', 'ancestor', 'post'].includes(denial)) {
      await f.db.admin.query(
        `INSERT INTO access.resource_denial (route,resource_id,subject_id,action,reason,valid,transaction_id)
         VALUES ($1,$2,$3,$4,'resource','(,)',$3)`,
        [routeOf(target), target, recipient, action],
      );
      expect(
        (await f.call(recipient, 'GET', `/v1/posts/${post.id}`)).status,
        `${denial} denial must hide the post`,
      ).toBe(404);
    } else if (denial === 'preference') {
      const result = await f.call(recipient, 'PATCH', `/v1/accounts/${recipient}/preferences`, {
        expectedVersion: 0,
        notifications: { reply: false },
      });
      expect(result.status).toBe(200);
    } else if (denial === 'draft') {
      await f.db.admin.query("UPDATE content.thread SET visibility='draft' WHERE route=$1 AND thread_id=$2", [
        routeOf(thread.id),
        thread.id,
      ]);
    } else {
      await f.db.admin.query(`UPDATE access.account SET state=$3,authn_fenced=$4 WHERE route=$1 AND account_id=$2`, [
        routeOf(recipient),
        recipient,
        denial === 'fenced' ? 'active' : denial,
        denial === 'fenced',
      ]);
    }
    await deliver(post.id);
    expect(await f.notices(post.id), `${denial} at send time`).toEqual([]);
    // Restore the fixture, then replay: a completed negative outcome stays negative.
    await f.db.admin.query('DELETE FROM access.resource_denial WHERE resource_id=$1 AND subject_id=$2', [
      target,
      recipient,
    ]);
    await f.db.admin.query(
      "UPDATE access.account SET state='active',authn_fenced=false WHERE route=$1 AND account_id=$2",
      [routeOf(recipient), recipient],
    );
    await f.db.admin.query('DELETE FROM access.account_preferences WHERE route=$1 AND account_id=$2', [
      routeOf(recipient),
      recipient,
    ]);
    await f.db.admin.query("UPDATE content.thread SET visibility='published' WHERE route=$1 AND thread_id=$2", [
      routeOf(thread.id),
      thread.id,
    ]);
    if (['realm', 'thread', 'ancestor', 'post'].includes(denial)) {
      expect((await f.call(recipient, 'GET', `/v1/posts/${post.id}`)).status, `restored after ${denial} denial`).toBe(
        200,
      );
    }
    await deliver(post.id);
    expect(await f.notices(post.id), `${denial} after replay`).toEqual([]);
    if (process.env.REZICS_DISCUSSION_TIMING === '1')
      console.info('reply-refusal', JSON.stringify({ denial, replay: true }));
  }
}, 120_000);

test('replayed post events add no second notice', async () => {
  const thread = await f.thread();
  const post = await f.post(thread.id);
  await deliver(post.id);
  expect(await f.notices(post.id)).toHaveLength(1);
  await deliver(post.id);
  expect(await f.notices(post.id)).toHaveLength(1);
  // A second effect invocation still reaches the store's unique source constraint.
  const envelope = await f.envelope(post.id);
  await createReplyNoticeEffect(f.db.pool, f.accounts.access).run(envelope.events.find(Boolean)!);
  expect(await f.notices(post.id)).toHaveLength(1);
}, 60_000);

test('reply effects require a closed publication payload and its exact available source revision and actor', async () => {
  const thread = await f.thread();
  const post = await f.post(thread.id);
  const source = (await f.envelope(post.id)).events.find(Boolean)!;
  const effect = createReplyNoticeEffect(f.db.pool, f.accounts.access);
  expect(effect.types).toEqual(['com.rezics.content.post.published.v1']);
  for (const type of ['thread.created', 'post.created', 'revision.created'])
    await expect(effect.run({ ...source, type: `com.rezics.content.${type}.v1` })).rejects.toThrow(
      'Invalid reply notice source event',
    );
  await expect(effect.run({ ...source, data: { ...(source.data as object), unexpected: true } })).rejects.toThrow(
    'Invalid reply notice source event',
  );
  for (const changes of [{ revisionId: newId(routeOf(post.id)!) }, { actorId: f.accounts.principal }])
    await effect.run({ ...source, data: { ...(source.data as object), ...changes } });
  expect(await f.notices(post.id)).toEqual([]);
  await deliver(post.id);
  expect(await f.notices(post.id)).toHaveLength(1);
}, 60_000);
