import { createContentEditionBuyerFactReader } from './content-edition-buyer-fact.ts';
import { createContentPostBuyerFactReader } from './content-post-buyer-fact.ts';

/** Check the kernel's exact selection before Access entrusts either operation with a completion. */
export function isNativeContentPurchasePair(
  post: typeof createContentPostBuyerFactReader,
  edition: typeof createContentEditionBuyerFactReader,
): boolean {
  return post === createContentPostBuyerFactReader && edition === createContentEditionBuyerFactReader;
}
