import { DBOS } from '@dbos-inc/dbos-sdk';
import type { Pool } from 'pg';
import { PARTITIONS } from '../route/route.ts';
import { withReadTransaction } from '../semantic/read.ts';
import { runOperationalTransaction, enqueueIntent } from '../command/operational.ts';
import type { WorkContext } from '../work/registry.ts';
import { COMMAND_STEP_RETRIES } from '../work/retries.ts';
import {
  recoverCreatorSale,
  emptyCreatorSalesBootstrapHome,
  bootstrapCreatorSalesHome,
  bootstrapCreatorSalesIntentsHome,
} from '../commerce/creator-sales-work.ts';
import { recoverSubjectListing, bootstrapSubjectListingHome, emptyListingBootstrapHome } from '../library/listing.ts';
import { LiveCopyPendingError } from './live-copy.ts';
import { readLiveCopyLineage } from './live-copy-lineage.ts';
import { CommandUnavailableError } from './unavailable.ts';

const WORKFLOW = 'access.liveCopy.recover';
type Sweep = { accounts: []; partition: number; root: string; segment: number };
/** Maintained native pending index, not an account/history scan. Every result is a locator.
 * The dispatch timestamp only bounds scheduler work; it NEVER consumes a lifecycle hold. */
export async function recoverLiveCopyPartition(
  context: Pick<WorkContext, 'pool' | 'client'>,
  partition: number,
): Promise<boolean> {
  if (!Number.isInteger(partition) || partition < 0 || partition >= 4096)
    throw new TypeError('Invalid live copy recovery home');
  try {
    return await recoverHome(context, partition);
  } catch (error) {
    // These native evidence gaps keep the original frontier/hold unchanged. Returning
    // false advances only this scheduler sweep, never coverage or a terminal result.
    if (
      error instanceof LiveCopyPendingError ||
      (error instanceof CommandUnavailableError && ['fenced', 'moved'].includes(error.reason))
    )
      return false;
    throw error;
  }
}
async function completeEmptyBootstrapHome(context: Pick<WorkContext, 'pool' | 'client'>, partition: number) {
  return runOperationalTransaction(
    context.pool,
    { mode: 'work-step', partition, kind: WORKFLOW, accounts: [], workClient: context.client },
    async (tx) => {
      await readLiveCopyLineage(tx, partition);
      const frontier = await tx.query<{ complete: boolean }>(
        `SELECT covered AND sales_covered AND work_covered AND receipts_covered AS complete
         FROM access.live_copy_bootstrap WHERE partition_no=$1 FOR UPDATE`,
        [partition],
      );
      if (!frontier.rows.length) throw new LiveCopyPendingError('Live copy migration frontier unavailable');
      if (frontier.rows[0]!.complete) return true;
      if (!(await emptyListingBootstrapHome(tx, partition)) || !(await emptyCreatorSalesBootstrapHome(tx, partition)))
        return false;
      // This serializable home transaction observed all five raw inventories empty under the original frontier lock.
      await tx.query(
        `UPDATE access.live_copy_bootstrap SET covered=true, sales_covered=true, work_covered=true, receipts_covered=true
         WHERE partition_no=$1`,
        [partition],
      );
      return true;
    },
  );
}

async function recoverHome(context: Pick<WorkContext, 'pool' | 'client'>, partition: number): Promise<boolean> {
  const pending = await withReadTransaction(
    context.pool,
    async (tx) =>
      (
        await tx.query<{
          route: number;
          transition_id: string;
          module: string;
        }>(
          `SELECT route,transition_id,module FROM access.live_copy_transition
      WHERE route BETWEEN $1 AND $2 AND state='pending' AND next_run<=now()
      ORDER BY route,next_run,transition_id LIMIT 1`,
          [partition * 16, partition * 16 + 15],
        )
      ).rows[0],
  );
  if (!pending) {
    if (await completeEmptyBootstrapHome(context, partition)) return false;
    try {
      if (await bootstrapSubjectListingHome(context, partition)) return true;
    } catch (error) {
      if (!(error instanceof LiveCopyPendingError)) throw error;
    }
    try {
      if (await bootstrapCreatorSalesHome(context, partition)) return true;
    } catch (error) {
      if (!(error instanceof LiveCopyPendingError)) throw error;
    }
    return bootstrapCreatorSalesIntentsHome(context, partition);
  }
  await runOperationalTransaction(
    context.pool,
    { mode: 'work-step', partition, kind: WORKFLOW, accounts: [], workClient: context.client },
    async (tx) => {
      await readLiveCopyLineage(tx, partition);
      await tx.query(
        `UPDATE access.live_copy_transition SET next_run=now()+interval '10 minutes'
      WHERE route=$1 AND transition_id=$2 AND state='pending'`,
        [pending.route, pending.transition_id],
      );
    },
  );
  const locator = { route: pending.route, transitionId: pending.transition_id };
  if (pending.module === 'commerce.creator-sale') await recoverCreatorSale(context, locator);
  else if (pending.module === 'library.subject-listing') await recoverSubjectListing(context, locator);
  else throw new Error('Unknown native live copy module');
  return true;
}
/** Seek scheduler candidates only. Each of the four migration frontiers still needs its native owner. */
export async function nextLiveCopyRecoveryHome(pool: Pool, from: number): Promise<number> {
  if (!Number.isInteger(from) || from < 0 || from > PARTITIONS) throw new RangeError('Invalid live copy frontier');
  if (from === PARTITIONS) return PARTITIONS;
  const result = await pool.query<{ partition_no: number }>(
    `SELECT partition_no FROM (
       (SELECT partition_no FROM access.live_copy_bootstrap WHERE partition_no >= $1
        AND NOT (covered AND sales_covered AND work_covered AND receipts_covered)
        ORDER BY partition_no LIMIT 1)
       UNION ALL
       (SELECT route / 16 AS partition_no FROM access.live_copy_transition
        WHERE route >= $1 * 16 AND state='pending' ORDER BY route, next_run, transition_id LIMIT 1)
     ) candidates ORDER BY partition_no LIMIT 1`,
    [from],
  );
  return result.rows[0]?.partition_no ?? PARTITIONS;
}

export async function registerLiveCopyRecovery(context: WorkContext) {
  const advance = DBOS.registerStep(
    async (from: number): Promise<number | boolean> => {
      const home = await nextLiveCopyRecoveryHome(context.pool, from);
      if (home === PARTITIONS || (await recoverLiveCopyPartition(context, home))) return home;
      return nextLiveCopyRecoveryHome(context.pool, home + 1);
    },
    { name: 'access.liveCopy.page', ...COMMAND_STEP_RETRIES },
  );
  const continuation = DBOS.registerStep(
    async (input: Sweep) => {
      if (
        !input ||
        !Array.isArray(input.accounts) ||
        input.accounts.length ||
        !Number.isInteger(input.partition) ||
        input.partition < 0 ||
        input.partition >= 4096
      )
        throw new TypeError('Invalid live copy sweep');
      await runOperationalTransaction(
        context.pool,
        { mode: 'work-step', partition: input.partition, kind: WORKFLOW, accounts: [], workClient: context.client },
        async (tx) => {
          await readLiveCopyLineage(tx, input.partition);
          await enqueueIntent(tx, {
            queue: 'maintenance',
            workflowName: WORKFLOW,
            workflowId: `${input.root}:${input.segment}`,
            input,
          });
        },
      );
    },
    { name: 'access.liveCopy.continue', ...COMMAND_STEP_RETRIES },
  );
  DBOS.registerWorkflow(
    async (input: Sweep) => {
      const next = await advance(input.partition);
      // Existing durable pages recorded whether their exact input home had more work.
      const partition = typeof next === 'number' ? next : input.partition + (next ? 0 : 1);
      if (partition < 4096) await continuation({ ...input, partition, segment: input.segment + 1 });
    },
    { name: WORKFLOW },
  );
  DBOS.registerWorkflow(
    async () => {
      await continuation({ accounts: [], partition: 0, root: DBOS.workflowID!, segment: 0 });
    },
    { name: 'access.liveCopy.sweep' },
  );
  await context.client.applySchedules([
    {
      scheduleName: 'access.liveCopy.every-10-minutes',
      workflowName: 'access.liveCopy.sweep',
      schedule: '*/10 * * * *',
      cronTimezone: 'UTC',
      automaticBackfill: false,
      queueName: 'maintenance',
    },
  ]);
}
