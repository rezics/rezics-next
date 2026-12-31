import { advanceDueAccountCopy } from './account-copy-work.ts';
import { advanceHistoryAcknowledgement } from './shared-history.ts';
import { pollHistoryWork } from './poll-work.ts';
import type { WorkModule } from '../../work/registry.ts';
import { admitSharedHistory, advanceSelectedHistoryOriginal } from '../application/shared.ts';
import {
  advancePendingContextRoleProvenance,
  readNextPendingContextRoleHome,
  type ContextRoleOccurrence,
} from '../../access/shared-history-context.ts';
import { advanceDueLibraryResourceHistory } from './library-resource-history-work.ts';
import { advanceDueSemanticLinkHistory } from './semantic-link-history-work.ts';
import { registerHistoryOwners } from './owners.ts';
import { installHistoryDeclarations } from './installed.ts';

/** One native receiving worker. Its progress, barrier and errors are never a DBOS argument or
 * generic effect payload. Pending jobs sleep until an actual custody/registration change. */
export const sharedHistoryWorkModule: WorkModule = {
  name: 'shared_history',
  register(context) {
    const history = context.history;
    if (!history || !context.addNativeEffects) throw new Error('Shared history requires native work composition');
    registerHistoryOwners(history, context.pool);
    context.addNativeEffects([
      {
        name: 'shared_history',
        delivery: 'native',
        types: ['com.rezics.access.account-tombstoned.v1'],
        async admit(tx, event) {
          const accountId = (event.data as { accountId: string }).accountId;
          // A random native job identity is not an event/command key or a serialized account scope.
          await admitSharedHistory(tx, accountId, Bun.randomUUIDv7());
        },
      },
    ]);
    context.addService(async () => {
      const digest = history.digest();
      const generation = await installHistoryDeclarations(context.pool, history);
      const copies = pollHistoryWork(async () => {
        const due = await context.pool.query(
          "SELECT FROM core.local_history_work WHERE receiver='account-copy' AND next_attempt<=now() LIMIT 1",
        );
        return (
          due.rows.length > 0 &&
          advanceDueAccountCopy(context.pool, history, context.clock, context.env?.KERNEL_SEARCH_PREFIX)
        );
      }, 'shared_history_copy_retry');
      const acknowledgement = pollHistoryWork(
        () => advanceHistoryAcknowledgement(context.pool, history),
        'shared_history_acknowledgement_retry',
      );
      let contextHome = -1;
      let preferResource = true;
      // Only scheduling information stays in memory. Every pending occurrence remains in its native index on restart.
      const contextCursors = new Map<number, ContextRoleOccurrence>();
      const contextRetryAt = new Map<number, number>();
      const selection = pollHistoryWork(async () => {
        const candidate = await readNextPendingContextRoleHome(context.pool, contextHome);
        contextHome = candidate?.home ?? -1;
        let contextAdvanced = false;
        if (candidate?.configured && (contextRetryAt.get(candidate.home) ?? 0) <= performance.now()) {
          const home = candidate.home;
          const after = contextCursors.get(home);
          const progress = await advancePendingContextRoleProvenance(
            { pool: context.pool, client: context.client, clock: context.clock },
            { partition: home, ...(after === undefined ? {} : { after }) },
          );
          contextAdvanced = progress.attempted > progress.pending || progress.after !== null;
          if (progress.after) contextCursors.set(home, progress.after);
          else contextCursors.delete(home);
          if (!progress.after && (progress.pending || (after && !progress.attempted))) {
            contextRetryAt.set(home, performance.now() + 2_000);
          } else {
            contextRetryAt.delete(home);
          }
        }

        // Reopen one dependency-pending job per unit when the actual registry changes.
        const { rows } = await context.pool.query<{
          reopened: boolean;
          link_due: boolean;
          resource_due: boolean;
        }>(
          `WITH reopened AS (UPDATE core.preference_history_job SET phase='scan',scan_partition=0,verify_partition=0,
               scan_type=NULL,scan_locator=NULL,gap=NULL,registry_digest=$1,registry_generation=$2,next_run=now()
               WHERE job_id=(SELECT job_id FROM core.preference_history_job
                 WHERE registry_generation<$2 AND acknowledged_at IS NULL ORDER BY registry_generation,job_id LIMIT 1
                 FOR UPDATE SKIP LOCKED) RETURNING 1)
               SELECT EXISTS (SELECT FROM reopened) AS reopened,
                 EXISTS (SELECT FROM core.local_history_work WHERE receiver='semantic-link' AND next_attempt <= now()) AS link_due,
                 EXISTS (SELECT FROM core.local_history_work WHERE receiver='library-resource' AND next_attempt <= now()) AS resource_due`,
          [digest, generation],
        );
        // One local attempt per unit. An unavailable receiver cannot monopolize the other lane.
        const { resource_due, link_due } = rows[0]!;
        const resource = resource_due && (!link_due || preferResource);
        if (resource_due || link_due) preferResource = !resource;
        const localAdvanced = resource
          ? await advanceDueLibraryResourceHistory(context.pool, history, context.clock)
          : link_due && (await advanceDueSemanticLinkHistory(context.pool, history));
        const selected = await advanceSelectedHistoryOriginal({
          pool: context.pool,
          client: context.client,
          registry: history,
          env: context.env,
          clock: context.clock,
        });
        return contextAdvanced || rows[0]!.reopened || localAdvanced || selected !== null;
      }, 'shared_history_retry');
      return {
        async stop() {
          await Promise.all([selection.stop(), copies.stop(), acknowledgement.stop()]);
        },
      };
    });
  },
};
