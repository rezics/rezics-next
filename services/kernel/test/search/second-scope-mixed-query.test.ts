import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { compileDiscoveryFilter, currentDiscoveryFilter } from '../../src/search/discovery-filter.ts';
import { currentDiscoveryCandidates } from '../../src/search/discovery-current.ts';
import { admitDiscoveryHit, admitDiscoveryPage } from '../../src/search/discovery-http.ts';
import { createDiscoveryRegistry, discoveryKindDirectory } from '../../src/search/discovery-registry.ts';
import { compareDiscoveryTuple, type DiscoveryCandidate } from '../../src/search/discovery-query.ts';
import { ownDiscoveryRequest } from '../../src/search/discovery-request.ts';
import { routeOf } from '../../src/route/route.ts';
import type {
  DiscoveryKey,
  DiscoveryEngineHit,
  DiscoveryOwnerRegistry,
  DiscoveryReadContext,
  DiscoveryRegistry,
} from '../../src/search/discovery.ts';

const id = '018f0000-0000-7000-8000-00a000000001';
const entries = [
  { owner: 'semantic', kind: 'schema:Person' },
  { owner: 'content', kind: 'collection', domains: ['text', 'kind'] },
] as unknown as DiscoveryRegistry['entries'];
const registry = {
  entries,
  get: (kind: string) => entries.find((entry) => entry.kind === kind)!,
  key: (key: DiscoveryKey) => key,
} as unknown as DiscoveryRegistry;

test('native Subject withholding removes its exact signed-in key while missing owner positions refuse the batch', async () => {
  const withheld = '018f0000-0000-7000-8000-00a000000002';
  const type = 'schema:Book';
  const candidates: DiscoveryEngineHit[] = [id, withheld].map((id) => ({
    key: { owner: 'semantic', kind: type, route: 160, id },
    index: 'mixed-fixture',
    revision: '1',
    sourcePosition: '3',
    matched: [],
    sort: [id],
  }));
  const unavailable = async (): Promise<never> => {
    throw new Error('Unexpected owner read');
  };
  const summary = { id, type, types: [type], label: null, creativeWork: true, cover: null };
  const context = {
    actor: { kind: 'account', accountId: id },
    deadline: 1,
  } as DiscoveryReadContext;
  const disclose = (negative: [string, null][]) =>
    currentDiscoveryCandidates(
      createDiscoveryRegistry({
        release: bundledRelease,
        semantic: {
          source: {
            count: unavailable,
            async read(partition, ids) {
              return {
                partition,
                position: 3n,
                subjects: ids.map((id) => ({
                  id,
                  type,
                  visibility: 'visible',
                  redirect: null,
                  securityRevision: 1,
                  labels: [],
                  aliases: [],
                  descriptions: [],
                  statements: [],
                })),
              };
            },
          },
          hydrate: unavailable,
          async hydrateCurrent() {
            return new Map<string, typeof summary | null>([[id, summary], ...negative]);
          },
          icons: Object.fromEntries(Object.keys(bundledRelease.types).map((kind) => [kind, 'catalogue'])),
        },
        accounts: {
          source: { read: unavailable, count: unavailable, page: unavailable },
          hydrate: unavailable,
          labels: { en: 'Accounts' },
          icon: 'account',
        },
      }),
      candidates,
      undefined,
      bundledRelease,
      context,
    );
  expect([...(await disclose([[withheld, null]])).keys()]).toEqual([candidates[0]!]);
  await expect(disclose([])).rejects.toThrow('Current discovery owner evidence is unavailable');
});

test('Subject-only NOT stays in its domain and an unready metadata owner cannot become an empty success', async () => {
  const subjectType = { type: { in: ['schema:Person'] } };
  const notSubjectType = { not: subjectType };
  expect(currentDiscoveryFilter(subjectType, registry, 'collection', bundledRelease)).toBe(false);
  expect(currentDiscoveryFilter(notSubjectType, registry, 'collection', bundledRelease)).toBe(false);
  expect(
    currentDiscoveryFilter(
      { or: [notSubjectType, { kind: { in: ['collection'] } }] },
      registry,
      'collection',
      bundledRelease,
    ),
  ).toBe(true);
  expect(JSON.stringify(compileDiscoveryFilter(notSubjectType, registry, bundledRelease).query)).toContain(
    '"owner":"semantic"',
  );
  const candidate = { key: { owner: 'content', kind: 'collection', route: 160, id } } as unknown as DiscoveryCandidate;
  await expect(
    currentDiscoveryCandidates(registry, [candidate], notSubjectType, bundledRelease, {} as DiscoveryReadContext),
  ).rejects.toThrow('Current discovery owner evidence is unavailable');
  expect(
    compareDiscoveryTuple([id, 'collection', 'collection:uuid'], [id, 'review', 'thread:uuid'], 'id'),
  ).toBeLessThan(0);
});

test('ready owner kinds enter the directory and their public variants pass the closed wire admission', () => {
  const kind = (id: string) => ({ id, labels: { en: id }, icon: id });
  const owner = (id: 'collection' | 'review' | 'realm' | 'template', ownerName: 'commerce' | 'content') => ({
    readiness: 'ready',
    adapter: { kind: id, owner: ownerName, metadata: kind(id), readCurrent: async () => new Map() },
  });
  const readyRegistry = {
    entries: [
      { owner: 'semantic', kind: 'schema:Person', domains: ['text', 'kind'], metadata: kind('schema:Person') },
      { owner: 'accounts', kind: 'account', domains: ['text', 'kind'], metadata: kind('account') },
    ],
    ownerAdapters: {
      collection: owner('collection', 'commerce'),
      review: owner('review', 'content'),
      realm: owner('realm', 'content'),
      template: owner('template', 'content'),
    },
  } as unknown as DiscoveryRegistry & Partial<DiscoveryOwnerRegistry>;
  expect(discoveryKindDirectory(readyRegistry).map(({ kind: value }) => value)).toEqual([
    'account',
    'collection',
    'realm',
    'review',
    'schema:Person',
    'template',
  ]);
  const route = routeOf(id)!;
  for (const hit of [
    {
      key: { owner: 'library', kind: 'collection', route, id },
      summary: {
        kind: 'collection',
        value: {
          id,
          title: 'Library',
          description: null,
          card: {
            kind: 'collection',
            id,
            destination: `/collections/${id}`,
            title: 'Library',
            description: null,
            visibility: 'public',
            revision: 1,
            presentationKind: null,
            presentationKindSource: 'owner',
            cover: null,
            coverSource: 'none',
            sourceGeneration: '1',
            curator: { state: 'unavailable', reason: 'native_projection' },
            preview: { state: 'unavailable' },
            membershipKind: 'curated',
            memberCount: 0,
            orderEpoch: 0,
            createdAt: '2026-11-01T00:00:00Z',
            updatedAt: '2026-11-01T00:00:00Z',
          },
        },
      },
    },
    {
      key: { owner: 'content', kind: 'review', route, id },
      summary: { kind: 'review', value: { id, kind: 'review', title: null, excerpt: '😀'.repeat(320) } },
    },
    {
      key: { owner: 'community', kind: 'realm', route, id },
      summary: { kind: 'realm', value: { id, title: 'A place', address: 'place' } },
    },
    {
      key: { owner: 'templates', kind: 'template', route, id },
      summary: {
        kind: 'template',
        value: { id, title: 'Characters', description: '', language: 'en', tags: ['ranking'], templateKind: 'board' },
      },
    },
  ])
    expect(() => admitDiscoveryHit(hit)).not.toThrow();
});

test('viewer rows stay ordered by original Search identity and rating figures remain Global-only', () => {
  const route = routeOf(id)!;
  const hit = {
    key: { owner: 'semantic', kind: 'schema:Person', route, id },
    summary: {
      kind: 'subject',
      value: { id, type: 'schema:Person', types: ['schema:Person'], label: null, creativeWork: true, cover: null },
    },
    facts: { 'schema:genre': [{ kind: 'item', id, labels: { en: 'Drama' } }] },
    figure: {
      questionId: '00000000-0000-7000-8000-000000000001',
      populationId: '00000000-0000-8000-8000-000000000000',
      scale: { min: 0, max: 100, displayStep: 1 },
      count: 1,
      state: 'ready',
      mean: 0,
      score: 0,
    },
  };
  const page = {
    hits: [hit],
    kinds: { values: [], next: null },
    next: null,
    as_of: '2026-11-01T00:00:00Z',
    viewerFacts: {
      state: 'current',
      question: null,
      rows: [
        {
          rowKey: JSON.stringify(['semantic', 'schema:Person', route, id]),
          subjectId: id,
          entry: { state: 'absent' },
          vote: { state: 'unavailable', reason: 'question' },
        },
      ],
    },
  };
  expect(() => admitDiscoveryPage(page)).not.toThrow();
  expect(() =>
    admitDiscoveryPage({
      ...page,
      viewerFacts: { ...page.viewerFacts, rows: [{ ...page.viewerFacts.rows[0]!, rowKey: 'different' }] },
    }),
  ).toThrow();
  expect(() => admitDiscoveryHit({ ...hit, figure: { ...hit.figure, populationId: id } })).toThrow();
});

test('omitted mixed Search languages default to English while explicit locale preference survives', () => {
  expect(ownDiscoveryRequest({ representation: 'discovery-v1' }).languages).toEqual(['en']);
  expect(ownDiscoveryRequest({ representation: 'discovery-v1', languages: ['ja', 'en'] }).languages).toEqual([
    'ja',
    'en',
  ]);
});
