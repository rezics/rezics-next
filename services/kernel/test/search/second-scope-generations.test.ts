import { beforeAll, expect, test } from 'bun:test';
import { composeSearchNativePorts } from '../../src/composition/search-native.ts';
import { ReviewDiscoverySourceError } from '../../src/content/review-discovery.ts';
import { discoveryFailureObservation } from '../../src/search/discovery-finalization-trace.ts';
import {
  DiscoveryReviewFrontierError,
  DiscoveryReviewInvalidationPendingError,
} from '../../src/search/operation-outcomes.ts';
import { classifyDiscoveryMetadataProducers } from '../../src/search/discovery-readiness.ts';
import type { Pool } from 'pg';
import {
  allocateDiscovery,
  assertDiscoveryProducerCoverage,
  SECOND_SCOPE_PUBLIC_METADATA_KINDS,
  discoveryCapabilityWitnesses,
  DiscoveryPopulationCutChangedError,
  advanceDiscovery,
  DISCOVERY_LIVE_GENERATIONS_SQL,
} from '../../src/search/generations.ts';
import {
  assertDiscoveryCapabilityBinding,
  type DiscoveryCapabilityBinding,
  discoveryCapabilityMatches,
} from '../../src/search/discovery-capability.ts';
import { DiscoveryProducerCoverageError } from '../../src/search/discovery-errors.ts';
import type { DiscoveryMetadataProducer } from '../../src/search/discovery-api.ts';
import type { DiscoveryRegistry } from '../../src/search/discovery.ts';
import { nativeDiscoveryRegistry } from '../../src/search/account-discovery.ts';
import { createDiscoveryProducerEntry } from '../../src/composition/discovery.ts';
import { resolveDiscoveryOwnerAdapters } from '../../src/search/discovery-owner-registry.ts';
import { createDiscoverySearch } from '../../src/search/discovery-service.ts';
import { CollectionDiscoveryReadinessError } from '../../src/search/collection-discovery.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';
import type { DiscoveryProducerEntry } from '../../src/search/index.ts';

beforeAll(() => {
  composeSearchNativePorts();
});

test('a generation with missing public metadata producers is rejected before allocation', async () => {
  let connections = 0;
  const pool = {
    connect: async () => {
      connections += 1;
      throw new Error('incomplete producer coverage reached allocation I/O');
    },
  } as unknown as Pool;
  const registry = {
    entries: [
      { kind: 'account', owner: 'accounts' },
      { kind: 'subject', owner: 'semantic' },
    ],
  } as unknown as DiscoveryRegistry;

  await expect(allocateDiscovery(pool, 'search', registry, SECOND_SCOPE_PUBLIC_METADATA_KINDS)).rejects.toMatchObject({
    missingKinds: [...SECOND_SCOPE_PUBLIC_METADATA_KINDS].sort(),
    unsupportedKinds: [],
    duplicateKinds: [],
  });
  expect(connections).toBe(0);
});

test('a registered kind from an owner without a generation producer remains explicitly unready', () => {
  let error: unknown;
  try {
    assertDiscoveryProducerCoverage(
      [
        { kind: 'account', owner: 'accounts' },
        { kind: 'subject', owner: 'semantic' },
        { kind: 'collection', owner: 'commerce' },
        { kind: 'review', owner: 'content' },
        { kind: 'realm', owner: 'content' },
        { kind: 'template', owner: 'content' },
      ],
      SECOND_SCOPE_PUBLIC_METADATA_KINDS,
    );
  } catch (caught) {
    error = caught;
  }

  expect(error).toBeInstanceOf(DiscoveryProducerCoverageError);
  expect(error).toMatchObject({ missingKinds: [], unsupportedKinds: ['collection', 'realm', 'review', 'template'] });
});

test('metadata producer absence and readiness omit only that kind from generation requirements', async () => {
  const producer = (kind: 'collection' | 'review' | 'realm', readiness: unknown) =>
    ({
      kind,
      owner: kind === 'collection' ? 'commerce' : 'content',
      readiness: async () => readiness,
    }) as unknown as DiscoveryMetadataProducer;
  const available = producer('collection', 'ready');
  const classification = await classifyDiscoveryMetadataProducers({
    collection: available,
    review: producer('review', 'preparing'),
  });

  expect(classification).toEqual({
    availableKinds: ['collection'],
    omittedKinds: [
      { kind: 'review', state: 'preparing' },
      { kind: 'realm', state: 'unavailable' },
      { kind: 'template', state: 'unavailable' },
    ],
    witnesses: {},
  });
  expect(() =>
    assertDiscoveryProducerCoverage(
      [
        { kind: 'account', owner: 'accounts' },
        { kind: 'subject', owner: 'semantic' },
        { kind: 'collection', owner: 'commerce' },
      ],
      classification.availableKinds,
      ['account', 'subject', ...classification.availableKinds],
    ),
  ).not.toThrow();
});

test('query registration omits unavailable kinds and waits for the published generation', async () => {
  const producer = (kind: 'collection' | 'review' | 'realm', readiness: unknown) =>
    ({
      kind,
      owner: kind === 'collection' ? 'commerce' : 'content',
      readiness: async () => readiness,
    }) as unknown as DiscoveryMetadataProducer;
  const entry = {
    ownerAdapters: {
      collection: { readiness: 'ready', adapter: {} },
      review: { readiness: 'ready', adapter: {} },
      realm: { readiness: 'ready', adapter: {} },
    },
    metadataProducers: {
      collection: producer('collection', 'ready'),
      review: producer('review', 'unavailable'),
      realm: producer('realm', {
        state: 'ready',
        generation: 'realm-A',
        cut: 'realm-cut-A',
        capabilities: { context: 'connected', media: 'connected', exposure: 'connected', 'source-fence': 'connected' },
      }),
    },
  } as unknown as DiscoveryProducerEntry;
  const resolved = await resolveDiscoveryOwnerAdapters(entry, ['collection']);

  expect(Object.keys(resolved.metadataProducers)).toEqual(['collection']);
  expect(resolved.omittedKinds).toMatchObject([
    { id: 'review', state: 'unavailable' },
    { id: 'template', state: 'unavailable' },
    { id: 'realm', state: 'preparing' },
  ]);
  expect(resolved.ownerAdapters.realm).toEqual({ readiness: 'unavailable' });
});

test('Book registration overlaps native observations and keeps the published directory order', async () => {
  const reviewStarted = Promise.withResolvers<void>();
  const spaceStarted = Promise.withResolvers<void>();
  const releaseReview = Promise.withResolvers<void>();
  const releaseSpace = Promise.withResolvers<void>();
  const witness = {
    state: 'ready',
    generation: 'realm-A',
    cut: 'realm-cut-A',
    capabilities: { context: 'connected', media: 'connected', exposure: 'connected', 'source-fence': 'connected' },
  } as const;
  const producers = {
    ownerAdapters: {
      collection: { readiness: 'ready', adapter: {} },
      review: { readiness: 'ready', adapter: {} },
      realm: { readiness: 'ready', adapter: {} },
    },
    metadataProducers: {
      collection: {
        kind: 'collection',
        owner: 'commerce',
        async readiness() {
          return 'ready';
        },
      },
      review: {
        kind: 'review',
        owner: 'content',
        async readiness(purpose: unknown) {
          expect(purpose).toBe('population');
          reviewStarted.resolve();
          await releaseReview.promise;
          return 'preparing';
        },
      },
      realm: {
        kind: 'realm',
        owner: 'content',
        async readiness(purpose: unknown) {
          expect(purpose).toBe('population');
          spaceStarted.resolve();
          await releaseSpace.promise;
          return witness;
        },
      },
    },
  } as unknown as DiscoveryProducerEntry;

  let published = false;
  const read = resolveDiscoveryOwnerAdapters(producers, ['realm'], 'population', 'overlap').then((resolution) => {
    published = true;
    return resolution;
  });
  try {
    await Promise.race([reviewStarted.promise, read]);
    const observed = await Promise.race([
      spaceStarted.promise.then(() => true),
      new Promise<false>((resolve) => setImmediate(() => resolve(false))),
    ]);
    expect(observed).toBe(true);
    releaseSpace.resolve();
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(published).toBe(false);
  } finally {
    releaseReview.resolve();
    releaseSpace.resolve();
    await read;
  }
  const resolved = await read;
  expect(Object.keys(resolved.metadataProducers)).toEqual(['realm']);
  expect(resolved.capabilityWitnesses).toEqual({ realm: witness });
  expect(resolved.capabilityWitnesses.realm).not.toBe(witness);
  expect(resolved.omittedKinds).toMatchObject([
    { id: 'review', state: 'preparing' },
    { id: 'template', state: 'unavailable' },
    { id: 'collection', state: 'preparing' },
  ]);
});

test('default native owner readers register through the canonical slots without certifying population', async () => {
  let connections = 0;
  const pool = {
    connect: async () => {
      connections += 1;
      throw new Error('owner reader binding reached allocation I/O');
    },
  } as unknown as Pool;
  const routeKey = new Uint8Array(32);
  const producers = createDiscoveryProducerEntry({
    clock: () => new Date(),
    pool,
    routeKey,
    access: {} as never,
    reviewSource: {} as never,
  });
  const registry = await nativeDiscoveryRegistry(pool, routeKey, producers.subjects, {
    release: { types: {} } as never,
    ownerAdapters: producers.ownerAdapters,
    accounts: producers.accounts,
  });

  expect(registry.getOwnerAdapter('collection').owner).toBe('commerce');
  expect(registry.getOwnerAdapter('review').owner).toBe('content');
  expect(registry.getOwnerAdapter('realm').owner).toBe('content');
  expect(registry.getOwnerAdapter('template').owner).toBe('content');
  await expect(allocateDiscovery(pool, 'search', registry, SECOND_SCOPE_PUBLIC_METADATA_KINDS)).rejects.toBeInstanceOf(
    DiscoveryProducerCoverageError,
  );
  expect(connections).toBe(0);
});

test('default review population stays unready when the source has only the legacy key page', async () => {
  const producers = createDiscoveryProducerEntry({
    clock: () => new Date(),
    pool: {
      connect: async () => {
        throw new Error('readiness must not open a connection');
      },
    } as unknown as Pool,
    routeKey: new Uint8Array(32),
    access: {} as never,
    reviewSource: {} as never,
  });

  expect(await producers.metadataProducers.review?.readiness()).toBe('unavailable');
});

test('the installed Realm capability survives JSON and cannot bind another physical target or producer epoch', async () => {
  let producerGeneration = 'native-A';
  let producerComplete = true;
  let binding: DiscoveryCapabilityBinding;
  const pool = {
    connect: async () => ({
      query: async (sql: string) => ({
        rows: [
          sql.includes('FROM search.discovery_generation')
            ? { capability: binding }
            : {
                snapshot: '1:1:',
                storage: 'native-table-identity',
                coverage: {
                  pending_install: '0',
                  install_cut: 'installed',
                  tuple_generation: 'native',
                  tuple_cut: 'cut',
                  required: '1',
                  witnessed: '1',
                  pending: '0',
                },
                producer_generation: producerGeneration,
                producer_cut: 'same-position',
                producer_complete: producerComplete,
              },
        ],
      }),
      release() {},
    }),
  } as unknown as Pool;
  const entry = createDiscoveryProducerEntry({
    clock: () => new Date(),
    pool,
    routeKey: new Uint8Array(32),
    access: {} as never,
    reviewSource: {} as never,
  });
  const producers = { realm: entry.metadataProducers.realm! };
  const witnesses = await discoveryCapabilityWitnesses(producers);
  expect(witnesses.realm).toMatchObject({ state: 'ready', capabilities: { 'source-fence': 'connected' } });
  const target = { prefix: 'search', generation: 1, uuid: 'physical-A', incarnation: 'allocation-A' };
  binding = JSON.parse(
    JSON.stringify({
      physicalTarget: 'searchdiscovery-g1',
      uuid: target.uuid,
      incarnation: target.incarnation,
      witnesses,
    }),
  );
  expect(discoveryCapabilityMatches(target, binding, witnesses)).toBe(true);
  expect(discoveryCapabilityMatches({ ...target, uuid: 'physical-B' }, binding, witnesses)).toBe(false);
  expect(discoveryCapabilityMatches({ ...target, generation: 2 }, binding, witnesses)).toBe(false);
  expect(discoveryCapabilityMatches({ ...target, incarnation: 'allocation-B' }, binding, witnesses)).toBe(false);
  producerGeneration = 'native-B';
  const replacement = await discoveryCapabilityWitnesses(producers);
  expect(discoveryCapabilityMatches(target, binding, replacement)).toBe(false);
  // Numeric positions can return to the old value; the replaced epoch still differs.
  expect(replacement.realm?.cut).toBe(witnesses.realm?.cut);
  expect(replacement.realm?.generation).not.toBe(witnesses.realm?.generation);

  producerGeneration = 'native-A';
  const retained = { ...target, state: 'populating', kinds: ['realm'], capability: binding };
  await assertDiscoveryCapabilityBinding(pool, retained, producers);
  producerComplete = false;
  const omitted = { unsupportedKinds: ['realm'] };
  await expect(assertDiscoveryCapabilityBinding(pool, retained, producers)).rejects.toMatchObject(omitted);
  await expect(assertDiscoveryCapabilityBinding(pool, target, producers)).rejects.toMatchObject(omitted);
  await expect(assertDiscoveryCapabilityBinding(pool, retained, {})).rejects.toMatchObject(omitted);
});

test('a native status-only producer supplies admission, while only bound or witness-producing capabilities are reobserved', async () => {
  let reads = 0;
  const review = {
    kind: 'review',
    owner: 'content',
    pageCapabilityWitness: 'none',
    async readiness() {
      reads++;
      return 'preparing';
    },
  } as DiscoveryMetadataProducer;
  const target = { prefix: 'search', generation: 1, uuid: 'physical', incarnation: 'allocation' };
  const classification = await classifyDiscoveryMetadataProducers({ review });
  expect(classification.omittedKinds).toEqual(expect.arrayContaining([{ kind: 'review', state: 'preparing' }]));
  await assertDiscoveryCapabilityBinding({} as Pool, target, { review });
  expect(reads).toBe(1);
  const { pageCapabilityWitness, ...unclassified } = review;
  await assertDiscoveryCapabilityBinding({} as Pool, target, { review: unclassified });
  expect(reads).toBe(2);
});

test('an allocated review owner omitted later retires the generation instead of looping as unsupported', async () => {
  const account = { owner: 'accounts', kind: 'account' };
  const target = {
    prefix: 'search',
    generation: 1,
    uuid: 'physical',
    incarnation: 'allocation',
    state: 'populating',
    kinds: ['account'],
    capability: {
      physicalTarget: 'searchdiscovery-g1',
      uuid: 'physical',
      incarnation: 'allocation',
      witnesses: {},
    },
  };
  const statements: string[] = [];
  const pool = {
    options: { max: 10 },
    connect: async () => ({
      async query(statement: string | { text: string }) {
        const sql = typeof statement === 'string' ? statement : statement.text;
        statements.push(sql);
        if (sql === DISCOVERY_LIVE_GENERATIONS_SQL) return { rows: [target] };
        if (sql.startsWith('SELECT pg_try_advisory_xact_lock')) return { rows: [{ locked: true }] };
        if (sql.includes('SELECT partition_no AS partition,owner'))
          return {
            rows: [
              {
                partition: 10,
                owner: 'review',
                after_route: null,
                after_id: null,
                continuation: null,
                position: '0',
                indexed: '0',
                reconcile_position: null,
                native_complete: false,
                native_epoch: null,
              },
            ],
          };
        return { rows: [], rowCount: 1 };
      },
      release() {},
    }),
  } as unknown as Pool;
  await advanceDiscovery({
    pool,
    search: {
      request: async () => ({
        status: 200,
        body: {
          'searchdiscovery-g1': {
            settings: { index: { uuid: target.uuid } },
            mappings: { _meta: { incarnation: target.incarnation } },
          },
        },
      }),
    } as unknown as OpenSearch,
    prefix: target.prefix,
    listing: {} as never,
    registry: { entries: [account], get: () => account } as unknown as DiscoveryRegistry,
    requiredKinds: [],
    metadataProducers: {},
  });
  expect(statements.some((sql) => sql.includes("SET state='retiring'"))).toBe(true);
});

test('Review population waits for invalidation and rejects a changed signed cut', async () => {
  let state: 'preparing' | 'changed' | 'unavailable' = 'preparing';
  let emptyReads = 0;
  const producers = createDiscoveryProducerEntry({
    clock: () => new Date(),
    pool: {} as Pool,
    routeKey: new Uint8Array(32),
    access: {} as never,
    reviewSource: {
      read: async () => {
        throw new ReviewDiscoverySourceError(
          state,
          state === 'preparing' ? 'lifecycle-invalidation' : 'private detail',
          'empty-position',
        );
      },
      readEmptyPositions: async (homes: readonly number[]) => {
        emptyReads++;
        if (emptyReads === 2) return new Map(homes.map((home) => [home, 8n]));
        throw new ReviewDiscoverySourceError(state, 'eligibility-dependency', 'empty-position');
      },
      pageWithCut: async () => ({
        state,
        position: 7n,
        partition: 0,
        reviews: [],
        next: null,
        missing: state === 'preparing' ? 'lifecycle-invalidation' : 'population-cut',
      }),
    } as never,
  });
  const review = producers.metadataProducers.review!;
  const after = { route: 0, id: '018f0000-0000-7000-8000-000000000001' };
  expect(await review.readiness()).toBe('preparing');
  expect(await review.readiness('population')).toBe('ready');
  await expect(review.page(0, after, 'signed', 100)).rejects.toBeInstanceOf(DiscoveryReviewInvalidationPendingError);
  await expect(review.position(0)).rejects.toBeInstanceOf(DiscoveryReviewInvalidationPendingError);
  state = 'changed';
  expect(await review.readEmptyPositions!([44, 47])).toEqual(
    new Map([
      [44, 8n],
      [47, 8n],
    ]),
  );
  await expect(review.readEmptyPositions!([44, 47])).rejects.toBeInstanceOf(DiscoveryReviewFrontierError);
  expect(emptyReads).toBe(4);
  await expect(review.page(0, null, null, 100)).rejects.toBeInstanceOf(DiscoveryReviewFrontierError);
  const refusal = await review.read(0, []).catch((error: unknown) => error);
  expect(refusal).toBeInstanceOf(DiscoveryReviewFrontierError);
  expect(discoveryFailureObservation(refusal)).toEqual({
    name: 'DiscoveryReviewFrontierError',
    source: 'ReviewDiscoverySourceError',
    state: 'changed',
    observation: 'empty-position',
    missing: undefined,
  });
  await expect(review.page(0, after, 'signed', 100)).rejects.toBeInstanceOf(DiscoveryPopulationCutChangedError);
  state = 'unavailable';
  expect(await review.readiness('population')).toBe('unavailable');
  expect(discoveryFailureObservation(await review.read(0, []).catch((error: unknown) => error))).toMatchObject({
    name: 'DiscoveryReviewFrontierError',
    state: 'unavailable',
    observation: 'empty-position',
  });
});

test.each([true, false])('metadata reconciliation retains the raw frontier (%s)', async (statusOnly) => {
  const raw = { route: 160, id: '018f0000-0000-7000-8000-00a000000001' };
  const target = {
    prefix: 'search',
    generation: 1,
    uuid: 'physical',
    incarnation: 'allocation',
    state: 'reconciling',
    kinds: ['account', 'collection'],
    capability: { physicalTarget: 'searchdiscovery-g1', uuid: 'physical', incarnation: 'allocation', witnesses: {} },
  };
  let frontier: unknown[] | undefined;
  let after: { route: number; id: string } | null = raw;
  const pool = {
    options: { max: 10 },
    connect: async () => ({
      async query(input: string | { text: string; values?: unknown[] }, parameters?: unknown[]) {
        const sql = typeof input === 'string' ? input : input.text;
        const values = typeof input === 'string' ? parameters : input.values;
        if (sql === DISCOVERY_LIVE_GENERATIONS_SQL) return { rows: [target] };
        if (sql.includes('SELECT partition_no AS partition,owner'))
          return {
            rows: [
              {
                partition: 10,
                owner: 'collection',
                after_route: after?.route ?? null,
                after_id: after?.id ?? null,
                continuation: null,
                position: '7',
                indexed: '0',
                reconcile_position: '7',
                native_complete: false,
                native_epoch: 1,
              },
            ],
          };
        if (sql.includes('SELECT index_uuid,incarnation::text,state'))
          return { rows: [{ index_uuid: target.uuid, incarnation: target.incarnation, state: target.state }] };
        if (sql.includes('native_complete=$8')) {
          frontier = values;
          after = values?.[5] ? { route: Number(values[4]), id: String(values[5]) } : null;
        }
        return { rows: [], rowCount: 1 };
      },
      release() {},
    }),
  } as unknown as Pool;
  let pages = 0;
  let readinessChecks = 0;
  const next = { ...raw, id: raw.id.replace(/1$/, '2') };
  const producer: DiscoveryMetadataProducer = {
    kind: 'collection',
    owner: 'commerce',
    ...(statusOnly && { pageCapabilityWitness: 'none' }),
    async readiness() {
      readinessChecks++;
      return 'ready';
    },
    async page(partition, after, continuation, limit) {
      pages++;
      expect([partition, after, continuation, limit]).toEqual([10, pages === 1 ? raw : next, null, 100]);
      return {
        position: 7n,
        epoch: 1,
        next: pages === 1 ? next : null,
        continuation: null,
        keys: [],
        records: [],
      };
    },
    read: async () => {
      throw new Error('raw replay must precede indexed cleanup');
    },
    position: async () => 7n,
  };
  const account = { owner: 'accounts', kind: 'account' };
  const collection = { owner: 'commerce', kind: 'collection' };
  let identityReads = 0;
  const search = {
    async request(method: string, path: string) {
      expect([method, path]).toEqual(['GET', '/searchdiscovery-g1']);
      identityReads++;
      return {
        status: 200,
        body: {
          'searchdiscovery-g1': {
            settings: { index: { uuid: target.uuid } },
            mappings: { _meta: { incarnation: target.incarnation } },
          },
        },
      };
    },
  } as unknown as OpenSearch;
  const options = {
    pool,
    search,
    prefix: target.prefix,
    listing: {} as never,
    registry: {
      entries: [account, collection],
      get: (kind: string) => (kind === 'collection' ? collection : account),
    } as unknown as DiscoveryRegistry,
    metadataProducers: { collection: producer },
  };
  await advanceDiscovery(options);
  expect(pages).toBe(1);
  expect(identityReads).toBe(1);
  expect(frontier?.slice(4, 9)).toEqual([160, next.id, null, false, '7']);
  await advanceDiscovery(options);
  expect(pages).toBe(2);
  expect(identityReads).toBe(2);
  expect(readinessChecks).toBe(statusOnly ? 2 : 6);
  expect(frontier?.slice(4, 9)).toEqual([null, null, null, true, '7']);
});

test('the public reader preserves Collection typed readiness instead of returning empty discovery', async () => {
  const failure = new CollectionDiscoveryReadinessError('unavailable', 'partition');
  const search = createDiscoverySearch({
    resolve: async () => {
      throw failure;
    },
    consumer: {} as never,
    source: {} as never,
    keys: {} as never,
    now: Date.now,
    asOf: async () => new Date().toISOString(),
  });
  await expect(
    search(
      'anonymous',
      { representation: 'discovery-v1' },
      { actor: { kind: 'anonymous' }, access: {} as never, deadline: Date.now() + 10_000 },
    ),
  ).rejects.toBe(failure);
});
