import type { PoolClient } from 'pg';
import { nativeQueryValues } from '../../database/native-source-query.ts';
import displayTerms from './market-display-terms.sql';
import paymentAssets from './market-payment-assets.sql';

type Query = Pick<PoolClient, 'query'>;

/** Use the admitting transaction and keep each page in its original order. */
export async function readMarketDisplayTerms(
  client: Query,
  bookId: string,
  itemHomeId: string,
  records: readonly { itemId: string; assetId: string }[],
) {
  const { rows } = await client.query<{ itemName: string; scale: number }>(
    displayTerms.sql,
    nativeQueryValues(displayTerms, {
      book: bookId,
      home: itemHomeId,
      items: records.map((record) => record.itemId),
      assets: records.map((record) => record.assetId),
    }),
  );
  return rows;
}

export async function readMarketPaymentAssets(client: Query, bookId: string, input: { after: string; limit: number }) {
  const { rows } = await client.query<{ assetId: string; scale: number }>(
    paymentAssets.sql,
    nativeQueryValues(paymentAssets, { book: bookId, after: input.after, take: input.limit + 1 }),
  );
  const assets = rows.slice(0, input.limit);
  return { assets, next: rows.length > input.limit ? assets.at(-1)!.assetId : null };
}
