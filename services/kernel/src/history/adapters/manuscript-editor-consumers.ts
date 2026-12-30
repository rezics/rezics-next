import { partitionOf } from '../../route/contract.ts';
import {
  ACCOUNT_ROLE_BITS,
  COMMAND_HISTORY_KINDS,
  type HistoryArtifact,
  type HistoryBarrier,
  type HistoryRegistry,
} from '../contract/index.ts';

const editorChanges = [
  ['content.manuscript.set_title_editor', 'com.rezics.content.manuscript.title-editor.changed.v1', 'author'],
  ['content.manuscript.edit_title', 'com.rezics.content.manuscript.title-edited.v1', 'editor'],
  ['content.manuscript.set_order_editor', 'com.rezics.content.manuscript.order-editor.changed.v1', 'author'],
  ['content.manuscript.reorder_chapters', 'com.rezics.content.manuscript.chapters-reordered.v1', 'editor'],
] as const;
const unavailable = { ready: false, gap: 'manuscript-editor-history-association-unavailable' } as const;

/** The author owns the command home. Either enrolled account can reach its own erasure barrier. */
function manuscriptActor(artifact: HistoryArtifact, barrier: HistoryBarrier, management: boolean) {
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
export function registerManuscriptEditorHistoryConsumers(history: HistoryRegistry): void {
  for (const [command, event, writer] of editorChanges) {
    const management = writer === 'author';
    history.registerOwner({
      name: command,
      artifactType: 'command-receipt/v1',
      version: 1,
      selectedReceiver: 'account-copy/v1',
      async readiness(_tx, artifact, barrier) {
        const { locator } = artifact;
        return locator.artifactType === 'command-receipt/v1' &&
          locator.commandKindId === COMMAND_HISTORY_KINDS[command] &&
          locator.principalKind === 'account' &&
          locator.principalId === manuscriptActor(artifact, barrier, management)?.accountId
          ? { ready: true }
          : unavailable;
      },
    });
    history.registerOwner({
      name: event,
      artifactType: 'outbox-event/v1',
      version: 1,
      selectedReceiver: 'account-copy/v1',
      async readiness(_tx, artifact, barrier) {
        return artifact.locator.artifactType === 'outbox-event/v1' && manuscriptActor(artifact, barrier, management)
          ? { ready: true }
          : unavailable;
      },
    });
  }
}
