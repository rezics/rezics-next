import type { Pool } from 'pg';
import { checkoutWorkKey } from '../../../src/commerce/enqueue.ts';

export type CheckoutObservation = {
  status: 'done' | 'failed' | 'leased' | 'waiting' | 'scheduled' | 'due';
  kind: string;
  lane: string | null;
  nextRun: Date | null;
  attempt: number;
  failure: string | null;
  intent: string | null;
  payload: unknown;
  orderId: string | null;
};

/** Observe the real owner checkpoint through the same stable trigger as ingress. */
export async function checkoutJob(pool: Pool, id: string) {
  return (
    await pool.query<CheckoutObservation>(
      `SELECT kind,session_lane AS lane,attempt,next_run AS "nextRun",failure,intent,payload,order_id AS "orderId",
              CASE WHEN failure IS NOT NULL THEN 'failed'
                   WHEN finished_at IS NOT NULL THEN 'done'
                   WHEN lease_id IS NOT NULL THEN 'leased'
                   WHEN next_run IS NULL THEN 'waiting'
                   WHEN next_run>statement_timestamp() THEN 'scheduled'
                   ELSE 'due' END AS status
       FROM commerce.checkout_work WHERE trigger_key=$1`,
      [checkoutWorkKey(id)],
    )
  ).rows[0];
}

export async function finishCheckout(pool: Pool, id: string) {
  const deadline = performance.now() + 30_000;
  while (performance.now() < deadline) {
    const job = await checkoutJob(pool, id);
    if (job?.status === 'done') return;
    if (job?.failure) throw new Error(`Checkout failed (${job.failure})`);
    await Bun.sleep(10);
  }
  throw new Error('Checkout checkpoint did not finish');
}

/** Advance one scheduled deadline or expired process lease. Preserve the native job and generation. */
export async function releaseCheckout(pool: Pool, id: string) {
  const result = await pool.query(
    'UPDATE commerce.checkout_work SET next_run=statement_timestamp() WHERE trigger_key=$1 AND next_run IS NOT NULL',
    [checkoutWorkKey(id)],
  );
  if (result.rowCount !== 1) throw new Error('No scheduled Checkout task');
}
