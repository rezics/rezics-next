import { afterAll, expect, test } from 'bun:test';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Pool } from 'pg';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { createAssetShop } from '../../src/composition/asset-shop.ts';
import { periodEnds } from '../../src/commerce/subscription-period.ts';
import { readAssetShopConfig } from '../../src/composition/asset-shop.ts';
import { previewSharing } from '../../src/commerce/asset-sharing-preview.ts';
import { requestAssetChanges, reviewPage } from '../../src/commerce/asset-review.ts';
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
    [creatorB, 'gate:selling'],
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
    const stock = await prepareStock(join(path, 'approved'), creatorA, creatorB, config);
    const actor = (accountId: string) => ({ accountId, deadline: Date.now() + 5000 });
    return {
      bookId: config.bookId,
      inventory: stock.inventory,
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

// Move a synthetic current period to the previous UTC month. The next period is due now.
async function makeDue(bookId: string, subscriptionId: string) {
  const today = new Date();
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1));
  const end = new Date(periodEnds(start.valueOf(), 'month'));
  const next = new Date(periodEnds(end.valueOf(), 'month'));
  await pool.query(
    `WITH changed AS (
  UPDATE commerce.test_subscription SET starts_at=$3,ends_at=$4,renew_before=$5
  WHERE book_id=$1 AND product='asset-shop' AND subscription_id=$2 RETURNING period_id
 ) UPDATE commerce.test_subscription_period SET starts_at=$3,ends_at=$4
 WHERE book_id=$1 AND product='asset-shop' AND period_id=(SELECT period_id FROM changed)`,
    [bookId, subscriptionId, start, end, next],
  );
}

test('a cancelled membership keeps its paid time and permanent claim while later chunks lose temporary access at expiry', async () => {
  const { shop, buyer, other, bookId, balance } = await fixture();
  const { plan, review } = (await shop.subscriptions(buyer())).plans[0]!;
  const enroll = { kind: 'subscribe', planId: plan.id, review, allowRenewal: true, acceptTerms: true } as const;
  await expect(shop.commit(buyer(), 'invalid', { ...enroll, review: '0'.repeat(64) })).rejects.toMatchObject({
    code: 'conflict',
  });
  const receipt = await shop.commit(buyer(), 'buy', enroll);
  expect(await shop.commit(buyer(), 'buy', enroll)).toEqual(receipt);
  await expect(shop.commit(buyer(), 'buy-again', enroll)).rejects.toMatchObject({ code: 'conflict' });
  const { subscriptionId, revision, contents, transactionId } = (await shop.subscriptions(buyer())).subscriptions[0]!;
  const file = (offerId: string) => ({
    subscriptionId,
    offerId,
    sha256: contents.find((offer) => offer.id === offerId)!.files[0]!.sha256,
    offset: 0,
  });
  await expect(shop.benefit(other(), file('quay-chime'))).rejects.toMatchObject({ code: 'not_found' });
  await shop.commit(buyer(), 'keep', {
    kind: 'claim',
    subscriptionId,
    revision,
    offerId: 'quay-chime',
    acceptTerms: true,
  });
  await expect(
    shop.commit(buyer(), 'extra', {
      kind: 'claim',
      subscriptionId,
      revision: 2,
      offerId: 'quay-locale',
      acceptTerms: true,
    }),
  ).rejects.toMatchObject({ code: 'conflict' });
  await shop.commit(buyer(), 'cancel', { kind: 'cancel', subscriptionId, revision: 2 });
  expect((await shop.subscriptions(buyer())).subscriptions[0]).toMatchObject({
    active: true,
    renewing: false,
    remainingClaims: 0,
  });
  const access = async (id: string) => (await shop.page(buyer(), false)).offers.find((offer) => offer.id === id);
  expect(await access('quay-locale')).toMatchObject({
    owned: false,
    delivery: { kind: 'period', subscriptionId, transactionId },
  });
  const locale = file('quay-locale');
  expect((await shop.benefit(buyer(), locale)).sha256).toBe(locale.sha256);
  await makeDue(bookId, subscriptionId);
  expect(await access('quay-chime')).toMatchObject({
    owned: true,
    delivery: { kind: 'claim', subscriptionId, transactionId },
  });
  expect((await access('quay-locale'))?.delivery).toBeUndefined();
  await expect(shop.benefit(buyer(), locale)).rejects.toMatchObject({ code: 'not_found' });
  expect((await shop.benefit(buyer(), file('quay-chime'))).size).toBeGreaterThan(0);
  expect((await shop.quote(buyer(), ['festival-kit'])).total).toBe('320');
  await expect(shop.commit(buyer(), 'late', { kind: 'renew', subscriptionId, revision: 3 })).rejects.toMatchObject({
    code: 'conflict',
  });
  expect(await balance()).toMatchObject({ value: { available: '945' } });
});

test('a period discount is spent just once, then a due renewal resets it and two callers cannot double charge', async () => {
  const { shop, buyer, bookId, balance } = await fixture();
  const { plan, review } = (await shop.subscriptions(buyer())).plans[0]!;
  const { subscriptionId } = await shop.commit(buyer(), 'join', {
    kind: 'subscribe',
    planId: plan.id,
    review,
    allowRenewal: true,
    acceptTerms: true,
  });
  const ids = ['festival-kit'];
  const cart = await shop.quote(buyer(), ids);
  expect(cart.discount).toBe('25');
  const purchase = await shop.commit(buyer(), 'cart', { ids, quote: cart.quote, acceptTerms: true });
  expect((await shop.subscriptions(buyer())).subscriptions[0]?.remainingCredits).toBe('0');
  await makeDue(bookId, subscriptionId!);
  const renew = { kind: 'renew', subscriptionId: subscriptionId!, revision: 1 } as const;
  const attempts = await Promise.allSettled(['due-a', 'due-b'].map((key) => shop.commit(buyer(), key, renew)));
  expect(attempts.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  expect((await shop.subscriptions(buyer())).subscriptions[0]).toMatchObject({
    remainingCredits: '25',
    revision: 2,
    active: true,
  });
  expect((await shop.page(buyer(), false)).orders.map((row) => row.orderId).sort()).toEqual(
    purchase.orders.slice().sort(),
  );
  expect(await balance()).toMatchObject({ value: { available: '515' } });
});

test('a one-period purchase cannot authorize a later debit', async () => {
  const { shop, buyer, bookId, balance } = await fixture();
  const { plan, review } = (await shop.subscriptions(buyer())).plans[0]!;
  const { subscriptionId } = await shop.commit(buyer(), 'single', {
    kind: 'subscribe',
    planId: plan.id,
    review,
    allowRenewal: false,
    acceptTerms: true,
  });
  await makeDue(bookId, subscriptionId!);
  await expect(
    shop.commit(buyer(), 'renew', { kind: 'renew', subscriptionId: subscriptionId!, revision: 1 }),
  ).rejects.toMatchObject({ code: 'conflict' });
  expect(await balance()).toMatchObject({ value: { available: '945' } });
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

test('the buyer receives only the discounted payment back and a returned item does not refresh a coupon', async () => {
  const { shop, buyer, seller, balance } = await fixture();
  const ids = ['festival-kit'];
  const code = 'QUAY10';
  const cart = await shop.quote(buyer(), ids, code);
  expect(cart).toMatchObject({ subtotal: '400', discount: '40', total: '360' });
  const buy = { ids, code, quote: cart.quote, acceptTerms: true as const };
  const receipt = await shop.commit(buyer(), 'coupon', buy);
  expect(await shop.commit(buyer(), 'coupon', buy)).toEqual(receipt);
  const order = (await shop.page(buyer(), false)).orders.find((row) => row.offer.id === 'quay-locale')!;
  expect(order).toMatchObject({ offer: { price: '120' }, paid: '108', discount: '12', fee: '10' });
  const { orderId, revision } = order;
  await expect(
    shop.commit(seller(), 'too-much', { kind: 'credit', orderId, revision, units: '109' }),
  ).rejects.toThrow();
  await shop.commit(buyer(), 'refund', { kind: 'refund', orderId, revision });
  expect(await balance()).toMatchObject({ value: { available: '748' } });
  const replacement = await shop.quote(buyer(), ids);
  expect(replacement.total).toBe('120');
  expect(replacement.lines.filter((line) => !line.owned)).toMatchObject([{ id: 'quay-locale', units: '120' }]);
  await expect(shop.quote(buyer(), ids, code)).rejects.toMatchObject({ code: 'conflict' });
  const restored = await shop.commit(buyer(), 'restore', { ids, quote: replacement.quote, acceptTerms: true });
  expect(restored.orders).toHaveLength(1);
  expect((await shop.quote(buyer(), ids)).total).toBe('0');
  expect(await balance()).toMatchObject({ value: { available: '628' } });
});

test('changing a listing schedule invalidates the discounted review even when list price is unchanged', async () => {
  const { shop, buyer, seller } = await fixture();
  const id = 'quay-locale';
  const getOffer = async () => (await shop.page(seller(), true)).offers.find((row) => row.id === id)!;
  const { price, stamp } = await getOffer();
  const sale = {
    bps: 2000,
    startsAt: new Date(0).toISOString(),
    endsAt: new Date(Date.now() + 86400000).toISOString(),
  };
  await shop.commit(seller(), 'start', { id, price, stamp, active: true, sale });
  const cart = await shop.quote(buyer(), [id]);
  expect(cart.total).toBe('96');
  await shop.commit(seller(), 'stop', { id, price, stamp: (await getOffer()).stamp, active: true, sale: null });
  await expect(shop.commit(buyer(), 'old', { ids: [id], quote: cart.quote, acceptTerms: true })).rejects.toMatchObject({
    code: 'conflict',
  });
});

test('partner consent requires the same proposal and upload retries cannot mutate a signed submission', async () => {
  const { shop, seller, other, inventory, bookId } = await fixture();
  const bytes = Buffer.from('abc');
  const sha256 = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
  const proposal = {
    ...inventory.offers[0]!,
    id: 'studio',
    active: false,
    files: [{ name: 'abc.txt', sha256, size: bytes.length }],
  };
  const submissionId = crypto.randomUUID();
  const command = {
    kind: 'submit' as const,
    submissionId,
    proposal,
    expectedAssetId: inventory.assetId,
    expectedFeeBps: inventory.feeBps,
  };
  await expect(shop.publish(seller(), { ...command, expectedFeeBps: 0 })).rejects.toMatchObject({ code: 'conflict' });
  const { stamp } = await shop.publish(seller(), command);
  await expect(shop.publish(seller(), { ...command, proposal: { ...proposal, price: '25' } })).rejects.toMatchObject({
    code: 'conflict',
  });
  const upload = { kind: 'upload' as const, submissionId, stamp, sha256, offset: 0, data: bytes.toString('base64') };
  const staged = await shop.publish(seller(), upload);
  expect(staged.ready).toBeFalse();
  expect(await shop.publish(seller(), upload)).toEqual(staged);
  await expect(shop.publish(seller(), { ...upload, data: 'YWJk' })).rejects.toMatchObject({ code: 'conflict' });
  await expect(shop.publish(other(), { kind: 'consent', submissionId, stamp: '0'.repeat(64) })).rejects.toMatchObject({
    code: 'conflict',
  });
  expect((await shop.publish(other(), { kind: 'consent', submissionId, stamp })).ready).toBeTrue();
  // Other sellers' incomplete submissions can fill an entire operator window.
  await pool.query(
    `INSERT INTO commerce.test_asset_submission(book_id,submission_id,owner_id,proposal,stamp,creators,accepted,capacity)
     SELECT book_id,gen_random_uuid(),owner,proposal,stamp,ARRAY[owner],ARRAY[owner],capacity
     FROM commerce.test_asset_submission CROSS JOIN (
       SELECT ('01a10000-0000-7000-8000-' || lpad(n::text,12,'0'))::uuid AS owner FROM generate_series(1,101) n
     ) owners
     WHERE book_id=$1 AND submission_id=$2`,
    [bookId, submissionId],
  );
  const drafts = await reviewPage(pool, bookId, 'incomplete');
  expect(drafts.submissions).toHaveLength(100);
  expect((await reviewPage(pool, bookId, 'incomplete', drafts.next)).submissions).toHaveLength(1);
  const ready = await reviewPage(pool, bookId, 'ready');
  expect(ready.submissions.map((row) => row.submission_id)).toEqual([submissionId]);
  await requestAssetChanges(pool, bookId, submissionId, stamp, 'Correct the credit line.');
  expect((await reviewPage(pool, bookId, 'ready')).submissions).toEqual([]);
  expect((await shop.submissions(other())).submissions[0]).toMatchObject({
    ready: false,
    review: { changes: 'Correct the credit line.' },
  });
  await expect(shop.publish(seller(), upload)).rejects.toMatchObject({ code: 'conflict' });
  const revised = {
    ...command,
    submissionId: crypto.randomUUID(),
    replaces: submissionId,
    proposal: { ...proposal, title: 'Corrected credits' },
  };
  const second = await shop.publish(seller(), revised);
  expect(second.replaces).toBe(submissionId);
  expect(second.accepted).toEqual([seller().accountId]);
  await expect(shop.publish(seller(), { ...revised, submissionId: crypto.randomUUID() })).rejects.toMatchObject({
    code: 'conflict',
  });
  await shop.publish(seller(), { kind: 'withdraw', submissionId: second.submissionId, stamp: second.stamp });
  await shop.publish(seller(), { kind: 'withdraw', submissionId, stamp });
  expect((await shop.submissions(other())).submissions).toEqual([]);
  expect(
    (
      await pool.query('SELECT body FROM commerce.test_asset_upload WHERE book_id=$1 AND submission_id=$2', [
        bookId,
        submissionId,
      ])
    ).rows,
  ).toEqual([{ body: bytes }]);
  await expect(shop.publish(seller(), command)).rejects.toMatchObject({ code: 'not_found' });
  await expect(shop.publish(seller(), upload)).rejects.toMatchObject({ code: 'conflict' });
});

test('sharing previews keep gift decisions and household seats independent of actual licence access', async () => {
  const { inventory, shop, other } = await fixture();
  const item = inventory.offers[0]!;
  const { offer, benefit } = previewSharing(item);
  const gift = {
    offer,
    benefit,
    kind: 'gift',
    eligible: true,
    expiresAt: 3,
    recipientEligible: true,
    recipientAlreadyOwns: false,
  };
  expect(
    previewSharing(item, {
      ...gift,
      events: [
        { at: 1, action: 'refund' },
        { at: 2, action: 'accept' },
      ],
    }),
  ).toMatchObject({
    giftingAvailable: false,
    preview: [{ state: 'refunded' }, { state: 'refunded', blocked: 'no_pending_gift' }],
  });
  expect(previewSharing(item, { ...gift, events: [{ at: 3, action: 'accept' }] })).toMatchObject({
    preview: [{ state: 'expired' }],
  });
  const members = [
    { child: false, guardianAllows: true },
    { child: true, guardianAllows: true },
  ];
  const events = [
    { member: 0, action: 'start' },
    { member: 1, action: 'start' },
    { member: 0, action: 'leave' },
    { member: 1, action: 'start' },
    { member: 1, action: 'block' },
  ];
  expect(
    previewSharing(item, { offer, benefit, kind: 'household', eligible: true, members, concurrentCopies: 1, events }),
  ).toMatchObject({
    householdAvailable: false,
    preview: [
      { saveSlot: 0 },
      { blocked: 'all_copies_in_use' },
      { active: false },
      { saveSlot: 1, active: true },
      { saveSlot: 1, active: false },
    ],
  });
  expect((await shop.page(other(), false)).offers.some((row) => row.owned)).toBe(false);
});

test('one private support case follows the order through a credit and refund without moving funds itself', async () => {
  const { shop, buyer, seller, other, balance } = await fixture();
  const ids = ['quay-chime'];
  const { quote } = await shop.quote(buyer(), ids);
  const { orders } = await shop.commit(buyer(), 'purchase', { ids, quote, acceptTerms: true });
  const orderId = orders[0]!;
  const input = { kind: 'support', issue: 'file', diagnostic: 'cli', orderId, revision: 1 } as const;
  const opened = await shop.commit(buyer(), 'case', input);
  expect(await shop.commit(buyer(), 'case', input)).toEqual(opened);
  await expect(shop.commit(other(), 'attempt', input)).rejects.toMatchObject({ code: 'not_found' });
  await expect(shop.commit(buyer(), 'duplicate', { ...input, revision: 2 })).rejects.toMatchObject({
    code: 'conflict',
  });
  expect((await shop.page(seller(), true)).orders[0]?.support).toBeUndefined();
  await shop.commit(seller(), 'credit', { kind: 'credit', units: '20', revision: 2, orderId });
  expect((await shop.page(buyer(), false)).orders[0]).toMatchObject({
    revision: 3,
    status: 'held',
    refunded: '20',
    downloadable: true,
    support: { status: 'pending', issue: 'file', diagnostic: 'cli', deliverable: true },
  });
  await shop.commit(buyer(), 'return', { kind: 'refund', orderId, revision: 3 });
  expect((await shop.page(buyer(), false)).orders[0]).toMatchObject({
    status: 'refunded',
    refunded: '80',
    downloadable: false,
    support: { status: 'pending' },
  });
  expect(await balance()).toMatchObject({ value: { available: '1000' } });
});

test('a buyer can recover an older delivery even with a page full of refunds', async () => {
  const { shop, buyer, seller, other } = await fixture();
  const buy = async (key: string, id: string) => {
    const ids = [id];
    const { quote } = await shop.quote(buyer(), ids);
    return (await shop.commit(buyer(), key, { ids, quote, acceptTerms: true })).orders[0]!;
  };
  const orderId = await buy('original', 'quay-chime');
  const charge = (await shop.page(buyer(), false)).orders[0]!.transactions[0];
  for (let index = 0; index < 12; index++) {
    const returned = await buy('repeat-' + index, 'quay-locale');
    await shop.commit(buyer(), 'return-' + index, { kind: 'refund', orderId: returned, revision: 1 });
  }
  const page = await shop.page(buyer(), false);
  expect(page.orders.some((row) => row.orderId === orderId)).toBe(false);
  expect(await shop.page(buyer(), false, undefined, orderId)).toMatchObject({
    next: null,
    orders: [{ orderId, downloadable: true, transactions: [charge] }],
  });
  expect((await shop.page(other(), false, undefined, orderId)).orders).toEqual([]);
  await expect(shop.page(buyer(), false, page.next!, orderId)).rejects.toMatchObject({ code: 'invalid_request' });
  expect(page.offers.find((row) => row.id === 'quay-chime')!.delivery).toEqual({
    kind: 'order',
    status: 'held',
    orderId,
    transactionId: charge,
  });
  expect(page.offers.find((row) => row.id === 'quay-locale')!.delivery).toBeUndefined();
  expect((await shop.page(seller(), true)).offers.some((row) => row.delivery)).toBe(false);
  expect((await shop.page(other(), false)).offers.some((row) => row.delivery)).toBe(false);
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
