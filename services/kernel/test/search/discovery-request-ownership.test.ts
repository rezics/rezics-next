import { composeSemanticAdapters } from '../../src/composition/semantic.ts';
import { composeSearchNativePorts } from '../../src/composition/search-native.ts';
import canonicalize from 'canonicalize';
import { createHash } from 'node:crypto';
import { parseText } from '@rezics/search-text';
import { afterEach, expect, spyOn, test } from 'bun:test';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { searchCardProperties, type DiscoveryFilterDocument, type FilterDocument } from '@rezics/filter';
import type { Pool } from 'pg';
import type { Access, AccessClient } from '../../src/request/access.ts';
import { ProblemError } from '../../src/http/problem.ts';
import { Admission } from '../../src/http/admission.ts';
import { createDefaultDiscoverySearch } from '../../src/search/default-discovery.ts';
import { createDiscoveryProducerEntry } from '../../src/composition/discovery.ts';
import { discoveryKindDirectory } from '../../src/search/discovery-registry.ts';
import { createDiscoveryRegistry } from '../../src/search/discovery-registry.ts';
import { compileDiscoveryCapture, currentDiscoveryFilter } from '../../src/search/discovery-filter.ts';
import {
  admitDiscoveryRequest,
  ownDiscoveryRequest,
  type MixedDiscoveryRequest,
} from '../../src/search/discovery-request.ts';
import { createDiscoverySearch } from '../../src/search/discovery-service.ts';
import { decodeSearchCursor, encodeDiscoveryCursor, encodeSearchCursor } from '../../src/search/cursor.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';
import { installPublicFilterCoveragePage } from '../../src/search/public-filter-coverage-page.ts';
import type {
  DiscoveryEngineHit,
  DiscoveryOwnerAdapterSlots,
  DiscoveryOwnerRegistry,
  DiscoveryReadContext,
  DiscoveryRegistry,
} from '../../src/search/discovery.ts';
import type {
  PublicCanonicalCaptureInput,
  PublicDiscoveryConsumerOperations,
  PublicFilterQueriedObservation,
} from '../../src/search/public-filter-consumer-contract.ts';
import type { PublicFilterSource } from '../../src/semantic/public-filter-source-contract.ts';
import * as accountDiscovery from '../../src/search/account-discovery.ts';
import * as ownerRegistry from '../../src/search/discovery-owner-registry.ts';
import * as hydration from '../../src/search/discovery-hydration.ts';
import * as publicRuntime from '../../src/search/public-runtime.ts';
import * as freshness from '../../src/search/freshness.ts';
import * as capability from '../../src/search/discovery-capability.ts';
import * as currentDiscovery from '../../src/search/discovery-current.ts';
import * as copyWork from '../../src/semantic/copy-work-application.ts';
import * as figures from '../../src/rating/public-figure-views.ts';

const now = 1_000;
const id = '018f0000-0000-7000-8000-00a000000001';
const keys = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(3)]]) };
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
const unused = async (): Promise<never> => {
  throw new Error('Unexpected producer operation');
};

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function registry(ownerAdapters?: DiscoveryOwnerAdapterSlots): DiscoveryRegistry & DiscoveryOwnerRegistry {
  return createDiscoveryRegistry({
    release: bundledRelease,
    semantic: {
      source: { read: unused, count: unused },
      hydrate: unused,
      icons: Object.fromEntries(Object.keys(bundledRelease.types).map((kind) => [kind, 'catalogue'])),
    },
    accounts: {
      source: {
        count: unused,
        page: unused,
        async read(partition) {
          return {
            partition,
            position: 7n,
            accounts: [{ id, accountKind: 'actor', handle: null, displayName: 'Reader', revision: 3n }],
          };
        },
      },
      async hydrate(ids) {
        return new Map(
          ids
            .filter((value) => value === id)
            .map((value) => [
              value,
              {
                id: value,
                accountKind: 'actor' as const,
                handle: null,
                displayName: 'Reader',
                automated: false,
                operatorId: null,
                avatar: null,
                verifiedAgent: null,
              },
            ]),
        );
      },
      labels: { en: 'Accounts' },
      icon: 'account',
    },
    ownerAdapters: ownerAdapters ?? {
      collection: {
        readiness: 'ready',
        adapter: {
          owner: 'commerce',
          kind: 'collection',
          metadata: { id: 'collection', labels: { en: 'Collections' }, icon: 'collection' },
          readCurrent: unused,
        },
      },
      review: { readiness: 'unavailable' },
      realm: { readiness: 'unavailable' },
      template: { readiness: 'unavailable' },
    },
  });
}

function registryFingerprint(directory: DiscoveryRegistry & Partial<DiscoveryOwnerRegistry>) {
  return createHash('sha256')
    .update(
      canonicalize({
        directory: discoveryKindDirectory(directory).map(({ kind, metadata }) => ({
          kind,
          domains: directory.domains?.(kind) ??
            directory.entries.find((entry) => entry.kind === kind)?.domains ?? ['text', 'kind'],
          metadata,
        })),
        omitted: directory.omittedKinds ?? [],
      })!,
    )
    .digest('hex');
}

test('Collection directory selection is canonical and bound to its native cursor', () => {
  const selection = {
    presentationKind: 'mixed',
    curator: id,
    subject: id,
    order: 'popular' as const,
  };
  const admitted = admitDiscoveryRequest(
    {
      representation: 'discovery-v1',
      filter: { and: [{ kind: { in: ['collection'] } }] },
      collectionDirectory: selection,
      limit: 24,
    },
    registry(),
    bundledRelease,
  );
  expect(admitted.collectionDirectory).toEqual(selection);
  expect(admitted.bindingRequest.collectionDirectory).toEqual(selection);
});

test('Collection directory admission rejects mutable curator labels', () => {
  const error = () =>
    admitDiscoveryRequest(
      {
        representation: 'discovery-v1',
        filter: { and: [{ kind: { in: ['collection'] } }] },
        collectionDirectory: { curator: '@mutable-name', order: 'recent' } as never,
      },
      registry(),
      bundledRelease,
    );
  expect(error).toThrow(ProblemError);
  try {
    error();
  } catch (caught) {
    expect((caught as ProblemError).errors).toEqual([
      { pointer: '/collectionDirectory/curator', code: 'invalid_format' },
    ]);
  }
});

function liveRequest(): MixedDiscoveryRequest & {
  filter: { kind: { in: string[] } };
  languages: string[];
  properties: string[];
  kindPage: { limit: number; cursor?: string };
} {
  return {
    representation: 'discovery-v1',
    text: 'kokoro',
    filter: { kind: { in: ['account'] } },
    sort: 'relevance',
    limit: 1,
    languages: ['en', 'fr'],
    properties: ['schema:author'],
    kindPage: { limit: 1 },
  };
}

test('general discovery admits a released inverse relation and carries it into native current capture', () => {
  const relation = Object.entries(bundledRelease.properties).find(
    ([, definition]) =>
      definition.datatype === 'wikibase-item' &&
      definition.relation &&
      definition.qualifiers?.some((property) => bundledRelease.properties[property]?.datatype === 'wikibase-item'),
  );
  expect(relation).toBeDefined();
  const [property, definition] = relation!;
  const qualifier = definition.qualifiers!.find(
    (candidate) => bundledRelease.properties[candidate]?.datatype === 'wikibase-item',
  )!;
  const inverse: FilterDocument = {
    statement: {
      property,
      inverse: true,
      in: [id],
      qualifiers: [{ property: qualifier, in: [id] }],
    },
  };
  const filter: DiscoveryFilterDocument = {
    and: [{ kind: { in: ['schema:Person'] } }, inverse],
  };
  const request: MixedDiscoveryRequest = {
    representation: 'discovery-v1',
    filter,
    limit: 1,
    kindPage: { limit: 1 },
  };
  const current = registry();
  const admitted = admitDiscoveryRequest(request, current, bundledRelease);
  expect(admitted.filter).toEqual(filter);
  expect(currentDiscoveryFilter(admitted.filter!, current, 'schema:Person', bundledRelease)).toEqual(inverse);
  const capture = compileDiscoveryCapture(
    {
      representation: 'discovery-v1',
      comparator: 'mixed-public-v1',
      filterDocument: admitted.filter,
      text: admitted.text,
      sort: admitted.sort,
      size: 2,
      pageSize: 1,
    },
    current,
    bundledRelease,
  );
  expect(capture.filterDocument).toEqual(filter);
  expect(JSON.stringify(capture.filter)).toContain('match_all');
});

function mutate(request: ReturnType<typeof liveRequest>) {
  request.text = 'mutated';
  request.filter.kind.in[0] = 'schema:Person';
  request.filter.kind.in.push('schema:Book');
  request.languages.reverse();
  request.languages.push('de');
  request.properties.push('schema:datePublished');
  request.cursor = 'forged-cursor';
  request.kindPage.limit = 8;
  request.kindPage.cursor = 'forged-kind';
}

test('a request copy owns structured credit qualifiers', () => {
  const qualifiers = [{ property: 'schema:author', value: 'original' }];
  const request = ownDiscoveryRequest({ representation: 'discovery-v1', creditQualifiers: qualifiers });
  qualifiers[0]!.value = 'changed';
  qualifiers.push({ property: 'schema:editor', value: 'new' });
  expect(request.creditQualifiers).toEqual([{ property: 'schema:author', value: 'original' }]);
});

function fixture() {
  const held: Array<ReturnType<typeof deferred>> = [];
  const seen: MixedDiscoveryRequest[] = [];
  const plans: PublicCanonicalCaptureInput[] = [];
  const consumer = {
    physicalTarget: 'discovery-unit',
    incarnation: 'incarnation',
    consumerGeneration: '1',
    projectionGeneration: '1',
    meaningDigest: 'meaning',
    readDefinition: 'definition',
    catalogue: null,
  };
  const queried: PublicFilterQueriedObservation = {
    consumer,
    snapshot: { kind: 'prepared', observation: 'observation', build: 'build', generation: 1n },
  };
  const operations = {
    capture: unused,
    captureDiscovery: unused,
    query: unused,
    queryDiscovery: unused,
    repairStep: unused,
    readStatus: unused,
    close: unused,
    async closeObservation() {},
  } as unknown as PublicDiscoveryConsumerOperations;
  let captureHold: ReturnType<typeof deferred> | undefined;
  installPublicFilterCoveragePage(operations, () => ({
    async capture(plan) {
      plans.push(structuredClone(plan));
      if (captureHold) await captureHold.promise;
      return { status: 'captured' as const, queried, repair: { consumer, job: 'job' }, cost };
    },
    query: unused,
    async queryDiscovery() {
      return {
        status: 'queried' as const,
        queried,
        execution: 'execution',
        start: { observation: 'start' },
        result: {
          hits: [
            {
              key: { owner: 'accounts' as const, kind: 'account' as const, route: 160, id },
              index: 'discovery-unit',
              sourcePosition: '7',
              revision: '3',
              matched: [],
              sort: [id],
            },
          ],
        },
        window: { positions: [0], examined: 1, exhausted: true },
        cost,
      };
    },
    async consume() {},
    async finish() {},
    async dispose() {},
    failure() {
      return { status: 'unavailable' as const, reason: 'observation_lost' as const, cost };
    },
  }));
  const current = registry();
  const search = createDiscoverySearch({
    consumer: operations,
    source: new Proxy({} as PublicFilterSource, {
      get() {
        throw new Error('Unexpected Source read');
      },
    }),
    keys,
    async resolve(request) {
      seen.push(structuredClone(request));
      const hold = held.shift();
      if (hold) await hold.promise;
      return { registry: current, release: bundledRelease, digest: bundledDigest };
    },
    now: () => now,
    asOf: async () => '2026-11-02T00:00:00.000Z',
  });
  const context: DiscoveryReadContext = {
    access: new Proxy({} as Access, {
      get() {
        throw new Error('Unexpected Access read');
      },
    }),
    actor: { kind: 'anonymous' },
    deadline: Date.now() + 30_000,
  };
  return {
    search,
    context,
    current,
    seen,
    plans,
    holdResolve() {
      const gate = deferred();
      held.push(gate);
      return gate;
    },
    holdCapture() {
      captureHold = deferred();
      return captureHold;
    },
  };
}

test('a discovery invocation owns its request before release resolution', async () => {
  const f = fixture();
  const request = liveRequest();
  const gate = f.holdResolve();
  const pending = f.search('anonymous', request, f.context);
  await Promise.resolve();
  mutate(request);
  gate.resolve();
  const page = await pending;
  expect(f.seen[0]).toMatchObject({
    text: 'kokoro',
    filter: { kind: { in: ['account'] } },
    languages: ['en', 'fr'],
    properties: ['schema:author'],
  });
  expect(f.seen[0]).not.toHaveProperty('cursor');
  expect(f.seen[0]?.kindPage).toEqual({ limit: 1 });
  expect(f.plans[0]).toMatchObject({
    boost: 'kokoro',
    filterDocument: { kind: { in: ['account'] } },
  });
  expect(page.kinds.values[0]).toMatchObject({ id: 'account', count: { kind: 'account', value: 1, exact: false } });

  const next = liveRequest();
  mutate(next);
  await expect(f.search('anonymous', next, f.context)).rejects.toMatchObject({
    code: 'invalid_request',
    errors: [{ pointer: '/kindPage/cursor', code: 'invalid_format' }],
  });
  expect(f.seen[1]).toMatchObject({
    text: 'mutated',
    filter: { kind: { in: ['schema:Person', 'schema:Book'] } },
    languages: ['fr', 'en', 'de'],
    properties: ['schema:author', 'schema:datePublished'],
    cursor: 'forged-cursor',
  });
});

test('capture-time mutation cannot change continuation selection or authenticated binding', async () => {
  const f = fixture();
  const request = liveRequest();
  const capture = f.holdCapture();
  const pending = f.search('anonymous', request, f.context);
  await Promise.resolve();
  mutate(request);
  capture.resolve();
  const page = await pending;
  expect(f.plans).toHaveLength(1);
  expect(f.plans[0]).toMatchObject({ boost: 'kokoro', filterDocument: { kind: { in: ['account'] } } });
  expect(page.kinds.values[0]).toMatchObject({ count: { kind: 'account', value: 1, exact: false } });

  const original = liveRequest();
  const admitted = admitDiscoveryRequest(original, f.current, bundledRelease);
  const registryDigest = registryFingerprint(f.current);
  const consumer = {
    physicalTarget: 'discovery-unit',
    incarnation: 'incarnation',
    consumerGeneration: '1',
    projectionGeneration: '1',
    meaningDigest: 'meaning',
    readDefinition: 'definition',
    catalogue: null,
  };
  const cursor = await encodeDiscoveryCursor(
    keys,
    {
      operation: 'subjects.search.discovery-v1',
      principal: 'anonymous',
      request: { ...admitted.bindingRequest, realmObservation: null },
    },
    {
      release: bundledDigest,
      registry: registryDigest,
      queried: {
        consumer,
        snapshot: { kind: 'prepared', observation: 'observation', build: 'build', generation: 1n },
      },
      after: [],
      retained: { execution: 'execution', consumed: 1 },
    },
    now,
  );
  const continued = liveRequest();
  continued.cursor = cursor;
  const gate = f.holdResolve();
  const continuation = f.search('anonymous', continued, f.context);
  await Promise.resolve();
  mutate(continued);
  continued.cursor = 'forged-cursor';
  gate.resolve();
  const next = await continuation;
  expect(next.hits).toHaveLength(1);
  expect(f.plans).toHaveLength(1);
});

test('malformed discovery requests stay on the existing invalid and unsupported boundaries', async () => {
  const f = fixture();
  const reject = async (request: MixedDiscoveryRequest, code: string, pointer: string) => {
    try {
      await f.search('anonymous', request, f.context);
      throw new Error('expected refusal');
    } catch (error) {
      expect(error).toBeInstanceOf(ProblemError);
      expect(error).toMatchObject({ code, errors: [{ pointer }] });
    }
  };
  await reject({ representation: 'discovery-v1', languages: 'en' as never }, 'invalid_request', '/languages');
  await reject({ representation: 'discovery-v1', kindPage: {} as never }, 'invalid_request', '/kindPage/limit');
  await reject({ representation: 'discovery-v1', text: parseText('-kokoro') }, 'unsupported_query', '/text');
  await reject(
    { representation: 'discovery-v1', filter: { kind: { in: ['absent'] } } },
    'unsupported_query',
    '/filter/kind/in/0',
  );
});

const spies: Array<{ mockRestore(): void }> = [];
afterEach(() => {
  for (const spy of spies.splice(0)) spy.mockRestore();
});

test('default discovery owns hydration languages and waits for registered metadata readers', async () => {
  const languages: Array<readonly string[] | undefined> = [];
  const serving: string[] = [];
  const gate = deferred();
  let metadataKinds: NonNullable<Awaited<ReturnType<typeof ownerRegistry.readDiscoveryScope>>>['metadataKinds'] = [];
  spies.push(
    spyOn(ownerRegistry, 'readDiscoveryPreparationScope').mockImplementation(async () => {
      await gate.promise;
      return {
        digest: bundledDigest,
        head: 1,
        release: bundledRelease,
        scope: {
          prefix: 'own-',
          generation: 1,
          uuid: 'index',
          incarnation: 'allocation',
          state: 'populating',
          capability: null,
          metadataKinds,
        },
      };
    }),
    spyOn(accountDiscovery, 'nativeDiscoveryRegistry').mockImplementation(
      async (_pool, _routeKey, _subjects, options) => {
        languages.push(options?.languages ? [...options.languages] : options?.languages);
        throw new Error('owned languages recorded');
      },
    ),
    spyOn(hydration, 'createNativeDiscoveryRegistry').mockImplementation((options) => {
      languages.push(options.languages ? [...options.languages] : options.languages);
      throw new Error('owned languages recorded');
    }),
  );
  const pool = { connect: unused, query: unused, options: { connectionString: '' } } as unknown as Pool;
  const access = { authorize: unused, authenticate: unused } as unknown as Access;
  composeSemanticAdapters();
  composeSearchNativePorts();
  const producers = createDiscoveryProducerEntry({
    clock: () => new Date(),
    pool,
    routeKey: new Uint8Array(32).fill(1),
    access,
    tokens: keys,
  });
  const discovery = createDefaultDiscoverySearch(
    {
      pool,
      deadlineNow: () => Date.now(),
      routeKey: new Uint8Array(32).fill(1),
      access,
      search: {
        request: async () => ({ status: 503, body: {} }),
        bulk: async () => ({ errors: true }),
      } as OpenSearch,
      prefix: 'own-',
      clock: () => new Date(now),
      keys,
      observeServing: ({ result }) => serving.push(result),
    },
    { ...producers, metadataProducers: {} },
  );
  try {
    const request = liveRequest();
    const pending = discovery.open('anonymous', request, {
      access,
      actor: { kind: 'anonymous' },
      deadline: Date.now() + 30_000,
    });
    await Promise.resolve();
    mutate(request);
    gate.resolve();
    await expect(pending).rejects.toMatchObject({ code: 'index_not_ready' });
    expect(languages).toEqual([['en', 'fr']]);

    metadataKinds = ['review'];
    await expect(
      discovery.open('anonymous', liveRequest(), {
        access,
        actor: { kind: 'anonymous' },
        deadline: Date.now() + 30_000,
      }),
    ).rejects.toMatchObject({ code: 'index_not_ready' });
    expect(serving.at(-1)).toBe('capability_changed');
    expect(languages).toHaveLength(1);
  } finally {
    await discovery.close();
  }
});

test('default Book Discovery finishes current authority before closing an exhausted PIT', async () => {
  const scope = {
    prefix: 'own-',
    generation: 1,
    uuid: 'index',
    incarnation: 'allocation',
    state: 'active',
    capability: null,
    metadataKinds: [] as Array<'review'>,
  };
  const consumer = {
    physicalTarget: 'own-discovery-g1',
    incarnation: 'index',
    consumerGeneration: '1',
    projectionGeneration: '1',
    meaningDigest: bundledDigest,
    readDefinition: 'definition',
    catalogue: null,
  };
  const queried = { consumer, snapshot: { kind: 'pit' as const, observation: 'book-observation', pit: 'book-pit' } };
  const calls: string[] = [];
  const deadline = Date.now() + 30_000;
  let releaseDigest = bundledDigest;
  let refuseCapability = false;
  let combinedClose = true;
  let holdFreshness: Promise<void> | undefined;
  let rankedHits: DiscoveryEngineHit[] = [];
  let queries = 0;
  const registryLanguages: (readonly string[] | undefined)[] = [];
  const captures: ('ordinary' | 'selected')[] = [];
  const finalClient = { query: unused } as AccessClient;
  const finalDispositions: ('close-exhausted' | 'keep-cursor' | undefined)[] = [];
  const operations: PublicDiscoveryConsumerOperations = {
    capture: unused,
    captureDiscovery: unused,
    query: unused,
    queryDiscovery: unused,
    repairStep: unused,
    readStatus: unused,
    close: unused,
    async closeObservation() {
      calls.push('close-observation');
    },
  };
  installPublicFilterCoveragePage(operations, () => {
    let disposed = false;
    const captured = () => ({ status: 'captured' as const, queried, repair: { consumer, job: 'job' }, cost });
    return {
      async capture() {
        captures.push('ordinary');
        return captured();
      },
      async captureBookFirstWindow() {
        captures.push('selected');
        return captured();
      },
      query: unused,
      async queryDiscovery() {
        queries++;
        return {
          status: 'queried',
          queried,
          execution: 'execution',
          start: { observation: 'start' },
          result: { hits: rankedHits },
          window: { positions: rankedHits.map((_, index) => index), examined: rankedHits.length, exhausted: true },
          cost,
        };
      },
      async consume() {},
      async finish(checkDisclosure, bookDisposition, preparePresentation) {
        expect(checkDisclosure).toBe(unused);
        finalDispositions.push(bookDisposition);
        const checkPresentation = await preparePresentation?.();
        calls.push('native-final');
        await checkPresentation?.(finalClient);
      },
      ...(combinedClose && {
        async closeExhausted() {
          calls.push('close-exhausted');
          disposed = true;
        },
      }),
      async dispose() {
        if (!disposed) {
          calls.push('dispose');
          disposed = true;
        }
      },
      failure: () => ({ status: 'unavailable', reason: 'observation_lost', cost }),
    };
  });
  const createRuntime = publicRuntime.createDefaultPublicFilterRuntime;
  spies.push(
    spyOn(ownerRegistry, 'readBookDiscoveryScope').mockImplementation(async () => ({
      scope,
      head: 1,
      release: bundledRelease,
      digest: releaseDigest,
    })),
    spyOn(hydration, 'createNativeDiscoveryRegistry').mockImplementation(() => registry()),
    spyOn(accountDiscovery, 'nativeDiscoveryRegistry').mockImplementation(async (_pool, _route, _source, options) => {
      registryLanguages.push(options?.languages);
      return {
        ...registry(options?.ownerAdapters),
        ...(options?.omittedKinds && { omittedKinds: options.omittedKinds }),
      };
    }),
    spyOn(publicRuntime, 'createDefaultPublicFilterRuntime').mockImplementation((config) => ({
      ...createRuntime(config),
      async openDiscovery(_registry, target, digest, _context, _queried, mode, selection) {
        expect(mode).toBe('book-view');
        if (!selection?.scope) throw Error('Expected the selected Book scope');
        expect(target).toBe(selection.scope);
        expect(digest).toBe(selection.digest);
        return operations;
      },
    })),
    spyOn(freshness, 'createFreshness').mockReturnValue({
      async current(context) {
        expect(context?.deadline).toBe(deadline);
        calls.push('freshness');
        await holdFreshness;
        return { asOf: new Date('2026-11-02T00:00:00.000Z'), behind: 0, catchingUp: false };
      },
    }),
    spyOn(capability, 'assertDiscoveryCapabilityBinding').mockImplementation(async () => {
      calls.push('capability');
      if (refuseCapability) throw new ProblemError('search_restart_required');
    }),
  );
  const pool = { connect: unused, query: unused, options: { connectionString: '' } } as unknown as Pool;
  const access = { authorize: unused, authenticate: unused } as unknown as Access;
  const config = {
    pool,
    access,
    routeKey: new Uint8Array(32).fill(1),
    deadlineNow: Date.now,
    prefix: scope.prefix,
    clock: () => new Date(now),
    keys,
    search: { request: unused, bulk: unused } as OpenSearch,
  };
  composeSemanticAdapters();
  composeSearchNativePorts();
  const reviewStarted = deferred();
  const releaseReview = deferred();
  let reviewState: 'ready' | 'preparing' | 'unavailable' = 'ready';
  let reviewFailure = false;
  let reviewReads = 0;
  let readReviewSample: (() => Promise<typeof reviewState>) | undefined;
  const producers = createDiscoveryProducerEntry({
    ...config,
    tokens: keys,
    reviewSource: {
      read: unused,
      hydrate: unused,
      count: unused,
      page: unused,
      async pageWithCut(partition, after, limit) {
        reviewReads++;
        expect([partition, after, limit]).toEqual([0, null, 1]);
        reviewStarted.resolve();
        await releaseReview.promise;
        if (reviewFailure) throw new Error('Review readiness transport failed');
        const state = readReviewSample ? await readReviewSample() : reviewState;
        return state === 'ready'
          ? { state: 'ready', partition, position: 0n, reviews: [], next: null }
          : { state, partition, position: 0n, reviews: [], next: null, missing: 'review-fixture' };
      },
    },
  });
  const bookProducers = {
    ...producers,
    metadataProducers: { review: { ...producers.metadataProducers.review!, pageCapabilityWitness: 'none' as const } },
  };
  const discovery = createDefaultDiscoverySearch(config, bookProducers);
  const request: MixedDiscoveryRequest = {
    representation: 'discovery-v1',
    text: 'book',
    limit: 1,
    kindPage: { limit: 1 },
    filter: {
      and: [
        { type: { in: ['schema:Book'] } },
        { statement: { property: 'schema:keywords', in: [id] } },
        { statement: { property: 'schema:wordCount', range: { unit: '1', gte: 100 } } },
      ],
    },
  };
  const readContext: DiscoveryReadContext = {
    access,
    actor: { kind: 'anonymous' },
    deadline,
    bookDisclosure: { check: unused, confirmed() {} },
  };
  const open = (input = request) => discovery.open('anonymous', input, readContext);
  try {
    const pending = open();
    void pending.catch(() => {});
    try {
      await Promise.race([reviewStarted.promise, pending]);
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect(queries).toBe(1);
      expect(calls).toEqual(['freshness']);
    } finally {
      releaseReview.resolve();
    }
    const read = await pending;
    const first = await read.search();
    expect(first).toMatchObject({
      hits: [],
      next: null,
      freshness: { state: 'current' },
      kinds: {
        omitted: [
          { id: 'collection', state: 'unavailable' },
          { id: 'realm', state: 'unavailable' },
          { id: 'review', state: 'preparing' },
        ],
      },
    });
    expect(calls).toEqual(['freshness']);
    await read.finish();
    await read.close();
    expect(calls).toEqual(['freshness', 'native-final', 'capability', 'close-exhausted']);
    expect(finalDispositions).toEqual(['close-exhausted']);
    expect(captures).toEqual(['selected']);

    const owners = await ownerRegistry.resolveDiscoveryOwnerAdapters(bookProducers, [], 'population');
    expect(first.kinds.omitted).toEqual([...owners.omittedKinds!]);
    const directory = { ...registry(owners.ownerAdapters), omittedKinds: owners.omittedKinds };
    const admitted = admitDiscoveryRequest({ ...request, languages: ['en'] }, directory, bundledRelease);
    const binding = {
      operation: 'subjects.search.discovery-v1',
      principal: 'anonymous' as const,
      request: { ...admitted.bindingRequest, realmObservation: null },
    };
    const digest = registryFingerprint(directory);
    const kindBinding = { ...binding, operation: binding.operation + '.kinds' };
    const kindFrontier = [bundledDigest, digest, first.kinds.values[0]!.id, canonicalize(consumer)!];
    expect(await decodeSearchCursor(keys, kindBinding, first.kinds.next!, now)).toMatchObject({
      ok: true,
      after: kindFrontier,
    });
    const retained = {
      release: bundledDigest,
      registry: digest,
      queried,
      after: [],
      retained: { execution: 'execution', consumed: 1 },
    };
    const continuations = [
      { ...request, cursor: await encodeDiscoveryCursor(keys, binding, retained, now) },
      { ...request, kindPage: { limit: 1, cursor: first.kinds.next! } },
    ];
    for (const next of continuations) {
      const continuation = await open(next);
      expect(await continuation.search()).toMatchObject({ kinds: { omitted: owners.omittedKinds }, next: null });
      await continuation.finish();
      await continuation.close();
    }
    expect(finalDispositions).toEqual(['close-exhausted', 'close-exhausted', undefined]);
    expect(captures).toEqual(['selected', 'ordinary']);

    const { properties } = searchCardProperties(bundledRelease, ['schema:Book']);
    const explicit = { ...binding, request: { ...binding.request, properties } };
    const explicitHitCursor = await encodeDiscoveryCursor(keys, explicit, retained, now);
    const explicitKindCursor = await encodeSearchCursor(
      keys,
      { ...explicit, operation: kindBinding.operation },
      { generation: 1, after: kindFrontier },
      now,
    );
    const explicitContinuations = [
      { ...request, properties, cursor: explicitHitCursor },
      { ...request, properties, kindPage: { limit: 1, cursor: explicitKindCursor } },
    ];
    for (const next of explicitContinuations) {
      const continuation = await open(next);
      expect((await continuation.search()).kinds.omitted).toEqual([...owners.omittedKinds!]);
      await continuation.finish();
      await continuation.close();
      const { properties: selected, ...withoutProperties } = next;
      await expect(open(withoutProperties)).rejects.toMatchObject({ code: 'invalid_request' });
      await expect(open({ ...next, properties: [...selected].reverse() })).rejects.toMatchObject({
        code: 'invalid_request',
      });
      await expect(open({ ...next, text: 'a different book' })).rejects.toMatchObject({ code: 'invalid_request' });
    }

    const beforeReleaseMove = queries;
    releaseDigest = bundledDigest + '-changed';
    for (const next of [...continuations, ...explicitContinuations])
      await expect(open(next)).rejects.toMatchObject({ code: 'search_restart_required' });
    expect(queries).toBe(beforeReleaseMove);
    releaseDigest = bundledDigest;

    // The omitted Review keeps the same displayed state, but its position changes.
    reviewState = 'preparing';
    const beforeRefusal = queries;
    for (const next of continuations)
      await expect(open(next)).rejects.toMatchObject({ code: 'search_restart_required' });
    expect(queries).toBe(beforeRefusal);
    reviewState = 'unavailable';
    scope.metadataKinds = ['review'];
    await expect(open()).rejects.toMatchObject({ code: 'index_not_ready' });
    expect(queries).toBe(beforeRefusal);
    scope.metadataKinds = [];
    reviewState = 'ready';

    calls.length = 0;
    reviewFailure = true;
    await expect(open()).rejects.toMatchObject({ code: 'index_not_ready' });
    expect(queries - beforeRefusal).toBe(1);
    expect(calls).toEqual(['freshness', 'dispose', 'close-observation']);
    reviewFailure = false;

    refuseCapability = true;
    for (const input of [request, continuations[0]!]) {
      calls.length = 0;
      const changed = await open(input);
      await changed.search();
      await expect(changed.finish()).rejects.toMatchObject({ code: 'search_restart_required' });
      await changed.close();
      expect(finalDispositions.at(-1)).toBe('close-exhausted');
      expect(calls).toEqual(['freshness', 'native-final', 'capability', 'dispose', 'close-observation']);
    }

    calls.length = 0;
    refuseCapability = false;
    combinedClose = false;
    const fallback = await open();
    await fallback.search();
    await fallback.finish();
    await fallback.close();
    expect(calls).toEqual(['freshness', 'native-final', 'capability', 'dispose', 'close-observation']);

    const previousAssemblies = registryLanguages.length;
    const previousReviewReads = reviewReads;
    for (const languages of [['en'], ['fr', 'en'], ['fr', 'en']]) {
      const repeated = await open({ ...request, languages });
      expect((await repeated.search()).kinds.omitted).toEqual([...owners.omittedKinds!]);
      await repeated.finish();
      await repeated.close();
    }
    expect(registryLanguages.slice(previousAssemblies)).toEqual([['fr', 'en']]);
    expect(reviewReads - previousReviewReads).toBe(3);

    calls.length = 0;
    combinedClose = true;
    const key = { owner: 'semantic', kind: 'schema:Book', route: 160, id } as const;
    rankedHits = [{ key, index: scope.uuid, sourcePosition: '1', revision: '1', matched: ['t0'], sort: [1, id] }];
    const currentStarted = deferred();
    const finishCurrent = deferred();
    const finishFreshness = deferred();
    const cardStarted = deferred();
    const finishCardOpen = deferred();
    const finishCardClose = deferred();
    const finishRatingClose = deferred();
    const bookFacts = { 'schema:wordCount': [{ kind: 'quantity' as const, amount: '120000', unit: '1' }] };
    let figureReads = 0;
    let updateFigure = false;
    let sharePresentation = false;
    let changeCard = false;
    let holdCardClose: Promise<void> | undefined = finishCardClose.promise;
    let holdRatingClose: Promise<void> | undefined = finishRatingClose.promise;
    let cardClosing = deferred();
    const figureView = (revision: string) =>
      new Map([
        [
          id,
          {
            revision,
            figure: {
              questionId: id,
              populationId: id,
              scale: { min: 0, max: 10, displayStep: 1 },
              count: 5,
              state: 'ready' as const,
              mean: 7,
              score: 6,
            },
          },
        ],
      ]);
    spies.push(
      spyOn(currentDiscovery, 'currentDiscoveryCandidates').mockImplementation(async (_registry, candidates) => {
        currentStarted.resolve();
        await finishCurrent.promise;
        return new Map(
          candidates.map((candidate) => [
            candidate,
            {
              key,
              summary: {
                kind: 'subject' as const,
                value: { id, type: key.kind, types: [key.kind], creativeWork: true, label: null, cover: null },
              },
            },
          ]),
        );
      }),
      spyOn(copyWork, 'prepareListPresentationFacts').mockImplementation(async (_deps, originals) => {
        if (!originals.length) return { finish: async () => new Map() };
        expect(originals).toEqual([id]);
        calls.push('card-open');
        cardStarted.resolve();
        await finishCardOpen.promise;
        return {
          async finish() {
            calls.push('card-close');
            cardClosing.resolve();
            await holdCardClose;
            return new Map([[id, { id, facts: bookFacts }]]);
          },
          ...(sharePresentation && {
            nativeClose() {
              return {
                provisional: new Map([[id, { id, facts: bookFacts }]]),
                async prepare() {
                  calls.push('card-prepare');
                  return async (client: AccessClient) => {
                    expect(client).toBe(finalClient);
                    calls.push('card-native');
                    return !changeCard;
                  };
                },
              };
            },
          }),
        };
      }),
      spyOn(figures, 'observePublicFigureViews').mockImplementation(async (_pool, ids) => {
        if (!ids.length) return new Map();
        expect(ids).toEqual([id]);
        const opening = ++figureReads === 1;
        calls.push(opening ? 'rating-open' : 'rating-close');
        if (!opening) await holdRatingClose;
        return figureView(updateFigure && !opening ? '2' : '1');
      }),
      spyOn(figures, 'readPublicFigureViews').mockImplementation(async (client, ids) => {
        expect(client).toBe(finalClient);
        expect(ids).toEqual([id]);
        calls.push('rating-native');
        return figureView(updateFigure ? '2' : '1');
      }),
    );
    holdFreshness = finishFreshness.promise;
    const page = discovery.search('anonymous', request, readContext);
    try {
      await Promise.race([currentStarted.promise, page]);
      expect(calls).toEqual(['freshness']);
      finishCurrent.resolve();
      finishFreshness.resolve();
      await Promise.race([cardStarted.promise, page]);
      expect(calls).toEqual(['freshness', 'card-open', 'rating-open']);
      finishCardOpen.resolve();
      await Promise.race([cardClosing.promise, page]);
      await new Promise<void>((resolve) => setImmediate(resolve));
      const closing = ['freshness', 'card-open', 'rating-open', 'card-close', 'rating-close'];
      expect(calls).toEqual(closing);
      finishCardClose.resolve();
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect(calls).toEqual(closing);
    } finally {
      finishCurrent.resolve();
      finishFreshness.resolve();
      finishCardOpen.resolve();
      finishCardClose.resolve();
      finishRatingClose.resolve();
      await page.catch(() => {});
    }
    const result = await page;
    expect(result).toMatchObject({ hits: [{ key, facts: bookFacts, figure: { mean: 7, score: 6 } }], next: null });
    expect(calls).toEqual([
      'freshness',
      'card-open',
      'rating-open',
      'card-close',
      'rating-close',
      'native-final',
      'capability',
      'close-exhausted',
    ]);
    figureReads = 0;
    const explicitPage = await discovery.search('anonymous', { ...request, properties }, readContext);
    expect(explicitPage.hits).toEqual(result.hits);
    expect(explicitPage.next).toBe(result.next);

    calls.length = 0;
    figureReads = 0;
    updateFigure = true;
    cardClosing = deferred();
    const changedCardClose = deferred();
    holdCardClose = changedCardClose.promise;
    holdRatingClose = undefined;
    const changedFigure = discovery.search('anonymous', request, readContext);
    void changedFigure.catch(() => {});
    try {
      await Promise.race([cardClosing.promise, changedFigure]);
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect(calls).toEqual(['freshness', 'card-open', 'rating-open', 'card-close', 'rating-close']);
    } finally {
      changedCardClose.resolve();
      await changedFigure.catch(() => {});
    }
    await expect(changedFigure).rejects.toMatchObject({
      code: 'search_restart_required',
    });
    expect(calls).toEqual([
      'freshness',
      'card-open',
      'rating-open',
      'card-close',
      'rating-close',
      'dispose',
      'close-observation',
    ]);

    sharePresentation = true;
    updateFigure = false;
    for (const input of [request, continuations[0]!]) {
      calls.length = 0;
      figureReads = 0;
      const composed = await discovery.search('anonymous', input, readContext);
      expect(composed.hits).toEqual(result.hits);
      expect(composed.next).toEqual(result.next);
      expect(calls.slice(0, 8)).toEqual([
        'freshness',
        'card-open',
        'rating-open',
        'card-prepare',
        'native-final',
        'card-native',
        'rating-native',
        'capability',
      ]);
      expect(figureReads).toBe(1);
    }

    for (const stale of ['card', 'rating']) {
      changeCard = stale === 'card';
      updateFigure = stale === 'rating';
      calls.length = 0;
      figureReads = 0;
      await expect(discovery.search('anonymous', continuations[0]!, readContext)).rejects.toMatchObject({
        code: 'search_restart_required',
      });
      expect(calls).not.toContain('capability');
      expect(calls).toContain('card-native');
      expect(calls.includes('rating-native')).toBe(stale === 'rating');
    }

    scope.metadataKinds = ['review'];
    rankedHits = [];
    const published = await ownerRegistry.resolveDiscoveryOwnerAdapters(bookProducers, ['review'], 'population');
    const publishedRegistry = { ...registry(published.ownerAdapters), omittedKinds: published.omittedKinds };
    const publishedRequest = admitDiscoveryRequest(
      { ...request, languages: ['en'] },
      publishedRegistry,
      bundledRelease,
    );
    const publishedCursor = await encodeDiscoveryCursor(
      keys,
      { ...binding, request: { ...publishedRequest.bindingRequest, realmObservation: null } },
      { ...retained, registry: registryFingerprint(publishedRegistry) },
      now,
    );

    for (const input of [request, { ...request, cursor: publishedCursor }]) {
      const admission = new Admission({ permits: 2, reserved: 0, queue: 8, returning: 3 });
      const parked = deferred();
      const lateParked = deferred();
      const probes = Array.from({ length: 3 }, () => ({ entered: deferred(), complete: deferred() }));
      let samples = 0;
      let followers = 0;
      const before = queries;
      const previousCalls = calls.length;
      readReviewSample = async () => {
        const index = samples++;
        const probe = probes[index];
        if (!probe) throw new Error('Unexpected duplicate Review observation');
        probe.entered.resolve();
        await probe.complete.promise;
        return index === 2 ? 'unavailable' : 'ready';
      };
      const submit = (term: string) => {
        const job = { deadline };
        return admission.run('normal', job, (permit) =>
          discovery.search('anonymous', input.cursor ? input : { ...input, text: term }, {
            ...readContext,
            bookOwnerAdmission: {
              job,
              wait: (work, options) => {
                followers++;
                if (followers === 2) parked.resolve();
                if (followers === 3) lateParked.resolve();
                return permit(work, options);
              },
            },
          }),
        );
      };
      const pending: Promise<unknown>[] = [];
      try {
        const leader = submit('book');
        pending.push(leader);
        await Promise.race([probes[0]!.entered.promise, leader]);
        const one = submit('first title');
        const two = submit('second title');
        pending.push(one, two);
        await Promise.race([parked.promise, probes[1]!.entered.promise, one, two]);
        expect(samples).toBe(1);
        expect(admission.running.normal).toBe(1);
        expect(await admission.run('normal', { deadline }, () => 'independent')).toBe('independent');
        probes[0]!.complete.resolve();
        await Promise.race([probes[1]!.entered.promise, one, two]);
        await leader;
        expect(queries).toBe(before + 1);

        const late = submit('third title');
        pending.push(late);
        const refused = expect(late).rejects.toMatchObject({ code: 'index_not_ready' });
        await Promise.race([lateParked.promise, late]);
        probes[1]!.complete.resolve();
        await Promise.all([one, two]);
        await probes[2]!.entered.promise;
        expect(queries).toBe(before + 3);
        probes[2]!.complete.resolve();
        await refused;
        expect(samples).toBe(3);
        expect(queries).toBe(before + 3);
        expect(calls.slice(previousCalls).filter((call) => call === 'native-final')).toHaveLength(3);
        expect(calls.slice(previousCalls).filter((call) => call === 'capability')).toHaveLength(3);
      } finally {
        for (const probe of probes) probe.complete.resolve();
        await Promise.allSettled(pending);
      }
    }
  } finally {
    await discovery.close();
  }
});
