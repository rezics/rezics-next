import { t } from 'elysia';
import type { Pool } from 'pg';
import type { Static } from 'typebox';
import { remaining } from '../access/deadline.ts';
import { GLOBAL_CONTEXT_RESOURCE as GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { publicFigureState, type Queryable } from './public-figure.ts';
import readViews from './public-figure-views.sql';
import { withSourceRatingReadConnection } from './source-rating-read-connection.ts';
import { STANDARD_QUESTION_ID } from './standard-question.ts';

const closed = { additionalProperties: false } as const;
const nullableDisplayNumber = t.Union([t.Number({ minimum: 0, maximum: 10 }), t.Null()]);

/** Shared subject-page and search-hit transport; units metadata belongs to the question. */
export const PublicFigureSchema = t.Object(
  {
    questionId: t.String({ format: 'uuid' }),
    populationId: t.String({ format: 'uuid' }),
    scale: t.Object({ min: t.Integer(), max: t.Integer(), displayStep: t.Integer({ minimum: 1 }) }, closed),
    count: t.Integer({ minimum: 0 }),
    state: t.Union([t.Literal('ready'), t.Literal('insufficient_data'), t.Literal('updating')]),
    mean: nullableDisplayNumber,
    score: nullableDisplayNumber,
  },
  closed,
);

export type PublicFigureView = Static<typeof PublicFigureSchema>;

/** One statement observes the standard question and every requested Global figure on the same snapshot. */
export async function readPublicFigureViews(
  client: Queryable,
  subjectIds: readonly string[],
): Promise<ReadonlyMap<string, Readonly<{ figure: PublicFigureView; revision: string }>> | null> {
  if (!Array.isArray(subjectIds) || subjectIds.length > 256)
    throw new TypeError('Public figure reads accept at most 256 subjects');
  const subjects = [...new Set(subjectIds)].map((subject_id) => {
    const route = routeOf(subject_id);
    if (route === null) throw new TypeError('Invalid subject figure address');
    return { partition_no: partitionOf(route), route, subject_id };
  });
  const result = new Map<string, Readonly<{ figure: PublicFigureView; revision: string }>>();
  if (subjects.length === 0) return result;
  const rows = await readViews.run(client, {
    subjects,
    question_id: STANDARD_QUESTION_ID,
    population_id: GLOBAL_CONTEXT.id,
  });
  if (!rows.length) return null;
  const bySubject = new Map(rows.map((row) => [row.subjectId, row]));
  for (const { subject_id } of subjects) {
    const row = bySubject.get(subject_id);
    if (!row) throw new Error('Missing requested public figure key');
    if (
      row.grain === null ||
      row.minimumUnits === null ||
      row.maximumUnits === null ||
      row.stepUnits === null ||
      row.pending === null
    )
      throw new Error('Incomplete public figure question or publication state');
    const published = row.revision !== null && row.revision !== '0' ? row : undefined;
    const count = Number(published?.count ?? 0);
    if (!Number.isSafeInteger(count) || count < 0)
      throw new Error('Public rating figure count is outside the safe range');
    const state = publicFigureState({ count }, row.grain, row.pending);
    result.set(subject_id, {
      revision: published?.revision ?? '0',
      figure: {
        questionId: STANDARD_QUESTION_ID,
        populationId: GLOBAL_CONTEXT.id,
        scale: { min: row.minimumUnits, max: row.maximumUnits, displayStep: row.stepUnits },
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

/** Only published Global data and its pending mark enter the consumer snapshot. */
export async function readSubjectPublicFigure(pool: Pool, subjectId: string, deadline: number) {
  if (routeOf(subjectId) === null) throw new TypeError('Invalid subject figure address');
  remaining(deadline);
  return withSourceRatingReadConnection(pool, deadline, async (client) => {
    const views = await readPublicFigureViews(client as Queryable, [subjectId]);
    return views?.get(subjectId) ?? null;
  });
}
