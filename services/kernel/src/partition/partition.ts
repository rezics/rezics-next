import type { Pool, PoolClient } from 'pg';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import operationalFence from '../command/operational-fence.sql';
import read from './read.sql';
import readBatch from './read-batch.sql';

export type WriteState = 'active' | 'fenced' | 'moved';

export type Partition = {
  partitionNo: number;
  node: string;
  writeState: WriteState;
  movedTo: string | null;
  epoch: number;
  position: bigint;
};

type Queryable = Pick<Pool | PoolClient, 'query'>;

export async function readPartition(client: Queryable, partitionNo: number): Promise<Partition | null> {
  const row = await nativeSourceQuery(client, read, { partition_no: partitionNo });
  if (!row) return null;
  return {
    partitionNo: row.partitionNo,
    node: row.node,
    writeState: row.writeState,
    movedTo: row.movedTo,
    epoch: row.epoch,
    position: BigInt(row.position),
  };
}

/** Hold the active placement through the transaction that advances a maintenance cursor. */
export async function lockActivePartition(
  client: Pick<PoolClient, 'query'>,
  partitionNo: number,
): Promise<Pick<Partition, 'epoch' | 'position'> | null> {
  const row = await nativeSourceQuery(client, operationalFence, { partition_no: partitionNo });
  return row ? { epoch: row.epoch, position: BigInt(row.position) } : null;
}

export async function readPartitions(
  client: Queryable,
  partitionNos: readonly number[],
): Promise<readonly Partition[]> {
  const partitions = [...new Set(partitionNos)].sort((a, b) => a - b);
  if (partitions.length === 0) return [];
  const rows = await readBatch.run(client, { partitions });
  return rows.map((row) => ({
    partitionNo: row.partitionNo,
    node: row.node,
    writeState: row.writeState,
    movedTo: row.movedTo,
    epoch: row.epoch,
    position: BigInt(row.position),
  }));
}

/** Point witness for one complete, active and co-located native partition source. */
export async function readNativePartitionCoverage(client: Queryable): Promise<string | null> {
  const result = await client.query<{ generation: string }>(
    'SELECT generation::text AS generation FROM core.partition_coverage WHERE singleton AND ready',
  );
  return result.rows[0]?.generation ?? null;
}
