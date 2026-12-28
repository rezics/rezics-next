import { afterAll, expect, test } from 'bun:test';
import { Pool } from 'pg';
import { lockNativeEconomyAdmission } from '../../src/access/gates/economy-admission.ts';
import { calculateAssetSettlement, createAssetSaleLedger } from '../../src/economy/storage/asset-sale.ts';
import { reconcileBook } from '../../src/economy/storage/book-reconciliation.ts';
import { newId } from '../../src/route/route.ts';
import { assetSaleFixture } from './fixtures/asset-sale-native.ts';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must name the migrated Kernel test database');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
afterAll(() => pool.end());

test('creator rounding conserves the largest native amount and assigns ties independently of offer order', () => {
  const [first, last] = [newId(0x6d20), newId(0x6d30)].sort() as [string, string];
  const order = {
    orderId: crypto.randomUUID(),
    buyerId: newId(0x6d10),
    grossUnits: '9223372036854775807',
    refundedUnits: '0',
    feeBps: 0,
    creators: [
      { accountId: last, shareBps: 5000 },
      { accountId: first, shareBps: 5000 },
    ],
  };
  expect(calculateAssetSettlement(order)).toEqual({
    feeUnits: '0',
    creators: [
      { accountId: last, units: '4611686018427387903' },
      { accountId: first, units: '4611686018427387904' },
    ],
  });
  expect(() => calculateAssetSettlement({ ...order, creators: [order.creators[0]!] })).toThrow('invalid_operation');
  expect(() => calculateAssetSettlement({ ...order, grossUnits: '9223372036854775808' })).toThrow('invalid_amount');
});

test('a pending sale funds only its own refunds and commits each creator statement with the fee', async () => {
  const { database, ledger, config, buyerId, creatorA, creatorB, revoke, grant } = await assetSaleFixture(pool);
  const { bookId, assetId, feeAccountId } = config;
  expect(() => createAssetSaleLedger({ ...config, bookId: 'live' }, lockNativeEconomyAdmission)).toThrow();
  expect(() => createAssetSaleLedger({ ...config, feeAccountId: buyerId }, lockNativeEconomyAdmission)).toThrow();
  const sales = createAssetSaleLedger(config, lockNativeEconomyAdmission);
  const order = {
    orderId: crypto.randomUUID(),
    buyerId,
    grossUnits: '100',
    refundedUnits: '0',
    feeBps: 1000,
    creators: [
      { accountId: creatorA, shareBps: 2500 },
      { accountId: creatorB, shareBps: 7500 },
    ],
  };
  async function balance(accountId: string, available: string) {
    expect(await ledger.readBalance({ accountId, assetId })).toMatchObject({ kind: 'ok', value: { available } });
  }
  const charge = await database.transaction((tx) => sales.charge(tx, order));
  expect(await database.transaction((tx) => sales.charge(tx, order))).toEqual(charge);
  const refund = { refundId: crypto.randomUUID(), units: '11' };
  const unfunded = { ...order, orderId: crypto.randomUUID() };
  await expect(database.transaction((tx) => sales.refund(tx, unfunded, refund))).rejects.toThrow('insufficient_funds');
  await balance(buyerId, '900');

  const returned = await database.transaction((tx) => sales.refund(tx, order, refund));
  expect(await database.transaction((tx) => sales.refund(tx, order, refund))).toEqual(returned);
  await expect(database.transaction((tx) => sales.refund(tx, order, { ...refund, units: '12' }))).rejects.toThrow(
    'operation_conflict',
  );
  const pending = { ...order, refundedUnits: refund.units };
  await balance(buyerId, '911');
  await revoke(creatorB);
  await expect(database.transaction((tx) => sales.settle(tx, pending))).rejects.toThrow('denied');
  await grant(creatorB);
  await expect(
    database.transaction(async (tx) => {
      await sales.settle(tx, pending);
      throw new Error('Interrupted before order commit');
    }),
  ).rejects.toThrow('Interrupted before order commit');
  for (const accountId of [creatorA, creatorB, feeAccountId]) await balance(accountId, '0');

  const settled = await database.transaction((tx) => sales.settle(tx, pending));
  expect(await database.transaction((tx) => sales.settle(tx, pending))).toEqual(settled);
  expect(settled).toMatchObject({
    feeUnits: '8',
    creators: [
      { accountId: creatorA, units: '20' },
      { accountId: creatorB, units: '61' },
    ],
  });
  await balance(feeAccountId, '8');
  for (const { accountId, units, receipt } of settled.creators) {
    await balance(accountId, units);
    const transactionId = receipt!.transactionId;
    expect(await ledger.readStatementEntry({ accountId, assetId, transactionId })).toMatchObject({
      kind: 'ok',
      value: { kind: 'transfer', transactionId, operationId: transactionId, postedDelta: units },
    });
  }
  expect(await reconcileBook(database, { bookId, deadline: Date.now() + 5000 })).toMatchObject({
    kind: 'consistent',
    assets: [{ assetId, journalNet: '0' }],
  });
});
