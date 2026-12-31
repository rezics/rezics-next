import { LINKS_CHANGED } from '../../semantic/events.ts';
import {
  type HistoryLocator,
  type HistoryReadiness,
  type HistoryRegistry,
  type HistoryTransaction,
  encodeLocator,
} from '../contract/index.ts';
import { agentIdentityCopyRetentionGap } from './agent-identity-source.ts';
import readReadiness from './read-semantic-link-readiness.sql';

type OutboxLocator = Extract<HistoryLocator, { artifactType: 'outbox-event/v1' }>;

/** Both History paths hold the original slot. Publication settlement and native locator
 * delivery prove the receiving work independently of the generic effects checkpoint. */
export async function observeSemanticLinkOutboxReadiness(
  tx: HistoryTransaction,
  locator: OutboxLocator,
  payloadState: 'present' | 'minimized' = 'present',
): Promise<HistoryReadiness> {
  const row = await readReadiness.run(tx, {
    partition: locator.partitionNo,
    position: locator.position.toString(),
    event_seq: locator.eventSeq,
    event_type: LINKS_CHANGED,
    payload_state: payloadState,
  });
  return row?.disposition === 'ready'
    ? { ready: true }
    : { ready: false, gap: row?.disposition ?? 'semantic-link-outbox-unavailable' };
}

/** The original type survives payload retirement. The exact runtime fanout can close using
 * committed coordinate-only receipts within the same account and artifact transaction. */
export async function semanticLinkReceivingGap(tx: HistoryTransaction, locator: OutboxLocator): Promise<string | null> {
  const identityGap = await agentIdentityCopyRetentionGap(
    tx,
    locator.partitionNo,
    locator.artifactType,
    Buffer.from(encodeLocator(locator)),
  );
  if (identityGap) return identityGap;
  const readiness = await observeSemanticLinkOutboxReadiness(tx, locator, 'minimized');
  return readiness.ready ? null : readiness.gap;
}

export function registerSemanticLinkHistoryConsumer(history: HistoryRegistry): void {
  history.registerOwner({
    name: LINKS_CHANGED,
    artifactType: 'outbox-event/v1',
    version: 1,
    selectedReceiver: 'account-copy/v1',
    async readiness(tx, { partition, locator, accounts }, barrier) {
      if (
        locator.artifactType !== 'outbox-event/v1' ||
        locator.partitionNo !== partition ||
        !accounts.some(
          ({ accountId, accountRoute }) => accountId === barrier.accountId && accountRoute === barrier.accountRoute,
        )
      )
        return { ready: false, gap: 'semantic-link-outbox-scope-unavailable' };
      return observeSemanticLinkOutboxReadiness(tx, locator);
    },
  });
}
