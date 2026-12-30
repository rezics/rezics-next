import type { Pool } from 'pg';
import type { CommandTransaction } from '../command/command.ts';
import { withConnection } from '../database/pool.ts';
import { routeOf } from '../route/route.ts';
import { recordLateErasureItem, resolveLateErasureItem } from './domain-ports.ts';
import observed from './account-erasure-observed.sql';
import lateEvent from './erasure-late-event.sql';
import placement from './erasure-placement.sql';

export async function noteCommunityLate(tx: CommandTransaction, accountId: string, locator: string) {
  const route = routeOf(accountId);
  if (route === null) throw new Error('Invalid late Community account');
  await recordLateErasureItem(tx, { accountId, participant: 'community', locator });
  await observed.run(tx, { route, account_id: accountId });
}

/** The source may have lost its account column after a committed mutation and a
 * failed reply. Resolve only this event's prior deliveries after re-reading that
 * exact source on the live placement and seeing the account absent. */
export async function recoverCommunityLate(pool: Pool, locator: string, current: readonly string[]) {
  const rows = await withConnection(pool, async (client) => {
    const items = await lateEvent.run(client, { locator });
    if (items.length && !(await placement.run(client, {}))) throw new Error('Missing Community event placement');
    return items;
  });
  if (rows.length > 4) throw new Error('Invalid Community event association count');
  for (const row of rows) {
    if (!row.valid || routeOf(row.account_id) !== row.route) throw new Error('Invalid Community event association');
    if (!current.includes(row.account_id))
      await resolveLateErasureItem({ pool }, { accountId: row.account_id, participant: 'community', locator });
  }
}
