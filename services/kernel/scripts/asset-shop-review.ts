import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { Pool } from 'pg';
import { readAssetShopConfig } from '../src/composition/asset-shop.ts';
import { reviewAssetSubmission } from '../src/commerce/asset-review.ts';

const config = readAssetShopConfig(process.env);
if (!config || !process.env.DATABASE_URL) throw new Error('Choose the local development shop.');
const text = { type: 'string' } as const;
const { values } = parseArgs({ options: { submission: text, stamp: text, output: text } });
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
try {
  if (!values.submission && !values.stamp && !values.output) {
    const { rows } = await pool.query(
      `SELECT submission_id,stamp,proposal,accepted,(capacity=received) AS uploaded
     FROM commerce.test_asset_submission WHERE book_id=$1 AND NOT withdrawn ORDER BY created_at DESC LIMIT 100`,
      [config.bookId],
    );
    console.log(JSON.stringify(rows, null, 2));
  } else {
    if (!values.submission || !values.stamp || !values.output)
      throw new Error('Choose --submission, --stamp and a fresh --output directory.');
    const output = resolve(values.output);
    const stock = await reviewAssetSubmission(pool, config, values.submission, values.stamp, output);
    console.log(JSON.stringify({ output, approved: stock.inventory.offers.at(-1)?.id, active: false }));
  }
} finally {
  await pool.end();
}
