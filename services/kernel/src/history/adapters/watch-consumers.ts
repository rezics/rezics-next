import {
  ACCOUNT_ROLE_BITS,
  COMMAND_HISTORY_KINDS,
  type HistoryArtifact,
  type HistoryBarrier,
  type HistoryRegistry,
} from '../contract/index.ts';

function watchReceipts() {
  return [
    ['content.board.watch', COMMAND_HISTORY_KINDS['content.board.watch']],
    ['content.watch.remove', COMMAND_HISTORY_KINDS['content.watch.remove']],
    ['content.thread.reading_position.set', COMMAND_HISTORY_KINDS['content.thread.reading_position.set']],
    ['content.thread.read_frontier.set', COMMAND_HISTORY_KINDS['content.thread.read_frontier.set']],
    ['content.discussion_list.set', COMMAND_HISTORY_KINDS['content.discussion_list.set']],
    ['content.discussion_view.change', COMMAND_HISTORY_KINDS['content.discussion_view.change']],
  ] as const;
}

const WATCH_EVENTS = [
  'com.rezics.content.board.watch.changed.v1',
  'com.rezics.content.watch.removed.v1',
  'com.rezics.content.thread.reading-position.changed.v1',
  'com.rezics.content.thread.read-frontier.changed.v1',
  'com.rezics.content.discussion-list.changed.v1',
  'com.rezics.content.discussion-view.changed.v1',
] as const;

/** These copies have no durable response, projection, or work consumer. The minimizers still
 * require the exact source and association, this account's committed barrier, and (for events)
 * effects settlement with every open event consumer closed. */
function exactOwnerAssociation(artifact: HistoryArtifact, barrier: HistoryBarrier): boolean {
  const locator = artifact.locator;
  const account = artifact.accounts[0];
  if (!account || artifact.accounts.length !== 1 || locator.artifactType === 'durable-work/v1') return false;
  return (
    account.accountId === barrier.accountId &&
    account.accountRoute === barrier.accountRoute &&
    (account.roles & ACCOUNT_ROLE_BITS.owner) !== 0 &&
    locator.partitionNo === artifact.partition
  );
}

export function registerWatchHistoryConsumers({ history }: { history: HistoryRegistry }): void {
  for (const [name, commandKindId] of watchReceipts()) {
    history.registerOwner({
      name,
      artifactType: 'command-receipt/v1',
      version: 1,
      selectedReceiver: 'account-copy/v1',
      async readiness(_tx, artifact, barrier) {
        if (
          artifact.locator.artifactType !== 'command-receipt/v1' ||
          artifact.locator.commandKindId !== commandKindId ||
          artifact.locator.principalKind !== 'account' ||
          artifact.locator.principalId !== barrier.accountId ||
          !exactOwnerAssociation(artifact, barrier)
        )
          return { ready: false, gap: 'content-watch-owner-association-unavailable' };
        return { ready: true };
      },
    });
  }
  for (const name of WATCH_EVENTS) {
    history.registerOwner({
      name,
      artifactType: 'outbox-event/v1',
      version: 1,
      selectedReceiver: 'account-copy/v1',
      async readiness(_tx, artifact, barrier) {
        if (artifact.locator.artifactType !== 'outbox-event/v1' || !exactOwnerAssociation(artifact, barrier))
          return { ready: false, gap: 'content-watch-owner-association-unavailable' };
        return { ready: true };
      },
    });
  }
}

/** Favorite command copies retain one owner association without a projection or response consumer. */
export function registerFavoriteHistoryConsumers(history: HistoryRegistry): void {
  registerOwnerOnlyChange(
    history,
    ['content.favorite.change'],
    'com.rezics.content.favorite.changed.v1',
    'content-favorite-owner-association-unavailable',
  );
}

export function registerPrivateFileHistoryConsumers(history: HistoryRegistry): void {
  registerOwnerOnlyChange(
    history,
    ['content.drive.recover'],
    'com.rezics.content.drive.changed.v1',
    'drive-owner-association-unavailable',
  );
  registerOwnerOnlyChange(
    history,
    ['access.trash.change'],
    'com.rezics.access.trash.changed.v1',
    'trash-owner-association-unavailable',
  );
  registerAccessPrivateFileConsumers(history);
}

export function registerAccessPrivateFileConsumers(history: HistoryRegistry): void {
  registerOwnerOnlyChange(
    history,
    ['access.private_file.change'],
    'com.rezics.access.private-file.changed.v1',
    'private-file-owner-association-unavailable',
  );
}

/** Memo withdrawal retains its native head and revisions independently of command history. */
export function registerKnowledgeMemoHistoryConsumers(history: HistoryRegistry): void {
  registerOwnerOnlyChange(
    history,
    [
      'content.knowledge.memo.create',
      'content.knowledge.memo.revise',
      'content.knowledge.memo.trash',
      'content.knowledge.memo.restore',
    ],
    'com.rezics.content.knowledge.memo.changed.v1',
    'knowledge-memo-owner-association-unavailable',
  );
  registerOwnerOnlyChange(
    history,
    ['content.knowledge.memo.replace_views'],
    'com.rezics.content.knowledge.memo-views.changed.v1',
    'knowledge-memo-views-owner-association-unavailable',
  );
}

export function registerKnowledgeTableHistoryConsumers(history: HistoryRegistry): void {
  registerOwnerOnlyChange(
    history,
    [
      'content.knowledge.table.create',
      'content.knowledge.table.revise',
      'content.knowledge.table.rename',
      'content.knowledge.table.delete',
    ],
    'com.rezics.content.knowledge.table.changed.v1',
    'knowledge-table-owner-association-unavailable',
  );
}

function registerOwnerOnlyChange(
  history: HistoryRegistry,
  commands: readonly (keyof typeof COMMAND_HISTORY_KINDS)[],
  event: string,
  gap: string,
): void {
  const notReady = { ready: false, gap } as const;
  for (const command of commands) {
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
          locator.principalId === barrier.accountId &&
          exactOwnerAssociation(artifact, barrier)
          ? { ready: true }
          : notReady;
      },
    });
  }
  history.registerOwner({
    name: event,
    artifactType: 'outbox-event/v1',
    version: 1,
    selectedReceiver: 'account-copy/v1',
    async readiness(_tx, artifact, barrier) {
      return artifact.locator.artifactType === 'outbox-event/v1' && exactOwnerAssociation(artifact, barrier)
        ? { ready: true }
        : notReady;
    },
  });
}
