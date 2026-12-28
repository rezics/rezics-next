import { getLocale } from '../paraglide/runtime.js';
import { followCountsSearch, type FollowCountTarget } from './follow-count-address';

export function privateFollowCountsHref(target: FollowCountTarget, locale = getLocale()): string | null {
  if (followCountsSearch(target).invalidContext) return null;
  const query = new URLSearchParams({ targetType: target.targetType, targetId: target.targetId });
  return `/${encodeURIComponent(locale)}/library/follow-counts?${query}`;
}
