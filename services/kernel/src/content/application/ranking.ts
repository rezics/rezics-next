import type { ContentAmbient, ContentApplicationPorts, ContentPool } from '../contract/index.ts';
import { CONTENT_PARTITION_COUNT, CONTENT_RANK_HOME_WINDOW } from '../contract/index.ts';
import { admitCollectionPartitions, lemmyActiveRank } from '../core/index.ts';

export function createRanking(ports: Pick<ContentApplicationPorts, 'ranking'>, ambient: ContentAmbient) {
  return {
    activeRank(score: number, activityAt: Date): number {
      return lemmyActiveRank(score, activityAt, ambient.clock());
    },
    async pendingHomes(pool: ContentPool, partitions: readonly number[], deadline: number): Promise<number[]> {
      if (
        partitions.length > CONTENT_RANK_HOME_WINDOW ||
        !admitCollectionPartitions(partitions, CONTENT_PARTITION_COUNT)
      )
        throw new RangeError('Invalid board rank home window');
      const due = await ports.ranking.pendingHomes(pool, ambient.clock(), partitions, deadline);
      const selected = new Set(due);
      const ordered = partitions.filter((partition) => selected.has(partition));
      if (ordered.length !== due.length) throw new RangeError('Invalid board rank home selection');
      return ordered;
    },
    async refresh(pool: ContentPool, partitions?: readonly number[]): Promise<number> {
      const selected = partitions ?? Array.from({ length: CONTENT_PARTITION_COUNT }, (_, partition) => partition);
      if (!admitCollectionPartitions(selected, CONTENT_PARTITION_COUNT)) {
        throw new RangeError('Invalid board rank partitions');
      }
      return ports.ranking.refreshBatch(pool, ambient.clock(), selected);
    },
  };
}
