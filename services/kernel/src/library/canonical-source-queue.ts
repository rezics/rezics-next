import { currentOperationalResources, type OperationalTransaction } from '../command/operational.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { withBoundedCommandConnection } from '../database/pool.ts';
import { partitionOf } from '../route/route.ts';
import { startPageService, type WorkContext } from '../work/registry.ts';
import { COMMAND_STEP_RETRIES } from '../work/retries.ts';
import claim from './canonical-source-job-claim.sql';
import finish from './canonical-source-job-finish.sql';
import request from './canonical-source-job-request.sql';
import { requireRoute, workStepDeadline } from './collection-command-work.ts';

/** The locked native mutation and its next turn commit together, including an overflow read's wake. */
export async function enqueueCanonicalSource(tx: OperationalTransaction, accountId: string, collectionId: string) {
  const { accounts, partition } = currentOperationalResources(tx);
  const route = requireRoute(accountId);
  if (
    accounts.length !== 1 ||
    accounts[0] !== accountId ||
    partitionOf(route) !== partition ||
    partitionOf(requireRoute(collectionId)) !== partition
  )
    throw new TypeError('Unfenced canonical Source wake');
  await nativeSourceQuery(tx, request, { route, account_id: accountId, collection_id: collectionId });
}

/** A committed advance, including registration handoff, explicitly re-arms the job. A stall without
 * a committed successor yields to normal discovery. No result, exception or account enters the SDK. */
export function registerCanonicalSourceQueue(
  context: WorkContext,
  advance: (locator: { accounts: [string]; collectionId: string }) => Promise<unknown>,
) {
  if (context.drainOriginals) return;
  context.addService(() =>
    startPageService(context.pool, { consumer: 'library_canonical_source', activeMs: 0, idleMs: 250 }, async () => {
      const job = await withBoundedCommandConnection(context.pool, workStepDeadline(), (connection) =>
        claim.run(connection, {}),
      );
      if (!job) return false;
      if (!job.attempt) throw new Error('Missing canonical Source attempt');
      const { route, account_id, collection_id, attempt } = job;
      const settle = (failures: number, delay_seconds: number) =>
        withBoundedCommandConnection(context.pool, workStepDeadline(), (connection) =>
          finish.run(connection, { route, account_id, collection_id, attempt, failures, delay_seconds }),
        );
      try {
        await advance({ accounts: [account_id], collectionId: collection_id });
      } catch (error) {
        const retry = COMMAND_STEP_RETRIES;
        const failures = job.failures + 1;
        if (retry.shouldRetry(error) && failures < retry.maxAttempts) {
          await settle(failures, retry.intervalSeconds * retry.backoffRate ** (failures - 1));
        } else {
          await settle(0, 0);
        }
        throw error;
      }
      await settle(0, 0);
      return true;
    }),
  );
}
