import { createKernelClient } from '@rezics/client';
import { expect, test } from 'bun:test';
import { economyHref, marketSearch } from '../src/economy/address';
import { pendingCommand, readCommand, type AuctionCommand } from '../src/economy/commands';
import { readEconomy, runEconomyCommand } from '../src/economy/native';

const subject = '0a300000-0000-4000-8000-000000000001';
const operation = '0a300000-0000-4000-8000-000000000002';
const auctionId = 'ab'.repeat(32);
const api = '/v1/economy/market/auctions';
const asset = 'TEST-AUCTION-CREDIT';
const itemId = 'auction-fixture-release';
const closesAt = '1893456000000';
const fee = {
  feePolicyVersion: '3',
  feeBps: '250',
  feeAccountId: '0a300000-0000-4000-8000-000000000003',
};
const currency = { assetId: asset, scale: 2 };
const open = {
  auctionId,
  itemId,
  itemName: 'Northwind',
  generation: '4',
  closesAt,
  openingAmount: '100',
  ...currency,
  ...fee,
  isSeller: false,
  canBid: true,
  canCancel: false,
  status: 'open',
  ownBid: null,
  settlement: null,
  custodyReleaseStatus: null,
};
const ownBid = { bidId: 'ef'.repeat(32), amount: '215', feeAmount: '5', sellerAmount: '210', status: 'accepted' };

function kernel(handle: (request: Request) => Response | Promise<Response>) {
  return createKernelClient('https://kernel.invalid', {
    headers: { authorization: 'Bearer auction-fixture' },
    fetch: (async (input, init) => handle(new Request(input, init))) as typeof fetch,
  });
}

function actions(operations: string[]) {
  return Response.json({
    resources: [{ id: subject, type: 'access.account', viewerActions: [{ action: 'market:read', operations }] }],
  });
}

test('the private Auction panel gates the exact receipt and separates open and own scoped positions', async () => {
  const search = marketSearch({
    panel: 'auctions',
    auction: auctionId,
    auctionOffers: 'open token',
    auctionReceipts: 'own token',
    item: itemId,
    order: 'spot-order',
  });
  expect(economyHref('en', { kind: 'market', search })).toBe(
    `/en/economy/market?auction=${auctionId}&auctionOffers=open+token&auctionReceipts=own+token&item=${itemId}&panel=auctions`,
  );
  const calls: string[] = [];
  const destination = { kind: 'market', search } as const;
  const denied = kernel(({ url }) => {
    calls.push(new URL(url).pathname);
    return actions(['market.read_auctions']);
  });
  expect(await readEconomy(denied, subject, destination)).toEqual({ kind: 'denied' });
  expect(calls).toEqual(['/v1/viewerActions']);

  const client = kernel((request) => {
    const url = new URL(request.url);
    expect(request.headers.get('authorization')).toBe('Bearer auction-fixture');
    const cursor = url.searchParams.get('cursor');
    if (url.pathname === '/v1/viewerActions')
      return actions([
        'market.read_auctions',
        'market.read_my_auctions',
        'market.read_auction',
        'market.read_auction_options',
        'market.read_owned_item',
        'market.list_auction',
      ]);
    if (url.pathname === api && cursor === 'open token') return Response.json({ auctions: [open], next: null });
    if (url.pathname === `${api}/mine` && cursor === 'own token')
      return Response.json({ auctions: [{ ...open, ownBid }], next: null });
    if (url.pathname === `${api}/${auctionId}`) return Response.json({ ...open, ownBid });
    if (url.pathname === `${api}/options`) return Response.json({ assets: [currency], ...fee });
    if (url.pathname === `/v1/economy/market/items/${itemId}`)
      return Response.json({
        itemId,
        itemName: 'Northwind',
        generation: '4',
        marketable: true,
        reserved: false,
        listing: null,
      });
    throw new Error(`Unexpected auction request ${url}`);
  });
  expect(await readEconomy(client, subject, destination)).toMatchObject({
    kind: 'auctions',
    data: {
      open: { auctions: [{ ownBid: null }] },
      own: { auctions: [{ ownBid }] },
      selected: { auctionId, ownBid, settlement: null },
      options: { assets: [currency], ...fee },
      owned: { ownedItem: { kind: 'ready', item: { itemId, generation: '4' } } },
    },
  });
});

test('auction intent replays the exact generation, fee policy, currency and minor units after reload', async () => {
  const list = {
    kind: 'list-auction',
    key: operation,
    item: itemId,
    generation: '4',
    asset,
    openingAmount: '9223372036854775807',
    closesAt,
    feePolicyVersion: '3',
  } satisfies AuctionCommand;
  const bid = {
    kind: 'bid-auction',
    key: operation,
    auction: auctionId,
    asset,
    amount: '9223372036854775807',
  } satisfies AuctionCommand;
  const cancel = { kind: 'cancel-auction', key: operation, auction: auctionId } satisfies AuctionCommand;
  expect(readCommand({ ...list, closesAt: '253402300800000' })).toBeNull();
  expect(readCommand({ ...bid, amount: '1.50' })).toBeNull();

  const values = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => void values.delete(key),
    setItem: (key, value) => void values.set(key, value),
  };
  expect(pendingCommand(subject, bid.kind, storage).retain(bid)).toBe(true);
  const replay = pendingCommand(subject, bid.kind, storage).read()!;
  expect(replay).toEqual(bid);
  expect(pendingCommand(operation, bid.kind, storage).read()).toBeNull();

  const requests: [string, unknown][] = [];
  const client = kernel(async (request) => {
    expect(request.method).toBe('POST');
    requests.push([new URL(request.url).pathname, await request.json()]);
    return Response.json({ auctionId });
  });
  for (const command of [readCommand(list)!, bid, replay, cancel])
    expect(await runEconomyCommand(client, command)).toEqual({ kind: 'accepted', id: auctionId });
  expect(requests).toEqual([
    [
      api,
      {
        operationId: operation,
        itemId,
        generation: '4',
        assetId: asset,
        openingAmount: list.openingAmount,
        closesAt,
        feePolicyVersion: '3',
      },
    ],
    [`${api}/${auctionId}/bids`, { operationId: operation, assetId: asset, amount: bid.amount }],
    [`${api}/${auctionId}/bids`, { operationId: operation, assetId: asset, amount: bid.amount }],
    [`${api}/${auctionId}/cancel`, { operationId: operation }],
  ]);
});
