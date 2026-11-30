import { FEED_PAGE_LIMIT } from '../content/contract/index.ts';
import { homeDiscoverySelection } from '../content/feed-discovery.ts';
import type { PublicFilterDependencyKey } from '../semantic/index.ts';
import type { DiscoveryConsumerCaptureInput, DiscoveryRegistry } from './discovery.ts';

export const intrinsicDiscoveryDependencies: readonly PublicFilterDependencyKey[] = [
  { kind: 'type' },
  ...(['id', 'name_sort', 'labels', 'aliases', 'descriptions'] as const).map((field) => ({
    kind: 'field' as const,
    field,
  })),
  ...(['id', 'name', 'relevance'] as const).map((order) => ({ kind: 'order' as const, order })),
];

export function intrinsicDiscoveryPopulation(registry: DiscoveryRegistry): DiscoveryConsumerCaptureInput {
  const home = homeDiscoverySelection(undefined);
  const catalogue = home.kinds.every((kind) => registry.entries.some((entry) => entry.kind === kind));
  return {
    representation: 'discovery-v1',
    comparator: 'mixed-public-v1',
    populationCoverage: 'intrinsic-v1',
    filterDocument: catalogue ? home.filter : undefined,
    text: undefined,
    sort: 'name',
    size: Math.min(200, 2 * FEED_PAGE_LIMIT + 1),
    pageSize: FEED_PAGE_LIMIT,
  };
}
