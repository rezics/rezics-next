import { parseArgs } from 'node:util';
import { Pool } from 'pg';
import { readAssetShopConfig } from '../src/composition/asset-shop.ts';
import { nativeQueryValues } from '../src/database/native-source-query.ts';
import cases from '../src/commerce/asset-order-cases.sql';
import reply from '../src/commerce/asset-order-reply.sql';

const config = readAssetShopConfig(process.env);
if (!config || process.env.NODE_ENV !== 'development' || !process.env.DATABASE_URL)
  throw new Error('Choose the local development shop.');
const text = { type: 'string' } as const;
const { values } = parseArgs({ options: { order: text, revision: text, reply: text, status: text, after: text } });
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
try {
  const book = config.bookId;
  const status = values.status ?? 'pending';
  if (values.order === undefined && values.revision === undefined && values.reply === undefined) {
    if (!['pending', 'details', 'answered'].includes(status)) throw new Error('Choose pending, details or answered.');
    const { rows } = await pool.query(
      cases.sql,
      nativeQueryValues(cases, {
        book,
        status,
        after: values.after ?? '00000000-0000-0000-0000-000000000000',
      }),
    );
    console.log(
      JSON.stringify({ cases: rows.slice(0, 50), next: rows.length > 50 ? rows[49].order_id : null }, null, 2),
    );
  } else {
    const message = values.reply?.trim();
    const revision = Number(values.revision);
    if (
      values.after !== undefined ||
      !values.order ||
      !Number.isInteger(revision) ||
      revision < 1 ||
      revision > 2147483647 ||
      !message ||
      message.length > 500 ||
      /[\x00-\x1f\x7f]/.test(message) ||
      !['details', 'answered'].includes(status)
    )
      throw new Error('Choose --order, --revision, --status details or answered, and a short buyer-visible --reply.');
    const result = await pool.query(
      reply.sql,
      nativeQueryValues(reply, {
        book,
        status,
        order_id: values.order,
        revision,
        reply: message,
      }),
    );
    if (result.rowCount !== 1) throw new Error('Review the pending order and revision again.');
    console.log(JSON.stringify({ order: values.order, status }));
  }
} finally {
  await pool.end();
}
