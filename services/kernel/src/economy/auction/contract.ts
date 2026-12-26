import type { PoolClient } from 'pg';
import type { EconomyFailure } from '../contract.ts';

export type AuctionQuery = Pick<PoolClient, 'query'>;

export type AuctionAdmission = (
  tx: AuctionQuery,
  parties: Readonly<{ accountId: string; recipientId?: string }>,
) => Promise<'allowed' | 'source_denied' | 'recipient_denied' | 'unavailable'>;

export type AuctionConfig = Readonly<{
  bookId: string;
  itemHomeId: string;
  assetIds: readonly string[];
  feeAccountId: string;
  feeBps: bigint;
  policyVersion: bigint;
  admit: AuctionAdmission;
}>;

export type AuctionFailure =
  | EconomyFailure
  | 'source_denied'
  | 'recipient_denied'
  | 'not_found'
  | 'invalid_request'
  | 'conflict';

export type AuctionResult<T> = Readonly<{ kind: 'ok'; value: T }> | Readonly<{ kind: AuctionFailure }>;
export type AuctionViewer = Readonly<{ accountId: string }>;
export type AuctionCommand = AuctionViewer & Readonly<{ operationId: string }>;
export type AuctionLocator = Readonly<{ auctionId: string }>;
export type AuctionCursor = readonly [closesAt: string, auctionId: string];
export type AuctionPageInput = AuctionViewer & Readonly<{ limit: number; after: AuctionCursor | null }>;

export type OpenAuctionInput = AuctionCommand &
  Readonly<{
    itemId: string;
    generation: string;
    assetId: string;
    openingAmount: string;
    closesAt: string;
    feePolicyVersion: string;
  }>;
export type PlaceAuctionBidInput = AuctionCommand & AuctionLocator & Readonly<{ assetId: string; amount: string }>;

export type AuctionFeeAmounts = Readonly<{ amount: string; feeAmount: string; sellerAmount: string }>;
export type AuctionBidReceipt = AuctionLocator & AuctionFeeAmounts & Readonly<{ bidId: string }>;
export type AuctionBidView = AuctionFeeAmounts &
  Readonly<{ bidId: string; status: 'accepted' | 'won' | 'lost' | 'refunded' }>;
export type AuctionSettlement = AuctionFeeAmounts &
  Readonly<{
    tradeId: string;
    status: 'preparing' | 'committing' | 'aborting' | 'completed' | 'aborted';
  }>;

export type AuctionStatus = 'open' | 'closing' | 'settling' | 'sold' | 'no_sale' | 'cancelled';
export type AuctionView = AuctionLocator &
  Readonly<{
    itemName: string;
    itemId: string;
    generation: string;
    closesAt: string;
    openingAmount: string;
    assetId: string;
    scale: number;
    feePolicyVersion: string;
    feeBps: string;
    feeAccountId: string;
    isSeller: boolean;
    canBid: boolean;
    canCancel: boolean;
    custodyReleaseStatus: 'pending' | 'released' | null;
    status: AuctionStatus;
    ownBid: AuctionBidView | null;
    settlement: AuctionSettlement | null;
  }>;

export type AuctionPage = Readonly<{ auctions: AuctionView[]; after: AuctionCursor | null }>;
export type AuctionOptions = Readonly<{
  assets: { assetId: string; scale: number }[];
  feePolicyVersion: string;
  feeBps: string;
  feeAccountId: string;
}>;
