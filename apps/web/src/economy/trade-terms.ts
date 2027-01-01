import type { ItemViewData } from './native';

type Trade = NonNullable<ItemViewData['selected']>;

export type TradeStatus =
  | { kind: 'current'; tradeId: string; terms: string; status: Trade['status'] }
  | { kind: 'changed' | 'denied' | 'missing' | 'unavailable' };
export function recordedTradeTerms(trade: Trade) {
  return JSON.stringify([
    trade.tradeId,
    trade.listingId,
    trade.itemId,
    trade.assetId,
    trade.scale,
    trade.amount,
    trade.fee,
    trade.sellerNet,
  ]);
}

/** Compare a private receipt without transporting its amounts again. */
export function tradeTermsDigest(trade: Trade) {
  return receiptDigest(recordedTradeTerms(trade));
}

export async function receiptDigest(terms: string) {
  const bytes = new TextEncoder().encode(terms);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
