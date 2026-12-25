import { createNativeResourceReader } from '../resource/native.ts';
import { accountDiscoverySource } from '../access/account-discovery-source.ts';
import { createReviewDiscoverySource, type ReviewDiscoverySource } from '../content/review-discovery.ts';
import { publicCollectionDiscoverySource } from '../library/collection-discovery-source.ts';
import { readRealmDiscoverySummaries, realmDiscoverySource, systemCommunityAmbient } from '../community/index.ts';
import type { DiscoveryProducerEntry } from '../search/index.ts';
import { createDiscoveryOwnerAdapters } from './discovery-adapters.ts';
import { createRatedSubjectSource } from '../search/rated-source.ts';
import { createRealmDiscoveryAdapter } from '../search/realm-discovery.ts';
import type { SubjectSource } from '../search/index.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { Access } from '../request/access.ts';
import { deadlineFor } from '../request/deadline.ts';
import type { Pool } from 'pg';
import type { KernelClock } from '../clock.ts';
import { createKernelCreditSearchSource } from './runtime-defaults.ts';

/**
 * Bind each native producer once for the live mixed query and its default indexer.
 * Owner factories retain their Access, source fences, and current disclosure behavior.
 */
export function createDiscoveryProducerEntry(input: {
  pool: Pool;
  routeKey: Uint8Array;
  access: Access;
  tokens?: KeyRing;
  clock: KernelClock;
  deadlineNow?: () => number;
  subjects?: SubjectSource;
  reviewSource?: ReviewDiscoverySource;
}): DiscoveryProducerEntry {
  const { pool, routeKey, access, clock } = input;
  const deadlineNow = input.deadlineNow ?? systemCommunityAmbient.deadlineNow;
  const nativeReviewSource =
    input.reviewSource === undefined && input.tokens
      ? createReviewDiscoverySource({ pool, access, tokens: input.tokens, clock, deadlineNow }, () => ({
          actor: { kind: 'anonymous' },
          deadline: deadlineFor(30_000, deadlineNow),
        }))
      : undefined;
  const reviewSource = input.reviewSource ?? nativeReviewSource;
  const realmDependencies = { pool, access, clock, deadlineNow };
  const realm = createRealmDiscoveryAdapter(realmDiscoverySource(realmDependencies), (ids, context) =>
    readRealmDiscoverySummaries(realmDependencies, ids, context),
  );
  const ownerAdapters = createDiscoveryOwnerAdapters({
    pool,
    routeKey,
    access,
    clock,
    ...(input.tokens
      ? { readResources: createNativeResourceReader({ pool, routeKey, access, clock, tokens: input.tokens }) }
      : {}),
    collectionSource: publicCollectionDiscoverySource({ pool }),
    ...(input.reviewSource ? { reviewSource: input.reviewSource } : {}),
    ...(nativeReviewSource ? { nativeReviewSource } : {}),
    realm,
  });
  return Object.freeze({
    subjects:
      input.subjects ?? createRatedSubjectSource(pool, routeKey, createKernelCreditSearchSource(pool, routeKey)).source,
    accounts: accountDiscoverySource(pool),
    ...(reviewSource ? { reviewSource } : {}),
    ownerAdapters,
    metadataProducers: ownerAdapters.metadataProducers,
  });
}
