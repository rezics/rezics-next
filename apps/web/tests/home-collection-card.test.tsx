import { curatedCollectionFields } from '../src/kernel/fixtures/collection-subject';
import { expect, mock, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { FeedItem, FeedPage } from '../src/features/pages/home-feed-read';
import { setLocale } from '../src/paraglide/runtime.js';
import { m } from '../src/paraglide/messages.js';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { HomeFeed } = await import('../src/features/feed/home-feed');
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
  ...curatedCollectionFields(),
  memberCount: 4,
  orderEpoch: 1,
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-02T00:00:00Z',
} satisfies CollectionCard;

function collectionItem(value: CollectionCard, card = value): FeedItem {
  return {
    id: `collection:${value.id}`,
    source: 'discovery',
    occurredAt: null,
    key: { owner: 'commerce', kind: 'collection', route: 0, id: value.id },
    summary: { id: value.id, title: value.title, description: value.description, card },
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

test('Home Collection cards show the curator, count and occurrence-bound members', () => {
  setLocale('en', { reload: false });
  const html = render(curated);
  expect(html).toContain('href="/en/@ada"');
  expect(html).toContain('>Ada<');
  expect(html).toMatch(new RegExp(`href="/en/subjects/${subjectId}/[^"]*\\?via=[^"]*${memberId}[^"]*"`));
  expect(html).toContain(m.library_collection_item_count({ count: 4 }, { locale: 'en' }));
});

test('A public label needs a profile destination and a preview must belong to its Collection', () => {
  const plain = render({ ...curated, curator: { ...shared.curator, destination: null } });
  expect(plain).toContain('>Ada<');
  expect(plain).not.toContain('href="/en/@');
  expect(plain).not.toContain('data-feed-card-source');

  const replaced = renderItem(collectionItem(curated, { ...curated, id: subjectId }));
  expect(replaced).not.toContain('href="/en/@ada"');
  expect(replaced).not.toContain(memberId);
  expect(replaced).not.toContain(coverMedia);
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
    expect(available).toContain('href="/en/@ada"');
    expect(available).toContain('>Ada<');
    expect(available).toContain(`/media/${coverMedia}/webp-300`);
    expect(available).not.toContain('Cover rights holder');
  }

  for (const reason of ['withheld', 'deidentified', 'native_projection'] as const) {
    const unavailable = renderItem(following({ state: 'unavailable', reason }, 'pending'));
    expect(unavailable).not.toContain('href="/en/@');
    expect(unavailable).not.toContain(coverMedia);
    expect(unavailable).not.toContain('>Cover rights holder<');
  }

  const external = renderItem(following({ ...shared.curator, destination: 'https://elsewhere.test/@ada' }));
  expect(external).toContain('>Ada<');
  expect(external).not.toContain('href="https://elsewhere.test');

  const mismatched = renderItem(following(shared.curator, 'owner', subjectId));
  expect(mismatched).not.toContain('href="/en/@ada"');
  expect(mismatched).not.toContain(coverMedia);
});

test('suppressed previews never link to a member or claim a curator', () => {
  for (const state of ['empty', 'withheld', 'unavailable'] as const) {
    const html = render({
      ...curated,
      curator: { state: 'unavailable', reason: 'withheld' },
      preview: { state },
    });
    expect(html).not.toContain('/en/subjects/');
    expect(html).not.toContain('/en/@');
    expect(html).toContain(`href="/en/collections/${collectionId}"`);
  }
});
