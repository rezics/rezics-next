import type { Pool } from 'pg';
import type { Static } from 'typebox';
import { remaining } from '../access/deadline.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { GLOBAL_CONTEXT_RESOURCE as GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { PublicFigure, Queryable } from './public-figure.ts';
import type { PublicFigureSchema } from './public-figure-schema.ts';
import readViews from './public-figure-views.sql';
import { withSourceRatingReadConnection } from './source-rating-read-connection.ts';
import { STANDARD_QUESTION_ID } from './standard-question.ts';

export type PublicFigureView = Static<typeof PublicFigureSchema>;
type PublicFigureViews = ReadonlyMap<string, Readonly<{ figure: PublicFigureView; revision: string }>>;

/** Keep every input to a published figure, including pending and missing states,
 * in a caller's bounded observation. The question and population are fixed here. */
export function publicFigureObservation(subjectIds: readonly string[]) {
  if (!subjectIds.length || subjectIds.length > 256) throw new TypeError('Invalid public figure observation');
  const subjects = subjectIds.map((subject_id) => {
    const route = routeOf(subject_id);
    if (route === null) throw new TypeError('Invalid subject figure address');
    return { partition_no: partitionOf(route), route, subject_id };
  });
  return {
    text: readViews.sql.trim().replace(/;$/, ''),
    values: readViews['~standard'].query.encode({
      subjects,
      question_id: STANDARD_QUESTION_ID,
      population_id: GLOBAL_CONTEXT.id,
    }),
  };
}

/** Compute consumer readiness from the published count, never from pending votes or shard totals. */
function publicFigureState(
  figure: Pick<PublicFigure, 'count'> | null,
  grain: string,
  pending: boolean,
): 'ready' | 'insufficient_data' | 'updating' {
  let threshold: number;
  switch (grain) {
    case 'work':
    case 'release':
      threshold = 5;
      break;
    case 'episode':
    case 'character':
      threshold = 10;
      break;
    default:
      throw new TypeError('Unknown rating question grain');
  }
  if ((figure?.count ?? 0) >= threshold) return 'ready';
  return pending ? 'updating' : 'insufficient_data';
}

/** Read the standard scale and Global figures in the caller's snapshot. */
export async function readPublicFigureViews(
  client: Queryable,
  subjectIds: readonly string[],
): Promise<PublicFigureViews | null> {
  if (!Array.isArray(subjectIds) || subjectIds.length > 256)
    throw new TypeError('Public figure reads accept at most 256 subjects');
  const subjects = [...new Set(subjectIds)].map((subject_id) => {
    const route = routeOf(subject_id);
    if (route === null) throw new TypeError('Invalid subject figure address');
    return { partition_no: partitionOf(route), route, subject_id };
  });
  const result = new Map<string, Readonly<{ figure: PublicFigureView; revision: string }>>();
  if (subjects.length === 0) return result;
  const rows = await nativeSourceQuery(
    client,
    readViews,
    { subjects, question_id: STANDARD_QUESTION_ID, population_id: GLOBAL_CONTEXT.id },
    'compiled',
    'rating_public_figure_views_v1',
  );
  const [question] = rows;
  if (!question) return null;
  const bySubject = new Map(rows.map((row) => [row.subjectId, row]));
  for (const { subject_id } of subjects) {
    const row = bySubject.get(subject_id);
    const published = row?.revision != null && row.revision !== '0' ? row : undefined;
    const count = Number(published?.count ?? 0);
    if (!Number.isSafeInteger(count) || count < 0)
      throw new Error('Public rating figure count is outside the safe range');
    const state = publicFigureState({ count }, question.grain, row?.pending ?? false);
    result.set(subject_id, {
      revision: published?.revision ?? '0',
      figure: {
        questionId: question.questionId,
        populationId: GLOBAL_CONTEXT.id,
        scale: { min: question.minimumUnits, max: question.maximumUnits, displayStep: question.stepUnits },
        count,
        state,
        mean: state === 'ready' && published?.mean != null ? Number(published.mean) : null,
        score:
          state === 'ready' && published?.priorEpoch != null && published.score !== null
            ? Number(published.score)
            : null,
      },
    });
  }
  return result;
}

/** Read one independent figure observation. The single native statement owns its snapshot. */
export async function observePublicFigureViews(
  pool: Pool,
  subjectIds: readonly string[],
  deadline: number,
): Promise<PublicFigureViews | null> {
  remaining(deadline);
  if (Array.isArray(subjectIds) && subjectIds.length === 0) return new Map();
  return withSourceRatingReadConnection(pool, deadline, (client) => readPublicFigureViews(client, subjectIds));
}

/** Only published Global data and its pending mark enter the consumer snapshot. */
export async function readSubjectPublicFigure(pool: Pool, subjectId: string, deadline: number) {
  if (routeOf(subjectId) === null) throw new TypeError('Invalid subject figure address');
  const views = await observePublicFigureViews(pool, [subjectId], deadline);
  return views?.get(subjectId) ?? null;
}
