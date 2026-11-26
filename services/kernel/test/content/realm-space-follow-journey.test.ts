import { expect, test } from 'bun:test';
import type { Pool } from 'pg';
import type { FeedPage } from '../../src/content/feed-contract.ts';
import { withFeedReadConnection } from '../../src/content/feed-read-connection.ts';
import { deadlineFor } from '../../src/request/deadline.ts';
import { partitionOf, routeOf } from '../../src/route/contract.ts';
import { startOutcomeWorkerProcess } from '../search/support/outcome-rpc.ts';
import { workerTestEnv } from '../support/worker-env.ts';
import { createReactionRelayBase } from './reaction-relay-convergence-fixture.ts';

/** Read only this fixture's event, candidate, inverse and workflow metadata; no extra work on the passing path. */
async function readDeliveryDiagnostic(pool: Pool, viewerId: string, spaceId: string, threadId: string) {
  const result = await withFeedReadConnection(pool, deadlineFor(5_000), (client) =>
    client.query(
      `WITH thread_event AS (
         SELECT concat_ws('.', partition_no, epoch, position, event_seq) AS event_key
         FROM core.outbox
         WHERE type='com.rezics.content.thread.created.v1' AND data->>'threadId'=$1
         ORDER BY partition_no, epoch, position, event_seq LIMIT 1
       ), follow_event AS (
         SELECT concat_ws('.', partition_no, epoch, position, event_seq) AS event_key
         FROM core.outbox
         WHERE type='com.rezics.library.follow.updated.v1' AND subject=$2::text AND data->>'targetId'=$3::text
         ORDER BY partition_no, epoch, position, event_seq LIMIT 1
       ), roots AS (
         SELECT t.event_key AS thread_event, f.event_key AS follow_event,
           t.event_key || ':space:' || $3::text AS activity_id
         FROM (SELECT 1) anchor LEFT JOIN thread_event t ON true LEFT JOIN follow_event f ON true
       )
       SELECT r.thread_event, r.follow_event, r.activity_id,
         (SELECT true FROM content.feed_activity
           WHERE route=$4 AND target_type='space' AND target_id=$3::text::uuid AND activity_id=r.activity_id) AS inventory,
         (SELECT eligible FROM library.follow_count_pair WHERE route=$4 AND target_type='space'
           AND target_id=$3::text::uuid AND original_id=$3::text::uuid AND account_id=$2::text::uuid) AS inverse_eligible,
         (SELECT status FROM dbos.workflow_status WHERE workflow_uuid='feed:' || r.activity_id || ':start') AS fanout,
         (SELECT status FROM dbos.workflow_status WHERE workflow_uuid='follow-feed:' || r.follow_event || ':start')
           AS backfill,
         (SELECT true FROM content.feed_inbox WHERE route=$5 AND account_id=$2::text::uuid
           AND activity_id=r.activity_id) AS inbox,
         (SELECT ready FROM library.follow_count_health WHERE node=0) AS count_root_ready
       FROM roots r`,
      [threadId, viewerId, spaceId, routeOf(spaceId), routeOf(viewerId)],
    ),
  );
  return result.rows[0];
}

// Given a reader can view a public Realm but is not a member,
// When the reader explicitly follows its Space and another account publishes in that Realm,
// Then the normal worker delivers a private Following item. Unfollowing immediately removes
// it from a fresh read without changing Realm membership or waiting for inbox cleanup.
test('native Space follow delivers a later Realm thread through the default worker and unfollow hides it', async () => {
  const world = await createReactionRelayBase();
  let worker: ReturnType<typeof startOutcomeWorkerProcess> | undefined;
  try {
    for (const group of ['personal_library', 'reading_progress', 'search'])
      await world.command('POST', `/v1/platform/exposure/${group}:open`, undefined, {
        bearer: world.governance.bearer,
        expectedStatus: 200,
      });

    const { realmId, boardId } = world.mainTarget;
    const realmPath = `/v1/realms/${realmId}`;
    const viewer = world.other;
    const pool = world.system.database.pool;
    const realm = await world.call('GET', realmPath, { bearer: viewer.bearer });
    expect(realm.response.status, realm.text).toBe(200);
    const spaceId = (realm.value as { realm: { spaceId: string } }).realm.spaceId;
    const membership = async () => {
      const result = await world.call('GET', `${realmPath}/members/me`, { bearer: viewer.bearer });
      expect(result.response.status, result.text).toBe(200);
      return result.value;
    };
    expect(await membership()).toMatchObject({ state: 'none' });

    worker = startOutcomeWorkerProcess(
      workerTestEnv({
        DATABASE_URL: pool.options.connectionString!,
        KERNEL_ROUTE_KEY: Buffer.from(world.system.routeKey).toString('base64url'),
      }),
      { searchDisabled: true },
    );
    await worker.ready;

    const followPath = `/v1/follows/${spaceId}`;
    const followed = await world.command<{ follow: unknown }>('PUT', followPath, undefined, {
      bearer: viewer.bearer,
    });
    expect(followed.follow).toMatchObject({
      targetType: 'space',
      targetId: spaceId,
      state: 'following',
      reason: 'explicit',
    });
    expect(await membership()).toMatchObject({ state: 'none' });

    // No test writes or queues an inbox row. A committed HTTP publication is the only source.
    const thread = await world.createThread(boardId, 'Published after the reader followed');
    const page = async () => {
      const result = await world.call('GET', '/v1/feedItems?stream=following&kind=thread&limit=20', {
        bearer: viewer.bearer,
      });
      expect(result.response.status, result.text).toBe(200);
      expect(result.response.headers.get('cache-control')).toBe('private, no-store');
      return result.value as FeedPage;
    };

    const source = await withFeedReadConnection(pool, deadlineFor(5_000), (client) =>
      client.query<{ key: string }>(
        `SELECT concat_ws('.', partition_no, epoch, position, event_seq) AS key
         FROM core.outbox
         WHERE partition_no=$1 AND type='com.rezics.content.thread.created.v1' AND data->>'threadId'=$2
         ORDER BY position, event_seq LIMIT 2`,
        [partitionOf(thread.threadRoute), thread.threadId],
      ),
    );
    expect(source.rows).toEqual([{ key: expect.any(String) }]);
    const activityId = `${source.rows[0]!.key}:space:${spaceId}`;
    const deadline = deadlineFor(90_000);
    const readDelivery = (deadline: number) =>
      withFeedReadConnection(pool, deadline, (client) =>
        client.query<{ activity_id: string }>(
          `SELECT activity_id FROM content.feed_inbox
           WHERE route=$1 AND account_id=$2 AND activity_id=$3
             AND concat_ws('.', activity#>>'{source,partition}', activity#>>'{source,epoch}',
               activity#>>'{source,position}', activity#>>'{source,eventIndex}')
               || ':space:' || $5::text = activity_id
             AND activity#>>'{object,id}'=$4
             AND activity#>>'{object,kind}'='thread'
             AND activity#>>'{target,type}'='space'
             AND activity#>>'{target,id}'=$5`,
          [routeOf(viewer.accountId), viewer.accountId, activityId, thread.threadId, spaceId],
        ),
      );

    // Wait on one exact inbox key, not hundreds of full feed reads competing with its own worker.
    // This read-only barrier does not certify authorization or substitute for the user-facing read.
    let delivery: { activity_id: string }[] = [];
    let interval = 50;
    let probeError: string | undefined;
    while (Date.now() < deadline) {
      try {
        delivery = (await readDelivery(deadline)).rows;
      } catch (error) {
        probeError = error instanceof Error ? error.name : 'unknown';
        break;
      }
      if (delivery.length) break;
      await Bun.sleep(Math.max(0, Math.min(interval, deadline - Date.now())));
      interval = Math.min(interval * 2, 500);
    }
    if (!delivery.length) {
      const stages = await readDeliveryDiagnostic(pool, viewer.accountId, spaceId, thread.threadId).catch((error) => ({
        probe: error instanceof Error ? error.name : 'unknown',
      }));
      console.error('Realm Following worker delivery barrier failed', JSON.stringify({ probeError, stages }));
    }
    expect(delivery, worker.recentOutput.slice(-4_000)).toEqual([{ activity_id: activityId }]);

    const delivered = await page();
    expect(delivered.sources.following).toBe('ready');
    expect(delivered.feedItems.filter((item) => item.key.id === thread.threadId)).toMatchObject([
      { source: 'following', key: { owner: 'content', kind: 'thread', id: thread.threadId } },
    ]);

    const unfollowed = await world.command<{ follow: unknown }>('DELETE', followPath, undefined, {
      bearer: viewer.bearer,
      expectedStatus: 200,
    });
    expect(unfollowed.follow).toMatchObject({ targetId: spaceId, state: 'unfollowed', reason: 'explicit' });
    const readback = await world.call('GET', followPath, { bearer: viewer.bearer });
    expect(readback.response.status, readback.text).toBe(200);
    expect(readback.value?.follow).toMatchObject({ targetId: spaceId, state: 'unfollowed' });
    const fresh = await page();
    expect(fresh.sources.following).toBe('ready');
    expect(fresh.feedItems.some((item) => item.key.id === thread.threadId)).toBe(false);
    expect(await membership()).toMatchObject({ state: 'none' });
    // Current owner support, not eventual deletion, must account for disappearance.
    expect((await readDelivery(deadlineFor(5_000))).rows).toEqual(delivery);
  } finally {
    try {
      await worker?.close();
    } finally {
      await world.system.close();
    }
  }
}, 240_000);
