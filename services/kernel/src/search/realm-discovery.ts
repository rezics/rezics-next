import type {
  IndexedRealm,
  RealmDiscoveryKey as NativeRealmDiscoveryKey,
  RealmDiscoverySource as NativeRealmDiscoverySource,
  RealmDiscoverySummary,
  RealmDiscoveryTupleWitness,
  RealmDiscoveryTupleWitnessInput,
} from '../community/index.ts';
import type { RealmDiscoveryDependencyReadiness } from '../community/index.ts';
import { PARTITIONS, partitionOf, routeOf } from '../route/route.ts';
import { DISCOVERY_DOCUMENT_FORMAT } from './discovery.ts';

export const REALM_DISCOVERY_KIND = 'realm';
const MAX_BATCH = 100;
const MAX_NATIVE_POSITION = 9_223_372_036_854_775_807n;

export type RealmDiscoveryKey = Readonly<{
  owner: 'content';
  kind: typeof REALM_DISCOVERY_KIND;
  route: number;
  id: string;
}>;
export type RealmDiscoverySnapshot = Readonly<{
  partition: number;
  position: bigint;
  realms: readonly IndexedRealm[];
}>;
export type RealmDiscoveryPage = RealmDiscoverySnapshot & Readonly<{ next: NativeRealmDiscoveryKey | null }>;
export type RealmDiscoveryDocument = Readonly<{
  document_format: typeof DISCOVERY_DOCUMENT_FORMAT;
  identity: string;
  owner: 'content';
  kind: typeof REALM_DISCOVERY_KIND;
  id: string;
  route: number;
  partition: number;
  source_position: string;
  revision: string;
  names: readonly string[];
  descriptions: readonly string[];
  name_sort: string;
}>;
export type RealmDiscoveryAction =
  | Readonly<{ op: 'index'; id: string; version: bigint; document: RealmDiscoveryDocument }>
  | Readonly<{ op: 'delete'; id: string; version: bigint }>;
export type RealmDiscoveryHydration = (
  ids: readonly string[],
  context: Readonly<{ deadline: number }>,
) => Promise<ReadonlyMap<string, RealmDiscoverySummary>>;
export type PreparedRealmDiscoveryPage = Readonly<{
  partition: number;
  /** Position that owns the keyset frontier. */
  position: bigint;
  /** Current observation position used by every returned index/delete action. */
  observedPosition: bigint;
  next: NativeRealmDiscoveryKey | null;
  actions: readonly RealmDiscoveryAction[];
}>;

export type RealmDiscoveryAdapter = Readonly<{
  owner: 'content';
  kind: typeof REALM_DISCOVERY_KIND;
  source: Readonly<{
    dependencies(): Promise<RealmDiscoveryDependencyReadiness>;
    tupleWitnesses?(
      partition: number,
      ids: readonly string[],
    ): Promise<ReadonlyMap<string, RealmDiscoveryTupleWitness>>;
    registerTupleProducer?(input: Readonly<{ generation: string; cut: string; complete: true }>): Promise<void>;
    publishTupleWitness?(input: RealmDiscoveryTupleWitnessInput): Promise<RealmDiscoveryTupleWitness>;
    read(partition: number, ids: readonly string[]): Promise<RealmDiscoverySnapshot>;
    readEmptyPositions?: NonNullable<NativeRealmDiscoverySource['readEmptyPositions']>;
    readEmptyFirstPages?: NonNullable<NativeRealmDiscoverySource['readEmptyFirstPages']>;
    count(partition: number): Promise<Readonly<{ partition: number; position: bigint; count: number }>>;
    page(partition: number, after: NativeRealmDiscoveryKey | null, limit: number): Promise<RealmDiscoveryPage>;
  }>;
  hydrate(
    ids: readonly string[],
    context: Readonly<{ deadline: number }>,
  ): Promise<ReadonlyMap<string, RealmDiscoverySummary>>;
  project(snapshot: RealmDiscoverySnapshot, keys: readonly NativeRealmDiscoveryKey[]): readonly RealmDiscoveryAction[];
  preparePage(
    partition: number,
    after: NativeRealmDiscoveryKey | null,
    limit: number,
  ): Promise<PreparedRealmDiscoveryPage>;
}>;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function assertPartition(partition: number): void {
  if (!Number.isInteger(partition) || partition < 0 || partition >= PARTITIONS)
    throw new RangeError('Realm discovery requires a native partition');
}

function assertPosition(position: unknown): asserts position is bigint {
  if (typeof position !== 'bigint' || position < 0n || position > MAX_NATIVE_POSITION)
    throw new TypeError('Realm discovery requires an exact native position');
}

function key(value: unknown, partition: number): NativeRealmDiscoveryKey {
  if (!record(value) || !exactKeys(value, ['route', 'id']) || typeof value.id !== 'string')
    throw new TypeError('Invalid Realm discovery key');
  const route = routeOf(value.id);
  if (route === null || route !== value.route || partitionOf(route) !== partition)
    throw new TypeError('Realm discovery key does not belong to its native partition');
  return { route, id: value.id };
}

function searchKey(value: NativeRealmDiscoveryKey, partition: number): RealmDiscoveryKey {
  const native = key(value, partition);
  return { owner: 'content', kind: REALM_DISCOVERY_KIND, ...native };
}

function compare(left: NativeRealmDiscoveryKey, right: NativeRealmDiscoveryKey): number {
  return left.route === right.route ? (left.id < right.id ? -1 : left.id > right.id ? 1 : 0) : left.route - right.route;
}

function indexedRealm(value: unknown, partition: number): IndexedRealm {
  if (
    !record(value) ||
    !exactKeys(value, ['id', 'address', 'title', 'name', 'description', 'revision']) ||
    typeof value.id !== 'string' ||
    (value.address !== null && typeof value.address !== 'string') ||
    typeof value.title !== 'string' ||
    typeof value.name !== 'string' ||
    typeof value.description !== 'string' ||
    typeof value.revision !== 'string'
  )
    throw new TypeError('Invalid Realm discovery projection');
  key({ route: routeOf(value.id), id: value.id }, partition);
  if (routeOf(value.revision) === null) throw new TypeError('Invalid Realm discovery revision');
  return {
    id: value.id,
    address: value.address,
    title: value.title,
    name: value.name,
    description: value.description,
    revision: value.revision,
  };
}

function snapshot(value: unknown, partition: number, requested?: ReadonlySet<string>): RealmDiscoverySnapshot {
  assertPartition(partition);
  if (
    !record(value) ||
    !exactKeys(value, ['partition', 'position', 'realms']) ||
    value.partition !== partition ||
    !Array.isArray(value.realms)
  )
    throw new TypeError('Invalid Realm discovery snapshot');
  assertPosition(value.position);
  if (value.realms.length > MAX_BATCH) throw new RangeError('Realm discovery snapshot exceeds its batch limit');
  const realms = value.realms.map((row) => indexedRealm(row, partition));
  const seen = new Set<string>();
  for (const realm of realms) {
    if ((requested && !requested.has(realm.id)) || seen.has(realm.id))
      throw new TypeError('Realm discovery returned an unrequested or duplicate key');
    seen.add(realm.id);
  }
  return { partition, position: value.position, realms };
}

function validatePage(
  value: unknown,
  partition: number,
  after: NativeRealmDiscoveryKey | null,
  limit: number,
): RealmDiscoveryPage {
  assertPartition(partition);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_BATCH)
    throw new RangeError('Realm discovery page limit must be 1..100');
  const frontier = after === null ? null : key(after, partition);
  if (!record(value) || !exactKeys(value, ['partition', 'position', 'realms', 'next']))
    throw new TypeError('Invalid complete Realm discovery page');
  const { next: rawNext, ...rawSnapshot } = value;
  const current = snapshot(rawSnapshot, partition);
  if (current.realms.length > limit) throw new RangeError('Realm discovery page exceeds its requested limit');
  let previous = frontier;
  for (const realm of current.realms) {
    const nextKey = key({ route: routeOf(realm.id), id: realm.id }, partition);
    if (previous !== null && compare(previous, nextKey) >= 0)
      throw new TypeError('Realm discovery page keys must advance in native order');
    previous = nextKey;
  }
  const next = rawNext === null ? null : key(rawNext, partition);
  if (next !== null) {
    if ((frontier !== null && compare(frontier, next) >= 0) || (previous !== null && compare(previous, next) > 0))
      throw new TypeError('Realm discovery frontier does not cover its complete page');
  }
  return { ...current, next };
}

function requestedKeys(values: readonly NativeRealmDiscoveryKey[], partition: number): NativeRealmDiscoveryKey[] {
  if (!Array.isArray(values) || values.length > MAX_BATCH)
    throw new RangeError('Realm discovery accepts at most 100 keys');
  const unique = new Map<string, NativeRealmDiscoveryKey>();
  for (const value of values) {
    const checked = key(value, partition);
    unique.set(checked.id, checked);
  }
  return [...unique.values()];
}

function documentId(id: string): string {
  if (routeOf(id) === null) throw new TypeError('Realm discovery requires a routable Realm identity');
  return `discovery-v1:${encodeURIComponent(REALM_DISCOVERY_KIND)}:${id}`;
}

function projectSnapshot(
  current: RealmDiscoverySnapshot,
  keys: readonly NativeRealmDiscoveryKey[],
): readonly RealmDiscoveryAction[] {
  const checked = requestedKeys(keys, current.partition);
  const requested = new Set(checked.map(({ id }) => id));
  const observed = snapshot(current, current.partition, requested);
  const realms = new Map(observed.realms.map((realm) => [realm.id, realm]));
  return checked.map((native) => {
    const id = documentId(native.id);
    const realm = realms.get(native.id);
    if (!realm) return { op: 'delete', id, version: observed.position } as const;
    const identity = searchKey(native, observed.partition);
    return {
      op: 'index',
      id,
      version: observed.position,
      document: {
        document_format: DISCOVERY_DOCUMENT_FORMAT,
        identity: id,
        owner: identity.owner,
        kind: identity.kind,
        id: identity.id,
        route: identity.route,
        partition: observed.partition,
        source_position: observed.position.toString(),
        revision: realm.revision,
        names: [realm.name],
        descriptions: [realm.description],
        name_sort: realm.name,
      },
    } as const;
  });
}

function validateSummaryMap(
  value: unknown,
  requested: ReadonlySet<string>,
): ReadonlyMap<string, RealmDiscoverySummary> {
  if (!value || typeof (value as ReadonlyMap<string, unknown>).entries !== 'function')
    throw new TypeError('Realm discovery hydration must return a keyed map');
  const summaries = new Map<string, RealmDiscoverySummary>();
  for (const [id, raw] of value as ReadonlyMap<string, unknown>) {
    if (
      !requested.has(id) ||
      !record(raw) ||
      !exactKeys(raw, ['id', 'address', 'title', 'name', 'description', 'avatar'])
    )
      throw new TypeError('Realm discovery returned an unrequested or malformed summary');
    if (
      raw.id !== id ||
      routeOf(id) === null ||
      (raw.address !== null && typeof raw.address !== 'string') ||
      typeof raw.title !== 'string' ||
      typeof raw.name !== 'string' ||
      typeof raw.description !== 'string' ||
      (raw.avatar !== null && !record(raw.avatar))
    )
      throw new TypeError('Realm discovery summary does not match its canonical identity');
    summaries.set(id, raw as unknown as RealmDiscoverySummary);
  }
  return summaries;
}

const nativeSources = new WeakMap<RealmDiscoveryAdapter['source'], NativeRealmDiscoverySource>();

/** Resolve the method behind this exact adapter, including a later source substitution. */
export function realmDependencyReader(source: RealmDiscoveryAdapter['source']) {
  return nativeSources.get(source)?.dependencies;
}

/**
 * Search leaf over Content's complete native candidate source. It validates a whole page before returning its
 * frontier and re-reads page hits at current native position before creating index actions.
 */
export function createRealmDiscoveryAdapter(
  native: NativeRealmDiscoverySource,
  hydrateCurrent: RealmDiscoveryHydration,
): RealmDiscoveryAdapter {
  const readEmptyPositions = native.readEmptyPositions?.bind(native);
  const readEmptyFirstPages = native.readEmptyFirstPages?.bind(native);
  async function observeHomes(
    partitions: readonly number[],
    read: NonNullable<NativeRealmDiscoverySource['readEmptyPositions']>,
    complete: boolean,
  ) {
    if (partitions.length > MAX_BATCH) throw new RangeError('Realm discovery reads at most 100 partitions');
    for (const partition of partitions) assertPartition(partition);
    const requested = new Set(partitions);
    const result = await read(partitions);
    if (complete && result.size !== requested.size) throw new TypeError('Realm discovery omitted a requested home');
    for (const [partition, position] of result) {
      if (!requested.has(partition)) throw new TypeError('Realm discovery returned a foreign home');
      assertPosition(position);
    }
    return result;
  }
  const source = Object.freeze({
    dependencies() {
      return native.dependencies();
    },
    ...(readEmptyPositions && {
      readEmptyPositions: (partitions: readonly number[]) => observeHomes(partitions, readEmptyPositions, true),
    }),
    ...(readEmptyFirstPages && {
      readEmptyFirstPages: (partitions: readonly number[]) => observeHomes(partitions, readEmptyFirstPages, false),
    }),
    ...(native.tupleWitnesses
      ? {
          tupleWitnesses(partition: number, ids: readonly string[]) {
            assertPartition(partition);
            if (!Array.isArray(ids) || ids.length > MAX_BATCH)
              throw new RangeError('Realm discovery accepts at most 100 tuple witness keys');
            const keys = requestedKeys(
              ids.map((id) => ({ route: routeOf(id) ?? -1, id })),
              partition,
            );
            return native.tupleWitnesses!(
              partition,
              keys.map(({ id }) => id),
            );
          },
        }
      : {}),
    ...(native.registerTupleProducer
      ? {
          registerTupleProducer(input: Readonly<{ generation: string; cut: string; complete: true }>) {
            return native.registerTupleProducer!(input);
          },
        }
      : {}),
    ...(native.publishTupleWitness
      ? {
          publishTupleWitness(input: RealmDiscoveryTupleWitnessInput) {
            return native.publishTupleWitness!(input);
          },
        }
      : {}),
    async read(partition: number, ids: readonly string[]) {
      assertPartition(partition);
      if (!Array.isArray(ids) || ids.length > MAX_BATCH)
        throw new RangeError('Realm discovery accepts at most 100 keys');
      const keys = requestedKeys(
        ids.map((id) => ({ route: routeOf(id) ?? -1, id })),
        partition,
      );
      const requested = new Set(keys.map(({ id }) => id));
      const result = await native.read(
        partition,
        keys.map(({ id }) => id),
      );
      return snapshot(result, partition, requested);
    },
    async count(partition: number) {
      assertPartition(partition);
      const result: unknown = await native.count(partition);
      if (
        !record(result) ||
        !exactKeys(result, ['partition', 'position', 'count']) ||
        result.partition !== partition ||
        !Number.isSafeInteger(result.count) ||
        (result.count as number) < 0
      )
        throw new TypeError('Invalid Realm discovery generation census');
      assertPosition(result.position);
      return { partition, position: result.position, count: result.count as number };
    },
    async page(partition: number, after: NativeRealmDiscoveryKey | null, limit: number) {
      assertPartition(partition);
      if (!Number.isInteger(limit) || limit < 1 || limit > MAX_BATCH)
        throw new RangeError('Realm discovery page limit must be 1..100');
      const frontier = after === null ? null : key(after, partition);
      const result = await native.page(partition, frontier, limit);
      return validatePage(result, partition, frontier, limit);
    },
  });

  nativeSources.set(source, native);
  return Object.freeze({
    owner: 'content' as const,
    kind: REALM_DISCOVERY_KIND,
    source,
    async hydrate(ids, context) {
      if (!Array.isArray(ids) || ids.length > MAX_BATCH)
        throw new RangeError('Realm discovery accepts at most 100 hydration keys');
      const keys = [...new Set(ids)].map((id) => {
        if (typeof id !== 'string' || routeOf(id) === null)
          throw new TypeError('Invalid Realm discovery hydration key');
        return id;
      });
      return validateSummaryMap(await hydrateCurrent(keys, context), new Set(keys));
    },
    project: projectSnapshot,
    async preparePage(partition, after, limit) {
      const admitted = await source.page(partition, after, limit);
      const keys = admitted.realms.map(({ id }) => ({ route: routeOf(id)!, id }));
      const current = keys.length
        ? await source.read(
            partition,
            keys.map(({ id }) => id),
          )
        : { partition, position: admitted.position, realms: [] };
      if (current.position < admitted.position)
        throw new TypeError('Current Realm discovery observation precedes its page position');
      const actions = projectSnapshot(current, keys);
      return {
        partition,
        position: admitted.position,
        observedPosition: current.position,
        next: admitted.next,
        actions,
      };
    },
  });
}
