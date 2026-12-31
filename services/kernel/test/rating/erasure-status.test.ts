import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { drainPublicFigures } from '../../src/rating/public-figure.ts';
import { nativeStoreBlocker } from '../../src/access/erasure-native-stores.ts';
import { runCommand } from '../../src/command/command.ts';
import { createClassificationBallotRelay } from '../../src/rating/classification-ballot-projector.ts';
import { CLASSIFICATION_BALLOT_CHANGED } from '../../src/rating/events.ts';
import { advanceRatingErasure } from '../../src/rating/erasure-worker.ts';
import { readRatingErasureDone } from '../../src/rating/erasure-status.ts';
import acknowledgePage from '../../src/rating/erasure-dispatch-ack.sql';
import deletePopulationVote from '../../src/rating/population-vote-delete.sql';
import { applyRatingChanges, applyRatingSegmentPageEvent } from '../../src/rating/aggregate-effect.ts';
import { createVoterEligibilityEffect, readRatingEligibilityJob } from '../../src/rating/eligibility.ts';
import { advanceRatingTerminalDispatch } from '../../src/rating/erasure-dispatch.ts';
import { STANDARD_QUESTION_ID } from '../../src/rating/votes.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import { newId, PARTITIONS, partitionOf, routeOf } from '../../src/route/route.ts';
import { nativeFixture } from '../access/native-account-bindings-fixture.ts';
import { deletePersona } from '../support/account-deletion.ts';
import { measure, openGrowthDatabase, type GrowthDatabase } from '../support/growth.ts';
import { createPersonas } from '../support/personas.ts';
import { testKernel } from '../support/test-kernel.ts';
import { observeSql } from '../content/support/sql-observer.ts';

let db: GrowthDatabase;
let auth: Awaited<ReturnType<typeof nativeFixture>>;
let people: Awaited<ReturnType<typeof createPersonas>>;
const countingKey = (id: string) => createHash('sha256').update(id).digest('hex');
beforeAll(async () => {
  db = await openGrowthDatabase();
  auth = await nativeFixture(db.pool);
  const service = auth.host.service;
  const kernel = testKernel({
    pool: db.pool,
    auth: { ...service.verifier, fetch: (url, init) => service.handler(new Request(url, init)) },
    writeRate: createWriteRateLimiter({ secret: 'rating-erasure-status-native-test-secret' }),
  });
  people = await createPersonas(kernel, { version: 1, pool: db.pool, auth });
}, 360000);
afterAll(async () => {
  await auth?.close();
  await db?.close();
});

async function counterBlocker(accountId: string) {
  const client = await db.admin.connect();
  try {
    await client.query('BEGIN');
    return await nativeStoreBlocker(
      client,
      'rating_counter_controller',
      [String(routeOf(accountId)), accountId, '-infinity'],
      accountId,
      'account_id',
    );
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}

async function finishTargets(accountId: string) {
  const route = routeOf(accountId)!;
  const partition = partitionOf(route);
  const relay = createClassificationBallotRelay(db.pool);
  for (let turn = 0; turn < 32; turn++) {
    const result = await relay.run(partition);
    if (result.status !== 'read') throw new Error('Classification relay unavailable');
    if (result.envelopes === 0) break;
  }
  expect((await readRatingErasureDone({ pool: db.pool }, accountId)).done).toBe(false);
  expect(await counterBlocker(accountId)).toBe('rating-controller-projection-custody');
  // A real source tombstone and active physical homes. No family coverage
  // or Community acknowledgement is installed by this Rating fixture.
  const seals = await db.admin.query(
    `INSERT INTO core.history_seal(partition_no,account_route,account_id,barrier_id,phase)
     SELECT h.partition_no,e.route,e.account_id,e.account_id,'sealed'
     FROM core.partition h,access.erasure e
     WHERE e.route=$1 AND e.account_id=$2 AND e.version=1 AND h.write_state='active' AND h.moved_to IS NULL
     ON CONFLICT(partition_no,account_route,account_id) DO UPDATE SET phase='sealed',barrier_id=EXCLUDED.barrier_id`,
    [route, accountId],
  );
  expect(seals.rowCount).toBe(PARTITIONS);
  for (let turn = 0; turn < PARTITIONS + 100; turn++) {
    if (!(await advanceRatingErasure(db.pool))) break;
  }
  expect(await counterBlocker(accountId)).toBeNull();
}

test('rating erasure status is done only after every vote, population vote and voter Realm row of a deleted voter is gone', async () => {
  const voter = people.alice;
  const route = routeOf(voter.accountId)!;
  const realms = [newId(0x6b09), newId(0x6b0a)];
  const populations = [GLOBAL_CONTEXT.id, ...realms];
  const at = new Date().toISOString();
  const targets = Array.from({ length: 205 }, (_, i) => newId(0x3100 + (i % 3) * 0x10));
  await db.admin.query(
    `INSERT INTO rating.vote(route,voter_id,question_id,target_id,units,revision,changed_at,transaction_id)
     SELECT $1,$2,$3,id,10,1,$4,id FROM unnest($5::uuid[]) AS t(id)`,
    [route, voter.accountId, STANDARD_QUESTION_ID, at, targets],
  );
  // More than one cleanup page in each store, including an unanswered definition and a clear.
  const personal = Array.from({ length: 102 }, () => newId(route));
  await db.admin.query(
    `INSERT INTO rating.question(id,owner_id,personal,personal_state,personal_lifecycle_revision,revision,meaning,label,grain,minimum_units,maximum_units,step_units)
     SELECT id,$1,true,'active',1,1,'Private criterion','Motivation','work',0,10,1 FROM unnest($2::uuid[]) AS t(id)`,
    [voter.accountId, personal],
  );
  await db.admin.query(
    `INSERT INTO rating.vote(route,voter_id,question_id,target_id,personal,units,revision,changed_at,transaction_id)
     SELECT $1,$2,id,$3,true,CASE WHEN n=1 THEN NULL ELSE 0 END,2,$4,id
     FROM unnest($5::uuid[]) WITH ORDINALITY AS t(id,n)`,
    [route, voter.accountId, targets[0], at, personal.slice(1)],
  );
  await db.admin.query(
    "UPDATE rating.question SET personal_state='retired',personal_lifecycle_revision=2 WHERE id=ANY($1::uuid[])",
    [personal.slice(0, 51)],
  );
  for (const realm of realms)
    await db.admin.query(
      `INSERT INTO rating.voter_realm(route,voter_id,realm_id,joined_at,state) VALUES($1,$2,$3,$4,'counted')`,
      [route, voter.accountId, realm, at],
    );
  await db.admin.query(
    `INSERT INTO rating.voter_realm(route,voter_id,realm_id,joined_at,state)
     SELECT $1,$2,id,$3,'uncounted' FROM unnest($4::uuid[]) AS t(id)`,
    [route, voter.accountId, at, Array.from({ length: 205 }, () => newId(0x6b0b))],
  );
  // Populate in bounded batches so setup does not put all 615 aggregate writes
  // inside the default command deadline on a shared check host.
  for (let start = 0; start < targets.length; start += 25)
    await applyRatingChanges(
      db.pool,
      targets.slice(start, start + 25).flatMap((targetId) =>
        populations.map((populationId) => ({
          voterId: voter.accountId,
          countingKey: countingKey(voter.accountId),
          questionId: STANDARD_QUESTION_ID,
          targetId,
          populationId,
          units: 10,
          revision: 1,
          at,
        })),
      ),
    );
  const statements: number[] = [];
  const status = async () => {
    const measured = await measure(db, () => readRatingErasureDone({ pool: db.pool }, voter.accountId));
    statements.push(measured.cost.statements);
    return measured.value;
  };
  expect((await status()).done).toBe(false);
  const rankedTarget = targets[0]!;
  await applyRatingChanges(
    db.pool,
    Array.from({ length: 4 }, (_, index) => ({
      voterId: newId(route),
      countingKey: countingKey(`remaining-${index}`),
      questionId: STANDARD_QUESTION_ID,
      populationId: realms[0]!,
      targetId: rankedTarget,
      units: 10,
      revision: 1,
      at,
    })),
  );
  await drainPublicFigures(db.pool, partitionOf(routeOf(rankedTarget)!));
  const rank = () =>
    db.admin.query('SELECT count FROM rating.realm_rank WHERE subject_id=$1 AND population_id=$2', [
      rankedTarget,
      realms[0],
    ]);
  expect((await rank()).rows).toEqual([{ count: '5' }]);
  const home = 0x6300;
  const shared = newId(home);
  const realm = newId(home);
  const subject = newId(home);
  const association = newId(home);
  const hash = createHash('sha256').update(association).digest();
  await db.admin.query(
    `INSERT INTO rating.question (id,owner_id,realm_id,revision,label,meaning,grain,minimum_units,maximum_units,step_units)
       VALUES ($1,$2,$3,1,'Continuity','A shared measurement','work',0,20,1)`,
    [shared, voter.accountId, realm],
  );
  await db.admin.query(
    `INSERT INTO rating.question_label_revision(question_id,revision,label,author_id,changed_at)
       SELECT $1,n,'Caption '||n::text,$2,$3 FROM generate_series(2,102) n`,
    [shared, voter.accountId, at],
  );
  await expect(
    db.admin.query('UPDATE rating.question SET owner_id=NULL,owner_erased=true WHERE id=$1', [shared]),
  ).rejects.toThrow('sealed erasure');
  await runCommand(db.pool, { maintenance: true, partition: partitionOf(route) }, async (tx) => {
    await tx.query(
      `INSERT INTO rating.classification_ballot
       (route,actor_id,subject_id,association_id,binding_hash,assessment,false_positive,revision,eligibility_generation,eligible)
       VALUES ($1,$2,$3,$4,$5,'support',true,1,1,true)`,
      [route, voter.accountId, subject, association, hash],
    );
    return {
      value: null,
      events: [
        {
          type: CLASSIFICATION_BALLOT_CHANGED,
          subject,
          data: {
            actorId: voter.accountId,
            subjectId: subject,
            associationId: association,
            bindingHash: hash.toString('hex'),
            assessment: 'support',
            falsePositive: true,
            revision: '1',
            eligibilityGeneration: '1',
            eligible: true,
          },
        },
      ],
    };
  });
  await deletePersona({ version: 1, pool: db.pool, auth }, voter);
  expect((await status()).done).toBe(false);
  const tombstone = await db.admin.query(
    `SELECT id::text, recorded_at::text AS time, data, partition_no,epoch,position::text AS position FROM core.outbox
     WHERE subject=$1 AND type='com.rezics.access.account-tombstoned.v1' ORDER BY position DESC LIMIT 1`,
    [voter.accountId],
  );
  const event = (data: unknown, type: string): CloudEvent => ({
    specversion: '1.0',
    id: crypto.randomUUID(),
    source: 'urn:rezics:log:' + tombstone.rows[0].partition_no + '.' + tombstone.rows[0].epoch,
    subject: voter.accountId,
    time: at,
    type,
    datacontenttype: 'application/json',
    sequence: tombstone.rows[0].position,
    data,
  });
  await createVoterEligibilityEffect(db.pool).run({
    ...event(tombstone.rows[0].data, 'com.rezics.access.account-tombstoned.v1'),
    id: tombstone.rows[0].id,
    time: tombstone.rows[0].time,
  });
  // A stale eligibility notification cannot enqueue a second ordinary job.
  expect(await readRatingEligibilityJob(db.pool, { voterId: voter.accountId })).toBeNull();
  const tick = () => advanceRatingTerminalDispatch(db.pool, async (_client, id) => countingKey(id));
  const pages: CloudEvent[] = [];
  let realmDeletes = 0;
  let failedDelivery = false;
  let failedAck = false;
  let sharedVotes = 0;
  for (let turn = 0; turn < 64; turn++) {
    const delivery = (
      await db.admin.query(
        `SELECT delivery,phase,delivery_at::text AS at
       FROM rating.erasure_dispatch WHERE route=$1 AND voter_id=$2`,
        [route, voter.accountId],
      )
    ).rows[0];
    if (!delivery) break;
    expect((await status()).done).toBe(false);
    const body = delivery.delivery;
    const fail = body && (!failedDelivery || !failedAck);
    const trace = observeSql(db.pool);
    try {
      if (fail) {
        const statement = failedDelivery ? acknowledgePage.sql : deletePopulationVote.sql;
        const error = failedDelivery ? 'Erasure acknowledgement interrupted' : 'Population removal interrupted';
        trace.armFault({
          match: { statement, occurrence: failedDelivery ? 1 : 2 },
          boundary: 'before',
          error: new Error(error),
        });
        await expect(tick()).rejects.toThrow(error);
      } else expect(await tick()).toBe(true);
    } finally {
      await trace.close();
    }
    for (const row of trace.records.filter((r) => r.statement.includes('DELETE FROM rating.voter_realm'))) {
      expect(row.statement).toContain('LIMIT 100');
      realmDeletes++;
    }
    if (!body) continue;
    if (fail) {
      // Simulate lease expiry after a lost acknowledgement. The exact page
      // stays at the deleted voter's home until the replacement turn commits.
      const retried = await db.admin.query(
        `UPDATE rating.erasure_dispatch d SET due=statement_timestamp()
           WHERE d.route=$1 AND d.voter_id=$2 AND EXISTS (
             SELECT FROM rating.erasure_page p WHERE p.route=d.route AND p.voter_id=d.voter_id
               AND p.page_id=$3 AND NOT p.terminal
           ) RETURNING delivery`,
        [route, voter.accountId, body.erasurePageId],
      );
      expect(retried.rows).toEqual([{ delivery: body }]);
      if (failedDelivery) failedAck = true;
      else failedDelivery = true;
      continue;
    }
    for (const vote of body.votes) expect(vote.questionId).toBe(STANDARD_QUESTION_ID);
    sharedVotes += body.votes.length;
    pages.push({ ...event(body, 'com.rezics.rating.segment.page.v1'), time: delivery.at });
  }
  expect(failedDelivery && failedAck).toBe(true);
  expect(sharedVotes).toBe(targets.length);
  expect(realmDeletes).toBeGreaterThanOrEqual(3);
  expect(
    (
      await db.admin.query('SELECT 1 FROM rating.erasure_dispatch WHERE route=$1 AND voter_id=$2', [
        route,
        voter.accountId,
      ])
    ).rows,
  ).toEqual([]);
  expect(
    (
      await db.admin.query(
        `SELECT FROM rating.population_pending WHERE population_id=ANY($1::uuid[]) AND pending_jobs>0`,
        [populations],
      )
    ).rows,
  ).toEqual([]);
  expect(
    (await db.admin.query('SELECT 1 FROM rating.vote WHERE route=$1 AND voter_id=$2', [route, voter.accountId])).rows,
  ).toHaveLength(0);
  expect(
    (await db.admin.query('SELECT 1 FROM rating.voter_realm WHERE route=$1 AND voter_id=$2', [route, voter.accountId]))
      .rows,
  ).toHaveLength(0);
  expect(
    (await db.admin.query('SELECT 1 FROM rating.question WHERE personal AND owner_id=$1', [voter.accountId])).rows,
  ).toHaveLength(0);
  const witnesses = await db.admin.query<{ page_id: string }>(
    'SELECT page_id::text FROM rating.erasure_page WHERE route=$1 AND voter_id=$2 AND NOT terminal',
    [route, voter.accountId],
  );
  expect(witnesses.rows).toEqual([]);
  // Out-of-order historical retries still target their exact revision.
  for (const page of pages.toReversed())
    await applyRatingSegmentPageEvent(db.pool, async (_client, id) => countingKey(id), page);
  expect(
    (await db.admin.query('SELECT 1 FROM rating.population_vote WHERE voter_id=$1', [voter.accountId])).rows,
  ).toHaveLength(0);
  // The page sender is settled. A late first delivery on an unrelated
  // target still has to be found and retracted, including its figure.
  const stray = newId(home);
  await applyRatingChanges(db.pool, [
    {
      voterId: voter.accountId,
      questionId: STANDARD_QUESTION_ID,
      populationId: GLOBAL_CONTEXT.id,
      countingKey: countingKey('previous-controller'),
      targetId: stray,
      units: 12,
      revision: 2,
      at,
    },
  ]);
  await finishTargets(voter.accountId);
  expect(await status()).toEqual({ done: true, hadVotes: true });
  expect(
    (
      await db.admin.query(
        `SELECT q.owner_id,q.label,
       (SELECT count(*)::integer FROM rating.question_label_revision r
        WHERE r.question_id=q.id AND r.author_id IS NULL AND r.author_erased) AS captions,
       EXISTS(SELECT FROM rating.classification_ballot WHERE actor_id=$2) AS ballots,
       EXISTS(SELECT FROM rating.classification_contribution WHERE actor_id=$2) AS contributions,
       EXISTS(SELECT FROM rating.population_vote WHERE voter_id=$2) AS votes,
       EXISTS(SELECT FROM rating.population_vote_removal WHERE voter_id=$2) AS removals,
       EXISTS(SELECT FROM rating.realm_rank_delivery WHERE key[1]=$2) AS deliveries
     FROM rating.question q WHERE q.id=$1`,
        [shared, voter.accountId],
      )
    ).rows,
  ).toEqual([
    {
      owner_id: null,
      label: 'Continuity',
      captions: 101,
      ballots: false,
      contributions: false,
      votes: false,
      removals: false,
      deliveries: false,
    },
  ]);
  expect(
    (
      await db.admin.query(
        `SELECT support_count,false_positive_count FROM rating.classification_aggregate
     WHERE route=$1 AND subject_id=$2 AND association_id=$3`,
        [home, subject, association],
      )
    ).rows,
  ).toEqual([{ support_count: 0, false_positive_count: 0 }]);
  expect((await rank()).rows).toEqual([]);
  const late = {
    voterId: voter.accountId,
    countingKey: countingKey(voter.accountId),
    questionId: STANDARD_QUESTION_ID,
    populationId: realms[0]!,
    targetId: rankedTarget,
    units: 20,
    revision: 1,
    at,
  };
  await applyRatingChanges(db.pool, [late, { ...late, rekey: true, rekeyAt: at, rekeyAllowMissing: true }]);
  await drainPublicFigures(db.pool, partitionOf(routeOf(rankedTarget)!));
  expect((await rank()).rows).toEqual([]);
  expect(
    (
      await db.admin.query('SELECT count FROM rating.public_figure WHERE subject_id=$1 AND population_id=$2', [
        rankedTarget,
        realms[0],
      ])
    ).rows,
  ).toEqual([{ count: '4' }]);

  await applyRatingSegmentPageEvent(db.pool, async (_client, id) => countingKey(id), pages[0]!);
  await applyRatingSegmentPageEvent(
    db.pool,
    async () => {
      throw new Error('Controller retired');
    },
    pages[0]!,
  );
  expect(await status()).toEqual({ done: true, hadVotes: true });
  expect(new Set(statements).size).toBe(1);
  expect(statements[0]).toBe(1);
  expect(await readRatingErasureDone({ pool: db.pool }, people.bob.accountId)).toEqual({
    done: false,
    hadVotes: false,
  });
});

test('a tombstoned account without votes still needs its persisted terminal purge transition', async () => {
  const voter = people.bob;
  expect(await readRatingErasureDone({ pool: db.pool }, voter.accountId)).toEqual({ done: false, hadVotes: false });
  await deletePersona({ version: 1, pool: db.pool, auth }, voter);
  expect(await readRatingErasureDone({ pool: db.pool }, voter.accountId)).toEqual({ done: false, hadVotes: false });
  const tombstone = await db.admin.query(
    `SELECT id::text, recorded_at::text AS time, data, partition_no,epoch,position::text AS position FROM core.outbox
     WHERE subject=$1 AND type='com.rezics.access.account-tombstoned.v1' ORDER BY position DESC LIMIT 1`,
    [voter.accountId],
  );
  const event: CloudEvent = {
    specversion: '1.0',
    id: tombstone.rows[0].id,
    source: 'urn:rezics:log:' + tombstone.rows[0].partition_no + '.' + tombstone.rows[0].epoch,
    subject: voter.accountId,
    time: tombstone.rows[0].time,
    type: 'com.rezics.access.account-tombstoned.v1',
    datacontenttype: 'application/json',
    sequence: tombstone.rows[0].position,
    data: tombstone.rows[0].data,
  };
  const effect = createVoterEligibilityEffect(db.pool);
  await effect.run(event);
  expect((await readRatingErasureDone({ pool: db.pool }, voter.accountId)).done).toBe(false);
  expect(await readRatingEligibilityJob(db.pool, { voterId: voter.accountId })).toBeNull();
  const tick = () =>
    advanceRatingTerminalDispatch(db.pool, async () => {
      throw new Error('Empty voter has no controller work');
    });
  expect(await tick()).toBe(true);
  await effect.run(event);
  expect(await tick()).toBe(true);
  expect((await readRatingErasureDone({ pool: db.pool }, voter.accountId)).done).toBe(false);
  expect(await tick()).toBe(true);
  expect(await tick()).toBe(false);
  await finishTargets(voter.accountId);
  expect(await readRatingErasureDone({ pool: db.pool }, voter.accountId)).toEqual({ done: true, hadVotes: false });
  await effect.run(event);
  expect(await tick()).toBe(false);
  expect(await readRatingErasureDone({ pool: db.pool }, voter.accountId)).toEqual({ done: true, hadVotes: false });
  expect(
    (
      await db.admin.query(
        `SELECT command_kind FROM core.receipt WHERE principal_id=$1 AND command_kind LIKE 'rating.%'`,
        [voter.accountId],
      )
    ).rows,
  ).toEqual([]);
  expect(
    (
      await db.admin.query(`SELECT type FROM core.outbox WHERE subject=$1 AND type LIKE 'com.rezics.rating.%'`, [
        voter.accountId,
      ])
    ).rows,
  ).toEqual([]);
});

test('absence and an obsolete terminal witness cannot complete a different persisted transition', async () => {
  const route = 0x4d31;
  const voterId = newId(route);
  const oldTransition = newId(route);
  const transitionId = newId(route);
  await db.admin.query(
    `INSERT INTO rating.erasure_page(route,voter_id,page_id,terminal,had_votes) VALUES($1,$2,$3,true,true)`,
    [route, voterId, oldTransition],
  );
  expect(await readRatingErasureDone({ pool: db.pool }, voterId)).toEqual({ done: false, hadVotes: false });
  await db.admin.query(
    `INSERT INTO rating.voter_state(route,voter_id,state,transition_id) VALUES($1,$2,'ineligible',$3)`,
    [route, voterId, transitionId],
  );
  expect(await readRatingErasureDone({ pool: db.pool }, voterId)).toEqual({ done: false, hadVotes: false });
  await db.admin.query(
    `INSERT INTO rating.erasure_page(route,voter_id,page_id,terminal,had_votes) VALUES($1,$2,$3,true,false)`,
    [route, voterId, transitionId],
  );
  // Matching local markers alone cannot certify an account's physical copies.
  expect(await readRatingErasureDone({ pool: db.pool }, voterId)).toEqual({ done: false, hadVotes: false });
});
