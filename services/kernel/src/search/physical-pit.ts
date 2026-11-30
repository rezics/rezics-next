import { createHash } from 'node:crypto';

type Shard = {
  routing: { state: string; primary: boolean; node: string; relocating_node: string | null };
  commit: { user_data: { history_uuid: string } };
  seq_no: { max_seq_no: number; local_checkpoint: number; global_checkpoint: number };
};
type Shards = { total: number; successful: number; failed: number };
export type PhysicalPitStats = {
  _shards: Shards;
  indices: Record<string, { uuid: string; shards: Record<string, Shard[]> }>;
};

export const physicalPitStatsQuery = {
  level: 'shards',
  filter_path:
    '_shards,indices.*.uuid,indices.*.shards.*.routing,indices.*.shards.*.commit.user_data.history_uuid,indices.*.shards.*.seq_no',
};
export const pitSharingWindowMs = 30_000;

export function completePhysicalShards(stats: Shards | undefined): boolean {
  return (
    !!stats &&
    Number.isSafeInteger(stats.total) &&
    stats.total > 0 &&
    stats.successful === stats.total &&
    stats.failed === 0
  );
}

/** Only one fully replicated history/checkpoint per shard can describe every possible PIT placement. */
export function physicalPitWitness(stats: PhysicalPitStats, target: string, incarnation: string): string | undefined {
  const index = stats.indices?.[target];
  if (
    !index ||
    index.uuid !== incarnation ||
    Object.keys(stats.indices).length !== 1 ||
    !completePhysicalShards(stats._shards)
  )
    return;
  const cut: unknown[] = [target, incarnation];
  let total = 0;
  for (const id of Object.keys(index.shards ?? {}).sort()) {
    const copies = index.shards[id]!;
    if (!Array.isArray(copies) || copies.filter((entry) => entry.routing?.primary === true).length !== 1) return;
    const first = copies[0]!;
    const history = first.commit?.user_data?.history_uuid;
    const position = first.seq_no?.max_seq_no;
    if (!history || !Number.isSafeInteger(position) || position < -1) return;
    const nodes: string[] = [];
    for (const copy of copies) {
      if (
        !copy.routing?.node ||
        copy.routing.state !== 'STARTED' ||
        copy.routing.relocating_node != null ||
        copy.commit?.user_data?.history_uuid !== history ||
        copy.seq_no?.max_seq_no !== position ||
        copy.seq_no.local_checkpoint !== position ||
        copy.seq_no.global_checkpoint !== position
      )
        return;
      nodes.push(copy.routing.node);
    }
    total += copies.length;
    cut.push([id, history, position, nodes.sort()]);
  }
  if (total !== stats._shards.total) return;
  return createHash('sha256').update(JSON.stringify(cut)).digest('hex');
}
