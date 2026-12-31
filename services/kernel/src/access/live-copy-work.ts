import { PARTITIONS } from '../route/route.ts';
import { withReadTransaction } from '../semantic/read.ts';
import { runOperationalTransaction } from '../command/operational.ts';
import { retireWorkSchedule, startPageService, type WorkContext } from '../work/registry.ts';
import { COMMAND_STEP_RETRIES } from '../work/retries.ts';
import {
  recoverCreatorSale,
  bootstrapCreatorSalesHome,
  bootstrapCreatorSalesIntentsHome,
} from '../commerce/creator-sales-work.ts';
import { recoverSubjectListing, bootstrapSubjectListingHome } from '../library/listing.ts';
import { LiveCopyPendingError } from './live-copy.ts';
import { readLiveCopyLineage } from './live-copy-lineage.ts';
import { CommandUnavailableError } from './unavailable.ts';

const operation = 'access.liveCopy.recover';
const pagesPerVisit = 8;
const sweepMs = 10 * 60_000;
const visitInterval = () => sweepMs / PARTITIONS;
type Recovery = Pick<WorkContext, 'pool' | 'client'>;

/** Maintained native pending index, not an account/history scan. Every result is a locator.
 * The dispatch timestamp only bounds scheduler work; it NEVER consumes a lifecycle hold. */
export async function recoverLiveCopyPartition(context: Recovery, partition: number): Promise<boolean> {
  if (!Number.isInteger(partition) || partition < 0 || partition >= PARTITIONS)
    throw new TypeError('Invalid live copy recovery home');
  // The target must be admitted even on a bootstrap-only page. Revalidate
  // each visit and release the home before opening any receiver.
  try {
    await runOperationalTransaction(
      context.pool,
      { mode: 'work-step', partition, kind: operation, accounts: [], workClient: context.client },
      (tx) => readLiveCopyLineage(tx, partition),
    );
  } catch (error) {
    if (pendingHome(error)) return false;
    throw error;
  }

  let advanced = false;
  const failures: unknown[] = [];
  // Keep the four inventories independent. An unreceivable original cannot
  // prevent an unrelated listing, sale or intent from reaching its own cut.
  for (const recover of [
    recoverHome,
    bootstrapSubjectListingHome,
    bootstrapCreatorSalesHome,
    bootstrapCreatorSalesIntentsHome,
  ]) {
    try {
      if (await recover(context, partition)) advanced = true;
    } catch (error) {
      if (!pendingHome(error)) failures.push(error);
    }
  }
  if (failures.length === 1) throw failures[0];
  if (failures.length > 1) throw new AggregateError(failures, 'Live copy recovery failed');
  return advanced;
}

function pendingHome(error: unknown) {
  return (
    error instanceof LiveCopyPendingError ||
    (error instanceof CommandUnavailableError && ['fenced', 'moved'].includes(error.reason))
  );
}
async function recoverHome(context: Recovery, partition: number): Promise<boolean> {
  const pending = await withReadTransaction(
    context.pool,
    async (tx) =>
      (
        await tx.query<{
          route: number;
          transition_id: string;
          module: string;
        }>(
          `SELECT due.route,due.transition_id,due.module
       FROM generate_series($1::integer,$2::integer) home(route)
       CROSS JOIN LATERAL (
         SELECT t.route,t.transition_id,t.module,t.next_run FROM access.live_copy_transition t
         WHERE t.route=home.route AND t.state='pending' AND t.next_run<=now()
         ORDER BY t.next_run,t.transition_id LIMIT 1
       ) due
       ORDER BY due.next_run,due.route,due.transition_id LIMIT 1`,
          [partition * 16, partition * 16 + 15],
        )
      ).rows[0],
  );
  if (!pending) return false;
  const claimed = await runOperationalTransaction(
    context.pool,
    { mode: 'work-step', partition, kind: operation, accounts: [], workClient: context.client },
    async (tx) => {
      await readLiveCopyLineage(tx, partition);
      const changed = await tx.query(
        `UPDATE access.live_copy_transition SET next_run=now()+interval '10 minutes'
      WHERE route=$1 AND transition_id=$2 AND state='pending' AND next_run<=now()`,
        [pending.route, pending.transition_id],
      );
      return changed.rowCount === 1;
    },
  );
  if (!claimed) return false;
  const locator = { route: pending.route, transitionId: pending.transition_id };
  if (pending.module === 'commerce.creator-sale') await recoverCreatorSale(context, locator);
  else if (pending.module === 'library.subject-listing') await recoverSubjectListing(context, locator);
  else throw new Error('Unknown native live copy module');
  return true;
}

/** Only the order of polling is local. Transition claims and each owner's
 * coverage frontier survive a restart. Backoff holds no connection and
 * cannot advance the durable frontiers or release a lifecycle hold. */
export function liveCopyRecoveryPages(
  advance: (partition: number) => Promise<boolean>,
  first: number,
  elapsed = () => performance.now(),
) {
  if (!Number.isInteger(first) || first < 0 || first >= PARTITIONS)
    throw new TypeError('Invalid live copy recovery home');
  let partition = first;
  const visitMs = visitInterval();
  let pages = 0;
  let nextVisit = elapsed();
  let lastWasRetry = false;
  const { shouldRetry, maxAttempts, intervalSeconds, backoffRate } = COMMAND_STEP_RETRIES;
  // Within a retry number the delay is fixed, so insertion order is due order.
  // At most one entry per home, one head probe per retry number, no backlog scan.
  const waiting = Array.from({ length: maxAttempts - 1 }, () => new Map<number, number>());
  function takeRetry() {
    const now = elapsed();
    let due: { home: number; at: number; attempt: number } | undefined;
    for (const [index, queue] of waiting.entries()) {
      const head = queue.entries().next().value;
      if (head && head[1] <= now && (!due || head[1] < due.at)) {
        due = { home: head[0], at: head[1], attempt: index + 2 };
      }
    }
    if (due) waiting[due.attempt - 2]!.delete(due.home);
    return due;
  }
  return async () => {
    // Even a continuous stream of retries leaves every second turn to the sweep.
    const retry = lastWasRetry ? undefined : takeRetry();
    lastWasRetry = retry !== undefined;
    if (!retry && !pages && elapsed() < nextVisit) return false;
    const home = retry?.home ?? partition;
    let repeat = false;
    try {
      if (!retry && waiting.some((queue) => queue.has(home))) return false;
      const advanced = await advance(home);
      repeat = advanced && !retry && ++pages < pagesPerVisit;
      return advanced;
    } catch (error) {
      const retryable = error instanceof AggregateError ? error.errors.some(shouldRetry) : shouldRetry(error);
      const attempt = retry?.attempt ?? 1;
      if (retryable && attempt < maxAttempts) {
        const delay = 1000 * intervalSeconds * backoffRate ** (attempt - 1);
        waiting[attempt - 1]!.set(home, elapsed() + delay);
      }
      throw error;
    } finally {
      if (!retry && !repeat) {
        partition = (partition + 1) % PARTITIONS;
        pages = 0;
        // Spread a complete rotation over the original ten-minute UTC
        // period, including when every visited home still has work.
        // A late turn keeps the next home and never accumulates missed runs.
        nextVisit = Math.max(nextVisit + visitMs, elapsed() - sweepMs + visitMs);
      }
    }
  };
}

export async function registerLiveCopyRecovery(context: WorkContext, initialPartition?: number) {
  await retireWorkSchedule(context, {
    scheduleName: 'access.liveCopy.every-10-minutes',
    workflowName: 'access.liveCopy.sweep',
    schedule: '*/10 * * * *',
    queueName: 'maintenance',
  });
  context.addService(() => {
    // A restart picks up at the current UTC slot. Native state alone
    // decides whether a transition is due or an inventory is covered.
    const visitMs = visitInterval();
    const first = initialPartition ?? Math.floor((Date.now() % sweepMs) / visitMs);
    return startPageService(
      context.pool,
      { consumer: 'access_live_copy', activeMs: 0, idleMs: Math.floor(visitMs / 2) },
      liveCopyRecoveryPages((partition) => recoverLiveCopyPartition(context, partition), first),
    );
  });
}
