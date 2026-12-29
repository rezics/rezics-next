import { expect, test } from 'bun:test';
import { Value } from 'typebox/value';
import { FeedItemSchema } from '../../src/content/feed-contract.ts';
import { feedDiscoveryItem } from '../../src/content/feed-discovery.ts';
import type { DiscoveryUnionHit } from '../../src/search/discovery.ts';

const subjectId = '00000000-0000-7000-8000-000000000001';
const collectionId = '00000000-0000-7000-8000-000000000002';
const reviewId = '00000000-0000-7000-8000-000000000003';
const realmId = '00000000-0000-7000-8000-000000000004';
const subject: DiscoveryUnionHit = {
  key: { owner: 'semantic', kind: 'schema:Book', route: 0, id: subjectId },
  summary: {
    kind: 'subject',
    value: {
      id: subjectId,
      type: 'schema:Book',
      types: ['schema:Book'],
      label: null,
      creativeWork: true,
      cover: null,
    },
  },
};
const account: DiscoveryUnionHit = {
  key: { owner: 'accounts', kind: 'account', route: 0, id: subjectId },
  summary: {
    kind: 'account',
    value: {
      id: subjectId,
      accountKind: 'actor',
      handle: 'reader',
      displayName: null,
      automated: false,
      operatorId: null,
      avatar: null,
      verifiedAgent: null,
    },
  },
};
const collection: DiscoveryUnionHit = {
  key: { owner: 'library', kind: 'collection', route: 0, id: collectionId },
  summary: {
    kind: 'collection',
    value: {
      id: collectionId,
      title: 'Reading shelf',
      description: 'Short novels.',
      card: {
        kind: 'collection',
        id: collectionId,
        destination: `/collections/${collectionId}`,
        title: 'Reading shelf',
        description: 'Short novels.',
        visibility: 'public',
        revision: 1,
        sourceGeneration: '1',
        presentationKind: null,
        presentationKindSource: 'owner',
        cover: null,
        coverSource: 'none',
        curator: { state: 'unavailable', reason: 'withheld' },
        preview: { state: 'empty' },
        membershipKind: 'curated',
        memberCount: 2,
        orderEpoch: 1,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      },
    },
  },
};
const review: DiscoveryUnionHit = {
  key: { owner: 'content', kind: 'review', route: 0, id: reviewId },
  summary: {
    kind: 'review',
    value: {
      id: reviewId,
      kind: 'review',
      title: 'A careful reread',
      author: { displayName: 'Current Reader', handle: 'reader' },
      excerpt: 'The opening holds.',
      subject: { id: subjectId, title: 'The Little Prince' },
    },
  },
};
const realm: DiscoveryUnionHit = {
  key: { owner: 'community', kind: 'realm', route: 0, id: realmId },
  summary: {
    kind: 'realm',
    value: {
      id: realmId,
      title: 'Quiet room',
      address: 'quiet-room',
      summary: 'A quiet reading room.',
    },
  },
};

test('native public summaries map to closed feed identities and canonical destinations without reads', () => {
  const items = [subject, account, collection, review, realm].map((hit) => feedDiscoveryItem(hit));
  expect(items.map((item) => item.key)).toEqual([
    subject.key,
    account.key,
    { owner: 'commerce', kind: 'collection', route: 0, id: collectionId },
    review.key,
    { owner: 'community', kind: 'realm', route: 0, id: realmId },
  ]);
  expect(items.map((item) => item.destination)).toEqual([
    { kind: 'subject', id: subjectId, title: null },
    { kind: 'account', id: subjectId, title: 'reader' },
    { kind: 'collection', id: collectionId, title: 'Reading shelf' },
    { kind: 'thread', id: reviewId, title: 'A careful reread' },
    { kind: 'realm', id: realmId, title: 'Quiet room', address: 'quiet-room' },
  ]);
  expect(items.map((item) => item.id)).toEqual([
    `discovery:semantic:${subjectId}`,
    `discovery:accounts:${subjectId}`,
    `discovery:commerce:${collectionId}`,
    `discovery:content:${reviewId}`,
    `discovery:community:${realmId}`,
  ]);
  expect(items[2]?.summary).toEqual(collection.summary.value);
  expect(items[3]?.summary).toEqual(review.summary.value);
  expect(items[4]?.summary).toEqual(realm.summary.value);
});

test('mismatched public owner, kind, route or summary identity cannot become a fallback card', () => {
  const invalid = [
    { ...collection, key: { ...collection.key, owner: 'community' } },
    { ...review, key: { ...review.key, kind: 'thread' } },
    { ...realm, key: { ...realm.key, id: collectionId } },
    { ...realm, key: { ...realm.key, route: 1 } },
    { ...subject, key: account.key },
    { ...account, key: subject.key },
    { ...subject, key: { ...subject.key, kind: 'schema:Movie' } },
    { ...account, key: { ...account.key, id: reviewId } },
  ];
  for (const hit of invalid)
    expect(() => feedDiscoveryItem(hit as DiscoveryUnionHit)).toThrow(
      expect.objectContaining({ code: 'dependency_unavailable' }),
    );
});

test('Search enrichment stays outside the closed Home response', () => {
  const enriched: DiscoveryUnionHit[] = [
    {
      ...account,
      summary: {
        kind: 'account',
        value: {
          ...account.summary.value,
          context: { biography: { state: 'absent' }, followTarget: { state: 'unavailable' } },
        },
      },
    },
    {
      ...review,
      summary: {
        kind: 'review',
        value: {
          ...review.summary.value,
          source: { openingRevisionId: reviewId, sourceVersion: '1' },
          searchContext: { state: 'unavailable' },
        },
      },
    },
    {
      ...realm,
      summary: {
        kind: 'realm',
        value: {
          ...realm.summary.value,
          presentation: {
            identity: { kind: 'realm', id: realmId, name: 'Quiet room' },
            visibility: 'public',
            joinPolicy: 'open',
            avatar: { state: 'none' },
          },
        },
      },
    },
  ];
  for (const [index, hit] of enriched.entries()) {
    const original = [account, review, realm][index]!;
    const item = feedDiscoveryItem(hit);
    expect(item.summary).toEqual(original.summary.value);
    expect(Value.Check(FeedItemSchema(), item)).toBe(true);
  }
});
