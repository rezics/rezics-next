import type { SellerViewData } from './native';
import { receiptDigest } from './trade-terms';

type Owned = Extract<SellerViewData['ownedItem'], { kind: 'ready' }>['item'];
export type ListingRelease =
  | { kind: 'current'; reserved: boolean; terms: string }
  | { kind: 'changed' | 'denied' | 'missing' | 'unavailable' };

/** Compare the same copy and any remaining reservation without returning new listing terms. */
export function listingReleaseDigest(item: Owned) {
  const listing = item.listing;
  return receiptDigest(
    JSON.stringify([
      item.itemId,
      item.itemName,
      item.generation,
      item.marketable,
      item.reserved,
      listing && [
        listing.listingId,
        listing.itemId,
        listing.itemName,
        listing.generation,
        listing.status,
        listing.revision,
        listing.assetId,
        listing.scale,
        listing.amount,
        listing.expiresAt,
      ],
    ]),
  );
}

export async function advanceListingRelease(item: Owned, status: ListingRelease): Promise<Owned | null> {
  if (status.kind !== 'current') return null;
  const expected = status.reserved ? item : { ...item, reserved: false, listing: null };
  return status.terms === (await listingReleaseDigest(expected)) ? expected : null;
}
