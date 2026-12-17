import { createKernelClient } from '@rezics/client';
import { expect, test } from 'bun:test';
import * as v from 'valibot';
import { pendingShopCommand, shopRequest, type ShopCommand } from '../src/economy/asset-shop';
import { requestShop } from '../src/economy/asset-shop-native';
import { economyHref, marketSearch, walletSearch, walletStatementEntryHref } from '../src/economy/address';
import { formatEconomyAmount } from '../src/economy/amount';
import { pendingCommand, readCommand, type PlaceOrder } from '../src/economy/commands';
import { readEconomy, readEconomyMenuDestination, runEconomyCommand } from '../src/economy/native';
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

test('the account menu chooses an admitted landing without reading wallets, orders or trades', async () => {
  const cases = [
    { operations: ['wallet.list', 'market.read_listings'], href: '/en/economy/wallet' },
    { operations: ['spot.list_instruments', 'market.read_listings'], href: '/en/economy/market' },
    { operations: ['market.read_listings'], href: '/en/economy/market?panel=items' },
    { operations: ['market.read_auctions'], href: '/en/economy/market?panel=auctions' },
    { operations: ['wallet.read_statement', 'market.read_trades', 'prediction.read_market'], href: null },
    { operations: [], href: null },
  ];
  for (const { operations, href } of cases) {
    const calls: string[] = [];
    const client = clientWith(async (request) => {
      calls.push(`${request.method} ${new URL(request.url).pathname}`);
      expect(await request.json()).toEqual({ resources: [{ type: 'access.account', id: subject }] });
      return actionResponse(subject, operations);
    });
    const target = await readEconomyMenuDestination(client, subject);
    expect(target ? economyHref('en', target) : null).toBe(href);
    expect(calls).toEqual(['POST /v1/viewerActions']);
  }
  const differentViewer = clientWith(() => actionResponse(other, ['wallet.list', 'market.read_listings']));
  expect(await readEconomyMenuDestination(differentViewer, subject)).toBeNull();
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

test('shop checkout retains explicit consent, exact quote and command key across an interrupted response', async () => {
  const storage = commandStorage();
  const command: ShopCommand = {
    kind: 'checkout',
    key: crypto.randomUUID(),
    ids: ['font'],
    quote: 'a'.repeat(64),
    acceptTerms: true,
  };
  expect(v.safeParse(shopRequest, { ...command, acceptTerms: false }).success).toBe(false);
  expect(v.safeParse(shopRequest, { ...command, ids: ['font', 'font'] }).success).toBe(false);
  expect(pendingShopCommand(subject, storage).retain(command)).toBe(true);
  expect(pendingShopCommand(other, storage).read()).toBeNull();
  const calls: unknown[] = [];
  const client = clientWith(async (request) => {
    calls.push([new URL(request.url).pathname, request.headers.get('idempotency-key'), await request.json()]);
    if (calls.length === 1) throw new Error('Lost receipt');
    return Response.json({ operation: 'checkout', orders: ['receipt'] });
  });
  expect(await requestShop(client, command)).toEqual({ kind: 'uncertain' });
  const retry = pendingShopCommand(subject, storage).read();
  expect(retry).toEqual(command);
  expect(await requestShop(client, retry!)).toEqual({ kind: 'accepted', orders: ['receipt'] });
  const write = [
    '/v1/assetShop/checkout',
    JSON.stringify(command.key),
    { ids: command.ids, quote: command.quote, acceptTerms: true },
  ];
  expect(calls).toEqual([write, write]);
});
