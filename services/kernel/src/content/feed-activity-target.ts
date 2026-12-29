import { routeOf } from '../route/contract.ts';

/** Follow backfill and fanout share these reasons. A Zone has no activity inventory. */
export type FeedActivityTarget = Readonly<{ type: 'subject' | 'collection' | 'realm' | 'realm_category'; id: string }>;

export function feedRoute(id: string): number {
  const route = routeOf(id);
  if (route === null) throw new TypeError('Invalid feed locator');
  return route;
}

export function feedPageLimit(limit = 128): number {
  if (!Number.isInteger(limit) || limit < 1 || limit > 128) throw new RangeError('Feed page limit must be 1..128');
  return limit;
}
