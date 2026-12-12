import { afterAll, expect, test } from 'bun:test';
import { Pool } from 'pg';
import { createAuctionStore } from '../../src/economy/auction/store.ts';
import { createEconomyLedger } from '../../src/economy/ledger.ts';
import { reconcileBook } from '../../src/economy/storage/book-reconciliation.ts';
import { createNativeMarket } from '../../src/economy/storage/market-runner.ts';
import type { MarketStoreDatabase } from '../../src/economy/storage/market-store.ts';
import { bookFixtureDatabase } from './fixtures/book-reconciliation-native.ts';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must name the migrated test database');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
afterAll(() => pool.end());

const points = 'test-points';
const credit = 'test-decimal-credit';

function value<T>(result: { kind: 'ok'; value: T } | { kind: string }): T {
  if (result.kind !== 'ok' || !('value' in result)) throw new Error(`Expected success, got ${result.kind}`);
  return result.value;
}

async function cutoffAfter(milliseconds: number): Promise<string> {
  const result = await pool.query<{ cutoff: string }>(
    'SELECT (floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint + $1)::text AS cutoff',
    [milliseconds],
  );
  return result.rows[0]!.cutoff;
}

async function waitForCutoff(cutoff: string) {
  await pool.query(
    'SELECT pg_sleep(greatest(0, $1::double precision / 1000 - extract(epoch FROM clock_timestamp())) + 0.01)',
    [cutoff],
  );
}

async function fixture() {
  const bookId = `test:${crypto.randomUUID()}`;
  const itemHomeId = `item:${crypto.randomUUID()}`;
  const seller = crypto.randomUUID();
  const bidderA = crypto.randomUUID();
  const bidderB = crypto.randomUUID();
  const spectator = crypto.randomUUID();
  const feeAccountId = crypto.randomUUID();
  const admitted = new Set<string>([seller, bidderA, bidderB, spectator]);
  const unavailable = new Set<string>();
  const database = bookFixtureDatabase(pool);
  const ledger = createEconomyLedger(database, bookId);
  const market = createNativeMarket(database, { bookId, itemHomeId });

  function run(feeBps: bigint, policyVersion: bigint, db: MarketStoreDatabase = database) {
    return createAuctionStore(db, {
      bookId,
      itemHomeId,
      assetIds: [points, credit],
      feeAccountId,
      feeBps,
      policyVersion,
      async admit(_client, { accountId, recipientId }) {
        if (unavailable.has(accountId) || (recipientId && unavailable.has(recipientId))) return 'unavailable';
        if (!admitted.has(accountId)) return 'source_denied';
        if (recipientId && !admitted.has(recipientId)) return 'recipient_denied';
        return 'allowed';
      },
    });
  }

  for (const [assetId, scale, amount] of [
    [points, 0, '80'],
    [credit, 2, '125'],
  ] as const) {
    value(await ledger.provisionAsset({ id: assetId, scale, transferable: true }));
    for (const accountId of [bidderA, bidderB])
      value(await ledger.issue({ assetId, accountId, amount, operationId: `issue:${assetId}:${accountId}` }));
  }

  async function item(itemId: string) {
    value(await market.item.register({ itemId, holderId: seller, marketable: true }));
    return itemId;
  }

  async function balance(accountId: string, assetId: string, posted: string, held: string, available: string) {
    expect(value(await ledger.readBalance({ accountId, assetId }))).toMatchObject({ posted, held, available });
  }

  async function settle(owner: ReturnType<typeof run>) {
    await owner.sweep(16);
    for (let phase = 0; phase < 6; phase++) expect((await market.sweep(16)).retry).toEqual([]);
    await owner.sweep(16);
  }

  return {
    run,
    item,
    ledger,
    market,
    bookId,
    itemHomeId,
    database,
    seller,
    bidderA,
    bidderB,
    spectator,
    feeAccountId,
    admitted,
    unavailable,
    balance,
    settle,
  };
}

test('native auctions freeze each currency and fee policy, release losers and replay one settlement per asset', async () => {
  const f = await fixture();
  const firstOwner = f.run(275n, 7n);
  const currentOwner = f.run(0n, 8n);
  const creditItem = await f.item('decimal-copy');
  const pointItem = await f.item('point-copy');
  const closesAt = await cutoffAfter(4000);
  const oldTerms = {
    accountId: f.seller,
    itemId: creditItem,
    generation: '1',
    assetId: credit,
    openingAmount: '89',
    feePolicyVersion: '7',
    closesAt,
    operationId: 'list-credit',
  };
  const { auctionId } = value(await firstOwner.createAuction(oldTerms));
  expect(value(await currentOwner.createAuction(oldTerms))).toEqual({ auctionId });
  const stale = await currentOwner.createAuction({ ...oldTerms, itemId: pointItem, operationId: 'stale-policy' });
  expect(stale.kind).not.toBe('ok');
  const { auctionId: pointAuctionId } = value(
    await currentOwner.createAuction({
      ...oldTerms,
      itemId: pointItem,
      assetId: points,
      openingAmount: '35',
      feePolicyVersion: '8',
      operationId: 'list-points',
    }),
  );

  expect(value(await currentOwner.readAuctionOptions({ accountId: f.seller }))).toMatchObject({
    assets: expect.arrayContaining([
      { assetId: points, scale: 0 },
      { assetId: credit, scale: 2 },
    ]),
    feePolicyVersion: '8',
    feeBps: '0',
    feeAccountId: f.feeAccountId,
  });
  const wrong = await currentOwner.placeBid({
    accountId: f.bidderA,
    auctionId,
    assetId: points,
    amount: '100',
    operationId: 'wrong',
  });
  expect(wrong.kind).not.toBe('ok');
  await f.balance(f.bidderA, points, '80', '0', '80');
  await f.balance(f.bidderA, credit, '125', '0', '125');

  const bidInCredit = (accountId: string, amount: string, operationId: string) =>
    currentOwner.placeBid({ accountId, auctionId, assetId: credit, amount, operationId });
  const pointBid = (accountId: string, amount: string, operationId: string) =>
    currentOwner.placeBid({ accountId, auctionId: pointAuctionId, assetId: points, amount, operationId });
  expect(await bidInCredit(f.spectator, '125', 'unfunded')).toMatchObject({ kind: 'insufficient_funds' });
  value(await bidInCredit(f.bidderA, '100', 'open-a'));
  const earlierAt125 = value(await bidInCredit(f.bidderB, '125', 'open-b'));
  expect(earlierAt125).toMatchObject({ amount: '125', feeAmount: '3', sellerAmount: '122' });
  const raised = value(await bidInCredit(f.bidderA, '125', 'raise-a'));
  expect(raised.bidId).not.toBe(earlierAt125.bidId);
  expect(value(await bidInCredit(f.bidderA, '125', 'raise-a'))).toEqual(raised);
  expect((await bidInCredit(f.bidderA, '125', 'same-amount')).kind).not.toBe('ok');
  expect(
    (await currentOwner.cancelAuction({ accountId: f.seller, auctionId, operationId: 'late-cancel' })).kind,
  ).not.toBe('ok');
  value(await pointBid(f.bidderB, '50', 'point-b'));
  expect(value(await pointBid(f.bidderA, '51', 'point-a'))).toMatchObject({ feeAmount: '0', sellerAmount: '51' });
  await f.balance(f.bidderA, credit, '125', '125', '0');
  await f.balance(f.bidderB, credit, '125', '125', '0');

  const visible = value(await currentOwner.readAuction({ accountId: f.spectator, auctionId }));
  expect(visible).toMatchObject({
    status: 'open',
    assetId: credit,
    scale: 2,
    feePolicyVersion: '7',
    feeBps: '275',
    ownBid: null,
    settlement: null,
  });
  expect(JSON.stringify(visible)).not.toContain(earlierAt125.bidId);
  expect(value(await currentOwner.readAuction({ accountId: f.bidderA, auctionId })).ownBid?.bidId).toBe(raised.bidId);

  await waitForCutoff(closesAt);
  let lostResponse = false;
  const droppedResponse: MarketStoreDatabase = {
    ...f.database,
    async transaction(work) {
      const result = await f.database.transaction(work);
      if (!lostResponse) {
        lostResponse = true;
        throw new Error('Injected loss after the close transaction commits');
      }
      return result;
    },
  };
  await f
    .run(0n, 8n, droppedResponse)
    .closeAuction(auctionId)
    .catch(() => null);
  expect(lostResponse).toBe(true);
  await Promise.all([currentOwner.closeAuction(auctionId), currentOwner.closeAuction(auctionId)]);
  expect((await bidInCredit(f.bidderA, '126', 'after-cutoff')).kind).not.toBe('ok');
  await f.settle(currentOwner);

  expect(value(await currentOwner.readAuction({ accountId: f.seller, auctionId }))).toMatchObject({
    status: 'sold',
    feePolicyVersion: '7',
    ownBid: null,
    settlement: {
      tradeId: earlierAt125.bidId,
      status: 'completed',
      amount: '125',
      feeAmount: '3',
      sellerAmount: '122',
    },
  });
  expect(value(await currentOwner.readAuction({ accountId: f.bidderA, auctionId }))).toMatchObject({
    ownBid: { status: 'refunded' },
    settlement: null,
  });
  expect(value(await currentOwner.readAuction({ accountId: f.seller, auctionId: pointAuctionId }))).toMatchObject({
    status: 'sold',
    assetId: points,
    scale: 0,
    feePolicyVersion: '8',
    settlement: { status: 'completed', amount: '51', feeAmount: '0', sellerAmount: '51' },
  });
  expect(await f.market.item.readItem(creditItem)).toMatchObject({ holderId: f.bidderB, generation: 2n });
  expect(await f.market.item.readItem(pointItem)).toMatchObject({ holderId: f.bidderA, generation: 2n });
  await f.settle(currentOwner);
  await f.balance(f.bidderA, credit, '125', '0', '125');
  await f.balance(f.bidderB, credit, '0', '0', '0');
  await f.balance(f.seller, credit, '122', '0', '122');
  await f.balance(f.feeAccountId, credit, '3', '0', '3');
  await f.balance(f.bidderA, points, '29', '0', '29');
  await f.balance(f.bidderB, points, '80', '0', '80');
  await f.balance(f.seller, points, '51', '0', '51');
  await f.balance(f.feeAccountId, points, '0', '0', '0');
  expect(await reconcileBook(f.database, { bookId: f.bookId, deadline: Date.now() + 5000 })).toMatchObject({
    kind: 'consistent',
    findingCount: 0,
    assets: expect.arrayContaining([
      expect.objectContaining({ assetId: credit, journalNet: '0' }),
      expect.objectContaining({ assetId: points, journalNet: '0' }),
    ]),
  });
}, 30_000);

test('native cutoff rejects a waiting bid, falls back after revocation and replays no-sale custody', async () => {
  const f = await fixture();
  const owner = f.run(0n, 1n);
  const [fallbackItem, noSaleItem, cancelItem] = await Promise.all([
    f.item('fallback-copy'),
    f.item('no-sale-copy'),
    f.item('cancelled-copy'),
  ]);
  const closesAt = await cutoffAfter(3000);
  async function create(itemId: string, assetId: string) {
    return value(
      await owner.createAuction({
        accountId: f.seller,
        itemId,
        assetId,
        generation: '1',
        operationId: itemId,
        openingAmount: '20',
        feePolicyVersion: '1',
        closesAt,
      }),
    ).auctionId;
  }
  const auctionId = await create(fallbackItem, points);
  const noSaleId = await create(noSaleItem, credit);
  const cancelledId = await create(cancelItem, points);
  const cancel = { accountId: f.seller, operationId: 'cancel-first', auctionId: cancelledId };
  expect(value(await owner.cancelAuction(cancel))).toEqual({ auctionId: cancelledId });
  expect(value(await owner.cancelAuction(cancel))).toEqual({ auctionId: cancelledId });

  const leaderBid = { accountId: f.bidderA, auctionId, assetId: points, amount: '60', operationId: 'leader' };
  value(await owner.placeBid(leaderBid));
  const fallback = value(
    await owner.placeBid({ ...leaderBid, accountId: f.bidderB, amount: '59', operationId: 'runner-up' }),
  );
  value(
    await owner.placeBid({
      accountId: f.bidderB,
      auctionId: noSaleId,
      assetId: credit,
      amount: '70',
      operationId: 'no-sale-bid',
    }),
  );

  const blocker = await pool.connect();
  try {
    await blocker.query('BEGIN');
    await blocker.query(
      'SELECT 1 FROM economy.auction WHERE book_id = $1 AND item_home_id = $2 AND auction_id = $3 FOR UPDATE',
      [f.bookId, f.itemHomeId, auctionId],
    );
    const waiting = Promise.withResolvers<void>();
    const routed: MarketStoreDatabase = {
      read: f.database.read,
      transaction: (work) =>
        f.database.transaction((client) => {
          const query = client.query.bind(client) as (sql: string, args?: readonly unknown[]) => Promise<unknown>;
          return work({
            query: ((sql: string, args?: readonly unknown[]) => {
              const result = query(sql, args);
              if (sql.includes('FROM economy.auction') && sql.includes('FOR UPDATE')) waiting.resolve();
              return result;
            }) as typeof client.query,
          });
        }),
    };
    const bid = f.run(0n, 1n, routed).placeBid({ ...leaderBid, amount: '61', operationId: 'cutoff-race' });
    await Promise.race([
      waiting.promise,
      bid.then(() => {
        throw new Error('Bid returned before taking the auction lock');
      }),
    ]);
    expect(Number(await cutoffAfter(0))).toBeLessThan(Number(closesAt));
    await waitForCutoff(closesAt);
    await blocker.query('COMMIT');
    expect((await bid).kind).not.toBe('ok');
  } finally {
    await blocker.query('ROLLBACK');
    blocker.release();
  }
  await f.balance(f.bidderA, points, '80', '60', '20');
  f.unavailable.add(f.bidderA);
  expect(await owner.closeAuction(auctionId)).toEqual({ kind: 'unavailable' });
  await f.balance(f.bidderA, points, '80', '60', '20');
  f.unavailable.delete(f.bidderA);
  f.admitted.delete(f.bidderA);
  expect(await owner.placeBid(leaderBid)).toEqual({ kind: 'source_denied' });
  expect(value(await owner.closeAuction(auctionId))).toBe('settling');

  f.admitted.delete(f.seller);
  expect(value(await owner.closeAuction(noSaleId))).toBe('no_sale');
  await f.settle(owner);
  expect(value(await owner.readAuction({ accountId: f.bidderB, auctionId }))).toMatchObject({
    status: 'sold',
    settlement: { tradeId: fallback.bidId, amount: '59', status: 'completed' },
  });
  expect(value(await owner.readAuction({ accountId: f.bidderB, auctionId: noSaleId }))).toMatchObject({
    status: 'no_sale',
    ownBid: { status: 'refunded' },
    settlement: null,
  });
  await f.balance(f.bidderA, points, '80', '0', '80');
  await f.balance(f.bidderB, points, '21', '0', '21');
  await f.balance(f.bidderB, credit, '125', '0', '125');
  for (const itemId of [noSaleItem, cancelItem]) {
    expect(await f.market.item.readItem(itemId)).toMatchObject({ generation: 1n, holderId: f.seller });
    expect(
      await f.market.item.reserveListing({
        bookId: f.bookId,
        itemId,
        holderId: f.seller,
        generation: 1n,
        reservationId: `fixed:${itemId}`,
        listingId: `fixed:${itemId}`,
        protectedUntil: BigInt(Date.now() + 60_000),
      }),
    ).toMatchObject({ kind: 'ok' });
  }
  expect(value(await owner.closeAuction(noSaleId))).toBe('no_sale');
  expect(value(await owner.closeAuction(cancelledId))).toBe('cancelled');
  expect(await f.market.item.readItem(fallbackItem)).toMatchObject({ generation: 2n, holderId: f.bidderB });
}, 30_000);
