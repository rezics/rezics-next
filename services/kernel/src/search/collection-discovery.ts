import { createHash } from 'node:crypto';
import {
  type CollectionDiscoverySource,
  type CollectionDiscoveryKey,
  type CollectionDiscoverySnapshot,
  type CollectionDiscoveryPage,
  type CollectionDiscoveryItem,
  type CollectionDiscoveryIndexableValue,
  type CollectionDiscoveryQuery,
  type CollectionDiscoveryOperands,
  type CollectionDiscoveryPosition,
} from '../library/collection-discovery-source.ts';
import type { PublicCollectionDiscoverySummary } from '../library/contract/index.ts';
import type {
  PublicCollectionDiscoveryDependencies,
  PublicCollectionDiscoveryContext,
  PublicCollectionDiscoveryResult,
  PublicCollectionDiscoveryOperand,
} from '../library/collection-discovery-summaries.ts';
import { readCollectionDiscoverySelection, readPublicCollectionDiscoverySummaries } from './native-bindings.ts';
import { PARTITIONS, partitionOf, routeOf } from '../route/route.ts';
import type { DiscoveryOwnerAdapter, DiscoveryOwnerMetadataSummary, DiscoveryReadContext } from './discovery.ts';

export const COLLECTION_DISCOVERY_BATCH_SIZE = 100;
export type CollectionDiscoveryPageKey = CollectionDiscoveryKey;
export type PublicCollectionDiscoverySource = CollectionDiscoverySource;
export type { PublicCollectionDiscoveryContext, PublicCollectionDiscoveryResult, PublicCollectionDiscoverySummary };

/** Search consumes only current native eligibility operands. Withheld identities never match a filter. */
export function collectionDiscoveryOperandMatches(
  operand: PublicCollectionDiscoveryOperand,
  query: CollectionDiscoveryQuery,
): boolean {
  return (
    (query.presentationKind === undefined || operand.eligible.presentationKind === true) &&
    (query.curatorAccountId === undefined || operand.eligible.curator === true) &&
    (query.subjectId === undefined || operand.eligible.subject === true)
  );
}

/** Popularity is descending and recency is newest first with nulls last; both use full identity ties. */
export function compareCollectionDiscoveryOperands(
  left: Readonly<{ key: CollectionDiscoveryKey; operand: PublicCollectionDiscoveryOperand }>,
  right: Readonly<{ key: CollectionDiscoveryKey; operand: PublicCollectionDiscoveryOperand }>,
  order: 'identity' | 'popularity' | 'recency',
): number {
  if (order === 'popularity') {
    const leftCount = BigInt(left.operand.popularity!.followers);
    const rightCount = BigInt(right.operand.popularity!.followers);
    if (leftCount !== rightCount) return leftCount > rightCount ? -1 : 1;
  } else if (order === 'recency') {
    const leftTime = left.operand.recency[0];
    const rightTime = right.operand.recency[0];
    if (leftTime === null && rightTime !== null) return 1;
    if (leftTime !== null && rightTime === null) return -1;
    if (leftTime !== null && rightTime !== null) {
      const leftMicros = BigInt(leftTime);
      const rightMicros = BigInt(rightTime);
      if (leftMicros !== rightMicros) return leftMicros > rightMicros ? -1 : 1;
    }
  }
  return compare(left.key, right.key);
}

export type CollectionDiscoverySummaryReader = (
  ids: readonly string[],
  context: PublicCollectionDiscoveryContext,
  query?: CollectionDiscoveryQuery,
) => Promise<PublicCollectionDiscoveryResult>;
export type CollectionDiscoveryProducer =
  | Readonly<{
      status: 'ready';
      source: CollectionDiscoverySource;
      readSummaries: CollectionDiscoverySummaryReader;
    }>
  | Readonly<{ status: 'preparing' | 'unavailable'; reason?: string }>;

/** The installed registry's map-only current-reader port cannot encode native unavailability. */
export class CollectionDiscoveryReadinessError extends Error {
  readonly status: 'preparing' | 'unavailable';
  readonly reason: string;

  constructor(status: 'preparing' | 'unavailable', reason: string) {
    super(reason);
    this.name = 'CollectionDiscoveryReadinessError';
    this.status = status;
    this.reason = reason;
  }
}

type ReadyCollectionDiscoveryAdapter = Readonly<{
  status: 'ready';
  source: CollectionDiscoverySource;
  hydrate: CollectionDiscoverySummaryReader;
}>;
export type CollectionDiscoveryAdapter =
  | ReadyCollectionDiscoveryAdapter
  | Readonly<{ status: 'preparing' | 'unavailable'; reason: string }>;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function partitionKey(partition: number): number {
  if (!Number.isSafeInteger(partition) || partition < 0 || partition >= PARTITIONS)
    throw new RangeError('Invalid Collection discovery partition');
  return partition;
}
function keyOf(id: string): CollectionDiscoveryKey {
  const route = routeOf(id);
  if (route === null) throw new TypeError('Collection discovery requires a canonical full UUID key');
  return { route, id };
}
function keyIn(value: unknown, partition: number): CollectionDiscoveryKey {
  if (!record(value) || typeof value.id !== 'string') throw new TypeError('Invalid Collection discovery full key');
  const key = keyOf(value.id);
  if (key.route !== value.route || partitionOf(key.route) !== partition)
    throw new RangeError('Collection discovery returned a wrong full key');
  return key;
}
function compare(left: CollectionDiscoveryKey, right: CollectionDiscoveryKey): number {
  return left.route - right.route || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
}
function bounded(values: readonly unknown[], maximum = COLLECTION_DISCOVERY_BATCH_SIZE) {
  if (!Array.isArray(values) || values.length > maximum)
    throw new RangeError('Collection discovery batch exceeds its bound');
}
function idsIn(ids: readonly string[], partition: number): string[] {
  bounded(ids);
  for (const id of ids) keyIn(keyOf(id), partition);
  return [...new Set(ids)];
}
function integer(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
function nullableText(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function item(value: unknown, partition: number): CollectionDiscoveryItem {
  if (!record(value)) throw new TypeError('Invalid native Collection discovery item');
  const key = keyIn(value.key, partition);
  if (value.status === 'withdrawn') return { key, status: 'withdrawn' };
  if (value.status === 'unavailable' && value.reason === 'selected_publication_witness_unavailable')
    return { key, status: 'unavailable', reason: value.reason };
  const row = value.value;
  if (
    value.status !== 'indexable' ||
    !record(row) ||
    row.kind !== 'collection' ||
    compare(key, keyIn(row.key, partition)) !== 0 ||
    !integer(row.revision) ||
    typeof row.title !== 'string' ||
    !nullableText(row.description) ||
    !nullableText(row.presentationKind) ||
    !nullableText(row.coverMediaId)
  )
    throw new TypeError('Invalid native Collection discovery value');
  const common = {
    kind: 'collection' as const,
    key,
    revision: row.revision,
    title: row.title,
    description: row.description,
    presentationKind: row.presentationKind,
    coverMediaId: row.coverMediaId,
    operands: row.operands as CollectionDiscoveryOperands,
  };
  if (row.membershipKind === 'curated' && row.output === null)
    return { key, status: 'indexable', value: { ...common, membershipKind: 'curated', output: null } };
  if (
    row.membershipKind !== 'dynamic' ||
    !record(row.output) ||
    row.output.route !== key.route ||
    row.output.collectionId !== key.id ||
    typeof row.output.generation !== 'string' ||
    !row.output.generation
  )
    throw new TypeError('Invalid native Collection publication witness');
  return {
    key,
    status: 'indexable',
    value: {
      ...common,
      membershipKind: 'dynamic',
      output: { route: key.route, collectionId: key.id, generation: row.output.generation },
    },
  };
}
function snapshot(value: CollectionDiscoverySnapshot, partition: number): CollectionDiscoverySnapshot {
  if (value.status === 'unavailable') {
    if (value.reason !== 'native_partition_unavailable' && value.reason !== 'follow_count_unavailable')
      throw new TypeError('Invalid native Collection source status');
    return { status: 'unavailable', reason: value.reason };
  }
  if (
    value.status !== 'available' ||
    !record(value.stamp) ||
    value.stamp.partition !== partition ||
    !integer(value.stamp.epoch) ||
    typeof value.stamp.position !== 'string' ||
    !value.stamp.position ||
    !Array.isArray(value.items)
  )
    throw new TypeError('Invalid native Collection discovery snapshot');
  // Position belongs to the partition log; Collection revision belongs to the Collection.
  const stamp = {
    partition,
    epoch: value.stamp.epoch,
    position: value.stamp.position,
    ...(value.stamp.followCountHealth ? { followCountHealth: value.stamp.followCountHealth } : {}),
  };
  bounded(value.items);
  const items = value.items.map((value) => item(value, partition));
  for (let index = 1; index < items.length; index++)
    if (compare(items[index - 1]!.key, items[index]!.key) >= 0)
      throw new TypeError('Collection discovery keys are not in strict native order');
  return { status: 'available', stamp, items };
}
function settledSnapshot(
  value: CollectionDiscoverySnapshot,
  partition: number,
  keys: readonly CollectionDiscoveryKey[],
): CollectionDiscoverySnapshot {
  const result = snapshot(value, partition);
  if (
    result.status === 'available' &&
    (result.items.length !== keys.length || result.items.some((item, i) => compare(item.key, keys[i]!) !== 0))
  )
    throw new TypeError('Collection discovery read did not settle every requested full key');
  return result;
}
function page(
  value: CollectionDiscoveryPage,
  partition: number,
  after: CollectionDiscoveryKey | null,
  limit: number,
): CollectionDiscoveryPage {
  const current = snapshot(value, partition);
  if (current.status === 'unavailable') {
    if (value.next !== null) throw new TypeError('Unavailable Collection page has a frontier');
    return { ...current, next: null };
  }
  if (current.items.length > limit) throw new RangeError('Collection discovery exceeded its raw page bound');
  for (const { key } of current.items)
    if (after && compare(key, after) <= 0) throw new RangeError('Collection discovery frontier did not advance');
  const next = value.next === null ? null : keyIn(value.next, partition);
  const last = current.items.at(-1)?.key;
  // A native page is complete over RAW keys, including unavailable publication witnesses.
  if (current.items.length === limit ? !next || !last || compare(next, last) !== 0 : next !== null)
    throw new TypeError('Collection discovery frontier does not match its raw page');
  return { ...current, next };
}
function summaries(value: PublicCollectionDiscoveryResult, ids: readonly string[]): PublicCollectionDiscoveryResult {
  if (value.state === 'unavailable') {
    if (!['native_authority', 'changed', 'access', 'partition', 'deadline', 'follow_count'].includes(value.reason))
      throw new TypeError('Invalid current Collection disclosure status');
    return { state: 'unavailable', reason: value.reason };
  }
  if (value.state !== 'ready' || !Array.isArray(value.summaries))
    throw new TypeError('Invalid current Collection summaries');
  const byId = new Map<string, PublicCollectionDiscoverySummary>();
  for (const card of value.summaries) {
    if (
      !ids.includes(card.id) ||
      byId.has(card.id) ||
      card.kind !== 'collection' ||
      card.visibility !== 'public' ||
      card.destination !== `/collections/${card.id}` ||
      !integer(card.revision) ||
      typeof card.title !== 'string' ||
      !nullableText(card.description)
    )
      throw new TypeError('Invalid current public Collection summary');
    const common = {
      kind: 'collection' as const,
      visibility: 'public' as const,
      id: card.id,
      destination: card.destination,
      title: card.title,
      description: card.description,
      revision: card.revision,
      sourceGeneration: card.sourceGeneration,
      presentationKind: card.presentationKind,
      presentationKindSource: card.presentationKindSource,
      cover: card.cover,
      coverSource: card.coverSource,
      curator: card.curator,
      preview: card.preview,
    };
    if (card.membershipKind === 'curated') {
      if (
        (card.memberCount !== null && !integer(card.memberCount)) ||
        !integer(card.orderEpoch) ||
        !Number.isFinite(Date.parse(card.createdAt)) ||
        !Number.isFinite(Date.parse(card.updatedAt))
      )
        throw new TypeError('Invalid current curated Collection summary');
      byId.set(card.id, {
        ...common,
        membershipKind: 'curated',
        type: card.type,
        subjectOwner: card.subjectOwner,
        capabilities: card.capabilities,
        memberCount: card.memberCount,
        orderEpoch: card.orderEpoch,
        createdAt: card.createdAt,
        updatedAt: card.updatedAt,
      });
    } else if (
      card.membershipKind === 'dynamic' &&
      typeof card.outputGeneration === 'string' &&
      card.outputGeneration
    ) {
      byId.set(card.id, { ...common, membershipKind: 'dynamic', outputGeneration: card.outputGeneration });
    } else throw new TypeError('Invalid current dynamic Collection summary');
  }
  const summaries = ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
  return {
    state: 'ready',
    summaries,
    operands: value.operands,
    queryObservation: value.queryObservation,
  };
}

/** Validation boundary over the installed Commerce contracts, also usable by owner contract tests. */
export function createCollectionDiscoveryAdapter(
  producer: CollectionDiscoveryProducer | null | undefined,
): CollectionDiscoveryAdapter {
  if (!producer) return { status: 'unavailable', reason: 'commerce_collection_discovery_producer_not_installed' };
  if (producer.status !== 'ready')
    return { status: producer.status, reason: producer.reason ?? `commerce_collection_discovery_${producer.status}` };
  if (!producer.source?.read || !producer.source.page || !producer.source.count || !producer.readSummaries)
    return { status: 'preparing', reason: 'commerce_collection_discovery_contract_incomplete' };
  const readEmpty = producer.source.readEmpty?.bind(producer.source);
  const readEmptyFirstPages = producer.source.readEmptyFirstPages?.bind(producer.source);
  return {
    status: 'ready',
    source: {
      ...(readEmptyFirstPages && {
        async readEmptyFirstPages(partitions: readonly number[]) {
          bounded(partitions);
          const homes = partitions.map(partitionKey);
          const remaining = new Set(homes);
          const stamps = await readEmptyFirstPages(homes);
          return stamps.map(({ partition, epoch, position }) => {
            if (
              !remaining.delete(partition) ||
              !integer(epoch) ||
              typeof position !== 'string' ||
              !/^\d+$/.test(position)
            )
              throw new TypeError('Invalid empty Collection first page');
            return { partition, epoch, position };
          });
        },
      }),
      ...(readEmpty && {
        async readEmpty(partitions: readonly number[]) {
          bounded(partitions);
          const homes = partitions.map(partitionKey);
          const values = await readEmpty(homes);
          if (values.length !== homes.length) throw new TypeError('Collection discovery returned incomplete homes');
          return values.map((value, i) => {
            const result = snapshot(value, homes[i]!);
            if (result.status === 'available' && result.items.length)
              throw new TypeError('Collection discovery returned unrequested keys');
            return result;
          });
        },
      }),
      async read(partitionValue, values, query, context) {
        const partition = partitionKey(partitionValue);
        bounded(values);
        const keys = [
          ...new Map(
            values.map((value) => {
              const key = keyIn(value, partition);
              return [key.id, key] as const;
            }),
          ).values(),
        ].sort(compare);
        return settledSnapshot(await producer.source.read(partition, keys, query, context), partition, keys);
      },
      async count(partitionValue) {
        const result = await producer.source.count(partitionKey(partitionValue));
        if (result.status !== 'unavailable' || result.reason !== 'native_collection_population_evidence_unavailable')
          throw new TypeError('Collection discovery has no native census authority');
        return { status: 'unavailable', reason: result.reason };
      },
      async page(partitionValue, afterValue, limit, query, context) {
        const partition = partitionKey(partitionValue);
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > COLLECTION_DISCOVERY_BATCH_SIZE)
          throw new RangeError('Collection discovery page limit is outside its bound');
        const after = afterValue === null ? null : keyIn(afterValue, partition);
        return page(await producer.source.page(partition, after, limit, query, context), partition, after, limit);
      },
    },
    async hydrate(ids, context, query) {
      const requested = idsIn(ids, partitionKey(context.partition));
      return summaries(await producer.readSummaries(requested, context, query), requested);
    },
  };
}

export type NativeCollectionDiscoveryAdapter = ReadyCollectionDiscoveryAdapter &
  Readonly<{
    /** Current metadata port for createNativeDiscoveryRegistry's ownerAdapters.collection. */
    registration: Readonly<{ readiness: 'ready'; adapter: DiscoveryOwnerAdapter<'collection', 'commerce'> }>;
  }>;

function sameSource(left: CollectionDiscoveryPosition, right: CollectionDiscoveryPosition) {
  return (
    left.partition === right.partition &&
    left.epoch === right.epoch &&
    left.position === right.position &&
    JSON.stringify(left.followCountHealth ?? null) === JSON.stringify(right.followCountHealth ?? null)
  );
}

/** Connect the native source and current disclosure reader; this is not generation readiness. */
export function createNativeCollectionDiscoveryAdapter(
  dependencies: PublicCollectionDiscoveryDependencies & Readonly<{ source: CollectionDiscoverySource }>,
  metadata: DiscoveryOwnerAdapter<'collection', 'commerce'>['metadata'],
): NativeCollectionDiscoveryAdapter {
  const leaf = createCollectionDiscoveryAdapter({
    status: 'ready',
    source: dependencies.source,
    readSummaries: (ids, context, query) => readPublicCollectionDiscoverySummaries(dependencies, ids, context, query),
  });
  if (leaf.status !== 'ready') throw new CollectionDiscoveryReadinessError(leaf.status, leaf.reason);
  return {
    ...leaf,
    registration: {
      readiness: 'ready',
      adapter: {
        owner: 'commerce',
        kind: 'collection',
        metadata,
        async readCurrent(ids, context: DiscoveryReadContext) {
          bounded(ids, 200);
          const unique = [...new Set(ids)];
          const keys = unique.map(keyOf);
          const current = new Map<string, DiscoveryOwnerMetadataSummary<'collection'>>();
          const query = context.collectionQuery ?? {};
          const stamps = new Map<number, CollectionDiscoveryPosition>();
          const readSources = async (groups: ReadonlyMap<number, readonly CollectionDiscoveryKey[]>) => {
            const deadline = { deadline: context.deadline };
            // Query-specific membership and popularity retain their original owner observations.
            const shared =
              groups.size > 1 && query.subjectId === undefined && !query.popularity
                ? await dependencies.source.readSelection?.(groups, deadline)
                : undefined;
            if (shared && shared.size !== groups.size)
              throw new TypeError('Collection discovery returned incomplete homes');
            const sourceRows = new Map<string, CollectionDiscoveryIndexableValue>();
            for (const [partition, batch] of groups) {
              const source = shared
                ? settledSnapshot(shared.get(partition)!, partition, [...batch].sort(compare))
                : await leaf.source.read(partition, batch, query, deadline);
              if (source.status !== 'available')
                throw new CollectionDiscoveryReadinessError('unavailable', source.reason);
              const prior = stamps.get(partition);
              if (prior && !sameSource(prior, source.stamp))
                throw new CollectionDiscoveryReadinessError('unavailable', 'current_source_changed');
              stamps.set(partition, source.stamp);
              for (const item of source.items) if (item.status === 'indexable') sourceRows.set(item.key.id, item.value);
            }
            return sourceRows;
          };
          for (let offset = 0; offset < keys.length; offset += COLLECTION_DISCOVERY_BATCH_SIZE) {
            const page = keys.slice(offset, offset + COLLECTION_DISCOVERY_BATCH_SIZE);
            const byPartition = Map.groupBy(page, (key) => partitionOf(key.route));
            const sourceRows = await readSources(byPartition);
            const groups = new Map(
              [...byPartition].map(([partition, batch]) => [partition, batch.map((key) => key.id)]),
            );
            // Library owns topology, current Access decisions and both fresh observations.
            const selected = await readCollectionDiscoverySelection(
              { ...dependencies, access: context.access },
              groups,
              {
                actor: context.actor,
                deadline: context.deadline,
                ...(context.languages ? { languages: context.languages } : {}),
              },
              query,
            );
            if (selected.state !== 'ready') throw new CollectionDiscoveryReadinessError('unavailable', selected.reason);
            for (const [partition, batch] of groups) {
              const source = stamps.get(partition)!;
              const result = summaries(selected.groups.get(partition)!, batch);
              if (result.state === 'unavailable')
                throw new CollectionDiscoveryReadinessError('unavailable', result.reason);
              const operands = new Map(result.operands.map((operand) => [operand.id, operand]));
              for (const card of result.summaries) {
                const row = sourceRows.get(card.id);
                const nativeOperand = operands.get(card.id);
                if (
                  !row ||
                  row.revision !== card.revision ||
                  row.membershipKind !== card.membershipKind ||
                  (card.membershipKind === 'dynamic' &&
                    (row.membershipKind !== 'dynamic' || row.output.generation !== card.outputGeneration)) ||
                  !nativeOperand ||
                  JSON.stringify(row.operands.presentationKind) !== JSON.stringify(nativeOperand.presentationKind) ||
                  JSON.stringify(row.operands.recency) !== JSON.stringify(nativeOperand.recency) ||
                  (query.subjectId !== undefined &&
                    nativeOperand.subjectMembership?.state === 'available' &&
                    (row.operands.subjectMembership?.subjectId !== nativeOperand.subjectMembership.subjectId ||
                      row.operands.subjectMembership.matches !== nativeOperand.subjectMembership.matches)) ||
                  (query.popularity === true &&
                    (!row.operands.popularity ||
                      !nativeOperand.popularity ||
                      row.operands.popularity.followers !== nativeOperand.popularity.followers))
                )
                  throw new CollectionDiscoveryReadinessError('unavailable', 'current_source_changed');
                if (!collectionDiscoveryOperandMatches(nativeOperand, query)) continue;
                current.set(card.id, {
                  id: card.id,
                  title: card.title,
                  summary: card.description,
                  revision: String(card.revision),
                  sourcePosition: source.position,
                  queryObservation: createHash('sha256')
                    .update(
                      JSON.stringify({
                        source,
                        summary: result.queryObservation,
                        operand: nativeOperand,
                      }),
                    )
                    .digest('hex'),
                  card,
                  operands: nativeOperand,
                });
              }
            }
          }
          // Fresh stamps after every disclosure, including homes whose entire selection was withheld.
          const homes = [...stamps.keys()];
          for (let offset = 0; offset < homes.length; offset += COLLECTION_DISCOVERY_BATCH_SIZE) {
            const batch = homes.slice(offset, offset + COLLECTION_DISCOVERY_BATCH_SIZE);
            await readSources(new Map(batch.map((partition) => [partition, []])));
          }
          return new Map(unique.flatMap((id) => (current.has(id) ? [[id, current.get(id)!]] : [])));
        },
      },
    },
  };
}
