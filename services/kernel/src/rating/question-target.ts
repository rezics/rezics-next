import { ratingTargetGrain } from '@rezics/definitions/rating-target';
import type { CommandTransaction } from '../command/command.ts';
import { routeOf } from '../route/route.ts';
import readTarget from './question-target-read.sql';
import type { QuestionGrain } from './question-authoring.ts';
import { VoteInvalidError } from './own-votes-review.ts';

export function requireRatingTarget(grain: QuestionGrain, type: string, units: number | null) {
  if (units !== null && ratingTargetGrain(type) !== grain) throw new VoteInvalidError('targetId');
}

/** A repaired count is a new placement. A clear carries no score and can still displace an older answer. */
export async function canCountAt(tx: CommandTransaction, questionId: string, subjectId: string) {
  const row = await readTarget.run(tx, {
    route: routeOf(subjectId)!,
    subject_id: subjectId,
    question_id: questionId,
  });
  return !!row && ratingTargetGrain(row.type) === row.grain;
}
