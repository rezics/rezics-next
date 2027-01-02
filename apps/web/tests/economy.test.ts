import { createKernelClient, SHOP_CHUNK_BYTES, type ShopSubmission } from '@rezics/client';
import { expect, test } from 'bun:test';
import * as v from 'valibot';
import {
  filterShopOffers,
  pendingShopCommand,
  scheduledSale,
  shopRequest,
  type ShopCommand,
} from '../src/economy/asset-shop';
import { requestShop } from '../src/economy/asset-shop-native';
import {
  economyHref,
  inventorySearch,
  marketSearch,
  walletSearch,
  walletStatementEntryHref,
} from '../src/economy/address';
import { formatEconomyAmount, parseEconomyAmount, economyAmountInput } from '../src/economy/amount';
import { pendingCommand, readCommand, type PlaceOrder } from '../src/economy/commands';
import {
  readEconomy,
  readEconomyMenuDestinations,
  readSpotSettlements,
  runEconomyCommand,
} from '../src/economy/native';
import { walletStatementCsv } from '../src/economy/wallet-statement-csv';

const subject = '0a300000-0000-4000-8000-000000000001';
const other = '0a300000-0000-4000-8000-000000000002';
const walletRequest = { kind: 'wallet', search: { asset: 'credit', before: '13' } } as const;

function clientWith(handle: (request: Request) => Response | Promise<Response>) {
  return createKernelClient('https://kernel.invalid', {
    headers: { authorization: 'Bearer fixture' },
    fetch: (async (input, init) => handle(new Request(input, init))) as typeof fetch,
  });
}

function actionResponse(id: string, operations: string[]) {
  return Response.json({
    resources: [{ id, type: 'access.account', viewerActions: [{ action: 'wallet:read', operations }] }],
  });
}

test('one exact order page can advance known settlement without disclosing another book, price or page', async () => {
  const visit = { instrument: 'pair', order: 'mine', cursor: 'earlier', revision: 'a'.repeat(64) };
  const status = {
    status: 'settled',
    settledAt: '2026-12-01T09:00:00Z',
    statementOperations: { base: subject, quote: other },
  };
  const matched = { lots: '1', price: '50', baseUnits: '2', quoteUnits: '50', quoteFeeUnits: '0' };
  const calls: Request[] = [];
  const client = clientWith((request) => {
    calls.push(request);
    return Response.json(
      {
        fills: [
          { ...matched, status: 'pending' },
          { ...matched, ...status },
        ],
        next: 'more',
      },
      {
        headers: { 'rezics-spot-fills-revision': visit.revision },
      },
    );
  });
  expect(await readSpotSettlements(client, visit)).toEqual({
    kind: 'current',
    revision: visit.revision,
    settlements: [{ status: 'pending' }, status],
  });
  expect(await readSpotSettlements(client, { ...visit, revision: 'b'.repeat(64) })).toEqual({ kind: 'changed' });
  expect(calls).toHaveLength(2);
  for (const call of calls) {
    const url = new URL(call.url);
    expect(url.pathname).toBe('/v1/economy/spot/pair/orders/mine/fills');
    expect(url.searchParams.get('cursor')).toBe(visit.cursor);
    expect([call.method, call.cache, call.redirect]).toEqual(['GET', 'no-store', 'manual']);
  }
});

test('the account menu offers Inventory independently of the admitted financial landing without reading assets', async () => {
  const cases = [
    { operations: ['inventory.items', 'wallet.list', 'market.read_listings'], paths: ['inventory', 'wallet'] },
    { operations: ['inventory.balances'], paths: ['inventory'] },
    { operations: ['inventory.items', 'market.read_listings'], paths: ['inventory', 'market?panel=items'] },
    { operations: ['wallet.list', 'market.read_listings'], paths: ['wallet'] },
    { operations: ['spot.list_instruments', 'market.read_listings'], paths: ['market'] },
    { operations: ['market.read_listings'], paths: ['market?panel=items'] },
    { operations: ['market.read_auctions'], paths: ['market?panel=auctions'] },
    { operations: ['wallet.read_statement', 'market.read_trades', 'prediction.read_market'], paths: [] },
    { operations: [], paths: [] },
  ];
  for (const { operations, paths } of cases) {
    const calls: string[] = [];
    const client = clientWith(async (request) => {
      calls.push(`${request.method} ${new URL(request.url).pathname}`);
      expect(await request.json()).toEqual({ resources: [{ type: 'access.account', id: subject }] });
      return actionResponse(subject, operations);
    });
    const targets = await readEconomyMenuDestinations(client, subject);
    expect(targets.map((target) => economyHref('en', target))).toEqual(paths.map((path) => '/en/economy/' + path));
    expect(calls).toEqual(['POST /v1/viewerActions']);
  }
  const differentViewer = clientWith(() => actionResponse(other, ['inventory.items', 'wallet.list']));
  expect(await readEconomyMenuDestinations(differentViewer, subject)).toEqual([]);
});

test('Inventory isolates page failures but removes both directories on a revoked grant', async () => {
  const item = {
    itemId: 'copy.2',
    definitionId: 'mod',
    generation: '3',
    marketable: false,
    reserved: false,
    listingId: null,
    release: null,
  };
  expect(inventorySearch({ item: 'copy.2', items: 'old', balances: 'units', accountId: other })).toEqual({
    item: 'copy.2',
    balances: 'units',
  });
  const search = inventorySearch({ items: 'copy +/&', balances: 'units', accountId: other });
  expect(economyHref('en', { kind: 'inventory', search })).toBe(
    '/en/economy/inventory?balances=units&items=copy+%2B%2F%26',
  );
  const reads: string[] = [];
  let status = 503;
  let operations = ['inventory.items', 'inventory.balances'];
  const client = clientWith((request) => {
    const url = new URL(request.url);
    if (url.pathname === '/v1/viewerActions') return actionResponse(subject, operations);
    reads.push(url.pathname + ' ' + url.searchParams.get('cursor'));
    if (url.pathname === '/v1/economy/inventory/items') return Response.json({ items: [item], next: null });
    return Response.json({ code: status === 403 ? 'platform_closed' : 'dependency_unavailable' }, { status });
  });
  const visit = () => readEconomy(client, subject, { kind: 'inventory', search });
  expect(await visit()).toMatchObject({
    kind: 'inventory',
    data: { items: { kind: 'ready', value: { items: [item] } }, balances: { kind: 'unavailable' } },
  });
  expect(reads.sort()).toEqual(['/v1/economy/inventory/balances units', '/v1/economy/inventory/items copy +/&']);
  status = 403;
  expect(await visit()).toEqual({ kind: 'denied' });
  reads.length = 0;
  operations = ['copy.list', 'market.read_owned_item', 'wallet.list'];
  expect(await visit()).toEqual({ kind: 'denied' });
  expect(reads).toEqual([]);
  operations = ['inventory.items'];
  expect(await visit()).toMatchObject({ kind: 'inventory', data: { balances: null } });
  expect(reads).toEqual(['/v1/economy/inventory/items copy +/&']);
});

test('private wallet only reads the current scope, then forwards exact balance and statement units', async () => {
  const calls: string[] = [];
  const asset = { id: 'credit', scale: 2, transferable: true };
  const balance = {
    asset,
    available: '9223372036854775802',
    held: '5',
    posted: '9223372036854775807',
    restricted: '0',
    pending: '0',
  };
  const statement = {
    entries: [
      {
        position: '12',
        kind: 'reserve',
        operationId: 'the-hold',
        postedDelta: '0',
        heldDelta: '5',
        recordedAt: '2026-11-21T10:00:00Z',
      },
    ],
    next: '12',
  };
  const client = clientWith(async (request) => {
    const url = new URL(request.url);
    calls.push(url.pathname);
    expect(request.headers.get('authorization')).toBe('Bearer fixture');
    if (url.pathname === '/v1/viewerActions') {
      expect(await request.json()).toEqual({ resources: [{ type: 'access.account', id: subject }] });
      return actionResponse(subject, ['wallet.list']);
    }
    if (url.pathname === '/v1/economy/wallets') {
      expect(url.searchParams.get('limit')).toBe('12');
      return Response.json({ balances: [balance], next: null });
    }
    if (url.pathname === '/v1/economy/wallets/credit') return Response.json(balance);
    if (url.pathname === '/v1/economy/wallets/credit/statement') {
      expect(url.searchParams.get('before')).toBe('13');
      return Response.json(statement);
    }
    throw new Error(`Unexpected call ${url.pathname}`);
  });
  const result = await readEconomy(client, subject, walletRequest);
  expect(result).toMatchObject({
    kind: 'wallet',
    admission: {
      wallet: true,
      spot: false,
      place: false,
      cancel: false,
      items: false,
      buyItem: false,
      prediction: false,
    },
    data: { directory: { balances: [balance] }, balance, statement },
  });
  expect(calls.length).toBe(4);
});

test('private data stays absent if discovery names another account or the grant is revoked during reads', async () => {
  const calls: string[] = [];
  const wrongViewer = clientWith((request) => {
    calls.push(new URL(request.url).pathname);
    return actionResponse(other, ['wallet.list']);
  });
  expect(await readEconomy(wrongViewer, subject, walletRequest)).toEqual({ kind: 'denied' });
  expect(calls).toEqual(['/v1/viewerActions']);

  const revoked = clientWith((request) =>
    new URL(request.url).pathname === '/v1/viewerActions'
      ? actionResponse(subject, ['wallet.list'])
      : Response.json({ code: 'forbidden' }, { status: 403 }),
  );
  expect(await readEconomy(revoked, subject, walletRequest)).toEqual({ kind: 'denied' });
});

test('an exact Wallet receipt uses its transaction instead of scanning statement pages', async () => {
  const transaction = '80000000-0000-4000-8000-000000000001';
  const href = walletStatementEntryHref('en', 'credit', transaction, 'other-asset');
  expect(href).toBe(`/en/economy/wallet?after=other-asset&asset=credit&transaction=${transaction}#wallet-statement`);
  const search = walletSearch(Object.fromEntries(new URL(href, 'https://site.invalid').searchParams));
  expect(walletSearch({ asset: 'credit', transaction: 'displayed operation', operation: transaction })).toEqual({
    asset: 'credit',
    operation: transaction,
  });
  expect(search.transaction).toBe(transaction);

  const balance = {
    asset: { id: 'credit', scale: 2, transferable: true },
    available: '7',
    held: '0',
    posted: '7',
    restricted: '0',
    pending: '0',
  };
  const entry = {
    position: '1',
    kind: 'capture',
    operationId: 'displayed operation',
    postedDelta: '-25',
    heldDelta: '-25',
    recordedAt: '2026-11-21T10:00:00Z',
  };
  const reads: string[] = [];
  let status = 200;
  const client = clientWith((request) => {
    const url = new URL(request.url);
    reads.push(url.pathname);
    if (url.pathname === '/v1/viewerActions') return actionResponse(subject, ['wallet.list']);
    if (url.pathname === '/v1/economy/wallets') return Response.json({ balances: [balance], next: null });
    if (url.pathname === '/v1/economy/wallets/credit') return Response.json(balance);
    if (url.pathname === `/v1/economy/wallets/credit/statement/${transaction}`)
      return Response.json(status === 200 ? entry : { code: 'forbidden' }, { status });
    throw new Error(`Unexpected call ${url.pathname}`);
  });
  const destination = { kind: 'wallet', search } as const;
  expect(await readEconomy(client, subject, destination)).toMatchObject({
    kind: 'wallet',
    data: { balance, statement: { entries: [entry], next: null } },
  });
  expect(reads.filter((path) => path.includes('/statement'))).toEqual([
    `/v1/economy/wallets/credit/statement/${transaction}`,
  ]);
  status = 403;
  expect(await readEconomy(client, subject, destination)).toEqual({ kind: 'denied' });
});

test('statement CSV preserves exact UTC and minor units and escapes operation IDs', () => {
  const balance = {
    asset: { id: 'test-credit', scale: 2, transferable: true },
    available: '9223372036854775807',
    held: '0',
    posted: '9223372036854775807',
    restricted: '0',
    pending: '0',
  };
  const entry = {
    position: '5',
    kind: 'capture',
    operationId: 'original,"receipt"',
    relatedOperationId: 'related-id',
    postedDelta: '-9223372036854775807',
    heldDelta: '9007199254740993',
    recordedAt: '2026-11-30T18:00:00+08:00',
  } as const;
  expect(
    walletStatementCsv({
      balance,
      statement: {
        entries: [
          entry,
          { ...entry, position: '4', operationId: ' =SUM(1,2)' },
          { ...entry, position: '3', operationId: 'pct:literal' },
        ],
        next: '3',
      },
    }),
  ).toBe(
    [
      '"recorded_at_utc","asset_id","scale","posted_delta_minor_units","held_delta_minor_units","operation_id"',
      '"2026-11-30T10:00:00.000Z","test-credit","2","-9223372036854775807","9007199254740993","original,""receipt"""',
      '"2026-11-30T10:00:00.000Z","test-credit","2","-9223372036854775807","9007199254740993","pct:%20%3DSUM(1%2C2)"',
      '"2026-11-30T10:00:00.000Z","test-credit","2","-9223372036854775807","9007199254740993","pct:pct%3Aliteral"',
      '',
    ].join('\r\n'),
  );
  expect(walletStatementCsv({ balance, statement: { entries: [], next: null } })).toBeNull();
  expect(
    walletStatementCsv({ balance, statement: { entries: [{ ...entry, postedDelta: '=1+1' }], next: null } }),
  ).toBeNull();
});

test('an interrupted order reload keeps the exact structured idempotency key and operands', async () => {
  const command: PlaceOrder = {
    kind: 'place',
    instrument: 'credit-pair',
    key: '80000000-0000-4000-8000-000000000001',
    side: 'buy',
    price: '3',
    lots: '4',
  };
  const storage = commandStorage();
  expect(pendingCommand(subject, 'place', storage).retain(command)).toBe(true);
  expect(pendingCommand(other, 'place', storage).read()).toBeNull();
  const attempts: unknown[] = [];
  const client = clientWith(async (request) => {
    const path = new URL(request.url).pathname;
    attempts.push([path, request.headers.get('idempotency-key'), await request.json()]);
    if (attempts.length === 1) throw new Error('Connection closed after acceptance');
    return Response.json({ orderId: 'native-order', sequence: '1' });
  });
  expect(await runEconomyCommand(client, command)).toEqual({ kind: 'uncertain' });
  expect(pendingCommand(subject, 'place', storage).read()).toEqual(command);
  expect(await runEconomyCommand(client, pendingCommand(subject, 'place', storage).read()!)).toEqual({
    kind: 'accepted',
    id: 'native-order',
  });
  expect(attempts).toEqual([
    ['/v1/economy/spot/credit-pair/orders', JSON.stringify(command.key), { side: 'buy', price: '3', lots: '4' }],
    ['/v1/economy/spot/credit-pair/orders', JSON.stringify(command.key), { side: 'buy', price: '3', lots: '4' }],
  ]);
  pendingCommand(subject, 'place', storage).accept(command);
  expect(pendingCommand(subject, 'place', storage).read()).toBeNull();
});

test('ledger formatting and private addresses preserve exact decimal and opaque values', () => {
  expect(formatEconomyAmount('en', '9223372036854775807', 2)).toBe('92,233,720,368,547,758.07');
  expect(formatEconomyAmount('en', '-1', 2)).toBe('-0.01');
  const maximum = '9223372036854775807';
  expect(parseEconomyAmount('de', economyAmountInput('de', maximum, 2), 2)).toBe(maximum);
  expect(parseEconomyAmount('de', '1,2', 2)).toBe('120');
  expect(parseEconomyAmount('de', '1.000', 2)).toBeNull();
  expect(parseEconomyAmount('en', '0.001', 2)).toBeNull();
  expect(parseEconomyAmount('en', '1.0', 0)).toBeNull();
  expect(parseEconomyAmount('en', '92233720368547758.08', 2)).toBeNull();
  expect(walletSearch({ asset: 'credit', before: '9223372036854775807' })).toEqual({
    asset: 'credit',
    before: '9223372036854775807',
  });
  expect(marketSearch({ instrument: '../private', order: 'foreign' })).toEqual({});
  expect(economyHref('en', { kind: 'wallet', search: { asset: 'credit', operation: 'fill:quote/2' } })).toBe(
    '/en/economy/wallet?asset=credit&operation=fill%3Aquote%2F2',
  );
});

test('item purchases retain the listing revision and use the private fixed-price command', async () => {
  const listing = 'a'.repeat(64);
  const tradeId = 'b'.repeat(64);
  const key = '80000000-0000-4000-8000-000000000002';
  const client = clientWith(async (request) => {
    expect(new URL(request.url).pathname).toBe(`/v1/economy/market/listings/${listing}/purchases`);
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(key));
    expect(await request.json()).toEqual({ revision: '2' });
    return Response.json({ tradeId });
  });
  const outcome = await runEconomyCommand(client, { kind: 'buy-item', listing, revision: '2', key });
  expect(outcome).toEqual({ kind: 'accepted', id: tradeId });
  expect(marketSearch({ panel: 'items', receipt: tradeId })).toEqual({ panel: 'items', receipt: tradeId });
  expect(marketSearch({ panel: 'items', receipt: 'foreign' })).toEqual({ panel: 'items' });
});

test('the binary market read requires the individually admitted native operation', async () => {
  const market = { marketId: 'fixture-result' };
  const destination = { kind: 'market', search: { panel: 'prediction', prediction: market.marketId } } as const;
  const calls: string[] = [];
  const allowed = clientWith((request) => {
    const path = new URL(request.url).pathname;
    calls.push(path);
    if (path === '/v1/viewerActions') return actionResponse(subject, ['prediction.read_market']);
    return Response.json(market);
  });
  expect(await readEconomy(allowed, subject, destination)).toMatchObject({ kind: 'prediction', data: market });
  expect(calls).toEqual(['/v1/viewerActions', '/v1/economy/prediction/fixture-result']);
  const noScope = clientWith(() => actionResponse(subject, ['spot.list_instruments']));
  expect(await readEconomy(noScope, subject, destination)).toEqual({ kind: 'denied' });
});

test('a prediction order sends only current participant consent and retains exact matching terms on retry', async () => {
  const market = 'fixture:binary';
  const terms = { side: 'yes', stake: '9007199254740993', expectedOpposingStake: '23' } as const;
  const command = readCommand({ kind: 'place-prediction', market, ...terms, accountId: other });
  expect(command).toEqual({ kind: 'place-prediction', market, ...terms });
  expect(readCommand({ kind: 'place-prediction', market, ...terms, stake: '9223372036854775808' })).toBeNull();
  const attempts: unknown[] = [];
  const client = clientWith(async (request) => {
    const path = new URL(request.url).pathname;
    if (path === '/v1/viewerActions')
      return actionResponse(subject, ['prediction.read_market', 'prediction.place_order']);
    if (request.method === 'GET') return Response.json({ marketId: market });
    attempts.push([path, await request.json()]);
    if (attempts.length === 1) throw new Error('Connection closed after acceptance');
    return Response.json({ ...terms, status: 'waiting' });
  });
  expect(
    await readEconomy(client, subject, { kind: 'market', search: { panel: 'prediction', prediction: market } }),
  ).toMatchObject({ kind: 'prediction', admission: { prediction: true, placePrediction: true } });
  expect(await runEconomyCommand(client, command!)).toEqual({ kind: 'uncertain' });
  expect(await runEconomyCommand(client, command!)).toEqual({ kind: 'accepted', id: market });
  expect(attempts).toEqual([
    [`/v1/economy/prediction/${encodeURIComponent(market)}/orders`, terms],
    [`/v1/economy/prediction/${encodeURIComponent(market)}/orders`, terms],
  ]);
});

function commandStorage() {
  const entries = new Map<string, string>();
  return {
    get length() {
      return entries.size;
    },
    clear() {
      entries.clear();
    },
    key(index: number) {
      return [...entries.keys()][index] ?? null;
    },
    getItem(key: string) {
      return entries.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      entries.set(key, value);
    },
    removeItem(key: string) {
      entries.delete(key);
    },
  };
}

test('Wallet exposes only discovered shop actions and does not read private orders on landing', async () => {
  const calls: string[] = [];
  const client = clientWith((request) => {
    const path = new URL(request.url).pathname;
    calls.push(path);
    return path === '/v1/viewerActions'
      ? actionResponse(subject, ['wallet.list', 'asset_shop.browse', 'asset_shop.quote', 'asset_shop.file'])
      : Response.json({ balances: [], next: null });
  });
  expect(await readEconomy(client, subject, { kind: 'wallet', search: {} })).toMatchObject({
    kind: 'wallet',
    admission: {
      shop: { browse: true, buy: false, file: true, sales: false, decide: false, listing: false, credit: false },
    },
  });
  expect(calls).toEqual(['/v1/viewerActions', '/v1/economy/wallets']);
});

test('Catalogue checks buyer admission without reading offers or exposing a seller-only wallet', async () => {
  const calls: string[] = [];
  for (const operations of [
    ['wallet.list', 'asset_shop.sales'],
    ['asset_shop.browse'],
    ['wallet.list', 'asset_shop.browse', 'inventory.items'],
  ]) {
    const client = clientWith((request) => {
      calls.push(new URL(request.url).pathname);
      return actionResponse(subject, operations);
    });
    const targets = await readEconomyMenuDestinations(client, subject, undefined, true);
    expect(targets.map((entry) => entry.kind)).toEqual(
      operations.includes('wallet.list') && operations.includes('asset_shop.browse') ? ['wallet'] : [],
    );
  }
  expect(calls).toEqual(Array(3).fill('/v1/viewerActions'));
  const shopSubject = '0193d000-0000-7000-8000-000000000512';
  expect(walletSearch({ shopSubject })).toEqual({ shopSubject });
  expect(walletSearch({ shopSubject: 'untrusted text' })).toEqual({});
});

test('scheduled sale preserves exact basis points in UTC and clearing differs from keeping a sale', async () => {
  const sale = scheduledSale('0.29', '2027-02-28T05:10', '2027-03-01T05:10:12.38');
  expect(sale).toEqual({ bps: 29, startsAt: '2027-02-28T05:10:00.000Z', endsAt: '2027-03-01T05:10:12.380Z' });
  expect(scheduledSale('0.29', '2027-02-29T05:10', '2027-03-02T05:10')).toBeNull();
  expect(scheduledSale('100', '2027-02-28T05:10', '2027-03-02T05:10')).toBeNull();
  expect(scheduledSale('10', '2027-03-02T05:10', '2027-03-02T05:10')).toBeNull();
  const calls: unknown[] = [];
  const client = clientWith(async (request) => {
    calls.push(await request.json());
    return Response.json({ operation: 'listing', orders: [] });
  });
  const listing = { id: 'lamp', price: '2500', active: true, stamp: 'f'.repeat(64) };
  for (const edit of [{ sale }, { sale: null }, {}]) {
    await requestShop(client, { kind: 'listing', key: crypto.randomUUID(), ...listing, ...edit });
  }
  expect(calls).toEqual([{ ...listing, sale }, { ...listing, sale: null }, listing]);
});

test('shop checkout retains explicit consent, promotion code, exact quote and command key across an interrupted response', async () => {
  const storage = commandStorage();
  const command: ShopCommand = {
    kind: 'checkout',
    key: crypto.randomUUID(),
    ids: ['font'],
    code: 'QUAY_10',
    quote: 'a'.repeat(64),
    acceptTerms: true,
  };
  expect(v.safeParse(shopRequest, { ...command, acceptTerms: false }).success).toBe(false);
  expect(v.safeParse(shopRequest, { ...command, code: 'wrong space' }).success).toBe(false);
  expect(v.safeParse(shopRequest, { ...command, ids: ['font', 'font'] }).success).toBe(false);
  const reviewed = { ...command, display: { title: 'Quay font', assetId: 'CREDIT', scale: 2, total: '125' } };
  expect(pendingShopCommand(subject, storage).retain(reviewed)).toBe(true);
  expect(pendingShopCommand(other, storage).read()).toBeNull();
  const calls: unknown[] = [];
  const client = clientWith(async (request) => {
    calls.push([new URL(request.url).pathname, request.headers.get('idempotency-key'), await request.json()]);
    if (calls.length === 1) throw new Error('Lost receipt');
    return Response.json({ operation: 'checkout', orders: ['receipt'] });
  });
  expect(await requestShop(client, command)).toEqual({ kind: 'uncertain' });
  const retry = pendingShopCommand(subject, storage).read();
  expect(retry).toEqual(reviewed);
  expect(await requestShop(client, retry!)).toEqual({ kind: 'accepted', orders: ['receipt'] });
  const write = [
    '/v1/assetShop/checkout',
    JSON.stringify(command.key),
    { ids: command.ids, code: command.code, quote: command.quote, acceptTerms: true },
  ];
  expect(calls).toEqual([write, write]);
});

const owner = '0193d000-0000-7000-8000-000000000001';
const lamp: ShopSubmission['proposal'] = {
  id: 'lamp',
  title: 'Quay lamp',
  kind: 'asset',
  price: '200',
  version: '1.0',
  active: false,
  requires: [],
  productId: '0193d000-0000-7000-8000-000000000002',
  targetId: '0193d000-0000-7000-8000-000000000003',
  license: {
    name: 'Studio',
    terms: 'Credit the creator.',
    seats: 2,
    commercial: true,
    attribution: true,
    training: false,
    modify: true,
    redistribute: false,
  },
  files: [{ name: 'lamp.glb', size: 1, sha256: 'a'.repeat(64) }],
  creators: [{ accountId: owner, shareBps: 10000 }],
};

test('a direct Catalogue filter matches product or target IDs even when a different offer mentions that ID', () => {
  const offer = { ...lamp, active: true, stamp: 'f'.repeat(64), owned: false, sale: null };
  const otherOffer = { ...offer, id: 'other', owned: true, title: lamp.targetId, productId: owner, targetId: owner };
  const search = (query: string, owned = false) =>
    filterShopOffers([offer, otherOffer], { query, kind: 'asset', commercial: true, owned });
  expect(search(lamp.targetId)).toEqual([offer]);
  expect(search(lamp.productId)).toEqual([offer]);
  expect(search('QUAY')).toEqual([offer]);
  expect(search('QUAY', true)).toEqual([]);
});

test('a reviewed upload resumes from the stored offset only after the entire selection matches the pin', async () => {
  const { uploadAsset } = await import('../src/economy/asset-shop-upload');
  const file = new File([new Uint8Array(SHOP_CHUNK_BYTES), 'A'], 'lamp.glb');
  const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  const pin = { name: file.name, sha256, size: file.size };
  const row: ShopSubmission = {
    submissionId: crypto.randomUUID(),
    stamp: 'e'.repeat(64),
    accepted: [owner],
    assetId: 'credit',
    feeBps: 500,
    withdrawn: false,
    ready: false,
    files: [{ sha256, received: String(SHOP_CHUNK_BYTES) }],
    proposal: { ...lamp, files: [pin] },
  };
  const { submissionId, stamp, proposal } = row;
  const validate = (active: boolean) =>
    v.safeParse(shopRequest, {
      kind: 'publish',
      command: {
        kind: 'submit',
        submissionId,
        proposal: { ...proposal, active },
        expectedAssetId: row.assetId,
        expectedFeeBps: row.feeBps,
      },
    }).success;
  expect(validate(false)).toBe(true);
  expect(validate(true)).toBe(false);
  const uploads: unknown[] = [];
  const resume = (selection: File) =>
    uploadAsset(
      row,
      pin,
      selection,
      async (command) => {
        uploads.push(command);
        return { ...row, ready: true, files: [{ sha256, received: String(file.size) }] };
      },
      new AbortController().signal,
      () => {},
    );
  await expect(resume(new File(['B', file.slice(1)], file.name))).rejects.toThrow();
  expect(uploads).toEqual([]);
  await resume(file);
  expect(uploads).toEqual([{ kind: 'upload', stamp, submissionId, sha256, offset: SHOP_CHUNK_BYTES, data: 'QQ==' }]);
});
