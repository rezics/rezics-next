import type { StandardQueryV1 } from 'reylo';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { shiftSqlParameters, sqlParameter } from '../database/pg-parameters.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { STANDARD_QUESTION_ID } from '../rating/standard-question.ts';
import question from '../rating/realm-rank-standard-question.sql';
import { GLOBAL_CONTEXT_RESOURCE as global } from './contract/global-context.ts';
import active from './context-public-evidence.sql';

export type StandardQuestionValidator = (row: Awaited<ReturnType<typeof question.run>>) => boolean;
type Preparation = StandardQueryV1<undefined, Awaited<ReturnType<typeof active.run>>, 'postgres'> & { sql: string };

/** Both anchors are on route zero. Drive from Rating's home row so moved and
 * missing homes, absent definitions and unexpected provenance remain distinct
 * from an inactive Global Context. Access prepends its own clock sample. */
export function standardQuestionPreparation(accept: StandardQuestionValidator): Preparation | undefined {
  const route = routeOf(STANDARD_QUESTION_ID);
  if (route !== global.route) return undefined;
  const metadata = nativeQueryValues(question, { question_id: STANDARD_QUESTION_ID, partition_no: partitionOf(route) });
  const context = nativeQueryValues(active, { route, context_id: global.id });
  const current = shiftSqlParameters(active.sql.trim().replace(/;$/, ''), metadata.length, context.length);
  const sql = `SELECT CASE WHEN q.id = ${sqlParameter(question, 'question_id')}::uuid AND q."realmId" IS NULL
                 THEN (SELECT kind FROM (${current}) live) END AS kind, q.*
               FROM (${question.sql.trim().replace(/;$/, '')}) q`;
  return {
    sql,
    '~standard': {
      version: 1,
      vendor: 'rezics',
      query: {
        dialect: 'postgres',
        text: sql,
        encode: () => [...metadata, ...context],
        decode(rows) {
          const row = rows[0];
          const observed = question['~standard'].query.decode(row ? [row.slice(1)] : []);
          if (!accept(observed) || row?.[0] == null) return null;
          return active['~standard'].query.decode([[row[0]]]);
        },
      },
    },
  };
}
