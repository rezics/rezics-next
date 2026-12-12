import { expect, test } from 'bun:test';
import type { Release } from '@rezics/definitions';
import release from '../../../../packages/definitions/release/rezics.json';
import {
  discoveryBulkBody,
  discoveryIndexDefinition,
  parseDiscoveryDocumentKey,
  parseDiscoveryHitKey,
  parseDiscoveryHitProjection,
  secondScopeDiscoveryDocumentActions,
  DISCOVERY_ROW_SOURCE_FIELDS,
  validateDiscoveryDocumentFormat,
  type SecondScopeDiscoveryKey,
  type SecondScopeDiscoveryObservation,
} from '../../src/search/discovery-documents.ts';
import { createDiscoveryRegistry } from '../../src/search/discovery-registry.ts';
import type { DiscoveryRegistryOptions } from '../../src/search/discovery.ts';

const nativeId = '018f0000-0000-7000-8000-00a000000001';
const route = 160;
const partition = 10;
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
const collectionKey: SecondScopeDiscoveryKey = { owner: 'commerce', kind: 'collection', route, id: nativeId };
const reviewKey: SecondScopeDiscoveryKey = { owner: 'content', kind: 'review', route, id: nativeId };
const spaceKey: SecondScopeDiscoveryKey = { owner: 'content', kind: 'realm', route, id: nativeId };
const templateKey: SecondScopeDiscoveryKey = { owner: 'content', kind: 'template', route, id: nativeId };
const collectionObservation: SecondScopeDiscoveryObservation = {
  owner: 'commerce',
  snapshot: {
    partition,
    position,
    complete: true,
    records: [
      {
        key: collectionKey,
        revision,
        sourceVersion: null,
        names: ['Public Collection'],
        descriptions: [],
        nameSort: 'public collection',
      },
    ],
  },
};
const contentObservation: SecondScopeDiscoveryObservation = {
  owner: 'content',
  snapshot: {
    partition,
    position,
    complete: true,
    records: [
      {
        key: reviewKey,
        revision,
        sourceVersion: 'review-lifecycle:8',
        names: ['Public review'],
        descriptions: ['Public thread text'],
        nameSort: 'review',
      },
      {
        key: spaceKey,
        revision,
        sourceVersion: null,
        names: ['Public Realm'],
        descriptions: ['Public summary'],
        nameSort: 'realm',
      },
      {
        key: templateKey,
        revision: 5n,
        sourceVersion: null,
        names: ['Rankings'],
        descriptions: ['Arrange your favourites', 'characters'],
        nameSort: 'Rankings',
      },
    ],
  },
};

test('Collection, review, Realm and template snapshots share canonical format 1 with exact native keys and versions', () => {
  const collectionActions = secondScopeDiscoveryDocumentActions(registry, collectionObservation, [collectionKey]);
  const contentActions = secondScopeDiscoveryDocumentActions(registry, contentObservation, [
    spaceKey,
    reviewKey,
    templateKey,
  ]);
  expect(collectionActions[0]).toMatchObject({
    op: 'index',
    id: 'discovery-v1:collection:018f0000-0000-7000-8000-00a000000001',
    version: position,
  });
  const collection = collectionActions[0];
  if (!collection || collection.op !== 'index') throw new Error('Expected a Collection document');
  expect(collection.document.revision).toBe(revision.toString());
  expect(collection.document.names).toEqual(['Public Collection']);
  expect(collection.document.descriptions).toEqual([]);
  expect(Object.keys(collection.document).sort()).toEqual(
    [
      'document_format',
      'identity',
      'owner',
      'kind',
      'id',
      'route',
      'partition',
      'source_position',
      'revision',
      'source_version',
      'names',
      'descriptions',
      'name_sort',
    ].sort(),
  );
  expect(contentActions.map((action) => action.id)).toEqual([
    'discovery-v1:realm:018f0000-0000-7000-8000-00a000000001',
    'discovery-v1:review:018f0000-0000-7000-8000-00a000000001',
    'discovery-v1:template:018f0000-0000-7000-8000-00a000000001',
  ]);
  const review = contentActions[1]!;
  if (review.op !== 'index') throw new Error('Expected a review document');
  expect(review.document).toEqual({
    document_format: 1,
    identity: review.id,
    owner: 'content',
    kind: 'review',
    id: nativeId,
    route,
    partition,
    source_position: position.toString(),
    revision: revision.toString(),
    source_version: 'review-lifecycle:8',
    names: ['Public review'],
    descriptions: ['Public thread text'],
    name_sort: 'review',
  });
  expect(parseDiscoveryDocumentKey(registry, review.id)).toEqual(reviewKey);
  expect(parseDiscoveryHitKey(registry, { _id: review.id, _source: review.document })).toEqual(reviewKey);
  for (const action of [...collectionActions, ...contentActions]) {
    if (action.op !== 'index') throw new Error('Expected a current owner document');
    const _source = Object.fromEntries(
      Object.entries(action.document).filter(([field]) => DISCOVERY_ROW_SOURCE_FIELDS.includes(field)),
    );
    expect(parseDiscoveryHitProjection(registry, { _id: action.id, _source }, 'relevance')).toEqual({
      key: parseDiscoveryDocumentKey(registry, action.id),
      sourcePosition: position.toString(),
      revision: action.document.kind === 'template' ? '5' : revision.toString(),
      sourceVersion: action.document.source_version,
    });
    const source_version = action.document.kind === 'review' ? null : 'invalid-owner-version';
    expect(() =>
      parseDiscoveryHitProjection(registry, { _id: action.id, _source: { ..._source, source_version } }, 'relevance'),
    ).toThrow();
  }

  const body = discoveryBulkBody(registry, 'search-discovery-g1', [review]);
  expect(body).toContain(`"version":${position.toString()}`);
  expect(JSON.parse(body.trim().split('\n')[1]!).source_position).toBe(position.toString());
  expect(JSON.parse(body.trim().split('\n')[1]!).source_version).toBe('review-lifecycle:8');

  const mapping = discoveryIndexDefinition().mappings;
  expect(mapping.dynamic).toBe('strict');
  for (const action of [...collectionActions, ...contentActions]) {
    if (action.op !== 'index') continue;
    for (const field of Object.keys(action.document)) expect(mapping.properties).toHaveProperty(field);
  }
  expect((mapping._meta as unknown as Record<string, unknown>).second_scope_kinds).toEqual({
    collection: 'commerce',
    review: 'content',
    realm: 'content',
    template: 'content',
  });
});

test('incomplete, foreign and expanded documents fail before indexing or hit disclosure', () => {
  expect(() =>
    secondScopeDiscoveryDocumentActions(
      registry,
      { ...contentObservation, snapshot: { ...contentObservation.snapshot, complete: false } },
      [reviewKey],
    ),
  ).toThrow();
  const pollutedObservation = {
    ...contentObservation,
    snapshot: {
      ...contentObservation.snapshot,
      records: contentObservation.snapshot.records.map((record, index) =>
        index === 0 ? { ...record, currentAuthorVote: 5 } : record,
      ),
    },
  } as unknown as SecondScopeDiscoveryObservation;
  expect(() =>
    secondScopeDiscoveryDocumentActions(registry, pollutedObservation, [spaceKey, reviewKey, templateKey]),
  ).toThrow();
  expect(() =>
    secondScopeDiscoveryDocumentActions(registry, collectionObservation, [
      { ...reviewKey, owner: 'commerce' } as unknown as SecondScopeDiscoveryKey,
    ]),
  ).toThrow();
  expect(() =>
    secondScopeDiscoveryDocumentActions(registry, collectionObservation, [
      { ...collectionKey, kind: 'realm' } as unknown as SecondScopeDiscoveryKey,
    ]),
  ).toThrow();
  expect(() =>
    parseDiscoveryDocumentKey(registry, 'discovery-v1:%73pace:018f0000-0000-7000-8000-00a000000001'),
  ).toThrow();
  expect(() => parseDiscoveryDocumentKey(registry, 'discovery-v1:realm:not-a-native-id')).toThrow();

  const [spaceAction] = secondScopeDiscoveryDocumentActions(registry, contentObservation, [
    spaceKey,
    reviewKey,
    templateKey,
  ]);
  if (!spaceAction || spaceAction.op !== 'index') throw new Error('Expected a Realm document');
  expect(spaceAction.document.revision).toBe(revision.toString());
  expect(spaceAction.document.names).toEqual(['Public Realm']);
  expect(spaceAction.document.descriptions).toEqual(['Public summary']);
  const privateField = { ...spaceAction.document, realmVotes: [{ voter: nativeId, score: 5 }] };
  expect(() => validateDiscoveryDocumentFormat(registry, privateField)).toThrow();
  expect(() => parseDiscoveryHitKey(registry, { _id: spaceAction.id, _source: privateField })).toThrow();
  expect(() => validateDiscoveryDocumentFormat(registry, { ...spaceAction.document, route: route + 1 })).toThrow();
  expect(() =>
    validateDiscoveryDocumentFormat(registry, { ...spaceAction.document, revision: Number(revision) }),
  ).toThrow();
  expect(() => validateDiscoveryDocumentFormat(registry, { ...spaceAction.document, document_format: 2 })).toThrow();
  expect(() => validateDiscoveryDocumentFormat(registry, { ...spaceAction.document, owner: 'commerce' })).toThrow();
  expect(() => validateDiscoveryDocumentFormat(registry, { ...spaceAction.document, owner: 'semantic' })).toThrow();
});
