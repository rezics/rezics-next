import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { Pool } from 'pg';
import { readAssetShopConfig } from '../src/composition/asset-shop.ts';
import { reviewAssetSubmission, requestAssetChanges, reviewPage } from '../src/commerce/asset-review.ts';

const config = readAssetShopConfig(process.env);
if (!config || !process.env.DATABASE_URL) throw new Error('Choose the local development shop.');
const text = { type: 'string' } as const;
const { values } = parseArgs({
  options: { submission: text, stamp: text, output: text, queue: text, after: text, changes: text },
});
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
try {
  const { submission, stamp, changes, output, queue, after } = values;
  if (!submission && !stamp && !output && changes === undefined) {
    console.log(JSON.stringify(await reviewPage(pool, config.bookId, queue ?? 'ready', after), null, 2));
  } else {
    if (!submission || !stamp || queue || after || !!output === (changes !== undefined))
      throw new Error('Choose --submission, --stamp and either --changes with a reason or a fresh --output directory.');
    if (changes !== undefined) {
      await requestAssetChanges(pool, config.bookId, submission, stamp, changes);
      console.log(JSON.stringify({ submission, status: 'changes' }));
    } else {
      const destination = resolve(output!);
      const stock = await reviewAssetSubmission(pool, config, submission, stamp, destination);
      console.log(JSON.stringify({ output: destination, approved: stock.inventory.offers.at(-1)?.id, active: false }));
    }
  }
} finally {
  await pool.end();
}
