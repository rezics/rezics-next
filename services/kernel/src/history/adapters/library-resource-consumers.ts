import { partitionOf } from '../../route/contract.ts';
import {
  ACCOUNT_ROLE_BITS as roles,
  COMMAND_HISTORY_KINDS,
  type HistoryArtifact,
  type HistoryBarrier,
  type HistoryRegistry,
} from '../contract/index.ts';

export const RESOURCE_COMMAND = 'library.resource.put';
export const RESOURCE_EVENT = 'com.rezics.library.resource.changed.v1';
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

/** The selected receiver covers only the one-account union from a personal save. */
export function isPersonalResourceCopy(artifact: HistoryArtifact, barrier: HistoryBarrier): boolean {
  return artifact.accounts.length === 1 && resourceWriter(artifact, barrier) !== undefined;
}

/** No workflow consumes this receipt. Outbox settlement is checked independently by the minimizer. */
export function registerLibraryResourceConsumers(history: HistoryRegistry) {
  history.registerOwner({
    name: RESOURCE_COMMAND,
    artifactType: 'command-receipt/v1',
    version: 1,
    selectedReceiver: 'library-resource/v1',
    async readiness(_tx, artifact, barrier) {
      const { locator } = artifact;
      return locator.artifactType === 'command-receipt/v1' &&
        locator.commandKindId === COMMAND_HISTORY_KINDS[RESOURCE_COMMAND] &&
        locator.principalKind === 'account' &&
        locator.principalId === resourceWriter(artifact, barrier)?.accountId
        ? { ready: true }
        : unavailable;
    },
  });
  history.registerOwner({
    name: RESOURCE_EVENT,
    artifactType: 'outbox-event/v1',
    version: 1,
    selectedReceiver: 'library-resource/v1',
    async readiness(_tx, artifact, barrier) {
      return artifact.locator.artifactType === 'outbox-event/v1' && resourceWriter(artifact, barrier)
        ? { ready: true }
        : unavailable;
    },
  });
}
