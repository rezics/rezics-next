import { Value } from 'typebox/value';
import type { Pool } from 'pg';
import type { RatingCounter } from '../access/rating-counter.ts';
import { runCommand, noEffect } from '../command/command.ts';
import { jsonParameter } from '../database/json.ts';
import { withConnection } from '../database/pool.ts';
import { partitionOf } from '../route/contract.ts';
import type { RatingCapabilities } from './contract/capabilities.ts';
import { applyRatingChanges, type RatingChange } from './aggregate-effect.ts';
import { RATING_EVENTS } from './events.ts';
import { convergeRatingErasureFigures } from './realm-rank-convergence.ts';
import { processRatingSegmentPage, type SegmentVote } from './segment-job.ts';
import claim from './erasure-dispatch-claim.sql';
import lock from './erasure-dispatch-lock.sql';
import save from './erasure-dispatch-save.sql';
import finish from './erasure-dispatch-finish.sql';
import acknowledge from './erasure-dispatch-ack.sql';
import { updatePopulation } from './population-reservation.ts';

export type TerminalLease = { route: number; voter_id: string; dispatch_id: string; turn: string };
const progress = { type: 'com.rezics.rating.erasure-progressed.v1', data: {} };

/** The page and original command time are native data, never reconstructed
 * CloudEvents. A retained target resolves its own historical controller. */
async function removePage(
  pool: Pool,
  counter: RatingCounter,
  voterId: string,
  input: unknown,
  at: string | null,
  capabilities?: RatingCapabilities,
) {
  if (!at || !Value.Check(RATING_EVENTS()['com.rezics.rating.segment.page.v1'], input))
    throw new TypeError('Missing original Rating removal');
  const page = input as { direction: string; voterId: string; erasurePageId?: string; votes: SegmentVote[] };
  if (
    page.direction !== 'removing' ||
    page.voterId !== voterId ||
    !page.erasurePageId ||
    !page.votes.length ||
    page.votes.some((vote) => !Array.isArray(vote.populations))
  )
    throw new TypeError('Invalid original Rating removal');
  const countingKey = await withConnection(pool, (client) => counter(client, voterId, at));
  const changes: RatingChange[] = page.votes.flatMap((vote) =>
    vote.countedTargetId === null
      ? []
      : vote.populations.map((populationId) => ({
          voterId,
          countingKey,
          questionId: vote.questionId,
          populationId,
          targetId: vote.countedTargetId ?? vote.targetId,
          revision: vote.revision,
          at: vote.changedAt ?? at,
          appliedAt: at,
          remove: true as const,
          erasure: true,
        })),
  );
  await applyRatingChanges(pool, changes, capabilities);
  await convergeRatingErasureFigures(pool, changes, capabilities);
  return page.erasurePageId;
}

/** One population reservation, one bounded source page, or one exact
 * delivery. A crash after a foreign commit leaves the original claim due. */
export async function advanceRatingTerminalDispatch(
  pool: Pool,
  counter: RatingCounter,
  capabilities?: RatingCapabilities,
) {
  const job = await claim.run(pool);
  if (!job) return false;
  const command = capabilities?.command ?? runCommand;
  const frame = { maintenance: true as const, partition: partitionOf(job.route) };
  const state = (await command(pool, frame, async (tx) => noEffect(await lock.run(tx, job)))).value;
  if (!state) throw new Error('Rating terminal source authority unavailable');
  const populations = state.populations.filter((id): id is string => id !== null);
  if (populations.length !== state.populations.length || new Set(populations).size !== populations.length)
    throw new TypeError('Invalid terminal Rating population set');
  const { phase, populationIndex, delivery } = state;
  if (phase === 'paging' && delivery === null) {
    if ((state.questionId === null) !== (state.targetId === null))
      throw new TypeError('Incomplete Rating terminal cursor');
    await processRatingSegmentPage(
      pool,
      {
        voterId: job.voter_id,
        eligibility: true,
        direction: 'removing',
        populations,
        transitionId: state.transitionId,
        after: state.questionId && state.targetId ? { questionId: state.questionId, targetId: state.targetId } : null,
      },
      undefined,
      capabilities,
      job,
    );
    return true;
  }
  let pageId: string | undefined;
  if (phase === 'paging')
    pageId = await removePage(pool, counter, job.voter_id, delivery, state.deliveryAt, capabilities);
  else if (phase === 'starting' || phase === 'finishing')
    await updatePopulation(pool, command, job.dispatch_id, populations[populationIndex]!, phase === 'starting');
  else throw new TypeError('Unknown terminal Rating phase');
  await command(pool, frame, async (tx) => {
    const held = await lock.run(tx, job);
    if (!held || held.phase !== phase || held.populationIndex !== populationIndex) return noEffect(null);
    const last = populationIndex === populations.length - 1;
    if (phase === 'finishing' && last) {
      if (!(await finish.run(tx, job))) throw new Error('Missing terminal Rating release');
    } else {
      if (pageId && !(await acknowledge.run(tx, { ...job, page_id: pageId })))
        throw new Error('Missing terminal Rating page');
      const paging = phase === 'paging' || last;
      if (
        !(await save.run(tx, {
          ...job,
          phase: paging ? 'paging' : phase,
          population_index: paging ? 0 : populationIndex + 1,
          delivery: jsonParameter(null),
          delivery_at: '',
        }))
      )
        throw new Error('Stale terminal Rating delivery');
    }
    return { value: null, events: [progress] };
  });
  return true;
}
