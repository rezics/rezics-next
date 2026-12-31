import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import type { RatingCounter } from '../../src/access/rating-counter.ts';
import { readCommittedProjectionEnvelope, type CloudEvent } from '../../src/events/log.ts';
import { applyRatingChanges, applyRatingSegmentPageEvent, readAggregate } from '../../src/rating/aggregate-effect.ts';
import {
  advanceRatingSegment,
  beginRatingPopulationJob,
  finishRatingPopulationJob,
  processRatingSegmentPage,
  readRatingSegmentJob,
  type RatingRealmSegmentJob,
  type RatingSegmentJob,
  type SegmentCursor,
  type SegmentPageEventData,
} from '../../src/rating/segment-job.ts';
import { createVoterRealmsEffect } from '../../src/rating/voter-realms.ts';
import { STANDARD_QUESTION_ID } from '../../src/rating/votes.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { openGrowthDatabase, type GrowthDatabase } from '../support/growth.ts';

const route = 0x3a07;
const partition = partitionOf(route);
const at = '2026-10-27T10:00:00.000Z';
const countingKey = (voterId: string) => createHash('sha256').update(voterId).digest('hex');
const target = (ordinal: number) => `00000000-0000-7000-8000-3a07${ordinal.toString(16).padStart(8, '0')}`;
let database: GrowthDatabase;
let realmEffect: ReturnType<typeof createVoterRealmsEffect>;

function membership(voterId: string, realmId: string, role: 'member' | null): CloudEvent {
  return {
    specversion: '1.0',
    id: randomUUID(),
    source: 'urn:rezics:kernel',
    type: 'com.rezics.community.realm.membership.v1',
    time: at,
    datacontenttype: 'application/json',
    sequence: '1',
    data: {
      accountId: voterId,
      realmId,
      role,
      at: '2026-10-27 10:00:00+00',
      reservationId: newId(route),
      transactionId: newId(route),
    },
  };
}

async function seedVotes(voterId: string, count: number): Promise<void> {
  await database.admin.query(
    `INSERT INTO rating.vote (route, voter_id, question_id, target_id, units, revision, changed_at, transaction_id)
     SELECT $1, $2, $3, ('00000000-0000-7000-8000-3a07' || lpad(to_hex(n), 8, '0'))::uuid,
            n % 21, 1, $4::timestamptz, ('00000000-0000-7000-8000-3a07' || lpad(to_hex(n + 100000), 8, '0'))::uuid
     FROM generate_series(1, $5::integer) AS n`,
    [route, voterId, STANDARD_QUESTION_ID, at, count],
  );
}

async function job(voterId: string, realmId: string): Promise<RatingRealmSegmentJob> {
  const value = await readRatingSegmentJob(database.pool, { voterId, realmId });
  if (!value) throw new Error('Expected an active voter Realm job');
  return value;
}

async function pageAll(current: RatingSegmentJob, after: SegmentCursor | null = null): Promise<void> {
  let cursor = after;
  while (true) {
    const result = await processRatingSegmentPage(database.pool, { ...current, after: cursor });
    await applyPage(result.eventData);
    if (result.done) {
      await finishRatingPopulationJob(database.pool, current, result.nextJobs);
      return;
    }
    cursor = result.cursor;
  }
}

async function applyPage(data: SegmentPageEventData): Promise<void> {
  await applyRatingSegmentPageEvent(database.pool, async (_client, voterId) => countingKey(voterId), {
    specversion: '1.0',
    id: randomUUID(),
    source: 'urn:rezics:log:1.1',
    type: 'com.rezics.rating.segment.page.v1',
    time: at,
    datacontenttype: 'application/json',
    sequence: '1',
    data,
  });
}

beforeAll(async () => {
  database = await openGrowthDatabase();
  realmEffect = createVoterRealmsEffect(database.pool);
});

afterAll(async () => {
  if (database) await database.close();
});

async function realmDelivery({ voterId, realmId }: RatingRealmSegmentJob) {
  const source = (
    await database.admin.query<{ epoch: number; position: string }>(
      `SELECT epoch,position::text FROM core.outbox
       WHERE partition_no=$1 AND subject=$2 AND type='com.rezics.rating.voter-realm.changed.v1'
         AND data->>'realmId'=$3 ORDER BY core.outbox.position DESC LIMIT 1`,
      [partition, voterId, realmId],
    )
  ).rows[0];
  if (!source) throw new Error('Missing voter Realm source');
  const original = await readCommittedProjectionEnvelope(
    database.pool,
    { partition, epoch: source.epoch, position: BigInt(source.position) },
    1,
  );
  const event = original?.events[0];
  if (!event || event.type !== 'com.rezics.rating.voter-realm.changed.v1' || event.subject !== voterId)
    throw new Error('Missing original voter Realm transition');

  const counter: RatingCounter = async (_client, id) => countingKey(id);
  return async (progress: object | null, resolve = counter) => {
    const result = await advanceRatingSegment(database.pool, event, JSON.parse(JSON.stringify(progress)), resolve);
    expect(result.progress === null).toBe(result.done);
    const stored = JSON.stringify(result.progress);
    expect(stored).not.toContain(voterId);
    expect(stored).not.toContain(countingKey(voterId));
    expect(stored).not.toMatch(/"(?:votes|eventData|nextJobs|accountId|voterId|error|payload)"/);
    return result;
  };
}

async function pending(realmId: string): Promise<number> {
  const result = await database.admin.query<{ pending_jobs: number }>(
    `SELECT pending_jobs FROM rating.population_pending WHERE route = $1 AND population_id = $2`,
    [routeOf(realmId), realmId],
  );
  return result.rows[0]!.pending_jobs;
}

test('a native Realm delivery retries its committed page and resumes without persisting voter identity', async () => {
  const voterId = newId(route);
  const realmId = newId(0x6b07);
  await seedVotes(voterId, 235);
  await realmEffect.run(membership(voterId, realmId, 'member'));
  const advance = await realmDelivery(await job(voterId, realmId));
  const pageSizes = async () => {
    const pages = await database.admin.query<{ size: number }>(
      `SELECT jsonb_array_length(o.data->'votes') AS size FROM core.outbox o
       WHERE o.partition_no=$1 AND o.subject=$2 AND o.type='com.rezics.rating.segment.page.v1'
       ORDER BY o.position,o.event_seq LIMIT 5`,
      [partition, voterId],
    );
    return pages.rows.map(({ size }) => size);
  };
  const snapshot = await advance(null);
  let page = await advance(snapshot.progress);
  await expect(
    advance(page.progress, async () => {
      throw new Error('Interrupted after the page commit');
    }),
  ).rejects.toThrow('Interrupted after the page commit');
  expect(await pageSizes()).toEqual([100]);
  const sizes: number[] = [];
  for (const size of [100, 100, 35, 0]) {
    page = await advance(page.progress);
    expect(page.done).toBe(false);
    sizes.push(size);
    expect(await pageSizes()).toEqual(sizes);
  }
  const finish = await advance(page.progress);
  expect(finish).toEqual({ done: true, progress: null });
  expect(await advance(page.progress)).toEqual(finish);

  const row = await database.admin.query(
    `SELECT state FROM rating.voter_realm WHERE route = $1 AND voter_id = $2 AND realm_id = $3`,
    [route, voterId, realmId],
  );
  expect(row.rows[0].state).toBe('counted');
  expect(await pending(realmId)).toBe(0);
  // A late start can only observe its already released reservation.
  await advance(snapshot.progress);
  expect(await pending(realmId)).toBe(0);
  expect(
    (
      await database.admin.query(
        `SELECT FROM core.receipt WHERE partition_no=$1 AND principal_id=$2
       AND command_kind IN ('rating.segment.pending.start','rating.segment.pending.finish')`,
        [partitionOf(routeOf(realmId)!), voterId],
      )
    ).rows,
  ).toEqual([]);

  expect(
    await readAggregate(database.pool, {
      questionId: STANDARD_QUESTION_ID,
      populationId: realmId,
      targetId: target(1),
    }),
  ).toMatchObject({ count: 1n, sum: 1n, updating: false });
});

test('joining adds existing votes in resumable pages of at most 100, while replay resumes at the cursor', async () => {
  const voterId = newId(route);
  const realmId = newId(0x6b07);
  await seedVotes(voterId, 235);
  await realmEffect.run(membership(voterId, realmId, 'member'));
  const current = await job(voterId, realmId);
  await beginRatingPopulationJob(database.pool, current);

  expect(
    await readAggregate(database.pool, {
      questionId: STANDARD_QUESTION_ID,
      populationId: realmId,
      targetId: target(1),
    }),
  ).toMatchObject({ updating: true });

  const first = await processRatingSegmentPage(database.pool, { ...current, after: null });
  expect(first.eventData.votes).toHaveLength(100);
  await applyPage(first.eventData);

  // A crash before saving the cursor must not reapply the committed voter page.
  const replay = await processRatingSegmentPage(database.pool, { ...current, after: null });
  expect(replay.cursor).toEqual(first.cursor);
  expect(replay.eventData.votes).toEqual([]);
  expect(replay.done).toBe(false);

  const changedTarget = first.eventData.votes[49]!.targetId;
  await database.admin.query(
    `UPDATE rating.vote SET units = 13, revision = 2, changed_at = $4::timestamptz
     WHERE route = $1 AND voter_id = $2 AND question_id = $3 AND target_id = $5`,
    [route, voterId, STANDARD_QUESTION_ID, '2026-10-27T10:01:00.000Z', changedTarget],
  );
  await applyRatingChanges(database.pool, [
    {
      voterId,
      countingKey: countingKey(voterId),
      questionId: STANDARD_QUESTION_ID,
      populationId: realmId,
      targetId: changedTarget,
      units: 13,
      revision: 2,
      at: '2026-10-27T10:01:00.000Z',
    },
  ]);

  await pageAll(current, first.cursor);
  const aggregate = await readAggregate(database.pool, {
    questionId: STANDARD_QUESTION_ID,
    populationId: realmId,
    targetId: changedTarget,
  });
  expect(aggregate).toMatchObject({ count: 1n, sum: 13n, updating: false });
});

test('rejoining during prefix removal hands off all pages once even when the native replies are lost', async () => {
  const voterId = newId(route);
  const realmId = newId(0x6b07);
  await seedVotes(voterId, 235);
  await realmEffect.run(membership(voterId, realmId, 'member'));
  const add = await realmDelivery(await job(voterId, realmId));
  const adding = await add(null);
  const started = await add(adding.progress);
  const prefix = await add(started.progress);
  expect(prefix.progress).toMatchObject({ after: { targetId: target(100) } });

  await realmEffect.run(membership(voterId, realmId, null));
  const removing = await job(voterId, realmId);
  expect(removing.direction).toBe('removing');
  // The lost page reply still belongs to the original addition after the leave commits.
  expect(await add(started.progress)).toEqual(prefix);
  const superseded = await add(prefix.progress);
  expect(await add(superseded.progress)).toEqual({ done: true, progress: null });
  expect(await pending(realmId)).toBe(0);

  const remove = await realmDelivery(removing);
  const removal = await remove(null);
  const begun = await remove(removal.progress);
  await realmEffect.run(membership(voterId, realmId, 'member'));
  expect(await remove(removal.progress)).toEqual(begun);
  expect(await pending(realmId)).toBe(1);
  const removed = await remove(begun.progress);
  expect(removed.progress).toMatchObject({ after: { targetId: target(100) } });
  const handoff = await remove(removed.progress);
  const readding = await job(voterId, realmId);
  expect(handoff.progress).toMatchObject({
    phase: 'begin',
    direction: 'adding',
    replacing: removing.transitionId,
    transitionId: readding.transitionId,
  });
  // Lose both the terminal removal reply and the replacement's pending-counter reply.
  expect(await remove(removed.progress)).toEqual(handoff);
  let replacement = await remove(handoff.progress);
  expect(await remove(handoff.progress)).toEqual(replacement);
  expect(await pending(realmId)).toBe(1);

  expect(
    await readAggregate(database.pool, {
      questionId: STANDARD_QUESTION_ID,
      populationId: realmId,
      targetId: target(1),
    }),
  ).toMatchObject({ count: 0n, updating: true });

  // The original removal source must own its successor to completion.
  for (const through of [100, 200, 235]) {
    replacement = await remove(replacement.progress);
    expect(replacement.progress).toMatchObject({ direction: 'adding', after: { targetId: target(through) } });
  }
  const terminal = await remove(replacement.progress);
  expect(await remove(terminal.progress)).toEqual({ done: true, progress: null });
  expect(await pending(realmId)).toBe(0);
  expect(await readRatingSegmentJob(database.pool, { voterId, realmId })).toBeNull();

  const aggregate = await readAggregate(database.pool, {
    questionId: STANDARD_QUESTION_ID,
    populationId: realmId,
    targetId: target(1),
  });
  expect(aggregate).toMatchObject({ count: 1n, sum: 1n, updating: false });
  const totals = await database.admin.query(
    `SELECT count(*)::int AS count, sum(units)::int AS sum FROM rating.population_vote
     WHERE route = $1 AND population_id = $2 AND voter_id = $3 AND units IS NOT NULL`,
    [route, realmId, voterId],
  );
  expect(totals.rows[0]).toEqual({
    count: 235,
    sum: Array.from({ length: 235 }, (_, index) => (index + 1) % 21).reduce((a, b) => a + b, 0),
  });
});
