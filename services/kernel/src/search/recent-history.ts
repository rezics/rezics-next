import type { CommandTransaction } from '../command/command.ts';
import { commandHistoryIdentityAccounts, declareCommandHistory } from '../history/application/index.ts';
import {
  ACCOUNT_ROLE_BITS,
  COMMAND_HISTORY_KINDS,
  type HistoryArtifact,
  type HistoryBarrier,
  type HistoryRegistry,
  type HistoryReadiness,
} from '../history/contract/index.ts';
import { partitionOf } from '../route/route.ts';
import { RECENT_CHANGED } from './query-events.ts';
import type { RecentChange } from './recent-searches.ts';

export async function declareRecentHistory(
  tx: CommandTransaction,
  change: RecentChange['kind'],
  accountId: string,
  accountRoute: number,
) {
  const actor = commandHistoryIdentityAccounts(tx).find((item) => item.roles & ACCOUNT_ROLE_BITS.actor);
  if (actor?.accountId !== accountId || actor.accountRoute !== accountRoute)
    throw new TypeError('Missing recent search actor');
  const accounts = [{ accountId, accountRoute, roles: ACCOUNT_ROLE_BITS.subject }];
  await declareCommandHistory(tx, `search.recent.${change}`, {
    response: { artifactType: 'command-receipt/v1', accounts },
    events: [{ artifactType: 'outbox-event/v1', accounts }],
  });
}

/** No worker reads the interactive receipt. Ordinary outbox delivery must
 * still finish before the actor marker can be cleared. */
function current(artifact: HistoryArtifact, barrier: HistoryBarrier): HistoryReadiness {
  const subjects = artifact.accounts.filter((a) => a.roles & ACCOUNT_ROLE_BITS.subject);
  const actor = subjects[0];
  if (
    subjects.length === 1 &&
    actor &&
    actor.roles & ACCOUNT_ROLE_BITS.actor &&
    artifact.partition === partitionOf(actor.accountRoute) &&
    artifact.accounts.some(
      (a) => a.accountId === barrier.accountId && a.accountRoute === barrier.accountRoute && a.roles !== 0,
    )
  )
    return { ready: true };
  return { ready: false, gap: 'recent-search-subject-unverified' };
}

export function registerRecentHistoryConsumers(history: HistoryRegistry) {
  for (const name of ['search.recent.use', 'search.recent.remove', 'search.recent.clear'] as const) {
    history.registerOwner({
      name,
      artifactType: 'command-receipt/v1',
      version: 1,
      selectedReceiver: 'account-copy/v1',
      async readiness(_tx, artifact, barrier) {
        const key = artifact.locator;
        if (key.artifactType !== 'command-receipt/v1' || key.commandKindId !== COMMAND_HISTORY_KINDS[name])
          return { ready: false, gap: 'recent-search-receipt-unverified' };
        return current(artifact, barrier);
      },
    });
  }
  history.registerOwner({
    name: RECENT_CHANGED,
    artifactType: 'outbox-event/v1',
    version: 1,
    selectedReceiver: 'account-copy/v1',
    async readiness(_tx, artifact, barrier) {
      const key = artifact.locator;
      if (key.artifactType !== 'outbox-event/v1' || key.eventSeq !== 0)
        return { ready: false, gap: 'recent-search-event-unverified' };
      return current(artifact, barrier);
    },
  });
}
