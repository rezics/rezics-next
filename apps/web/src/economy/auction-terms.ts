import type { AuctionViewData } from './native';
import { receiptDigest } from './trade-terms';

type Auction = NonNullable<AuctionViewData['selected']>;

/** A check may advance an existing receipt, never introduce a winning bid or new terms. */
export function recordedAuctionTerms(auction: Auction) {
  const { ownBid, settlement } = auction;
  return JSON.stringify([
    auction.auctionId,
    auction.isSeller,
    auction.itemId,
    auction.itemName,
    auction.generation,
    auction.closesAt,
    auction.assetId,
    auction.scale,
    auction.openingAmount,
    auction.feePolicyVersion,
    auction.feeBps,
    auction.feeAccountId,
    auction.canBid,
    ownBid && [ownBid.bidId, ownBid.amount, ownBid.feeAmount, ownBid.sellerAmount],
    settlement && [settlement.tradeId, settlement.amount, settlement.feeAmount, settlement.sellerAmount],
  ]);
}

export function auctionProgress(auction: Auction) {
  return {
    status: auction.status,
    canCancel: auction.canCancel,
    delivery: auction.settlement?.status ?? null,
    bid: auction.ownBid?.status ?? null,
    custody: auction.custodyReleaseStatus,
  };
}

export async function auctionStatusOf(auction: Auction) {
  return {
    kind: 'current' as const,
    auctionId: auction.auctionId,
    terms: await receiptDigest(recordedAuctionTerms(auction)),
    ...auctionProgress(auction),
  };
}

export type AuctionStatus =
  | Awaited<ReturnType<typeof auctionStatusOf>>
  | { kind: 'changed' | 'denied' | 'missing' | 'unavailable' };
