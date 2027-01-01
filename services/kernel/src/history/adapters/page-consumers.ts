import { partitionOf } from '../../route/contract.ts';
import {
  ACCOUNT_ROLE_BITS,
  COMMAND_HISTORY_KINDS,
  type HistoryArtifact,
  type HistoryBarrier,
  type HistoryRegistry,
} from '../contract/index.ts';

const kind = 'content.page.change';
const unavailable = { ready: false, gap: 'page-history-association-unavailable' } as const;

// Owner, verified writer and an optional delegated principal are the only retained identities.
// A team grant is live state. Neither the ID receipt nor the event copies the grant or a body.
function writer(artifact: HistoryArtifact, barrier: HistoryBarrier) {
  const { accounts, locator, partition } = artifact;
  if (
    locator.artifactType === 'durable-work/v1' ||
    locator.partitionNo !== partition ||
    accounts.length > 3 ||
    !accounts.some((a) => a.accountId === barrier.accountId && a.accountRoute === barrier.accountRoute)
  )
    return;
  const owners = accounts.filter((a) => a.roles & ACCOUNT_ROLE_BITS.owner);
  const actors = accounts.filter((a) => a.roles & ACCOUNT_ROLE_BITS.actor);
  if (owners.length !== 1 || actors.length !== 1) return;
  if (partitionOf(owners[0]!.accountRoute) !== partition) return;
  return actors[0]!.accountId;
}

export function registerPageHistoryConsumers(history: HistoryRegistry) {
  history.registerOwner({
    name: kind,
    artifactType: 'command-receipt/v1',
    version: 1,
    selectedReceiver: 'account-copy/v1',
    async readiness(_tx, artifact, barrier) {
      const { locator } = artifact;
      return locator.artifactType === 'command-receipt/v1' &&
        locator.commandKindId === COMMAND_HISTORY_KINDS[kind] &&
        locator.principalKind === 'account' &&
        locator.principalId === writer(artifact, barrier)
        ? { ready: true }
        : unavailable;
    },
  });
  history.registerOwner({
    name: 'com.rezics.content.page.changed.v1',
    artifactType: 'outbox-event/v1',
    version: 1,
    selectedReceiver: 'account-copy/v1',
    async readiness(_tx, artifact, barrier) {
      return artifact.locator.artifactType === 'outbox-event/v1' && writer(artifact, barrier)
        ? { ready: true }
        : unavailable;
    },
  });
}
