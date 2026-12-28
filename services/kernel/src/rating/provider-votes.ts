import type { Actor } from '../request/access.ts';
import { createVoteCommands, prepareVoteTarget } from './votes.ts';

export type {
  PreparedPutVote,
  RatingQuestion,
  VoteCommandAdmission,
  VoteReview,
  VoteReviewCurrentVote,
} from './votes.ts';

type Dependencies = Pick<Parameters<typeof createVoteCommands>[0], 'pool' | 'access' | 'clock'>;

/** Keep preparation, receipt reconciliation and the write on one native command instance. */
export function createProviderVoteCommands(config: Dependencies) {
  const { preparePutVote, reconcilePutVote, putVoteOutcome, readOwnVote, readRatingQuestion, readVoteReview } =
    createVoteCommands(config);
  return { preparePutVote, reconcilePutVote, putVoteOutcome, readOwnVote, readRatingQuestion, readVoteReview };
}

/** AniList and Bangumi use the counted vote. MAL also reads the original slot. */
export type ReviewedVoteCommands = Omit<ReturnType<typeof createProviderVoteCommands>, 'readOwnVote'>;

/** Recheck native exposure before replay without handing the importer a resolved target. */
export async function requireProviderVoteTarget(
  config: Dependencies,
  actor: Actor,
  input: { questionId: string; targetId: string },
  deadline: number,
): Promise<void> {
  await prepareVoteTarget(config, actor, input, deadline);
}
