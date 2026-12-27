import type { Pool } from 'pg';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { WorkDimensions } from '../library/contract/work-dimensions.ts';
import { routeOf } from '../route/route.ts';
import { GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import readChanges from './collection-changes.sql';
import { ratingQuestionIdentity } from './question-directory.ts';
import { withSourceRatingReadConnection } from './source-rating-read-connection.ts';
import { STANDARD_QUESTION_ID } from './standard-question.ts';

type Input = Readonly<{
  pool: Pool;
  deadline: number;
  charge(work: WorkDimensions): void;
  after: string;
  limit: number;
  rating: 'global' | { realm: string };
}>;

function unavailable(): never {
  throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
}

function stampValue(stamp: string) {
  if (typeof stamp !== 'string' || !/^(0|[1-9][0-9]{0,18})$/.test(stamp)) unavailable();
  const value = BigInt(stamp);
  if (value > 9223372036854775807n) unavailable();
  return value;
}

/** A private change guard only. Search still needs both finite proofs and live authorization.
 * The caller merges this unbounded-above suffix with Semantic under the same writer fence. */
export async function readCollectionRatingChanges({ pool, deadline, charge, after, limit, rating }: Input) {
  const global = rating === 'global';
  const population = global ? GLOBAL_CONTEXT : rating.realm;
  const route = routeOf(population);
  if (
    route === null ||
    (!global && population === GLOBAL_CONTEXT) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 101
  )
    unavailable();
  let previous = stampValue(after);

  // Question, lifecycle, population prior, jobs, two or three reset probes, one ordered range.
  // Reserve the canonical probe even if the planner short-circuits it for Global.
  const controls = 7;
  charge({
    statements: 1,
    nativePoints: controls + 1,
    emptySeeks: controls + 1,
    nativeRows: controls + limit,
    bytes: readChanges.sql.length + 512 + 320 * limit,
    candidateKeys: 0,
    identityMetadataRows: 0,
    witnessKeys: 0,
  });
  const rows = await withSourceRatingReadConnection(pool, deadline, (client) =>
    nativeSourceQuery(client, readChanges, {
      route,
      population_id: population,
      global_id: GLOBAL_CONTEXT,
      question_id: STANDARD_QUESTION_ID,
      after,
      take: limit,
    }),
  ).catch(unavailable);
  const control = rows[0];
  if (!control || rows.length > limit) unavailable();
  if (control.reset === true) return { reset: true, changes: [] };
  if (control.reset !== false || control.ready !== true || typeof control.active !== 'boolean') unavailable();
  // Realm eligibility (including a prior from another measurement) belongs to withFigureScope.
  if (global && control.active && control.identity !== ratingQuestionIdentity(control)) unavailable();

  const changes: { stamp: string; id: string }[] = [];
  for (const { stamp, id } of rows) {
    if (stamp === null && id === null && rows.length === 1) break;
    if (stamp === null || typeof id !== 'string' || routeOf(id) === null) unavailable();
    const value = stampValue(stamp);
    if (value <= previous) unavailable();
    previous = value;
    changes.push({ stamp, id });
  }
  return { reset: false, changes };
}
