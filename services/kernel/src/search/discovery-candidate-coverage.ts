import { isDeepStrictEqual } from 'node:util';
import type { PoolClient } from 'pg';
import { relationFacetProperty, type FilterRelease } from '@rezics/filter';
import candidateCoverage from './discovery-candidate-coverage.sql';
import type { DiscoveryGeneration } from './generations.ts';
import type { CustodyDefinition } from './public-filter-custody-contract.ts';
import { publicFilterRegistrationIdentity } from './public-filter-custody.ts';
import { encode } from './public-filter-codec.ts';
import { discoveryIndexName } from './indices.ts';
import { FEED_PAGE_LIMIT } from '../content/contract/index.ts';
import { homeDiscoverySelection } from '../content/feed-discovery.ts';
import type { DiscoveryConsumerCaptureInput, DiscoveryRegistry } from './discovery.ts';
import { compileDiscoveryCapture } from './discovery-filter.ts';
import { SEARCH_GLOBAL_CONTEXT } from './global-context.ts';

type CoverageTarget = Pick<DiscoveryGeneration, 'prefix' | 'generation' | 'uuid' | 'incarnation'>;
export type DiscoveryCandidateRegistration = { registration: string; consumer: string; definition: string };
export type BookCandidateCoverage =
  | { status: 'unproven' | 'checkpoint-unavailable' | 'checkpoint-changed' }
  | {
      status: 'verified';
      named: DiscoveryCandidateRegistration;
      proof: NonNullable<Awaited<ReturnType<typeof readDiscoveryCandidateCoverage>>>;
    };

export function defaultHomeDiscoveryPlan(registry: DiscoveryRegistry): DiscoveryConsumerCaptureInput | undefined {
  const { kinds, filter } = homeDiscoverySelection(undefined);
  if (!kinds.every((kind) => registry.entries.some((entry) => entry.kind === kind))) return;
  return {
    representation: 'discovery-v1',
    comparator: 'mixed-public-v1',
    filterDocument: filter,
    text: undefined,
    sort: 'id',
    descendingId: true,
    size: Math.min(200, 2 * FEED_PAGE_LIMIT + 1),
    pageSize: FEED_PAGE_LIMIT,
  };
}

/** The native population proof binds dependency keys and the physical allocation. The
 * enrollment operands are stable across restarts. Its hits never serve another query. */
export function bookFilterPopulationPlan(
  registry: DiscoveryRegistry,
  release: FilterRelease,
): DiscoveryConsumerCaptureInput | undefined {
  if (
    !registry.entries.some(({ kind }) => kind === 'schema:Book') ||
    !relationFacetProperty(release, 'schema:keywords') ||
    release.properties['schema:wordCount']?.datatype !== 'quantity'
  )
    return;
  return {
    representation: 'discovery-v1',
    comparator: 'mixed-public-v1',
    populationCoverage: 'intrinsic-v1',
    filterDocument: {
      and: [
        { type: { in: ['schema:Book'] } },
        { statement: { property: 'schema:keywords', in: [SEARCH_GLOBAL_CONTEXT.id] } },
        { statement: { property: 'schema:wordCount', range: { gte: 0, unit: '1' } } },
      ],
    },
    text: { kind: 'term', value: 'book' },
    sort: 'relevance',
    size: 3,
    pageSize: 1,
  };
}

/** Match the exact background capture returned by Source after repair. */
export function isBookFilterPopulationCapture(
  capture: DiscoveryConsumerCaptureInput,
  registry: DiscoveryRegistry,
  release: FilterRelease,
): boolean {
  const plan = bookFilterPopulationPlan(registry, release);
  if (!plan || capture.sort !== plan.sort || capture.size !== plan.size || capture.pageSize !== plan.pageSize)
    return false;
  return isDeepStrictEqual(capture, compileDiscoveryCapture(plan, registry, release));
}

/** A point observation of the named candidate's original preparation, not an activation fence. */
export async function readDiscoveryCandidateCoverage(
  client: Pick<PoolClient, 'query'>,
  target: CoverageTarget,
  locator: string | DiscoveryCandidateRegistration,
  mode: 'candidate' | 'book-view' | 'publish-book-view' = 'candidate',
) {
  if (!target.uuid) return;
  const pin = typeof locator === 'string' ? undefined : locator;
  const proof = await client.query<{
    registration: string;
    bootstrap: string;
    definition: string;
    release_digest: string;
    release_head: number;
    enrollment_root: string;
    receiver_generation: string;
    receiver_receipt: string;
    engine_checkpoint: string | null;
    can_replay: boolean;
    retention_current: boolean;
    privacy_baseline_clock?: string | null;
    privacy_baseline_continuity?: string | null;
    privacy_head_lineage?: string | null;
    privacy_head_ranges?: Buffer | null;
  }>(candidateCoverage.sql, [
    target.prefix,
    target.generation,
    target.uuid,
    target.incarnation,
    typeof locator === 'string' ? locator : null,
    pin?.registration ?? null,
    pin?.consumer ?? null,
    pin?.definition ?? null,
    mode !== 'candidate' && pin !== undefined,
    mode === 'publish-book-view' && pin !== undefined,
  ]);
  return proof.rows[0];
}

/** Use the exact definition resolved by Source and the installed enrollment identity. */
export function discoveryCandidateRegistration(
  target: CoverageTarget,
  definition: Pick<CustodyDefinition, 'source' | 'meaning' | 'readDefinition'>,
): DiscoveryCandidateRegistration | undefined {
  if (!target.uuid || definition.source.partition !== 0) return;
  const { identity, consumer } = publicFilterRegistrationIdentity(
    {
      definition,
      physicalTarget: discoveryIndexName(target.prefix, target.generation),
      consumerGeneration: definition.source.configuration,
      projectionGeneration: definition.readDefinition,
      catalogue: null,
    },
    target.uuid,
  );
  return { registration: identity.id, consumer: encode(consumer), definition: definition.readDefinition };
}
