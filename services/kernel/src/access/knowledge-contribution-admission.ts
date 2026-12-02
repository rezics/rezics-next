import type { CommandTransaction } from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { shareAccount } from './account-share.ts';
import { AccessUnavailableError, LifecycleDeniedError } from './contract/errors.ts';

/** Hold the authored revision's account against terminal deletion until the notebook command commits. */
export async function lockKnowledgeCollaboratorAccount(
  tx: CommandTransaction,
  accountId: string,
  notebookRoute: number,
): Promise<boolean> {
  const accountRoute = routeOf(accountId);
  if (accountRoute === null) return false;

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
    [partitionOf(accountRoute), partitionOf(notebookRoute)],
  );
  if (homes.rowCount !== 1) throw new AccessUnavailableError('overloaded');

  try {
    await shareAccount(tx, accountId);
    return true;
  } catch (error) {
    if (error instanceof LifecycleDeniedError) return false;
    throw error;
  }
}
