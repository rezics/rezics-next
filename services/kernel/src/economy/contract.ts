export function isEconomyBookId(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/.test(value);
}

export type EconomyAsset = Readonly<{
  id: string;
  scale: number;
  transferable: boolean;
}>;

export type AssetProgram = EconomyAsset &
  Readonly<{
    programId: string;
    version: string;
    issuanceSource: string;
    supplyCap: string;
    redeemable: boolean;
    expiresAt: string | null;
  }>;

/** A native expiry key that preserves the database timestamp's full precision. */
export type ExpiredAssetProgram = Readonly<{ assetId: string; expiresAt: string }>;

export type WalletBalance = Readonly<{
  asset: EconomyAsset;
  posted: string;
  held: string;
  restricted: string;
  pending: string;
  available: string;
}>;

export type WalletBalancePage = Readonly<{ balances: WalletBalance[]; next: string | null }>;
export const WALLET_BALANCE_PAGE_LIMIT = 100;

export type InventoryItem = Readonly<{
  transfers?: { generation: string; received: boolean; decidedAt: string }[];
  itemId: string;
  definitionId: string;
  generation: string;
  marketable: boolean;
  reserved: boolean;
  listingId: string | null;
  release: { packageId: string; releaseId: string } | null;
}>;
export type InventoryItemPage = Readonly<{ items: InventoryItem[]; next: string | null }>;
export type EconomyPageRequest = Readonly<{ accountId: string; after?: string; limit: number }>;
type InventoryRequest = EconomyPageRequest & Readonly<{ deadline: number }>;

export interface EconomyInventoryPort {
  readonly bookId: string;
  readonly itemHomeId?: string;
  listItems(input: InventoryRequest & { itemId?: string }): Promise<EconomyResult<InventoryItemPage>>;
  listBalances(input: InventoryRequest): Promise<EconomyResult<WalletBalancePage>>;
}

export type WalletEntry = Readonly<{
  position: string;
  operationId: string;
  transactionId?: string;
  relatedOperationId?: string;
  kind:
    | 'issue'
    | 'transfer'
    | 'reserve'
    | 'capture'
    | 'release'
    | 'expire'
    | 'deposit'
    | 'withdrawal'
    | 'withdrawal_return'
    | 'chargeback'
    | 'withdrawal_refusal'
    | 'redeem'
    | 'credit_expiry';
  postedDelta: string;
  heldDelta: string;
  recordedAt: string;
}>;

export type WalletStatement = Readonly<{
  entries: readonly WalletEntry[];
  next: string | null;
}>;

export type EconomyFailure =
  | 'asset_missing'
  | 'operation_conflict'
  | 'insufficient_funds'
  | 'asset_not_transferable'
  | 'hold_missing'
  | 'hold_closed'
  | 'allocation_missing'
  | 'allocation_closed'
  | 'invalid_amount'
  | 'invalid_operation'
  | 'program_ineligible'
  | 'program_expired'
  | 'program_supply_exceeded'
  | 'unavailable';

export type EconomyResult<T> = Readonly<{ kind: 'ok'; value: T }> | Readonly<{ kind: EconomyFailure }>;
export type EconomyReceipt = Readonly<{ operationId: string }>;
export type WalletTransferReceipt = EconomyReceipt & Readonly<{ transactionId: string }>;

type WalletKey = Readonly<{ accountId: string; assetId: string }>;
type WalletCommand = WalletKey & Readonly<{ operationId: string }>;
type WalletHold = WalletCommand & Readonly<{ holdId: string }>;

export type HoldAllocationPurpose = 'spot_fill' | 'market_trade' | 'withdrawal' | 'prediction_position' | 'inference';
export type HoldAllocationKey = WalletKey &
  Readonly<{ holdId: string; purpose: HoldAllocationPurpose; reference: string }>;
export type HoldAllocation = Readonly<{
  purpose: HoldAllocationPurpose;
  reference: string;
  amount: string;
  captured: string;
  status: 'protected' | 'captured' | 'released';
  recipientId: string | null;
  allocatedAt: string;
  resolvedAt: string | null;
}>;
type AllocationCommand = HoldAllocationKey & Pick<WalletCommand, 'operationId'>;

/** Settled quantities in the instrument’s native units. */
export type SpotTrade = Readonly<{
  price: string;
  lots: string;
  baseUnits: string;
  quoteUnits: string;
  settledAt: string;
}>;
export const SPOT_DEPTH_LEVEL_LIMIT = 5;
/** Outstanding lots across all resting orders at one native price. */
export type SpotDepthLevel = Readonly<{ price: string; remainingLots: string }>;
export type SpotQuote = Readonly<{
  revision: string;
  bestBid: string | null;
  bestAsk: string | null;
  bids: SpotDepthLevel[];
  asks: SpotDepthLevel[];
  latestTrade: SpotTrade | null;
}>;

/** Native keyset position with sub-millisecond precision. */
export type SpotTradePosition = readonly [settledAt: string, fillId: string];
export type SpotTradePage = Readonly<{ trades: SpotTrade[]; after: SpotTradePosition | null }>;

export type SpotOrderFill = Readonly<
  Omit<SpotTrade, 'settledAt'> & { quoteFeeUnits: string } & (
      | { status: 'pending' }
      | { status: 'settled'; settledAt: string; statementOperations: Readonly<{ base: string; quote: string }> }
    )
>;
// Internal only. The owner route binds the complete page to its immutable fills
// and removes every native ID before returning the ordinary buyer or seller view.
export type SpotOrderFillsPage = Readonly<{
  fills: (SpotOrderFill & Readonly<{ fillId: string }>)[];
  after: string | null;
}>;

export type SpotDiscoveryPage<T> = Readonly<{ entries: T[]; after: string | null }>;

export const SPOT_DISCOVERY_PAGE_LIMIT = 100;
export const SPOT_TRADE_PAGE_LIMIT = 100;
export const SPOT_ORDER_FILL_PAGE_LIMIT = 100;

export function isSpotInstrumentId(value: string): boolean {
  return /^[a-zA-Z0-9_-]{1,64}$/.test(value);
}

export function isSpotOrderSequence(value: string): boolean {
  return /^[1-9][0-9]{0,18}$/.test(value) && BigInt(value) <= (1n << 63n) - 1n;
}

export function isSpotFillId(value: string): boolean {
  return /^[a-zA-Z0-9_/-]{1,255}$/.test(value);
}

export function isSpotTradePosition(after: readonly unknown[]): after is SpotTradePosition {
  const [settledAt, fillId] = after;
  return (
    after.length === 2 &&
    typeof settledAt === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(settledAt) &&
    Number.isFinite(Date.parse(settledAt)) &&
    typeof fillId === 'string' &&
    isSpotFillId(fillId)
  );
}

/** Trusted terms captured by the instrument owner for one same-book fill. */
export type SpotFillSettlement = Readonly<{
  fillId: string;
  instrumentId: string;
  policyVersion: string;
  buyerId: string;
  sellerId: string;
  buyerHoldId: string;
  sellerHoldId: string;
  baseAssetId: string;
  quoteAssetId: string;
  baseUnits: string;
  quoteUnits: string;
  buyerFeeUnits: string;
  sellerFeeUnits: string;
  feeAccountId: string;
}>;

export interface EconomyWalletPort {
  listBalances(input: EconomyPageRequest): Promise<EconomyResult<WalletBalancePage>>;
  readBalance(input: WalletKey): Promise<EconomyResult<WalletBalance>>;
  readStatement(
    input: WalletKey & Readonly<{ before?: string; limit: number }>,
  ): Promise<EconomyResult<WalletStatement>>;
  readStatementEntry(
    input: WalletKey & Readonly<{ transactionId: string }>,
  ): Promise<EconomyResult<WalletEntry | null>>;
  transfer(
    input: WalletCommand & Readonly<{ recipientId: string; amount: string }>,
  ): Promise<EconomyResult<WalletTransferReceipt>>;
}

/** Trusted owner operations. HTTP entry points use EconomyWalletPort. */
export interface EconomyLedger extends EconomyWalletPort {
  provisionAsset(input: EconomyAsset & { readonly inventory?: boolean }): Promise<EconomyResult<EconomyAsset>>;
  listInventoryBalances(input: EconomyPageRequest): Promise<EconomyResult<WalletBalancePage>>;
  issue(input: WalletCommand & Readonly<{ amount: string }>): Promise<EconomyResult<EconomyReceipt>>;
  provisionAssetProgram(input: AssetProgram): Promise<EconomyResult<AssetProgram>>;
  enrollAssetProgramRecipient(input: WalletKey & Readonly<{ issuanceSource: string }>): Promise<EconomyResult<null>>;
  issueProgramUnits(
    input: WalletKey &
      Readonly<{
        issuanceSource: string;
        sourceReference: string;
        amount: string;
        sourceWitness?: string;
      }>,
  ): Promise<EconomyResult<EconomyReceipt>>;
  redeemProgramUnits(
    input: WalletKey & Readonly<{ amount: string; redemptionReference: string }>,
  ): Promise<EconomyResult<EconomyReceipt>>;
  nextExpiredAssetProgram(after?: ExpiredAssetProgram): Promise<EconomyResult<ExpiredAssetProgram | null>>;
  retireExpiredAssetProgram(assetId: string): Promise<EconomyResult<boolean>>;
  expireProgramCredits(input: WalletKey): Promise<EconomyResult<EconomyReceipt>>;
  listExpiredProgramCredits(
    input: Readonly<{ assetId: string; limit: number; after?: string }>,
  ): Promise<EconomyResult<Readonly<{ accounts: readonly string[]; next: string | null }>>>;
  reserve(input: WalletHold & Readonly<{ amount: string; expiresAt: string }>): Promise<EconomyResult<EconomyReceipt>>;
  capture(
    input: WalletHold & Readonly<{ recipientId: string; amount: string; final: boolean }>,
  ): Promise<EconomyResult<EconomyReceipt>>;
  release(input: WalletHold): Promise<EconomyResult<EconomyReceipt>>;
  expire(input: WalletHold): Promise<EconomyResult<EconomyReceipt>>;
  releaseAmount(input: WalletHold & Readonly<{ amount: string }>): Promise<EconomyResult<EconomyReceipt>>;
  allocate(input: AllocationCommand & Readonly<{ amount: string }>): Promise<EconomyResult<EconomyReceipt>>;
  readAllocation(input: HoldAllocationKey): Promise<EconomyResult<HoldAllocation>>;
  /** Inference may settle below the protected amount. A final capture releases the difference. */
  captureAllocation(
    input: AllocationCommand & Readonly<{ recipientId: string; amount?: string }>,
  ): Promise<EconomyResult<EconomyReceipt>>;
  releaseAllocation(input: AllocationCommand): Promise<EconomyResult<EconomyReceipt>>;
  settleSpotFill(input: SpotFillSettlement): Promise<EconomyResult<EconomyReceipt>>;
}
