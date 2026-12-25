import type { FakeRoute } from '../fake-modules';
import { collection } from '../recorded/library-collection.json';
import { subject } from '../recorded/subject.json';

const titles = [
  'Snow Country',
  'The Tale of Genji',
  'Kokoro',
  'The Makioka Sisters',
  'I Am a Cat',
  'The Silent Cry',
  'The Sound of the Mountain',
  'The Housekeeper and the Professor',
  'Kitchen',
  'The Wind-Up Bird Chronicle',
  'The Old Capital',
  'The Woman in the Dunes',
  'The Pillow Book',
  'The Wild Geese',
  'Sanshirō',
  'The Key',
  'Beauty and Sadness',
  'The Travelling Cat Chronicles',
  'An Artist of the Floating World',
];

function savedLinks() {
  const book = { resourceKind: 'subject', resourceId: subject.id, title: subject.labels.en };
  const destination = { kind: 'favorites' };
  return [
    { id: crypto.randomUUID(), target: book, audience: 'public', destination },
    ...titles.map((title) => ({
      id: crypto.randomUUID(),
      target: { ...book, resourceId: crypto.randomUUID(), title },
      audience: 'public',
      destination,
    })),
    {
      id: crypto.randomUUID(),
      target: book,
      audience: 'public',
      destination: { kind: 'collection', id: collection.id, title: collection.title },
    },
    {
      id: crypto.randomUUID(),
      target: book,
      audience: 'private',
      destination: { kind: 'collection', id: '01a17a3a-20f5-72aa-9f14-f4cc56678184', title: 'To read this winter' },
    },
    { id: crypto.randomUUID(), target: book, audience: 'public', destination: null },
    { id: crypto.randomUUID(), target: null, audience: 'public', destination },
  ].map((row, index) => ({ ...row, savedAt: new Date(Date.UTC(2026, 10, 24 - index, 8)).toISOString() }));
}

let visit: ReturnType<typeof savedLinks> | undefined;
export function prepareSavedLinks() {
  const rows = savedLinks();
  visit = rows;
  return () => {
    if (visit === rows) visit = undefined;
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/contentFavorites',
    story: ({ request }) => {
      if (!visit) return;
      if (!request.headers.has('authorization')) return { status: 401 };
      const query = new URL(request.url).searchParams;
      const collectionId = query.get('collectionId');
      const entries = visit
        .filter(({ destination }) =>
          collectionId
            ? destination && 'id' in destination && destination.id === collectionId
            : destination?.kind === 'favorites',
        )
        .map(({ id, target, savedAt, audience }) => ({
          id,
          audience,
          target,
          createdAt: savedAt,
          updatedAt: savedAt,
          note:
            target === null
              ? 'Compare the earlier translation.'
              : target.resourceId === subject.id
                ? 'Read the translation aloud.'
                : null,
        }));
      if (query.get('sort') === 'oldest') entries.reverse();
      const start = query.get('cursor') === 'later' ? 20 : 0;
      return {
        status: 200,
        ...(collectionId ? { collectionId } : {}),
        entries: entries.slice(start, start + 20),
        nextCursor: entries.length > start + 20 ? 'later' : null,
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/contentFavorites/records',
    story: ({ request }) => {
      if (!visit) return;
      if (!request.headers.has('authorization')) return { status: 401 };
      const query = new URL(request.url).searchParams;
      const filter = query.get('audience');
      const rows = visit.filter((row) => !filter || filter === row.audience);
      const start = query.get('cursor') === 'later' ? 20 : 0;
      return { status: 200, entries: rows.slice(start, start + 20), next: rows.length > start + 20 ? 'later' : null };
    },
  },
  {
    method: 'DELETE',
    path: /^\/v1\/contentFavorites\/([^/]+)$/,
    story: ({ request, match }) => {
      if (!visit) return;
      if (!request.headers.has('authorization')) return { status: 401 };
      const index = visit.findIndex(({ id }) => id === match?.[1]);
      if (index < 0) return { status: 404 };
      visit.splice(index, 1);
      return { status: 200 };
    },
  },
  {
    method: 'PATCH',
    path: /^\/v1\/contentFavorites\/([^/]+)$/,
    story: async ({ request, match }) => {
      if (!visit) return;
      if (!request.headers.has('authorization')) return { status: 401 };
      const entry = visit.find(({ id }) => id === match?.[1]);
      if (!entry) return { status: 404 };
      const { audience } = (await request.json()) as { audience: string };
      if (audience !== 'private' && audience !== 'public') return { status: 400 };
      entry.audience = audience;
      return { status: 200, id: entry.id };
    },
  },
];
