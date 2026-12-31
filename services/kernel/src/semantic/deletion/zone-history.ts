import { currentCommand, type CommandTransaction } from '../../command/command.ts';
import type { HistoryBarrier, ZoneHistoryCleanupBinding } from '../../history/contract/index.ts';
import { partitionOf, routeOf } from '../../route/route.ts';
import terminal from './zone-history.sql';

/** Resolve terminal owner authority after the payload and owner were removed.
 * The historical branch and current disposition must both survive the lock. */
export async function readTerminalZoneHistoryBinding(
  tx: CommandTransaction,
  barrier: HistoryBarrier,
  zoneId: string,
): Promise<ZoneHistoryCleanupBinding | null> {
  const route = routeOf(zoneId);
  if (route === null || route !== barrier.accountRoute || currentCommand(tx).partition !== partitionOf(route))
    return null;
  const evidence = await terminal.run(tx, {
    zone_route: route,
    zone_id: zoneId,
    account_id: barrier.accountId,
    version: barrier.version,
    at: barrier.at,
  });
  if (!evidence) return null;
  return {
    kind: 'terminal_account',
    accountId: barrier.accountId,
    accountRoute: route,
    barrierVersion: barrier.version,
    barrierAt: barrier.at,
    zoneId,
    zoneRoute: route,
    ownerId: barrier.accountId,
    ...evidence,
  };
}
