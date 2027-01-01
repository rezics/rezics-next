import type { AuctionViewData } from './native';
import { auctionProgress, recordedAuctionTerms, type AuctionStatus } from './auction-terms';
import { useReceiptStatus } from './receipt-status';
import { advancesSettlement } from './trade-status';
import { receiptDigest } from './trade-terms';

type Auction = NonNullable<AuctionViewData['selected']>;
export type AuctionReader = (auctionId: string, signal: AbortSignal) => Promise<AuctionStatus>;
const once = [0];

function pending(auction: Auction) {
  if (auction.status === 'settling')
    return (
      (auction.isSeller || auction.ownBid?.status === 'won') &&
      !!auction.settlement &&
      ['preparing', 'committing', 'aborting'].includes(auction.settlement.status)
    );
  return (
    auction.isSeller &&
    (auction.status === 'cancelled' || auction.status === 'no_sale') &&
    auction.custodyReleaseStatus === 'pending'
  );
}

function advance(auction: Auction, next: ReturnType<typeof auctionProgress>): Auction | null {
  const { ownBid, settlement } = auction;
  if (next.canCancel) return null;
  if (auction.status === 'open') {
    // A refused seller cancellation can withdraw the obsolete action. Don't replace the offer.
    if (!auction.isSeller || !auction.canCancel || next.status !== 'open' || next.delivery || next.bid || next.custody)
      return null;
    return { ...auction, canCancel: false };
  }
  if (!pending(auction)) return null;
  if (auction.status !== 'settling') {
    if (
      auction.status !== next.status ||
      next.custody === null ||
      next.bid ||
      (settlement?.status ?? null) !== next.delivery
    )
      return null;
    return { ...auction, custodyReleaseStatus: next.custody };
  }
  if (!settlement || !next.delivery || !advancesSettlement(settlement.status, next.delivery)) return null;
  const aborted = next.delivery === 'aborted';
  if (next.status !== (aborted ? 'no_sale' : next.delivery === 'completed' ? 'sold' : 'settling')) return null;
  if (next.bid !== (ownBid ? (aborted ? 'refunded' : 'won') : null)) return null;
  if (!(auction.isSeller && aborted) && next.custody !== auction.custodyReleaseStatus) return null;
  return {
    ...auction,
    status: next.status,
    custodyReleaseStatus: next.custody,
    settlement: { ...settlement, status: next.delivery },
    ownBid: ownBid && next.bid ? { ...ownBid, status: next.bid } : null,
  };
}

export function useAuctionStatus(
  data: AuctionViewData,
  receipt: string | undefined,
  readAt: number | undefined,
  refusedCancel: boolean,
  read?: AuctionReader,
) {
  const selected = useReceiptStatus(
    data.selected,
    readAt,
    (auction) =>
      auction.auctionId === receipt &&
      (pending(auction) || (refusedCancel && auction.isSeller && auction.canCancel && auction.status === 'open')),
    read &&
      (async (auction, signal) => {
        const next = await read(auction.auctionId, signal);
        if (
          next.kind !== 'current' ||
          next.auctionId !== auction.auctionId ||
          next.terms !== (await receiptDigest(recordedAuctionTerms(auction)))
        )
          return null;
        return advance(auction, next);
      }),
    refusedCancel ? once : undefined,
  );
  if (!selected || selected === data.selected || selected.auctionId !== receipt) return data;
  const terms = recordedAuctionTerms(selected);
  const progress = auctionProgress(selected);
  const update = (row: Auction) =>
    row.auctionId === receipt && recordedAuctionTerms(row) === terms ? (advance(row, progress) ?? row) : row;
  return { ...data, selected, own: data.own && { ...data.own, auctions: data.own.auctions.map(update) } };
}
