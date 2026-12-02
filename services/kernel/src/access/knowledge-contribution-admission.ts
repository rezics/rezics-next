import type { CommandTransaction } from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { shareAccount } from './account-share.ts';
import { AccessUnavailableError, LifecycleDeniedError } from './contract/errors.ts';

/** Hold the revision's author and notebook owner against terminal deletion through commit. */
export async function lockKnowledgeRevisionAccounts(
  tx: CommandTransaction,
  authorId: string,
  ownerId: string,
  notebookRoute: number,
): Promise<'active' | 'author_unavailable' | 'owner_unavailable'> {
  const authorRoute = routeOf(authorId);
  if (authorRoute === null) return 'author_unavailable';
  if (routeOf(ownerId) !== notebookRoute) return 'owner_unavailable';

  const authorPartition = partitionOf(authorRoute);
  const notebookPartition = partitionOf(notebookRoute);
  if (authorPartition !== notebookPartition) {
    // Ownership changes update the topology row. Ordinary commands instead advance position
    // on their own home row, so this share lock also works for reciprocal notebook writes.
    const homes = await tx.query(
      `SELECT 1 FROM core.partition_coverage topology
       JOIN core.partition author_home ON author_home.partition_no=$1
       JOIN core.partition notebook_home ON notebook_home.partition_no=$2
       WHERE topology.singleton
         AND author_home.node COLLATE "C"=notebook_home.node COLLATE "C"
         AND author_home.write_state='active' AND author_home.moved_to IS NULL
         AND notebook_home.write_state='active' AND notebook_home.moved_to IS NULL
       FOR SHARE OF topology`,
      [authorPartition, notebookPartition],
    );
    if (homes.rowCount !== 1) throw new AccessUnavailableError('overloaded');
  }

  const accounts = authorId === ownerId ? [authorId] : [authorId, ownerId];
  if (authorRoute > notebookRoute || (authorRoute === notebookRoute && authorId > ownerId)) accounts.reverse();
  for (const accountId of accounts) {
    try {
      await shareAccount(tx, accountId);
    } catch (error) {
      if (error instanceof LifecycleDeniedError)
        return accountId === authorId ? 'author_unavailable' : 'owner_unavailable';
      throw error;
    }
  }
  return 'active';
}
