import { afterAll, expect, test } from 'bun:test';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Pool } from 'pg';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { createAssetShop } from '../../src/commerce/asset-shop.ts';
import { readAssetShopConfig } from '../../src/composition/asset-shop.ts';
import { prepareStock } from '../../scripts/asset-shop-catalogue.ts';
import { assetSaleFixture } from '../economy/fixtures/asset-sale-native.ts';

if (!process.env.DATABASE_URL) throw new Error('Use a migrated Kernel test database.');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
afterAll(() => pool.end());
const root = join(import.meta.dir, '../../../../.temp');

async function fixture() {
  const { buyerId, creatorA, creatorB, ledger, config, revoke } = await assetSaleFixture(pool);
  for (const [actor, action] of [
    [buyerId, 'gate:purchases'],
    [creatorA, 'gate:selling'],
    [creatorB, 'gate:purchases'],
  ]) {
    await pool.query(
      `INSERT INTO access.resource_grant (route,resource_id,subject_id,subject_kind,action,valid,transaction_id)
   VALUES (0,$1,$2,'identity',$3,'(,)',$4)`,
      [GLOBAL_CONTEXT.id, actor, action, crypto.randomUUID()],
    );
  }
  await mkdir(root, { recursive: true });
  const path = await mkdtemp(join(root, 'shop-'));
  try {
    const stock = prepareStock(join(path, 'approved'), creatorA, creatorB, config);
    const actor = (accountId: string) => ({ accountId, deadline: Date.now() + 5000 });
    return {
      shop: createAssetShop(pool, config, stock),
      buyer: () => actor(buyerId),
      seller: () => actor(creatorA),
      other: () => actor(creatorB),
      balance: () => ledger.readBalance({ accountId: buyerId, assetId: config.assetId }),
      revoke,
    };
  } finally {
    await rm(path, { recursive: true, force: true });
  }
}

test('the test store is absent outside development and rejects a live book', () => {
  const settings = { KERNEL_TEST_ASSET_SHOP: root, KERNEL_ECONOMY_BOOK_ID: 'live', KERNEL_ECONOMY_NODE: 'b' };
  expect(readAssetShopConfig({ ...settings, NODE_ENV: 'production' })).toBeUndefined();
  expect(() => readAssetShopConfig({ ...settings, NODE_ENV: 'development' })).toThrow('KERNEL_ECONOMY_BOOK_ID');
});

test('reviewed prices bind the whole cart and a lost response cannot cause a second charge', async () => {
  const { shop, buyer, seller, balance } = await fixture();
  const ids = ['festival-kit', 'quay-locale'];
  const stale = await shop.quote(buyer(), ids);
  const current = (await shop.page(seller(), true)).offers.find((row) => row.id === 'quay-locale')!;
  await shop.commit(seller(), 'edit', { id: current.id, stamp: current.stamp, price: '150', active: true });
  await expect(shop.commit(buyer(), 'old', { ids, quote: stale.quote, acceptTerms: true })).rejects.toMatchObject({
    code: 'conflict',
  });
  const quote = await shop.quote(buyer(), ids);
  expect(quote.lines).toHaveLength(3);
  expect(quote.total).toBe('430');
  const purchase = { ids, quote: quote.quote, acceptTerms: true as const };
  const [first, second] = await Promise.all([
    shop.commit(buyer(), 'buy', purchase),
    shop.commit(buyer(), 'buy', purchase),
  ]);
  expect(second).toEqual(first);
  expect(first.orders).toHaveLength(3);
  expect(await balance()).toMatchObject({ value: { available: '570' } });
  await expect(shop.commit(buyer(), 'buy', { ...purchase, ids: ['quay-locale'] })).rejects.toMatchObject({
    code: 'idempotency_conflict',
  });
  expect((await shop.quote(buyer(), ids)).total).toBe('0');
});

test('a failed last line rolls back all orders and all charges on earlier requirements', async () => {
  const { shop, buyer, seller, balance } = await fixture();
  const ids = ['festival-kit'];
  const offer = (await shop.page(seller(), true)).offers.find((o) => o.id === ids[0])!;
  await shop.commit(seller(), 'edit', { id: offer.id, stamp: offer.stamp, price: '900', active: true });
  const { quote } = await shop.quote(buyer(), ids);
  await expect(shop.commit(buyer(), 'buy', { ids, quote, acceptTerms: true })).rejects.toMatchObject({
    code: 'conflict',
  });
  expect((await shop.page(buyer(), false)).orders).toEqual([]);
  expect(await balance()).toMatchObject({ value: { available: '1000' } });
});

test('delisting preserves delivery, a partial credit preserves the original terms and a full return stops the next chunk', async () => {
  const { shop, buyer, seller, other, balance, revoke } = await fixture();
  const ids = ['quay-chime'];
  const { quote } = await shop.quote(buyer(), ids);
  const { orders } = await shop.commit(buyer(), 'buy', { ids, quote, acceptTerms: true });
  const orderId = orders[0]!;
  const offer = (await shop.page(seller(), true)).offers.find((o) => o.id === ids[0])!;
  const input = { orderId, sha256: offer.files[0]!.sha256, offset: 0 };
  await shop.commit(seller(), 'withdraw', { id: offer.id, stamp: offer.stamp, price: '500', active: false });
  await expect(shop.file(other(), input)).rejects.toMatchObject({ code: 'not_found' });
  await shop.commit(seller(), 'credit', { kind: 'credit', orderId, revision: 1, units: '20' });
  expect((await shop.file(buyer(), input)).size).toBeGreaterThan(256 * 1024);
  const row = (await shop.page(buyer(), false)).orders[0]!;
  expect(row.offer.price).toBe('80');
  await expect(shop.commit(buyer(), 'stale', { kind: 'settle', orderId, revision: 1 })).rejects.toMatchObject({
    code: 'conflict',
  });
  await shop.commit(buyer(), 'refund', { kind: 'refund', orderId, revision: row.revision });
  await expect(shop.file(buyer(), { ...input, offset: 256 * 1024 })).rejects.toMatchObject({ code: 'not_found' });
  expect(await balance()).toMatchObject({ value: { available: '1000' } });
  await revoke(buyer().accountId);
  await expect(shop.commit(buyer(), 'buy', { ids, quote, acceptTerms: true })).rejects.toMatchObject({
    code: 'platform_closed',
  });
});
