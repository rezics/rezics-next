import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { createAccess } from '../../src/access/permission.ts';
import type { Account } from '../../src/access/account-data.ts';
import { readAccount } from '../../src/access/account-data.ts';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { runCommand } from '../../src/command/command.ts';
import { withConnection } from '../../src/database/pool.ts';
import { effectWorkflowId } from '../../src/events/effect-workflow-id.ts';
import { readCommittedProjectionEnvelope, type CloudEvent } from '../../src/events/log.ts';
import { ACCOUNT_ROLE_BITS, encodeLocator } from '../../src/history/contract/index.ts';
import { createNativeRatingCapabilities } from '../../src/rating/adapters/native.ts';
import { applyRatingChanges, applyRatingVoteEvent, readAggregate } from '../../src/rating/aggregate-effect.ts';
import { admitRatingDelivery, advanceDeliveryPage, type RatingDelivery } from '../../src/rating/delivery.ts';
import { advanceRatingMerge } from '../../src/rating/merge-job.ts';
import { createVoteCommands, STANDARD_QUESTION_ID } from '../../src/rating/votes.ts';
import type { AccountActor } from '../../src/request/access.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { bootstrapRelease } from '../../src/semantic/definitions.ts';
import { SUBJECT_MERGED } from '../../src/semantic/events.ts';
import { createSubject, subjectTarget } from '../../src/semantic/subject.ts';
import { checkGrowth, openGrowthDatabase, seed, type GrowthDatabase, type Population } from '../support/growth.ts';

const route = 0x3a01;
const routeKey = new Uint8Array(32).fill(73);
const scopes = ['subject:read', 'rating:vote'];
const actorFor = (accountId: string): AccountActor => ({
  kind: 'account',
  accountId,
  scopes,
  clientId: 'rating-subject-merge-test',
  requestedBy: null,
  authnEpoch: 1,
});
const voterIds = [newId(route), newId(route), newId(route)];
const voters = voterIds.map(actorFor);
const realmId = newId(0x6b01);
const countingKey = (voterId: string) => createHash('sha256').update(voterId).digest('hex');
let database: GrowthDatabase;
let commands: ReturnType<typeof createVoteCommands>;
let mergedId: string;
let survivorId: string;

async function createReadableSubject(actor: AccountActor, label: string): Promise<string> {
  const key = randomUUID();
  const result = await createSubject(database.pool, {
    actor,
    target: subjectTarget(routeKey, actor.accountId, key),
    idempotencyKey: key,
    digest: createHash('sha256').update(key).digest(),
    item: { type: 'schema:Book', labels: { en: label } },
    release: { digest: bundledDigest, release: bundledRelease },
    authorize: async () => true,
  });
  return result.subject.id;
}

async function applyVoteEvents(voterId: string): Promise<void> {
  const result = await database.admin.query<{
    id: string;
    partition_no: number;
    epoch: number;
    position: string;
    data: Record<string, unknown>;
    time: string;
  }>(
    `SELECT id::text AS id, partition_no, epoch, position::text AS position, data,
            to_char(recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS time
       FROM core.outbox
      WHERE subject = $1 AND type = 'com.rezics.rating.vote.changed.v1'
      ORDER BY core.outbox.position, event_seq`,
    [voterId],
  );
  for (const row of result.rows) {
    const event: CloudEvent = {
      specversion: '1.0',
      id: row.id,
      source: `urn:rezics:log:${row.partition_no}.${row.epoch}`,
      type: 'com.rezics.rating.vote.changed.v1',
      subject: voterId,
      time: row.time,
      datacontenttype: 'application/json',
      sequence: row.position.padStart(19, '0'),
      data: row.data,
    };
    await applyRatingVoteEvent(database.pool, async (_client, id) => countingKey(id), event);
  }
}

async function putAndApply(actor: AccountActor, targetId: string, units: number | null) {
  const result = await commands.putVote(actor, { questionId: STANDARD_QUESTION_ID, targetId, units }, randomUUID());
  await applyVoteEvents(actor.accountId);
  return result;
}

const consumer = 'rating_subject_merge_job';
const advance: RatingDelivery['advance'] = (event, progress, turn) =>
  advanceRatingMerge(database.pool, event, progress, undefined, turn);

async function admitMerge(id: string, survivor: string) {
  const command = await runCommand(
    database.pool,
    { maintenance: true, partition: partitionOf(routeOf(id)!) },
    async () => ({
      value: null,
      events: [{ type: SUBJECT_MERGED, subject: id, data: { id, survivor } }],
    }),
  );
  const envelope = await readCommittedProjectionEnvelope(database.pool, command, 1);
  const event = envelope?.events[0];
  if (!envelope || !event) throw new Error('Missing original subject merge');
  const { partition, position } = envelope;
  const workflowId = effectWorkflowId(envelope, 0, consumer);
  const keys = [partition, position.toString(), consumer];
  await withConnection(database.pool, async (client) => {
    await client.query('BEGIN');
    try {
      await client.query(
        `INSERT INTO core.history_event_consumer(partition_no,position,event_seq,consumer,workflow_id)
         VALUES($1,$2,0,$3,$4)`,
        [...keys, workflowId],
      );
      await admitRatingDelivery(client, event, consumer, { envelope, eventSeq: 0, workflowId });
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  });
  return {
    async next(worker = advance) {
      let page!: Awaited<ReturnType<typeof advance>>;
      const claimed = await advanceDeliveryPage(database.pool, [
        {
          name: consumer,
          types: [SUBJECT_MERGED],
          async advance(original, progress, turn) {
            if (original.id !== event.id) throw new Error('Unexpected delivery');
            page = await worker(original, progress, turn);
            return page;
          },
        },
      ]);
      if (!claimed) throw new Error('Missing delivery');
      return page;
    },
    async expire() {
      await database.admin.query(
        'UPDATE rating.delivery_lane SET next_run=clock_timestamp() WHERE partition_no=$1 AND consumer=$2',
        [partition, consumer],
      );
    },
    async close() {
      await database.admin.query(
        'DELETE FROM rating.delivery WHERE partition_no=$1 AND position=$2 AND event_seq=0 AND consumer=$3',
        keys,
      );
      await database.admin.query(
        `DELETE FROM rating.delivery_lane l WHERE partition_no=$1 AND consumer=$2
         AND NOT EXISTS (SELECT FROM rating.delivery d WHERE d.partition_no=l.partition_no AND d.consumer=l.consumer)`,
        [partition, consumer],
      );
      await database.admin.query(
        `DELETE FROM core.history_event_consumer WHERE partition_no=$1 AND position=$2 AND event_seq=0 AND consumer=$3 AND state='open'`,
        keys,
      );
    },
  };
}

async function runSingleMerge(id: string, survivor: string) {
  const scheduled = await admitMerge(id, survivor);
  try {
    expect(await scheduled.next()).toEqual({ done: true, progress: null });
  } finally {
    await scheduled.close();
  }
}

async function seedMergeVoters(sourceId: string, count: number, voterRoute = route): Promise<string[]> {
  const ids = Array.from({ length: count }, () => newId(voterRoute)).sort();
  await database.admin.query(
    `INSERT INTO rating.vote
       (route, voter_id, question_id, target_id, counted_target, units, revision, counted_revision, changed_at, transaction_id)
     SELECT $1, voter_id, $2, $3, $3, 8, 1, 1, '2026-10-27T10:00:00Z', transaction_id
       FROM unnest($4::uuid[], $5::uuid[]) AS seed(voter_id, transaction_id)`,
    [voterRoute, STANDARD_QUESTION_ID, sourceId, ids, ids.map(() => newId(voterRoute))],
  );
  await database.admin.query(
    `INSERT INTO rating.population_vote
       (route, question_id, population_id, target_id, voter_id, counting_key, units, at, revision)
     SELECT $1, $2, $3, $4, voter_id, counting_key, 8,
            '2026-10-27T10:00:00Z', 1
       FROM unnest($5::uuid[], $6::text[]) AS seed(voter_id, counting_key)`,
    [routeOf(sourceId), STANDARD_QUESTION_ID, GLOBAL_CONTEXT.id, sourceId, ids, ids.map(countingKey)],
  );
  return ids;
}

beforeAll(async () => {
  database = await openGrowthDatabase();
  await bootstrapRelease(database.pool, bundledRelease);
  const accounts = new Map<string, Account>();
  for (const actor of voters) {
    await database.admin.query(
      `INSERT INTO access.account
         (route, account_id, kind, state, transaction_id, authn_fenced, minimum_authn_epoch)
       VALUES ($1, $2, 'actor', 'active', $3, false, 1)`,
      [route, actor.accountId, newId(route)],
    );
    accounts.set(actor.accountId, (await readAccount(database.pool, route, actor.accountId))!);
    await database.admin.query(
      `INSERT INTO rating.voter_realm (route, voter_id, realm_id, joined_at, state, transition_id)
       VALUES ($1, $2, $3, '2026-10-27T10:00:00Z', 'counted', $4)`,
      [route, actor.accountId, realmId, newId(route)],
    );
  }
  const access = createAccess({
    actions: new Map([['subject:read', { anonymous: true }]]),
    accountEvidence: (actor) => accounts.get(actor.accountId) ?? null,
  });
  commands = createVoteCommands({
    pool: database.pool,
    access,
    clock: () => new Date('2026-10-27T10:00:00.000Z'),
  });
  const first = await createReadableSubject(voters[0]!, 'Merged rating subject');
  const second = await createReadableSubject(voters[0]!, 'Surviving rating subject');
  survivorId = first < second ? first : second;
  mergedId = first < second ? second : first;
});

afterAll(async () => {
  if (database) await database.close();
});

test('a subject merge counts each voter once, keeps cast targets, and lets a later survivor vote replace the moved vote', async () => {
  await putAndApply(voters[0]!, mergedId, 14);
  await putAndApply(voters[0]!, survivorId, 6);
  await putAndApply(voters[1]!, mergedId, 17);
  await putAndApply(voters[1]!, survivorId, 12);
  await putAndApply(voters[1]!, survivorId, null);
  await putAndApply(voters[2]!, mergedId, 11);

  await database.admin.query(
    `INSERT INTO semantic.redirect (route, subject_id, sequence, target, recorded_transaction_id)
     VALUES ($1, $2, 1, $3, $4)`,
    [routeOf(mergedId), mergedId, survivorId, newId(route)],
  );

  await runSingleMerge(mergedId, survivorId);
  for (const voter of voters) await applyVoteEvents(voter.accountId);

  expect(
    await readAggregate(database.pool, {
      questionId: STANDARD_QUESTION_ID,
      populationId: GLOBAL_CONTEXT.id,
      targetId: survivorId,
    }),
  ).toMatchObject({ count: 2n, sum: 17n, updating: false });
  expect(
    await readAggregate(database.pool, {
      questionId: STANDARD_QUESTION_ID,
      populationId: realmId,
      targetId: survivorId,
    }),
  ).toMatchObject({ count: 2n, sum: 17n, updating: false });
  expect(
    await readAggregate(database.pool, {
      questionId: STANDARD_QUESTION_ID,
      populationId: GLOBAL_CONTEXT.id,
      targetId: mergedId,
    }),
  ).toMatchObject({ count: 0n, sum: 0n, updating: false });

  const oldVotes = await database.admin.query<{ voter_id: string; target_id: string; counted_target: string | null }>(
    `SELECT voter_id::text, target_id::text, counted_target::text
       FROM rating.vote WHERE voter_id = ANY($1::uuid[]) ORDER BY voter_id, target_id`,
    [voters.map(({ accountId }) => accountId)],
  );
  expect(oldVotes.rows.filter((row) => row.target_id === mergedId)).toHaveLength(3);
  expect(
    oldVotes.rows.find((row) => row.voter_id === voters[2]!.accountId && row.target_id === mergedId)?.counted_target,
  ).toBe(survivorId);

  const later = await putAndApply(voters[2]!, survivorId, 8);
  expect(later).toMatchObject({ targetId: survivorId, units: 8 });
  expect(
    await readAggregate(database.pool, {
      questionId: STANDARD_QUESTION_ID,
      populationId: GLOBAL_CONTEXT.id,
      targetId: survivorId,
    }),
  ).toMatchObject({ count: 2n, sum: 14n, updating: false });
  const afterVote = await database.admin.query<{ target_id: string; counted_target: string | null }>(
    `SELECT target_id::text, counted_target::text FROM rating.vote
      WHERE voter_id = $1 AND question_id = $2 ORDER BY target_id`,
    [voters[2]!.accountId, STANDARD_QUESTION_ID],
  );
  expect(afterVote.rows).toEqual([
    { target_id: survivorId, counted_target: survivorId },
    { target_id: mergedId, counted_target: null },
  ]);
});

test('a single voter cannot exceed the row budget and deletion advances the real unprocessed pair', async () => {
  const sourceId = newId(route);
  const voterId = newId(route);
  const questions = Array.from({ length: 205 }, () => newId(route)).sort();
  await database.admin.query(
    `INSERT INTO rating.question(id,revision,label,grain,minimum_units,maximum_units,step_units)
     SELECT q,1,'Book score','work',0,20,1 FROM unnest($1::uuid[]) q`,
    [questions],
  );
  await database.admin.query(
    `INSERT INTO rating.vote(route,voter_id,question_id,target_id,counted_target,units,revision,changed_at,transaction_id)
     SELECT $1,$2,q,$3,$3,8,1,now(),q FROM unnest($4::uuid[]) q`,
    [route, voterId, sourceId, questions],
  );
  await database.admin.query(
    `INSERT INTO rating.population_vote(route,question_id,population_id,target_id,voter_id,counting_key,units,at,revision)
     SELECT $1,q,$2,$3,$4,$5,8,now(),1 FROM unnest($6::uuid[]) q`,
    [route, GLOBAL_CONTEXT.id, sourceId, voterId, countingKey(voterId), questions],
  );
  const pending = async () =>
    (
      await database.admin.query(
        'SELECT count(*)::integer AS n FROM rating.vote WHERE voter_id=$1 AND counted_target=$2',
        [voterId, sourceId],
      )
    ).rows[0]!.n;
  const marker = async () =>
    (
      await database.admin.query(
        'SELECT voter_id,question_id,done FROM rating.merge_anchor WHERE route=$1 AND target_id=$2',
        [route, sourceId],
      )
    ).rows;
  const dropPopulation = async (keys: string[]) => {
    await database.admin.query(
      `DELETE FROM rating.population_vote WHERE route=$1 AND population_id=$2 AND target_id=$3
         AND voter_id=$4 AND question_id=ANY($5::uuid[])`,
      [route, GLOBAL_CONTEXT.id, sourceId, voterId, keys],
    );
  };
  const scheduled = await admitMerge(sourceId, newId(route));
  try {
    const first = await scheduled.next();
    expect(first).toEqual({ done: false, progress: { token: expect.stringMatching(/^[0-9a-f-]{36}$/) } });
    expect(await pending()).toBe(106);
    expect(await marker()).toEqual([{ voter_id: voterId, question_id: questions[99], done: false }]);
    await database.admin.query('DELETE FROM rating.vote WHERE voter_id=$1 AND question_id=$2', [
      voterId,
      questions[99],
    ]);
    await dropPopulation([questions[99]!]);
    expect(await marker()).toEqual([{ voter_id: voterId, question_id: questions[100], done: false }]);
    // Deleting a committed prefix in the middle of the next page must
    // not cause the following page to revisit the rest of that prefix.
    const projectFirst: typeof runCommand = async (pool, options, body) => {
      const result = await runCommand(pool, options, body);
      await dropPopulation([questions[100]!]);
      return result;
    };
    expect(
      await scheduled.next(async (event, progress, turn) => {
        expect(progress).toEqual(first.progress);
        await expect(advance(event, { token: randomUUID() }, turn)).rejects.toThrow('not current');
        return advanceRatingMerge(
          database.pool,
          event,
          progress,
          { ...createNativeRatingCapabilities(), command: projectFirst },
          turn,
        );
      }),
    ).toEqual(first);
    expect(await pending()).toBe(6);
    expect(await marker()).toEqual([{ voter_id: voterId, question_id: questions[199], done: false }]);

    // A fast projection deletes the last six Global rows after the voter
    // commit but before the worker saves. Lose the outer delivery ACK too.
    const command: typeof runCommand = async (pool, options, body) => {
      const result = await runCommand(pool, options, body);
      await dropPopulation(questions.slice(199));
      return result;
    };
    await expect(
      scheduled.next(async (event, progress, turn) => {
        const final = await advanceRatingMerge(
          database.pool,
          event,
          progress,
          { ...createNativeRatingCapabilities(), command },
          turn,
        );
        expect(final).toEqual({ done: true, progress: null });
        throw new Error('lost final reply');
      }),
    ).rejects.toThrow('lost final reply');
    expect(await pending()).toBe(0);
    expect(await marker()).toEqual([{ voter_id: null, question_id: null, done: true }]);
    await scheduled.expire();
    expect(
      await scheduled.next((event, progress, turn) =>
        advanceRatingMerge(
          database.pool,
          event,
          progress,
          {
            ...createNativeRatingCapabilities(),
            command: () => {
              throw new Error('A completed delivery reopened an earlier voter prefix');
            },
          },
          turn,
        ),
      ),
    ).toEqual({ done: true, progress: null });
    expect(await marker()).toEqual([]);
  } finally {
    await scheduled.close();
  }
});

test('only a leased original can advance and a partial voter-home commit retries once with native history', async () => {
  const id = newId(route);
  const survivor = newId(route);
  const otherRoute = route + 0x10;
  const [first] = await seedMergeVoters(id, 1);
  const [second] = await seedMergeVoters(id, 1, otherRoute);
  const scheduled = await admitMerge(id, survivor);
  const command: typeof runCommand = (pool, options, body) => {
    if (options.partition === partitionOf(otherRoute)) throw new Error('second voter home unavailable');
    return runCommand(pool, options, body);
  };
  try {
    await expect(
      scheduled.next(async (event, progress, turn) => {
        await expect(advance(event, progress, { ...turn, lease: randomUUID() })).rejects.toThrow('not current');
        await expect(advance({ ...event, data: { id, survivor: newId(route) } }, progress, turn)).rejects.toThrow(
          'not current',
        );
        await expect(advance({ ...event, subject: survivor }, progress, turn)).rejects.toThrow(
          'Invalid rating merge delivery',
        );
        await expect(advance(event, { voterId: first }, turn)).rejects.toThrow('Invalid rating merge progress');
        return advanceRatingMerge(
          database.pool,
          event,
          progress,
          { ...createNativeRatingCapabilities(), command },
          turn,
        );
      }),
    ).rejects.toThrow('second voter home unavailable');
    const remaining = async () =>
      (await database.admin.query('SELECT voter_id FROM rating.vote WHERE counted_target=$1', [id])).rows;
    expect(await remaining()).toEqual([{ voter_id: second }]);
    await scheduled.expire();
    expect(await scheduled.next()).toEqual({ done: true, progress: null });
    expect(await remaining()).toEqual([]);
    const { rows } = await database.admin.query(
      `SELECT subject,partition_no,position,event_seq,history_roles FROM core.outbox
       WHERE subject=ANY($1::text[]) AND type='com.rezics.rating.vote.changed.v1' ORDER BY partition_no`,
      [[first, second]],
    );
    expect(rows.map((r) => r.subject)).toEqual([first, second]);
    for (const row of rows) {
      expect(row.history_roles).toBe(1);
      const locator = encodeLocator({
        artifactType: 'outbox-event/v1',
        partitionNo: row.partition_no,
        position: BigInt(row.position),
        eventSeq: row.event_seq,
      });
      expect(
        (
          await database.admin.query(
            `SELECT account_id,roles FROM core.history_locator WHERE partition_no=$1
           AND artifact_type='outbox-event/v1' AND locator=$2`,
            [row.partition_no, Buffer.from(locator)],
          )
        ).rows,
      ).toEqual([{ account_id: row.subject, roles: ACCOUNT_ROLE_BITS.voter }]);
    }
    expect((await database.admin.query('SELECT 1 FROM core.receipt WHERE principal_id=$1', [id])).rows).toEqual([]);
  } finally {
    await scheduled.close();
  }
});

test('sealed source votes fail closed until removed and replay then emits no personal history', async () => {
  const id = newId(route);
  const [voterId] = await seedMergeVoters(id, 1);
  await database.admin.query(
    `INSERT INTO access.account(route,account_id,kind,state,transaction_id,authn_fenced,minimum_authn_epoch)
     VALUES($1,$2,'actor','deleted',$3,true,1)`,
    [route, voterId, newId(route)],
  );
  await database.admin.query('INSERT INTO access.erasure(route,account_id,version,at) VALUES($1,$2,1,now())', [
    route,
    voterId,
  ]);
  await database.admin.query(
    `INSERT INTO core.history_seal(partition_no,account_route,account_id,barrier_id,phase)
     VALUES($1,$2,$3,$3,'sealed')`,
    [partitionOf(route), route, voterId],
  );
  const scheduled = await admitMerge(id, newId(route));
  try {
    await expect(scheduled.next()).rejects.toThrow('Account history is sealed');
    expect(
      (await database.admin.query('DELETE FROM rating.vote WHERE voter_id=$1 RETURNING counted_target', [voterId]))
        .rows,
    ).toEqual([{ counted_target: id }]);
    await scheduled.expire();
    expect(await scheduled.next()).toEqual({ done: true, progress: null });
    expect((await database.admin.query('SELECT 1 FROM core.outbox WHERE subject=$1', [voterId])).rows).toEqual([]);
  } finally {
    await scheduled.close();
  }
});

test('a later merge carries a previously merged vote forward without changing its cast target', async () => {
  const voterId = newId(route);
  const originalTarget = newId(route);
  const previousSurvivor = newId(route);
  const survivor = await createReadableSubject(voters[0]!, 'Terminal survivor of a second merge');
  await database.admin.query(
    `INSERT INTO rating.vote
       (route, voter_id, question_id, target_id, counted_target, units, revision, counted_revision, changed_at, transaction_id)
     VALUES ($1, $2, $3, $4, $5, 13, 1, 1, '2026-10-27T10:00:00Z', $6)`,
    [route, voterId, STANDARD_QUESTION_ID, originalTarget, previousSurvivor, newId(route)],
  );
  await applyRatingChanges(database.pool, [
    {
      voterId,
      countingKey: countingKey(voterId),
      questionId: STANDARD_QUESTION_ID,
      populationId: GLOBAL_CONTEXT.id,
      targetId: previousSurvivor,
      units: 13,
      revision: 1,
      at: '2026-10-27T10:00:00.000Z',
    },
  ]);

  await runSingleMerge(previousSurvivor, survivor);
  await applyVoteEvents(voterId);

  const vote = await database.admin.query<{ target_id: string; counted_target: string | null }>(
    `SELECT target_id::text, counted_target::text FROM rating.vote WHERE voter_id = $1 AND question_id = $2`,
    [voterId, STANDARD_QUESTION_ID],
  );
  expect(vote.rows).toEqual([{ target_id: originalTarget, counted_target: survivor }]);
  expect(
    await readAggregate(database.pool, {
      questionId: STANDARD_QUESTION_ID,
      populationId: GLOBAL_CONTEXT.id,
      targetId: previousSurvivor,
    }),
  ).toMatchObject({ count: 0n, sum: 0n, updating: false });
  expect(
    await readAggregate(database.pool, {
      questionId: STANDARD_QUESTION_ID,
      populationId: GLOBAL_CONTEXT.id,
      targetId: survivor,
    }),
  ).toMatchObject({ count: 1n, sum: 13n, updating: false });
});

const growthRoute = 0x3a02;
const growthId = (ordinal: number) => `00000000-0000-7000-8000-3a02${ordinal.toString(16).padStart(8, '0')}`;
const growthTargets = [101, 102, 103, 104, 105, 106].map(growthId);
const growthIndexPopulation: Population = {
  name: 'rating merge page index seed',
  hotPartition: growthRoute >>> 4,
  hotShare: 1,
  rows: ({ ordinal }) => {
    const voterId = growthId(700000 + ordinal);
    return {
      'rating.voter_state': [{ route: growthRoute, voter_id: voterId, state: 'eligible' }],
      'rating.voter_realm': [
        {
          route: growthRoute,
          voter_id: voterId,
          realm_id: realmId,
          joined_at: '2026-10-27T10:00:00.000Z',
          state: 'counted',
        },
      ],
    };
  },
};
const growthPopulation: Population = {
  name: 'rating subject merge voters',
  hotPartition: growthRoute >>> 4,
  hotShare: 1,
  rows: ({ ordinal }) => {
    const voterId = growthId(10000 + ordinal);
    const votes = growthTargets.map((targetId, index) => ({
      route: growthRoute,
      voter_id: voterId,
      question_id: STANDARD_QUESTION_ID,
      target_id: targetId,
      counted_target: targetId,
      units: (ordinal + index) % 21,
      revision: 1,
      counted_revision: 1,
      changed_at: '2026-10-27T10:00:00.000Z',
      transaction_id: growthId(100000 + ordinal * 6 + index),
    }));
    return {
      'rating.vote': votes,
      'rating.population_vote': growthTargets.map((targetId, index) => ({
        route: growthRoute,
        question_id: STANDARD_QUESTION_ID,
        population_id: GLOBAL_CONTEXT.id,
        target_id: targetId,
        voter_id: voterId,
        counting_key: countingKey(voterId),
        units: (ordinal + index) % 21,
        at: '2026-10-27T10:00:00.000Z',
        revision: 1,
      })),
    };
  },
};

test('merge page has constant rows and statements as merged target voters grow', async () => {
  await seed(database, growthIndexPopulation, { from: 0, to: 4096 });
  let scheduled: Awaited<ReturnType<typeof admitMerge>> | undefined;
  async function closeScheduled() {
    await scheduled?.close();
    scheduled = undefined;
  }
  async function prepare(db: GrowthDatabase, _scale: number, repetition: number) {
    await closeScheduled();
    const target = growthTargets[repetition % growthTargets.length]!;
    // A cold-backend discard can consume extra repetitions. Replenish
    // exactly the bounded first page before reusing its test target.
    if (repetition >= growthTargets.length) {
      await db.admin.query(
        `UPDATE rating.vote SET counted_target=target_id
         WHERE route=$1 AND target_id=$2 AND question_id=$3 AND voter_id=ANY($4::uuid[])`,
        [growthRoute, target, STANDARD_QUESTION_ID, Array.from({ length: 99 }, (_, index) => growthId(10000 + index))],
      );
    }
    scheduled = await admitMerge(target, growthId(900000 + repetition));
  }
  async function operation() {
    const page = await scheduled!.next();
    expect(page).toEqual({ done: false, progress: { token: expect.any(String) } });
    return page;
  }
  try {
    const report = await checkGrowth(database, {
      name: 'rating subject merge page voters',
      rule: 'series',
      scales: [256, 1024, 4096],
      bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
      // Global page, successor and checkpoint FK. Each vote uses three vote
      // locks, one update lookup and two vote-index insertions. Membership,
      // question, seal and delivery populations do not grow with target size.
      indexProbes: 3 + 99 * (3 + 1 + 2),
      repetitions: 1,
      warmups: 1,
      grow: (db, scale, previous) => seed(db, growthPopulation, { from: previous, to: scale }),
      prepare,
      warmup: async (db, scale, repetition) => {
        await prepare(db, scale, repetition);
        return operation();
      },
      operation,
    });
    expect(report.samples.map(({ scale }) => scale)).toEqual([256, 1024, 4096]);
  } finally {
    await closeScheduled();
  }
});
