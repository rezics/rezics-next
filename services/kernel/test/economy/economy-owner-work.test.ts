import { randomUUID } from 'node:crypto';
import { afterAll, expect, test } from 'bun:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { Pool, type PoolClient } from 'pg';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { createAccess } from '../../src/access/index.ts';
import { readReceiptKeyRing } from '../../src/command/receipt-key.ts';
import { createNativeEconomyDatabase, createNativeEconomyLedger } from '../../src/composition/economy.ts';
import { createEconomyOwnerPages, economyOwnerWorkModule } from '../../src/composition/economy-owner-work.ts';
import { economyTestFundingWorkModule } from '../../src/composition/economy-test-funding-work.ts';
import { withQueryAccounting } from '../../src/database/pool.ts';
import { createNativeEconomySpot } from '../../src/composition/economy-spot.ts';
import { withCommittedSpotWake } from '../../src/composition/economy-spot-wake.ts';
import type { SpotAccessPort } from '../../src/economy/spot-routes.ts';
import type { AssetProgram } from '../../src/economy/contract.ts';
import { advanceEconomyOwnerPage, createEconomyLedger } from '../../src/economy/ledger.ts';
import { marketTradeStatus } from '../../src/economy/market/trade.ts';
import { createNativeMarket } from '../../src/economy/storage/market-runner.ts';
import type { MarketStoreDatabase } from '../../src/economy/storage/market-store.ts';
import { claimSpotMatches, createSpotStore, signalSpotMatch } from '../../src/economy/storage/spot-store.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { createWorkClient } from '../../src/work/client.ts';
import type { WorkContext } from '../../src/work/registry.ts';
import { workerTestEnv } from '../support/worker-env.ts';
import { openBroadEconomyAdmission } from './fixtures/broad-admission.ts';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must name the migrated test database');
const databaseUrl = process.env.DATABASE_URL;
const pool = new Pool({ connectionString: databaseUrl });
afterAll(() => pool.end());

function value<T>(result: { kind: 'ok'; value: T } | { kind: string }): T {
  if (result.kind !== 'ok' || !('value' in result)) throw new Error(`Expected success, received ${result.kind}`);
  return result.value;
}

function pages(bookId: string, itemHomeId?: string, node = 'worker-test') {
  return createEconomyOwnerPages(pool, {
    KERNEL_ECONOMY_BOOK_ID: bookId,
    KERNEL_ECONOMY_NODE: node,
    KERNEL_ECONOMY_MARKET_ITEM_HOME_ID: itemHomeId,
  })!;
}

async function makeDue(bookId: string, lane: string) {
  const updated = await pool.query(
    "UPDATE economy.owner_page SET next_run = statement_timestamp() - interval '1 second' WHERE book_id = $1 AND lane = $2",
    [bookId, lane],
  );
  expect(updated.rowCount).toBe(1);
}

async function spotFixture(bookId: string, seller: string = randomUUID()) {
  const ledger = createNativeEconomyLedger(pool, bookId);
  const store = createSpotStore(createNativeEconomyDatabase(pool), bookId);
  const buyer = randomUUID();
  const feeAccountId = randomUUID();
  for (const id of ['base', 'quote']) value(await ledger.provisionAsset({ id, scale: 0, transferable: true }));
  value(await ledger.issue({ accountId: seller, assetId: 'base', amount: '100', operationId: 'base-opening' }));
  value(await ledger.issue({ accountId: buyer, assetId: 'quote', amount: '100', operationId: 'quote-opening' }));

  async function provisionInstrument(id: string) {
    value(
      await store.provision({
        id,
        ledgerBookId: bookId,
        policyVersion: 1n,
        baseAssetId: 'base',
        quoteAssetId: 'quote',
        baseUnitsPerLot: 1n,
        quoteUnitsPerPriceTick: 1n,
        makerFeeBps: 0n,
        takerFeeBps: 0n,
        feeAccountId,
      }),
    );
  }

  async function acceptSell(id: string) {
    await provisionInstrument(id);
    value(await store.place(id, { orderId: 'ask', accountId: seller, side: 'sell', price: 10n, lots: 1n }));
  }

  async function acceptCross(id: string) {
    await acceptSell(id);
    value(await store.match(id, value(await store.readBook(id)).revision));
    value(await store.place(id, { orderId: 'bid', accountId: buyer, side: 'buy', price: 10n, lots: 1n }));
  }

  return { ledger, store, buyer, seller, provisionInstrument, acceptSell, acceptCross };
}

async function marketFixture(bookId: string, itemHomeId: string) {
  const database: MarketStoreDatabase = {
    read: (work) => work(pool),
    async transaction<T>(work: (client: Pick<PoolClient, 'query'>) => Promise<T>) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await work(client);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
  };
  const owners = createNativeMarket(database, { bookId, itemHomeId });
  const ledger = createNativeEconomyLedger(pool, bookId);
  const buyer = randomUUID();
  const seller = randomUUID();
  const fee = randomUUID();
  const price = {
    ledgerBookId: bookId,
    assetId: 'credit',
    units: 50n,
    feeAccountId: fee,
    policyVersion: 1n,
    feeBps: 2500n,
  };
  value(await ledger.provisionAsset({ id: price.assetId, scale: 0, transferable: true }));
  value(await ledger.issue({ accountId: buyer, assetId: price.assetId, amount: '100', operationId: 'credit-opening' }));
  const item = { itemId: 'item', homeId: itemHomeId, holderId: seller, generation: 1n, reservationId: 'item-hold' };
  const protectedUntil = BigInt(Date.now() + 60_000);
  value(await owners.item.register({ itemId: item.itemId, holderId: seller, marketable: true }));
  value(await owners.item.reserveListing({ ...item, bookId, listingId: 'listing', protectedUntil }));
  value(await owners.market.open({ item, listingId: 'listing', expiresAt: protectedUntil, price }));
  value(
    await owners.market.purchase('listing', 0n, {
      tradeId: 'trade',
      buyerId: buyer,
      prepareUntil: protectedUntil - 100n,
    }),
  );
  return { ...owners, ledger, buyer, seller, fee, itemId: item.itemId, assetId: price.assetId };
}

async function expiryIn(milliseconds: number): Promise<string> {
  const result = await pool.query<{ expiresAt: Date }>(
    `SELECT clock_timestamp() + $1::integer * interval '1 millisecond' AS "expiresAt"`,
    [milliseconds],
  );
  return result.rows[0]!.expiresAt.toISOString();
}

async function waitForExpiry(expiresAt: string) {
  await pool.query('SELECT pg_sleep(greatest(extract(epoch FROM ($1::timestamptz - clock_timestamp())), 0) + 0.02)', [
    expiresAt,
  ]);
}

async function awardPromotion(bookId: string, id: string, expiresAt: string, accounts: readonly string[]) {
  const ledger = createNativeEconomyLedger(pool, bookId);
  const policy = {
    id,
    scale: 0,
    transferable: false,
    programId: `programme-${id}`,
    version: '1',
    issuanceSource: 'promotion',
    supplyCap: '1000',
    redeemable: true,
    expiresAt,
  } satisfies AssetProgram;
  value(await ledger.provisionAssetProgram(policy));
  for (const accountId of accounts) {
    const award = { assetId: id, accountId, issuanceSource: policy.issuanceSource };
    value(await ledger.enrollAssetProgramRecipient(award));
    value(await ledger.issueProgramUnits({ ...award, sourceReference: accountId, amount: '7' }));
  }
  return ledger;
}

test('absent Economy bindings remove only their own schedules and leave native obligations untouched', async () => {
  const bookId = `economy:${randomUUID()}`;
  const itemHomeId = `item:${randomUUID()}`;
  const f = await spotFixture(bookId);
  await f.acceptSell('unconfigured');
  const purchase = await marketFixture(bookId, itemHomeId);
  const expiresAt = await expiryIn(1500);
  const credit = { accountId: randomUUID(), assetId: 'promotion' };
  const creditLedger = await awardPromotion(bookId, credit.assetId, expiresAt, [credit.accountId]);
  expect(await creditLedger.expireProgramCredits(credit)).toEqual({ kind: 'invalid_operation' });
  await waitForExpiry(expiresAt);
  const client = await createWorkClient(databaseUrl);
  const neighbor = `economy-test-neighbor-${randomUUID()}`;
  try {
    const schedules = [
      ['economy.spot.ownerWork.every-10-seconds', 'economy.spot.ownerWork'],
      ['economy.market.ownerWork.every-10-seconds', 'economy.market.ownerWork'],
      ['economy.creditExpiry.every-10-seconds', 'economy.creditExpiry'],
      ['economy.testFunding.every-10-seconds', 'economy.testFunding.dispatch'],
    ] as const;
    await client.applySchedules(
      [...schedules, [neighbor, 'unrelated.inventory'] as const].map(([scheduleName, workflowName]) => ({
        scheduleName,
        workflowName,
        queueName: 'maintenance',
        schedule: '*/10 * * * * *',
        context: { bookId, node: 'worker-test', itemHomeId },
      })),
    );
    const disabled = {
      pool,
      client,
      env: {},
      addService() {
        throw new Error('Unexpected Economy service without a configured owner');
      },
    } as unknown as WorkContext;
    for (const module of [economyOwnerWorkModule, economyTestFundingWorkModule]) {
      await module.register({ ...disabled, drainOriginals: true });
    }
    for (const [name] of schedules) expect(await client.getSchedule(name)).toBeTruthy();
    for (const module of [economyOwnerWorkModule, economyTestFundingWorkModule]) await module.register(disabled);
    for (const [name] of schedules) expect(await client.getSchedule(name)).toBeFalsy();
    expect((await client.getSchedule(neighbor))?.status).toBe('ACTIVE');
    const [name] = schedules[0];
    await client.applySchedules([
      {
        scheduleName: name,
        workflowName: 'unrelated.inventory',
        queueName: 'maintenance',
        schedule: '17 0 29 2 *',
        context: {},
      },
    ]);
    try {
      await expect(economyOwnerWorkModule.register(disabled)).rejects.toThrow('Unexpected owner');
      expect((await client.getSchedule(name))?.workflowName).toBe('unrelated.inventory');
    } finally {
      await client.deleteSchedule(name);
    }
  } finally {
    await client.deleteSchedule(neighbor);
    await client.close();
  }
  expect(value(await f.store.readOwnOrder('unconfigured', 'ask', f.seller)).status).toBe('matching');
  expect(value(await f.ledger.readBalance({ accountId: f.seller, assetId: 'base' })).held).toBe('1');
  expect(await purchase.market.readTrade('trade')).toMatchObject({ revision: 0n, decision: null, receipts: {} });
  expect(value(await creditLedger.readBalance(credit))).toMatchObject({ posted: '7', restricted: '7', available: '0' });
  expect(value(await creditLedger.readStatement({ ...credit, limit: 2 })).entries.map(({ kind }) => kind)).toEqual([
    'issue',
  ]);
});

test('a replaced owner lease cannot overwrite a recovered cursor and a failed page retries the same key', async () => {
  const owner = { book: randomUUID(), lane: 'matches' } as const;
  let calls = 0;
  const step = async () => {
    calls++;
    return { afterInstrument: 'recovered' };
  };
  await advanceEconomyOwnerPage(pool, owner, async () => {
    expect(await advanceEconomyOwnerPage(pool, owner, step)).toBe(false);
    expect(calls).toBe(0);
    await makeDue(owner.book, owner.lane);
    expect(await advanceEconomyOwnerPage(pool, owner, step)).toBe(true);
    return { afterInstrument: 'obsolete' };
  });
  expect(calls).toBe(1);
  await expect(
    advanceEconomyOwnerPage(pool, owner, async ({ afterInstrument }) => {
      expect(afterInstrument).toBe('recovered');
      throw new Error('lost checkout');
    }),
  ).rejects.toThrow('lost checkout');
  await makeDue(owner.book, owner.lane);
  expect(
    await advanceEconomyOwnerPage(pool, owner, async ({ afterInstrument }) => {
      expect(afterInstrument).toBe('recovered');
      return null;
    }),
  ).toBe(false);
});

test('a waiting expiry claim reads the recipient committed by the previous page', async () => {
  const book = randomUUID();
  const accountId = randomUUID();
  const assetId = 'expiry-handoff';
  const expiresAt = await expiryIn(60_000);
  await awardPromotion(book, assetId, expiresAt, [accountId]);
  const worker = new Pool({ connectionString: databaseUrl, max: 1 });
  const writer = await pool.connect();
  try {
    const { pid } = (await worker.query('SELECT pg_backend_pid() AS pid')).rows[0];
    await writer.query('BEGIN');
    await writer.query(
      `INSERT INTO economy.owner_page (book_id, lane, scope, next_run, credit_asset, credit_expires_at)
       VALUES ($1, 'expiry', '', statement_timestamp(), $2, $3)`,
      [book, assetId, expiresAt],
    );
    await writer.query(
      'UPDATE economy.asset_program_recipient SET expiry_cursor = true WHERE book_id = $1 AND asset_id = $2 AND account_id = $3',
      [book, assetId, accountId],
    );
    let observed: string | null = null;
    const turn = advanceEconomyOwnerPage(worker, { book, lane: 'expiry' }, async (cursor) => {
      observed = cursor.afterAccount;
      return null;
    });
    const deadline = Date.now() + 1000;
    let blocked = false;
    do {
      const row = await writer.query('SELECT pg_backend_pid() = ANY(pg_blocking_pids($1)) AS blocked', [pid]);
      blocked = row.rows[0].blocked;
      if (!blocked) await Bun.sleep(5);
    } while (!blocked && Date.now() < deadline);
    await writer.query('COMMIT');
    await turn;
    expect(blocked).toBe(true);
    expect(observed).toBe(accountId);
  } catch (error) {
    await writer.query('ROLLBACK');
    throw error;
  } finally {
    writer.release();
    await worker.end();
  }
});

test('the configured worker settles real spot and market work and pages past an individual match failure', async () => {
  const bookId = `economy:${randomUUID()}`;
  const itemHomeId = `item:${randomUUID()}`;
  const f = await spotFixture(bookId);
  await f.acceptCross('aaa');
  const reservation = await pool.query<{ reservation_id: string }>(
    'SELECT reservation_id::text FROM economy.spot_order WHERE book_id = $1 AND instrument_id = $2 AND order_id = $3',
    [bookId, 'aaa', 'bid'],
  );
  // Interrupt one admitted match by closing its funding hold through the trusted fixture ledger.
  value(
    await f.ledger.release({
      accountId: f.buyer,
      assetId: 'quote',
      holdId: reservation.rows[0]!.reservation_id,
      operationId: 'interrupted',
    }),
  );
  for (let index = 0; index < 31; index++) await f.acceptSell(`entry-${String(index).padStart(2, '0')}`);
  await f.acceptCross('zzz');
  const purchase = await marketFixture(bookId, itemHomeId);
  const first = pages(bookId, itemHomeId);
  expect(await first.matches()).toBe(true);
  expect(value(await f.store.readOwnOrder('zzz', 'bid', f.buyer)).status).toBe('matching');
  const resumed = pages(bookId, itemHomeId);
  expect(await resumed.matches()).toBe(false);
  await resumed.fills();
  for (let pass = 0; pass < 4; pass++) {
    if (pass) await makeDue(bookId, 'market');
    await resumed.market!();
  }

  expect(value(await f.store.readOwnOrder('aaa', 'bid', f.buyer)).status).toBe('matching');
  expect(value(await f.store.readOwnOrder('entry-30', 'ask', f.seller)).status).toBe('resting');
  expect(value(await f.store.readOwnOrder('zzz', 'bid', f.buyer)).status).toBe('filled');
  expect((await pool.query('SELECT 1 FROM economy.spot_settlement WHERE book_id = $1', [bookId])).rowCount).toBe(1);
  expect(value(await f.ledger.readBalance({ accountId: f.buyer, assetId: 'base' }))).toMatchObject({
    posted: '1',
    held: '0',
  });
  expect(value(await f.ledger.readBalance({ accountId: f.buyer, assetId: 'quote' }))).toMatchObject({
    posted: '90',
    held: '0',
  });

  const trade = await purchase.market.readTrade('trade');
  expect(trade && marketTradeStatus(trade)).toBe('completed');
  expect(await purchase.item.readItem(purchase.itemId)).toMatchObject({
    holderId: purchase.buyer,
    generation: 2n,
  });
  for (const [accountId, posted] of [
    [purchase.buyer, '50'],
    [purchase.seller, '38'],
    [purchase.fee, '12'],
  ] as const) {
    expect(value(await purchase.ledger.readBalance({ accountId, assetId: purchase.assetId }))).toMatchObject({
      posted,
      held: '0',
    });
  }
});

test('promotional expiry advances account and programme pages past a blocked position and posts each credit once', async () => {
  const bookId = `economy:${randomUUID()}`;
  const otherBook = `economy:${randomUUID()}`;
  const retiredAt = await expiryIn(-1000);
  for (let index = 0; index < 96; index++) {
    const assetId = `archived-${index}`;
    const archived = await awardPromotion(bookId, assetId, retiredAt, []);
    if (!value(await archived.retireExpiredAssetProgram(assetId))) throw new Error('Historical programme stayed ready');
  }
  const accounts = Array.from({ length: 33 }, () => randomUUID()).sort();
  const first = { assetId: 'credits-a', accountId: accounts[0]! };
  const second = { assetId: 'credits-b', accountId: first.accountId };
  const future = { assetId: 'credits-future', accountId: first.accountId };
  const expiresAt = await expiryIn(3500);
  const ledger = await awardPromotion(bookId, first.assetId, expiresAt, accounts);
  await awardPromotion(bookId, second.assetId, expiresAt, [second.accountId]);
  await awardPromotion(bookId, 'credits-empty', expiresAt, []);
  await awardPromotion(bookId, future.assetId, await expiryIn(120_000), [future.accountId]);
  const otherLedger = await awardPromotion(otherBook, first.assetId, expiresAt, [first.accountId]);

  expect(await ledger.nextExpiredAssetProgram()).toEqual({ kind: 'ok', value: null });
  expect(await ledger.expireProgramCredits(first)).toEqual({ kind: 'invalid_operation' });
  await waitForExpiry(expiresAt);
  expect(value(await ledger.readBalance(first))).toMatchObject({ posted: '7', restricted: '7', available: '0' });

  const locked = await pool.connect();
  try {
    await locked.query('BEGIN');
    await locked.query(
      'SELECT 1 FROM economy.position WHERE book_id = $1 AND asset_id = $2 AND account_id = $3 FOR UPDATE',
      [bookId, first.assetId, first.accountId],
    );
    expect(await pages(bookId).expiry()).toBe(true);
    const markers = async () =>
      (
        await pool.query(
          'SELECT account_id::text FROM economy.asset_program_recipient WHERE book_id = $1 AND expiry_cursor',
          [bookId],
        )
      ).rows;
    expect(await markers()).toEqual([{ account_id: accounts[31] }]);
    // Each call creates a new worker. Only the native programme and recipient marker survive.
    expect(await pages(bookId).expiry()).toBe(true);
    expect(await markers()).toEqual([]);
    expect(await pages(bookId).expiry()).toBe(true);
    expect(await pages(bookId).expiry()).toBe(false);
    const pending = await pool.query(
      'SELECT asset_id FROM economy.asset_program_expiry WHERE book_id = $1 AND retired_at IS NULL ORDER BY asset_id',
      [bookId],
    );
    expect(pending.rows.map((row) => row.asset_id)).toEqual([first.assetId, future.assetId]);
  } finally {
    await locked.query('ROLLBACK');
    locked.release();
  }
  await makeDue(bookId, 'expiry');
  expect(await pages(bookId).expiry()).toBe(false);
  await makeDue(bookId, 'expiry');
  expect(await pages(bookId).expiry()).toBe(false);

  const { rows } = await pool.query<{ assetId: string; count: number }>(
    `SELECT asset_id AS "assetId", count(*)::int AS count FROM economy.journal WHERE book_id = $1 AND kind = 'credit_expiry'
     GROUP BY asset_id ORDER BY asset_id`,
    [bookId],
  );
  expect(rows).toEqual([
    { assetId: first.assetId, count: 33 },
    { assetId: second.assetId, count: 1 },
  ]);
  expect(value(await ledger.readStatement({ ...first, limit: 2 })).entries[0]).toMatchObject({
    kind: 'credit_expiry',
    postedDelta: '-7',
  });
  const receipt = await pool.query<{ outcome: string }>(
    `SELECT outcome FROM economy.command_receipt
     WHERE book_id = $1 AND origin_id = $2 AND namespace = 'owner' AND operation_id = $3`,
    [bookId, first.accountId, `program-expiry/${first.assetId}`],
  );
  expect(receipt.rows).toEqual([{ outcome: 'ok' }]);
  const retired = await pool.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM economy.asset_program_expiry WHERE book_id = $1 AND retired_at IS NOT NULL',
    [bookId],
  );
  expect(retired.rows).toEqual([{ count: 99 }]);
  expect(value(await ledger.readBalance(first))).toMatchObject({ posted: '0', restricted: '0', available: '0' });
  expect(value(await ledger.readBalance(future))).toMatchObject({ posted: '7', available: '7' });
  expect(value(await otherLedger.readBalance(first))).toMatchObject({ posted: '7', restricted: '7', available: '0' });
}, 40_000);

test('an expired programme cannot retire ahead of issuance admitted immediately before expiry', async () => {
  const bookId = `economy:${randomUUID()}`;
  const expiresAt = await expiryIn(1500);
  const wallet = { assetId: 'inflight-credit', accountId: randomUUID() };
  const ledger = await awardPromotion(bookId, wallet.assetId, expiresAt, []);
  const award = { ...wallet, issuanceSource: 'promotion' };
  value(await ledger.enrollAssetProgramRecipient(award));

  const connection = await pool.connect();
  const pending = createEconomyLedger(
    { read: (work) => work(connection), transaction: (work) => work(connection) },
    bookId,
  );
  try {
    await connection.query('BEGIN');
    value(await pending.issueProgramUnits({ ...award, sourceReference: 'opening-credit', amount: '7' }));
    await waitForExpiry(expiresAt);
    expect(await ledger.retireExpiredAssetProgram(wallet.assetId)).toEqual({ kind: 'unavailable' });
    await connection.query('COMMIT');
  } catch (error) {
    await connection.query('ROLLBACK');
    throw error;
  } finally {
    connection.release();
  }
  expect(await ledger.retireExpiredAssetProgram(wallet.assetId)).toEqual({ kind: 'ok', value: false });
  expect(value(await ledger.nextExpiredAssetProgram())).toMatchObject({ assetId: wallet.assetId });
  value(await ledger.expireProgramCredits(wallet));
  expect(await ledger.retireExpiredAssetProgram(wallet.assetId)).toEqual({ kind: 'ok', value: true });
  expect(await ledger.nextExpiredAssetProgram()).toEqual({ kind: 'ok', value: null });
});

test('the API producer bounds pending wake submissions and preserves all acceptance receipts', async () => {
  const book = { bookId: 'test-book', node: 'b' };
  const native: SpotAccessPort = {
    ...createNativeEconomySpot(pool, book),
    place: async ({ orderId }) => ({ kind: 'ok', value: { orderId, sequence: 1n } }),
  };
  let release!: () => void;
  const disconnected = new Promise<never>((_resolve, reject) => {
    release = () => reject(new Error('Work admission unavailable'));
  });
  let requests = 0;
  const port = withCommittedSpotWake(native, book, pool);
  async function place(index: number) {
    const instrumentId = `pair-${index}`;
    const orderId = `order-${index}`;
    const receipt = await withQueryAccounting(
      {
        connection() {
          requests++;
          return disconnected;
        },
        query: (_sql, _args, dispatch) => dispatch(),
      },
      () =>
        port.place({
          accountId: randomUUID(),
          instrumentId,
          orderId,
          deadline: Date.now() + 2000,
          side: 'buy',
          price: 1n,
          lots: 1n,
        }),
    );
    expect(receipt).toEqual({ kind: 'ok', value: { orderId, sequence: 1n } });
  }
  await place(0);
  await place(0);
  expect(requests).toBe(1);
  for (let index = 1; index <= 32; index++) await place(index);
  expect(requests).toBe(32);
  release();
  await Bun.sleep(0);
  await place(0);
  expect(requests).toBe(33);
});

test('a committed native HTTP acceptance wakes the exact order and retains cold and stale recovery behavior', async () => {
  const bookId = `economy:${randomUUID()}`;
  const seller = newId(0x6241);
  const node = 'b';
  const fixture = await spotFixture(bookId, seller);
  await fixture.provisionInstrument('wake');
  await fixture.provisionInstrument('fallback');

  const issuer = 'https://auth.spot-wake.test';
  const audience = 'https://kernel.spot-wake.test';
  const { publicKey, privateKey } = await generateKeyPair('ES256', { extractable: true });
  const jwk = { ...(await exportJWK(publicKey)), alg: 'ES256', kid: 'spot-wake-test' };
  const token = await new SignJWT({
    client_id: 'web',
    authn_epoch: 1,
    scope: 'spot:read spot:place',
    auth_time: Math.floor(Date.now() / 1000),
    amr: ['pwd'],
  })
    .setProtectedHeader({ alg: 'ES256', typ: 'at+jwt', kid: jwk.kid })
    .setIssuer(issuer)
    .setAudience(audience)
    .setSubject(seller)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(privateKey);

  const directGrant = randomUUID();
  await pool.query(
    "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES ($1,$2,'actor','active',$2)",
    [routeOf(seller), seller],
  );
  await pool.query(
    `INSERT INTO access.resource_grant (route, resource_id, subject_id, subject_kind, action, valid, transaction_id)
     VALUES (0,$1,$2,'identity','gate:economy','(,)',$3)`,
    [GLOBAL_CONTEXT.id, seller, directGrant],
  );
  const closeEconomy = await openBroadEconomyAdmission(pool);
  try {
    const binding = { bookId, node };
    const native = createNativeEconomySpot(pool, binding);
    const hooked = withCommittedSpotWake(native, binding, pool);
    const app = createKernel({
      pool,
      routeKey: new Uint8Array(32),
      receiptKeys: readReceiptKeyRing(workerTestEnv()),
      economySpot: hooked,
      writeRate: {
        async spend() {
          return { allowed: true as const };
        },
      },
      access: (config) =>
        createAccess({
          ...config,
          auth: { issuer, audience, jwksUrl: issuer + '/jwks', fetch: async () => Response.json({ keys: [jwk] }) },
        }),
    });
    async function place(instrumentId: string, key: string, authorized = true) {
      const response = await app.handle(
        new Request('http://kernel.test/v1/economy/spot/' + instrumentId + '/orders', {
          method: 'POST',
          headers: {
            ...(authorized ? { authorization: 'Bearer ' + token } : {}),
            'content-type': 'application/json',
            'idempotency-key': JSON.stringify(key),
          },
          body: JSON.stringify({ side: 'sell', price: '10', lots: '1' }),
        }),
      );
      const receipt = (await response.json()) as { orderId: string; sequence: string };
      return { status: response.status, receipt };
    }

    expect((await place('wake', 'denied', false)).status).toBe(403);
    const worker = pages(bookId, undefined, node);
    const pending = async () =>
      (
        await pool.query(
          'SELECT instrument_id FROM economy.spot_instrument WHERE book_id = $1 AND wake_at IS NOT NULL',
          [bookId],
        )
      ).rows;
    expect(await pending()).toEqual([]);
    const first = await place('wake', 'accepted');
    expect(first).toMatchObject({ status: 200, receipt: { orderId: expect.any(String), sequence: '1' } });
    const deadline = Date.now() + 3000;
    while (!(await pending()).length && Date.now() < deadline) await Bun.sleep(10);
    expect(await pending()).toEqual([{ instrument_id: 'wake' }]);
    expect(await claimSpotMatches(pool, { bookId, node: 'obsolete' })).toEqual([]);
    expect(await claimSpotMatches(pool, { bookId: 'obsolete', node })).toEqual([]);
    await Promise.all([worker.wake(), pages(bookId, undefined, node).wake()]);
    expect(value(await fixture.store.readOwnOrder('wake', first.receipt.orderId, seller)).status).toBe('resting');
    expect(await place('wake', 'accepted')).toEqual(first);
    const next = value(
      await fixture.store.place('wake', {
        orderId: 'next',
        accountId: seller,
        side: 'sell',
        price: 10n,
        lots: 1n,
      }),
    );
    await signalSpotMatch(pool, binding, 'wake', '1');
    expect(await pending()).toEqual([]);
    expect(value(await fixture.store.readBook('wake')).matchingSequence).toBe(next.sequence);

    let failedWake = false;
    const colder = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        async query(sql, _args, dispatch) {
          if (sql.includes('SET wake_sequence')) {
            failedWake = true;
            throw new Error('Injected wake admission failure');
          }
          return dispatch();
        },
      },
      () => place('fallback', 'without-wake'),
    );
    expect(colder).toMatchObject({ status: 200, receipt: { orderId: expect.any(String), sequence: '1' } });
    const failDeadline = Date.now() + 3000;
    while (!failedWake && Date.now() < failDeadline) await Bun.sleep(10);
    expect(failedWake).toBe(true);
    expect(await pending()).toEqual([]);
    await worker.matches();
    expect(value(await fixture.store.readOwnOrder('wake', 'next', seller)).status).toBe('resting');
    expect(value(await fixture.store.readOwnOrder('fallback', colder.receipt.orderId, seller)).status).toBe('resting');
  } finally {
    await closeEconomy();
    await pool.query('DELETE FROM access.resource_grant WHERE route = 0 AND transaction_id = $1', [directGrant]);
  }
}, 45_000);
