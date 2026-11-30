import { readPublicPostPublication } from '../content/public-opening-publication.ts';
import type { ContentReadDependencies } from '../content/reads.ts';
import type { CloudEvent } from '../events/log.ts';
import { defaultAchievementNode } from './account-admission.ts';
import { findAchievementEvidenceResult, recordAchievementEvidence } from './award.ts';
import {
  createAchievementPostObservation,
  type AchievementFirstPostClaim,
  type AchievementFirstPostClaimInput,
  type AchievementPostPublicationLocator,
} from './post-observation.ts';

type ObservationContext = Readonly<{ deadline: number }>;
export type NativeAchievementFirstPostClaim = (
  input: AchievementFirstPostClaimInput,
  context: ObservationContext,
) => Promise<AchievementFirstPostClaim>;

/** Bind the exact retained Content read and the Achievement-owned durable result. */
export function createNativeAchievementPostObservation(
  content: ContentReadDependencies,
  readFirstPostClaim: NativeAchievementFirstPostClaim,
  node = defaultAchievementNode,
) {
  const observer = (context: ObservationContext) =>
    createAchievementPostObservation({
      readPublicPostPublication: (locator) => readPublicPostPublication(content, locator, context),
      readFirstPostClaim: (input) => readFirstPostClaim(input, context),
      findEvidence: (key) => findAchievementEvidenceResult(content.pool, key),
      recordEvidence: (evidence) =>
        recordAchievementEvidence(content.pool, evidence, { node, deadline: context.deadline }),
    });
  return {
    run(event: CloudEvent, context: ObservationContext) {
      return observer(context).run(event);
    },
    runPublication(locator: AchievementPostPublicationLocator, context: ObservationContext) {
      return observer(context).runPublication(locator);
    },
  };
}
