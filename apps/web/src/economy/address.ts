export type WalletSearch = {
  shopSubject?: string;
  shopOffer?: string;
  shopStamp?: string;
  shopOrder?: string;
  usage?: string;
  asset?: string;
  after?: string;
  before?: string;
  operation?: string;
  transaction?: string;
  intent?: string;
};
export type MarketSearch = {
  panel?: 'items' | 'prediction' | 'auctions';
  prediction?: string;
  instrument?: string;
  order?: string;
  instruments?: string;
  orders?: string;
  fills?: string;
  trades?: string;
  listings?: string;
  receipts?: string;
  receipt?: string;
  item?: string;
  copies?: string;
  assets?: string;
  cancelledListing?: string;
  auction?: string;
  auctionOffers?: string;
  auctionReceipts?: string;
};
export type InventorySearch = { item?: string; items?: string; balances?: string };
export type EconomyDestination =
  | { kind: 'giveaways'; search: GiveawaySearch }
  | { kind: 'inventory'; search: InventorySearch }
  | { kind: 'wallet'; search: WalletSearch }
  | { kind: 'market'; search: MarketSearch };

const nativeId = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
const transactionId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const subjectId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function isShopSubject(value: unknown): value is string {
  return typeof value === 'string' && subjectId.test(value);
}
const marketId = /^[a-f0-9]{64}$/;
const spotId = /^[A-Za-z0-9_-]{1,64}$/;
const positiveInteger = /^[1-9][0-9]{0,18}$/;
const maximumUnits = (1n << 63n) - 1n;

export function isPositiveUnits(value: unknown): value is string {
  return typeof value === 'string' && positiveInteger.test(value) && BigInt(value) <= maximumUnits;
}

export function isAuctionClose(value: unknown): value is string {
  return isPositiveUnits(value) && BigInt(value) <= 253402300799999n;
}

export function isSpotId(value: unknown): value is string {
  return typeof value === 'string' && spotId.test(value);
}

export function isMarketId(value: unknown): value is string {
  return typeof value === 'string' && marketId.test(value);
}

export function isWalletTransactionId(value: unknown): value is string {
  return typeof value === 'string' && transactionId.test(value);
}

export function isWalletRecipientHandle(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(value);
}

export function isNativeEconomyId(value: unknown): value is string {
  return typeof value === 'string' && nativeId.test(value);
}

export function isPredictionMarketId(value: unknown): value is string {
  return isNativeEconomyId(value);
}

function cursor(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 4096;
}

export function inventorySearch({ items, balances, item }: Record<string, unknown>): InventorySearch {
  return {
    ...(isNativeEconomyId(item) ? { item } : cursor(items) ? { items } : {}),
    ...(cursor(balances) ? { balances } : {}),
  };
}

export function walletSearch(value: Record<string, unknown>): WalletSearch {
  const { asset, after, before, operation, transaction, intent, shopSubject, shopOffer, shopStamp } = value;
  const walletAsset = isNativeEconomyId(asset) ? asset : undefined;
  return {
    ...(cursor(value.usage) ? { usage: value.usage } : {}),
    ...(isShopSubject(value.shopOrder)
      ? { shopOrder: value.shopOrder }
      : isShopSubject(shopSubject)
        ? { shopSubject }
        : {}),
    ...(!isShopSubject(value.shopOrder) &&
    isShopSubject(shopSubject) &&
    typeof shopOffer === 'string' &&
    /^[a-z0-9][a-z0-9._-]{0,63}$/.test(shopOffer) &&
    isMarketId(shopStamp)
      ? { shopOffer, shopStamp }
      : {}),
    ...(walletAsset ? { asset: walletAsset } : {}),
    ...(isNativeEconomyId(after) ? { after } : {}),
    ...(isPositiveUnits(before) ? { before } : {}),
    ...(typeof operation === 'string' && operation.length <= 255 && operation ? { operation } : {}),
    ...(walletAsset && isWalletTransactionId(transaction) ? { transaction } : {}),
    ...(isMarketId(intent) ? { intent } : {}),
  };
}

export function marketSearch(value: Record<string, unknown>): MarketSearch {
  const { panel, instrument, order } = value;
  if (panel === 'prediction')
    return {
      panel,
      ...(isPredictionMarketId(value.prediction) ? { prediction: value.prediction } : {}),
    };
  if (panel === 'auctions')
    return {
      panel,
      ...(isMarketId(value.auction) ? { auction: value.auction } : {}),
      ...(cursor(value.copies) ? { copies: value.copies } : {}),
      ...(isNativeEconomyId(value.item) ? { item: value.item } : {}),
      ...(typeof value.auctionOffers === 'string' && cursor(value.auctionOffers)
        ? { auctionOffers: value.auctionOffers }
        : {}),
      ...(typeof value.auctionReceipts === 'string' && cursor(value.auctionReceipts)
        ? { auctionReceipts: value.auctionReceipts }
        : {}),
    };
  const search: MarketSearch = panel === 'items' ? { panel } : {};
  if (isSpotId(instrument)) search.instrument = instrument;
  if (search.instrument && isSpotId(order)) search.order = order;
  if (panel === 'items') {
    if (cursor(value.copies)) search.copies = value.copies;
    if (isMarketId(value.receipt)) search.receipt = value.receipt;
    if (isNativeEconomyId(value.item)) {
      search.item = value.item;
      if (isNativeEconomyId(value.assets)) search.assets = value.assets;
      if (isMarketId(value.cancelledListing)) search.cancelledListing = value.cancelledListing;
    }
  }
  for (const name of ['instruments', 'orders', 'fills', 'trades', 'listings', 'receipts'] as const) {
    const position = value[name];
    if (typeof position === 'string' && cursor(position)) search[name] = position;
  }
  return search;
}

export function economyHref<T extends EconomyDestination>(locale: string, destination: T): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(destination.search).sort(([left], [right]) => left.localeCompare(right))) {
    if (value) params.set(key, value);
  }
  return `/${locale}/economy/${destination.kind}${params.size ? `?${params}` : ''}`;
}

export function walletStatementEntryHref(locale: string, asset: string, transaction: string, after?: string) {
  return (
    economyHref(locale, { kind: 'wallet', search: { asset, transaction, ...(after ? { after } : {}) } }) +
    '#wallet-statement'
  );
}

export const walletFundingSectionId = 'wallet-funding';

export function walletFundingHref(locale: string, search: WalletSearch, intent?: string) {
  const { intent: _previous, ...selection } = search;
  return (
    economyHref(locale, { kind: 'wallet', search: { ...selection, ...(intent ? { intent } : {}) } }) +
    `#${walletFundingSectionId}`
  );
}

export type MarketPage =
  | 'instruments'
  | 'orders'
  | 'fills'
  | 'trades'
  | 'copies'
  | 'assets'
  | 'listings'
  | 'receipts'
  | 'auctionOffers'
  | 'auctionReceipts';

/** Page only one list. A detail stays bound to its instrument or listing while other lists move. */
export function marketPages(search: MarketSearch, name: MarketPage, nextCursor: string | null) {
  const { [name]: current, ...first } = search;
  return {
    first: current ? { kind: 'market' as const, search: first } : undefined,
    next: nextCursor ? { kind: 'market' as const, search: { ...search, [name]: nextCursor } } : undefined,
  };
}

export function spotOrdersHref(locale: string, search: MarketSearch, instrument: string) {
  const { order: _order, fills: _fills, ...directory } = search;
  return economyHref(locale, { kind: 'market', search: { ...directory, instrument } }) + '#market-orders';
}

export type GiveawaySearch = { view?: 'host'; after?: string };
export function giveawaySearch({ view, after }: Record<string, unknown>): GiveawaySearch {
  return { ...(view === 'host' ? { view: 'host' as const } : {}), ...(isMarketId(after) ? { after } : {}) };
}
