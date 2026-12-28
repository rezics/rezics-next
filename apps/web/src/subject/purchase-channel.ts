import { catalogueDestinationUrl } from '@rezics/definitions/contract';
import type { MouseEventHandler } from 'react';

export type PurchaseChannel = Readonly<{
  platform: string;
  url: string;
  itemId?: string;
  market?: string;
  language?: string;
  listing?: {
    path?: string | undefined;
    ordinal?: number | undefined;
    sources: readonly string[];
    navigate: MouseEventHandler<HTMLAnchorElement>;
  };
}>;

export const purchaseDestination = catalogueDestinationUrl;

/** A structured listing supplies its own label even when the same URL also has a standalone citation. */
export function purchaseChannels(channels: readonly PurchaseChannel[] = [], stores: readonly PurchaseChannel[] = []) {
  if (!stores.length) return channels;
  const combined = [...channels];
  for (const store of stores) {
    const matching = combined.findIndex((channel) => channel.url === store.url);
    if (matching < 0) {
      combined.push(store);
      continue;
    }
    const previous = combined[matching]!;
    if (store.listing) {
      const sources = new Set([...(previous.listing?.sources ?? []), ...store.listing.sources]);
      combined[matching] = { ...previous, listing: { ...store.listing, sources: [...sources] } };
    }
  }
  return combined;
}
