import { ratingTargetGrain } from '@rezics/definitions/rating-target';
import type { WorkRatingVisit } from './work-rating-sources';
import { showcaseWorkKind } from './showcase-work/model';

/** A work question never takes the identity of an edition or episode. */
export function workQuestionTarget(type: string | undefined, types: readonly string[] = []) {
  return !!workQuestionDomain(type, types);
}

export function workQuestionDomain(
  type: string | undefined,
  types: readonly string[] = [],
): WorkRatingVisit['domain'] | undefined {
  if (
    ratingTargetGrain(type) !== 'work' ||
    types.some((value) => value === 'bf:Instance' || value === 'schema:Episode')
  )
    return;
  if (type === 'rezics:CreativeAsset') return 'asset';
  const kind = showcaseWorkKind(type, types);
  if (kind === 'visual-novel') return 'game';
  if (kind === 'book' || kind === 'screen' || kind === 'game') return kind;
}
