// Local operator command. A trial account can receive this fixed opening balance once per book.
import { Pool } from 'pg';
import { lockNativeEconomyAdmission } from '../src/access/gates/economy-admission.ts';
import { readAssetShopConfig } from '../src/composition/asset-shop.ts';
import { createEconomyLedger } from '../src/economy/ledger.ts';
import { routeOf } from '../src/route/route.ts';

const [accountId, ...rest] = process.argv.slice(2);
const config = readAssetShopConfig(process.env);
if (!config || !process.env.DATABASE_URL || !accountId || routeOf(accountId) === null || rest.length)
  throw new Error('Choose the local development shop and one admitted account.');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
try {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL statement_timeout = '5s'");
    const admission = await lockNativeEconomyAdmission(client, { node: config.node, accountId });
    if (admission !== 'allowed') throw new Error('Test wallet unavailable.');
    const ledger = createEconomyLedger(
      { transaction: (work) => work(client), read: (work) => work(client) },
      config.bookId,
    );
    const assetId = 'points';
    const asset = await ledger.provisionAsset({ id: assetId, scale: 0, transferable: true });
    if (asset.kind !== 'ok') throw new Error('Incompatible test currency.');
    const opening = await ledger.issue({
      assetId,
      accountId,
      amount: '1000',
      operationId: 'shop/opening/' + accountId,
    });
    if (opening.kind !== 'ok') throw new Error('Opening balance unavailable.');
    await client.query('COMMIT');
    console.log('Test wallet opening recorded. Repeating this command keeps the same credit.');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
