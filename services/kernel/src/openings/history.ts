import type { OpeningCommand } from '@rezics/openings';
import type { CommandTransaction } from '../command/command.ts';
import {
  bindCommandHistoryEvidence,
  commandHistoryIdentityAccounts,
  declareCommandHistory,
  declareEventHistory,
} from '../history/application/index.ts';
import {
  ACCOUNT_ROLE_BITS,
  COMMAND_HISTORY_KINDS,
  type HistoryArtifact,
  type HistoryBarrier,
  type HistoryReadiness,
  type HistoryRegistry,
} from '../history/contract/index.ts';
import { routeOf } from '../route/route.ts';

type OpeningKind = `opening.${OpeningCommand['kind'] | 'restoreStanding'}`;

function owners(accountId: string) {
  const accountRoute = routeOf(accountId);
  if (accountRoute === null) throw new TypeError('Invalid opening owner');
  return [{ accountId, accountRoute, roles: ACCOUNT_ROLE_BITS.owner }];
}

/** A response contains the venue or standing request ID and revision. The
 * native reservation, booking and notice tables separately retain participants. */
export async function declareOpening(tx: CommandTransaction, kind: OpeningKind, owner: string) {
  if (!commandHistoryIdentityAccounts(tx).some((ref) => ref.roles & ACCOUNT_ROLE_BITS.actor))
    throw new TypeError('Missing authorized opening actor');
  const accounts = owners(owner);
  await declareCommandHistory(tx, kind, {
    response: { artifactType: 'command-receipt/v1', accounts },
    events: [{ artifactType: 'outbox-event/v1', accounts }],
  });
}

export async function declareAutomaticOpening(tx: CommandTransaction, owner: string) {
  bindCommandHistoryEvidence(tx, []);
  await declareEventHistory(tx, [{ artifactType: 'outbox-event/v1', accounts: owners(owner) }]);
}

function matches(artifact: HistoryArtifact, barrier: HistoryBarrier): boolean {
  return (
    artifact.partition === 0 &&
    artifact.accounts.filter((ref) => ref.roles & ACCOUNT_ROLE_BITS.owner).length === 1 &&
    artifact.accounts.some(
      (ref) => ref.accountId === barrier.accountId && ref.accountRoute === barrier.accountRoute && ref.roles !== 0,
    )
  );
}

/** Native decisions never read historical response payloads. The outbox
 * minimizer still checks the slot's dispatch and consumer receipts. */
export function registerOpeningHistoryConsumers(history: HistoryRegistry) {
  const gap: HistoryReadiness = { ready: false, gap: 'opening-history-source-unverified' };
  for (const [name, id] of Object.entries(COMMAND_HISTORY_KINDS)) {
    if (!name.startsWith('opening.')) continue;
    history.registerOwner({
      name,
      artifactType: 'command-receipt/v1',
      version: 1,
      selectedReceiver: 'account-copy/v1',
      async readiness(_tx, artifact, barrier) {
        const key = artifact.locator;
        return key.artifactType === 'command-receipt/v1' &&
          key.commandKindId === id &&
          artifact.accounts.some((a) => a.roles & ACCOUNT_ROLE_BITS.actor) &&
          matches(artifact, barrier)
          ? { ready: true }
          : gap;
      },
    });
  }
  history.registerOwner({
    name: 'com.rezics.opening.changed.v1',
    artifactType: 'outbox-event/v1',
    version: 1,
    selectedReceiver: 'account-copy/v1',
    async readiness(_tx, artifact, barrier) {
      const key = artifact.locator;
      return key.artifactType === 'outbox-event/v1' && key.eventSeq === 0 && matches(artifact, barrier)
        ? { ready: true }
        : gap;
    },
  });
}
