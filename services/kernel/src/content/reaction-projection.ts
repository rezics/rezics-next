import type { Pool, PoolClient } from 'pg';
import { Value } from 'typebox/value';
import { withConnection } from '../database/pool.ts';
import type { Effect } from '../events/effects.ts';
import { projectBatch, type BatchResult, type CloudEvent, type Envelope } from '../events/log.ts';
import { WORK_QUEUES } from '../work/queues.ts';
import actors from './account-erasure-reaction-actors.sql';
import readTargetOwner from './reaction-count-owner.sql';
import { partitionOf, routeOf } from '../route/route.ts';
import { CONTENT_EVENTS, REACTION_KINDS, type ContentEventData } from './events.ts';
import { isEnabledContentVote } from './contract/index.ts';
import readSql from './reaction-count-read.sql';
import contributionUpsert from './reaction-contribution-upsert.sql';
import readBaseline from './reaction-projection-baseline.sql';
import countUpsert from './reaction-count-upsert.sql';
import subjectReactorDelete from './reaction-subject-reactor-delete.sql';
import subjectReactorUpsert from './reaction-subject-reactor-upsert.sql';

const changed = 'com.rezics.content.reaction.changed.v1';
const maxPosition = 9223372036854775807n;
export const REACTION_COUNT_CONSUMER = 'content_reaction_count';

export type ReactionKind = (typeof REACTION_KINDS)[number];
export type ReactionCountWatermark = Readonly<{ epoch: number; position: bigint }>;
export type ReactionCountTotal = Readonly<{ kind: ReactionKind; count: number }>;
export type ReactionCounts = Readonly<{
  counts: readonly ReactionCountTotal[];
  watermark: ReactionCountWatermark | null;
}>;

type Change = ContentEventData<typeof changed> &
  Readonly<{ sourcePartition: number; epoch: number; position: bigint; targetRoute: number }>;

function route(id: string): number {
  const value = routeOf(id);
  if (value === null) throw new RangeError('Invalid routed content identity');
  return value;
}

function parse(event: CloudEvent): Change {
  if (event.type !== changed || !Value.Check(CONTENT_EVENTS()[changed], event.data))
    throw new TypeError('Invalid reaction count source event');
  const data = event.data as ContentEventData<typeof changed>;
  const source = /^urn:rezics:log:(\d+)\.([1-9][0-9]*)$/.exec(event.source);
  const sourcePartition = Number(source?.[1]);
  const epoch = Number(source?.[2]);
  const actorRoute = routeOf(data.actorId);
  const targetRoute = routeOf(data.targetId);
  const position = /^\d{19}$/.test(event.sequence) ? BigInt(event.sequence) : 0n;
  if (
    actorRoute === null ||
    targetRoute === null ||
    !source ||
    !Number.isInteger(sourcePartition) ||
    sourcePartition !== partitionOf(actorRoute) ||
    !Number.isSafeInteger(epoch) ||
    epoch < 1 ||
    epoch > 2147483647 ||
    position <= 0n ||
    position > maxPosition ||
    event.subject !== data.targetId ||
    !/^[0-9a-f-]{36}$/.test(event.id)
  )
    throw new TypeError('Invalid reaction count source envelope');
  return { ...data, sourcePartition, epoch, position, targetRoute };
}

const gatherMs = 4;
type Step = {
  sourcePartition: number;
  kind: ReactionKind;
  delta: number;
  added: number;
  epoch: number;
  position: bigint;
};

function newer(left: ReactionCountWatermark, right: ReactionCountWatermark): boolean {
  return left.epoch > right.epoch || (left.epoch === right.epoch && left.position > right.position);
}

async function applyTarget(client: PoolClient, changes: readonly Change[]): Promise<void> {
  const first = changes[0]!;
  const target = { route: first.targetRoute, target_id: first.targetId };
  const owner = await readTargetOwner.run(client, { partition_no: partitionOf(target.route) });
  if (owner?.write_state !== 'active') throw new Error('Content partition is unavailable');

  // Concurrent deliveries can include the same actor more than once on replay.
  // Apply its highest version directly, exactly as if it arrived first.
  const winners = new Map<string, Change>();
  for (const change of changes) {
    const prior = winners.get(change.actorId);
    if (!prior || newer(change, prior)) winners.set(change.actorId, change);
  }
  const ids = [...winners.keys()];
  const sources = await actors.run(client, { routes: ids.map(route), actors: ids });
  for (const source of sources) if (source.deleted) winners.delete(source.actor_id);
  if (winners.size === 0) return;
  const assignments = [...winners.values()];
  const is_vote = isEnabledContentVote(first.kind ?? first.previousKind);
  const slots = {
    is_vote,
    ...target,
    actor_ids: assignments.map((c) => c.actorId),
    kinds: assignments.map((c) => c.kind),
    epochs: assignments.map((c) => c.epoch),
    positions: assignments.map((c) => c.position.toString()),
  };
  const accepted = await client.query<{ actor_id: string; previous_kind: ReactionKind | null }>(
    contributionUpsert.sql,
    contributionUpsert.params.map((name) => slots[name as keyof typeof slots]),
  );
  const steps = new Map<string, Step>();
  const record = (change: Change, kind: ReactionKind, delta: -1 | 0 | 1) => {
    const { sourcePartition, epoch, position } = change;
    const key = sourcePartition + ':' + kind;
    const step = steps.get(key) ?? { sourcePartition, kind, delta: 0, added: 0, epoch, position };
    if (newer(change, step)) {
      step.epoch = epoch;
      step.position = position;
    }
    step.delta += delta;
    if (delta > 0) step.added++;
    steps.set(key, step);
  };
  const cleared: string[] = [];
  const present: Change[] = [];
  for (const { actor_id, previous_kind } of accepted.rows) {
    const change = winners.get(actor_id)!;
    const kind = change.kind;
    if (previous_kind !== kind) {
      if (previous_kind) record(change, previous_kind, -1);
      if (kind) record(change, kind, 1);
    } else {
      // Even a clear which arrived before its set advances the watermark.
      // The advertised old kind can never remove a vote.
      const unchanged = kind ?? change.previousKind;
      if (unchanged) record(change, unchanged, 0);
    }
    if (first.targetKind === 'subject') {
      if (kind) present.push(change);
      else cleared.push(actor_id);
    }
  }
  if (steps.size) {
    const deltas = [...steps.values()];
    const params = {
      ...target,
      partitions: deltas.map((s) => s.sourcePartition),
      kinds: deltas.map((s) => s.kind),
      deltas: Object.fromEntries([...steps].map(([key, step]) => [key, step.delta])),
      added: deltas.map((s) => s.added),
      epochs: deltas.map((s) => s.epoch),
      positions: deltas.map((s) => s.position.toString()),
    };
    const updated = await client.query<{ kind: ReactionKind; sources: number }>(
      countUpsert.sql,
      countUpsert.params.map((name) => params[name as keyof typeof params]),
    );
    if (updated.rows.length !== new Set(params.kinds).size || updated.rows[0]?.sources !== steps.size)
      throw new Error('Reaction contribution update is missing');
  }
  if (cleared.length) {
    const params = { route: target.route, subject_id: target.target_id, actor_ids: cleared, is_vote };
    await client.query(
      subjectReactorDelete.sql,
      subjectReactorDelete.params.map((name) => params[name as keyof typeof params]),
    );
  }
  if (present.length) {
    const params = {
      route: target.route,
      subject_id: target.target_id,
      actor_ids: present.map((c) => c.actorId),
      kinds: present.map((c) => c.kind),
    };
    const result = await client.query(
      subjectReactorUpsert.sql,
      subjectReactorUpsert.params.map((name) => params[name as keyof typeof params]),
    );
    if (result.rowCount !== present.length) throw new Error('Reaction subject membership update is missing');
  }
}

async function commitTarget(pool: Pool, changes: readonly Change[]): Promise<void> {
  await withConnection(pool, async (client) => {
    await client.query('BEGIN');
    try {
      await applyTarget(client, changes);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  });
}

// Each actor-home check succeeds or fails on its own workflow. No target
// checkout starts until the admitted members have released all source leases.
async function afterCutover(pool: Pool, change: Change) {
  const cutover = await withConnection(pool, (client) =>
    readBaseline.run(client, { source_partition: change.sourcePartition }),
  );
  return !cutover || newer(change, { epoch: cutover.source_epoch, position: BigInt(cutover.source_position) });
}

export function createReactionCountEffect(pool: Pool): Effect {
  type Group = {
    candidates: Promise<Change | undefined>[];
    result: PromiseWithResolvers<void>;
    timer: ReturnType<typeof setTimeout>;
  };
  const waveLimit = WORK_QUEUES.effects.workerConcurrency;
  const collecting = new Map<string, Group>();
  function submit(key: string, group: Group) {
    if (collecting.get(key) !== group) return;
    collecting.delete(key);
    clearTimeout(group.timer);
    void Promise.all(group.candidates)
      .then((candidates) => {
        const live = candidates.filter((candidate) => candidate !== undefined);
        if (live.length) return commitTarget(pool, live);
      })
      .then(group.result.resolve, group.result.reject);
  }

  return {
    name: REACTION_COUNT_CONSUMER,
    types: [changed],
    async run(event) {
      const change = parse(event);
      // A Like and a vote from the same actor advance independent contribution watermarks.
      const key =
        change.targetKind + ':' + change.targetId + ':' + isEnabledContentVote(change.kind ?? change.previousKind);
      let group = collecting.get(key);
      if (!group) {
        const next: Group = {
          candidates: [],
          result: Promise.withResolvers<void>(),
          timer: setTimeout(() => submit(key, next), gatherMs),
        };
        group = next;
        collecting.set(key, group);
      }

      // Concurrent workflows can enroll during source I/O. A failed source
      // rejects its own delivery below and contributes nothing to the others.
      const eligible = afterCutover(pool, change);
      group.candidates.push(
        eligible.then(
          (ok) => (ok ? change : undefined),
          () => undefined,
        ),
      );
      if (group.candidates.length === waveLimit) submit(key, group);
      if (await eligible) await group.result.promise;
    },
  };
}

/** The direct log reader owes the same cutover checks and target commits.
 * Settle every funded original before returning a failure to the checkpoint owner. */
export async function applyReactionCountEnvelopes(pool: Pool, envelopes: readonly Envelope[]): Promise<void> {
  const waveLimit = WORK_QUEUES.effects.workerConcurrency;
  const effect = createReactionCountEffect(pool);
  const tasks: Promise<void>[] = [];
  const settle = async () => {
    const results = await Promise.allSettled(tasks);
    tasks.length = 0;
    for (const result of results) if (result.status === 'rejected') throw result.reason;
  };
  for (const envelope of envelopes) {
    for (const event of envelope.events) {
      if (event.type !== changed) continue;
      tasks.push(effect.run(event));
      if (tasks.length === waveLimit) await settle();
    }
  }
  if (tasks.length) await settle();
}

/** Consumes one actor partition through projectBatch and folds each change into the target partition. */
export function projectReactionCounts(pool: Pool, partition: number): Promise<BatchResult> {
  return projectBatch(pool, {
    consumer: REACTION_COUNT_CONSUMER,
    partition,
    apply: (envelopes) => applyReactionCountEnvelopes(pool, envelopes),
  });
}

/** Counts for one target, plus the newest source watermark incorporated into them. */
export async function readReactionCounts(
  client: PoolClient,
  target: Readonly<{ targetId: string }>,
): Promise<ReactionCounts> {
  const parameters = { route: route(target.targetId), target_id: target.targetId };
  const { rows } = await client.query<(typeof readSql)['~reylo']['element']>(
    readSql.sql,
    readSql.params.map((name) => parameters[name as keyof typeof parameters]),
  );
  const totals = new Map<ReactionKind, number>();
  let epoch = 0;
  let position = 0n;
  for (const row of rows) {
    const kind = row.kind as ReactionKind;
    if (!REACTION_KINDS.includes(kind) || !Number.isSafeInteger(row.count) || row.count < 0)
      throw new Error('Invalid reaction count row');
    totals.set(kind, (totals.get(kind) ?? 0) + row.count);
    const rowPosition = BigInt(row.source_position);
    if (row.source_epoch > epoch || (row.source_epoch === epoch && rowPosition > position)) {
      epoch = row.source_epoch;
      position = rowPosition;
    }
  }
  const counts = [...totals.entries()]
    .filter((entry) => entry[1] > 0)
    .map(([kind, count]) => ({ kind, count }))
    .sort((left, right) => (left.kind < right.kind ? -1 : left.kind > right.kind ? 1 : 0));
  return { counts, watermark: epoch === 0 ? null : { epoch, position } };
}
