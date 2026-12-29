import type { Pool } from 'pg';
import {
  DiscoveryPopulationCutChangedError,
  DiscoveryReviewFrontierError,
  DiscoveryReviewInvalidationPendingError,
} from './operation-outcomes.ts';
import { createReviewDiscoveryAdapter } from './review-discovery.ts';
import { realmDependencyReader, type RealmDiscoveryAdapter } from './realm-discovery.ts';
import { companionRealmDependencyReader } from '../community/index.ts';
import { bindBookOwnerReads } from './book-owner-query.ts';
import {
  REVIEW_DISCOVERY_PAGE_LIMIT,
  prepareReviewDiscoveryAdmission,
  ReviewDiscoverySourceError,
  type IndexedReview,
  type NativeReviewDiscoverySource,
  type ReviewDiscoverySource,
} from '../content/review-discovery.ts';
import type {
  DiscoveryMetadataProducer,
  DiscoveryMetadataRecord,
  DiscoveryOwnerAdapter,
  DiscoveryOwnerAdapterSlots,
  DiscoveryOwnerKey,
} from './discovery-api.ts';

export type ReviewDiscoveryInput = Readonly<{
  pool: Pool;
  reviewSource?: ReviewDiscoverySource;
  nativeReviewSource?: NativeReviewDiscoverySource;
}>;

type ReviewProjection = {
  pageKeys(reviews: readonly IndexedReview[]): DiscoveryOwnerKey[];
  requestedKeys(partition: number, ids: readonly string[]): DiscoveryOwnerKey[];
  records(partition: number, position: bigint, reviews: readonly IndexedReview[]): DiscoveryMetadataRecord[];
};

/** Access and command unavailability set these names. Keep their private error classes out of Search. */
function isAccessOrCommandUnavailable(error: unknown): boolean {
  return (
    error instanceof Error && (error.name === 'AccessUnavailableError' || error.name === 'CommandUnavailableError')
  );
}

function createReviewPopulationProducer(
  source: ReviewDiscoverySource | undefined,
  native: boolean,
  projection: ReviewProjection,
): DiscoveryMetadataProducer {
  async function observe<T>(read: () => Promise<T>, retryEmpty: boolean): Promise<T> {
    for (;;) {
      try {
        return await read();
      } catch (error) {
        if (!(error instanceof ReviewDiscoverySourceError)) throw error;
        // Content compares two snapshots for an empty-key read. A fresh pair can settle a concurrent advance.
        if (
          retryEmpty &&
          error.state === 'changed' &&
          error.missing === 'eligibility-dependency' &&
          error.observation === 'empty-position'
        ) {
          retryEmpty = false;
          continue;
        }
        if (error.state === 'preparing' && error.missing === 'lifecycle-invalidation')
          throw new DiscoveryReviewInvalidationPendingError(error);
        throw new DiscoveryReviewFrontierError(error);
      }
    }
  }
  function read(partition: number, ids: readonly string[]) {
    if (!source) throw new TypeError('Content review discovery source is unavailable');
    return observe(() => source.read(partition, ids), ids.length === 0);
  }
  const readEmptyPositions = source?.readEmptyPositions?.bind(source);
  const readEmptyFirstPages = source?.readEmptyFirstPages?.bind(source);
  return {
    kind: 'review',
    owner: 'content',
    ...(readEmptyFirstPages && {
      async readEmptyFirstPages(partitions: readonly number[]) {
        const positions = await readEmptyFirstPages(partitions);
        return new Map([...positions].map(([partition, position]) => [partition, { position }]));
      },
    }),
    ...(native && { pageCapabilityWitness: 'none' }),
    ...(source?.populationInvalidationPending && {
      populationInvalidationPending: source.populationInvalidationPending.bind(source),
    }),
    async readiness(purpose) {
      if (!source?.pageWithCut) return 'unavailable';
      try {
        if (purpose === 'population' && source.populationReadiness) return await source.populationReadiness(0);
        const page = await source.pageWithCut(0, null, 1);
        if (page.state === 'ready') return 'ready';
        if (page.state === 'unavailable') return 'unavailable';
        if (purpose === 'population' && (page.state === 'changed' || page.missing === 'lifecycle-invalidation'))
          return 'ready';
        return 'preparing';
      } catch (error) {
        if (isAccessOrCommandUnavailable(error)) return 'preparing';
        if (error instanceof ReviewDiscoverySourceError)
          return error.state === 'unavailable' ? 'unavailable' : 'preparing';
        throw error;
      }
    },
    async page(partition, after, continuation, limit) {
      if (!source?.pageWithCut) throw new TypeError('Content review discovery pageWithCut capability is unavailable');
      if (continuation !== null && after === null)
        throw new TypeError('Review continuation has no native full-key frontier');
      const cursor = continuation === null ? null : { ...after!, token: continuation };
      const page = await source.pageWithCut(partition, cursor, Math.min(limit, REVIEW_DISCOVERY_PAGE_LIMIT));
      if (page.state === 'preparing' && page.missing === 'lifecycle-invalidation')
        throw new DiscoveryReviewInvalidationPendingError();
      // A changed first page has no retained cut to abandon.
      if (page.state === 'changed' && cursor === null) throw new DiscoveryReviewFrontierError();
      if (page.state !== 'ready') throw new DiscoveryPopulationCutChangedError('review');
      if (page.next && (typeof page.next.token !== 'string' || !page.next.token))
        throw new TypeError('Content review population returned an invalid opaque continuation');
      return {
        position: page.position,
        next: page.next ? { route: page.next.route, id: page.next.id } : null,
        continuation: page.next?.token ?? null,
        keys: projection.pageKeys(page.reviews),
        records: projection.records(partition, page.position, page.reviews),
      };
    },
    async read(partition, ids) {
      const keys = projection.requestedKeys(partition, ids);
      const snapshot = await read(partition, ids);
      return {
        position: snapshot.position,
        keys,
        records: projection.records(partition, snapshot.position, snapshot.reviews),
      };
    },
    async position(partition) {
      return (await read(partition, [])).position;
    },
    ...(readEmptyPositions && {
      readEmptyPositions: (partitions: readonly number[]) =>
        observe(() => readEmptyPositions(partitions, { omitChanged: true }), true),
    }),
  };
}

type BookProducers = Readonly<Record<'realm' | 'review', DiscoveryMetadataProducer>>;

function installBookOwners(
  config: ReviewDiscoveryInput,
  reviewSource: ReviewDiscoverySource | undefined,
  realm: RealmDiscoveryAdapter,
  metadataProducers: BookProducers,
) {
  const dependencies = realmDependencyReader(realm.source);
  const read = dependencies && companionRealmDependencyReader(config.pool, dependencies);
  const sample =
    config.reviewSource === undefined && reviewSource && prepareReviewDiscoveryAdmission(reviewSource, config.pool);
  if (read && sample)
    bindBookOwnerReads(config.pool, metadataProducers.realm, metadataProducers.review, {
      realm: read,
      sample,
      current: () => realmDependencyReader(realm.source) === dependencies,
    });
}

/** Select the Review source once. Install the paired Book read only after both producers exist. */
export function prepareReviewDiscovery(config: ReviewDiscoveryInput) {
  const reviewSource = config.reviewSource ?? config.nativeReviewSource;
  const review = createReviewDiscoveryAdapter(reviewSource);
  return {
    current(metadata: DiscoveryOwnerAdapter<'review', 'content'>['metadata']): DiscoveryOwnerAdapterSlots['review'] {
      if (!review) return { readiness: 'unavailable' };
      return {
        readiness: 'ready',
        adapter: {
          owner: 'content',
          kind: 'review',
          metadata,
          readCurrent: review.readCurrent,
        },
      };
    },
    population(projection: ReviewProjection) {
      return createReviewPopulationProducer(
        reviewSource,
        config.reviewSource === undefined && reviewSource !== undefined,
        projection,
      );
    },
    bindBookOwners(realm: RealmDiscoveryAdapter, producers: BookProducers) {
      installBookOwners(config, reviewSource, realm, producers);
    },
  };
}
