import { memoizedValue } from '../memoized.ts';
import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import type { Pool, PoolClient } from 'pg';
import { CommandUnavailableError, noEffect, runCommand } from '../command/command.ts';
import { withConnection } from '../database/pool.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import { readFences, type SourceFenceTuple } from '../content/source-fences.ts';
import { readPartition } from '../partition/partition.ts';
import { PARTITIONS, partitionOf, routeOf } from '../route/route.ts';
import type { RealmDiscoveryInvalidation } from './realm-discovery-events.ts';
import { REALM_DISCOVERY_INVALIDATED } from './realm-discovery-events.ts';
import {
  REALM_DISCOVERY_DEPENDENCY_BASIS as basis,
  REALM_DISCOVERY_DEPENDENCY_PAGE,
  realmDiscoveryDependencyReadiness,
} from './realm-discovery-dependencies.ts';
import ownerHead from './realm-discovery-tuple-owner-head.sql';
import witnessRead from './realm-discovery-tuple-witness-read.sql';
import witnessRefs from './realm-discovery-tuple-witness-refs.sql';

const sourcePattern = /^[a-z][a-z0-9_-]{0,31}$/;
const controls = /[\u0000-\u001f\u007f-\u009f]/u;
const decimal = /^(0|[1-9][0-9]*)$/;
function sourceTupleLimit() {
  return memoizedValue(sourceTupleLimit, () => REALM_DISCOVERY_DEPENDENCY_PAGE);
}

export type RealmDiscoveryTupleWitnessInput = Readonly<{
  realmId: string;
  realmRevision: string;
  producerGeneration: string;
  producerEpoch: string;
  sourcePosition: string;
  /** Native publishers bind their released source snapshot again at installation. */
  native?: Readonly<{ epoch: number; position: string }>;
  tuples: readonly SourceFenceTuple[];
  origin: RealmDiscoveryInvalidation['origin'];
}>;

export type RealmDiscoveryTupleWitness = Readonly<{
  state: 'preparing' | 'unavailable' | 'ready';
  /** Only a current owner read, with complete expected/reference coverage, can certify this. */
  complete?: true;
  native?: Readonly<{
    partition: number;
    generation: string;
    cut: string;
    epoch: number;
    position: string;
  }>;
  realmId: string;
  realmRevision?: string;
  producerGeneration?: string;
  producerEpoch?: string;
  sourcePosition?: string;
  witnessGeneration?: string;
  generation: string | null;
  cut: string | null;
  tuples: readonly SourceFenceTuple[];
}>;

type Identity = Pick<SourceFenceTuple, 'route' | 'source' | 'external_id' | 'field_group'>;
type OwnerHead = Readonly<{ realm_revision: string }>;
type Work = Readonly<{
  route: number;
  realm_id: string;
  witness_generation: string;
  tuple_route: number;
  source: string;
  external_id: string;
  field_group: SourceFenceTuple['field_group'];
  action: 'upsert' | 'remove';
  producer_epoch: string;
  source_position: string;
}>;

const identity = (tuple: Identity): string =>
  JSON.stringify([tuple.route, tuple.source, tuple.external_id, tuple.field_group]);

function checkedTuple(value: unknown): SourceFenceTuple {
  if (!value || typeof value !== 'object') throw new TypeError('Invalid Realm source tuple witness');
  const tuple = value as SourceFenceTuple;
  if (
    !Number.isInteger(tuple.route) ||
    tuple.route < 0 ||
    tuple.route > 65535 ||
    !sourcePattern.test(tuple.source) ||
    typeof tuple.external_id !== 'string' ||
    tuple.external_id.length < 1 ||
    tuple.external_id.length > 1024 ||
    !tuple.external_id.isWellFormed() ||
    controls.test(tuple.external_id) ||
    Buffer.byteLength(tuple.external_id, 'utf8') > 1024 ||
    !['facts', 'summary', 'cover'].includes(tuple.field_group)
  )
    throw new TypeError('Invalid Realm source tuple witness');
  partitionOf(tuple.route);
  return {
    route: tuple.route,
    source: tuple.source,
    external_id: tuple.external_id,
    field_group: tuple.field_group,
  };
}

function checkedInput(input: RealmDiscoveryTupleWitnessInput): RealmDiscoveryTupleWitnessInput & {
  tuples: readonly SourceFenceTuple[];
} {
  const route = routeOf(input.realmId);
  if (
    route === null ||
    routeOf(input.realmRevision) === null ||
    typeof input.producerGeneration !== 'string' ||
    input.producerGeneration.length < 1 ||
    input.producerGeneration.length > 128 ||
    !decimal.test(input.producerEpoch) ||
    input.producerEpoch.length > 20 ||
    !decimal.test(input.sourcePosition) ||
    input.sourcePosition.length > 20 ||
    (input.native !== undefined &&
      (!Number.isInteger(input.native.epoch) ||
        input.native.epoch < 1 ||
        !decimal.test(input.native.position) ||
        input.native.position.length > 20 ||
        input.native.position !== input.sourcePosition ||
        String(input.native.epoch) !== input.producerEpoch)) ||
    !Array.isArray(input.tuples) ||
    input.tuples.length > sourceTupleLimit()
  )
    throw new TypeError('Invalid Realm source tuple witness');
  const tuples = input.tuples.map(checkedTuple);
  if (new Set(tuples.map(identity)).size !== tuples.length) throw new TypeError('Duplicate Realm source tuple witness');
  if (
    !Number.isInteger(input.origin.partition) ||
    input.origin.partition < 0 ||
    input.origin.partition >= PARTITIONS ||
    !decimal.test(input.origin.position)
  )
    throw new TypeError('Invalid Realm source witness origin');
  return { ...input, tuples };
}

/** A competing tuple owner makes an opportunistic authored registration unnecessary. */
export class RealmTupleProducerConflictError extends TypeError {}

export async function readRealmDiscoveryTupleProducer(pool: Pool) {
  return withConnection(pool, async (client) => {
    const row = (
      await client.query<{ generation: string; cut: string; complete: boolean }>(
        `SELECT generation,cut,complete FROM community.realm_discovery_tuple_producer WHERE singleton=true`,
      )
    ).rows[0];
    return row ?? null;
  });
}

/** Search registers one explicit, complete source census before its per-Realm witnesses can be accepted. */
export async function registerRealmDiscoveryTupleProducer(
  pool: Pool,
  input: Readonly<{ generation: string; cut: string; complete: true }>,
): Promise<void> {
  if (
    typeof input.generation !== 'string' ||
    input.generation.length < 1 ||
    input.generation.length > 128 ||
    typeof input.cut !== 'string' ||
    input.cut.length < 1 ||
    input.cut.length > 256 ||
    input.complete !== true
  )
    throw new TypeError('Invalid Realm tuple producer cut');
  const digest = createHash('sha256').update(canonicalize(input)!).digest();
  await runCommand(
    pool,
    {
      partition: 0,
      basis,
      receipt: {
        actorAccountId: basis.actorAccountId,
        kind: 'community.realm-tuple-producer.register',
        key: createHash('sha256').update(input.generation).digest('hex'),
        digest,
      },
    },
    async (tx) => {
      const current = (
        await tx.query<{ generation: string; cut: string; complete: boolean }>(
          `SELECT generation,cut,complete FROM community.realm_discovery_tuple_producer WHERE singleton=true FOR UPDATE`,
        )
      ).rows[0];
      if (current && current.generation !== input.generation)
        throw new RealmTupleProducerConflictError('Realm tuple producer generation cannot replace retained witnesses');
      if (current && current.cut !== input.cut)
        throw new RealmTupleProducerConflictError('Realm tuple producer cut changed without a new generation');
      if (current?.complete) return noEffect(null);
      await tx.query(
        `INSERT INTO community.realm_discovery_tuple_producer(singleton,generation,cut,complete)
         VALUES(true,$1,$2,true) ON CONFLICT(singleton) DO UPDATE SET complete=true`,
        [input.generation, input.cut],
      );
      return noEffect(null);
    },
  );
}

async function currentHead(
  client: Pick<PoolClient, 'query'>,
  route: number,
  realmId: string,
): Promise<OwnerHead | null> {
  return (await ownerHead.run(client, { route, realm_id: realmId })) ?? null;
}

function receiptDigest(input: RealmDiscoveryTupleWitnessInput): Buffer {
  return createHash('sha256').update(canonicalize(input)!).digest();
}

/** Publish an exact current source-owner witness. Tuple inverse edges are installed at tuple home later. */
export async function publishRealmDiscoveryTupleWitness(
  pool: Pool,
  rawInput: RealmDiscoveryTupleWitnessInput,
): Promise<RealmDiscoveryTupleWitness> {
  const input = checkedInput(rawInput);
  const route = routeOf(input.realmId)!;
  const partition = partitionOf(route);
  const registered = await readRealmDiscoveryTupleProducer(pool);
  if (!registered?.complete || registered.generation !== input.producerGeneration)
    throw new TypeError('Realm tuple producer has no matching complete cut');
  const result = await runCommand(
    pool,
    {
      partition,
      basis,
      receipt: {
        actorAccountId: basis.actorAccountId,
        kind: 'community.realm-tuple-witness.publish',
        key: createHash('sha256')
          .update(`${input.realmId}\n${input.producerGeneration}\n${input.producerEpoch}\n${input.sourcePosition}`)
          .digest('hex'),
        digest: receiptDigest(input),
      },
    },
    async (tx) => {
      if (input.native) {
        const anchor = await readPartition(tx, partition);
        if (!anchor || anchor.writeState !== 'active' || anchor.epoch !== input.native.epoch)
          throw new TypeError('Native Realm tuple source changed before publication');
        // Retry at the caller so the next attempt captures a fresh source position.
        if (anchor.position.toString() !== input.native.position)
          throw new CommandUnavailableError('contention', partition);
      }
      const head = await currentHead(tx, route, input.realmId);
      if (!head || head.realm_revision !== input.realmRevision)
        throw new TypeError('Realm tuple witness does not match the current native head');
      const previous = (
        await tx.query<{
          witness_generation: string;
          producer_generation: string | null;
          producer_epoch: string;
          source_position: string;
          state: 'preparing' | 'unavailable' | 'ready';
        }>(
          `SELECT witness_generation::text,producer_generation,producer_epoch::text,source_position::text,state
           FROM community.realm_discovery_tuple_witness WHERE route=$1 AND realm_id=$2 FOR UPDATE`,
          [route, input.realmId],
        )
      ).rows[0];
      if (!previous) throw new Error('Realm tuple witness installation is unavailable');
      const pendingWork = await tx.query(
        `SELECT 1 FROM community.realm_discovery_tuple_work WHERE route=$1 AND realm_id=$2 LIMIT 1`,
        [route, input.realmId],
      );
      if (previous.state === 'preparing' || pendingWork.rows.length)
        throw new TypeError('Realm tuple witness repair is pending');
      if (previous.producer_generation === input.producerGeneration) {
        const oldEpoch = BigInt(previous.producer_epoch);
        const newEpoch = BigInt(input.producerEpoch);
        const oldPosition = BigInt(previous.source_position);
        const newPosition = BigInt(input.sourcePosition);
        if (newEpoch < oldEpoch || (newEpoch === oldEpoch && newPosition < oldPosition))
          throw new TypeError('Stale Realm tuple producer position');
      }
      const witnessGeneration = (
        await tx.query<{ value: string }>(
          `SELECT nextval('community.realm_discovery_tuple_witness_key')::text AS value`,
        )
      ).rows[0]!.value;
      const oldReferences = (
        await tx.query<Identity>(
          `SELECT tuple_route AS route,source,external_id,field_group
           FROM community.realm_discovery_tuple_reference WHERE route=$1 AND realm_id=$2
           UNION
           SELECT tuple_route AS route,source,external_id,field_group
           FROM community.realm_discovery_tuple_work WHERE route=$1 AND realm_id=$2`,
          [route, input.realmId],
        )
      ).rows;
      const newKeys = new Set(input.tuples.map(identity));
      await tx.query('DELETE FROM community.realm_discovery_tuple_work WHERE route=$1 AND realm_id=$2', [
        route,
        input.realmId,
      ]);
      await tx.query('DELETE FROM community.realm_discovery_tuple_expected WHERE route=$1 AND realm_id=$2', [
        route,
        input.realmId,
      ]);
      for (const tuple of input.tuples) {
        await tx.query(
          `INSERT INTO community.realm_discovery_tuple_expected
            (route,realm_id,witness_generation,tuple_route,source,external_id,field_group)
           VALUES($1,$2,$3::bigint,$4,$5,$6,$7)`,
          [route, input.realmId, witnessGeneration, tuple.route, tuple.source, tuple.external_id, tuple.field_group],
        );
        await tx.query(
          `INSERT INTO community.realm_discovery_tuple_work
            (route,realm_id,witness_generation,tuple_route,source,external_id,field_group,action,producer_epoch,source_position)
           VALUES($1,$2,$3::bigint,$4,$5,$6,$7,'upsert',$8::numeric,$9::numeric)`,
          [
            route,
            input.realmId,
            witnessGeneration,
            tuple.route,
            tuple.source,
            tuple.external_id,
            tuple.field_group,
            input.producerEpoch,
            input.sourcePosition,
          ],
        );
      }
      for (const old of oldReferences) {
        if (newKeys.has(identity(old))) continue;
        await tx.query(
          `INSERT INTO community.realm_discovery_tuple_work
            (route,realm_id,witness_generation,tuple_route,source,external_id,field_group,action,producer_epoch,source_position)
           VALUES($1,$2,$3::bigint,$4,$5,$6,$7,'remove',$8::numeric,$9::numeric)`,
          [
            route,
            input.realmId,
            witnessGeneration,
            old.route,
            old.source,
            old.external_id,
            old.field_group,
            input.producerEpoch,
            input.sourcePosition,
          ],
        );
      }
      const work = input.tuples.length + oldReferences.filter((old) => !newKeys.has(identity(old))).length;
      const nextState = work ? 'preparing' : 'ready';
      await tx.query(
        `UPDATE community.realm_discovery_tuple_witness SET witness_generation=$3::bigint,
          realm_revision=$4::uuid,producer_generation=$5,producer_epoch=$6::numeric,
          source_position=$7::numeric,tuple_count=$8,state=$9
         WHERE route=$1 AND realm_id=$2`,
        [
          route,
          input.realmId,
          witnessGeneration,
          input.realmRevision,
          input.producerGeneration,
          input.producerEpoch,
          input.sourcePosition,
          input.tuples.length,
          nextState,
        ],
      );
      const capabilityDelta =
        previous.state === 'ready' && work > 0
          ? { witnessed: -1, pending: 1 }
          : previous.state !== 'ready' && work === 0
            ? { witnessed: 1, pending: -1 }
            : { witnessed: 0, pending: 0 };
      await tx.query(
        `UPDATE community.realm_discovery_tuple_capability
         SET witnessed=witnessed+$2,pending=pending+$3,cut=cut+1 WHERE partition_no=$1`,
        [partition, capabilityDelta.witnessed, capabilityDelta.pending],
      );
      if (!work) {
        await tx.query(
          `UPDATE community.realm_discovery_tuple_reference SET witness_generation=$3::bigint
           WHERE route=$1 AND realm_id=$2`,
          [route, input.realmId, witnessGeneration],
        );
      }
      const invalidation: RealmDiscoveryInvalidation = {
        target: { kind: 'realm', id: input.realmId },
        origin: input.origin,
        revisionId: input.realmRevision,
        nativeVersion: null,
      };
      return {
        value: {
          state: nextState,
          realmId: input.realmId,
          realmRevision: input.realmRevision,
          producerGeneration: input.producerGeneration,
          producerEpoch: input.producerEpoch,
          sourcePosition: input.sourcePosition,
          witnessGeneration,
          generation: registered.generation,
          cut: registered.cut,
          tuples: nextState === 'ready' ? input.tuples : [],
        } satisfies RealmDiscoveryTupleWitness,
        events: [
          {
            type: REALM_DISCOVERY_INVALIDATED,
            subject: input.realmId,
            data: invalidation,
          },
        ],
      };
    },
  );
  return result.value;
}

export type RealmDiscoveryTupleWorkLocator = Readonly<{ route: number; realmId: string }>;

/** Indexed maintenance locator for tuple-home work; history never supplies a cursor. */
export function nextRealmDiscoveryTupleWitnessWork(pool: Pool): Promise<RealmDiscoveryTupleWorkLocator | null> {
  return withConnection(pool, async (client) => {
    const row = (
      await client.query<{ route: number; realm_id: string }>(
        `SELECT route,realm_id FROM community.realm_discovery_tuple_work
         ORDER BY route,realm_id,witness_generation LIMIT 1`,
      )
    ).rows[0];
    return row ? { route: row.route, realmId: row.realm_id } : null;
  });
}

async function applyTupleWork(pool: Pool, work: Work): Promise<void> {
  const tuple = {
    route: work.tuple_route,
    source: work.source,
    external_id: work.external_id,
    field_group: work.field_group,
  } as const;
  const tuplePartition = partitionOf(tuple.route);
  const workIdentity = `${work.route}\n${work.realm_id}\n${work.witness_generation}\n${identity(tuple)}\n${work.action}`;
  await runCommand(
    pool,
    {
      partition: tuplePartition,
      basis,
      receipt: {
        actorAccountId: basis.actorAccountId,
        kind: 'community.realm-source-tuple.edge',
        key: createHash('sha256').update(workIdentity).digest('hex'),
        digest: createHash('sha256').update(workIdentity).digest(),
      },
    },
    async (tx) => {
      await tx.query(
        `INSERT INTO community.realm_discovery_tuple_inverse
          (tuple_route,source,external_id,field_group,realm_route,realm_id,witness_generation,
           source_epoch,source_position,active)
         VALUES($1,$2,$3,$4,$5,$6,$7::bigint,$8::numeric,$9::numeric,$10)
         ON CONFLICT(tuple_route,source,external_id,field_group,realm_route,realm_id) DO UPDATE SET
           witness_generation=EXCLUDED.witness_generation,source_epoch=EXCLUDED.source_epoch,
           source_position=EXCLUDED.source_position,active=EXCLUDED.active,
           ordinal=nextval('community.realm_discovery_tuple_inverse_key')
         WHERE community.realm_discovery_tuple_inverse.witness_generation<EXCLUDED.witness_generation`,
        [
          tuple.route,
          tuple.source,
          tuple.external_id,
          tuple.field_group,
          work.route,
          work.realm_id,
          work.witness_generation,
          work.producer_epoch,
          work.source_position,
          work.action === 'upsert',
        ],
      );
      return noEffect(null);
    },
  );
}

async function acknowledgeTupleWork(pool: Pool, work: Work): Promise<void> {
  await runCommand(pool, { partition: partitionOf(work.route), basis }, async (tx) => {
    const head = await currentHead(tx, work.route, work.realm_id);
    if (!head) return noEffect(null);
    const current = (
      await tx.query<{ witness_generation: string; state: string }>(
        `SELECT witness_generation::text,state FROM community.realm_discovery_tuple_witness
         WHERE route=$1 AND realm_id=$2 FOR UPDATE`,
        [work.route, work.realm_id],
      )
    ).rows[0];
    if (!current) return noEffect(null);
    const exists = await tx.query(
      `SELECT 1 FROM community.realm_discovery_tuple_work
       WHERE route=$1 AND realm_id=$2 AND witness_generation=$3::bigint AND tuple_route=$4
         AND source=$5 AND external_id=$6 AND field_group=$7 AND action=$8`,
      [
        work.route,
        work.realm_id,
        work.witness_generation,
        work.tuple_route,
        work.source,
        work.external_id,
        work.field_group,
        work.action,
      ],
    );
    if (!exists.rows.length) return noEffect(null);
    if (current.witness_generation === work.witness_generation) {
      if (work.action === 'upsert') {
        await tx.query(
          `INSERT INTO community.realm_discovery_tuple_reference
            (route,realm_id,tuple_route,source,external_id,field_group,witness_generation)
           VALUES($1,$2,$3,$4,$5,$6,$7::bigint)
           ON CONFLICT(route,realm_id,tuple_route,source,external_id,field_group)
           DO UPDATE SET witness_generation=EXCLUDED.witness_generation`,
          [
            work.route,
            work.realm_id,
            work.tuple_route,
            work.source,
            work.external_id,
            work.field_group,
            work.witness_generation,
          ],
        );
      } else {
        await tx.query(
          `DELETE FROM community.realm_discovery_tuple_reference
           WHERE route=$1 AND realm_id=$2 AND tuple_route=$3 AND source=$4 AND external_id=$5
             AND field_group=$6 AND witness_generation<$7::bigint`,
          [
            work.route,
            work.realm_id,
            work.tuple_route,
            work.source,
            work.external_id,
            work.field_group,
            work.witness_generation,
          ],
        );
      }
    }
    await tx.query(
      `DELETE FROM community.realm_discovery_tuple_work
       WHERE route=$1 AND realm_id=$2 AND witness_generation=$3::bigint AND tuple_route=$4
         AND source=$5 AND external_id=$6 AND field_group=$7 AND action=$8`,
      [
        work.route,
        work.realm_id,
        work.witness_generation,
        work.tuple_route,
        work.source,
        work.external_id,
        work.field_group,
        work.action,
      ],
    );
    if (current.state !== 'preparing' || current.witness_generation !== work.witness_generation) return noEffect(null);
    const pending = await tx.query(
      `SELECT 1 FROM community.realm_discovery_tuple_work
       WHERE route=$1 AND realm_id=$2 AND witness_generation=$3::bigint LIMIT 1`,
      [work.route, work.realm_id, work.witness_generation],
    );
    if (pending.rows.length) return noEffect(null);
    const witness = (
      await tx.query<{ realm_revision: string }>(
        `SELECT realm_revision::text
         FROM community.realm_discovery_tuple_witness WHERE route=$1 AND realm_id=$2`,
        [work.route, work.realm_id],
      )
    ).rows[0]!;
    if (!head || witness.realm_revision !== head.realm_revision) {
      await tx.query(
        `UPDATE community.realm_discovery_tuple_witness SET state='unavailable'
         WHERE route=$1 AND realm_id=$2 AND witness_generation=$3::bigint`,
        [work.route, work.realm_id, work.witness_generation],
      );
      return noEffect(null);
    }
    await tx.query(
      `UPDATE community.realm_discovery_tuple_witness SET state='ready'
       WHERE route=$1 AND realm_id=$2 AND witness_generation=$3::bigint AND state='preparing'`,
      [work.route, work.realm_id, work.witness_generation],
    );
    await tx.query(
      `UPDATE community.realm_discovery_tuple_capability SET pending=pending-1,witnessed=witnessed+1,cut=cut+1
       WHERE partition_no=$1`,
      [partitionOf(work.route)],
    );
    return noEffect(null);
  });
}

/** Apply at most fifty inverse edges, each in tuple home, then acknowledge from the Realm home. */
export async function repairRealmDiscoveryTupleWitness(
  pool: Pool,
  partition: number,
  realmId: string,
  limit = REALM_DISCOVERY_DEPENDENCY_PAGE,
): Promise<boolean> {
  if (!Number.isInteger(partition) || partition < 0 || partition >= PARTITIONS)
    throw new RangeError('Invalid Realm tuple work partition');
  if (!Number.isInteger(limit) || limit < 1 || limit > REALM_DISCOVERY_DEPENDENCY_PAGE)
    throw new RangeError('Realm tuple work page limit must be 1..50');
  const route = routeOf(realmId);
  if (route === null || partitionOf(route) !== partition) throw new TypeError('Invalid Realm tuple work locator');
  const page = await withConnection(
    pool,
    async (client) =>
      (
        await client.query<Work>(
          `SELECT w.route,w.realm_id,w.witness_generation::text,w.tuple_route,w.source,w.external_id,
                w.field_group,w.action,w.producer_epoch::text,w.source_position::text
         FROM community.realm_discovery_tuple_work w
         WHERE w.route=$1 AND w.realm_id=$2
         ORDER BY w.witness_generation,w.tuple_route,w.source,w.external_id,w.field_group,w.action LIMIT $3`,
          [route, realmId, limit],
        )
      ).rows,
  );
  for (const work of page) {
    await applyTupleWork(pool, work);
    await acknowledgeTupleWork(pool, work);
  }
  return page.length === limit;
}

async function readOwnerWitnesses(pool: Pool, keys: readonly Readonly<{ route: number; id: string }>[]) {
  const groups = new Map<number, (typeof keys)[number][]>();
  for (const key of keys) {
    const partition = partitionOf(key.route);
    const group = groups.get(partition) ?? [];
    group.push(key);
    groups.set(partition, group);
  }
  const witnesses = new Map<string, RealmDiscoveryTupleWitness>();
  for (const [partition, group] of groups) {
    await withConnection(pool, async (connection) => {
      await connection.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      try {
        const anchor = await readPartition(connection, partition);
        if (!anchor || anchor.writeState !== 'active') throw new Error('Realm tuple owner is unavailable');
        const capability = (
          await connection.query<{ generation: string; cut: string }>(
            `SELECT generation::text,cut::text FROM community.realm_discovery_tuple_capability WHERE partition_no=$1`,
            [partition],
          )
        ).rows[0];
        if (!capability) throw new Error('Realm tuple owner capability is unavailable');
        const keysJson = JSON.stringify(group.map(({ route, id }) => ({ route, id })));
        const rows = await witnessRead.run(connection, { keys: keysJson });
        const refs = rows.length ? await witnessRefs.run(connection, { keys: keysJson }) : [];
        const tuples = new Map<string, SourceFenceTuple[]>();
        const expected = new Map<string, string[]>();
        const generations = new Map<string, Set<string>>();
        for (const ref of refs) {
          if (ref.realm_id === null) throw new TypeError('Realm tuple witness reference is missing its Realm');
          const tuple = checkedTuple({
            route: ref.route,
            source: ref.source,
            external_id: ref.external_id,
            field_group: ref.field_group,
          });
          if (ref.kind === 'expected') {
            const list = expected.get(ref.realm_id) ?? [];
            list.push(identity(tuple));
            expected.set(ref.realm_id, list);
            continue;
          }
          const observed = generations.get(ref.realm_id) ?? new Set<string>();
          observed.add(ref.witness_generation);
          generations.set(ref.realm_id, observed);
          const list = tuples.get(ref.realm_id) ?? [];
          list.push(tuple);
          tuples.set(ref.realm_id, list);
        }
        for (const row of rows) {
          const references = tuples.get(row.realm_id) ?? [];
          const expectedKeys = expected.get(row.realm_id) ?? [];
          const referenceKeys = new Set(references.map(identity));
          const current =
            row.state === 'ready' &&
            row.tuple_count !== null &&
            row.tuple_count === references.length &&
            row.tuple_count === expectedKeys.length &&
            expectedKeys.every((key) => referenceKeys.has(key)) &&
            [...(generations.get(row.realm_id) ?? [])].every((value) => value === row.witness_generation) &&
            row.realm_revision === row.current_realm_revision;
          witnesses.set(row.realm_id, {
            state: current ? 'ready' : row.state === 'preparing' ? 'preparing' : 'unavailable',
            realmId: row.realm_id,
            ...(current
              ? {
                  realmRevision: row.realm_revision!,
                  producerGeneration: row.producer_generation!,
                  producerEpoch: row.producer_epoch!,
                  sourcePosition: row.source_position!,
                  witnessGeneration: row.witness_generation!,
                  native: {
                    partition,
                    generation: capability.generation,
                    cut: capability.cut,
                    epoch: anchor.epoch,
                    position: anchor.position.toString(),
                  },
                }
              : {}),
            generation: null,
            cut: null,
            tuples: current ? references : [],
          });
        }
        await connection.query('COMMIT');
      } catch (error) {
        try {
          await connection.query('ROLLBACK');
        } catch {
          /* Keep the original source-owner failure. */
        }
        throw error;
      }
    });
  }
  return witnesses;
}

async function readTupleFences(pool: Pool, tuples: readonly SourceFenceTuple[]) {
  const groups = new Map<number, SourceFenceTuple[]>();
  for (const tuple of tuples) {
    const partition = partitionOf(tuple.route);
    const group = groups.get(partition) ?? [];
    group.push(tuple);
    groups.set(partition, group);
  }
  const fenced = new Set<string>();
  for (const [partition, group] of groups) {
    await withConnection(pool, async (connection) => {
      await connection.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      try {
        const anchor = await readPartition(connection, partition);
        if (!anchor || anchor.writeState !== 'active') throw new Error('Source tuple home is unavailable');
        for (let offset = 0; offset < group.length; offset += 100) {
          const found = await readFences(
            await partitionReadClient(connection, partition),
            group.slice(offset, offset + 100),
          );
          for (const fence of found) if (fence.takenDown) fenced.add(identity(fence));
        }
        await connection.query('COMMIT');
      } catch (error) {
        try {
          await connection.query('ROLLBACK');
        } catch {
          /* Keep the original tuple-owner failure. */
        }
        throw error;
      }
    });
  }
  return fenced;
}

/** Exact current tuple witnesses with a pre/final fence read and capability cut recheck. */
export async function readRealmDiscoveryTupleWitnesses(
  pool: Pool,
  ids: readonly string[],
): Promise<ReadonlyMap<string, RealmDiscoveryTupleWitness>> {
  if (!Array.isArray(ids) || ids.length > 100) throw new RangeError('At most 100 Realm tuple witnesses');
  const keys = [
    ...new Map(
      ids.map((id) => {
        const route = routeOf(id);
        if (route === null) throw new TypeError('Invalid Realm tuple witness key');
        return [id, { route, id }] as const;
      }),
    ).values(),
  ];
  const unavailable = (realmId: string, state: 'preparing' | 'unavailable', current?: RealmDiscoveryTupleWitness) =>
    ({
      state,
      realmId: current?.realmId ?? realmId,
      generation: null,
      cut: null,
      tuples: [],
    }) satisfies RealmDiscoveryTupleWitness;
  const before = await realmDiscoveryDependencyReadiness(pool);
  const first = await readOwnerWitnesses(pool, keys);
  if (before.state !== 'ready')
    return new Map(
      keys.map(({ id }) => {
        const current = first.get(id);
        const state = current?.state === 'unavailable' || current?.state === 'preparing' ? current.state : before.state;
        return [id, unavailable(id, state, current)];
      }),
    );
  const candidateTuples = [...first.values()].flatMap((witness) =>
    witness.state === 'ready' ? [...witness.tuples] : [],
  );
  const preFenced = await readTupleFences(pool, candidateTuples);
  const second = await readOwnerWitnesses(pool, keys);
  const same = (left: RealmDiscoveryTupleWitness | undefined, right: RealmDiscoveryTupleWitness | undefined) =>
    left?.state === 'ready' &&
    right?.state === 'ready' &&
    left.witnessGeneration === right.witnessGeneration &&
    left.realmRevision === right.realmRevision &&
    left.realmId === right.realmId &&
    left.producerGeneration === right.producerGeneration &&
    left.producerEpoch === right.producerEpoch &&
    left.sourcePosition === right.sourcePosition &&
    left.native?.partition === right.native?.partition &&
    left.native?.epoch === right.native?.epoch &&
    left.native?.position === right.native?.position &&
    left.native?.generation === right.native?.generation &&
    left.native?.cut === right.native?.cut &&
    JSON.stringify(left.tuples.map(identity)) === JSON.stringify(right.tuples.map(identity));
  if (keys.some(({ id }) => !same(first.get(id), second.get(id))))
    return new Map(keys.map(({ id }) => [id, unavailable(id, 'unavailable', second.get(id))]));
  const finalFenced = await readTupleFences(pool, candidateTuples);
  const after = await realmDiscoveryDependencyReadiness(pool);
  if (after.state !== 'ready' || after.generation !== before.generation || after.cut !== before.cut)
    return new Map(
      keys.map(({ id }) => [id, unavailable(id, after.state === 'preparing' ? 'preparing' : 'unavailable')]),
    );
  const result = new Map<string, RealmDiscoveryTupleWitness>();
  for (const { id } of keys) {
    const witness = second.get(id);
    if (!witness || witness.state !== 'ready') {
      result.set(id, unavailable(id, witness?.state === 'preparing' ? 'preparing' : 'unavailable', witness));
      continue;
    }
    if (witness.tuples.some((tuple) => preFenced.has(identity(tuple)) || finalFenced.has(identity(tuple)))) {
      result.set(id, unavailable(id, 'unavailable', witness));
      continue;
    }
    result.set(id, { ...witness, complete: true, generation: before.generation, cut: before.cut });
  }
  return result;
}
