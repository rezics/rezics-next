import { registerZoneHistoryConsumers } from './zone-consumers.ts';
import { registerLibraryBulkReceiptConsumer } from './composition.ts';
import { registerProgressRecordOwner } from './library-progress-record.ts';
import { registerLibraryResourceConsumers } from './library-resource-consumers.ts';
import {
  registerFavoriteHistoryConsumers,
  registerKnowledgeMemoHistoryConsumers,
  registerKnowledgeTableHistoryConsumers,
  registerPrivateFileHistoryConsumers,
  registerAccessPrivateFileConsumers,
  registerWatchHistoryConsumers,
} from './watch-consumers.ts';
import { registerCommunityPollHistoryConsumers } from './community-poll-consumers.ts';
import { registerManuscriptEditorHistoryConsumers } from './manuscript-editor-consumers.ts';
import { registerPageHistoryConsumers } from './page-consumers.ts';
import { registerSemanticLinkHistoryConsumer } from './semantic-link-consumer.ts';
import { searchObservationSource } from './handles.ts';
import { registerHistoryWriterFamilies } from './writer-families.ts';
import type { Pool } from 'pg';
import {
  ACCOUNT_ROLE_BITS,
  AGENT_IDENTITY_WORK_OWNER,
  type HistoryArtifact,
  type HistoryOwner,
  type HistoryReceivingContext,
  type HistoryRegistry,
  type HistoryTransaction,
} from '../contract/index.ts';
import { agentIdentityRetirementReadiness } from '../application/index.ts';
import { verifyAgentIdentityRecoveryArtifactReadiness } from '../application/identity.ts';

type Consumers = {
  lockLifecycleEventReaders(tx: HistoryTransaction, artifact: HistoryArtifact): Promise<boolean>;
  registerAccessLifecycleHistoryConsumers(history: HistoryRegistry): void;
  verifyAccessLifecycleHistoryReadiness: HistoryOwner['readiness'];
  registerMainHistoryConsumers?(history: HistoryRegistry): void;
};

let installed: Consumers | undefined;
export function installHistoryConsumers(ports: Consumers) {
  if (
    installed &&
    (installed.lockLifecycleEventReaders !== ports.lockLifecycleEventReaders ||
      installed.registerAccessLifecycleHistoryConsumers !== ports.registerAccessLifecycleHistoryConsumers ||
      installed.verifyAccessLifecycleHistoryReadiness !== ports.verifyAccessLifecycleHistoryReadiness ||
      (installed.registerMainHistoryConsumers &&
        ports.registerMainHistoryConsumers &&
        installed.registerMainHistoryConsumers !== ports.registerMainHistoryConsumers))
  )
    throw new Error('History consumer owner changed');
  installed = Object.freeze({ ...installed, ...ports });
}

/** Install identical native dispositions for ordinary delivery and isolated replay.
 * No workflow, effect, timer or client is started by owner registration. */
export function registerHistoryOwners(history: HistoryRegistry, pool: Pool) {
  const consumers = installed;
  if (!consumers) throw new Error('Access History consumers are not installed');
  if (history.requiredFamilies.includes('library')) {
    if (!consumers.registerMainHistoryConsumers) throw new Error('Main History consumers are not installed');
    registerZoneHistoryConsumers({ history, writerCoverage: true });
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
    registerPageHistoryConsumers(history);
    registerSemanticLinkHistoryConsumer(history);
    history.registerOwner({
      name: 'library.entry.retention.purge',
      artifactType: 'command-receipt/v1',
      version: 1,
      selectedReceiver: 'account-copy/v1',
      async readiness() {
        return { ready: true };
      },
    });
    consumers.registerMainHistoryConsumers(history);
  } else registerAccessPrivateFileConsumers(history);
  consumers.registerAccessLifecycleHistoryConsumers(history);
  history.registerOwner({
    name: AGENT_IDENTITY_WORK_OWNER,
    artifactType: 'durable-work/v1',
    version: 1,
    readiness: agentIdentityRetirementReadiness,
  });
  history.registerOwner({
    name: 'access.account.preferences',
    artifactType: 'command-receipt/v1',
    version: 1,
    selectedReceiver: 'account-copy/v1',
    async readiness() {
      return { ready: true };
    },
  });
  history.registerOwner({
    name: 'access.agent-identity.recover',
    artifactType: 'command-receipt/v1',
    version: 1,
    selectedReceiver: 'account-copy/v1',
    async readiness(tx, artifact, barrier, receiving) {
      const recovery = await verifyAgentIdentityRecoveryArtifactReadiness(tx, artifact, barrier, pool, {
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
    name: 'com.rezics.access.account-updated.v1',
    artifactType: 'outbox-event/v1',
    version: 1,
    selectedReceiver: 'account-copy/v1',
    async readiness(tx, artifact, barrier, receiving: HistoryReceivingContext | undefined) {
      if (!(await consumers.lockLifecycleEventReaders(tx, artifact)))
        return { ready: false, gap: 'account-lifecycle-reader-pending' };
      const recovery = await verifyAgentIdentityRecoveryArtifactReadiness(tx, artifact, barrier, pool, {
        ...(receiving?.deadline === undefined ? {} : { deadline: receiving.deadline }),
        ...searchObservationSource(receiving?.accountErasureSearchObservation),
        ...(receiving?.recoveryReceivingReserved === undefined
          ? {}
          : { recoveryReceivingReserved: receiving.recoveryReceivingReserved }),
      });
      if (recovery.state === 'ready') return { ready: true };
      if (recovery.state === 'pending') return { ready: false, gap: recovery.gap };
      // An ordinary preferences change is a single receipt-bound slot. Its
      // dispatch/receiving proof is still required by the outbox minimizer.
      const key = artifact.locator;
      if (
        key.artifactType === 'outbox-event/v1' &&
        key.eventSeq === 0 &&
        artifact.accounts.some(
          (a) =>
            a.accountId === barrier.accountId &&
            a.accountRoute === barrier.accountRoute &&
            (a.roles & ACCOUNT_ROLE_BITS.subject) !== 0,
        )
      ) {
        const current = await tx.query(
          `SELECT 1 FROM core.outbox o JOIN editorial.write_basis b USING(partition_no,position,epoch)
             JOIN core.receipt r USING(partition_no,transaction_id,position,epoch)
             WHERE o.partition_no=$1 AND o.position=$2 AND o.event_seq=0 AND o.event_count=1
               AND o.type='com.rezics.access.account-updated.v1' AND r.command_kind='access.account.preferences'
               AND b.actor_account_id=$3::uuid AND r.actor_account_id=b.actor_account_id
               AND ((o.payload_state='present' AND o.subject=r.principal_id::text
                       AND o.data=jsonb_build_object('accountId',r.principal_id))
                 OR (o.payload_state='minimized' AND o.subject IS NULL AND o.data='{}'::jsonb))
             LIMIT 2 FOR SHARE OF o,b,r`,
          [key.partitionNo, key.position.toString(), barrier.accountId],
        );
        if (current.rowCount === 1) return { ready: true };
      }
      return consumers.verifyAccessLifecycleHistoryReadiness(tx, artifact, barrier, receiving);
    },
  });
  registerHistoryWriterFamilies(history);
}
