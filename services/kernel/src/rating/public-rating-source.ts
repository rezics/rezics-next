import { memoizedValue } from '../memoized.ts';
import type { Pool } from 'pg';
import { defineQuery } from 'reylo';
import { GLOBAL_CONTEXT_RESOURCE as GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import { discardConnection, withConnection } from '../database/pool.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type {
  PublicRatingEpoch,
  PublicRatingFigure,
  PublicRatingSnapshot,
  PublicRatingSource,
} from '../search/rating-source.ts';
import { readPublicFigures, readRoutedPublicFigures } from './public-figure.ts';
import readPublicRatingEpochSql from './public-rating-source-epoch.sql';
import { STANDARD_QUESTION_ID } from './standard-question.ts';

const MAX_SUBJECTS = 256;

function readPublicRatingEpoch() {
  return memoizedValue(readPublicRatingEpoch, () =>
    defineQuery<
      (typeof readPublicRatingEpochSql)['~reylo']['input'],
      (typeof readPublicRatingEpochSql)['~reylo']['element'],
      typeof readPublicRatingEpochSql.cardinality,
      'postgres'
    >({
      dialect: readPublicRatingEpochSql.dialect,
      sql: readPublicRatingEpochSql.raw,
      params: readPublicRatingEpochSql.params,
      cardinality: readPublicRatingEpochSql.cardinality,
    }),
  );
}

type PriorEpochRow = { priorEpoch: number | null };

function validateRead(partition: number, subjectIds: readonly string[]): void {
  if (!Number.isSafeInteger(partition) || partition < 0 || partition > 4095)
    throw new RangeError('Public rating source partition must be an integer from 0 through 4095');
  if (!Array.isArray(subjectIds) || subjectIds.length > MAX_SUBJECTS)
    throw new RangeError('Public rating source reads accept at most 256 subjects');

  for (const subjectId of subjectIds) {
    const route = routeOf(subjectId);
    if (route === null || partitionOf(route) !== partition)
      throw new RangeError('Every public rating subject must be anchored to the requested partition');
  }
}

function toPublicFigure(figure: Awaited<ReturnType<typeof readPublicFigures>>[number]): PublicRatingFigure {
  if (figure.count < 1 || figure.asOf === null) throw new Error('Invalid current public rating figure');
  return {
    questionId: figure.questionId,
    populationId: figure.populationId,
    subjectId: figure.subjectId,
    count: figure.count,
    mean: figure.mean,
    score: figure.score,
    priorEpoch: figure.priorEpoch,
    revision: figure.revision,
    asOf: figure.asOf,
  };
}

export async function readNativeSearchPublicRating(client: Pick<Pool, 'query'>, partition: number, subject: string) {
  const [figure] = await readPublicFigures(client, {
    partition,
    questionId: STANDARD_QUESTION_ID,
    populationId: GLOBAL_CONTEXT.id,
    subjectIds: [subject],
  });
  return figure?.count ? toPublicFigure(figure) : undefined;
}

/** Native Book opening over a routed holder. Any published or pending
 * figure keeps the full owner read. Operands are trusted SQL expressions. */
export function bookIndexRatingAbsenceSql(route: string, subject: string) {
  return `(SELECT 1 FROM rating.public_figure f
     WHERE (f.partition_no,f.route,f.question_id,f.population_id,f.subject_id)=
       (${route}/16,${route},'${STANDARD_QUESTION_ID}'::uuid,'${GLOBAL_CONTEXT.id}'::uuid,${subject})
     LIMIT 1) IS NULL`;
}

/** Resolve the same released figures with one keyset in the co-located owner snapshot. */
export async function readBookIndexCohortPublicRatings(client: Pick<Pool, 'query'>, subjectIds: readonly string[]) {
  const figures = await readRoutedPublicFigures(client, {
    questionId: STANDARD_QUESTION_ID,
    populationId: GLOBAL_CONTEXT.id,
    subjectIds,
  });
  return new Map(
    figures.filter(({ count }) => count !== 0).map((figure) => [figure.subjectId, toPublicFigure(figure)]),
  );
}

async function readPartitionPosition(client: Pick<Pool, 'query'>, partition: number): Promise<bigint> {
  const partitionResult = await client.query<{ position: string }>(
    'SELECT "position"::text AS position FROM core.partition WHERE partition_no = $1',
    [partition],
  );
  const partitionRow = partitionResult.rows[0];
  if (!partitionRow) throw new Error('Rating source partition position is unavailable');
  return BigInt(partitionRow.position);
}

async function readSnapshot(
  client: Pick<Pool, 'query'>,
  partition: number,
  subjectIds: readonly string[],
  observedPosition?: bigint,
) {
  const position = observedPosition ?? (await readPartitionPosition(client, partition));
  const current = await readPublicFigures(client, {
    partition,
    questionId: STANDARD_QUESTION_ID,
    populationId: GLOBAL_CONTEXT.id,
    subjectIds,
  });
  const figures = new Map<string, PublicRatingFigure>();
  for (const figure of current) {
    if (figure.count === 0) continue;
    const publicFigure = toPublicFigure(figure);
    figures.set(publicFigure.subjectId, publicFigure);
  }
  return { partition, position, figures };
}

/** Read the Rating owner's figures in the live transaction that observed this partition position. */
export function readPublicRatingSnapshotInTransaction(
  client: Pick<Pool, 'query'>,
  partition: number,
  subjectIds: readonly string[],
  observation?: Readonly<{ partition: number; position: bigint }>,
): Promise<PublicRatingSnapshot> {
  validateRead(partition, subjectIds);
  const position =
    observation?.partition === partition && typeof observation.position === 'bigint' && observation.position >= 0n
      ? observation.position
      : undefined;
  return readSnapshot(client, partition, subjectIds, position);
}

/** Compose the search rating source from current public figures for the standard question and Global population. */
export function createPublicRatingSource(pool: Pool): PublicRatingSource {
  return {
    async read(partition: number, subjectIds: readonly string[]): Promise<PublicRatingSnapshot> {
      validateRead(partition, subjectIds);
      return withConnection(pool, async (client) => {
        await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        try {
          const snapshot = await readSnapshot(client, partition, subjectIds);
          await client.query('COMMIT');
          return snapshot;
        } catch (error) {
          try {
            await client.query('ROLLBACK');
          } catch (rollbackError) {
            discardConnection(
              client,
              rollbackError instanceof Error ? rollbackError : new Error(String(rollbackError)),
            );
          }
          throw error;
        }
      });
    },

    async epoch(): Promise<PublicRatingEpoch> {
      return withConnection(pool, async (client) => {
        const row = (await readPublicRatingEpoch().run(client, {
          route: routeOf(GLOBAL_CONTEXT.id)!,
          question_id: STANDARD_QUESTION_ID,
          population_id: GLOBAL_CONTEXT.id,
        })) as PriorEpochRow | undefined;
        const priorEpoch = row?.priorEpoch ?? null;
        if (priorEpoch !== null && (!Number.isSafeInteger(priorEpoch) || priorEpoch < 1))
          throw new Error('Rating prior epoch is outside the safe range');
        return { questionId: STANDARD_QUESTION_ID, populationId: GLOBAL_CONTEXT.id, priorEpoch };
      });
    },
  };
}
