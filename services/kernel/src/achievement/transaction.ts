import type { Pool, PoolClient } from 'pg';
import {
  discardConnection,
  withBoundedCommandConnection,
  withBoundedReadOnlyTransaction,
  withConnection,
} from '../database/pool.ts';

export async function achievementTransaction<T>(
  pool: Pool,
  run: (client: PoolClient) => Promise<T>,
  deadline?: number,
): Promise<T> {
  const transaction = async (client: PoolClient) => {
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
  };
  return deadline === undefined
    ? withConnection(pool, transaction)
    : withBoundedCommandConnection(pool, deadline, transaction);
}

export function readAchievementSnapshot<T>(
  pool: Pool,
  run: (client: PoolClient) => Promise<T>,
  deadline?: number,
): Promise<T> {
  if (deadline !== undefined) return withBoundedReadOnlyTransaction(pool, deadline, run);
  return achievementTransaction(pool, async (client) => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    return run(client);
  });
}
