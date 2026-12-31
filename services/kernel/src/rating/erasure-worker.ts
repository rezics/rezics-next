import type { RatingCounter } from '../access/rating-counter.ts';
import { advanceRatingTerminalDispatch } from './erasure-dispatch.ts';
import type { Pool } from 'pg';
import {
  authoritativeTimeValue,
  currentCommand,
  noEffect,
  runCommand,
  type CommandEvent,
  type CommandTransaction,
} from '../command/command.ts';
import { PARTITIONS, partitionOf } from '../route/route.ts';
import type { RatingCapabilities } from './contract/capabilities.ts';
import { applyRatingChanges } from './aggregate-effect.ts';
import { convergeRatingErasureFigures } from './realm-rank-convergence.ts';
import { flushPopulationTotalDeliveries } from './population-total.ts';
import { classificationBallotCountDelta } from './classification-ballot-projector.ts';
import { CLASSIFICATION_AGGREGATE_CHANGED } from './events.ts';
import wait from './erasure-wait.sql';
import claim from './erasure-claim.sql';
import local from './erasure-local.sql';
import home from './erasure-home.sql';
import prefix from './erasure-prefix.sql';
import votes from './erasure-votes.sql';
import removals from './erasure-removals.sql';
import retire from './erasure-retire.sql';
import deliveries from './erasure-deliveries.sql';
import authors from './erasure-authors.sql';
import contribution from './erasure-contribution.sql';
import aggregateLock from './classification-ballot-aggregate-lock.sql';
import aggregateUpsert from './classification-ballot-aggregate-upsert.sql';
import save from './erasure-save.sql';

type Address = { route: number; voter_id: string };
type Copies = {
  voteRoute: number | null;
  removalRoute: number | null;
  ballotRoute: number | null;
  authorHome: number | null;
  deliveryRoute: number | null;
  consumer: string | null;
};
const progressed: CommandEvent = { type: 'com.rezics.rating.erasure-progressed.v1', data: {} };

/** Lock and retract the actual persisted contribution. The actor row can
 * already be gone, and a withdrawn or suspended slot contributes zero. */
async function retract(tx: CommandTransaction, target: Address) {
  const row = await contribution.run(tx, target);
  if (!row) return noEffect(null);
  if (!row.eligible || row.assessment === null) return { value: null, events: [progressed] };
  if (row.assessment !== 'support' && row.assessment !== 'oppose')
    throw new Error('Unknown retained classification assessment');
  const address = {
    route: target.route,
    subject_id: row.subjectId,
    association_id: row.associationId,
    binding_hash: row.bindingHash,
  };
  const [aggregate] = await aggregateLock.run(tx, address);
  if (!aggregate) throw new Error('Missing counted classification aggregate');
  const delta = classificationBallotCountDelta(
    { assessment: row.assessment, eligible: true, falsePositive: row.falsePositive },
    { assessment: null, eligible: false, falsePositive: false },
  );
  const generation = (BigInt(aggregate.generation) + 1n).toString();
  const asOf = new Date(authoritativeTimeValue(currentCommand(tx).time)).toISOString();
  const support = aggregate.supportCount + delta.support;
  const oppose = aggregate.opposeCount + delta.oppose;
  const flags = aggregate.falsePositiveCount + delta.falsePositive;
  if (support < 0 || oppose < 0 || flags < 0) throw new Error('Incomplete retained classification aggregate');
  await aggregateUpsert.run(tx, {
    ...address,
    support_count: support,
    oppose_count: oppose,
    false_positive_count: flags,
    generation,
    as_of: asOf,
  });
  return {
    value: null,
    events: [
      {
        type: CLASSIFICATION_AGGREGATE_CHANGED,
        data: { subjectId: row.subjectId, associationId: row.associationId, generation, asOf },
      },
    ],
  };
}

/** Each population removal leaves an exact durable key until totals, figures
 * and ranks have converged. A lost commit therefore restarts with that key. */
async function purgeTarget(
  pool: Pool,
  owner: Address,
  generation: string,
  copies: Copies,
  capabilities?: RatingCapabilities,
) {
  const route =
    copies.voteRoute ??
    copies.removalRoute ??
    copies.ballotRoute ??
    (copies.authorHome === null ? copies.deliveryRoute : copies.authorHome * 16);
  if (route === null) return;
  const target = { route, voter_id: owner.voter_id };
  const partition = partitionOf(route);
  const command = capabilities?.command ?? runCommand;
  const frame = { partition, maintenance: true as const };
  const check = (tx: CommandTransaction) =>
    prefix.run(tx, { ...owner, generation, first: partition, end_partition: partition + 1 });
  if (copies.voteRoute !== null) {
    const page = await command(pool, frame, async (tx) =>
      noEffect((await check(tx)) ? await votes.run(tx, target) : []),
    );
    await applyRatingChanges(
      pool,
      page.value.map((row) => ({
        ...row,
        voterId: owner.voter_id,
        remove: true as const,
        erasure: true,
      })),
      capabilities,
    );
    return;
  }
  if (copies.removalRoute !== null) {
    const page = await command(pool, frame, async (tx) =>
      noEffect((await check(tx)) ? await removals.run(tx, target) : []),
    );
    const rows = page.value;
    if (!rows.length) return;
    await flushPopulationTotalDeliveries(pool, partition, [...new Set(rows.map((r) => r.populationId))], capabilities);
    await convergeRatingErasureFigures(pool, rows, capabilities);
    await command(pool, frame, async (tx) => {
      if (!(await check(tx))) return noEffect(null);
      const removed = await retire.run(tx, {
        ...target,
        question_ids: rows.map((r) => r.questionId),
        population_ids: rows.map((r) => r.populationId),
        target_ids: rows.map((r) => r.targetId),
        revisions: rows.map((r) => r.revision),
      });
      return removed.length ? { value: null, events: [progressed] } : noEffect(null);
    });
    return;
  }
  await command(pool, frame, async (tx) => {
    if (!(await check(tx))) return noEffect(null);
    if (copies.ballotRoute !== null) return retract(tx, target);
    if (copies.authorHome !== null) {
      const cleared = await authors.run(tx, { voter_id: owner.voter_id, home: partition });
      return cleared?.changed ? { value: null, events: [progressed] } : noEffect(null);
    }
    if (!copies.consumer) throw new Error('Missing rating delivery owner');
    const removed = await deliveries.run(tx, { ...target, consumer: copies.consumer });
    return removed.length ? { value: null, events: [progressed] } : noEffect(null);
  });
}

/** One bounded turn with no account connection held during foreign work.
 * A present role is checkpointed before deletion. A missing seal, stale lease,
 * lost generation or incomplete local purge cannot advance the covered prefix. */
export async function advanceRatingErasure(pool: Pool, capabilities?: RatingCapabilities) {
  const job = await claim.run(pool);
  if (!job) return false;
  const owner = { route: job.route, voter_id: job.voterId };
  const pending = async () => {
    await wait.run(pool, { ...owner, page_id: job.pageId, turn: job.turn });
    return true;
  };
  const cursor = await home.run(pool, owner);
  if (!cursor || cursor.pageId !== job.pageId || cursor.turn !== job.turn) return pending();
  const { generation, nextPartition: first } = cursor;
  const command = capabilities?.command ?? runCommand;
  const frame = { partition: partitionOf(job.route), maintenance: true as const };
  const valid = async (tx: CommandTransaction) => {
    const current = await home.run(tx, owner);
    return (
      current?.generation === generation &&
      current.nextPartition === first &&
      current.pageId === job.pageId &&
      current.turn === job.turn
    );
  };
  const checkpoint = async (tx: CommandTransaction, next: number, applicable: boolean) => {
    const saved = await save.run(tx, {
      ...owner,
      page_id: job.pageId,
      turn: job.turn,
      generation,
      next_partition: next,
      applicable,
      finished: next === PARTITIONS,
    });
    if (!saved?.applied) throw new Error('Rating erasure lease changed');
    return { value: true, events: [progressed] };
  };
  if (first === 0) {
    const purged = await command(pool, frame, async (tx) => {
      if (!(await valid(tx))) return noEffect(true);
      const page = await local.run(tx, owner);
      if (!page) throw new Error('Missing rating local purge result');
      return page.changed ? checkpoint(tx, first, true) : noEffect(false);
    });
    if (purged.value) return true;
  }
  const end = Math.min(PARTITIONS, first + (cursor.local ? 16 : 1));
  const observed = await command<Copies | null>(pool, { partition: first, maintenance: true }, async (tx) =>
    noEffect((await prefix.run(tx, { ...owner, generation, first, end_partition: end })) ?? null),
  );
  const copies = observed.value;
  if (!copies) return pending();
  const business =
    copies.voteRoute !== null ||
    copies.removalRoute !== null ||
    copies.ballotRoute !== null ||
    copies.authorHome !== null ||
    (copies.deliveryRoute !== null && copies.consumer !== 'eligibility');
  const found = business || copies.deliveryRoute !== null;
  if (found && (!business || cursor.hadVotes)) await purgeTarget(pool, owner, generation, copies, capabilities);
  await command(pool, frame, async (tx) =>
    (await valid(tx)) ? checkpoint(tx, found ? first : end, business) : noEffect(false),
  );
  return true;
}

export function startRatingErasure(pool: Pool, capabilities: RatingCapabilities, counter: RatingCounter) {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void>;
  const tick = () => {
    running = Promise.allSettled([
      advanceRatingTerminalDispatch(pool, counter, capabilities),
      advanceRatingErasure(pool, capabilities),
    ]).then((results) => {
      if (results.some((r) => r.status === 'rejected')) console.error('rating_erasure_retry');
      const active = results.some((r) => r.status === 'fulfilled' && r.value);

      if (!stopped) timer = setTimeout(tick, active ? 10 : 500);
    });
  };
  tick();
  return {
    async stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      await running;
    },
  };
}
