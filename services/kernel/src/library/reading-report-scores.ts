import { isDeepStrictEqual } from 'node:util';
import type { ReadingObservation } from '@rezics/operations/reading-report';
import type { Pool } from 'pg';
import { GrantDeniedError } from '../access/contract/errors.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { createOwnCountedVoteReader, STANDARD_RATING_MEASUREMENT } from '../rating/own-votes-counted.ts';
import { VOTE_SCOPE, VoteReviewUnavailableError } from '../rating/own-votes-review.ts';
import { observePublicFigureViews, readPublicFigureViews } from '../rating/public-figure-views.ts';
import type { Access, Actor } from '../request/access.ts';
import { GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';

export type BookScorePair = NonNullable<ReadingObservation['comparison']>;
type Dependencies = { pool: Pool; access: Access; actor: Actor; deadline: number };

/** The report supplies only this owner's selected schema:Book rows, between its two
 * Library admissions. Never chase an edition or substitute the journal assessment. */
export async function readBookScorePairs(
  { pool, access, actor, deadline }: Dependencies,
  workIds: readonly string[],
): Promise<ReadonlyMap<string, BookScorePair>> {
  if (actor.kind !== 'account' || !actor.scopes.includes(VOTE_SCOPE)) throw new ProblemError('forbidden');
  if (workIds.length > 64) throw new RangeError('Score comparisons require at most one report page');
  const pairs = new Map<string, BookScorePair>();
  if (!workIds.length) return pairs;

  const reader = createOwnCountedVoteReader({ pool, access });
  const request = { actor, targetIds: [...new Set(workIds)] };
  try {
    const prepared = await reader.prepare(request, deadline).catch((error: unknown) => {
      // A readable Library does not imply access to the Global definition.
      if (error instanceof ProblemError && error.code === 'not_found') return null;
      throw error;
    });
    if (!prepared) return pairs;
    if (prepared.status !== 'prepared') throw new ProblemError('conflict');
    const { preparation } = prepared;
    if (preparation.question?.lifecycleState !== 'active') return pairs;
    const direct = new Set(
      preparation.targets.flatMap((target) =>
        'countingTargetId' in target && target.requestedTargetId === target.countingTargetId
          ? [target.requestedTargetId]
          : [],
      ),
    );

    const { own, ids, figures } = await withBoundedReadOnlyTransaction(
      pool,
      deadline,
      async (client) => {
        const own = await reader.read(client, request, preparation);
        if (own.status !== 'read') throw new ProblemError('conflict');
        const ids = own.rows.flatMap((row) =>
          row.units !== null && row.originalTargetId === row.countingTargetId && direct.has(row.countingTargetId)
            ? [row.countingTargetId]
            : [],
        );
        return { own, ids, figures: await readPublicFigureViews(client, ids) };
      },
      { deadlineError: () => new ProblemError('deadline_exceeded'), isUncertainSettledQueryError: () => true },
    );

    // Release the checkout before rechecking identity, disclosure, native votes and publication.
    const current = await reader.finish(request, preparation, own, deadline);
    if (current.status !== 'current') throw new ProblemError('conflict');
    if (!figures) throw new ProblemError('dependency_unavailable');
    if (!isDeepStrictEqual(figures, await observePublicFigureViews(pool, ids, deadline)))
      throw new ProblemError('conflict');

    const standard = STANDARD_RATING_MEASUREMENT;
    for (const vote of current.observations) {
      if (
        vote.state !== 'counted' ||
        vote.requestedTargetId !== vote.countingTargetId ||
        vote.originalTargetId !== vote.countingTargetId
      )
        continue;
      const published = figures.get(vote.countingTargetId);
      if (!published || published.revision === '0') continue;
      const { figure } = published;
      if (figure.state !== 'ready' || figure.mean === null) continue;
      if (
        !isDeepStrictEqual(vote.measurement, standard) ||
        figure.questionId !== standard.questionId ||
        figure.populationId !== GLOBAL_CONTEXT ||
        figure.scale.min !== standard.minimumUnits ||
        figure.scale.max !== standard.maximumUnits ||
        figure.scale.displayStep !== standard.stepUnits ||
        vote.units < standard.minimumUnits ||
        vote.units > standard.maximumUnits ||
        !Number.isFinite(figure.mean) ||
        figure.mean < 0 ||
        figure.mean > 10
      )
        throw new ProblemError('dependency_unavailable');
      pairs.set(vote.requestedTargetId, {
        questionId: standard.questionId,
        questionRevision: standard.revision,
        ownUnits: vote.units,
        globalMean: figure.mean,
        globalCount: figure.count,
        voteRevision: vote.revision,
        figureRevision: published.revision,
      });
    }
    return pairs;
  } catch (error) {
    if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
    if (error instanceof ProblemError && error.code === 'not_found') throw new ProblemError('conflict');
    if (error instanceof VoteReviewUnavailableError) throw new ProblemError('dependency_unavailable');
    throw error;
  }
}
