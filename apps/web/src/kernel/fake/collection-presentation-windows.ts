import { archiveCover } from '../../../../../fixtures/storybook/artwork';
import { curatedCollectionFields } from '../fixtures/collection-subject';
import type { KernelClient } from '@rezics/client';
import type { ReviewItem } from '../fixtures/collection-showcase';
import type { FakeRoute } from '../fake-modules';
import recorded from '../recorded/library-collection.json';
import { collectionStoryMembers } from './collection-stories';
import {
  fixtureAsOf,
  fixtureCursor,
  fixtureId,
  fixtureWindow,
  fixtureWindowLimit,
  fixtureWindowTitle,
  reportFixtureWindow,
} from './collection-search-window';

type CollectionClient = ReturnType<KernelClient['collections']>;
type CollectionDTO = Extract<
  NonNullable<Awaited<ReturnType<CollectionClient['get']>>['data']>['collection'],
  { membershipKind: 'curated' }
>;
type MembersDTO = NonNullable<Awaited<ReturnType<CollectionClient['members']['get']>>['data']>;
type Member = Extract<Extract<MembersDTO, { members: unknown[] }>['members'][number], { id: string }>;

const collections = {
  sample: { index: 0, size: 4, title: recorded.collection.title },
  mixed: { index: 1, size: 4, title: 'Field notes across formats' },
  hundreds: { index: 2, size: 307, title: 'Field notes for the estuary survey' },
  thousands: { index: 3, size: 2507, title: 'Field notes from the regional archive' },
  sparse: { index: 4, size: 307, title: 'Field notes with an undisclosed window' },
} as const;

export type CollectionWindowDataset = keyof typeof collections;
export const collectionWindowGap = 100;
export const collectionWindowFinal = 2500;

export function collectionWindowKey(dataset: CollectionWindowDataset): string {
  return fixtureId('collection', collections[dataset].index);
}

export function collectionWindowPath(dataset: CollectionWindowDataset, layout: 'list' | 'grid', offset = 0): string {
  const key = collectionWindowKey(dataset);
  const params = new URLSearchParams();
  if (layout === 'grid') params.set('layout', layout);
  if (offset > 0) params.set('cursor', fixtureCursor(key, offset));
  return `/collections/${key}${params.size ? `?${params}` : ''}`;
}

const fixtureCurator = {
  id: '01a20000-5b11-7000-8000-000050000000',
  handle: null,
  displayName: 'Estuary Survey Archive',
};

function metadata(dataset: CollectionWindowDataset): CollectionDTO {
  const fixture = collections[dataset];
  const sample = dataset === 'sample';
  const curator = sample ? recorded.collection.curator : fixtureCurator;
  return {
    id: collectionWindowKey(dataset),
    ...curatedCollectionFields(),
    title: fixture.title,
    description: sample
      ? recorded.collection.description
      : 'Survey maps, field journals and observations from the estuary. Repeated titles mark separate visits.',
    curatorAccountId: curator.id,
    curator,
    visibility: 'public',
    presentationKind: dataset === 'mixed' ? null : 'schema:Book',
    presentationKindSource: dataset === 'mixed' ? 'mixed' : 'owner',
    cover: null,
    coverSource: 'none',
    memberCount: fixture.size,
    orderEpoch: 0,
    revision: 1,
    createdAt: sample ? recorded.collection.createdAt : fixtureAsOf,
    updatedAt: sample ? recorded.collection.updatedAt : fixtureAsOf,
  };
}

function generatedMember(dataset: CollectionWindowDataset, index: number): Member {
  const repeated = index % 11 === 1;
  const subjectIndex = repeated ? index - 1 : index;
  const type =
    dataset === 'mixed'
      ? (['schema:Book', 'schema:Movie', 'schema:VideoGame'] as const)[subjectIndex % 3]!
      : 'schema:Book';
  const subjectId = fixtureId('subject', dataset === 'mixed' ? 5000 + subjectIndex : subjectIndex);
  return {
    id: fixtureId('occurrence', collections[dataset].index * 5000 + index),
    target: { family: 'subject', id: subjectId },
    subjectId,
    note: repeated
      ? 'The second occurrence records a different observation of the same publication.'
      : index % 7 === 0
        ? 'Survey copy. The folded river chart is filed with the notes from the winter crossing.'
        : null,
    addedAt: fixtureAsOf,
    subject: {
      id: subjectId,
      type,
      types: [type, 'schema:CreativeWork'],
      label: { value: fixtureWindowTitle(subjectIndex), language: 'en' },
      cover: archiveCover(subjectIndex),
      creativeWork: true,
    },
    ...(subjectIndex % 3 === 0
      ? { facts: { 'schema:datePublished': [{ kind: 'time', year: 1900 + (subjectIndex % 125) }] } }
      : {}),
  };
}

/** Two occurrences of a survey publication share one destination, with distinct return anchors. */
export function surveyPublication(id: string): ReviewItem | undefined {
  const index = Number.parseInt(id.slice(-7), 16);
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= collections.thousands.size ||
    fixtureId('subject', index) !== id ||
    index % 11 === 1
  )
    return;
  return {
    id,
    type: 'schema:Book',
    labels: { en: fixtureWindowTitle(index) },
    cover: archiveCover(index),
    color: '#345467',
    description: 'Regional field notes, maps and observations from the Estuary Survey Archive.',
    ...(index % 3 === 0 ? { year: 1900 + (index % 125) } : {}),
  };
}

const sampleMembers: Member[] = collectionStoryMembers.map(({ subject, ...member }) => ({
  ...member,
  subject: {
    ...subject,
    cover: subject.cover
      ? {
          ...subject.cover,
          variants: subject.cover.variants.flatMap(({ format, width }) =>
            format === 'avif' || format === 'webp' ? [{ format, width }] : [],
          ),
        }
      : null,
  },
}));

const byId = new Map(
  Object.keys(collections).map((key) => {
    const dataset = key as CollectionWindowDataset;
    return [collectionWindowKey(dataset), dataset] as const;
  }),
);

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: /^\/v1\/collections\/(01a20000-5b11-7000-8000-00001[0-9a-f]{7})(\/members)?$/,
    story: ({ request, match }) => {
      const key = match![1]!;
      const dataset = byId.get(key);
      if (!dataset) return;
      if (!match![2]) return { status: 200, collection: metadata(dataset) };
      const url = new URL(request.url);
      const cursor = url.searchParams.get('cursor');
      const limit = Number(url.searchParams.get('limit'));
      if (url.searchParams.get('view') !== 'FULL' || !fixtureWindowLimit(limit))
        return { status: 400, code: 'invalid_request' };
      if (url.searchParams.has('filter') || url.searchParams.has('sort'))
        return { status: 422, code: 'unsupported_query' };
      const page = fixtureWindow(
        {
          key,
          size: collections[dataset].size,
          ...(dataset === 'sparse' ? { undisclosed: [collectionWindowGap, 2 * collectionWindowGap] } : {}),
        },
        cursor,
        limit,
        (index): Member => (dataset === 'sample' ? sampleMembers[index]! : generatedMember(dataset, index)),
      );
      if (!page) return { status: 409, code: 'stale_cursor' };
      reportFixtureWindow(key, {
        method: request.method,
        path: url.pathname,
        cursor,
        limit,
        returned: page.rows.length,
        next: page.next,
      });
      return { status: 200, members: page.rows, next: page.next } satisfies MembersDTO & { status: 200 };
    },
  },
];
