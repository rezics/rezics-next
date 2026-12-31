import { afterAll, beforeAll, expect, test } from 'bun:test';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import type { RatingCounter } from '../../src/access/rating-counter.ts';
import { runCommand } from '../../src/command/command.ts';
import { readCommittedProjectionEnvelope } from '../../src/events/log.ts';
import { MAX_HISTORY_PAYLOAD_BYTES } from '../../src/history/contract/index.ts';
import { applyRatingChanges, readAggregate } from '../../src/rating/aggregate-effect.ts';
import { advanceRatingSegment, processRatingSegmentPage } from '../../src/rating/segment-job.ts';
import { STANDARD_QUESTION_ID } from '../../src/rating/votes.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { openGrowthDatabase, type GrowthDatabase } from '../support/growth.ts';

const route = 0x3a0b;
const oldKey = '11'.padEnd(64, '0');
const newKey = '22'.padEnd(64, '0');
const changedAt = '2026-10-27 12:00:00.123456+00';
const transferredAt = '2026-10-27 13:00:00.123456+00';
const target = (ordinal: number) => `00000000-0000-7000-8000-3a0b${ordinal.toString(16).padStart(8, '0')}`;
let database: GrowthDatabase;

async function seedVote(input: {
  voterId: string;
  targetId: string;
  units: number;
  countingKey: string;
  at: string;
  populations: string[];
  counted?: boolean;
}): Promise<void> {
  await database.admin.query(
    `INSERT INTO rating.vote (route, voter_id, question_id, target_id, units, revision, changed_at, transaction_id)
     VALUES ($1, $2, $3, $4, $5, 1, $6::timestamptz, $7)`,
    [route, input.voterId, STANDARD_QUESTION_ID, input.targetId, input.units, input.at, newId(route)],
  );
  if (input.counted === false) return;
  await applyRatingChanges(
    database.pool,
    input.populations.map((populationId) => ({
      voterId: input.voterId,
      countingKey: input.countingKey,
      questionId: STANDARD_QUESTION_ID,
      populationId,
      targetId: input.targetId,
      units: input.units,
      revision: 1,
      at: input.at,
    })),
  );
}

async function counterEvent(voterId: string) {
  const change = await runCommand(database.pool, { maintenance: true, partition: partitionOf(route) }, async () => ({
    value: null,
    events: [
      {
        type: 'com.rezics.access.rating-counter.changed.v1',
        subject: voterId,
        data: { accountId: voterId, at: transferredAt },
      },
    ],
  }));
  const event = (await readCommittedProjectionEnvelope(database.pool, change, 1))?.events[0];
  if (!event) throw new Error('Missing native counter change');
  return event;
}

async function pending(populationId: string) {
  const result = await database.admin.query<{ pending_jobs: number }>(
    'SELECT pending_jobs FROM rating.population_pending WHERE route=$1 AND population_id=$2',
    [routeOf(populationId), populationId],
  );
  return result.rows[0]?.pending_jobs;
}

beforeAll(async () => {
  database = await openGrowthDatabase();
});

afterAll(async () => {
  if (database) await database.close();
});

test('counter change rekeys every vote by resumable pages and replay changes nothing', async () => {
  const voterId = newId(route);
  const oldControllerAccount = newId(route);
  const newControllerAccount = newId(route);
  const realmId = newId(0x6b0b);
  const populations = [GLOBAL_CONTEXT.id, realmId];
  await database.admin.query(
    `INSERT INTO rating.voter_realm (route, voter_id, realm_id, joined_at, state)
     VALUES ($1, $2, $3, $4::timestamptz, 'counted')`,
    [route, voterId, realmId, changedAt],
  );

  for (let ordinal = 1; ordinal <= 205; ordinal++)
    await seedVote({
      voterId,
      targetId: target(ordinal),
      units: ordinal % 21,
      countingKey: oldKey,
      at: changedAt,
      populations,
      counted: ordinal !== 205,
    });
  await seedVote({
    voterId: oldControllerAccount,
    targetId: target(1),
    units: 2,
    countingKey: oldKey,
    at: '2026-10-27 11:00:00.000000+00',
    populations,
  });
  await seedVote({
    voterId: newControllerAccount,
    targetId: target(1),
    units: 8,
    countingKey: newKey,
    at: '2026-10-27 12:30:00.000000+00',
    populations,
  });

  const event = await counterEvent(voterId);
  const counter: RatingCounter = async (_client, accountId, at) => {
    expect(accountId).toBe(voterId);
    expect(at).toBe(transferredAt);
    return newKey;
  };
  const advance = async (progress: object | null) => {
    const step = await advanceRatingSegment(database.pool, event, JSON.parse(JSON.stringify(progress)), counter);
    const stored = JSON.stringify(step.progress);
    expect(stored).not.toContain(voterId);
    expect(stored).not.toContain(transferredAt);
    expect(stored).not.toMatch(/"(?:votes|eventData|nextJobs|accountId|voterId|error|payload)"/);
    return step;
  };
  const snapshot = await advance(null);
  expect(snapshot.progress).toMatchObject({ phase: 'begin', transitionId: event.id, populations });
  expect(await pending(realmId)).toBeUndefined();
  // A later join cannot change the pending counters, command receipt digest
  // or finish set of this already captured transfer.
  const later = newId(0x6b0b);
  await database.admin.query(
    `INSERT INTO rating.voter_realm (route,voter_id,realm_id,joined_at,state,transition_id)
     VALUES ($1,$2,$3,$4::timestamptz,'adding',$5)`,
    [route, voterId, later, transferredAt, newId(route)],
  );
  await expect(
    advanceRatingSegment(database.pool, { ...event, subject: later }, snapshot.progress, counter),
  ).rejects.toThrow('Invalid rating segment transition event');
  await expect(
    advanceRatingSegment(database.pool, { ...event, id: newId(route) }, snapshot.progress, counter),
  ).rejects.toThrow('Invalid rating re-key transition');
  await expect(advance({ ...snapshot.progress, action: 'realm' })).rejects.toThrow('Invalid rating segment checkpoint');
  await expect(advance({ ...snapshot.progress, voterId })).rejects.toThrow('Invalid rating segment progress');
  const started = await advance(snapshot.progress);
  expect(await advance(snapshot.progress)).toEqual(started);
  expect(await pending(realmId)).toBe(1);
  expect(await pending(later)).toBeUndefined();
  let step = started;
  for (const through of [100, 200, 205]) {
    const previous = step.progress;
    step = await advance(previous);
    expect(step.progress).toMatchObject({
      phase: 'page',
      populations,
      after: { questionId: STANDARD_QUESTION_ID, targetId: target(through) },
    });
    if (through === 100) {
      const first = { questionId: STANDARD_QUESTION_ID, populationId: GLOBAL_CONTEXT.id, targetId: target(1) };
      const beforeReplay = await readAggregate(database.pool, first);
      expect(await advance(previous)).toEqual(step);
      expect(await readAggregate(database.pool, first)).toEqual(beforeReplay);
    }
  }
  const terminal = await advance(step.progress);
  expect(terminal.progress).toMatchObject({ phase: 'finish', populations });
  expect(await pending(realmId)).toBe(1);
  expect(await advance(terminal.progress)).toEqual({ done: true, progress: null });
  expect(await advance(terminal.progress)).toEqual({ done: true, progress: null });
  expect(await pending(later)).toBeUndefined();
  for (const populationId of populations) {
    expect(await pending(populationId)).toBe(0);
    const counts = await database.admin.query(
      `SELECT counting_key, count(*)::int AS count FROM rating.population_vote
       WHERE route = $1 AND population_id = $2 AND voter_id = $3
       GROUP BY counting_key ORDER BY counting_key`,
      [routeOf(target(1)), populationId, voterId],
    );
    expect(counts.rows).toEqual([{ counting_key: newKey, count: 205 }]);
    expect(
      await readAggregate(database.pool, {
        questionId: STANDARD_QUESTION_ID,
        populationId,
        targetId: target(1),
      }),
    ).toMatchObject({ count: 2n, sum: 10n });
    const oldControllerAggregate = await database.admin.query(
      `SELECT counting_key, units FROM rating.population_vote
       WHERE route = $1 AND population_id = $2 AND target_id = $3 AND units IS NOT NULL
       ORDER BY counting_key`,
      [routeOf(target(1)), populationId, target(1)],
    );
    expect(oldControllerAggregate.rows).toContainEqual({ counting_key: oldKey, units: 2 });
    expect(oldControllerAggregate.rows).toContainEqual({ counting_key: newKey, units: 8 });
  }
});

test('a transfer across the full Realm cap keeps both the event and the replay receipt readable', async () => {
  const voterId = newId(route);
  const realms = Array.from({ length: 100 }, () => newId(0x6b0b)).sort();
  const populations = [GLOBAL_CONTEXT.id, ...realms];
  await database.admin.query(
    `INSERT INTO rating.voter_realm(route,voter_id,realm_id,joined_at,state,transition_id)
     SELECT $1,$2,id,$3::timestamptz,'counted',id FROM unnest($4::uuid[]) id`,
    [route, voterId, changedAt, realms],
  );
  const keys = Array.from({ length: 18 }, (_, i) => target(500 + i));
  await database.admin.query(
    `INSERT INTO rating.vote(route,voter_id,question_id,target_id,units,revision,changed_at,transaction_id)
     SELECT $1,$2,$3,id,7,1,$4::timestamptz,id FROM unnest($5::uuid[]) id`,
    [route, voterId, STANDARD_QUESTION_ID, changedAt, keys],
  );
  const source = await counterEvent(voterId);
  const job = { voterId, direction: 'rekey' as const, transitionId: source.id, at: transferredAt, populations };
  const interrupted: RatingCounter = async () => {
    throw new Error('Pause after source commit');
  };
  let after: { questionId: string; targetId: string } | null = null;
  const delivered: string[] = [];
  for (let page = 0; page < keys.length && delivered.length < keys.length; page++) {
    await expect(processRatingSegmentPage(database.pool, { ...job, after }, interrupted)).rejects.toThrow(
      'Pause after source commit',
    );
    const row = (
      await database.admin.query(
        `SELECT r.response,o.data FROM core.receipt r JOIN core.outbox o USING(partition_no,epoch,position)
       WHERE r.partition_no=$1 AND r.principal_id=$2 AND r.command_kind='rating.segment.page'
         AND o.type='com.rezics.rating.segment.page.v1' AND o.subject=r.principal_id::text
       ORDER BY o.position DESC LIMIT 1`,
        [partitionOf(route), voterId],
      )
    ).rows[0]!;
    expect(Buffer.byteLength(JSON.stringify(row.response))).toBeLessThanOrEqual(MAX_HISTORY_PAYLOAD_BYTES);
    expect(Buffer.byteLength(JSON.stringify(row.data))).toBeLessThanOrEqual(MAX_HISTORY_PAYLOAD_BYTES);
    for (const vote of row.data.votes) {
      expect(vote.populations).toEqual(populations);
      delivered.push(vote.targetId);
    }
    after = row.response.cursor;
  }
  expect(delivered).toEqual(keys);
});

test('a re-key page does not restore votes for an ineligible account', async () => {
  const voterId = newId(route);
  await database.admin.query(
    `INSERT INTO rating.vote (route, voter_id, question_id, target_id, units, revision, changed_at, transaction_id)
     VALUES ($1, $2, $3, $4, 7, 1, $5::timestamptz, $6)`,
    [route, voterId, STANDARD_QUESTION_ID, target(900), changedAt, newId(route)],
  );
  await database.admin.query(
    `INSERT INTO rating.voter_state (route, voter_id, state, transition_id, purge_votes, populations)
     VALUES ($1, $2, 'ineligible', $3, false, '{}')`,
    [route, voterId, newId(route)],
  );
  const event = await counterEvent(voterId);
  const counter: RatingCounter = async () => newKey;
  let progress: object | null = null;
  let done = false;
  for (let step = 0; step < 6 && !done; step++) {
    const result = await advanceRatingSegment(database.pool, event, progress, counter);
    progress = result.progress;
    done = result.done;
  }
  expect(done).toBe(true);
  expect(progress).toBeNull();
  const page = await database.admin.query(
    `SELECT data->'allowMissing' AS allowed,data->'votes'->0->'populations' AS populations
       FROM core.outbox WHERE partition_no=$1 AND subject=$2 AND type='com.rezics.rating.segment.page.v1'
       ORDER BY position LIMIT 1`,
    [partitionOf(route), voterId],
  );
  expect(page.rows).toEqual([{ allowed: false, populations: [] }]);
  const rows = await database.admin.query(
    'SELECT count(*)::int AS count FROM rating.population_vote WHERE route = $1 AND voter_id = $2',
    [route, voterId],
  );
  expect(rows.rows[0].count).toBe(0);
  expect(await pending(GLOBAL_CONTEXT.id)).toBe(0);
});
