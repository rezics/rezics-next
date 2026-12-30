import { DBOS } from '@dbos-inc/dbos-sdk';
import { withReadTransaction } from '../semantic/read.ts';
import { runOperationalTransaction, enqueueIntent } from '../command/operational.ts';
import type { WorkContext } from '../work/registry.ts';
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
  let advanced = false;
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
      if (!pendingHome(error)) throw error;
    }
  }
  return advanced;
}

function pendingHome(error: unknown) {
  return (
    error instanceof LiveCopyPendingError ||
    (error instanceof CommandUnavailableError && ['fenced', 'moved'].includes(error.reason))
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
    { mode: 'work-step', partition, kind: WORKFLOW, accounts: [], workClient: context.client },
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
export async function registerLiveCopyRecovery(context: WorkContext) {
  const advance = DBOS.registerStep((partition: number) => recoverLiveCopyPartition(context, partition), {
    name: 'access.liveCopy.page',
    ...COMMAND_STEP_RETRIES,
  });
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
      try {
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
        return true;
      } catch (error) {
        if (pendingHome(error)) return false;
        throw error;
      }
    },
    { name: 'access.liveCopy.continue', ...COMMAND_STEP_RETRIES },
  );
  // Scheduling refuses an unavailable target before its page can run. Visit
  // later homes in this sweep while the failed home's native work remains due.
  const next = async (input: Sweep) => {
    for (let partition = input.partition; partition < 4096; partition++)
      if ((await continuation({ ...input, partition })) !== false) return;
  };
  DBOS.registerWorkflow(
    async (input: Sweep) => {
      // A stream of writes at one home must yield within the same sweep.
      for (let page = 0; page < 8; page++) if (!(await advance(input.partition))) break;
      await next({ ...input, partition: input.partition + 1, segment: input.segment + 1 });
    },
    { name: WORKFLOW },
  );
  DBOS.registerWorkflow(
    async () => {
      await next({ accounts: [], partition: 0, root: DBOS.workflowID!, segment: 0 });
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
