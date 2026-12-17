import { parseArgs } from 'node:util';
import { Pool } from 'pg';
import { readAssetShopConfig, bindAssetShop } from '../src/composition/asset-shop.ts';
import { subscriptionProduct } from '../src/commerce/asset-subscriptions.ts';

const { values } = parseArgs({ options: { execute: { type: 'boolean' }, after: { type: 'string' } } });
if (
  values.after !== undefined &&
  !/^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(values.after)
)
  throw new Error('Choose a subscription cursor.');
const config = readAssetShopConfig(process.env);
if (!config || !process.env.DATABASE_URL) throw new Error('Choose a private development book and database.');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
try {
  const shop = bindAssetShop(pool, { assetShop: config }, process.env.NODE_ENV);
  if (!shop) throw new Error('This shop is unavailable.');
  const { rows } = await pool.query<{
    buyer_id: string;
    subscription_id: string;
    revision: number;
    period_id: string;
    ends_at: Date;
  }>(
    `SELECT buyer_id,subscription_id,revision,period_id,ends_at FROM commerce.test_subscription
    WHERE book_id=$1 AND product=$2 AND renewal_consent AND cancelled_at IS NULL
      AND ends_at<=statement_timestamp() AND renew_before>statement_timestamp()
      AND ($3::uuid IS NULL OR subscription_id>$3) ORDER BY subscription_id LIMIT 33`,
    [config.bookId, subscriptionProduct, values.after ?? null],
  );
  const results = [];
  for (const {
    buyer_id: accountId,
    subscription_id: subscriptionId,
    revision,
    period_id: periodId,
    ends_at: due,
  } of rows.slice(0, 32)) {
    if (!values.execute) {
      results.push({ subscriptionId, due });
      continue;
    }
    try {
      // A concurrent cancel, renewal, changed plan or withdrawn privilege must defeat this observation.
      await shop.commit({ accountId, deadline: Date.now() + 5000 }, 'period/' + periodId, {
        kind: 'renew',
        subscriptionId,
        revision,
      });
      results.push({ subscriptionId, due, result: 'renewed' });
    } catch {
      results.push({ subscriptionId, due, result: 'review' });
      process.exitCode = 2;
    }
  }
  console.log(
    JSON.stringify(
      { execute: !!values.execute, results, next: rows.length > 32 ? rows[31]!.subscription_id : null },
      null,
      2,
    ),
  );
} finally {
  await pool.end();
}
