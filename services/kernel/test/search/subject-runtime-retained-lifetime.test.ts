import { afterAll, expect, spyOn, test } from 'bun:test';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { Pool, PoolClient } from 'pg';
import type { Release } from '@rezics/definitions';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import * as accountDiscovery from '../../src/search/account-discovery.ts';
import * as discoveryOwners from '../../src/search/discovery-owner-registry.ts';
import * as candidateCoverage from '../../src/search/discovery-candidate-coverage.ts';
import * as shardCustody from '../../src/search/discovery-shard-custody.ts';
import * as sourcePublication from '../../src/search/source-publication-binding.ts';
import * as database from '../../src/database/pool.ts';
import type { DiscoveryMetadataKind, DiscoveryProducerEntry } from '../../src/search/discovery-api.ts';
import type { Access } from '../../src/request/access.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';
import type {
  PublicDiscoveryConsumerOperations,
  PublicFilterConsumerJob,
  PublicFilterQueriedObservation,
} from '../../src/search/public-filter-consumer-contract.ts';
import * as consumer from '../../src/search/public-filter-consumer.ts';
import * as custody from '../../src/search/public-filter-custody.ts';
import * as definitions from '../../src/semantic/definitions.ts';
import { hasPublicFilterMeaningShape } from '../../src/semantic/public-filter-source-contract.ts';
import * as indices from '../../src/search/indices.ts';
import * as generationsModule from '../../src/search/generations.ts';
import { isBookViewRequest } from '../../src/search/discovery-request.ts';
import type { DiscoveryRegistry } from '../../src/search/discovery.ts';
import { createDefaultPublicFilterRuntime } from '../../src/search/public-runtime.ts';
import { composeSearchNativePorts } from '../../src/composition/search-native.ts';
import { composeSemanticAdapters } from '../../src/composition/semantic.ts';

const cost = {
  inputKeys: 0,
  candidates: 0,
  accessPoints: 0,
  dependencyPoints: 0,
  engineSearches: 0,
  engineIteratorSteps: 0,
  outputSlots: 0,
  resultWrites: 0,
  frontierWrites: 0,
};
const digest = `sha256:${'a'.repeat(64)}`;
const release = { types: { 'schema:Thing': {} } } as unknown as Release;
const context = () => ({ deadline: Date.now() + 10_000 });
const plan = { filterDocument: undefined, text: undefined, sort: 'id' as const, size: 1, pageSize: 1 };

type Factory = PublicDiscoveryConsumerOperations & {
  closed: number;
  observations: Set<string>;
  repairs: number;
};

const factories: Factory[] = [];
let active = 1;
const factory = spyOn(consumer, 'createPublicFilterConsumerOperations').mockImplementation(async (config) => {
  const observations = new Set<string>();
  let closed = 0;
  let repairs = 0;
  const lost = () => ({ status: 'unavailable' as const, reason: 'observation_lost' as const, cost });
  const native: Factory = {
    observations,
    get closed() {
      return closed;
    },
    get repairs() {
      return repairs;
    },
    async capture() {
      if (closed) return lost();
      const observation = `observation-${observations.size}`;
      observations.add(observation);
      const queried = queriedOf(config.physicalTarget, observation);
      return { status: 'captured', queried, repair: { consumer: queried.consumer, job: observation }, cost };
    },
    async captureDiscovery() {
      if (config.discoveryPreparation !== 'enrollment') throw new Error('unexpected mixed capture');
      const { consumer } = queriedOf(config.physicalTarget, 'book-enrollment');
      return { status: 'preparing', repair: { consumer, job: 'book-enrollment' }, cost };
    },
    async queryDiscovery() {
      throw new Error('unexpected mixed query');
    },
    async query(queried) {
      if (closed || !observations.has(queried.snapshot.observation)) return lost();
      return {
        status: 'queried',
        queried,
        execution: 'execution',
        start: { observation: 'start' },
        result: { hits: [], total: { value: 0, relation: 'exact' as const } },
        window: { positions: [], examined: 0, exhausted: false },
        cost,
      };
    },
    async repairStep(job) {
      if (closed) return lost();
      repairs += 1;
      return { status: repairs === 1 ? 'progress' : 'settled', job, cost };
    },
    async readStatus() {
      return lost();
    },
    async closeObservation(queried) {
      observations.delete(queried.snapshot.observation);
    },
    async close() {
      if (closed) return;
      closed += 1;
      observations.clear();
    },
  };
  factories.push(native);
  return native;
});
const activeRelease = spyOn(definitions, 'activeRelease').mockImplementation(async () => ({
  digest,
  head: 1,
  release,
}));
const readRelease = spyOn(definitions, 'readRelease').mockImplementation(async () => release);
const generations = spyOn(indices, 'subjectGenerations').mockImplementation(async () => ({
  generations: [active],
  active,
}));

afterAll(() => {
  factory.mockRestore();
  activeRelease.mockRestore();
  readRelease.mockRestore();
  generations.mockRestore();
});

function queriedOf(physicalTarget: string, observation: string): PublicFilterQueriedObservation {
  return {
    consumer: {
      physicalTarget,
      incarnation: 'incarnation',
      consumerGeneration: '1',
      projectionGeneration: '1',
      meaningDigest: digest,
      readDefinition: 'definition',
    },
    snapshot: { kind: 'prepared', observation, build: 'build', generation: 1n },
  };
}

function runtime(discoveryProducers?: DiscoveryProducerEntry, max = 10) {
  composeSearchNativePorts();
  composeSemanticAdapters();
  return createDefaultPublicFilterRuntime({
    pool: { connect: async () => ({}), query: async () => ({ rows: [] }), options: { max } } as unknown as Pool,
    routeKey: new Uint8Array(32),
    access: { authorize: async () => false, authenticate: async () => ({ kind: 'anonymous' }) } as unknown as Access,
    search: { request: async () => ({ status: 200, body: {} }), bulk: async () => ({}) } as OpenSearch,
    prefix: 'unit-',
    ...(discoveryProducers ? { discoveryProducers } : {}),
    clock: () => new Date(),
  });
}

test('the runtime bounds detached Book closes, drains them on shutdown and fences worker prefixes', async () => {
  const precedingFactoryCount = factories.length;
  const publicRuntime = runtime(undefined, 1);
  const scope = {
    prefix: 'unit-',
    generation: 1,
    uuid: 'incarnation',
    incarnation: 'allocation-1',
    state: 'ready',
    metadataKinds: [],
    capability: null,
  };
  const tail = Promise.withResolvers<void>();
  const queued = Promise.withResolvers<void>();
  const releaseQueued = Promise.withResolvers<void>();
  const ownerContext = new AsyncLocalStorage<string>();
  let queuedOwner: string | undefined;
  let calls = 0;
  const drain = spyOn(custody, 'closeFencedBookLease').mockImplementation(async () => {
    calls++;
    await tail.promise;
    return { ...cost, statements: 0, rows: 0, bytes: 0, engineRequests: 0 };
  });
  try {
    const opened = { digest, head: 1, release, scope };
    await publicRuntime.openDiscovery(
      { entries: [] } as unknown as DiscoveryRegistry,
      scope,
      digest,
      context(),
      undefined,
      'book-view',
      opened,
    );
    const schedule = factory.mock.calls.at(-1)?.[0].scheduleBookClose;
    if (!schedule) throw new Error('Expected the Book close scheduler');
    const q = {
      ...queriedOf('unit-discovery-g1', 'observation'),
      snapshot: { kind: 'pit' as const, observation: 'observation', pit: 'pit' },
    };
    await expect(
      publicRuntime.closeRetainedObservation(
        { ...q, consumer: { ...q.consumer, physicalTarget: 'other-discovery-g1' } },
        context(),
        true,
      ),
    ).rejects.toMatchObject({ code: 'index_not_ready' });
    expect(calls).toBe(0);
    expect(
      ownerContext.run('running', () => schedule(() => publicRuntime.closeRetainedObservation(q, context(), true))),
    ).toBe(true);
    expect(
      ownerContext.run('queued', () =>
        schedule(async () => {
          queuedOwner = ownerContext.getStore();
          queued.resolve();
          await releaseQueued.promise;
        }),
      ),
    ).toBe(true);
    expect(
      schedule(async () => {
        throw new Error('A full waiting queue must refuse the next close');
      }),
    ).toBe(false);
    await Promise.resolve();
    expect(calls).toBe(1);
    expect(queuedOwner).toBeUndefined();
    let stopped = false;
    const closing = publicRuntime.close().then(() => {
      stopped = true;
    });
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(stopped).toBe(false);
    expect(schedule(async () => {})).toBe(false);
    tail.resolve();
    await queued.promise;
    expect(queuedOwner).toBe('queued');
    expect(stopped).toBe(false);
    releaseQueued.resolve();
    await closing;
    expect(stopped).toBe(true);
  } finally {
    tail.resolve();
    releaseQueued.resolve();
    await publicRuntime.close();
    drain.mockRestore();
    factories.splice(precedingFactoryCount);
  }
});

test('a Subject continuation and multistep repair survive request cleanup; explicit exhaustion and runtime shutdown release actual native resources without an unbounded factory history', async () => {
  const publicRuntime = runtime();
  const first = await publicRuntime.bindRequest({ plan, snapshot: 'prepared' }, context());
  expect(first.capture.status).toBe('captured');
  if (first.capture.status !== 'captured') throw new Error('capture required');
  const queried = first.capture.queried;
  expect((await first.operations.query(queried, context())).status).toBe('queried');
  await first.operations.close();
  expect(factories).toHaveLength(1);
  expect(factories[0]!.closed).toBe(0);
  expect(factories[0]!.observations.size).toBe(1);

  const resumed = await publicRuntime.resumeRequest(queried, context());
  expect(resumed).not.toBe(first.operations);
  expect((await resumed.query(queried, context())).status).toBe('queried');
  const nextRequest = await publicRuntime.bindRequest({ plan, snapshot: 'prepared' }, context());
  expect(nextRequest.capture.status).toBe('captured');
  expect(factories).toHaveLength(1);

  const job: PublicFilterConsumerJob = first.capture.repair;
  expect((await publicRuntime.repair(job, context())).status).toBe('progress');
  expect((await publicRuntime.repair(job, context())).status).toBe('settled');
  expect(factories).toHaveLength(1);
  expect(factories[0]!.repairs).toBe(2);
  expect(factories[0]!.closed).toBe(0);

  await resumed.closeObservation(queried, context());
  if (nextRequest.capture.status !== 'captured') throw new Error('next capture required');
  await nextRequest.operations.closeObservation(nextRequest.capture.queried, context());
  expect(factories[0]!.observations.size).toBe(0);
  expect((await resumed.query(queried, context())).status).toBe('unavailable');
  await resumed.close();

  active = 2;
  const replaced = await publicRuntime.bindRequest({ plan, snapshot: 'prepared' }, context());
  expect(factories).toHaveLength(2);
  expect(factories[0]!.closed).toBe(1);
  expect(factories[1]!.closed).toBe(0);
  await replaced.operations.close();

  await publicRuntime.close();
  await publicRuntime.close();
  expect(factories.map((item) => item.closed)).toEqual([1, 1]);
});

test('Book enrollment can prepare an allocated catalogue that omits an unrelated Review producer', async () => {
  const target = { prefix: 'unit-', generation: 4, uuid: 'index-copy', incarnation: 'allocation' };
  const scope = {
    ...target,
    state: 'reconciling',
    metadataKinds: [] as DiscoveryMetadataKind[],
    capability: {
      physicalTarget: indices.discoveryIndexName(target.prefix, target.generation),
      uuid: target.uuid,
      incarnation: target.incarnation,
      witnesses: {},
    },
  };
  const unavailable = { readiness: 'unavailable' as const };
  const producers: DiscoveryProducerEntry = {
    subjects: {} as DiscoveryProducerEntry['subjects'],
    accounts: {} as DiscoveryProducerEntry['accounts'],
    ownerAdapters: { collection: unavailable, review: unavailable, realm: unavailable, template: unavailable },
    metadataProducers: {
      review: { readiness: async () => 'preparing' } as NonNullable<
        DiscoveryProducerEntry['metadataProducers']['review']
      >,
    },
  };
  const readScope = spyOn(discoveryOwners, 'readDiscoveryScope').mockResolvedValue(scope);
  const checkPhysical = spyOn(indices, 'discoveryPhysicalTargetMatches').mockResolvedValue(true);
  const registry = spyOn(accountDiscovery, 'nativeDiscoveryRegistry').mockResolvedValue({
    entries: [{ kind: 'schema:Book' }],
  } as unknown as Awaited<ReturnType<typeof accountDiscovery.nativeDiscoveryRegistry>>);
  const publicRuntime = runtime(producers);
  try {
    // A published owner in this allocation and Home's cross-kind enrollment still require Review.
    readScope.mockResolvedValueOnce({ ...scope, metadataKinds: ['review'] });
    expect(await publicRuntime.prepareDefaultHome(target, context(), 'book-filters')).toBeUndefined();
    expect(await publicRuntime.prepareDefaultHome(target, context(), 'home')).toBeUndefined();
    expect(await publicRuntime.prepareDefaultHome(target, context(), 'mixed-home')).toBeUndefined();
    readScope.mockResolvedValueOnce({
      ...scope,
      capability: { ...scope.capability, uuid: 'wrong-copy' },
    });
    expect(await publicRuntime.prepareDefaultHome(target, context(), 'book-filters')).toBeUndefined();
    expect(checkPhysical).not.toHaveBeenCalled();

    activeRelease.mockResolvedValueOnce({ digest: bundledDigest, head: 1, release: bundledRelease });
    expect(await publicRuntime.prepareDefaultHome(target, context(), 'book-filters')).toMatchObject({
      consumer: { physicalTarget: scope.capability.physicalTarget },
      job: 'book-enrollment',
    });
    expect(checkPhysical).toHaveBeenCalledTimes(1);
    expect(registry).toHaveBeenCalledTimes(1);
  } finally {
    await publicRuntime.close();
    registry.mockRestore();
    checkPhysical.mockRestore();
    readScope.mockRestore();
  }
});

test('Book candidate coverage resolves its exact allocation and requires a matching current engine checkpoint', async () => {
  const target = { prefix: 'unit-', generation: 4, uuid: 'index-copy', incarnation: 'allocation' };
  const physicalTarget = indices.discoveryIndexName(target.prefix, target.generation);
  const scope = {
    ...target,
    state: 'ready',
    metadataKinds: [] as DiscoveryMetadataKind[],
    capability: { physicalTarget, uuid: target.uuid, incarnation: target.incarnation, witnesses: {} },
  };
  const unavailable = { readiness: 'unavailable' as const };
  const producers: DiscoveryProducerEntry = {
    subjects: {} as DiscoveryProducerEntry['subjects'],
    accounts: {} as DiscoveryProducerEntry['accounts'],
    ownerAdapters: { collection: unavailable, review: unavailable, realm: unavailable, template: unavailable },
    metadataProducers: {
      review: { readiness: async () => 'ready' } as NonNullable<DiscoveryProducerEntry['metadataProducers']['review']>,
    },
  };
  const scopeRead = spyOn(discoveryOwners, 'readDiscoveryScope').mockResolvedValue(scope);
  const physicalCheck = spyOn(indices, 'discoveryPhysicalTargetMatches').mockResolvedValue(true);
  const registry = spyOn(accountDiscovery, 'nativeDiscoveryRegistry').mockResolvedValue({
    entries: [{ kind: 'schema:Book', owner: 'semantic' }],
  } as unknown as Awaited<ReturnType<typeof accountDiscovery.nativeDiscoveryRegistry>>);
  const installed = sourcePublication.searchSourcePublicationApplication;
  const source = spyOn(sourcePublication, 'searchSourcePublicationApplication').mockImplementation(() => {
    const application = installed();
    return {
      ...application,
      createPublicFilterSourceBinding(...args) {
        const binding = application.createPublicFilterSourceBinding(...args);
        return {
          ...binding,
          async resolve(request, nativeContext) {
            expect(nativeContext.deadline).toBeGreaterThan(Date.now());
            expect(request.readOnly).toBe(true);
            expect(hasPublicFilterMeaningShape(request.meaning)).toBe(true);
            expect(request.capture).toMatchObject({
              representation: 'discovery-v1',
              sort: 'relevance',
              filter: { bool: { filter: [{ terms: { kind: ['schema:Book'] } }, expect.any(Object)] } },
              overflowProperties: ['schema:keywords', 'schema:wordCount'],
            });
            return {
              status: 'resolved',
              cost: { ...cost, statements: 0, rows: 0, bytes: 0, engineRequests: 0 },
              definition: {
                source: { id: 'source', partition: 0, epoch: 1, configuration: '1' },
                readDefinition: 'book-definition',
                meaning: request.meaning,
                capture: request.capture,
                dependencyKeys: [],
              },
            };
          },
        };
      },
    };
  });
  const client = {} as PoolClient;
  const transaction = spyOn(database, 'withBoundedReadOnlyTransaction').mockImplementation(
    async (_pool, _deadline, read) => read(client),
  );
  let receiptCurrent = true;
  const proof = spyOn(candidateCoverage, 'readDiscoveryCandidateCoverage').mockImplementation(
    async (_client, _target, named) => {
      if (typeof named === 'string') throw new Error('The native read must name the Book registration');
      return {
        registration: named.registration,
        definition: named.definition,
        bootstrap: 'original-bootstrap',
        release_digest: bundledDigest,
        release_head: 11,
        enrollment_root: 'enrollment',
        receiver_generation: '1',
        receiver_receipt: 'receipt',
        engine_checkpoint: 'sealed-checkpoint',
        can_replay: true,
        retention_current: receiptCurrent,
      };
    },
  );
  const checkpoint = spyOn(shardCustody, 'observeDiscoveryShardCheckpoint').mockResolvedValue('sealed-checkpoint');
  const publicRuntime = runtime(producers);
  const currentRelease = { digest: bundledDigest, head: 11, release: bundledRelease };
  try {
    scopeRead.mockResolvedValueOnce({ ...scope, state: 'active' });
    expect(await publicRuntime.readBookCandidateCoverage(target, context())).toEqual({ status: 'unproven' });
    expect(await publicRuntime.readBookCandidateCoverage({ ...target, incarnation: 'another' }, context())).toEqual({
      status: 'unproven',
    });
    expect(physicalCheck).not.toHaveBeenCalled();

    activeRelease.mockResolvedValueOnce({ ...currentRelease, head: 12 });
    expect(await publicRuntime.readBookCandidateCoverage(target, context())).toEqual({ status: 'unproven' });
    expect(checkpoint).not.toHaveBeenCalled();

    activeRelease.mockResolvedValueOnce(currentRelease);
    checkpoint.mockResolvedValueOnce('another-checkpoint');
    expect(await publicRuntime.readBookCandidateCoverage(target, context())).toEqual({ status: 'checkpoint-changed' });

    activeRelease.mockResolvedValueOnce(currentRelease);
    checkpoint.mockResolvedValueOnce(undefined);
    expect(await publicRuntime.readBookCandidateCoverage(target, context())).toEqual({
      status: 'checkpoint-unavailable',
    });

    activeRelease.mockResolvedValueOnce(currentRelease);
    receiptCurrent = false;
    expect(await publicRuntime.readBookCandidateCoverage(target, context())).toEqual({ status: 'checkpoint-changed' });
    receiptCurrent = true;

    activeRelease.mockResolvedValueOnce(currentRelease);
    const result = await publicRuntime.readBookCandidateCoverage(target, context());
    expect(result).toMatchObject({ status: 'verified', proof: { bootstrap: 'original-bootstrap', release_head: 11 } });
    if (result.status !== 'verified') throw new Error('Expected a verified Book candidate');
    expect(proof.mock.lastCall).toEqual([client, scope, result.named]);
    expect(registry.mock.lastCall?.[3]?.ownerAdapters?.review).toEqual({ readiness: 'unavailable' });
  } finally {
    await publicRuntime.close();
    checkpoint.mockRestore();
    proof.mockRestore();
    transaction.mockRestore();
    source.mockRestore();
    registry.mockRestore();
    physicalCheck.mockRestore();
    scopeRead.mockRestore();
  }
});

test('the shared reader can move to a new copy while Book retains its original factory and cursor', async () => {
  const first = { prefix: 'unit-', generation: 1, uuid: 'incarnation', incarnation: 'allocation-1' };
  const second = { ...first, generation: 2, uuid: 'copy-2', incarnation: 'allocation-2' };
  const scopeOf = (copy: typeof first, state: string) => ({ ...copy, state, metadataKinds: [], capability: null });
  const observed = { digest, head: 1, release };
  const bookScope = spyOn(discoveryOwners, 'readBookDiscoveryScope').mockResolvedValue({
    ...observed,
    scope: scopeOf(first, 'retiring'),
  });
  const physical = spyOn(indices, 'discoveryPhysicalTargetMatches').mockResolvedValue(true);
  const alias = spyOn(generationsModule, 'discoveryAliasMatches').mockImplementation(
    async (_engine, target) => target.generation === second.generation,
  );
  const publicRuntime = runtime();
  const calls = factories.length;
  const releaseReads = activeRelease.mock.calls.length;
  const registry = { entries: [] } as unknown as DiscoveryRegistry;
  const oldCursor = queriedOf(indices.discoveryIndexName(first.prefix, first.generation), 'first-view');
  try {
    const initialRequest = context();
    const initial = await discoveryOwners.readBookDiscoveryScope({} as Pool, first.prefix, initialRequest.deadline);
    if (!initial?.scope) throw new Error('Expected the first page allocation');
    const book = await publicRuntime.openDiscovery(
      registry,
      initial.scope,
      digest,
      initialRequest,
      undefined,
      'book-view',
      initial,
    );
    expect(bookScope).toHaveBeenCalledTimes(1);
    expect(physical).toHaveBeenCalledTimes(0);
    await publicRuntime.openDiscovery(registry, second, digest, context());
    for (const queried of [undefined, oldCursor]) {
      const before = bookScope.mock.calls.length;
      const checks = physical.mock.calls.length;
      const request = context();
      const selection = await discoveryOwners.readBookDiscoveryScope({} as Pool, first.prefix, request.deadline);
      if (!selection?.scope) throw new Error('Expected the request allocation');
      expect(
        await publicRuntime.openDiscovery(registry, selection.scope, digest, request, queried, 'book-view', selection),
      ).toBe(book);
      expect(bookScope.mock.calls.length - before).toBe(1);
      expect(physical.mock.calls.length - checks).toBe(queried ? 1 : 0);
    }
    expect(factories[calls]?.closed).toBe(0);
    expect(alias.mock.calls.map(([, target]) => target.generation)).toEqual([2]);
    expect(physical.mock.calls.map(([, target]) => target.generation)).toEqual([1]);
    expect(activeRelease.mock.calls.length - releaseReads).toBe(1);

    bookScope.mockResolvedValue({ ...observed, scope: undefined });
    await expect(
      publicRuntime.openDiscovery(registry, first, digest, context(), undefined, 'book-view'),
    ).rejects.toMatchObject({ code: 'index_not_ready' });
    await expect(
      publicRuntime.openDiscovery(registry, first, digest, context(), oldCursor, 'book-view'),
    ).rejects.toMatchObject({ code: 'search_restart_required' });
    bookScope.mockResolvedValue({ ...observed, digest: bundledDigest, head: 2, scope: undefined });
    await expect(
      publicRuntime.openDiscovery(registry, first, digest, context(), undefined, 'book-view'),
    ).rejects.toMatchObject({ code: 'search_restart_required' });
    expect(physical.mock.calls.map(([, target]) => target.generation)).toEqual([1]);
    expect(factories.length).toBe(calls + 2);

    bookScope.mockResolvedValue({ ...observed, scope: scopeOf(second, 'ready') });
    await expect(
      publicRuntime.openDiscovery(registry, second, digest, context(), oldCursor, 'book-view'),
    ).rejects.toMatchObject({ code: 'search_restart_required' });
    const nextRequest = context();
    const next = await discoveryOwners.readBookDiscoveryScope({} as Pool, second.prefix, nextRequest.deadline);
    if (!next?.scope) throw new Error('Expected the next page allocation');
    const beforeSwitch = bookScope.mock.calls.length;
    const checksBeforeSwitch = physical.mock.calls.length;
    await publicRuntime.openDiscovery(registry, next.scope, digest, nextRequest, undefined, 'book-view', next);
    expect(bookScope.mock.calls.length - beforeSwitch).toBe(1);
    expect(physical.mock.calls.length - checksBeforeSwitch).toBe(1);
    await Promise.resolve();
    expect(factories[calls]?.closed).toBe(1);
    expect(factories[calls + 1]?.closed).toBe(0);
  } finally {
    await publicRuntime.close();
    alias.mockRestore();
    physical.mockRestore();
    bookScope.mockRestore();
  }
});

test('a delayed old Book check cannot retire the factory that won the cutover', async () => {
  const first = { prefix: 'unit-', generation: 1, uuid: 'incarnation', incarnation: 'allocation-1' };
  const second = { ...first, generation: 2, uuid: 'copy-2', incarnation: 'allocation-2' };
  let selected = first;
  let delayed = false;
  let arrived!: () => void;
  let proceed!: () => void;
  const checkedOld = new Promise<void>((resolve) => {
    arrived = resolve;
  });
  const unblock = new Promise<void>((resolve) => {
    proceed = resolve;
  });
  const bookScope = spyOn(discoveryOwners, 'readBookDiscoveryScope').mockImplementation(async () => ({
    digest,
    head: 1,
    release,
    scope: { ...selected, state: 'ready', metadataKinds: [], capability: null },
  }));
  const physical = spyOn(indices, 'discoveryPhysicalTargetMatches').mockImplementation(async (_engine, scope) => {
    if (delayed && scope.generation === first.generation) {
      arrived();
      await unblock;
    }
    return true;
  });
  const publicRuntime = runtime();
  const offset = factories.length;
  const registry = { entries: [] } as unknown as DiscoveryRegistry;
  const cursor = queriedOf(indices.discoveryIndexName(first.prefix, first.generation), 'old-book');
  try {
    await publicRuntime.openDiscovery(registry, first, digest, context(), undefined, 'book-view');
    const before = bookScope.mock.calls.length;
    const request = context();
    const selection = await discoveryOwners.readBookDiscoveryScope({} as Pool, first.prefix, request.deadline);
    if (!selection?.scope) throw new Error('Expected the request allocation');
    delayed = true;
    const older = publicRuntime.openDiscovery(
      registry,
      selection.scope,
      digest,
      request,
      cursor,
      'book-view',
      selection,
    );
    await checkedOld;
    expect(bookScope.mock.calls.length - before).toBe(1);
    selected = second;
    const newer = await publicRuntime.openDiscovery(registry, second, digest, context(), undefined, 'book-view');
    proceed();
    await expect(older).rejects.toMatchObject({ code: 'search_restart_required' });
    expect(factories.slice(offset).map(({ closed }) => closed)).toEqual([1, 0]);
    expect(await publicRuntime.openDiscovery(registry, second, digest, context(), undefined, 'book-view')).toBe(newer);
  } finally {
    proceed();
    await publicRuntime.close();
    physical.mockRestore();
    bookScope.mockRestore();
  }
});

test('the Book pointer is selected only for a positive title, tag and word-count request', () => {
  const filter = {
    and: [
      { type: { in: ['schema:Book'] } },
      { statement: { property: 'schema:keywords', in: ['01900000-0000-7000-8000-000000000001'] } },
      { statement: { property: 'schema:wordCount', range: { gte: 100_000, unit: '1' } } },
    ],
  };
  const request = { representation: 'discovery-v1' as const, text: 'Winter Tide', filter };
  expect(isBookViewRequest(request)).toBe(true);
  expect(isBookViewRequest({ ...request, filter: { and: [filter] } })).toBe(true);
  expect(isBookViewRequest({ ...request, filter: { and: [filter.and[0], { and: filter.and.slice(1) }] } })).toBe(true);
  expect(isBookViewRequest({ ...request, filter: { and: [{ or: filter.and }] } })).toBe(false);
  expect(isBookViewRequest({ ...request, filter: { and: [filter, { and: [] }] } })).toBe(false);
  expect(isBookViewRequest({ ...request, filter: { not: filter } })).toBe(false);
  expect(isBookViewRequest({ ...request, filter: { and: [...filter.and, { kind: { in: ['schema:Book'] } }] } })).toBe(
    false,
  );
  expect(isBookViewRequest({ ...request, text: { kind: 'not', child: { kind: 'term', value: 'Winter' } } })).toBe(
    false,
  );
  expect(isBookViewRequest({ ...request, kindCountLeaf: 1 })).toBe(false);
});
