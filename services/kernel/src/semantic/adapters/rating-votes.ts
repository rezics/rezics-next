import type { RatingVoteSemantic } from '../../rating/index.ts';
import { readableSubjects, resolveSubject } from '../../library/subject-anchor.ts';
import { withRequestDeadline } from '../../request/deadline.ts';
import { globalReadEligibility, standardDefinitionEligibility } from '../eligibility.ts';
import { supportsDefinitionPoint } from '../../access/permission-point.ts';
import { withReadTransaction } from '../read.ts';
import { readIdentityMappings } from '../identity-adapters/read.ts';
import { readIdentityRatingReview } from '../identity-adapters/identity-epoch-read.ts';
import { createIdentityRatingCommitParticipant } from '../identity-rating-commit-participant.ts';
import { admitIdentityRatingEffect, readIdentityRatingEpochs } from '../identity-rating-admission.ts';

/** Native Semantic implementations for Rating's vote and counted-read application ports.
 * Construction is inert. Every operation retains the original Pool, actor and live executor transaction.
 * Disclosure uses the ordinary Subject reader, including both original and terminal authorization.
 */
export function createNativeRatingVoteSemantic(): RatingVoteSemantic {
  const native: RatingVoteSemantic = Object.freeze({
    snapshot: withReadTransaction,
    definitionsEligibility: () => globalReadEligibility('definitions:read'),
    standardDefinitions(access, actor, pool, check, accept) {
      const available = () => supportsDefinitionPoint(access, actor, pool, check);
      if (this !== native || !available()) return undefined;
      // The separate reader enters Access after validating metadata. Preserve
      // that boundary if the original bearer expires during the shared read.
      return standardDefinitionEligibility((row) => accept(row) && available());
    },
    mappings: (pool, ids, deadline) => withRequestDeadline(deadline, () => readIdentityMappings(pool, ids)),
    readable: (context, actor, ids, deadline) =>
      withRequestDeadline(deadline, () => readableSubjects(context, actor, ids)),
    resolve: (context, actor, id, deadline) =>
      resolveSubject(context, actor, id, undefined, { pool: context.pool, deadline }),
    epochs: readIdentityRatingEpochs,
    review: readIdentityRatingReview,
    createCommitParticipant: createIdentityRatingCommitParticipant,
    admit: admitIdentityRatingEffect,
  });
  return native;
}
