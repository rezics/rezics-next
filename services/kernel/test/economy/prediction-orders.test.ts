import { afterAll, expect, test } from 'bun:test';
import { Pool } from 'pg';
import type { EconomyDatabase } from '../../src/economy/ledger.ts';
import { reconcileBook } from '../../src/economy/storage/book-reconciliation.ts';
import { bookFixtureDatabase } from './fixtures/book-reconciliation-native.ts';
import { assetId, marketId, observation, ok, predictionFixture } from './fixtures/prediction-native.ts';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must name the migrated Kernel test database');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
afterAll(() => pool.end());
const database = bookFixtureDatabase(pool);

const yes = { side: 'yes', stake: '17', expectedOpposingStake: '23' } as const;
const no = { side: 'no', stake: '23', expectedOpposingStake: '17' } as const;

test('reciprocal participant consent creates one conserved match and exact sourced wallet receipts', async () => {
  const f = await predictionFixture(pool);
  const yesOrder = { ...yes, accountId: f.yes, marketId };
  const noOrder = { ...no, accountId: f.no, marketId };
  const waiting = { kind: 'ok', value: { ...yes, status: 'waiting' } } as const;
  expect(await Promise.all([f.prediction.submit(yesOrder), f.prediction.submit(yesOrder)])).toEqual([waiting, waiting]);
  expect(await f.balance(f.yes)).toMatchObject({ posted: '100', held: '0', available: '100' });
  expect(await f.read(f.yes)).toMatchObject({
    acceptingOrders: true,
    order: waiting.value,
    offer: null,
    position: null,
  });
  const viewer = await f.read(f.viewer);
  expect(viewer).toMatchObject({ acceptingOrders: true, order: null, position: null });
  expect(viewer.offer).toEqual(yes);
  expect(await f.prediction.submit(noOrder)).toEqual({ kind: 'source_denied' });

  await f.grant(f.no);
  expect(await f.prediction.back(f.backing)).toEqual({ kind: 'operation_conflict' });
  expect(await f.prediction.submit({ ...yesOrder, stake: '16' })).toEqual({ kind: 'operation_conflict' });
  expect(await f.prediction.submit({ ...noOrder, stake: '22' })).toEqual({ kind: 'operation_conflict' });
  expect(await f.balance(f.no)).toMatchObject({ posted: '100', held: '0', available: '100' });
  expect(await f.read(f.no)).toMatchObject({ order: null, position: null });

  const loseResponse: EconomyDatabase = {
    ...database,
    transaction: async (work) => {
      await database.transaction(work);
      throw new Error('Lost match commit response');
    },
  };
  await expect(f.open(loseResponse).submit(noOrder)).rejects.toThrow('Lost match commit response');
  const matched = { kind: 'ok', value: { ...no, status: 'matched' } } as const;
  expect(await Promise.all([f.open().submit(noOrder), f.open().submit(noOrder)])).toEqual([matched, matched]);
  expect(await f.open().submit(yesOrder)).toEqual({ kind: 'ok', value: { ...yes, status: 'matched' } });
  expect(await f.balance(f.yes)).toMatchObject({ posted: '100', held: '17', available: '83' });
  expect(await f.balance(f.no)).toMatchObject({ posted: '100', held: '23', available: '77' });
  expect(await f.read(f.viewer)).toMatchObject({
    acceptingOrders: false,
    offer: null,
    order: null,
    position: null,
  });

  f.close();
  const evidence = observation('1', 'no');
  ok(await f.prediction.recordObservation(evidence));
  f.endChallenge();
  const resolution = ok(await f.prediction.finalize(marketId));
  expect(resolution).toMatchObject({ outcome: 'no', reason: 'source_confirmed' });
  // An accepted obligation can complete even when the authorizing account subsequently loses access.
  await f.revoke(f.yes);
  expect(await f.prediction.submit(yesOrder)).toEqual({ kind: 'source_denied' });
  const first = ok(await f.prediction.settle(marketId));
  expect(ok(await f.open().settle(marketId))).toEqual(first);

  const winner = await f.read(f.no);
  expect(winner.observations).toMatchObject([
    { sourceReference: evidence.sourceReference, sourceSha256: evidence.sourceSha256, observedOutcome: 'no' },
  ]);
  const result = winner.position?.result;
  expect(result).toMatchObject({ receiptId: `${resolution.id}/no`, returnedUnits: '23', paidUnits: '17' });
  expect(typeof result?.terminalTransactionId).toBe('string');
  expect(typeof result?.payoutTransactionId).toBe('string');
  const payout = ok(
    await f.ledger.readStatementEntry({ accountId: f.no, assetId, transactionId: result!.payoutTransactionId! }),
  );
  expect(payout).toMatchObject({
    operationId: result!.payoutTransactionId,
    kind: 'capture',
    postedDelta: '17',
    heldDelta: '0',
  });
  expect(
    ok(
      await f.ledger.readStatementEntry({ accountId: f.viewer, assetId, transactionId: result!.payoutTransactionId! }),
    ),
  ).toBeNull();
  expect(await f.balance(f.no)).toMatchObject({ posted: '117', held: '0', available: '117' });
  expect(await f.balance(f.yes)).toMatchObject({ posted: '83', held: '0', available: '83' });
  expect(await reconcileBook(database, { bookId: f.bookId, deadline: Date.now() + 5000 })).toMatchObject({
    kind: 'consistent',
    findingCount: 0,
    assets: [{ assetId, journalNet: '0' }],
  });
});

test('revocation and the native cutoff prevent a pending participant order from taking either stake', async () => {
  const f = await predictionFixture(pool);
  const yesOrder = { ...yes, accountId: f.yes, marketId };
  const noOrder = { ...no, accountId: f.no, marketId };
  ok(await f.prediction.submit(yesOrder));
  await f.grant(f.no);
  await f.revoke(f.yes);
  expect(await f.prediction.submit(noOrder)).toEqual({ kind: 'operation_conflict' });
  expect(await f.read(f.no)).toMatchObject({ order: null, position: null });
  await f.grant(f.yes);

  let wrotePosition = false;
  const crossCutoff: EconomyDatabase = {
    ...database,
    transaction: (work) =>
      database.transaction((client) =>
        work({
          query: new Proxy(client.query.bind(client), {
            async apply(query, receiver, args) {
              const result = await Reflect.apply(query, receiver, args);
              if (typeof args[0] === 'string' && args[0].includes('INSERT INTO economy.prediction_position')) {
                wrotePosition = true;
                f.close();
              }
              return result;
            },
          }) as typeof client.query,
        }),
      ),
  };
  expect(await f.open(crossCutoff).submit(noOrder)).toEqual({ kind: 'market_closed' });
  expect(wrotePosition).toBe(true);
  expect(await f.prediction.submit(noOrder)).toEqual({ kind: 'market_closed' });
  expect(await f.read(f.no)).toMatchObject({ order: null, position: null });
  expect(await f.read(f.yes)).toMatchObject({
    acceptingOrders: false,
    offer: null,
    order: { ...yes, status: 'expired' },
    position: null,
  });
  expect(await f.prediction.submit(yesOrder)).toEqual({ kind: 'ok', value: { ...yes, status: 'expired' } });
  for (const accountId of [f.yes, f.no]) {
    expect(await f.balance(accountId)).toMatchObject({ posted: '100', held: '0', available: '100' });
  }
});

test('matching checks current funds and allows the same request to retry after a failed reservation', async () => {
  const f = await predictionFixture(pool);
  await f.grant(f.no);
  ok(await f.prediction.submit({ ...yes, accountId: f.yes, marketId }));
  ok(
    await f.ledger.transfer({
      accountId: f.yes,
      recipientId: f.viewer,
      assetId,
      amount: '90',
      operationId: 'spend-unreserved-stake',
    }),
  );
  const noOrder = { ...no, accountId: f.no, marketId };
  expect(await f.prediction.submit(noOrder)).toEqual({ kind: 'operation_conflict' });
  expect(await f.read(f.no)).toMatchObject({ order: null, position: null });
  expect(await f.balance(f.no)).toMatchObject({ posted: '100', held: '0', available: '100' });
  expect(await f.balance(f.yes)).toMatchObject({ posted: '10', held: '0', available: '10' });

  ok(
    await f.ledger.transfer({
      accountId: f.viewer,
      recipientId: f.yes,
      assetId,
      amount: '7',
      operationId: 'replenish-stake',
    }),
  );
  expect(await f.prediction.submit(noOrder)).toEqual({ kind: 'ok', value: { ...no, status: 'matched' } });
  expect(await f.balance(f.no)).toMatchObject({ posted: '100', held: '23', available: '77' });
  expect(await f.balance(f.yes)).toMatchObject({ posted: '17', held: '17', available: '0' });
});

test('matched participant orders receive exact original stakes after a missing-source void', async () => {
  const f = await predictionFixture(pool);
  await f.grant(f.no);
  const orders = [
    { ...yes, accountId: f.yes, marketId },
    { ...no, accountId: f.no, marketId },
  ];
  const results = await Promise.all(orders.map((order) => f.prediction.submit(order)));
  expect(results.map((result) => ok(result).status).sort()).toEqual(['matched', 'waiting']);

  f.endChallenge();
  const resolution = ok(await f.prediction.finalize(marketId));
  expect(resolution).toMatchObject({ outcome: 'void', reason: 'missing_evidence' });
  const [first, second] = await Promise.all([f.prediction.settle(marketId), f.open().settle(marketId)]);
  expect(second).toEqual(first);
  ok(first);
  for (const { accountId, side, stake } of orders) {
    const view = await f.read(accountId);
    expect(view.observations).toEqual([]);
    expect(view.order?.status).toBe('matched');
    expect(view.position?.result).toMatchObject({
      receiptId: `${resolution.id}/${side}`,
      returnedUnits: stake,
      paidUnits: '0',
      payoutTransactionId: null,
    });
    const transactionId = view.position!.result!.terminalTransactionId;
    const receipt = ok(await f.ledger.readStatementEntry({ accountId, assetId, transactionId }));
    expect(receipt).toMatchObject({
      operationId: transactionId,
      kind: 'release',
      postedDelta: '0',
      heldDelta: `-${stake}`,
    });
    expect(await f.balance(accountId)).toMatchObject({ posted: '100', held: '0', available: '100' });
  }
});
