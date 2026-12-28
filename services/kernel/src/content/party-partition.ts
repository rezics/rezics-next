import type { Pool, PoolClient } from 'pg';
import { withConnection } from '../database/pool.ts';
import { readPartition } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/route.ts';

export function partyRoute(id: string): number {
  const route = routeOf(id);
  if (route === null) throw new TypeError('Invalid party locator identity');
  return route;
}

/** A bounded internal storage command. The partition lock excludes movement/fencing;
 * the caller releases this transaction before accessing another partition.
 */
export async function partyPartition<T>(
  pool: Pool,
  route: number,
  command: (client: PoolClient) => Promise<T>,
): Promise<T> {
  return withConnection(pool, async (client) => {
    await client.query('BEGIN');
    try {
      await client.query('SELECT partition_no FROM core.partition WHERE partition_no=$1 FOR SHARE', [
        partitionOf(route),
      ]);
      const anchor = await readPartition(client, partitionOf(route));
      if (!anchor || anchor.writeState !== 'active') throw new Error('Content party partition is unavailable');
      const value = await command(client);
      await client.query('COMMIT');
      return value;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  });
}
