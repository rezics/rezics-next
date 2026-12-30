import type { CommandTransaction } from '../command/command.ts';
import { consumeTrash, type TrashItem } from '../command/trash.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import restoreMark from './thread-frontier-restore.sql';
import withdrawMark from './thread-frontier-withdraw.sql';
import restoreList from './discussion-list-restore.sql';
import withdrawList from './discussion-list-withdraw.sql';
import restorePosition from './thread-position-restore.sql';
import withdrawPosition from './thread-position-withdraw.sql';

export const retainedKey = ({ route, id, ownerId: owner, deletionId: episode }: TrashItem) => ({
  route,
  owner,
  id,
  episode,
});

export async function withdrawSavedDiscussion(tx: CommandTransaction, item: TrashItem) {
  const query =
    item.kind === 'discussion_list' ? withdrawList : item.kind === 'thread_frontier' ? withdrawMark : withdrawPosition;
  const result = await tx.query(query.sql, nativeQueryValues(query, retainedKey(item)));
  if (result.rowCount !== 1) throw new ProblemError('conflict');
}

export async function restoreSavedDiscussion(tx: CommandTransaction, item: TrashItem) {
  if (!(await consumeTrash(tx, item))) throw new ProblemError('not_found');
  const query =
    item.kind === 'discussion_list' ? restoreList : item.kind === 'thread_frontier' ? restoreMark : restorePosition;
  const result = await tx.query(query.sql, nativeQueryValues(query, retainedKey(item)));
  if (result.rowCount !== 1) throw new ProblemError('conflict');
}
