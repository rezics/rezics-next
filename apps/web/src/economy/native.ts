import { bookGiveawayAccess, type BookGiveawayPage, type KernelClient } from '@rezics/client';
import type { GiveawayAdmission } from './giveaways/request';
import { isPlatformClosedError } from '../kernel/platform-closed';
import {
  isMarketId,
  isWalletTransactionId,
  type EconomyDestination,
  type InventorySearch,
  type MarketSearch,
  type WalletSearch,
} from './address';
import { auctionStatusOf, type AuctionStatus } from './auction-terms';
import { listingReleaseDigest, type ListingRelease } from './listing-release';
import { tradeTermsDigest, type TradeStatus } from './trade-terms';
import type { ShopAdmission } from './asset-shop';
import type { CommandOutcome, EconomyCommand } from './commands';

const limit = 12;
const fetch = { cache: 'no-store', redirect: 'manual' } as const;

export type EconomyAdmission = {
  giveaways?: GiveawayAdmission;
  inventory?: { items: boolean; balances: boolean };
  wallet: boolean;
  inferenceHistory?: boolean;
  shop?: ShopAdmission;
  transfer?: boolean;
  testFunding?: boolean;
  beginTestFunding?: boolean;
  spot: boolean;
  items: boolean;
  buyItem: boolean;
  readOwnedItem: boolean;
  listItem: boolean;
  readPaymentAssets?: boolean;
  cancelListing: boolean;
  auctions?: boolean;
  readAuction?: boolean;
  readOwnAuctions?: boolean;
  readAuctionOptions?: boolean;
  listAuction?: boolean;
  bidAuction?: boolean;
  cancelAuction?: boolean;
  prediction: boolean;
  placePrediction?: boolean;
  place: boolean;
  cancel: boolean;
};

class EconomyReadFailure extends Error {
  constructor(readonly status: number) {
    super('Economy read failed');
  }
}

function resultData<T>(result: { data: T | null; status: number; error: unknown }): NonNullable<T> {
  if (result.error || !result.data) throw new EconomyReadFailure(result.status);
  return result.data;
}

function page(cursor?: string) {
  return { query: { limit, ...(cursor ? { cursor } : {}) }, fetch };
}

/** Only the current account is used for discovery. Kernel applies scope and direct Economy admission. */
async function admission(
  client: KernelClient,
  subject: string,
  signal?: AbortSignal,
  discovery: 'browse' | 'stock' | 'skip' | undefined = undefined,
): Promise<EconomyAdmission> {
  const response = resultData(
    await client.viewerActions.post(
      { resources: [{ type: 'access.account', id: subject }] },
      { fetch: signal ? { ...fetch, signal } : fetch },
    ),
  );
  const owner = response.resources.find((resource) => resource.type === 'access.account' && resource.id === subject);
  const operations = new Set(
    owner && 'viewerActions' in owner ? owner.viewerActions.flatMap((action) => action.operations) : [],
  );
  const giveaways =
    discovery === 'skip'
      ? null
      : await bookGiveawayAccess(client, operations, signal, discovery).catch((error) => {
          if (discovery) throw error;
          return null;
        });
  const inventory = { items: operations.has('inventory.items'), balances: operations.has('inventory.balances') };
  return {
    ...(giveaways ? { giveaways } : {}),
    ...(inventory.items || inventory.balances ? { inventory } : {}),
    wallet: operations.has('wallet.list'),
    ...(operations.has('wallet.inference_history') ? { inferenceHistory: true } : {}),
    ...(operations.has('wallet.list') &&
    (operations.has('asset_shop.browse') ||
      operations.has('asset_shop.sales') ||
      operations.has('asset_shop.subscriptions') ||
      operations.has('asset_shop.submissions'))
      ? {
          shop: {
            subscriptions: operations.has('asset_shop.subscriptions'),
            subscribe: operations.has('asset_shop.subscribe'),
            benefit: operations.has('asset_shop.benefit'),
            submissions: operations.has('asset_shop.submissions'),
            publish: operations.has('asset_shop.publish'),
            browse: operations.has('asset_shop.browse'),
            sales: operations.has('asset_shop.sales'),
            buy: operations.has('asset_shop.quote') && operations.has('asset_shop.checkout'),
            decide: operations.has('asset_shop.decide'),
            file: operations.has('asset_shop.file'),
            listing: operations.has('asset_shop.listing'),
            credit: operations.has('asset_shop.credit'),
          },
        }
      : {}),
    ...(operations.has('wallet.transfer') && operations.has('wallet.read_transfer_recipient')
      ? { transfer: true }
      : {}),
    ...(operations.has('wallet_test_funding.read_asset') && operations.has('wallet_test_funding.read')
      ? { testFunding: true }
      : {}),
    ...(operations.has('wallet_test_funding.begin') ? { beginTestFunding: true } : {}),
    spot: operations.has('spot.list_instruments'),
    items: operations.has('market.read_listings'),
    buyItem: operations.has('market.buy'),
    readOwnedItem: operations.has('market.read_owned_item'),
    listItem: operations.has('market.list'),
    ...(operations.has('market.read_payment_assets') ? { readPaymentAssets: true } : {}),
    cancelListing: operations.has('market.cancel'),
    ...(operations.has('market.read_auctions') ? { auctions: true } : {}),
    ...(operations.has('market.read_auction') ? { readAuction: true } : {}),
    ...(operations.has('market.read_my_auctions') ? { readOwnAuctions: true } : {}),
    ...(operations.has('market.read_auction_options') ? { readAuctionOptions: true } : {}),
    ...(operations.has('market.list_auction') ? { listAuction: true } : {}),
    ...(operations.has('market.bid_auction') ? { bidAuction: true } : {}),
    ...(operations.has('market.cancel_auction') ? { cancelAuction: true } : {}),
    prediction: operations.has('prediction.read_market'),
    ...(operations.has('prediction.place_order') ? { placePrediction: true } : {}),
    place: operations.has('spot.place_order'),
    cancel: operations.has('spot.cancel_order'),
  };
}

export async function readEconomyMenuDestinations(
  client: KernelClient,
  subject: string,
  signal?: AbortSignal,
  shopOnly = false,
): Promise<EconomyDestination[]> {
  const { inventory, wallet, spot, items, auctions, shop, giveaways } = await admission(
    client,
    subject,
    signal,
    shopOnly ? 'skip' : undefined,
  );
  if (shopOnly) return shop?.browse ? [{ kind: 'wallet', search: {} }] : [];

  const links: EconomyDestination[] = [];
  if (giveaways) links.push({ kind: 'giveaways', search: giveaways.browse ? {} : { view: 'host' } });
  if (inventory) links.push({ kind: 'inventory', search: {} });
  if (wallet) links.push({ kind: 'wallet', search: {} });
  else if (spot) links.push({ kind: 'market', search: {} });
  else if (items) links.push({ kind: 'market', search: { panel: 'items' } });
  else if (auctions) links.push({ kind: 'market', search: { panel: 'auctions' } });
  return links;
}

function readFailure(error: unknown): 'denied' | 'missing' | 'unavailable' {
  if (isPlatformClosedError(error) || (error instanceof EconomyReadFailure && [401, 403].includes(error.status)))
    return 'denied';
  if (error instanceof EconomyReadFailure && [400, 404, 422].includes(error.status)) return 'missing';
  return 'unavailable';
}

async function privateDirectory<T>(read: Promise<T>) {
  try {
    return { kind: 'ready', value: await read } as const;
  } catch (error) {
    // Revocation retires the whole visit. A transient failure only affects the directory that failed.
    const kind = readFailure(error);
    if (kind === 'denied') throw error;
    return { kind } as const;
  }
}

async function inventory(
  client: KernelClient,
  search: InventorySearch,
  allowed: NonNullable<EconomyAdmission['inventory']>,
) {
  const route = client.economy.inventory;
  const [items, balances] = await Promise.all([
    allowed.items
      ? privateDirectory(
          route.items
            .get(search.item ? { query: { itemId: search.item }, fetch } : page(search.items))
            .then(resultData),
        )
      : null,
    allowed.balances ? privateDirectory(route.balances.get(page(search.balances)).then(resultData)) : null,
  ]);
  return { items, balances };
}

async function fundingAsset(client: KernelClient) {
  try {
    const asset = resultData(await client.economy['test-funding'].asset.get({ fetch }));
    const balance = resultData(await client.economy.wallets({ assetId: asset.id }).get({ fetch }));
    return { ...asset, available: balance.available };
  } catch {
    return null;
  }
}

async function wallet(client: KernelClient, search: WalletSearch, allowed: EconomyAdmission) {
  const wallets = client.economy.wallets;
  const selected = search.asset ? wallets({ assetId: search.asset }) : null;
  const readStatement =
    selected &&
    (search.transaction
      ? selected
          .statement({ transactionId: search.transaction })
          .get({ fetch })
          .then(resultData)
          .then((entry) => ({ entries: [entry], next: null }))
      : selected.statement
          .get({ query: { limit, ...(search.before ? { before: search.before } : {}) }, fetch })
          .then(resultData));
  const [directory, balance, statement, funding, usage] = await Promise.all([
    wallets.get({ query: { limit, ...(search.after ? { after: search.after } : {}) }, fetch }).then(resultData),
    selected?.get({ fetch }).then(resultData) ?? null,
    readStatement,
    allowed.testFunding ? fundingAsset(client) : null,
    allowed.inferenceHistory
      ? privateDirectory(
          client.economy.inference
            .get({ query: { limit, ...(search.usage ? { after: search.usage } : {}) }, fetch })
            .then(resultData),
        )
      : null,
  ]);
  return { directory, balance, statement, ...(funding ? { funding } : {}), ...(usage ? { usage } : {}) };
}

export type FillVisit = {
  instrument: string;
  order: string;
  cursor?: string;
  revision: string;
};

type Settlement =
  | { status: 'pending' }
  | {
      status: 'settled';
      settledAt: string;
      statementOperations: { base: string; quote: string };
    };
export type SpotSettlementRead =
  | { kind: 'current'; revision: string; settlements: Settlement[] }
  | { kind: 'denied' | 'missing' | 'unavailable' | 'changed' };

async function orderFills(client: KernelClient, instrumentId: string, orderId: string, cursor?: string) {
  const result = await client.economy.spot({ instrumentId }).orders({ orderId }).fills.get(page(cursor));
  const data = resultData(result);
  const revision = result.response.headers.get('rezics-spot-fills-revision');
  return { ...data, ...(revision && /^[0-9a-f]{64}$/.test(revision) && { revision }) };
}

/** A single owner-page read. Neither fresh amounts nor unrecognized rows cross the receipt boundary. */
export async function readSpotSettlements(client: KernelClient, visit: FillVisit): Promise<SpotSettlementRead> {
  try {
    const page = await orderFills(client, visit.instrument, visit.order, visit.cursor);
    if (page.revision !== visit.revision || !page.fills.length || page.fills.length > limit) return { kind: 'changed' };
    const settlements: Settlement[] = [];
    for (const fill of page.fills) {
      if (fill.status === 'pending') settlements.push({ status: 'pending' });
      else if (
        fill.status === 'settled' &&
        Number.isFinite(Date.parse(fill.settledAt)) &&
        isWalletTransactionId(fill.statementOperations?.base) &&
        isWalletTransactionId(fill.statementOperations?.quote)
      ) {
        const { base, quote } = fill.statementOperations;
        settlements.push({ status: 'settled', settledAt: fill.settledAt, statementOperations: { base, quote } });
      } else return { kind: 'unavailable' };
    }
    return { kind: 'current', revision: page.revision, settlements };
  } catch (error) {
    return { kind: readFailure(error) };
  }
}

async function spot(client: KernelClient, search: MarketSearch) {
  const spot = client.economy.spot;
  const directory = resultData(await spot.get(page(search.instruments)));
  const instrumentId = search.instrument ?? directory.instruments[0]?.instrumentId;
  if (!instrumentId) return { directory, selected: null };
  const route = spot({ instrumentId });
  const ownOrder = search.order ? route.orders({ orderId: search.order }) : null;
  const [instrument, quote, orders, trades, order, fills] = await Promise.all([
    route.get({ fetch }).then(resultData),
    route.quote.get({ fetch }).then(resultData),
    route.orders.get(page(search.orders)).then(resultData),
    route.trades.get(page(search.trades)).then(resultData),
    ownOrder?.get({ fetch }).then(resultData) ?? null,
    search.order ? orderFills(client, instrumentId, search.order, search.fills) : null,
  ]);
  return { directory, selected: { instrument, quote, orders, trades, order, fills } };
}

export async function readListingRelease(
  client: KernelClient,
  itemId: string,
  signal: AbortSignal,
): Promise<ListingRelease> {
  try {
    const item = resultData(await client.economy.market.items({ itemId }).get({ fetch: { ...fetch, signal } }));
    if (
      item.itemId !== itemId ||
      (item.reserved === true
        ? item.listing?.status !== 'cancelled' ||
          item.listing.itemId !== itemId ||
          item.listing.generation !== item.generation
        : item.reserved !== false || item.listing !== null)
    )
      return { kind: 'changed' };
    return { kind: 'current', reserved: item.reserved, terms: await listingReleaseDigest(item) };
  } catch (error) {
    return { kind: readFailure(error) };
  }
}

export async function readTradeStatus(client: KernelClient, tradeId: string): Promise<TradeStatus> {
  try {
    const trade = resultData(await client.economy.market.trades({ tradeId }).get({ fetch }));
    if (trade.tradeId !== tradeId) return { kind: 'changed' };
    return { kind: 'current', tradeId, terms: await tradeTermsDigest(trade), status: trade.status };
  } catch (error) {
    return { kind: readFailure(error) };
  }
}

async function items(client: KernelClient, search: MarketSearch) {
  const market = client.economy.market;
  const listingsReadAt = Date.now();
  const [listings, trades, selected] = await Promise.all([
    market.listings.get(page(search.listings)).then(resultData),
    market.trades.get(page(search.receipts)).then(resultData),
    search.receipt ? market.trades({ tradeId: search.receipt }).get({ fetch }).then(resultData) : null,
  ]);
  return { listings, listingsReadAt, trades, selected };
}

function missingRecord(error: unknown) {
  if (error instanceof EconomyReadFailure && error.status === 404) return null;
  throw error;
}

async function ownedSelection(client: KernelClient, search: MarketSearch) {
  if (!search.item) return { ownedItem: { kind: 'none' }, cancelledListing: null } as const;
  const market = client.economy.market;
  const item = await market.items({ itemId: search.item }).get({ fetch }).then(resultData).catch(missingRecord);
  if (!item || item.itemId !== search.item) return { ownedItem: { kind: 'missing' }, cancelledListing: null } as const;
  const listing =
    search.cancelledListing && item.listing?.listingId !== search.cancelledListing
      ? await market
          .listings({ listingId: search.cancelledListing })
          .get({ fetch })
          .then(resultData)
          .catch(missingRecord)
      : null;
  // A cancelled listing is visible only to its seller. An open listing is visible to every admitted buyer.
  const cancelledListing =
    listing?.status === 'cancelled' && listing.itemId === item.itemId && listing.listingId === search.cancelledListing
      ? listing
      : null;
  return { ownedItem: { kind: 'ready', item }, cancelledListing } as const;
}

async function seller(client: KernelClient, search: MarketSearch, allowed: EconomyAdmission) {
  const selection = await ownedSelection(client, search);
  const copy = selection.ownedItem.kind === 'ready' ? selection.ownedItem.item : null;
  const copies =
    !copy && allowed.inventory?.items && (allowed.listItem || allowed.cancelListing || search.panel === 'auctions')
      ? await privateDirectory(client.economy.inventory.items.get(page(search.copies)).then(resultData))
      : null;
  const paymentAssets =
    copy?.marketable &&
    !copy.reserved &&
    !copy.listing &&
    search.panel !== 'auctions' &&
    allowed.listItem &&
    allowed.readPaymentAssets
      ? await privateDirectory(
          client.economy.market['payment-assets']
            .get({
              query: { limit, ...(search.assets ? { after: search.assets } : {}) },
              fetch,
            })
            .then(resultData),
        )
      : null;
  return { ...selection, copies, paymentAssets };
}

async function prediction(client: KernelClient, marketId: string) {
  return resultData(await client.economy.prediction({ marketId }).get({ fetch }));
}

export async function readAuctionStatus(client: KernelClient, auctionId: string): Promise<AuctionStatus> {
  try {
    const auction = resultData(await client.economy.market.auctions({ auctionId }).get({ fetch }));
    if (auction.auctionId !== auctionId) return { kind: 'changed' };
    return await auctionStatusOf(auction);
  } catch (error) {
    return { kind: readFailure(error) };
  }
}

async function auctions(client: KernelClient, search: MarketSearch, allowed: EconomyAdmission) {
  const route = client.economy.market.auctions;
  const [open, own, selected, options, owned] = await Promise.all([
    route.get(page(search.auctionOffers)).then(resultData),
    allowed.readOwnAuctions ? route.mine.get(page(search.auctionReceipts)).then(resultData) : null,
    search.auction ? route({ auctionId: search.auction }).get({ fetch }).then(resultData) : null,
    allowed.listAuction && allowed.readAuctionOptions ? route.options.get({ fetch }).then(resultData) : null,
    allowed.listAuction && allowed.readOwnedItem ? seller(client, search, allowed) : null,
  ]);
  return { open, own, selected, options, owned };
}

export type PredictionViewData = Awaited<ReturnType<typeof prediction>>;
export type InventoryViewData = Awaited<ReturnType<typeof inventory>>;
export type WalletViewData = Awaited<ReturnType<typeof wallet>>;
export type SpotViewData = Awaited<ReturnType<typeof spot>>;
export type ItemViewData = Awaited<ReturnType<typeof items>>;
export type SellerViewData = Awaited<ReturnType<typeof seller>>;
export type AuctionViewData = Awaited<ReturnType<typeof auctions>>;
export type EconomyPage =
  | { kind: 'giveaways'; admission: EconomyAdmission; data: BookGiveawayPage; host: boolean; after?: string }
  | { kind: 'inventory'; admission: EconomyAdmission; data: InventoryViewData }
  | { kind: 'wallet'; admission: EconomyAdmission; data: WalletViewData }
  | { kind: 'spot'; admission: EconomyAdmission; data: SpotViewData }
  | { kind: 'prediction'; admission: EconomyAdmission; data: PredictionViewData }
  | { kind: 'items'; admission: EconomyAdmission; data: ItemViewData; seller: SellerViewData | null }
  | { kind: 'auctions'; admission: EconomyAdmission; data: AuctionViewData }
  | { kind: 'denied' | 'missing' | 'unavailable' };

export async function readEconomy(
  client: KernelClient,
  subject: string,
  destination: EconomyDestination,
  giveawayReview?: { host: boolean; signal: AbortSignal },
): Promise<EconomyPage> {
  try {
    const signal =
      destination.kind === 'giveaways' ? (giveawayReview?.signal ?? AbortSignal.timeout(10_000)) : undefined;
    const allowed = await admission(
      client,
      subject,
      signal,
      destination.kind === 'giveaways' ? (destination.search.view === 'host' ? 'stock' : 'browse') : undefined,
    );
    if (destination.kind === 'giveaways') {
      let { after } = destination.search;
      const host = destination.search.view === 'host' || (!giveawayReview && !after && !allowed.giveaways?.browse);
      if ((giveawayReview && giveawayReview.host !== host) || !allowed.giveaways?.[host ? 'stock' : 'browse'])
        return { kind: 'denied' };
      const route = host ? client.bookGiveaways.stock : client.bookGiveaways;
      const seen = new Set<string>();
      // The portfolio holds at most 32 allocations in four windows of eight. A check stays on the exact served window.
      for (let page = 0; page < 4; page++) {
        if (after) seen.add(after);
        signal?.throwIfAborted();
        const data: BookGiveawayPage = resultData(
          await route.get({ query: after ? { after } : {}, fetch: signal ? { ...fetch, signal } : fetch }),
        );
        if (data.next && (!isMarketId(data.next) || seen.has(data.next))) return { kind: 'unavailable' };
        if (giveawayReview || data.items.length || !data.next || page === 3)
          return { kind: 'giveaways', admission: allowed, data, host, ...(after && { after }) };
        after = data.next;
      }
      return { kind: 'unavailable' };
    }
    if (destination.kind === 'inventory') {
      if (!allowed.inventory) return { kind: 'denied' };
      return {
        kind: 'inventory',
        admission: allowed,
        data: await inventory(client, destination.search, allowed.inventory),
      };
    }
    if (destination.kind === 'wallet') {
      if (!allowed.wallet) return { kind: 'denied' };
      return {
        kind: 'wallet',
        admission: allowed,
        data: await wallet(client, destination.search, allowed),
      };
    }
    if (destination.search.panel === 'prediction') {
      if (!allowed.prediction) return { kind: 'denied' };
      if (!destination.search.prediction) return { kind: 'missing' };
      return { kind: 'prediction', admission: allowed, data: await prediction(client, destination.search.prediction) };
    }
    if (destination.search.panel === 'auctions') {
      if (!allowed.auctions || (destination.search.auction && !allowed.readAuction)) return { kind: 'denied' };
      return { kind: 'auctions', admission: allowed, data: await auctions(client, destination.search, allowed) };
    }
    if (destination.search.panel === 'items' || (!allowed.spot && allowed.items)) {
      if (!allowed.items) return { kind: 'denied' };
      const [data, owned] = await Promise.all([
        items(client, destination.search),
        allowed.readOwnedItem && (allowed.listItem || allowed.cancelListing || destination.search.item)
          ? seller(client, destination.search, allowed)
          : null,
      ]);
      return { kind: 'items', admission: allowed, data, seller: owned };
    }
    if (!allowed.spot) return { kind: 'denied' };
    return { kind: 'spot', admission: allowed, data: await spot(client, destination.search) };
  } catch (error) {
    return { kind: readFailure(error) };
  }
}

export async function runEconomyCommand(client: KernelClient, command: EconomyCommand): Promise<CommandOutcome> {
  try {
    const result = await sendCommand(client, command);
    if (!result.error && result.data) {
      if (
        command.kind === 'transfer' &&
        'transactionId' in result.data &&
        isWalletTransactionId(result.data.transactionId)
      )
        return { kind: 'accepted', id: result.data.transactionId };
      if (command.kind === 'test-funding' && 'intentId' in result.data && isMarketId(result.data.intentId))
        return { kind: 'accepted', id: result.data.intentId };
      if ('auctionId' in result.data) return { kind: 'accepted', id: result.data.auctionId };
      if ('tradeId' in result.data) return { kind: 'accepted', id: result.data.tradeId };
      if ('listingId' in result.data) return { kind: 'accepted', id: result.data.listingId };
      if ('orderId' in result.data) return { kind: 'accepted', id: result.data.orderId };
      if (command.kind === 'place-prediction') return { kind: 'accepted', id: command.market };
    }
    if (result.status === 404 && command.kind === 'transfer') return { kind: 'denied', transferUnavailable: true };
    if (
      result.status === 404 &&
      (command.kind === 'list-item' ||
        command.kind === 'cancel-listing' ||
        command.kind === 'list-auction' ||
        command.kind === 'test-funding')
    )
      return { kind: 'rejected' };
    if ([401, 403, 404].includes(result.status)) return { kind: 'denied' };
    if ([409, 422].includes(result.status)) return { kind: 'conflict' };
    if (result.status === 400) return { kind: 'rejected' };
    return { kind: 'uncertain' };
  } catch (error) {
    return { kind: isPlatformClosedError(error) ? 'denied' : 'uncertain' };
  }
}

function sendCommand(client: KernelClient, command: EconomyCommand) {
  if (command.kind === 'transfer') {
    return client.economy
      .wallets({ assetId: command.asset })
      .transfers.post(
        { recipientId: command.recipientId, amount: command.amount },
        { headers: { 'idempotency-key': JSON.stringify(command.key) }, fetch },
      );
  }
  if (command.kind === 'test-funding') {
    const { assetId, direction, amount, key } = command;
    return client.economy['test-funding'].intents.post(
      { assetId, direction, amount },
      { headers: { 'idempotency-key': JSON.stringify(key) }, fetch },
    );
  }
  if (command.kind === 'list-auction') {
    return client.economy.market.auctions.post(
      {
        operationId: command.key,
        itemId: command.item,
        generation: command.generation,
        assetId: command.asset,
        openingAmount: command.openingAmount,
        closesAt: command.closesAt,
        feePolicyVersion: command.feePolicyVersion,
      },
      { fetch },
    );
  }
  if (command.kind === 'bid-auction' || command.kind === 'cancel-auction') {
    const route = client.economy.market.auctions({ auctionId: command.auction });
    return command.kind === 'bid-auction'
      ? route.bids.post({ operationId: command.key, assetId: command.asset, amount: command.amount }, { fetch })
      : route.cancel.post({ operationId: command.key }, { fetch });
  }
  if (command.kind === 'list-item') {
    return client.economy.market.listings.post(
      { itemId: command.item, generation: command.generation, assetId: command.asset, amount: command.amount },
      { headers: { 'idempotency-key': JSON.stringify(command.key) }, fetch },
    );
  }
  if (command.kind === 'cancel-listing') {
    return client.economy.market
      .listings({ listingId: command.listing })
      .cancel.post(
        { revision: command.revision },
        { headers: { 'idempotency-key': JSON.stringify(command.key) }, fetch },
      );
  }
  if (command.kind === 'buy-item') {
    return client.economy.market
      .listings({ listingId: command.listing })
      .purchases.post(
        { revision: command.revision },
        { headers: { 'idempotency-key': JSON.stringify(command.key) }, fetch },
      );
  }
  if (command.kind === 'place-prediction') {
    const { market, side, stake, expectedOpposingStake } = command;
    return client.economy
      .prediction({ marketId: market })
      .orders.post({ side, stake, expectedOpposingStake }, { fetch });
  }
  const orders = client.economy.spot({ instrumentId: command.instrument }).orders;
  return command.kind === 'cancel'
    ? orders({ orderId: command.order }).cancel.post(undefined, { fetch })
    : orders.post(
        { side: command.side, price: command.price, lots: command.lots },
        { headers: { 'idempotency-key': JSON.stringify(command.key) }, fetch },
      );
}
