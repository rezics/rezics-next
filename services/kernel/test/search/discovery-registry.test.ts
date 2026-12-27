import { expect, spyOn, test } from 'bun:test';
import type { Release } from '@rezics/definitions';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import release from '../../../../packages/definitions/release/rezics.json';
import subjectsMapping from '../../db/search/indices/subjects.json';
import {
  bookFilterPopulationPlan,
  defaultHomeDiscoveryPlan,
  isBookFilterPopulationCapture,
} from '../../src/search/discovery-candidate-coverage.ts';
import { compileDiscoveryCapture, compileDiscoveryConsumerCapture } from '../../src/search/discovery-filter.ts';
import { createPublicFilterConsumerOperations } from '../../src/search/public-filter-consumer.ts';
import { createSearchSourceBindingAdapter } from '../../src/search/source-binding-adapter.ts';
import type { PublicFilterSource } from '../../src/semantic/public-filter-source-contract.ts';
import type { PublicFilterSourceBootstrapBinding } from '../../src/semantic/public-filter-source-binding.ts';
import * as custodyModule from '../../src/search/public-filter-custody.ts';
import * as nativeBindings from '../../src/search/native-bindings.ts';
import { openPublicFilterCoveragePage } from '../../src/search/public-filter-coverage-page.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';
import {
  discoveryBulkBody,
  discoveryDocumentActions,
  discoveryDocumentId,
  discoveryIndexDefinition,
  parseDiscoveryDocumentId,
  parseDiscoveryHitIdentity,
  validateDiscoveryDocument,
} from '../../src/search/discovery-documents.ts';
import {
  createDiscoveryRegistry,
  discoveryFilterApplicability,
  discoveryKindDirectory,
  discoveryDomain,
  evaluateDiscoveryCondition,
  validateKindCountEvidence,
} from '../../src/search/discovery-registry.ts';
import type {
  DiscoveryCondition,
  DiscoveryKey,
  DiscoveryRegistryOptions,
  IndexedAccount,
} from '../../src/search/discovery.ts';
import { documentActions } from '../../src/search/document.ts';
import type { IndexedSubject } from '../../src/search/source.ts';

const nativeId = '018f0000-0000-7000-8000-00a000000001';
const partition = 10;
const route = 160;
const position = 9_007_199_254_740_997n;
const revision = 9_007_199_254_740_995n;
const noRead = async (): Promise<never> => {
  throw new Error('Document construction must not call a source or hydrate profiles');
};
const options: DiscoveryRegistryOptions = {
  release: release as Release,
  semantic: {
    source: { read: noRead, count: noRead },
    hydrate: noRead,
    icons: Object.fromEntries(Object.keys(release.types).map((kind) => [kind, 'catalogue'])),
  },
  accounts: {
    source: { read: noRead, count: noRead, page: noRead },
    hydrate: noRead,
    labels: { en: 'Accounts' },
    icon: 'account',
  },
};
const registry = createDiscoveryRegistry(options);
const registryWithCollection = createDiscoveryRegistry({
  ...options,
  ownerAdapters: {
    collection: {
      readiness: 'ready',
      adapter: {
        owner: 'commerce',
        kind: 'collection',
        metadata: { id: 'collection', labels: { en: 'Collection' }, icon: 'collection' },
        readCurrent: noRead,
      },
    },
    review: { readiness: 'unavailable' },
    realm: { readiness: 'unavailable' },
    template: { readiness: 'unavailable' },
  },
});
const accountKey: DiscoveryKey = { owner: 'accounts', kind: 'account', route, id: nativeId };
const personKey: DiscoveryKey = { owner: 'semantic', kind: 'schema:Person', route, id: nativeId };
const account = (handle: string | null): IndexedAccount => ({
  id: nativeId,
  accountKind: 'actor',
  handle,
  displayName: '静かな Reader',
  revision,
});
const subject: IndexedSubject = {
  id: nativeId,
  type: 'schema:Person',
  visibility: 'visible',
  redirect: null,
  securityRevision: 3,
  labels: [{ language: 'en', value: 'Current Person' }],
  aliases: [{ language: 'ja', value: '別名' }],
  descriptions: [{ language: 'en', value: 'Public description' }],
  statements: [{ property: 'schema:inLanguage', value: 'en', facet: { kind: 'code' } }],
};

test('Home narrows only Subject candidates while other mixed owners and catalogue searches keep their scope', () => {
  const home = defaultHomeDiscoveryPlan(registry);
  assert.ok(home);
  const { feedIntroductions, ...ordinary } = home;
  expect(feedIntroductions).toBe('subjects');
  const population = compileDiscoveryCapture(ordinary, registry, bundledRelease).filter;
  const subject = { term: { owner: 'semantic' } };
  const placement = { prefix: { statements: 'rezics:aboutPost=/posts/' } };
  expect(compileDiscoveryCapture(home, registry, bundledRelease).filter).toEqual({
    bool: { filter: [population, { bool: { filter: [subject, placement] } }] },
  });
  const mixed = defaultHomeDiscoveryPlan(registry, 'mixed');
  assert.ok(mixed);
  expect(mixed).toEqual({ ...home, feedIntroductions: 'mixed' });
  expect(compileDiscoveryCapture(mixed, registry, bundledRelease).filter).toEqual({
    bool: {
      filter: [
        population,
        { bool: { should: [{ bool: { must_not: [subject] } }, placement], minimum_should_match: 1 } },
      ],
    },
  });
});

test('one worker enrollment covers intrinsic order while visitor requests keep exact dependencies', async () => {
  const book = bookFilterPopulationPlan(registry, bundledRelease);
  const home = defaultHomeDiscoveryPlan(registry);
  assert.ok(book && home);
  const title = '海風航誌';
  const { populationCoverage, ...request } = book;
  assert.equal(populationCoverage, 'intrinsic-v2');
  const visitor = {
    ...request,
    filterDocument: {
      and: [
        { type: { in: ['schema:Book'] } },
        { statement: { property: 'schema:keywords', in: [nativeId] } },
        { statement: { property: 'schema:wordCount', range: { gte: 100_000, unit: '1' } } },
      ],
    },
    text: { kind: 'term', value: title },
    boost: title,
    size: 21,
    pageSize: 10,
  } satisfies typeof book;
  const adapter = createSearchSourceBindingAdapter();
  const dependencies = (plan: typeof book) =>
    adapter.deriveDependencyKeys(
      { release: bundledRelease, digest: bundledDigest },
      compileDiscoveryCapture(plan, registry, bundledRelease),
    );
  const matchesBook = (plan: typeof book) =>
    isBookFilterPopulationCapture(compileDiscoveryCapture(plan, registry, bundledRelease), registry, bundledRelease);
  expect(matchesBook(book)).toBe(true);
  expect(matchesBook(home)).toBe(false);
  expect(matchesBook(visitor)).toBe(false);
  expect(matchesBook({ ...book, text: visitor.text })).toBe(false);
  const bookKeys = dependencies(book);
  const homeKeys = dependencies(home);
  const bookOrder = { kind: 'order', order: 'relevance' } as const;
  const homeField = { kind: 'field', field: 'name_sort' } as const;
  const visitorKeys = dependencies(visitor);
  expect(visitorKeys).toEqual(dependencies(request));
  expect(visitorKeys).not.toContainEqual(homeField);
  expect(visitorKeys).not.toContainEqual({ kind: 'order', order: 'name' });
  expect(matchesBook(request)).toBe(false);
  for (const key of [...homeKeys, ...visitorKeys]) expect(bookKeys).toContainEqual(key);
  const placement = { kind: 'property', property: 'rezics:aboutPost' };
  expect(homeKeys).toContainEqual(placement);
  for (const scope of ['subjects', 'mixed'] as const) {
    const root = defaultHomeDiscoveryPlan(registry, scope);
    assert.ok(root);
    const open = dependencies(root);
    expect(root.text).toBeUndefined();
    const term = { kind: 'term', value: title } as const;
    for (const text of [term, { kind: 'not', child: term } as const])
      expect(dependencies({ ...root, text })).toEqual(open);
    // A plain explicit kind or interior window remains a narrower child.
    const filtered = dependencies({ ...root, filterDocument: { kind: { in: ['schema:Book'] } } });
    const after = dependencies({ ...root, after: [nativeId, '', ''] });
    expect(filtered).toEqual(after);
    expect(filtered).toContainEqual(placement);
    expect(filtered).not.toContainEqual({ kind: 'field', field: 'descriptions' });
  }
  expect(visitorKeys).not.toContainEqual(placement);
  const genre = { kind: 'property', property: 'schema:genre' };
  expect(visitorKeys).not.toContainEqual(genre);
  expect(homeKeys).not.toContainEqual(genre);
  for (const property of ['schema:keywords', 'schema:genre']) {
    const shelf = {
      ...request,
      text: undefined,
      sort: 'name',
      size: 21,
      pageSize: 10,
      filterDocument: { and: [{ type: { in: ['schema:Book'] } }, { statement: { property, in: [nativeId] } }] },
    } satisfies typeof book;
    const shelfKeys = dependencies(shelf);
    expect(shelfKeys).toContainEqual({ kind: 'property', property });
    expect(shelfKeys).not.toContainEqual(placement);
    expect(shelfKeys).not.toContainEqual(bookOrder);
    expect(matchesBook(shelf)).toBe(false);
    for (const key of shelfKeys) expect(bookKeys).toContainEqual(key);
  }
  const { descendingId, ...catalogue } = home;
  expect(descendingId).toBe(true);
  expect(home.sort).toBe('id');
  const kind = {
    ...catalogue,
    sort: 'name',
    filterDocument: { kind: { in: ['schema:Person'] } },
    size: 13,
    pageSize: 6,
  } satisfies typeof book;
  const kindKeys = dependencies(kind);
  expect(kindKeys).toContainEqual(placement);
  expect(kindKeys).toContainEqual(homeField);
  expect(kindKeys).toContainEqual({ kind: 'order', order: 'name' });
  expect(() => dependencies({ ...kind, populationCoverage })).toThrow('Invalid mixed population coverage');
  expect(bookKeys).toContainEqual(bookOrder);
  expect(homeKeys).not.toContainEqual(bookOrder);
  expect(homeKeys).not.toContainEqual(homeField);
  expect(homeKeys).not.toContainEqual({ kind: 'order', order: 'name' });
  expect(bookKeys).toContainEqual(homeField);
  expect(bookKeys).toContainEqual({ kind: 'order', order: 'name' });

  let directoryReads = 0;
  const observedRegistry = {
    ...registry,
    get entries() {
      directoryReads++;
      return registry.entries;
    },
  };
  const meaning = { release: bundledRelease, digest: bundledDigest };
  const canonical = compileDiscoveryCapture(visitor, registry, meaning.release);
  compileDiscoveryConsumerCapture(visitor, meaning, observedRegistry);
  const oneCompilation = directoryReads;
  expect(oneCompilation).toBeGreaterThan(0);
  directoryReads = 0;
  let resolved = 0;
  const context = { deadline: Date.now() + 10_000 };
  const consumer = await createPublicFilterConsumerOperations({
    pool: { connect: noRead, query: noRead } as unknown as Pool,
    source: {} as PublicFilterSource,
    binding: {
      async resolve({ capture }) {
        resolved++;
        expect(capture).toEqual(canonical);
        return {
          status: 'unready',
          reason: 'definition_missing',
          cost: {
            inputKeys: 0,
            candidates: 0,
            accessPoints: 0,
            dependencyPoints: 0,
            engineSearches: 0,
            engineIteratorSteps: 0,
            outputSlots: 0,
            resultWrites: 0,
            frontierWrites: 0,
          },
        };
      },
      join: noRead,
    },
    registry: observedRegistry,
    search: { request: noRead, bulk: noRead },
    clock: () => new Date(),
    context,
    physicalTarget: 'book-discovery-g1',
    meaning,
  });
  try {
    await consumer.captureDiscovery({ plan: visitor, snapshot: 'pit' }, context);
    expect(directoryReads).toBe(oneCompilation);
    const forged = { ...visitor, query: { match_all: {} } };
    await expect(consumer.captureDiscovery({ plan: forged, snapshot: 'pit' }, context)).rejects.toThrow(
      'Compiled mixed evidence disagrees with the admitted root',
    );
    expect(resolved).toBe(1);
  } finally {
    await consumer.close();
  }
});

test('refinement applicability comes from registered domains for the selected population', () => {
  const directory = discoveryKindDirectory(registry);
  expect(discoveryKindDirectory(registry)).toBe(directory);
  expect(directory.every(Object.isFrozen)).toBe(true);
  expect(directory.some(({ kind }) => kind === 'collection')).toBe(false);
  expect(discoveryKindDirectory(registryWithCollection).some(({ kind }) => kind === 'collection')).toBe(true);
  expect(discoveryFilterApplicability(registry, ['schema:Person'])).toEqual({ type: 'all', statement: 'all' });
  expect(discoveryFilterApplicability(registryWithCollection, ['collection'])).toEqual({
    type: 'none',
    statement: 'none',
  });
  expect(discoveryFilterApplicability(registryWithCollection, ['collection', 'schema:Person'])).toEqual({
    type: 'partial',
    statement: 'partial',
  });
  expect(discoveryFilterApplicability(registry)).toEqual({ type: 'partial', statement: 'partial' });
  expect(discoveryFilterApplicability(registry, null)).toEqual({ type: 'unknown', statement: 'unknown' });
});

// These tests exercise the real registry and pure document boundary; they do not certify a native mixed population.
test('released catalogue kinds and Account have independent tagged identities and closed owner/route dispatch', () => {
  expect(registry.entries.map((entry) => entry.kind)).toEqual([...Object.keys(release.types), 'account']);
  expect(registry.get('schema:Person')).toMatchObject({ owner: 'semantic', summary: 'subject' });
  expect(registry.get('account')).toMatchObject({ owner: 'accounts', summary: 'account', domains: ['text', 'kind'] });
  expect(registry.get('schema:Person').metadata.labels).toEqual(release.types['schema:Person'].labels);
  expect(Object.isFrozen(registry.entries)).toBe(true);
  expect(Object.isFrozen(registry.get('account').metadata.labels)).toBe(true);
  const accountId = discoveryDocumentId(registry, accountKey);
  const personId = discoveryDocumentId(registry, personKey);
  expect(accountId).not.toBe(personId);
  expect(parseDiscoveryDocumentId(registry, accountId)).toEqual(accountKey);
  expect(parseDiscoveryDocumentId(registry, personId)).toEqual(personKey);
  expect(() => parseDiscoveryDocumentId(registry, nativeId)).toThrow();
  expect(() => parseDiscoveryDocumentId(registry, personId.replace('%3A', '%3a'))).toThrow();
  expect(() => registry.get('unregistered')).toThrow();
  expect(() => registry.key({ ...accountKey, route: route + 1 })).toThrow();
  expect(() => registry.key({ ...personKey, owner: 'accounts', kind: 'account', route: 0 })).toThrow();
  expect(() => registry.key({ ...personKey, kind: 'account' })).toThrow();
  expect(() =>
    createDiscoveryRegistry({
      ...options,
      release: { ...options.release, types: { account: options.release.types['schema:Person']! } },
    }),
  ).toThrow();
  const removed = discoveryDocumentActions(
    registry,
    {
      owner: 'accounts',
      snapshot: { partition, position, accounts: [] },
    },
    [accountKey],
  );
  expect(removed).toEqual([{ op: 'delete', id: accountId, version: position }]);
  expect(removed[0]!.id).not.toBe(personId);
  expect(() =>
    discoveryDocumentActions(
      registry,
      {
        owner: 'accounts',
        snapshot: { partition, position, accounts: [] },
      },
      [personKey],
    ),
  ).toThrow();
});

test('Account handled and handleless projections exclude every private/profile field and preserve exact native versions', () => {
  for (const handle of ['reader', null]) {
    // An invalid native claim is projected by its owner as null. The registry does not re-verify claims.
    const native = {
      ...account(handle),
      biography: 'private biography',
      oldHandles: ['former'],
      email: 'private@example.test',
      operatorId: nativeId,
      profile: { public: false },
      avatar: { media: nativeId },
      verifiedAgent: subject,
      authnFenceReason: 'secret reason',
      automated: true,
    };
    const [action] = discoveryDocumentActions(
      registry,
      {
        owner: 'accounts',
        snapshot: { partition, position, accounts: [native] },
      },
      [accountKey, accountKey],
    );
    if (action?.op !== 'index') throw new Error('Expected an Account document');
    expect(action.document).toEqual({
      document_format: 1,
      identity: discoveryDocumentId(registry, accountKey),
      owner: 'accounts',
      kind: 'account',
      route,
      partition,
      id: nativeId,
      source_position: position.toString(),
      account_kind: 'actor',
      handle,
      display_name: '静かな Reader',
      revision: revision.toString(),
      names: handle === null ? ['静かな Reader'] : ['静かな Reader', handle],
      descriptions: [],
      name_sort: '静かな Reader',
    });
    expect(action.version).toBe(position);
    expect(parseDiscoveryHitIdentity(registry, { _id: action.id, _source: action.document })).toEqual(accountKey);
    expect(() => validateDiscoveryDocument(registry, { ...action.document, match_atoms: [] })).toThrow();
    expect(() =>
      parseDiscoveryHitIdentity(registry, {
        _id: discoveryDocumentId(registry, personKey),
        _source: action.document,
      }),
    ).toThrow();
    for (const field of [
      'biography',
      'oldHandles',
      'email',
      'operatorId',
      'profile',
      'avatar',
      'verifiedAgent',
      'authnFenceReason',
      'names',
    ]) {
      expect(() => validateDiscoveryDocument(registry, { ...action.document, [field]: 'forbidden' })).toThrow();
    }
    const body = discoveryBulkBody(registry, 'test-discovery-g1', [action]);
    expect(body).toContain(`"version":${position.toString()}`);
    expect(body).toContain(`"revision":"${revision.toString()}"`);
    expect(body).not.toContain('private');
    expect(body.split('\n')).toHaveLength(3);
  }
  expect(() =>
    discoveryDocumentActions(
      registry,
      {
        owner: 'accounts',
        snapshot: { partition: partition + 1, position, accounts: [account(null)] },
      },
      [accountKey],
    ),
  ).toThrow();
  expect(() =>
    discoveryDocumentActions(
      registry,
      {
        owner: 'accounts',
        snapshot: { partition, position, accounts: [account(null), account(null)] },
      },
      [accountKey],
    ),
  ).toThrow();
  expect(() =>
    discoveryDocumentActions(
      registry,
      {
        owner: 'accounts',
        snapshot: {
          partition,
          position,
          accounts: [{ ...account(null), revision: Number(revision) as unknown as bigint }],
        },
      },
      [accountKey],
    ),
  ).toThrow();
});

test('Account-domain negation preserves not-applicable and incomplete evidence; Subject domains keep their truth', () => {
  for (const domain of ['type', 'statement', 'owner', 'collection', 'zone', 'realm'] as const) {
    const condition: DiscoveryCondition = { not: { domain, value: { in: ['anything'] } } };
    expect(discoveryDomain(registry, 'account', domain)).toBe('not_applicable');
    expect(
      evaluateDiscoveryCondition(registry, 'account', condition, () => {
        throw new Error('Unsupported owner domain was evaluated');
      }),
    ).toBe('not_applicable');
    expect(evaluateDiscoveryCondition(registry, 'schema:Person', condition, () => false)).toBe(true);
    expect(evaluateDiscoveryCondition(registry, 'account', { not: condition }, () => false)).toBe('not_applicable');
  }
  expect(
    evaluateDiscoveryCondition(registry, 'account', { not: { domain: 'text', value: 'reader' } }, () => 'not_proven'),
  ).toBe('not_proven');
  expect(
    evaluateDiscoveryCondition(
      registry,
      'account',
      {
        and: [{ domain: 'kind', value: ['account'] }, { not: { domain: 'statement', value: {} } }],
      },
      () => true,
    ),
  ).toBe('not_applicable');
  expect(() =>
    evaluateDiscoveryCondition(
      registry,
      'account',
      {
        or: [
          { domain: 'text', value: 'reader' },
          { domain: 'email' as never, value: 'secret' },
        ],
      },
      () => true,
    ),
  ).toThrow();
  expect(validateKindCountEvidence(registry, { kind: 'account', value: 0, exact: true })).toEqual({
    kind: 'account',
    value: 0,
    exact: true,
  });
  expect(validateKindCountEvidence(registry, { kind: 'account', unavailable: true })).toEqual({
    kind: 'account',
    unavailable: true,
  });
  expect(validateKindCountEvidence(registry, { kind: 'account', value: 2, exact: false })).toEqual({
    kind: 'account',
    value: 2,
    exact: false,
  });
  expect(() => validateKindCountEvidence(registry, { kind: 'account', value: 0, exact: false })).toThrow();
  expect(validateKindCountEvidence(registryWithCollection, { kind: 'collection', value: 1, exact: false })).toEqual({
    kind: 'collection',
    value: 1,
    exact: false,
  });
  expect(validateKindCountEvidence(registryWithCollection, { kind: 'collection', unavailable: true })).toEqual({
    kind: 'collection',
    unavailable: true,
  });
  expect(() => validateKindCountEvidence(registryWithCollection, { kind: 'review', unavailable: true })).toThrow();
});

test('canonical Discovery preserves Subject projection and owner identity on the adopted analyzer', () => {
  const snapshot = { partition, position, subjects: [subject] };
  const counts = new Map([[nativeId, 4]]);
  const [legacy] = documentActions(snapshot, [nativeId], counts);
  const [mixed] = discoveryDocumentActions(registry, { owner: 'semantic', snapshot }, [personKey], counts);
  if (legacy?.op !== 'index' || mixed?.op !== 'index') throw new Error('Expected Subject documents');
  expect(mixed.document).toEqual({
    ...legacy.document,
    document_format: 1,
    identity: discoveryDocumentId(registry, personKey),
    owner: 'semantic',
    kind: subject.type,
    route,
    source_position: position.toString(),
  });
  expect(legacy.id).toBe(nativeId);
  expect(mixed.id).toBe(discoveryDocumentId(registry, personKey));
  expect(parseDiscoveryHitIdentity(registry, { _id: mixed.id, _source: mixed.document })).toEqual(personKey);
  const atom = { field: 'title', language: 'en', value: 'Harbor' };
  expect(validateDiscoveryDocument(registry, { ...mixed.document, match_atoms: [atom] })).toHaveProperty(
    'match_atoms',
    [atom],
  );
  for (const match_atoms of [[{ ...atom, private: true }], [{ ...atom, field: 'internal' }], Array(129).fill(atom)]) {
    expect(() => validateDiscoveryDocument(registry, { ...mixed.document, match_atoms })).toThrow();
  }
  for (const hidden of [
    { ...subject, visibility: 'hidden' as const },
    { ...subject, redirect: nativeId },
  ]) {
    expect(
      discoveryDocumentActions(
        registry,
        {
          owner: 'semantic',
          snapshot: { partition, position, subjects: [hidden] },
        },
        [personKey],
      ),
    ).toEqual([{ op: 'delete', id: mixed.id, version: position }]);
  }
  const mapping = discoveryIndexDefinition();
  // Both indices share analysis and indexing cadence. Their sort layouts serve different orders.
  const { analysis, number_of_shards, number_of_replicas, refresh_interval } = subjectsMapping.settings;
  expect(mapping.settings).toEqual({ analysis, number_of_shards, number_of_replicas, refresh_interval });
  expect(subjectsMapping.settings['index.sort.field']).toEqual(['name_sort', 'id']);
  expect(mapping.mappings.dynamic).toBe('strict');
  expect(mapping.mappings._meta.discovery_document_format).toBe(1);
  // Only Subject names carry a typeahead index. Public Account names keep the exact field.
  const { copy_to: _copy, fields, ...names } = subjectsMapping.mappings.properties.names;
  const nameMapping = { ...names, fields: { exact: fields.exact } };
  expect(mapping.mappings.properties.handle).toEqual(nameMapping);
  expect(mapping.mappings.properties.display_name).toEqual(nameMapping);
  expect(mapping.mappings.properties.revision).toEqual({ type: 'keyword' });
  expect(mapping.mappings.properties.source_position).toEqual({ type: 'keyword' });
  for (const field of ['biography', 'email', 'old_handles', 'operator', 'avatar', 'verification', 'authn_fence_reason'])
    expect(mapping.mappings.properties).not.toHaveProperty(field);
});

test('a mounted Book first page owns its combined grant through refusal and response loss', async () => {
  const book = bookFilterPopulationPlan(registry, bundledRelease);
  assert.ok(book);
  const { populationCoverage: _populationCoverage, ...request } = book;
  const visitor = {
    ...request,
    filterDocument: {
      and: [
        { type: { in: ['schema:Book'] } },
        { statement: { property: 'schema:keywords', in: [nativeId] } },
        { statement: { property: 'schema:wordCount', range: { gte: 100_000, unit: '1' } } },
      ],
    },
    text: { kind: 'term', value: '海風航誌' },
    size: 5,
    pageSize: 2,
  } satisfies typeof book;
  const meaning = { release: bundledRelease, digest: bundledDigest };
  const source = {} as PublicFilterSource;
  const context = { deadline: Date.now() + 10_000 };
  const publication = crypto.randomUUID();
  const registration = { partition: 0, id: 'a'.repeat(64) };
  const readDefinition = crypto.randomUUID();
  const configuration = crypto.randomUUID();
  const identity = { id: crypto.randomUUID(), partition: 0, epoch: 1, configuration };
  const target = {
    prefix: 'book-',
    generation: 1,
    uuid: 'book-index',
    incarnation: crypto.randomUUID(),
    physicalTarget: 'book-discovery-g1',
  } as const;
  const consumer = {
    physicalTarget: target.physicalTarget,
    incarnation: target.uuid,
    readDefinition,
    projectionGeneration: readDefinition,
    consumerGeneration: configuration,
    meaningDigest: meaning.digest,
    catalogue: null,
  };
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
    statements: 0,
    rows: 0,
    bytes: 0,
    engineRequests: 0,
  };
  const binding: PublicFilterSourceBootstrapBinding = {
    async resolve({ capture }) {
      return {
        status: 'resolved',
        definition: { source: identity, readDefinition, meaning, capture, dependencyKeys: [] },
        cost,
      };
    },
    begin: noRead,
    recover: noRead,
    join: noRead,
    adopt: noRead,
    abort: noRead,
    repairPage: noRead,
    readRepairStep: noRead,
    readRepairReceipt: noRead,
    settle: noRead,
  };
  const createCustody = custodyModule.createPublicFilterCustody;
  const sourceOrigin = spyOn(nativeBindings, 'publicFilterSourceOrigin').mockReturnValue(undefined);
  let scenario: 'ready' | 'pending' | 'over-budget' | 'lost-grant' | 'lost-post' = 'ready';
  let claim = '';
  let state: 'new' | 'opening' | 'retained' | 'aborted' | 'uncertain' | undefined;
  let initialWork: string;
  let retained = 0;
  let preparationCalls = 0;
  const methods: string[] = [];
  const cleanup: string[] = [];
  // The native worker statements run through the actual Search custody owner.
  // Only the database and engine replies are scripted in this composition.
  const handleQuery = async ({ text, values }: { text: string; values?: unknown[] }) => {
    if (text.includes('search.retain_serving_filter_pits(')) {
      const [item] = JSON.parse(String(values?.[2]));
      expect(item.bootstrap).toBe(claim.slice(2));
      expect(item.previous_work).toBe(initialWork);
      retained++;
      state = 'retained';
      return { rows: [{ id: claim, reference_token: item.reference_token }], rowCount: 1 };
    }
    if (text.includes('DELETE FROM search.public_filter_pit_claim c USING settled b')) {
      expect(values).toEqual([registration.id, claim.slice(2), claim]);
      cleanup.push('definite');
      state = 'aborted';
    } else if (text.includes('SELECT c.bootstrap,c.state,c.registration,o.queried')) {
      expect(values?.slice(0, 5)).toEqual([0, claim.slice(2), target.prefix, registration.id, expect.any(Number)]);
      return {
        rows: [{ bootstrap: claim.slice(2), state, registration: registration.id, queried: null }],
        rowCount: 1,
      };
    } else if (text.includes("consumer_work=CASE WHEN $3='uncertain'")) {
      expect(values?.slice(0, 3)).toEqual([0, claim.slice(2), 'uncertain']);
      cleanup.push('uncertain');
      state = 'uncertain';
    }
    return { command: text.split(' ')[0], rowCount: 0, rows: [] };
  };
  const pool = {
    async connect() {
      return { query: handleQuery, release() {} };
    },
    query(command: { text: string; values?: unknown[] }) {
      if (!command.text.includes('search.retain_serving_filter_pits(')) return noRead();
      return handleQuery(command);
    },
  } as unknown as Pool;
  const register = spyOn(custodyModule, 'createPublicFilterCustody').mockImplementation((...args) => ({
    ...createCustody(...args),
    async register() {
      return { status: 'registered', registration, consumer, consumerWork: null, consumerBootstrap: null, cost };
    },
    async closeObservation() {
      return { status: 'closed', consumerWork: null, cost };
    },
    async release() {
      return { status: 'released', cost };
    },
  }));
  // Exercise the single-bootstrap overload. Page joins and grouped work have different results.
  type NativePrepare = typeof nativeBindings.advanceNativePublicFilterPreparation;
  const one: { advanceNativePublicFilterPreparation(...args: Parameters<NativePrepare>): ReturnType<NativePrepare> } =
    nativeBindings;
  const prepare = spyOn(one, 'advanceNativePublicFilterPreparation').mockImplementation(async (_binding, input) => {
    assert.ok('rankedBookWorkParts' in input && typeof input.rankedBookWorkParts === 'function' && input.definition);
    preparationCalls++;
    claim = '0:' + crypto.randomUUID();
    const parts = input.rankedBookWorkParts(claim);
    assert.ok(parts);
    initialWork = parts.join(publication);
    state = scenario === 'pending' ? 'new' : 'opening';
    if (scenario === 'lost-grant') return { status: 'unavailable', reason: 'owner_unavailable', cost };
    return {
      status: 'begun',
      bootstrap: {
        id: claim,
        definition: input.definition,
        consumer,
        snapshot: 'pit',
        covered: { observation: claim },
        coveragePublication: publication,
      },
      cost: {
        ...cost,
        inputKeys: 35,
        dependencyPoints: 25,
        rows: 25,
        resultWrites: 2,
        statements: 1,
        bytes: scenario === 'over-budget' ? 4 * 1024 * 1024 + 1 : 0,
      },
      freshPit: {
        independent: true,
        attachedRank: {
          unopened: scenario !== 'pending',
          cost: { ...cost, inputKeys: 22, dependencyPoints: 15, rows: 15, resultWrites: 1 },
          ...(scenario === 'pending'
            ? { rankPending: true }
            : {
                rankedOwner: {
                  consumer: custodyModule.encodePublicFilterNativeState(consumer),
                  cut: { allocation: target.incarnation, lineage: 'test-lineage', lanes: ['0', '0', '0', '0'] },
                },
              }),
        },
        unopened: noRead,
        adopt: noRead,
        async transfer() {
          return { transferred: true, cost };
        },
      },
    };
  });
  const search: OpenSearch = {
    async request<T>(method: string) {
      methods.push(method);
      if (method === 'GET')
        return { status: 200, body: { [target.physicalTarget]: { settings: { index: { uuid: target.uuid } } } } as T };
      assert.equal(method, 'POST');
      if (scenario === 'lost-post') throw new Error('Unknown POST outcome');
      return {
        status: 200,
        body: { pit_id: 'original-pit', _shards: { total: 2, successful: 2, skipped: 0, failed: 0 } } as T,
      };
    },
    bulk: noRead,
  };
  try {
    for (const [mode, expectedStatus, expectedMethods, expectedCleanup, expectedState] of [
      ['ready', 'captured', ['GET', 'POST', 'GET'], [], 'retained'],
      ['pending', 'unavailable', [], [], 'new'],
      ['over-budget', 'unavailable', [], ['definite'], 'aborted'],
      ['lost-grant', 'unavailable', [], [], 'opening'],
      ['lost-post', 'unavailable', ['GET', 'POST'], ['uncertain'], 'uncertain'],
    ] as const) {
      scenario = mode;
      methods.length = cleanup.length = 0;
      const operations = await createPublicFilterConsumerOperations({
        pool,
        source,
        binding,
        registry,
        search,
        context,
        physicalTarget: target.physicalTarget,
        discoveryTarget: target,
        discoveryBookView: true,
        meaning,
        clock: () => new Date(),
      });
      const page = openPublicFilterCoveragePage(operations, context);
      try {
        const result = await page.capture(visitor, 'pit');
        assert.equal(
          result.status,
          expectedStatus,
          JSON.stringify({
            mode,
            result,
            methods,
            cleanup,
            retained,
            preparationCalls,
            witness: page.captureWitness?.(),
          }),
        );
        expect(methods).toEqual([...expectedMethods]);
        expect(cleanup).toEqual([...expectedCleanup]);
        expect(state).toBe(expectedState);
      } finally {
        await page.dispose();
        await operations.close();
      }
    }
    expect(preparationCalls).toBe(5);
    expect(retained).toBe(1);
  } finally {
    prepare.mockRestore();
    register.mockRestore();
    sourceOrigin.mockRestore();
  }
});
