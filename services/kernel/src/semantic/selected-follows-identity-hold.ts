import { CommandUnavailableError } from '../access/unavailable.ts';
import { currentCommand, type CommandTransaction } from '../command/command.ts';
import activeReleaseHold from './selected-follows-active-release-hold.sql';
import overlap from './selected-follows-identity-hold.sql';

/** Read the overlap predicate on the same serializable snapshot as the graph. */
export async function assertSelectedFollowsHoldFree(tx: CommandTransaction, vertices: readonly string[]) {
  if (vertices.length && (await tx.query(overlap.sql, [vertices])).rows.length)
    throw new CommandUnavailableError('contention', currentCommand(tx).partition);
}

/** Live native jobs pin the Global base even when this process cannot admit staged jobs. */
export async function assertSelectedFollowsReleaseHoldFree(
  tx: CommandTransaction,
  expectedHead: number,
  digest: string,
) {
  if ((await tx.query(activeReleaseHold.sql, [expectedHead, digest])).rows.length)
    throw new CommandUnavailableError('contention', currentCommand(tx).partition);
}
