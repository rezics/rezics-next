import type { Pool, PoolClient } from 'pg';

/** Stage expiry and owner epoch cannot be rewritten after creation. Move the
 * database clock for this stage's expiry comparisons, or present a different
 * owner epoch to the authorized read. The real locks, writes, receipts and
 * guard triggers remain in effect. */
export async function withStageObservation<T>(
  pool: Pool,
  stageId: string,
  change: 'expired' | 'other-epoch',
  operation: () => Promise<T>,
): Promise<T> {
  const originals = new Map<PoolClient, PoolClient['query']>();
  function attach(client: PoolClient) {
    if (originals.has(client)) return;
    const original = client.query;
    originals.set(client, original);
    client.query = function (this: PoolClient, ...args: unknown[]) {
      const config = args[0] as string | { text?: string; values?: unknown[] };
      const sql = typeof config === 'string' ? config : config?.text;
      const values = Array.isArray(args[1]) ? args[1] : typeof config === 'string' ? undefined : config?.values;
      if (values?.[2] === stageId && sql && /\bcontent\.hosted_publication_staging\b/.test(sql)) {
        const text = change === 'expired'
          ? sql.replace('expires_at<=clock_timestamp()', "expires_at<=(clock_timestamp()+interval '25 hours')")
          : sql.replace('owner_epoch::text AS owner_epoch', '(owner_epoch+1)::text AS owner_epoch');
        if (text !== sql) args[0] = typeof config === 'string' ? text : { ...config, text };
      }
      return Reflect.apply(original, this, args);
    } as PoolClient['query'];
  }
  pool.on('acquire', attach);
  try {
    return await operation();
  } finally {
    pool.off('acquire', attach);
    for (const [client, original] of originals) client.query = original;
  }
}
