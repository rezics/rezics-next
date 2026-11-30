import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { createRealAccess, type RealAccessFixture } from '../semantic/real-access.ts';
import { reinstateAccount, suspendAccount } from '../support/native-suspension-driver.ts';
import { openGrowthDatabase, type GrowthDatabase } from '../support/growth.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { bundledRelease } from '@rezics/definitions/bundled';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import {
  classificationBallotCountDelta,
  classificationBallotEnvelopeIsNewer,
  createClassificationBallotRelay,
} from '../../src/rating/classification-ballot-projector.ts';
import type { KeyRing } from '../../src/tokens/seal.ts';
import { Value } from 'typebox/value';
import { EVENT_TYPES } from '../../src/events/catalogue.ts';
import { withScheduledRelay } from '../../src/events/scheduled-checkpoints.ts';
import {
  CLASSIFICATION_AGGREGATE_CHANGED,
  CLASSIFICATION_BALLOT_CHANGED,
  CLASSIFICATION_BALLOT_CLEANUP,
} from '../../src/rating/events.ts';
import { classificationAggregateView } from '../../src/rating/classification-ballot.ts';
import { interleaveClassificationRead } from './support/classification-ballot-interleave.ts';

const accounts = {
  voter0: '019a1b2c-3d4e-7f00-8a00-5ab1ec700101',
  voter1: '019a1b2c-3d4e-7f00-8a00-5ab1ec700102',
  voter2: '019a1b2c-3d4e-7f00-8a00-5ab1ec700103',
  voter3: '019a1b2c-3d4e-7f00-8a00-5ab1ec700104',
  voter4: '019a1b2c-3d4e-7f00-8a00-5ab1ec700105',
  voter5: '019a1b2c-3d4e-7f00-8a00-5ab1ec700106',
  voterEmpty: '019a1b2c-3d4e-7f00-8a00-5ab1ec700107',
} as const;
type Persona = keyof typeof accounts;
type TestSubject = { id: string; statements: Record<string, Array<{ id: string }>> };
const actions = [
  'subject:create',
  'subject:read',
  'classification_ballot:set',
  'classification_ballot:read_own',
  'classification_ballot:read_aggregate',
];
const routeKey = new Uint8Array(32).fill(31);
const tokens: KeyRing = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(23)]]) };
const receiptKeys: KeyRing = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(17)]]) };
let database: GrowthDatabase;
let realAccess: RealAccessFixture<Persona>;
let app: ReturnType<typeof createKernel>;
const consumer = 'rating_classification_ballot';

beforeAll(async () => {
  database = await openGrowthDatabase();
  database.pool.options.max = 1;
  await bootstrapRelease(database.pool, bundledRelease);
  realAccess = await createRealAccess(database.admin, accounts, actions, {
    credentialClock: () => new Date(Date.now() - 1_000),
  });
  app = createKernel({
    pool: database.pool,
    access: realAccess.access,
    tokens,
    receiptKeys,
    routeKey,
    writeRate: realAccess.writeRate,
  });
  await realAccess.grant({ route: 0, id: GLOBAL_CONTEXT }, 'voter0', 'subject:create');
});

afterAll(async () => {
  await database?.close();
});

function request(persona: Persona, method: string, path: string, body?: unknown, idempotencyKey = randomUUID()) {
  return app.handle(
    new Request(`http://kernel.test${path}`, {
      method,
      headers: {
        authorization: `Bearer ${realAccess.bearer(persona)}`,
        ...(method === 'GET' ? {} : { 'idempotency-key': JSON.stringify(idempotencyKey) }),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
}

async function responseJson(response: Response, status = 200): Promise<Record<string, unknown>> {
  if (response.status !== status)
    throw new Error(`Expected HTTP ${status}, received ${response.status}: ${await response.clone().text()}`);
  return response.json() as Promise<Record<string, unknown>>;
}

async function createSubject(body: Record<string, unknown>): Promise<TestSubject> {
  const result = await responseJson(await request('voter0', 'POST', '/v1/subjects', body), 201);
  return result.subject as TestSubject;
}

async function hideSubjectAtSemanticSource(subjectId: string): Promise<void> {
  const result = await database.admin.query(
    `UPDATE semantic.subject SET visibility = 'hidden', security_revision = security_revision + 1
     WHERE route = $1 AND subject_id = $2 AND visibility = 'visible'`,
    [routeOf(subjectId), subjectId],
  );
  expect(result.rowCount).toBe(1);
}

async function createCharacter(targetId: string, label: string): Promise<TestSubject> {
  return createSubject({
    type: 'wd:Q95074',
    labels: { en: label },
    statements: {
      'schema:gender': [
        {
          property: { id: 'schema:gender' },
          value: { type: 'value', content: targetId },
          qualifiers: [
            {
              property: { id: 'rezics:spoilerLevel' },
              value: { type: 'value', content: { amount: '+1', unit: '1' } },
            },
          ],
        },
      ],
    },
  });
}

async function setBallot(
  persona: Persona,
  subjectId: string,
  associationId: string,
  assessment: 'support' | 'oppose',
  falsePositive: boolean,
  idempotencyKey = randomUUID(),
) {
  return responseJson(
    await request(
      persona,
      'PUT',
      `/v1/subjects/${subjectId}/classification-associations/${associationId}/assessment`,
      {
        assessment,
        falsePositive,
      },
      idempotencyKey,
    ),
  );
}

async function seedCheckpoint(partition: number): Promise<void> {
  const head = await database.admin.query<{ epoch: number; position: string }>(
    'SELECT epoch, position::text AS position FROM core.partition WHERE partition_no = $1',
    [partition],
  );
  const position = BigInt(head.rows[0]?.position ?? '0');
  const epoch = position === 0n ? null : head.rows[0]!.epoch;
  await database.admin.query(
    `INSERT INTO core.consumer_checkpoint(partition_no, consumer, epoch, position)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (partition_no, consumer) DO UPDATE SET epoch = EXCLUDED.epoch, position = EXCLUDED.position`,
    [partition, consumer, epoch, position.toString()],
  );
}

async function driveWorker(partitions: readonly number[]): Promise<void> {
  const relay = createClassificationBallotRelay(database.pool);
  const homes = [...new Set(partitions)];
  for (let pass = 0; pass < 20; pass++) {
    let delivered = 0;
    for (const partition of homes) {
      const result = await withScheduledRelay(database.pool, () => relay.run(partition));
      if (result.status === 'stopped') throw new Error(`Classification ballot relay stopped: ${result.reason}`);
      if (result.status === 'busy') throw new Error('Classification ballot relay is already running');
      delivered += result.envelopes;
    }
    if (delivered === 0) return;
  }
  throw new Error('Classification ballot relay did not catch up');
}

async function cleanupObservation(partition: number, actorId: string, route: number) {
  // subject is text and principal_id/actor_id are uuid; one bind cannot be both.
  const settled = await database.admin.query<{ events: number; receipts: number; pending: boolean }>(
    `SELECT
       (SELECT count(*)::int FROM core.outbox
         WHERE partition_no = $1 AND type = $2 AND subject = $3) AS events,
       (SELECT count(*)::int FROM core.receipt
         WHERE partition_no = $1 AND principal_id = $4::uuid
           AND command_kind IN (
             'rating.classification-ballot.lifecycle',
             'rating.classification-ballot.cleanup'
           )) AS receipts,
       (SELECT cleanup_pending
          FROM rating.classification_ballot_actor
         WHERE route = $5 AND actor_id = $4::uuid) AS pending`,
    [partition, CLASSIFICATION_BALLOT_CLEANUP, actorId, actorId, route],
  );
  return settled.rows[0]!;
}

function ballotPath(subjectId: string, associationId: string, suffix: 'assessment' | 'aggregate') {
  return `/v1/subjects/${subjectId}/classification-associations/${associationId}/${suffix}`;
}

async function aggregate(persona: Persona, subjectId: string, associationId: string) {
  return responseJson(await request(persona, 'GET', ballotPath(subjectId, associationId, 'aggregate')));
}

async function ownBallot(persona: Persona, subjectId: string, associationId: string) {
  return responseJson(await request(persona, 'GET', ballotPath(subjectId, associationId, 'assessment')));
}

test('classification ballot updates subtract the retained choice and count false-positive flags independently', () => {
  const support = { assessment: 'support' as const, falsePositive: false, eligible: true };
  expect(classificationBallotCountDelta(support, { ...support, falsePositive: true })).toEqual({
    support: 0,
    oppose: 0,
    falsePositive: 1,
  });
  expect(
    classificationBallotCountDelta(
      { ...support, falsePositive: true },
      {
        assessment: 'oppose',
        falsePositive: true,
        eligible: true,
      },
    ),
  ).toEqual({ support: -1, oppose: 1, falsePositive: 0 });
  expect(classificationBallotCountDelta(support, { assessment: null, falsePositive: false, eligible: true })).toEqual({
    support: -1,
    oppose: 0,
    falsePositive: 0,
  });
  expect(classificationBallotCountDelta(support, { ...support, eligible: false })).toEqual({
    support: -1,
    oppose: 0,
    falsePositive: 0,
  });
});

test('the actor envelope and slot revision reject duplicate or late change-clear-change deliveries', () => {
  const applied = { revision: '3', sourceEpoch: 1, sourcePosition: '20' };
  expect(classificationBallotEnvelopeIsNewer(applied, { revision: '3', epoch: 1, position: 20n })).toBe(false);
  expect(classificationBallotEnvelopeIsNewer(applied, { revision: '2', epoch: 1, position: 19n })).toBe(false);
  expect(classificationBallotEnvelopeIsNewer(applied, { revision: '3', epoch: 1, position: 21n })).toBe(false);
  expect(classificationBallotEnvelopeIsNewer(applied, { revision: '4', epoch: 1, position: 21n })).toBe(true);
  expect(classificationBallotEnvelopeIsNewer(applied, { revision: '4', epoch: 2, position: 1n })).toBe(true);
});

test('small samples disclose no numeric fields and published fractions use support plus oppose only', () => {
  expect(
    classificationAggregateView('association', {
      supportCount: 2,
      opposeCount: 2,
      falsePositiveCount: 1,
      generation: '5',
      asOf: '2026-11-03T00:00:00.000Z',
    }),
  ).toEqual({ associationId: 'association', state: 'suppressed', pending: 'unknown' });
  expect(
    classificationAggregateView('association', {
      supportCount: 2,
      opposeCount: 3,
      falsePositiveCount: 4,
      generation: '6',
      asOf: '2026-11-03T00:00:00.000Z',
    }),
  ).toEqual({
    associationId: 'association',
    state: 'published',
    supportCount: 2,
    opposeCount: 3,
    falsePositiveCount: 4,
    supportFraction: 0.4,
    asOf: '2026-11-03T00:00:00.000Z',
    generation: '6',
    pending: 'unknown',
  });
});

test('classification ballot and aggregate events have registered schemas separate from native ratings', () => {
  expect(
    Value.Check(EVENT_TYPES()[CLASSIFICATION_BALLOT_CHANGED]!, {
      actorId: '00000000-0000-8000-8000-000000000001',
      subjectId: '00000000-0000-8000-8000-000000000002',
      associationId: '00000000-0000-8000-8000-000000000003',
      bindingHash: 'a'.repeat(64),
      assessment: 'support',
      falsePositive: false,
      revision: '1',
      eligibilityGeneration: '1',
      eligible: true,
    }),
  ).toBe(true);
  expect(EVENT_TYPES()[CLASSIFICATION_AGGREGATE_CHANGED]).toBeDefined();
});

test('an unrelated Subject advances the scheduled ballot checkpoint at its recorded epoch and position', async () => {
  const subject = await createSubject({ type: 'skos:Concept', labels: { en: 'Unrelated ballot checkpoint' } });
  const partition = partitionOf(routeOf(subject.id)!);
  const { rows: [birth] } = await database.admin.query<{ epoch: number; position: string }>(
    `SELECT epoch, position::text FROM core.outbox
     WHERE partition_no=$1 AND subject=$2 AND type='com.rezics.subject.created.v1'`,
    [partition, subject.id],
  );
  expect(birth).toBeDefined();
  const previous = BigInt(birth!.position) - 1n;
  await database.admin.query(
    `INSERT INTO core.consumer_checkpoint(partition_no,consumer,epoch,position) VALUES ($1,$2,$3,$4)
     ON CONFLICT (partition_no,consumer) DO UPDATE SET epoch=EXCLUDED.epoch,position=EXCLUDED.position`,
    [partition, consumer, previous === 0n ? null : birth!.epoch, previous.toString()],
  );
  const relay = createClassificationBallotRelay(database.pool);
  const result = await withScheduledRelay(database.pool, () => relay.run(partition));
  expect(result).toEqual({ status: 'read', envelopes: 1, position: BigInt(birth!.position) });
  const progress = await database.admin.query(
    'SELECT epoch, position::text FROM core.consumer_checkpoint WHERE partition_no=$1 AND consumer=$2',
    [partition, consumer],
  );
  expect(progress.rows).toEqual([birth]);
});

test('mounted classification ballots stay private and converge through the durable worker under current disclosure', async () => {
  const target = await createSubject({ type: 'skos:Concept', labels: { en: 'Native concept' } });
  const subject = await createCharacter(target.id, 'Public classification subject');
  const moderatedSubject = await createCharacter(target.id, 'Moderated classification subject');
  const associationId = subject.statements['schema:gender']![0]!.id;
  const moderatedAssociationId = moderatedSubject.statements['schema:gender']![0]!.id;
  const actorPartition = partitionOf(routeOf(accounts.voter0)!)!;
  const subjectPartition = partitionOf(routeOf(subject.id)!)!;
  const moderatedPartition = partitionOf(routeOf(moderatedSubject.id)!)!;
  const targetPartition = partitionOf(routeOf(target.id)!)!;
  const partitions = [actorPartition, subjectPartition, moderatedPartition, targetPartition];
  for (const partition of new Set(partitions)) await seedCheckpoint(partition);

  const secondary = await setBallot('voter5', moderatedSubject.id, moderatedAssociationId, 'support', false);
  expect(secondary.delivery).toBe('enqueued');
  await driveWorker(partitions);
  expect(await aggregate('voter5', moderatedSubject.id, moderatedAssociationId)).toEqual({
    associationId: moderatedAssociationId,
    state: 'suppressed',
    pending: 'unknown',
  });
  const binding = await database.admin.query<{ binding_hash: Buffer }>(
    'SELECT binding_hash FROM rating.classification_ballot WHERE route=$1 AND actor_id=$2 AND subject_id=$3 AND association_id=$4',
    [routeOf(accounts.voter5), accounts.voter5, moderatedSubject.id, moderatedAssociationId],
  );
  const replaceBinding = (hash: Buffer) =>
    database.admin.query(
      'UPDATE rating.classification_ballot SET binding_hash=$5 WHERE route=$1 AND actor_id=$2 AND subject_id=$3 AND association_id=$4',
      [routeOf(accounts.voter5), accounts.voter5, moderatedSubject.id, moderatedAssociationId, hash],
    );
  await replaceBinding(Buffer.alloc(32, 0xab));
  for (const method of ['GET', 'PUT', 'DELETE']) {
    const response = await request(
      'voter5',
      method,
      ballotPath(moderatedSubject.id, moderatedAssociationId, 'assessment'),
      method === 'PUT' ? { assessment: 'support', falsePositive: false } : undefined,
    );
    expect(response.status).toBe(404);
  }
  await replaceBinding(binding.rows[0]!.binding_hash);
  const ordinaryApp = app;
  app = createKernel({
    pool: interleaveClassificationRead(database.pool, 'rating.classification_contribution', () =>
      hideSubjectAtSemanticSource(moderatedSubject.id),
    ),
    access: realAccess.access,
    tokens,
    receiptKeys,
    routeKey,
    writeRate: realAccess.writeRate,
  });
  try {
    expect(
      (await request('voter5', 'GET', ballotPath(moderatedSubject.id, moderatedAssociationId, 'assessment'))).status,
    ).toBe(404);
  } finally {
    app = ordinaryApp;
  }
  const moderatedPublic = await request(
    'voter5',
    'GET',
    ballotPath(moderatedSubject.id, moderatedAssociationId, 'aggregate'),
  );
  const moderatedOwn = await request(
    'voter5',
    'GET',
    ballotPath(moderatedSubject.id, moderatedAssociationId, 'assessment'),
  );
  expect(moderatedPublic.status).toBe(404);
  expect(moderatedOwn.status).toBe(404);

  const firstKey = randomUUID();
  expect((await setBallot('voter0', subject.id, associationId, 'support', false, firstKey)).delivery).toBe('enqueued');
  expect(await setBallot('voter0', subject.id, associationId, 'support', false, firstKey)).toEqual({
    associationId,
    revision: '1',
    delivery: 'enqueued',
  });
  expect(await ownBallot('voter0', subject.id, associationId)).toEqual({
    associationId,
    hasBallot: true,
    assessment: 'support',
    falsePositive: false,
    revision: '1',
    pending: true,
  });
  expect(await ownBallot('voter3', subject.id, associationId)).toEqual({
    associationId,
    hasBallot: false,
    assessment: null,
    falsePositive: false,
    revision: null,
    pending: false,
  });
  for (const [persona, assessment, falsePositive] of [
    ['voter1', 'support', true],
    ['voter2', 'support', false],
    ['voter3', 'oppose', true],
  ] as const)
    await setBallot(persona, subject.id, associationId, assessment, falsePositive);
  await driveWorker(partitions);
  expect(await aggregate('voter3', subject.id, associationId)).toEqual({
    associationId,
    state: 'suppressed',
    pending: 'unknown',
  });

  await setBallot('voter4', subject.id, associationId, 'oppose', false);
  await driveWorker(partitions);
  const fiveBallots = await aggregate('voter4', subject.id, associationId);
  expect(fiveBallots).toMatchObject({
    state: 'published',
    supportCount: 3,
    opposeCount: 2,
    falsePositiveCount: 2,
    supportFraction: 0.6,
    pending: 'unknown',
    generation: expect.any(String),
    asOf: expect.any(String),
  });

  await setBallot('voter5', subject.id, associationId, 'support', true);
  await driveWorker(partitions);
  const sixBallots = await aggregate('voter5', subject.id, associationId);
  expect(sixBallots).toMatchObject({
    state: 'published',
    supportCount: 4,
    opposeCount: 2,
    falsePositiveCount: 3,
    supportFraction: 2 / 3,
  });

  const changed = await setBallot('voter0', subject.id, associationId, 'oppose', true);
  expect(changed).toEqual({ associationId, revision: '2', delivery: 'enqueued' });
  expect(await ownBallot('voter0', subject.id, associationId)).toMatchObject({
    hasBallot: true,
    assessment: 'oppose',
    falsePositive: true,
    revision: '2',
    pending: true,
  });
  expect((await request('voter0', 'GET', ballotPath(subject.id, associationId, 'aggregate'))).status).toBe(503);
  expect(await setBallot('voter0', subject.id, associationId, 'oppose', true)).toEqual({
    associationId,
    revision: '2',
    delivery: 'unchanged',
  });
  await driveWorker(partitions);
  const changedAggregate = await aggregate('voter0', subject.id, associationId);
  expect(changedAggregate).toMatchObject({
    state: 'published',
    supportCount: 3,
    opposeCount: 3,
    falsePositiveCount: 4,
    supportFraction: 0.5,
  });
  expect((await ownBallot('voter0', subject.id, associationId)).pending).toBe(false);

  const firstEvent = await database.admin.query<{ position: string; epoch: number }>(
    `SELECT position::text AS position, epoch FROM core.outbox
     WHERE partition_no = $1 AND type = $2 AND data->>'actorId' = $3
       AND data->>'subjectId' = $4 AND data->>'associationId' = $5
     ORDER BY position`,
    [actorPartition, CLASSIFICATION_BALLOT_CHANGED, accounts.voter0, subject.id, associationId],
  );
  expect(firstEvent.rows).toHaveLength(2);
  const replayFrom = BigInt(firstEvent.rows[0]!.position) - 1n;
  await database.admin.query(
    `UPDATE core.consumer_checkpoint SET epoch = $3, position = $4
     WHERE partition_no = $1 AND consumer = $2`,
    [actorPartition, consumer, replayFrom === 0n ? null : firstEvent.rows[0]!.epoch, replayFrom.toString()],
  );
  await driveWorker(partitions);
  expect(await aggregate('voter0', subject.id, associationId)).toEqual(changedAggregate);

  const clearKey = randomUUID();
  expect(
    (await request('voter0', 'DELETE', ballotPath(subject.id, associationId, 'assessment'), undefined, clearKey))
      .status,
  ).toBe(204);
  expect((await ownBallot('voter0', subject.id, associationId)).hasBallot).toBe(false);
  expect((await setBallot('voter0', subject.id, associationId, 'support', false)).revision).toBe('4');
  // Recover the original clear receipt without clearing the newer slot.
  expect(
    (await request('voter0', 'DELETE', ballotPath(subject.id, associationId, 'assessment'), undefined, clearKey))
      .status,
  ).toBe(204);
  await driveWorker(partitions);
  expect(await ownBallot('voter0', subject.id, associationId)).toMatchObject({
    assessment: 'support',
    revision: '4',
    pending: false,
  });

  app = createKernel({
    pool: interleaveClassificationRead(
      database.pool,
      'rating.classification_aggregate',
      () => suspendAccount(database.admin, accounts.voter1),
      2,
    ),
    access: realAccess.access,
    tokens,
    receiptKeys,
    routeKey,
    writeRate: realAccess.writeRate,
  });
  try {
    expect((await request('voter0', 'GET', ballotPath(subject.id, associationId, 'aggregate'))).status).toBe(503);
  } finally {
    app = ordinaryApp;
  }
  expect((await request('voter0', 'GET', ballotPath(subject.id, associationId, 'aggregate'))).status).toBe(503);
  await driveWorker(partitions);
  expect(await aggregate('voter0', subject.id, associationId)).toMatchObject({
    state: 'published',
    supportCount: 3,
    opposeCount: 2,
    falsePositiveCount: 2,
  });
  const suspendedWrite = await request('voter1', 'PUT', ballotPath(subject.id, associationId, 'assessment'), {
    assessment: 'oppose',
    falsePositive: false,
  });
  expect([401, 403]).toContain(suspendedWrite.status);
  await suspendAccount(database.admin, accounts.voter2);
  await driveWorker(partitions);
  expect(await aggregate('voter0', subject.id, associationId)).toEqual({
    associationId,
    state: 'suppressed',
    pending: 'unknown',
  });

  await reinstateAccount(database.admin, accounts.voter1);
  expect((await request('voter0', 'GET', ballotPath(subject.id, associationId, 'aggregate'))).status).toBe(503);
  await driveWorker(partitions);
  expect(await aggregate('voter0', subject.id, associationId)).toMatchObject({
    state: 'published',
    supportCount: 3,
    opposeCount: 2,
    falsePositiveCount: 3,
  });

  app = createKernel({
    pool: interleaveClassificationRead(database.pool, 'rating.classification_aggregate', () =>
      hideSubjectAtSemanticSource(target.id),
    ),
    access: realAccess.access,
    tokens,
    receiptKeys,
    routeKey,
    writeRate: realAccess.writeRate,
  });
  try {
    expect((await request('voter0', 'GET', ballotPath(subject.id, associationId, 'aggregate'))).status).toBe(404);
  } finally {
    app = ordinaryApp;
  }
  const hiddenAggregate = await request('voter0', 'GET', ballotPath(subject.id, associationId, 'aggregate'));
  const hiddenOwn = await request('voter0', 'GET', ballotPath(subject.id, associationId, 'assessment'));
  const unknown = await request('voter0', 'GET', ballotPath(subject.id, newId(routeOf(subject.id)!), 'aggregate'));
  expect(hiddenAggregate.status).toBe(404);
  expect(hiddenOwn.status).toBe(404);
  expect(unknown.status).toBe(404);
  const publicProblem = await hiddenAggregate.json();
  const ownProblem = await hiddenOwn.json();
  const unknownProblem = await unknown.json();
  for (const field of ['type', 'title', 'status', 'code', 'retryable', 'effect_status']) {
    expect(publicProblem[field]).toBe(unknownProblem[field]);
    expect(ownProblem[field]).toBe(unknownProblem[field]);
  }
  const revokedReplay = await request(
    'voter0',
    'PUT',
    ballotPath(subject.id, associationId, 'assessment'),
    { assessment: 'support', falsePositive: false },
    firstKey,
  );
  expect(revokedReplay.status).toBe(404);
  expect((await request('voter3', 'DELETE', ballotPath(subject.id, associationId, 'assessment'))).status).toBe(204);
  await driveWorker(partitions);
  const withdrawn = await database.admin.query<{ assessment: string | null; revision: string }>(
    `SELECT assessment, revision::text AS revision FROM rating.classification_ballot
     WHERE route = $1 AND actor_id = $2 AND subject_id = $3 AND association_id = $4`,
    [routeOf(accounts.voter3), accounts.voter3, subject.id, associationId],
  );
  expect(withdrawn.rows).toEqual([{ assessment: null, revision: '2' }]);
});

test('lifecycle cleanup of an actor with no ballots still emits a command event', async () => {
  const actorId = accounts.voterEmpty;
  const route = routeOf(actorId)!;
  const partition = partitionOf(route)!;
  const origin = await database.admin.query<{ epoch: number | null; position: string }>(
    'SELECT epoch, position::text AS position FROM core.partition WHERE partition_no = $1',
    [partition],
  );
  await seedCheckpoint(partition);
  await suspendAccount(database.admin, actorId);
  await driveWorker([partition]);
  const actor = await database.admin.query<{ cleanup_pending: boolean; generation: string }>(
    `SELECT cleanup_pending, generation::text AS generation
     FROM rating.classification_ballot_actor
     WHERE route = $1 AND actor_id = $2::uuid`,
    [route, actorId],
  );
  expect(actor.rows).toEqual([{ cleanup_pending: false, generation: '1' }]);
  const cleanups = await database.admin.query<{ generation: string }>(
    `SELECT data->>'generation' AS generation FROM core.outbox
     WHERE partition_no = $1 AND type = $2 AND subject = $3
     ORDER BY position, event_seq`,
    [partition, CLASSIFICATION_BALLOT_CLEANUP, actorId],
  );
  expect(cleanups.rows).toEqual([{ generation: '1' }, { generation: '1' }]);
  const receipts = await database.admin.query<{ command_kind: string; n: number }>(
    `SELECT command_kind, count(*)::int AS n FROM core.receipt
     WHERE partition_no = $1 AND principal_id = $2::uuid
       AND command_kind IN (
         'rating.classification-ballot.lifecycle',
         'rating.classification-ballot.cleanup'
       )
     GROUP BY command_kind ORDER BY command_kind`,
    [partition, actorId],
  );
  expect(receipts.rows).toEqual([
    { command_kind: 'rating.classification-ballot.cleanup', n: 2 },
    { command_kind: 'rating.classification-ballot.lifecycle', n: 1 },
  ]);
  await driveWorker([partition]);
  expect(await cleanupObservation(partition, actorId, route)).toEqual({
    events: 2,
    receipts: 3,
    pending: false,
  });
  const originRow = origin.rows[0];
  await database.admin.query(
    `UPDATE core.consumer_checkpoint SET epoch = $3, position = $4
     WHERE partition_no = $1 AND consumer = $2`,
    [partition, consumer, originRow && originRow.position !== '0' ? originRow.epoch : null, originRow?.position ?? '0'],
  );
  await driveWorker([partition]);
  expect(await cleanupObservation(partition, actorId, route)).toEqual({
    events: 2,
    receipts: 3,
    pending: false,
  });
});
