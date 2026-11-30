import type { Pool, PoolClient } from 'pg';
import { discardConnection, withConnection } from '../database/pool.ts';

export async function achievementTransaction<T>(pool: Pool, run: (client: PoolClient) => Promise<T>): Promise<T> {
  return withConnection(pool, async (client) => {
    await client.query('BEGIN');
    try {
      const result = await run(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollback) {
        discardConnection(client, rollback instanceof Error ? rollback : new Error(String(rollback)));
      }
      throw error;
    }
  });
}
