import type { KernelClient } from '@rezics/client';
import { isPlatformClosedError } from '../kernel/platform-closed';
import type { EconomyDestination, MarketSearch, WalletSearch } from './address';
import type { CommandOutcome, EconomyCommand } from './commands';

const limit = 12;
const fetch = { cache: 'no-store', redirect: 'manual' } as const;

export type EconomyAdmission = {
  wallet: boolean;
  spot: boolean;
  items: boolean;
  buyItem: boolean;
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
async function admission(client: KernelClient, subject: string): Promise<EconomyAdmission> {
  const response = resultData(
    await client.viewerActions.post({ resources: [{ type: 'access.account', id: subject }] }, { fetch }),
  );
  const owner = response.resources.find((resource) => resource.type === 'access.account' && resource.id === subject);
  const operations = new Set(
    owner && 'viewerActions' in owner ? owner.viewerActions.flatMap((action) => action.operations) : [],
  );
  return {
    wallet: operations.has('wallet.list'),
    spot: operations.has('spot.list_instruments'),
    items: operations.has('market.read_listings'),
    buyItem: operations.has('market.buy'),
    prediction: operations.has('prediction.read_market'),
    ...(operations.has('prediction.place_order') ? { placePrediction: true } : {}),
    place: operations.has('spot.place_order'),
    cancel: operations.has('spot.cancel_order'),
  };
}

async function wallet(client: KernelClient, search: WalletSearch) {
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
  const [directory, balance, statement] = await Promise.all([
    wallets.get({ query: { limit, ...(search.after ? { after: search.after } : {}) }, fetch }).then(resultData),
    selected?.get({ fetch }).then(resultData) ?? null,
    readStatement,
  ]);
  return { directory, balance, statement };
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
    ownOrder?.fills.get(page(search.fills)).then(resultData) ?? null,
  ]);
  return { directory, selected: { instrument, quote, orders, trades, order, fills } };
}

async function items(client: KernelClient, search: MarketSearch) {
  const market = client.economy.market;
  const [listings, trades, selected] = await Promise.all([
    market.listings.get(page(search.listings)).then(resultData),
    market.trades.get(page(search.receipts)).then(resultData),
    search.receipt ? market.trades({ tradeId: search.receipt }).get({ fetch }).then(resultData) : null,
  ]);
  return { listings, trades, selected };
}

async function prediction(client: KernelClient, marketId: string) {
  return resultData(await client.economy.prediction({ marketId }).get({ fetch }));
}

export type PredictionViewData = Awaited<ReturnType<typeof prediction>>;
export type WalletViewData = Awaited<ReturnType<typeof wallet>>;
export type SpotViewData = Awaited<ReturnType<typeof spot>>;
export type ItemViewData = Awaited<ReturnType<typeof items>>;
export type EconomyPage =
  | { kind: 'wallet'; admission: EconomyAdmission; data: WalletViewData }
  | { kind: 'spot'; admission: EconomyAdmission; data: SpotViewData }
  | { kind: 'prediction'; admission: EconomyAdmission; data: PredictionViewData }
  | { kind: 'items'; admission: EconomyAdmission; data: ItemViewData }
  | { kind: 'denied' | 'missing' | 'unavailable' };

export async function readEconomy(
  client: KernelClient,
  subject: string,
  destination: EconomyDestination,
): Promise<EconomyPage> {
  try {
    const allowed = await admission(client, subject);
    if (destination.kind === 'wallet') {
      if (!allowed.wallet) return { kind: 'denied' };
      return { kind: 'wallet', admission: allowed, data: await wallet(client, destination.search) };
    }
    if (destination.search.panel === 'prediction') {
      if (!allowed.prediction) return { kind: 'denied' };
      if (!destination.search.prediction) return { kind: 'missing' };
      return { kind: 'prediction', admission: allowed, data: await prediction(client, destination.search.prediction) };
    }
    if (destination.search.panel === 'items' || (!allowed.spot && allowed.items)) {
      if (!allowed.items) return { kind: 'denied' };
      return { kind: 'items', admission: allowed, data: await items(client, destination.search) };
    }
    if (!allowed.spot) return { kind: 'denied' };
    return { kind: 'spot', admission: allowed, data: await spot(client, destination.search) };
  } catch (error) {
    if (isPlatformClosedError(error) || (error instanceof EconomyReadFailure && [401, 403].includes(error.status)))
      return { kind: 'denied' };
    if (error instanceof EconomyReadFailure && [400, 404].includes(error.status)) return { kind: 'missing' };
    return { kind: 'unavailable' };
  }
}

export async function runEconomyCommand(client: KernelClient, command: EconomyCommand): Promise<CommandOutcome> {
  try {
    const result = await sendCommand(client, command);
    if (!result.error && result.data) {
      if ('tradeId' in result.data) return { kind: 'accepted', id: result.data.tradeId };
      if ('orderId' in result.data) return { kind: 'accepted', id: result.data.orderId };
      if (command.kind === 'place-prediction') return { kind: 'accepted', id: command.market };
    }
    if ([401, 403, 404].includes(result.status)) return { kind: 'denied' };
    if ([409, 422].includes(result.status)) return { kind: 'conflict' };
    if (result.status === 400) return { kind: 'rejected' };
    return { kind: 'uncertain' };
  } catch (error) {
    return { kind: isPlatformClosedError(error) ? 'denied' : 'uncertain' };
  }
}

function sendCommand(client: KernelClient, command: EconomyCommand) {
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
