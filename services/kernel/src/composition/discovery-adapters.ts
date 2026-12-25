import { isDeepStrictEqual } from 'node:util';
import type { Pool } from 'pg';
import type { Access } from '../request/access.ts';
import type { KernelClock } from '../clock.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { createTemplateDiscovery } from './template-discovery.ts';
import { templatesEnabled } from '../templates/availability.ts';
import {
  CollectionDiscoveryReadinessError,
  createNativeCollectionDiscoveryAdapter,
} from '../search/collection-discovery.ts';
import { DiscoveryReviewFrontierError, DiscoveryReviewInvalidationPendingError } from '../search/operation-outcomes.ts';
import { createReviewDiscoveryAdapter } from '../search/review-discovery.ts';
import { realmDependencyReader, type RealmDiscoveryAdapter } from '../search/realm-discovery.ts';
import { companionRealmDependencyReader, type IndexedRealm, type RealmDiscoverySummary } from '../community/index.ts';
import { bindBookOwnerReads } from '../search/book-owner-query.ts';
import {
  REVIEW_DISCOVERY_PAGE_LIMIT,
  prepareReviewDiscoveryAdmission,
  ReviewDiscoverySourceError,
  type IndexedReview,
  type NativeReviewDiscoverySource,
  type ReviewDiscoverySource,
} from '../content/review-discovery.ts';
import type { CollectionDiscoveryItem, CollectionDiscoverySource } from '../library/collection-discovery-source.ts';
import type {
  DiscoveryOwnerAdapterSlots,
  DiscoveryOwnerMetadataSummary,
  DiscoveryReadContext,
  DiscoveryMetadataKind,
  DiscoveryMetadataProducer,
  DiscoveryMetadataProducers,
} from '../search/index.ts';
import { DiscoveryPopulationCutChangedError, DiscoveryProducerCoverageError } from '../search/index.ts';
import type { SecondScopeDiscoveryKey, SecondScopeDiscoveryRecord } from '../search/discovery-documents.ts';

export type DiscoveryOwnerAdapters = DiscoveryOwnerAdapterSlots &
  Readonly<{
    metadataProducers: DiscoveryMetadataProducers;
  }>;

const DISCOVERY_OWNER_METADATA = {
  collection: {
    id: 'collection',
    labels: {
      de: 'Sammlungen',
      en: 'Collections',
      es: 'Colecciones',
      fr: 'Collections',
      ja: 'コレクション',
      ko: '컬렉션',
      'zh-Hans': '收藏集',
      'zh-Hant': '收藏集',
    },
    icon: 'library',
  },
  review: {
    id: 'review',
    labels: {
      de: 'Rezensionen',
      en: 'Reviews',
      es: 'Reseñas',
      fr: 'Avis',
      ja: 'レビュー',
      ko: '리뷰',
      'zh-Hans': '评论',
      'zh-Hant': '評論',
    },
    icon: 'message-square',
  },
  realm: {
    id: 'realm',
    labels: {
      de: 'Communitys',
      en: 'Realms',
      es: 'Comunidades',
      fr: 'Communautés',
      ja: 'コミュニティ',
      ko: '커뮤니티',
      'zh-Hans': '社区',
      'zh-Hant': '社群',
    },
    icon: 'users',
  },
} as const;

function metadataKey(owner: 'commerce' | 'content', kind: 'collection' | 'review' | 'realm', id: string) {
  const route = routeOf(id);
  if (route === null) throw new TypeError(`Invalid native ${kind} identity`);
  return { owner, kind, route, id } as SecondScopeDiscoveryKey;
}

function requestedKeys(
  owner: 'commerce' | 'content',
  kind: 'collection' | 'review' | 'realm',
  partition: number,
  ids: readonly string[],
): SecondScopeDiscoveryKey[] {
  if (!Array.isArray(ids) || ids.length > 100) throw new RangeError(`Native ${kind} read exceeds 100 identities`);
  const unique = [...new Set(ids)];
  const keys = unique.map((id) => metadataKey(owner, kind, id));
  if (keys.some((key) => partitionOf(key.route) !== partition))
    throw new TypeError(`Native ${kind} identities cross their source partition`);
  return keys;
}

function collectionRecords(items: readonly CollectionDiscoveryItem[]) {
  const records: SecondScopeDiscoveryRecord[] = [];
  for (const item of items) {
    if (item.status === 'unavailable') throw new CollectionDiscoveryReadinessError('unavailable', item.reason);
    if (item.status !== 'indexable') continue;
    records.push({
      key: { owner: 'commerce', kind: 'collection', ...item.key },
      revision: BigInt(item.value.revision),
      sourceVersion: null,
      names: [item.value.title],
      descriptions: [],
      nameSort: item.value.title,
    });
  }
  return records;
}

function reviewRecords(partition: number, position: bigint, reviews: readonly IndexedReview[]) {
  const records: SecondScopeDiscoveryRecord[] = [];
  for (const review of reviews) {
    const key = metadataKey('content', 'review', review.id);
    if (partitionOf(key.route) !== partition) throw new TypeError('Review source returned a foreign partition key');
    if (
      !Object.prototype.propertyIsEnumerable.call(review, 'sourceVersion') ||
      typeof review.sourceVersion !== 'string' ||
      !review.sourceVersion ||
      !review.sourceVersion.isWellFormed()
    )
      throw new TypeError('Review source version is invalid');
    const excerpt = review.excerpt ?? '';
    records.push({
      key,
      revision: position,
      sourceVersion: review.sourceVersion,
      names: review.title === null ? [] : [review.title],
      descriptions: [excerpt],
      nameSort: review.title,
    });
  }
  return records;
}

function realmRecords(partition: number, position: bigint, realms: readonly IndexedRealm[]) {
  return realms.map((realm): SecondScopeDiscoveryRecord => {
    const key = metadataKey('content', 'realm', realm.id);
    if (partitionOf(key.route) !== partition) throw new TypeError('Realm source returned a foreign partition key');
    return {
      key,
      revision: position,
      sourceVersion: realm.revision,
      names: [realm.name],
      descriptions: [realm.description],
      nameSort: realm.name,
    };
  });
}

function createCollectionPopulationProducer(
  adapter: ReturnType<typeof createNativeCollectionDiscoveryAdapter>,
): DiscoveryMetadataProducer {
  const readEmpty = adapter.source.readEmpty?.bind(adapter.source);
  const readEmptyFirstPages = adapter.source.readEmptyFirstPages?.bind(adapter.source);
  return {
    kind: 'collection',
    owner: 'commerce',
    pageCapabilityWitness: 'none',
    ...(readEmptyFirstPages && {
      async readEmptyFirstPages(partitions: readonly number[]) {
        const stamps = await readEmptyFirstPages(partitions);
        return new Map(
          stamps.map(({ partition, epoch, position }) => [partition, { epoch, position: BigInt(position) }]),
        );
      },
    }),
    ...(readEmpty && {
      async readEmptyStamps(partitions: readonly number[]) {
        const snapshots = await readEmpty(partitions);
        return new Map(
          snapshots.map((snapshot) => {
            if (snapshot.status !== 'available')
              throw new CollectionDiscoveryReadinessError('unavailable', snapshot.reason);
            const { partition, epoch, position } = snapshot.stamp;
            return [partition, { epoch, position: BigInt(position) }] as const;
          }),
        );
      },
    }),
    async readiness() {
      return adapter.status === 'ready' ? 'ready' : adapter.status;
    },
    async page(partition, after, continuation, limit) {
      if (continuation !== null) throw new TypeError('Collection discovery does not use an opaque continuation');
      const page = await adapter.source.page(partition, after, limit);
      if (page.status !== 'available') throw new CollectionDiscoveryReadinessError('unavailable', page.reason);
      return {
        position: BigInt(page.stamp.position),
        epoch: page.stamp.epoch,
        next: page.next,
        continuation: null,
        keys: page.items.map((item) => ({ owner: 'commerce', kind: 'collection', ...item.key })),
        records: collectionRecords(page.items),
      };
    },
    async read(partition, ids) {
      const keys = requestedKeys('commerce', 'collection', partition, ids);
      const snapshot = await adapter.source.read(
        partition,
        keys.map(({ route, id }) => ({ route, id })),
      );
      if (snapshot.status !== 'available') throw new CollectionDiscoveryReadinessError('unavailable', snapshot.reason);
      return {
        position: BigInt(snapshot.stamp.position),
        epoch: snapshot.stamp.epoch,
        keys,
        records: collectionRecords(snapshot.items),
      };
    },
    async position(partition) {
      const snapshot = await adapter.source.read(partition, []);
      if (snapshot.status !== 'available') throw new CollectionDiscoveryReadinessError('unavailable', snapshot.reason);
      return BigInt(snapshot.stamp.position);
    },
  };
}

/** Access and command unavailability set these names; composition does not import the private Access file. */
function isAccessOrCommandUnavailable(error: unknown): boolean {
  return (
    error instanceof Error && (error.name === 'AccessUnavailableError' || error.name === 'CommandUnavailableError')
  );
}

function createReviewPopulationProducer(
  source: ReviewDiscoverySource | undefined,
  native: boolean,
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
        keys: page.reviews.map((review) => metadataKey('content', 'review', review.id)),
        records: reviewRecords(partition, page.position, page.reviews),
      };
    },
    async read(partition, ids) {
      const keys = requestedKeys('content', 'review', partition, ids);
      const snapshot = await read(partition, ids);
      return {
        position: snapshot.position,
        keys,
        records: reviewRecords(partition, snapshot.position, snapshot.reviews),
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

function createRealmPopulationProducer(adapter: RealmDiscoveryAdapter): DiscoveryMetadataProducer {
  const readEmptyPositions = adapter.source.readEmptyPositions;
  const readEmptyFirstPages = adapter.source.readEmptyFirstPages;
  return {
    kind: 'realm',
    owner: 'content',
    ...(readEmptyPositions && { readEmptyPositions }),
    ...(readEmptyFirstPages && {
      async readEmptyFirstPages(partitions: readonly number[]) {
        const positions = await readEmptyFirstPages(partitions);
        return new Map([...positions].map(([partition, position]) => [partition, { position }]));
      },
    }),
    async readiness() {
      return adapter.source.dependencies();
    },
    async page(partition, after, continuation, limit) {
      if (continuation !== null) throw new TypeError('Realm discovery does not use an opaque continuation');
      const page = await adapter.source.page(partition, after, limit);
      return {
        position: page.position,
        next: page.next,
        continuation: null,
        keys: page.realms.map((realm) => metadataKey('content', 'realm', realm.id)),
        records: realmRecords(partition, page.position, page.realms),
      };
    },
    async read(partition, ids) {
      const keys = requestedKeys('content', 'realm', partition, ids);
      const snapshot = await adapter.source.read(partition, ids);
      return {
        position: snapshot.position,
        keys,
        records: realmRecords(partition, snapshot.position, snapshot.realms),
      };
    },
    async position(partition) {
      return (await adapter.source.read(partition, [])).position;
    },
  };
}

/** Bind the delivered Commerce and Content leaves to the canonical current-reader slots. */
export type DiscoveryOwnerCompositionInput = Readonly<{
  readResources?: import('../resource/reader.ts').ResourceReader;
  pool: Pool;
  routeKey: Uint8Array;
  access: Access;
  clock: KernelClock;
  collectionSource: CollectionDiscoverySource;
  reviewSource?: ReviewDiscoverySource;
  nativeReviewSource?: NativeReviewDiscoverySource;
  realm: RealmDiscoveryAdapter;
}>;

export function createDiscoveryOwnerAdapters(config: DiscoveryOwnerCompositionInput): DiscoveryOwnerAdapters {
  const collection = createNativeCollectionDiscoveryAdapter(
    {
      pool: config.pool,
      access: config.access,
      routeKey: config.routeKey,
      source: config.collectionSource,
      ...(config.readResources ? { readResources: config.readResources } : {}),
      clock: config.clock,
    },
    DISCOVERY_OWNER_METADATA.collection,
  );
  const reviewSource = config.reviewSource ?? config.nativeReviewSource;
  const review = createReviewDiscoveryAdapter(reviewSource);
  const realm = config.realm;
  const ownerContext = (context: DiscoveryReadContext) => ({ deadline: context.deadline });
  const reviewSlot = review
    ? {
        readiness: 'ready' as const,
        adapter: {
          owner: 'content' as const,
          kind: 'review' as const,
          metadata: DISCOVERY_OWNER_METADATA.review,
          readCurrent: review.readCurrent,
        },
      }
    : { readiness: 'unavailable' as const };
  const realmSlot = {
    readiness: 'ready' as const,
    adapter: {
      owner: 'content' as const,
      kind: 'realm' as const,
      metadata: DISCOVERY_OWNER_METADATA.realm,
      async readCurrent(
        ids: readonly string[],
        context: DiscoveryReadContext,
      ): Promise<ReadonlyMap<string, DiscoveryOwnerMetadataSummary<'realm'>>> {
        if (!Array.isArray(ids) || ids.length > 200) throw new RangeError('Realm current read exceeds 200 identities');
        const before = await realm.source.dependencies();
        if (before.state !== 'ready')
          throw new DiscoveryProducerCoverageError({
            missingKinds: [],
            unsupportedKinds: ['realm'],
            duplicateKinds: [],
          });
        const summaries = new Map<string, RealmDiscoverySummary>();
        for (let offset = 0; offset < ids.length; offset += 100) {
          const batch = await realm.hydrate(ids.slice(offset, offset + 100), ownerContext(context));
          for (const [id, summary] of batch) summaries.set(id, summary);
        }
        const partitions = new Map<number, string[]>();
        for (const id of ids) {
          const route = routeOf(id);
          if (route === null) throw new TypeError('Invalid Realm discovery identity');
          const partition = partitionOf(route);
          const group = partitions.get(partition) ?? [];
          group.push(id);
          partitions.set(partition, group);
        }
        const current = new Map<string, DiscoveryOwnerMetadataSummary<'realm'>>();
        for (const [partition, group] of partitions) {
          for (let offset = 0; offset < group.length; offset += 100) {
            const batch = group.slice(offset, offset + 100);
            const snapshot = await realm.source.read(partition, batch);
            for (const native of snapshot.realms) {
              const summary = summaries.get(native.id);
              if (
                !summary ||
                summary.address !== native.address ||
                summary.title !== native.title ||
                summary.name !== native.name ||
                summary.description !== native.description
              )
                throw new TypeError('Current Realm discovery presentation changed');
              current.set(native.id, {
                id: native.id,
                title: summary.title,
                summary: summary.description || null,
                revision: native.revision,
                sourcePosition: snapshot.position.toString(),
                address: summary.address,
              });
            }
          }
        }
        if (!isDeepStrictEqual(before, await realm.source.dependencies()))
          throw new DiscoveryProducerCoverageError({
            missingKinds: [],
            unsupportedKinds: ['realm'],
            duplicateKinds: [],
          });
        return current;
      },
    },
  };
  const template = createTemplateDiscovery(config.pool, templatesEnabled);
  const metadataProducers: Readonly<Record<DiscoveryMetadataKind, DiscoveryMetadataProducer>> = Object.freeze({
    template: template.producer,
    collection: createCollectionPopulationProducer(collection),
    review: createReviewPopulationProducer(
      reviewSource,
      config.reviewSource === undefined && reviewSource !== undefined,
    ),
    realm: createRealmPopulationProducer(realm),
  });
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
  return Object.freeze({
    collection: collection.registration,
    review: reviewSlot,
    realm: realmSlot,
    template: { readiness: 'ready' as const, adapter: template.adapter },
    metadataProducers,
  });
}
