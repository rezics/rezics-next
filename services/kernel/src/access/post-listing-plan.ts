import type { AuthoritativeTime } from '../command/command.ts';

// A direct listing owns a fresh T for one pass. This transport hint carries
// no fact, never extends T and expires before the resource snapshot opens.
const listingPlans = new WeakSet<AuthoritativeTime>();

export async function withPostListingBuyerPlan<T>(time: AuthoritativeTime, read: () => Promise<T>): Promise<T> {
  if (listingPlans.has(time)) return read();
  listingPlans.add(time);
  try {
    return await read();
  } finally {
    listingPlans.delete(time);
  }
}

export function usesPostListingBuyerPlan(time: AuthoritativeTime): boolean {
  return listingPlans.has(time);
}
