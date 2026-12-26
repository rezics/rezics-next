import type { ReadContext } from './model.ts';
import { ContentNotFoundError } from './read-errors.ts';
import { hostedTargetKey, validateHostedTarget } from './hosted-target.ts';
import { prepareHostedTargetMetadata } from './hosted-chapters-disclosure.ts';
import type { HostedChapterTarget, HostedDependencies, OrderedHostedPlacement } from './hosted-chapters-model.ts';

export type HostedChapterAttachmentObservation = Readonly<{
  target: HostedChapterTarget;
  authorId: string;
  licence: string;
}>;

/** Process each distinct exact target to completion before starting the next.
 * The returned values are source observations only: they are not a retained
 * eligibility or activation proof. */
export async function observeHostedChapterAttachments(
  deps: HostedDependencies,
  placements: readonly OrderedHostedPlacement[],
  context: ReadContext,
  catalogueId: string,
): Promise<readonly HostedChapterAttachmentObservation[]> {
  const targets = new Map<string, HostedChapterTarget>();
  for (const placement of placements) {
    if (placement.kind !== 'chapter') continue;
    const target = placement.target;
    if ('documentId' in target) validateHostedTarget(target, catalogueId);
    targets.set(hostedTargetKey(target), target);
  }
  const observations: HostedChapterAttachmentObservation[] = [];
  for (const target of targets.values()) {
    const observation = await prepareHostedTargetMetadata(deps, target, context);
    const metadata = await observation?.final();
    if (!metadata) throw new ContentNotFoundError();
    observations.push({ target, authorId: metadata.authorId, licence: metadata.licence });
  }
  return observations;
}

/** Validate an attachment's identity for existing write admission callers.
 * Neither this result nor a persisted observation selects bytes or grants access. */
export async function validateHostedChapterAttachments(
  deps: HostedDependencies,
  placements: readonly OrderedHostedPlacement[],
  context: ReadContext,
  catalogueId: string,
): Promise<void> {
  await observeHostedChapterAttachments(deps, placements, context, catalogueId);
}
