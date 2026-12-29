import { partitionOf } from '../../route/contract.ts';
import {
  ACCOUNT_ROLE_BITS as roles,
  COMMAND_HISTORY_KINDS,
  type HistoryArtifact,
  type HistoryBarrier,
  type HistoryRegistry,
} from '../contract/index.ts';

const command = 'library.resource.put';
const unavailable = { ready: false, gap: 'library-resource-association-unavailable' } as const;

// Either the actor or the organization may reach its barrier first. Personal writes combine both roles.
function resourceWriter({ accounts, locator, partition }: HistoryArtifact, barrier: HistoryBarrier) {
  if (
    locator.artifactType === 'durable-work/v1' ||
    locator.partitionNo !== partition ||
    !accounts.some((a) => a.accountId === barrier.accountId && a.accountRoute === barrier.accountRoute)
  )
    return undefined;
  const owner = accounts.find((a) => (a.roles & roles.owner) !== 0);
  const writer = accounts.find((a) => (a.roles & roles.actor) !== 0);
  if (!owner || !writer || partitionOf(owner.accountRoute) !== partition) return undefined;
  const personal = owner.accountId === writer.accountId;
  if (accounts.length !== (personal ? 1 : 2) || (!personal && owner.roles !== roles.owner)) return undefined;
  const expected = roles.actor | roles.principal | (personal ? roles.owner : 0);
  return (writer.roles & ~roles['acting-human']) === expected ? writer : undefined;
}

/** No workflow consumes this receipt. Outbox settlement is checked independently by the minimizer. */
export function registerLibraryResourceConsumers(history: HistoryRegistry) {
  history.registerOwner({
    name: command,
    artifactType: 'command-receipt/v1',
    version: 1,
    async readiness(_tx, artifact, barrier) {
      const { locator } = artifact;
      return locator.artifactType === 'command-receipt/v1' &&
        locator.commandKindId === COMMAND_HISTORY_KINDS[command] &&
        locator.principalKind === 'account' &&
        locator.principalId === resourceWriter(artifact, barrier)?.accountId
        ? { ready: true }
        : unavailable;
    },
  });
  history.registerOwner({
    name: 'com.rezics.library.resource.changed.v1',
    artifactType: 'outbox-event/v1',
    version: 1,
    async readiness(_tx, artifact, barrier) {
      return artifact.locator.artifactType === 'outbox-event/v1' && resourceWriter(artifact, barrier)
        ? { ready: true }
        : unavailable;
    },
  });
}
