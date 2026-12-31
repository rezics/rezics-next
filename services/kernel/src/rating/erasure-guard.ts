import { currentCommand, type CommandTransaction } from '../command/command.ts';
import { guardHistoryAccounts } from '../history/application/index.ts';
import { ACCOUNT_ROLE_BITS, HistorySealedError } from '../history/contract/index.ts';
import { routeOf } from '../route/route.ts';
import guard from './erasure-guard.sql';

/** Keep the target seal locked through the projection commit. */
export async function ratingProjectionOpen(
  tx: CommandTransaction,
  accountId: string,
  role: 'actor' | 'author' | 'creator' | 'voter',
) {
  const route = routeOf(accountId);
  if (route === null) throw new TypeError('Invalid rating projection owner');
  const partition = currentCommand(tx).partition;
  try {
    await guardHistoryAccounts(tx, partition, [{ accountRoute: route, accountId, roles: ACCOUNT_ROLE_BITS[role] }]);
    return true;
  } catch (error) {
    if (!(error instanceof HistorySealedError)) throw error;
    const proof = await guard.run(tx, { partition_no: partition, route, voter_id: accountId });
    if (!proof?.sealed) throw error;
    return false;
  }
}
