import {
  ACCOUNT_ROLE_BITS,
  COMMAND_HISTORY_KINDS,
  type HistoryArtifact,
  type HistoryBarrier,
  type HistoryRegistry,
} from '../contract/index.ts';

const ballot = 'content.thread.community_poll.ballot';
const ballotChanged = 'com.rezics.content.community-poll.ballot-changed.v1';
const unavailable = { ready: false, gap: 'community-poll-ballot-history-association-unavailable' } as const;

function enrolledVoter(artifact: HistoryArtifact, barrier: HistoryBarrier) {
  const { locator, accounts } = artifact;
  if (locator.artifactType === 'durable-work/v1' || locator.partitionNo !== artifact.partition) return undefined;
  if (
    !accounts.some(
      (account) => account.accountRoute === barrier.accountRoute && account.accountId === barrier.accountId,
    )
  )
    return undefined;
  const voters = accounts.filter((account) => (account.roles & ACCOUNT_ROLE_BITS.voter) !== 0);
  return voters.length === 1 ? voters[0] : undefined;
}

/** The ballot result has no response consumers. The generic outbox minimizer
 * observes the exact locator effect's dispatch and settlement before clearing the event.
 */
export function registerCommunityPollHistoryConsumers(history: HistoryRegistry): void {
  history.registerOwner({
    name: ballot,
    artifactType: 'command-receipt/v1',
    version: 1,
    selectedReceiver: 'account-copy/v1',
    async readiness(_tx, artifact, barrier) {
      const { locator } = artifact;
      const voter = enrolledVoter(artifact, barrier);
      return locator.artifactType === 'command-receipt/v1' &&
        locator.commandKindId === COMMAND_HISTORY_KINDS[ballot] &&
        locator.principalKind === 'account' &&
        locator.principalId === voter?.accountId
        ? { ready: true }
        : unavailable;
    },
  });
  history.registerOwner({
    name: ballotChanged,
    artifactType: 'outbox-event/v1',
    version: 1,
    selectedReceiver: 'account-copy/v1',
    async readiness(_tx, artifact, barrier) {
      return artifact.locator.artifactType === 'outbox-event/v1' && enrolledVoter(artifact, barrier)
        ? { ready: true }
        : unavailable;
    },
  });
}
