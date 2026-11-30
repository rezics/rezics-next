import { readPublicPostPublication } from '../content/public-opening-publication.ts';
import type { ContentReadDependencies } from '../content/reads.ts';
import type { CloudEvent } from '../events/log.ts';
import { findAchievementEvidenceResult, recordAchievementEvidence } from './award.ts';
import { createAchievementPostObservation, type AchievementPostObservationPorts } from './post-observation.ts';

/** Bind the exact retained Content read and the Achievement-owned durable result. */
export function createNativeAchievementPostObservation(
  content: ContentReadDependencies,
  readFirstPostClaim: AchievementPostObservationPorts['readFirstPostClaim'],
) {
  return {
    run(event: CloudEvent, context: Readonly<{ deadline: number }>) {
      return createAchievementPostObservation({
        readPublicPostPublication: (locator) => readPublicPostPublication(content, locator, context),
        readFirstPostClaim,
        findEvidence: (key) => findAchievementEvidenceResult(content.pool, key),
        recordEvidence: (evidence) => recordAchievementEvidence(content.pool, evidence),
      }).run(event);
    },
  };
}
