import type { PoolClient } from 'pg';
import type { Promotion } from '../promotion-contract.ts';

type Query = Pick<PoolClient, 'query'>;

/** Read after locking the order and before pricing. Always run and post within the caller's transaction. */
export async function promotionContext(
  tx: Query,
  bookId: string,
  buyerId: string,
  rules: readonly Promotion[],
  reserve: boolean,
) {
  const limited = rules.filter((rule) => rule.maxUses || rule.perBuyer).map((rule) => rule.id);
  if (reserve && limited.length)
    await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', ['promotion-limits/' + bookId]);
  const counts = new Map<string, { used: number; byBuyer: number }>();
  if (limited.length) {
    const { rows } = await tx.query<{ campaign_id: string; used: number; personal: number }>(
      `SELECT campaign_id,count(*)::integer AS used,(count(*) FILTER(WHERE buyer_id=$2))::integer AS personal
        FROM economy.promotion_redemption WHERE book_id=$1 AND campaign_id=ANY($3::text[]) GROUP BY campaign_id`,
      [bookId, buyerId, limited],
    );
    for (const row of rows) counts.set(row.campaign_id, { used: row.used, byBuyer: row.personal });
  }
  const now = (await tx.query<{ at: Date }>('SELECT clock_timestamp() AS at')).rows[0]!.at;
  return {
    counts,
    now,
    async consume(campaignId: string, checkoutId: string, discount: string) {
      const rule = rules.find((r) => r.id === campaignId);
      if (!rule || !reserve) throw new Error('Promotion reservation missing.');
      const count = counts.get(rule.id);
      if (
        (rule.maxUses && (count?.used ?? 0) >= rule.maxUses) ||
        (rule.perBuyer && (count?.byBuyer ?? 0) >= rule.perBuyer)
      )
        throw new Error('Promotion limit reached.');
      await tx.query(
        `INSERT INTO economy.promotion_redemption (book_id,campaign_id,checkout_id,buyer_id,asset_id,discount)
        VALUES ($1,$2,$3,$4,$5,$6)`,
        [bookId, campaignId, checkoutId, buyerId, rule.assetId, discount],
      );
    },
  };
}
