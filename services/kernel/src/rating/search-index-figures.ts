import { GLOBAL_CONTEXT_RESOURCE as GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import readPublicFigures from './public-figures-read.sql';
import { STANDARD_QUESTION_ID } from './standard-question.ts';

/** The Book opening binds holders as h. Even a pending or empty figure requires the full read. */
export function bookIndexRatingAbsenceSql() {
  return `(SELECT 1 FROM rating.public_figure f
     WHERE (f.partition_no,f.route,f.question_id,f.population_id,f.subject_id)=
       (h.route/16,h.route,'${STANDARD_QUESTION_ID}'::uuid,'${GLOBAL_CONTEXT.id}'::uuid,h.id::uuid)
     LIMIT 1) IS NULL`;
}

/** Price the compiled statement dispatched by readNativeSearchPublicRating for one subject. */
export function nativeSearchPublicRatingCost() {
  return [readPublicFigures['~standard'].query.text, [1, 1, 1, 2048, 1]] as const;
}
