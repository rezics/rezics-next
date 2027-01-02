import { createKernelClient } from '@rezics/client';
import { expect, test } from 'bun:test';
import { economyHref, marketSearch } from '../src/economy/address';
import { readCommand, type SellerCommand } from '../src/economy/commands';
import { advanceListingRelease } from '../src/economy/listing-release';
import { readEconomy, readListingRelease, runEconomyCommand } from '../src/economy/native';

const subject = '0a300000-0000-4000-8000-000000000001';
const other = '0a300000-0000-4000-8000-000000000002';
const item = 'exact-release:fixture';
const asset = 'TEST-CREDIT';
const listing = 'a'.repeat(64);
const trade = 'b'.repeat(64);
const amount = '9007199254740993';
const generation = '7';
const listKey = '80000000-0000-4000-8000-000000000001';
const cancelKey = '80000000-0000-4000-8000-000000000002';
const marketPath = '/v1/economy/market';
const ownedPath = `${marketPath}/items/${item}`;
const listingPath = `${marketPath}/listings/${listing}`;
const tradePath = `${marketPath}/trades/${trade}`;
const itemName = 'Northwind · 2.3.1';
const ownItem = { itemId: item, itemName, generation, marketable: true, reserved: false, listing: null };
const cancelled = {
  listingId: listing,
  itemId: item,
  itemName,
  scale: 2,
  generation,
  assetId: asset,
  amount,
  expiresAt: '1796169600000',
  revision: '2',
  status: 'cancelled' as const,
};
const completed = {
  itemId: item,
  itemName,
  scale: 2,
  tradeId: trade,
  listingId: listing,
  assetId: asset,
  amount,
  fee: '1',
  sellerNet: '9007199254740992',
  status: 'completed',
};
const itemWithReservedCustody = { ...ownItem, reserved: true, listing: cancelled };
const destination = {
  kind: 'market',
  search: { panel: 'items', item, cancelledListing: listing, receipt: trade },
} as const;

function clientWith(handle: (request: Request) => Response | Promise<Response>) {
  return createKernelClient('https://kernel.invalid', {
    headers: { authorization: 'Bearer fixture' },
    fetch: (async (input, init) => handle(new Request(input, init))) as typeof fetch,
  });
}

function actions(account: string, operations: string[]) {
  return Response.json({
    resources: [{ id: account, type: 'access.account', viewerActions: [{ action: 'market:read', operations }] }],
  });
}

function directories(path: string) {
  if (path === `${marketPath}/listings`) return Response.json({ listings: [], next: null });
  if (path === `${marketPath}/trades`) return Response.json({ trades: [], next: null });
  if (path === tradePath) return Response.json(completed);
  throw new Error(`Unexpected market request ${path}`);
}

test('seller read takes generation and cancellation from exact identities and renders the selected trade receipt', async () => {
  const seen: string[] = [];
  let returnedItem: typeof ownItem | typeof itemWithReservedCustody = itemWithReservedCustody;
  let returnedListing = cancelled;
  const client = clientWith(async (request) => {
    const pathname = decodeURIComponent(new URL(request.url).pathname);
    seen.push(pathname);
    expect(request.headers.get('authorization')).toBe('Bearer fixture');
    expect(request.cache).toBe('no-store');
    if (pathname === '/v1/viewerActions') {
      expect(await request.json()).toEqual({ resources: [{ type: 'access.account', id: subject }] });
      return actions(subject, ['market.read_listings', 'market.read_owned_item', 'market.read_listing']);
    }
    if (pathname === ownedPath) return Response.json(returnedItem);
    if (pathname === listingPath) return Response.json(returnedListing);
    return directories(pathname);
  });

  const address = economyHref('en', destination);
  expect(marketSearch(Object.fromEntries(new URL(address, 'https://web.invalid').searchParams))).toEqual(
    destination.search,
  );
  expect(marketSearch({ panel: 'items', item: '../unowned', cancelledListing: listing })).toEqual({ panel: 'items' });
  expect(await readEconomy(client, subject, destination)).toMatchObject({
    kind: 'items',
    seller: { ownedItem: { kind: 'ready', item: itemWithReservedCustody }, cancelledListing: null },
    data: { selected: completed },
  });
  expect(seen).not.toContain(listingPath);

  returnedItem = ownItem;
  seen.length = 0;
  expect(await readEconomy(client, subject, destination)).toMatchObject({
    kind: 'items',
    seller: { ownedItem: { kind: 'ready', item: ownItem }, cancelledListing: cancelled },
    data: { selected: completed },
  });
  for (const exact of [ownedPath, listingPath, tradePath])
    expect(seen.filter((path) => path === exact)).toEqual([exact]);
  expect(seen.indexOf(ownedPath)).toBeLessThan(seen.indexOf(listingPath));

  returnedListing = { ...cancelled, itemId: 'different-item' };
  expect(await readEconomy(client, subject, destination)).toMatchObject({
    kind: 'items',
    seller: { ownedItem: { kind: 'ready', item: ownItem }, cancelledListing: null },
  });
});

test('a cancellation follows only custody of the original copy and original reservation', async () => {
  const seen: string[] = [];
  const observe = async (next: typeof ownItem | typeof itemWithReservedCustody) => {
    const client = clientWith((request) => {
      seen.push(request.method + ' ' + decodeURIComponent(new URL(request.url).pathname));
      return Response.json(next);
    });
    const status = await readListingRelease(client, item, new AbortController().signal);
    expect(JSON.stringify(status)).not.toContain(amount);
    return advanceListingRelease(itemWithReservedCustody, status);
  };
  expect(await observe(itemWithReservedCustody)).toEqual(itemWithReservedCustody);
  expect(await observe({ ...itemWithReservedCustody, listing: { ...cancelled, listingId: other } })).toBeNull();
  expect(await observe({ ...itemWithReservedCustody, listing: { ...cancelled, amount: '5' } })).toBeNull();
  expect(await observe({ ...ownItem, generation: '8' })).toBeNull();
  expect(await observe(ownItem)).toEqual(ownItem);
  expect(seen).toEqual(Array(5).fill('GET ' + ownedPath));
});

test('a market-only seller can price a known copy on a later page of payment assets', async () => {
  const search = marketSearch({ panel: 'items', item, assets: 'points:1' });
  const client = clientWith((request) => {
    const url = new URL(request.url);
    const path = decodeURIComponent(url.pathname);
    if (path === '/v1/viewerActions')
      return actions(subject, [
        'market.read_listings',
        'market.read_owned_item',
        'market.list',
        'market.read_payment_assets',
      ]);
    if (path === ownedPath) return Response.json(ownItem);
    if (path === `${marketPath}/payment-assets`) {
      expect(url.searchParams.get('after')).toBe('points:1');
      return Response.json({ assets: [{ assetId: asset, scale: 2 }], next: null });
    }
    return directories(path);
  });
  expect(await readEconomy(client, subject, { kind: 'market', search })).toMatchObject({
    kind: 'items',
    seller: {
      ownedItem: { item: ownItem },
      copies: null,
      paymentAssets: { kind: 'ready', value: { assets: [{ assetId: asset, scale: 2 }] } },
    },
  });
});

test('ordinary sign-in, a different actor, and a revoked seller grant disclose no owned item facts', async () => {
  for (const [account, operations] of [
    [subject, []],
    [other, ['market.read_listings', 'market.read_owned_item']],
  ] as const) {
    const client = clientWith((request) => {
      expect(new URL(request.url).pathname).toBe('/v1/viewerActions');
      return actions(account, [...operations]);
    });
    expect(await readEconomy(client, subject, destination)).toEqual({ kind: 'denied' });
  }

  const noSellerScope = clientWith((request) => {
    const { pathname } = new URL(request.url);
    if (pathname === '/v1/viewerActions') return actions(subject, ['market.read_listings']);
    return directories(pathname);
  });
  expect(await readEconomy(noSellerScope, subject, destination)).toMatchObject({ kind: 'items', seller: null });

  const revoked = clientWith((request) => {
    const pathname = decodeURIComponent(new URL(request.url).pathname);
    if (pathname === '/v1/viewerActions') return actions(subject, ['market.read_listings', 'market.read_owned_item']);
    if (pathname === ownedPath) return Response.json({ code: 'platform_closed' }, { status: 403 });
    return directories(pathname);
  });
  expect(await readEconomy(revoked, subject, destination)).toEqual({ kind: 'denied' });
});

test('seller commands send exact native units, generation, current revision and retry identity', async () => {
  const create = { kind: 'list-item', item, asset, generation, amount, key: listKey } satisfies SellerCommand;
  const cancel = { kind: 'cancel-listing', item, listing, revision: '1', key: cancelKey } satisfies SellerCommand;
  expect(readCommand({ ...create, amount: Number(amount) })).toBeNull();
  expect(readCommand({ ...create, review: { itemId: item, itemName, assetId: asset, scale: 2, amount } })).toEqual(
    create,
  );
  expect(readCommand({ ...cancel, revision: '01' })).toBeNull();
  const attempts: unknown[] = [];
  const client = clientWith(async (request) => {
    attempts.push([new URL(request.url).pathname, request.headers.get('idempotency-key'), await request.json()]);
    if (attempts.length === 1) throw new Error('Connection closed after listing acceptance');
    return Response.json({ listingId: listing });
  });

  expect(await runEconomyCommand(client, readCommand(create)!)).toEqual({ kind: 'uncertain' });
  expect(await runEconomyCommand(client, readCommand(create)!)).toEqual({ kind: 'accepted', id: listing });
  expect(await runEconomyCommand(client, readCommand(cancel)!)).toEqual({ kind: 'accepted', id: listing });
  const createAttempt = [
    `${marketPath}/listings`,
    JSON.stringify(listKey),
    { itemId: item, generation, assetId: asset, amount },
  ];
  expect(attempts).toEqual([
    createAttempt,
    createAttempt,
    [`${listingPath}/cancel`, JSON.stringify(cancelKey), { revision: '1' }],
  ]);

  const invalidAsset = clientWith(() => Response.json({ code: 'not_found' }, { status: 404 }));
  expect(await runEconomyCommand(invalidAsset, create)).toEqual({ kind: 'rejected' });
  expect(await runEconomyCommand(invalidAsset, cancel)).toEqual({ kind: 'rejected' });
  const revoked = clientWith(() => Response.json({ code: 'platform_closed' }, { status: 403 }));
  expect(await runEconomyCommand(revoked, create)).toEqual({ kind: 'denied' });
  expect(await runEconomyCommand(revoked, cancel)).toEqual({ kind: 'denied' });
});
