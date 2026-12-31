import { expect, test } from 'bun:test';
import type { Pool } from 'pg';
import type { FeedPage } from '../../src/content/feed-contract.ts';
import { FOLLOW_ACTIVITY_PAGE_RETRIES } from '../../src/content/feed-delivery.ts';
import { FollowCountUnavailableError, FollowCountTargetAbsentError } from '../../src/library/contract/index.ts';
import { COMMAND_STEP_RETRIES } from '../../src/work/retries.ts';
import { withFeedReadConnection } from '../../src/content/feed-read-connection.ts';
import { deadlineFor } from '../../src/request/deadline.ts';
import { partitionOf, routeOf } from '../../src/route/contract.ts';
import { startOutcomeWorkerProcess } from '../search/support/outcome-rpc.ts';
import { workerTestEnv } from '../support/worker-env.ts';
import { createReactionRelayBase } from './reaction-relay-convergence-fixture.ts';

/** Read only this fixture's events, candidate, inverse and delivery state on failure. */
async function readDeliveryDiagnostic(pool: Pool, viewerId: string, realmId: string, threadId: string) {
  const result = await withFeedReadConnection(pool, deadlineFor(5_000), (client) =>
    client.query(
      `WITH thread_event AS (
         SELECT concat_ws('.', partition_no, epoch, position, event_seq) AS event_key
         FROM core.outbox
         WHERE type='com.rezics.content.thread.created.v1' AND data->>'threadId'=$1
         ORDER BY partition_no, epoch, position, event_seq LIMIT 1
       ), follow_event AS (
         SELECT partition_no, position, event_seq, concat_ws('.', partition_no, epoch, position, event_seq) AS event_key
         FROM core.outbox
         WHERE type='com.rezics.library.follow.updated.v1' AND subject=$2::text AND data->>'targetId'=$3::text
         ORDER BY partition_no, epoch, position, event_seq LIMIT 1
       ), roots AS (
         SELECT t.event_key AS thread_event, f.event_key AS follow_event,
           (SELECT state FROM core.history_event_consumer c WHERE c.partition_no=f.partition_no
             AND c.position=f.position AND c.event_seq=f.event_seq AND c.consumer='library_follow_activity') AS backfill,
           t.event_key || ':realm:' || $3::text AS activity_id
         FROM (SELECT 1) anchor LEFT JOIN thread_event t ON true LEFT JOIN follow_event f ON true
       )
       SELECT r.thread_event, r.follow_event, r.activity_id,
         (SELECT true FROM content.feed_activity
           WHERE route=$4 AND target_type='realm' AND target_id=$3::text::uuid AND activity_id=r.activity_id) AS inventory,
         (SELECT eligible FROM library.follow_count_pair WHERE route=$4 AND target_type='realm'
           AND target_id=$3::text::uuid AND original_id=$3::text::uuid AND account_id=$2::text::uuid) AS inverse_eligible,
         (SELECT fanout_state FROM content.feed_activity
           WHERE route=$4 AND target_type='realm' AND target_id=$3::text::uuid AND activity_id=r.activity_id) AS fanout,
         r.backfill,
         (SELECT true FROM content.feed_inbox WHERE route=$5 AND account_id=$2::text::uuid
           AND activity_id=r.activity_id) AS inbox,
         (SELECT ready FROM library.follow_count_health WHERE node=0) AS count_root_ready
       FROM roots r`,
      [threadId, viewerId, realmId, routeOf(realmId), routeOf(viewerId)],
    ),
  );
  return result.rows[0];
}

test('only Follow activity pages additionally retry a temporarily unavailable inverse', () => {
  const unready = new FollowCountUnavailableError();
  expect(COMMAND_STEP_RETRIES.shouldRetry(unready)).toBe(false);
  expect(FOLLOW_ACTIVITY_PAGE_RETRIES.shouldRetry(unready)).toBe(true);
  expect(FOLLOW_ACTIVITY_PAGE_RETRIES.maxAttempts).toBe(COMMAND_STEP_RETRIES.maxAttempts);
  expect(FOLLOW_ACTIVITY_PAGE_RETRIES.shouldRetry({ code: '40001' })).toBe(true);
  expect(FOLLOW_ACTIVITY_PAGE_RETRIES.shouldRetry(new FollowCountTargetAbsentError())).toBe(false);
  expect(FOLLOW_ACTIVITY_PAGE_RETRIES.shouldRetry({ reason: 'moved' })).toBe(false);
  expect(FOLLOW_ACTIVITY_PAGE_RETRIES.shouldRetry(new Error(unready.message))).toBe(false);
});

// Given a reader can view a public Realm but is not a member,
// When the reader explicitly follows its Realm and another account publishes in that Realm,
// Then the normal worker delivers a private Following item. Unfollowing immediately removes
// it from a fresh read without changing Realm membership or waiting for inbox cleanup.
test('native Realm follow delivers a later Realm thread through the default worker and unfollow hides it', async () => {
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

    const followPath = `/v1/follows/${realmId}`;
    const followed = await world.command<{ follow: unknown }>('PUT', followPath, undefined, {
      bearer: viewer.bearer,
    });
    expect(followed.follow).toMatchObject({
      targetType: 'realm',
      targetId: realmId,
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
    const activityId = `${source.rows[0]!.key}:realm:${realmId}`;
    const deadline = deadlineFor(90_000);
    const readDelivery = (deadline: number) =>
      withFeedReadConnection(pool, deadline, (client) =>
        client.query<{ activity_id: string }>(
          `SELECT activity_id FROM content.feed_inbox
           WHERE route=$1 AND account_id=$2 AND activity_id=$3
             AND concat_ws('.', activity#>>'{source,partition}', activity#>>'{source,epoch}',
               activity#>>'{source,position}', activity#>>'{source,eventIndex}')
               || ':realm:' || $5::text = activity_id
             AND activity#>>'{object,id}'=$4
             AND activity#>>'{object,kind}'='thread'
             AND activity#>>'{target,type}'='realm'
             AND activity#>>'{target,id}'=$5`,
          [routeOf(viewer.accountId), viewer.accountId, activityId, thread.threadId, realmId],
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
      const stages = await readDeliveryDiagnostic(pool, viewer.accountId, realmId, thread.threadId).catch((error) => ({
        probe: error instanceof Error ? error.name : 'unknown',
      }));
      console.error('Realm Following worker delivery barrier failed', JSON.stringify({ probeError, stages }));
    }
    expect(delivery, worker.recentOutput.slice(-4_000)).toEqual([{ activity_id: activityId }]);

    // A backfill can win the race and insert the same candidate. Require the real fanout to
    // finish too, otherwise later followers may miss this post even though one reader saw it.
    const fanoutStart = performance.now();
    const readFanout = async () =>
      withFeedReadConnection(
        pool,
        deadlineFor(5_000),
        async (client) =>
          (
            await client.query<{ status: string }>(
              `SELECT fanout_state AS status FROM content.feed_activity
               WHERE route=$1 AND target_type='realm' AND target_id=$2 AND activity_id=$3`,
              [routeOf(realmId), realmId, activityId],
            )
          ).rows[0]?.status,
      );
    let status = await readFanout();
    let wait = 100;
    while (status !== 'done' && status !== 'failed' && performance.now() - fanoutStart < 150_000) {
      await Bun.sleep(wait);
      wait = Math.min(wait * 2, 2000);
      status = await readFanout();
    }
    expect(status, worker.recentOutput.slice(-1600)).toBe('done');
    expect((await readDelivery(deadlineFor(5_000))).rows).toEqual(delivery);
    // The activity and its recipients belong to their native stores. Neither
    // technical notification needs a locator in the immutable event subject.
    const markers = await pool.query(
      `(SELECT type, subject FROM core.outbox
         WHERE partition_no=$1 AND type='com.rezics.content.feed.indexed.v1' ORDER BY position DESC LIMIT 1)
       UNION ALL
       (SELECT type, subject FROM core.outbox
         WHERE partition_no=$2 AND type='com.rezics.content.feed.delivered.v1' ORDER BY position DESC LIMIT 1)
       ORDER BY type`,
      [partitionOf(routeOf(realmId)!), partitionOf(routeOf(viewer.accountId)!)],
    );
    expect(markers.rows).toEqual([
      { type: 'com.rezics.content.feed.delivered.v1', subject: null },
      { type: 'com.rezics.content.feed.indexed.v1', subject: null },
    ]);
    console.info('following-fanout', JSON.stringify({ afterInboxMs: performance.now() - fanoutStart, status }));
    const delivered = await page();
    expect(delivered.sources.following).toBe('ready');
    expect(delivered.feedItems.filter((item) => item.key.id === thread.threadId)).toMatchObject([
      { source: 'following', key: { owner: 'content', kind: 'thread', id: thread.threadId } },
    ]);

    const unfollowed = await world.command<{ follow: unknown }>('DELETE', followPath, undefined, {
      bearer: viewer.bearer,
      expectedStatus: 200,
    });
    expect(unfollowed.follow).toMatchObject({ targetId: realmId, state: 'unfollowed', reason: 'explicit' });
    const readback = await world.call('GET', followPath, { bearer: viewer.bearer });
    expect(readback.response.status, readback.text).toBe(200);
    expect(readback.value?.follow).toMatchObject({ targetId: realmId, state: 'unfollowed' });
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
}, 360_000);
