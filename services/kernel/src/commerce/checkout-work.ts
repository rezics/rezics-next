import type { Pool, PoolClient } from 'pg';
import { beginTransaction, rollbackTransaction, withConnection } from '../database/pool.ts';
import { deadlineFor, withRequestDeadline } from '../request/deadline.ts';
import { startPageService, type WorkService } from '../work/registry.ts';
import { COMMAND_STEP_RETRIES } from '../work/retries.ts';
import { StripeUnavailableError } from './model.ts';
import { CheckoutMismatchError } from './settlement.ts';
import { enqueueCheckout } from './enqueue.ts';
import { orderExpiryWorkflowId } from './work-contract.ts';
import claim from './checkout-work-claim.sql';
import finish from './checkout-work-finish.sql';
import lock from './checkout-work-lock.sql';
import promote from './checkout-work-promote.sql';
import resolve from './checkout-work-resolve.sql';
import retry from './checkout-work-retry.sql';

export type CheckoutJob = Awaited<ReturnType<typeof claim.run>>[number];
export type CheckoutProgress =
  | { kind: 'refresh'; orderId: string; intent: string; lane: string }
  | { kind: 'expiry'; orderId: string; expiresAt: string }
  | { kind: 'done' };
type Run = (job: CheckoutJob) => Promise<CheckoutProgress>;

/** Admission and release of a Session share a transaction lock. Every state
 * change also checks the lease in case a stopped worker outlives its replacement. */
async function transition(pool: Pool, lane: string | null, body: (tx: PoolClient) => Promise<void>) {
  await withConnection(pool, async (tx) => {
    await beginTransaction(tx, tx, 'BEGIN ISOLATION LEVEL READ COMMITTED');
    try {
      if (lane) await lock.run(tx, { lane });
      await body(tx);
      await tx.query('COMMIT');
    } catch (error) {
      await rollbackTransaction(tx);
      throw error;
    }
  });
}

export async function runCheckoutTurn(pool: Pool, job: CheckoutJob, run: Run) {
  const { key, lease, lane } = job;
  if (!lease) throw new Error('Checkout lease missing');
  let result: CheckoutProgress | undefined;
  let failure: 'mismatch' | 'unavailable' | 'command' | null = null;
  try {
    result = await withRequestDeadline(deadlineFor(20_000), () => run(job));
  } catch (error) {
    const unavailable = error instanceof StripeUnavailableError || COMMAND_STEP_RETRIES.shouldRetry(error);
    const attempts = job.kind === 'royalty' ? 10 : lane ? COMMAND_STEP_RETRIES.maxAttempts : 5;
    if ((unavailable || job.kind === 'royalty') && job.attempt + 1 < attempts) {
      await retry.run(pool, {
        key,
        lease,
        delay: COMMAND_STEP_RETRIES.intervalSeconds * COMMAND_STEP_RETRIES.backoffRate ** job.attempt,
      });
      return;
    }
    failure = error instanceof CheckoutMismatchError ? 'mismatch' : unavailable ? 'unavailable' : 'command';
  }
  const progress = result;
  if (progress?.kind === 'refresh') {
    await transition(pool, progress.lane, async (tx) => {
      await resolve.run(tx, { key, lease, order_id: progress.orderId, intent: progress.intent, lane: progress.lane });
    });
    return;
  }
  await transition(pool, lane, async (tx) => {
    if (!(await finish.run(tx, { key, lease, failure }))?.applied) return;
    if (progress?.kind === 'expiry') await enqueueCheckout(tx, orderExpiryWorkflowId(progress.orderId), progress);
    if (lane) await promote.run(tx, { lane });
  });
}

/** Workers release the claim connection before provider calls. Different Sessions
 * can make progress while one is blocked, within the same physical attempt bound. */
export function startCheckoutService(pool: Pool, capacity: number, run: Run): WorkService {
  const active = new Set<Promise<void>>();
  let failed = false;
  const service = startPageService(
    pool,
    { consumer: 'commerce_checkout', activeMs: 5, idleMs: 100, retryMs: 1000 },
    async () => {
      if (failed) {
        failed = false;
        throw new Error('Checkout checkpoint unavailable');
      }
      if (active.size >= capacity) return false;
      const jobs = await claim.run(pool, { capacity: capacity - active.size });
      for (const job of jobs) {
        const completion: Promise<void> = runCheckoutTurn(pool, job, run)
          .catch(() => {
            // A lost checkpoint leaves the original lease and exact command identity recoverable.
            failed = true;
          })
          .finally(() => {
            active.delete(completion);
          });
        active.add(completion);
      }
      return jobs.length !== 0;
    },
  );
  return {
    async stop() {
      await service.stop();
      await Promise.all(active);
    },
  };
}
