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

export function completePhysicalShards(stats: Shards | undefined): boolean {
  return (
    !!stats &&
    Number.isSafeInteger(stats.total) &&
    stats.total > 0 &&
    stats.successful === stats.total &&
    stats.failed === 0
  );
}
