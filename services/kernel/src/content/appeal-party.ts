import type { Pool } from 'pg';
import { routeOf } from '../route/route.ts';
import { readAccountCommandState } from './access-port.ts';
import { moderationReadSnapshot } from './moderation-read-connection.ts';

/** A party may be on a different home. Check it with no case checkout held.
 * Deletion takes effect before the asynchronous minimizer reaches the appeal. */
export async function appealPartyPresent(pool: Pool, id: string | null, deadline: number) {
  if (!id) return false;
  const route = routeOf(id);
  if (route === null) return false;
  return (
    await moderationReadSnapshot(pool, route, deadline, async (client) => {
      const row = await readAccountCommandState(client, route, id);
      return !!row && row.state !== 'deleted' && row.state !== 'pending' && !row.fenced;
    })
  ).value;
}
