import {
  isAuctionClose,
  isMarketId,
  isNativeEconomyId,
  isPositiveUnits,
  isPredictionMarketId,
  isSpotId,
  isWalletTransactionId,
  isWalletRecipientHandle,
} from './address';

type OrderSide = 'buy' | 'sell';

export type PlaceOrder = {
  kind: 'place';
  instrument: string;
  key: string;
  side: OrderSide;
  price: string;
  lots: string;
};
export type CancelOrder = { kind: 'cancel'; instrument: string; order: string };
// Keep only the reviewed display facts with tab-local recovery. readCommand strips
// these before dispatch so they can never substitute for the exact native operands.
export type ItemReview = { itemId: string; itemName: string; assetId: string; scale: number; amount: string };
type ReviewedItem = { review?: ItemReview | undefined };
export function itemReview(item: Omit<ItemReview, 'amount'>, amount: string): ItemReview {
  const { itemId, itemName, assetId, scale } = item;
  return { itemId, itemName, assetId, scale, amount };
}
export type BuyItem = ReviewedItem & { kind: 'buy-item'; listing: string; revision: string; key: string };
type ListItem = { kind: 'list-item'; item: string; generation: string; asset: string; amount: string; key: string };
type CancelListing = { kind: 'cancel-listing'; item: string; listing: string; revision: string; key: string };
export type ListAuction = {
  kind: 'list-auction';
  item: string;
  generation: string;
  asset: string;
  openingAmount: string;
  closesAt: string;
  feePolicyVersion: string;
  key: string;
};
type BidAuction = { kind: 'bid-auction'; auction: string; asset: string; amount: string; key: string };
type CancelAuction = { kind: 'cancel-auction'; auction: string; key: string };
type PlacePrediction = {
  kind: 'place-prediction';
  market: string;
  side: 'yes' | 'no';
  stake: string;
  expectedOpposingStake: string;
};
export type SellerCommand = ReviewedItem & (ListItem | CancelListing);
export type AuctionCommand = ReviewedItem & (ListAuction | BidAuction | CancelAuction);
export type WalletTransferCommand = {
  kind: 'transfer';
  asset: string;
  recipientId: string;
  recipientHandle?: string;
  amount: string;
  key: string;
};
export type FundingCommand = {
  kind: 'test-funding';
  assetId: string;
  direction: 'deposit' | 'withdrawal';
  amount: string;
  key: string;
};
type WalletCommand = WalletTransferCommand | FundingCommand;
type RetainedCommand = PlaceOrder | BuyItem | SellerCommand | AuctionCommand | WalletCommand;
export type EconomyCommand = RetainedCommand | CancelOrder | PlacePrediction;
export type CommandOutcome =
  | { kind: 'accepted'; id: string }
  | { kind: 'denied'; transferUnavailable?: true }
  | { kind: 'rejected' | 'conflict' | 'uncertain' };

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

function isCommandKey(value: unknown): value is string {
  return typeof value === 'string' && uuid.test(value);
}

function isRevision(value: unknown): value is string {
  return value === '0' || isPositiveUnits(value);
}

function readSellerCommand(value: object, kind: SellerCommand['kind']): SellerCommand | null {
  if (!('item' in value) || !isNativeEconomyId(value.item) || !('key' in value) || !isCommandKey(value.key))
    return null;
  const { item, key } = value;
  if (kind === 'cancel-listing') {
    return 'listing' in value && isMarketId(value.listing) && 'revision' in value && isRevision(value.revision)
      ? { kind, item, key, listing: value.listing, revision: value.revision }
      : null;
  }
  return 'asset' in value &&
    isNativeEconomyId(value.asset) &&
    'generation' in value &&
    isPositiveUnits(value.generation) &&
    'amount' in value &&
    isPositiveUnits(value.amount)
    ? { kind, item, key, asset: value.asset, generation: value.generation, amount: value.amount }
    : null;
}

function readWalletCommand(value: object, kind: WalletCommand['kind']): WalletCommand | null {
  if (!('amount' in value) || !isPositiveUnits(value.amount) || !('key' in value) || !isCommandKey(value.key))
    return null;
  const { amount, key } = value;
  if (kind === 'transfer') {
    return 'asset' in value &&
      isNativeEconomyId(value.asset) &&
      'recipientId' in value &&
      isWalletTransactionId(value.recipientId)
      ? { kind, asset: value.asset, recipientId: value.recipientId, amount, key }
      : null;
  }
  return 'assetId' in value &&
    isNativeEconomyId(value.assetId) &&
    'direction' in value &&
    (value.direction === 'deposit' || value.direction === 'withdrawal')
    ? { kind, assetId: value.assetId, direction: value.direction, amount, key }
    : null;
}

function readAuctionCommand(value: object, kind: AuctionCommand['kind']): AuctionCommand | null {
  if (!('key' in value) || !isCommandKey(value.key)) return null;
  const { key } = value;
  if (kind === 'list-auction') {
    if (
      !('item' in value) ||
      !isNativeEconomyId(value.item) ||
      !('generation' in value) ||
      !isPositiveUnits(value.generation) ||
      !('asset' in value) ||
      !isNativeEconomyId(value.asset) ||
      !('openingAmount' in value) ||
      !isPositiveUnits(value.openingAmount) ||
      !('closesAt' in value) ||
      !isAuctionClose(value.closesAt) ||
      !('feePolicyVersion' in value) ||
      !isPositiveUnits(value.feePolicyVersion)
    )
      return null;
    const { item, generation, asset, openingAmount, closesAt, feePolicyVersion } = value;
    return { kind, item, generation, asset, openingAmount, closesAt, feePolicyVersion, key };
  }
  if (!('auction' in value) || !isMarketId(value.auction)) return null;
  const { auction } = value;
  if (kind === 'cancel-auction') return { kind, auction, key };
  return 'asset' in value && isNativeEconomyId(value.asset) && 'amount' in value && isPositiveUnits(value.amount)
    ? { kind, auction, asset: value.asset, amount: value.amount, key }
    : null;
}

export function readCommand(value: unknown): EconomyCommand | null {
  if (!value || typeof value !== 'object' || !('kind' in value)) return null;
  if (value.kind === 'transfer' || value.kind === 'test-funding') return readWalletCommand(value, value.kind);
  if (value.kind === 'list-item' || value.kind === 'cancel-listing') return readSellerCommand(value, value.kind);
  if (value.kind === 'list-auction' || value.kind === 'bid-auction' || value.kind === 'cancel-auction')
    return readAuctionCommand(value, value.kind);
  if (
    value.kind === 'buy-item' &&
    'listing' in value &&
    isMarketId(value.listing) &&
    'revision' in value &&
    isRevision(value.revision) &&
    'key' in value &&
    isCommandKey(value.key)
  )
    return { kind: 'buy-item', listing: value.listing, revision: value.revision, key: value.key };
  if (
    value.kind === 'place-prediction' &&
    'market' in value &&
    isPredictionMarketId(value.market) &&
    'side' in value &&
    (value.side === 'yes' || value.side === 'no') &&
    'stake' in value &&
    isPositiveUnits(value.stake) &&
    'expectedOpposingStake' in value &&
    isPositiveUnits(value.expectedOpposingStake)
  )
    return {
      kind: 'place-prediction',
      market: value.market,
      side: value.side,
      stake: value.stake,
      expectedOpposingStake: value.expectedOpposingStake,
    };
  if (!('instrument' in value)) return null;
  if (!isSpotId(value.instrument)) return null;
  if (value.kind === 'cancel' && 'order' in value && isSpotId(value.order))
    return { kind: 'cancel', instrument: value.instrument, order: value.order };
  if (
    value.kind === 'place' &&
    'key' in value &&
    isCommandKey(value.key) &&
    'side' in value &&
    (value.side === 'buy' || value.side === 'sell') &&
    'price' in value &&
    isPositiveUnits(value.price) &&
    'lots' in value &&
    isPositiveUnits(value.lots)
  )
    return {
      kind: 'place',
      instrument: value.instrument,
      key: value.key,
      side: value.side,
      price: value.price,
      lots: value.lots,
    };
  return null;
}

/** Keep one exact unacknowledged command of each kind per viewer across tab reloads. */
export function pendingCommand<Kind extends RetainedCommand['kind']>(subject: string, kind: Kind, storage?: Storage) {
  type Command = Extract<RetainedCommand, { kind: Kind }>;
  const matches = (command: EconomyCommand | null): command is Command => command?.kind === kind;
  return retainedCommand<Command>(
    subject,
    kind,
    (value) => {
      const command = readCommand(value);
      if (!matches(command)) return null;
      if (value && typeof value === 'object') {
        if (command.kind === 'transfer' && 'recipientHandle' in value && isWalletRecipientHandle(value.recipientHandle))
          return { ...command, recipientHandle: value.recipientHandle };
        if ('review' in value && value.review && typeof value.review === 'object') {
          const row = value.review;
          if (
            'itemId' in row &&
            isNativeEconomyId(row.itemId) &&
            'itemName' in row &&
            typeof row.itemName === 'string' &&
            row.itemName.length <= 297 &&
            'assetId' in row &&
            isNativeEconomyId(row.assetId) &&
            'scale' in row &&
            typeof row.scale === 'number' &&
            Number.isInteger(row.scale) &&
            row.scale >= 0 &&
            row.scale <= 18 &&
            'amount' in row &&
            isPositiveUnits(row.amount) &&
            (!('item' in command) || row.itemId === command.item) &&
            (!('asset' in command) || row.assetId === command.asset) &&
            (!('amount' in command) || row.amount === command.amount) &&
            (!('openingAmount' in command) || row.amount === command.openingAmount)
          )
            return {
              ...command,
              review: itemReview(
                { itemId: row.itemId, itemName: row.itemName, assetId: row.assetId, scale: row.scale },
                row.amount,
              ),
            };
        }
      }
      return command;
    },
    storage,
  );
}

export function retainedCommand<Command extends { key: string }>(
  subject: string,
  kind: string,
  parse: (input: unknown) => Command | null,
  storage?: Storage,
) {
  const key = `rezics:economy:${kind}:${subject}`;
  return {
    read(): Command | null {
      try {
        const text = (storage ?? window.sessionStorage).getItem(key);
        if (!text) return null;
        return parse(JSON.parse(text));
      } catch {
        return null;
      }
    },
    retain(command: Command): boolean {
      try {
        (storage ?? window.sessionStorage).setItem(key, JSON.stringify(command));
        return true;
      } catch {
        return false;
      }
    },
    accept(command: Command) {
      try {
        if (this.read()?.key === command.key) (storage ?? window.sessionStorage).removeItem(key);
      } catch {
        // A retained retry continues to carry the original native identity.
      }
    },
  };
}
