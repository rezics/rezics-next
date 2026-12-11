import { CommandUnavailableError } from '../command/command.ts';
import { readPartitions, type Partition } from '../partition/partition.ts';
import type { AccessClient } from '../request/access.ts';

/** The caller holds one read-only snapshot for these co-located Content homes. */
export async function readContentAnchors(
  client: AccessClient,
  partitionNos: readonly number[],
): Promise<ReadonlyMap<number, Partition>> {
  const partitions = await readPartitions(client, partitionNos);
  const anchors = new Map(partitions.map((partition) => [partition.partitionNo, partition]));
  for (const partitionNo of partitionNos) {
    const partition = anchors.get(partitionNo);
    if (!partition) throw new CommandUnavailableError('deadline', partitionNo);
    if (partition.writeState === 'moved') throw new CommandUnavailableError('moved', partitionNo, partition.movedTo);
  }
  return anchors;
}
