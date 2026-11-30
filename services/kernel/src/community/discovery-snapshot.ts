import type { Pool, PoolClient } from 'pg';
import { CommandUnavailableError } from '../access/unavailable.ts';
import { withConnection } from '../database/pool.ts';
import { readPartition, readPartitions, type Partition } from '../partition/partition.ts';
import { deadlineClient } from './domain-ports.ts';

/** The fixed keys and every home that can serve them must share a physical snapshot. */
export function withActiveDiscoveryPartitions<T>(
  pool: Pool,
  partitions: readonly number[],
  deadline: number,
  missing: 'moved' | 'contention',
  read: (client: Pick<PoolClient, 'query'>, anchors: ReadonlyMap<number, Partition>) => Promise<T>,
) {
  return withConnection(pool, async (connection) => {
    const client = deadlineClient(connection, deadline);
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    try {
      const owners =
        partitions.length === 1
          ? [await readPartition(client, partitions[0]!)]
          : await readPartitions(client, partitions);
      const anchors = new Map<number, Partition>();
      for (const owner of owners) if (owner) anchors.set(owner.partitionNo, owner);
      for (const partition of partitions) {
        const anchor = anchors.get(partition);
        if (!anchor) throw new CommandUnavailableError(missing, partition);
        if (anchor.writeState !== 'active')
          throw new CommandUnavailableError(anchor.writeState, partition, anchor.movedTo);
      }
      const result = await read(client, anchors);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    }
  });
}
