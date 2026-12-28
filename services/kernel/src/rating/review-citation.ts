import type { CommandTransaction } from '../command/command.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { ratingQuestionHistogramIndex } from './question-scale.ts';
import questionScaleRead from './question-scale-read.sql';

/** Content owns citation visibility and verifies the author's vote before this scale check. */
export async function checkReviewCitationScale(
  tx: CommandTransaction,
  questionId: string,
  units: number,
): Promise<'valid' | 'unavailable' | 'outside'> {
  const questionRoute = routeOf(questionId)!;
  const scale = await questionScaleRead.run(await partitionReadClient(tx, partitionOf(questionRoute)), {
    question_id: questionId,
  });
  if (!scale) return 'unavailable';
  try {
    ratingQuestionHistogramIndex(scale, units);
  } catch {
    return 'outside';
  }
  return 'valid';
}
