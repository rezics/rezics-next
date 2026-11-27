import type { PoolClient } from 'pg';
import { CommandUnavailableError } from '../access/unavailable.ts';
import { readPartition, readPartitions, type Partition } from '../partition/partition.ts';

/** Bind a logical home and retain the exact partition observation used by the read. */
export async function partitionReadClientObservation<T extends Pick<PoolClient, 'query'>>(
  client: T,
  partition: number,
): Promise<{ client: T; partition: Partition }> {
  const state = await readPartition(client, partition);
  if (!state) throw new CommandUnavailableError('deadline', partition);
  if (state.writeState === 'moved') throw new CommandUnavailableError('moved', partition, state.movedTo);
  return { client, partition: state };
}

/** Bind a logical home on an already owned physical snapshot. No checkout or SQL join. */
export async function partitionReadClient<T extends Pick<PoolClient, 'query'>>(
  client: T,
  partition: number,
): Promise<T> {
  return (await partitionReadClientObservation(client, partition)).client;
}

/** Validate the actual partition rows on the caller's snapshot, including omitted and moved homes. */
export async function readSnapshotPartitions(
  client: Pick<PoolClient, 'query'>,
  partitions: readonly number[],
): Promise<ReadonlyMap<number, Partition>> {
  const requested = new Set(partitions);
  const states = new Map((await readPartitions(client, [...requested])).map((state) => [state.partitionNo, state]));
  for (const partition of requested) {
    const state = states.get(partition);
    if (!state) throw new CommandUnavailableError('deadline', partition);
    if (state.writeState === 'moved') throw new CommandUnavailableError('moved', partition, state.movedTo);
  }
  return states;
}

/** Every requested logical binding refers to the same real client. */
export async function partitionReadClients<T extends Pick<PoolClient, 'query'>>(
  client: T,
  partitions: readonly number[],
): Promise<Map<number, T>> {
  await readSnapshotPartitions(client, partitions);
  return new Map(partitions.map((partition) => [partition, client]));
}
