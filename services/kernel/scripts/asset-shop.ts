import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { Pool } from 'pg';
import { digest } from '../src/commerce/asset-shop-model.ts';
import { routeOf } from '../src/route/contract.ts';
import { prepareStock } from './asset-shop-catalogue.ts';
import { withThrowawayDatabase } from './derived.ts';

const { values } = parseArgs({
  options: {
    demo: { type: 'boolean' },
    subscription: { type: 'boolean' },
    campaign: { type: 'boolean' },
    'creator-file': { type: 'string', multiple: true },
    output: { type: 'string' },
    seller: { type: 'string' },
    partner: { type: 'string' },
  },
});
if (!values.output || process.env.NODE_ENV !== 'development')
  throw new Error('Set NODE_ENV=development and choose a new --output directory.');
const directory = resolve(values.output);

async function demo(pool: Pool) {
  const { assetSaleFixture } = await import('../test/economy/fixtures/asset-sale-native.ts');
  const { createAssetShop } = await import('../src/composition/asset-shop.ts');
  const { GLOBAL_CONTEXT } = await import('../src/access/gates/catalogue.ts');
  const { config, buyerId, creatorA, creatorB, ledger } = await assetSaleFixture(pool);
  const { assetId } = config;
  for (const [accountId, action] of [
    [buyerId, 'gate:purchases'],
    [creatorA, 'gate:selling'],
    [creatorB, 'gate:selling'],
  ] as const)
    await pool.query(
      `INSERT INTO access.resource_grant (route,resource_id,subject_id,subject_kind,action,valid,transaction_id)
      VALUES(0,$1,$2,'identity',$3,tstzrange(clock_timestamp(),NULL,'[)'),$4)`,
      [GLOBAL_CONTEXT.id, accountId, action, crypto.randomUUID()],
    );
  const stock = await prepareStock(join(directory, 'inventory'), creatorA, creatorB, config);
  const studio = values.campaign
    ? await (
        await import('./asset-shop-studio.ts')
      ).studioExample(pool, config, stock, directory, values['creator-file'] ?? [])
    : undefined;
  const shop = studio?.shop ?? createAssetShop(pool, config, stock);
  const actor = (accountId: string) => ({ accountId, deadline: Date.now() + 5000 });
  const buyer = () => actor(buyerId),
    seller = () => actor(creatorA);
  if (values.subscription) {
    const { subscriptionExample } = await import('./asset-shop-membership.ts');
    const report = await subscriptionExample(shop, buyer, directory);
    const balances: Record<string, string> = {};
    for (const [role, accountId] of Object.entries({
      buyer: buyerId,
      creator: creatorA,
      partner: creatorB,
      platform: config.feeAccountId,
    })) {
      const balance = await ledger.readBalance({ accountId, assetId });
      if (balance.kind !== 'ok') throw new Error('Balance unavailable.');
      balances[role] = balance.value.available;
    }
    writeFileSync(
      join(directory, 'receipts.json'),
      JSON.stringify({ unit: assetId, openingBalance: '1000', ...report, balances }, null, 2) + '\n',
      { flag: 'wx', mode: 0o600 },
    );
    console.log(JSON.stringify({ directory, balances, cart: report.cart }, null, 2));
    return;
  }
  const sound = await shop.quote(buyer(), ['quay-chime']);
  await shop.commit(buyer(), 'sound', { ids: ['quay-chime'], quote: sound.quote, acceptTerms: true });
  const code = values.campaign ? 'QUAY10' : undefined;
  const cart = await shop.quote(buyer(), ['festival-kit'], code);
  const purchase = await shop.commit(buyer(), 'cart', {
    ids: ['festival-kit'],
    quote: cart.quote,
    acceptTerms: true,
    ...(code ? { code } : {}),
  });
  const sale = studio ? await shop.quote(buyer(), ['harbour-studio']) : null;
  if (sale) await shop.commit(buyer(), 'new-studio', { ids: ['harbour-studio'], quote: sale.quote, acceptTerms: true });
  const delivery = await shop.page(buyer(), false);
  const downloads = join(directory, 'delivery');
  mkdirSync(downloads, { mode: 0o700 });
  for (const order of delivery.orders) {
    for (const file of order.offer.files) {
      const parts: Buffer[] = [];
      for (let offset = 0; offset < file.size;) {
        const result = await shop.file(buyer(), { orderId: order.orderId, sha256: file.sha256, offset });
        const part = Buffer.from(result.data, 'base64');
        if (!part.length || result.offset !== offset || result.size !== file.size || result.sha256 !== file.sha256)
          throw new Error('Unexpected delivery chunk.');
        parts.push(part);
        offset += part.length;
      }
      const data = Buffer.concat(parts);
      if (data.length !== file.size || digest(data) !== file.sha256) throw new Error('File integrity failure.');
      writeFileSync(join(downloads, file.name), data, { flag: 'wx', mode: 0o600 });
    }
  }
  const find = (id: string) => delivery.orders.find((order) => order.offer.id === id)!;
  const locale = find('quay-locale');
  await shop.commit(seller(), 'credit', {
    kind: 'credit',
    units: '20',
    orderId: locale.orderId,
    revision: locale.revision,
  });
  const chime = find('quay-chime');
  await shop.commit(buyer(), 'refund', { kind: 'refund', orderId: chime.orderId, revision: chime.revision });
  const pending = await shop.page(buyer(), false);
  for (const order of pending.orders.filter((order) => order.status === 'held'))
    await shop.commit(buyer(), 'accept-' + order.orderId, {
      kind: 'settle',
      orderId: order.orderId,
      revision: order.revision,
    });
  const receipt = await shop.page(buyer(), false);
  const sales = await shop.page(seller(), true);
  const balances: Record<string, string> = {};
  for (const [role, accountId] of Object.entries({
    buyer: buyerId,
    creator: creatorA,
    partner: creatorB,
    platform: config.feeAccountId,
  })) {
    const balance = await ledger.readBalance({ accountId, assetId });
    if (balance.kind !== 'ok') throw new Error('Balance unavailable.');
    balances[role] = balance.value.available;
  }
  const report = {
    unit: assetId,
    openingBalance: '1000',
    sound,
    cart,
    purchase,
    delivery,
    receipt,
    sales,
    balances,
    ...(studio ? { submission: studio.signed, sale } : {}),
  };
  writeFileSync(join(directory, 'receipts.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ directory, openingBalance: report.openingBalance, cart, balances }, null, 2));
}
if (values.subscription && (!values.demo || values.campaign)) throw new Error('Use --subscription with --demo alone.');
if ((values.campaign && !values.demo) || (values['creator-file'] && !values.campaign))
  throw new Error('Supply --demo --campaign for the submission and discount example.');
if (values.demo) {
  if (values.seller || values.partner) throw new Error('The demonstration generates its own test accounts.');
  mkdirSync(directory, { mode: 0o700 });
  // A new disposable book, identities and grants. This path never opens the operator's database.
  await withThrowawayDatabase(
    async (env) => {
      const pool = new Pool({ connectionString: env.DATABASE_URL });
      try {
        await demo(pool);
      } finally {
        await pool.end();
      }
    },
    { analysis: false },
  );
} else {
  const { seller, partner } = values;
  if (
    !seller ||
    routeOf(seller) === null ||
    (partner !== undefined && (routeOf(partner) === null || partner === seller))
  )
    throw new Error('Supply an admitted --seller account ID and optionally a distinct --partner.');
  const stock = await prepareStock(directory, seller, partner, {
    assetId: 'points',
    escrowAccountId: crypto.randomUUID(),
    feeAccountId: crypto.randomUUID(),
  });
  console.log(JSON.stringify({ directory, offers: stock.inventory.offers.map((item) => item.id) }));
}
