import { expect, mock, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { FeedItem, FeedPage } from '../src/features/pages/home-feed-read';
import { setLocale } from '../src/paraglide/runtime.js';
import { m } from '../src/paraglide/messages.js';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { HomeFeed } = await import('../src/features/pages/home-feed');
const { homeCollectionMemberHref } = await import('../src/features/feed/home-public-owner/member-destination');
const { collectionComparisonHref } = await import('../src/library/collection-comparison/model');

type CollectionCard = Extract<FeedItem['summary'], { card: unknown }>['card'];

const collectionId = '00000000-0000-7000-8000-0000000000c1';
const memberId = '00000000-0000-7000-8000-0000000000b1';
const subjectId = '00000000-0000-7000-8000-0000000000a1';
const coverMedia = '00000000-0000-7000-8000-0000000000d1';
const shared = {
  kind: 'collection' as const,
  id: collectionId,
  destination: `/collections/${collectionId}`,
  title: 'Curated books',
  description: 'A careful selection',
  visibility: 'public' as const,
  revision: 1,
  sourceGeneration: '1',
  presentationKind: 'schema:Book',
  presentationKindSource: 'owner' as const,
  cover: {
    media: coverMedia,
    width: 600,
    height: 900,
    placeholder: { thumbhash: 'AAAA', color: '#777777' },
    variants: [{ format: 'webp' as const, width: 300 }],
    focalPoint: null,
    credit: null,
  },
  coverSource: 'owner' as const,
  curator: { state: 'available' as const, id: subjectId, label: 'Ada', destination: '/@ada' },
  preview: {
    state: 'available' as const,
    members: [
      {
        id: memberId,
        subject: {
          id: subjectId,
          type: 'schema:Book',
          types: ['schema:Book'],
          label: { value: 'Dune', language: 'en' },
        },
      },
    ],
    partial: false,
    truncated: true,
  },
};
const curated = {
  ...shared,
  membershipKind: 'curated' as const,
  memberCount: 4,
  orderEpoch: 1,
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-02T00:00:00Z',
} satisfies CollectionCard;

function collectionItem(value: CollectionCard): FeedItem {
  return {
    id: `collection:${value.id}`,
    source: 'discovery',
    occurredAt: null,
    key: { owner: 'commerce', kind: 'collection', route: 0, id: value.id },
    summary: { id: value.id, title: value.title, description: value.description, card: value },
    destination: { kind: 'collection', id: value.id, title: value.title },
  };
}

function renderItem(item: FeedItem) {
  const page: FeedPage = {
    feedItems: [item],
    next: null,
    asOf: '2026-11-04T00:00:00Z',
    sources: {
      discovery: item.source === 'discovery' ? 'ready' : 'not_requested',
      following: item.source === 'following' ? 'ready' : 'not_requested',
      continue: 'not_requested',
    },
  };
  return renderToStaticMarkup(
    <HomeFeed result={{ state: 'ready', page }} locale="en" signedIn={item.source === 'following'} />,
  );
}

function render(value: CollectionCard) {
  return renderItem(collectionItem(value));
}

test('Home Collection cards show the installed curator, cover, owner presentation and occurrence-bound members', () => {
  setLocale('en', { reload: false });
  const html = render(curated);
  expect(html).toContain('data-home-curator-state="available"');
  expect(html).toContain(m.discovery_collection_curator({}, { locale: 'en' }));
  expect(html).toContain('href="/en/@ada"');
  expect(html).toContain('>Ada<');
  expect(html).toContain('data-collection-cover-source="owner"');
  expect(html).toContain(`data-collection-member-id="${memberId}"`);
  expect(html).toMatch(new RegExp(`href="/en/subjects/${subjectId}/[^"]*\\?via=[^"]*${memberId}[^"]*"`));
  expect(html).toContain('data-home-collection-kind="schema:Book"');
  expect(html).toContain(m.library_collection_item_count({ count: 4 }, { locale: 'en' }));
  expect(html).toContain(m.discovery_collection_truncated({}, { locale: 'en' }));
  expect(html).not.toContain(m.home_owner_curator_unavailable({}, { locale: 'en' }));
});

test('Home Following Collections show the exact curator and admitted cover without a preview', () => {
  setLocale('en', { reload: false });
  const following = (
    curator: CollectionCard['curator'],
    coverSource: CollectionCard['coverSource'] = 'owner',
    destinationId = collectionId,
  ): FeedItem => ({
    id: `activity:${collectionId}`,
    source: 'following',
    occurredAt: '2026-11-04T00:00:00Z',
    key: { owner: 'library', kind: 'collection', route: 0, id: collectionId },
    summary: {
      id: collectionId,
      title: curated.title,
      description: curated.description,
      curator,
      presentationKind: 'schema:Book',
      presentationKindSource: 'owner',
      cover: {
        ...shared.cover,
        credit: {
          rightsHolder: 'Cover rights holder',
          via: { name: 'Cover source', url: 'https://media.example/source' },
          license: 'CC0-1.0',
          obligations: [],
        },
      },
      coverSource,
    },
    destination: { kind: 'collection', id: destinationId, title: curated.title },
  });

  for (const source of ['owner', 'member'] as const) {
    const available = renderItem(following(shared.curator, source));
    expect(available).toContain('data-home-curator-state="available"');
    expect(available).toContain('href="/en/@ada"');
    expect(available).toContain('>Ada<');
    expect(available).toContain(`data-collection-cover-source="${source}"`);
    expect(available).toContain(`/media/${coverMedia}/webp-300`);
    expect(available).toContain('>Cover rights holder<');
    expect(available).not.toContain('data-home-collection-preview');
  }

  for (const reason of ['withheld', 'deidentified', 'native_projection'] as const) {
    const unavailable = renderItem(following({ state: 'unavailable', reason }, 'pending'));
    expect(unavailable).toContain('data-home-curator-state="unavailable"');
    expect(unavailable).toContain(`data-home-curator-reason="${reason}"`);
    expect(unavailable).toContain(m.discovery_collection_curator_unavailable({}, { locale: 'en' }));
    expect(unavailable).not.toContain('href="/en/@');
    expect(unavailable).not.toContain('data-collection-cover-source');
    expect(unavailable).not.toContain('>Cover rights holder<');
  }

  const external = renderItem(following({ ...shared.curator, destination: 'https://elsewhere.test/@ada' }));
  expect(external).toContain('>Ada<');
  expect(external).not.toContain('href="https://elsewhere.test');

  const mismatched = renderItem(following(shared.curator, 'owner', subjectId));
  expect(mismatched).not.toContain('data-home-curator-state');
  expect(mismatched).not.toContain(coverMedia);
});

test('Home Collection preview states stay distinct and never reuse another state copy', () => {
  setLocale('en', { reload: false });
  const states = [
    {
      state: 'empty',
      copy: m.discovery_collection_empty,
      other: [m.discovery_collection_withheld, m.discovery_collection_preview_unavailable],
    },
    {
      state: 'withheld',
      copy: m.discovery_collection_withheld,
      other: [m.discovery_collection_empty, m.discovery_collection_preview_unavailable],
    },
    {
      state: 'unavailable',
      copy: m.discovery_collection_preview_unavailable,
      other: [m.discovery_collection_empty, m.discovery_collection_withheld],
    },
  ] as const;
  for (const { state, copy, other } of states) {
    const html = render({ ...curated, preview: { state } });
    expect(html).toContain(`data-home-collection-preview="${state}"`);
    expect(html).toContain(copy({}, { locale: 'en' }));
    for (const otherCopy of other) expect(html).not.toContain(otherCopy({}, { locale: 'en' }));
    expect(html).not.toContain('data-collection-member-id');
  }
});

test('an unavailable curator, an unnamed curator and a dynamic Collection keep their native facts without invented labels', () => {
  setLocale('en', { reload: false });
  const withheld = render({
    ...curated,
    presentationKind: null,
    presentationKindSource: 'mixed',
    curator: { state: 'unavailable', reason: 'withheld' },
  });
  expect(withheld).toContain('data-home-curator-state="unavailable"');
  expect(withheld).toContain('data-home-curator-reason="withheld"');
  expect(withheld).toContain(m.discovery_collection_curator_unavailable({}, { locale: 'en' }));
  expect(withheld).toContain('data-home-collection-kind="mixed"');
  expect(withheld).not.toContain('href="/en/@ada"');

  const unnamed = render({
    ...curated,
    curator: { state: 'available', id: subjectId, label: null, destination: null },
  });
  expect(unnamed).toContain(m.discovery_unnamed_account({}, { locale: 'en' }));
  expect(unnamed).not.toContain('href="/en/@');

  const dynamic = render({
    ...shared,
    membershipKind: 'dynamic',
    outputGeneration: '7',
    cover: null,
    coverSource: 'pending',
    preview: { state: 'empty' },
  } satisfies CollectionCard);
  expect(dynamic).toContain('data-home-collection-presentation="dynamic"');
  expect(dynamic).toContain('data-collection-cover-source="pending"');
  expect(dynamic).not.toContain('data-collection-member-id');
});

test('Home member destinations are the same occurrence-bound links Library builds for its Collection pages', () => {
  for (const locale of ['en', 'ja']) {
    const currentHref = `/${locale}/collections/${collectionId}`;
    for (const label of ['Dune', 'Dune & Co / 2', '東京物語']) {
      expect(homeCollectionMemberHref({ id: subjectId, label, locale, collectionHref: currentHref, memberId })).toBe(
        collectionComparisonHref(subjectId, label, locale, currentHref, memberId),
      );
    }
    // A malformed occurrence keeps the plain Subject destination in both implementations.
    expect(
      homeCollectionMemberHref({ id: subjectId, label: 'Dune', locale, collectionHref: currentHref, memberId: 'x' }),
    ).toBe(collectionComparisonHref(subjectId, 'Dune', locale, currentHref, 'x'));
  }
});
