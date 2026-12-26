import { partitionOf } from '../../route/contract.ts';
import {
  ACCOUNT_ROLE_BITS,
  COMMAND_HISTORY_KINDS,
  type HistoryArtifact,
  type HistoryBarrier,
  type HistoryRegistry,
} from '../contract/index.ts';

const manage = 'content.manuscript.set_title_editor';
const titleChanges = [
  [manage, 'com.rezics.content.manuscript.title-editor.changed.v1'],
  ['content.manuscript.edit_title', 'com.rezics.content.manuscript.title-edited.v1'],
] as const;
const unavailable = { ready: false, gap: 'manuscript-title-history-association-unavailable' } as const;

/** The author owns the command home. Either enrolled account can reach its own erasure barrier. */
function titleActor(artifact: HistoryArtifact, barrier: HistoryBarrier, management: boolean) {
  const { accounts, locator, partition } = artifact;
  if (
    locator.artifactType === 'durable-work/v1' ||
    locator.partitionNo !== partition ||
    accounts.length !== (management ? 1 : 2) ||
    !accounts.some(
      ({ accountId, accountRoute }) => accountId === barrier.accountId && accountRoute === barrier.accountRoute,
    )
  )
    return undefined;
  const human = ACCOUNT_ROLE_BITS.actor | ACCOUNT_ROLE_BITS.principal | ACCOUNT_ROLE_BITS['acting-human'];
  const authorRoles = management ? human | ACCOUNT_ROLE_BITS.author : ACCOUNT_ROLE_BITS.author;
  const author = accounts.find(({ roles }) => roles === authorRoles);
  if (!author || partitionOf(author.accountRoute) !== partition) return undefined;
  if (management) return author;
  return accounts.find(({ roles, accountId }) => roles === human && accountId !== author.accountId);
}

/** No workflow consumes these responses. Outbox dispatch and open consumers are checked by the minimizer. */
export function registerManuscriptTitleHistoryConsumers(history: HistoryRegistry): void {
  for (const [command, event] of titleChanges) {
    history.registerOwner({
      name: command,
      artifactType: 'command-receipt/v1',
      version: 1,
      async readiness(_tx, artifact, barrier) {
        const { locator } = artifact;
        return locator.artifactType === 'command-receipt/v1' &&
          locator.commandKindId === COMMAND_HISTORY_KINDS[command] &&
          locator.principalKind === 'account' &&
          locator.principalId === titleActor(artifact, barrier, command === manage)?.accountId
          ? { ready: true }
          : unavailable;
      },
    });
    history.registerOwner({
      name: event,
      artifactType: 'outbox-event/v1',
      version: 1,
      async readiness(_tx, artifact, barrier) {
        return artifact.locator.artifactType === 'outbox-event/v1' && titleActor(artifact, barrier, command === manage)
          ? { ready: true }
          : unavailable;
      },
    });
  }
}
