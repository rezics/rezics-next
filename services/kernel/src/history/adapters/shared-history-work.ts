import { pollHistoryWork } from './poll-work.ts';
import type { WorkModule } from '../../work/registry.ts';
import { verifyAgentIdentityRecoveryArtifactReadiness } from '../application/identity.ts';
import {
  admitSharedHistory,
  advanceOutstandingRecordHistory,
  advanceSelectedHistoryOriginal,
} from '../application/shared.ts';
import {
  advancePendingContextRoleProvenance,
  readNextPendingContextRoleHome,
  type ContextRoleOccurrence,
} from '../../access/shared-history-context.ts';
import { registerZoneHistoryConsumers } from './zone-consumers.ts';
import { registerLibraryBulkReceiptConsumer } from './composition.ts';
import { registerProgressRecordOwner } from './library-progress-record.ts';
import { registerLibraryResourceConsumers } from './library-resource-consumers.ts';
import {
  registerFavoriteHistoryConsumers,
  registerKnowledgeMemoHistoryConsumers,
  registerKnowledgeTableHistoryConsumers,
  registerPrivateFileHistoryConsumers,
  registerWatchHistoryConsumers,
} from './watch-consumers.ts';
import { registerCommunityPollHistoryConsumers } from './community-poll-consumers.ts';
import { registerManuscriptEditorHistoryConsumers } from './manuscript-editor-consumers.ts';
import { registerSemanticLinkHistoryConsumer } from './semantic-link-consumer.ts';
import { advanceDueLibraryResourceHistory } from './library-resource-history-work.ts';
import { advanceDueSemanticLinkHistory } from './semantic-link-history-work.ts';
import { searchObservationSource } from './handles.ts';
import { type HistoryReceivingContext } from '../contract/index.ts';

/** One native receiving worker. Its progress, barrier and errors are never a DBOS argument or
 * generic effect payload. Pending jobs sleep until an actual custody/registration change. */
export const sharedHistoryWorkModule: WorkModule = {
  name: 'shared_history',
  register(context) {
    const history = context.history;
    if (!history || !context.addNativeEffects) throw new Error('Shared history requires native work composition');
    registerZoneHistoryConsumers({ history });
    registerLibraryBulkReceiptConsumer({ history });
    registerLibraryResourceConsumers(history);
    registerProgressRecordOwner(history);
    registerWatchHistoryConsumers({ history });
    registerFavoriteHistoryConsumers(history);
    registerKnowledgeMemoHistoryConsumers(history);
    registerKnowledgeTableHistoryConsumers(history);
    registerPrivateFileHistoryConsumers(history);
    registerCommunityPollHistoryConsumers(history);
    registerManuscriptEditorHistoryConsumers(history);
    registerSemanticLinkHistoryConsumer(history);
    history.registerOwner({
      name: 'library.entry.retention.purge',
      artifactType: 'command-receipt/v1',
      version: 1,
      async readiness() {
        return { ready: true };
      },
    });
    history.registerOwner({
      name: 'access.account.preferences',
      artifactType: 'command-receipt/v1',
      version: 1,
      async readiness() {
        return { ready: true };
      },
    });
    history.registerOwner({
      name: 'access.agent-identity.recover',
      artifactType: 'command-receipt/v1',
      version: 1,
      async readiness(tx, artifact, barrier, receiving) {
        const recovery = await verifyAgentIdentityRecoveryArtifactReadiness(tx, artifact, barrier, context.pool, {
          ...(receiving?.deadline === undefined ? {} : { deadline: receiving.deadline }),
          ...searchObservationSource(receiving?.accountErasureSearchObservation),
          ...(receiving?.recoveryReceivingReserved === undefined
            ? {}
            : { recoveryReceivingReserved: receiving.recoveryReceivingReserved }),
        });
        if (recovery.state === 'ready') return { ready: true };
        return {
          ready: false,
          gap: recovery.state === 'pending' ? recovery.gap : 'agent-identity-recovery-inventory-unavailable',
        };
      },
    });
    history.registerOwner({
      name: 'com.rezics.library.entry.purged.v1',
      artifactType: 'outbox-event/v1',
      version: 1,
      // The closed deletionId event has no projection subscriber. Exact effects admission and
      // completion are independently enforced by the outbox minimizer.
      async readiness() {
        return { ready: true };
      },
    });
    history.registerOwner({
      name: 'com.rezics.access.account-updated.v1',
      artifactType: 'outbox-event/v1',
      version: 1,
      async readiness(tx, artifact, barrier, receiving: HistoryReceivingContext | undefined) {
        const recovery = await verifyAgentIdentityRecoveryArtifactReadiness(tx, artifact, barrier, context.pool, {
          ...(receiving?.deadline === undefined ? {} : { deadline: receiving.deadline }),
          ...searchObservationSource(receiving?.accountErasureSearchObservation),
          ...(receiving?.recoveryReceivingReserved === undefined
            ? {}
            : { recoveryReceivingReserved: receiving.recoveryReceivingReserved }),
        });
        if (recovery.state === 'ready') return { ready: true };
        if (recovery.state === 'pending') return { ready: false, gap: recovery.gap };
        return { ready: false, gap: 'account-updated-owner-currentness-unavailable' };
      },
    });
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
      const registration = await context.pool.query<{ generation: string }>(
        `INSERT INTO core.history_registry(singleton,digest,gaps) VALUES(true,$1,$2)
         ON CONFLICT(singleton) DO UPDATE SET digest=EXCLUDED.digest,gaps=EXCLUDED.gaps,
           generation=core.history_registry.generation+CASE WHEN core.history_registry.digest<>EXCLUDED.digest THEN 1 ELSE 0 END
         RETURNING generation`,
        [digest, JSON.stringify(history.gaps())],
      );
      const generation = registration.rows[0]!.generation;
      let contextHome = -1;
      let preferResource = true;
      // Only scheduling information stays in memory. Every pending occurrence remains in its native index on restart.
      const contextCursors = new Map<number, ContextRoleOccurrence>();
      const contextRetryAt = new Map<number, number>();
      return pollHistoryWork(async () => {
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
          record_due: boolean;
          link_due: boolean;
          resource_due: boolean;
        }>(
          `WITH reopened AS (UPDATE core.preference_history_job SET phase='scan',scan_partition=0,verify_partition=0,
               scan_type=NULL,scan_locator=NULL,gap=NULL,registry_digest=$1,registry_generation=$2,next_run=now()
               WHERE job_id=(SELECT job_id FROM core.preference_history_job
                 WHERE registry_generation<$2 ORDER BY registry_generation,job_id LIMIT 1
                 FOR UPDATE SKIP LOCKED) RETURNING 1)
               SELECT EXISTS (SELECT FROM reopened) AS reopened,
                 EXISTS (SELECT FROM core.record_history_purge WHERE next_run <= now()) AS record_due,
                 EXISTS (SELECT FROM core.local_history_work WHERE receiver='semantic-link' AND next_attempt <= now()) AS link_due,
                 EXISTS (SELECT FROM core.local_history_work WHERE receiver='library-resource' AND next_attempt <= now()) AS resource_due`,
          [digest, generation],
        );
        if (rows[0]!.record_due) await advanceOutstandingRecordHistory(context.pool, context.clock);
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
        return contextAdvanced || rows[0]!.reopened || rows[0]!.record_due || localAdvanced || selected !== null;
      }, 'shared_history_retry');
    });
  },
};
