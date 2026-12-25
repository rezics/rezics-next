import type { FakeRoute } from '../fake-modules';
import { collection } from '../recorded/library-collection.json';
import {
  reviewArchiveBook,
  reviewArchiveBookById,
  reviewBooks,
  reviewMedia,
  reviewSummary,
  classicCatalogueBooks,
} from '../fixtures/collection-showcase';
import { thread } from '../recorded/thread.json';
import { posts } from '../recorded/thread-posts.json';
import definitions from '../recorded/definitions-release.json';
import { subject, summary } from '../recorded/subject.json';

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
      target: { resourceKind: 'subject', resourceId: crypto.randomUUID(), title },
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

function readingList(locale: string) {
  const destination = { kind: 'favorites' };
  const source = (entry: (typeof reviewBooks)[number]) => {
    const summary = reviewSummary(entry, locale);
    return { resourceKind: 'subject', resourceId: entry.id, title: summary.label?.value ?? entry.labels.en };
  };
  const discussion = { threadId: thread.id, postId: null, title: thread.title };
  const reply = (post: (typeof posts)[number]) => ({
    ...discussion,
    postId: post.id,
    post: { authorId: post.authorId, createdAt: post.createdAt, isReply: post.parentId !== null },
  });
  const atlas = source(reviewBooks[0]!);
  const targets = [
    atlas,
    source(reviewMedia[0]!),
    reply(posts[1]!),
    reply(posts[2]!),
    { resourceKind: 'subject', resourceId: subject.id, title: subject.labels.en },
    discussion,
    { resourceKind: 'collection', resourceId: collection.id, title: collection.title },
    ...reviewBooks.slice(1).map(source),
    ...reviewMedia.slice(1).map(source),
    ...classicCatalogueBooks.slice(0, 6).map(source),
  ];
  const items = targets.map((target, index) => ({
    destination,
    target,
    note:
      index === 0
        ? 'Compare the hand-drawn maps in the two editions.'
        : index === 2
          ? 'Check the translation before the reading group.'
          : null,
    audience: index === 3 || index % 3 === 1 ? 'public' : 'private',
  }));
  return [
    {
      ...items[0]!,
      destination: { kind: 'collection', id: collection.id, title: collection.title },
      audience: 'public',
      note: null,
    },
    ...items,
  ].map((row, index) => ({
    ...row,
    id: crypto.randomUUID(),
    // Two saves in one minute, by the same author in the same discussion.
    savedAt:
      'postId' in row.target && row.target.postId
        ? '2026-11-23T20:00:00.000Z'
        : new Date(Date.UTC(2026, 10, 24, 8 - index * 4)).toISOString(),
  }));
}

type Link = (ReturnType<typeof readingList>[number] | ReturnType<typeof savedLinks>[number]) & { note?: string | null };
let visit: Link[] | undefined;
let language = 'en';
const positions = new Map<string, { start: number; filter: string | null }>();
let interruptNextRead = false;
export function interruptRecordRead() {
  interruptNextRead = true;
}

export function withholdSavedPost(postId: string) {
  for (const row of visit ?? []) {
    if (row.target && 'postId' in row.target && row.target.postId === postId) row.target = null;
  }
}

export function prepareSavedLinks(locale?: string, archive = false) {
  const rows: Link[] = locale ? readingList(locale) : savedLinks();
  positions.clear();
  interruptNextRead = false;
  if (archive) {
    const start = Date.parse(rows[0]!.savedAt);
    const recent = Array.from({ length: 180 }, (_, index) => {
      const item = reviewArchiveBook(index);
      return {
        id: crypto.randomUUID(),
        destination: { kind: 'favorites' },
        target: { resourceKind: 'subject', resourceId: item.id, title: item.labels.en! },
        audience: index % 3 === 0 ? 'public' : 'private',
        savedAt: new Date(start + (180 - index) * 3600000).toISOString(),
      };
    });
    rows.unshift(...recent);
  }
  visit = rows;
  language = locale ?? 'en';
  return () => {
    if (visit === rows) {
      visit = undefined;
      positions.clear();
    }
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/subjects/previews',
    story: ({ request }) => {
      if (!visit) return;
      const ids = new URL(request.url).searchParams.get('ids')?.split(',') ?? [];
      const catalogue = [...reviewBooks, ...reviewMedia, ...classicCatalogueBooks];
      const previews = ids.flatMap((original) => {
        const source = catalogue.find((entry) => entry.id === original) ?? reviewArchiveBookById(original);
        const item = source ? reviewSummary(source, language) : original === subject.id ? summary : null;
        if (!item) return [];
        const labels: Record<string, string> =
          definitions.release.types[item.type as keyof typeof definitions.release.types].labels;
        const name = labels[language] ?? labels.en ?? '';
        return [{ original, summary: item, typeLabel: name.charAt(0).toUpperCase() + name.slice(1), artwork: [] }];
      });
      return { status: 200, previews };
    },
  },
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
        .map(({ id, target, savedAt, audience, note }) => ({
          id,
          audience,
          target,
          createdAt: savedAt,
          updatedAt: savedAt,
          note:
            note !== undefined
              ? note
              : target === null
                ? 'Compare the earlier translation.'
                : 'resourceId' in target && target.resourceId === subject.id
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
    path: '/v1/publicFavoriteRecords',
    story: ({ request }) => {
      if (!visit || new URL(request.url).searchParams.get('accountId') !== collection.curatorAccountId) return;
      const entries = visit.flatMap(({ target, audience }) => {
        if (audience !== 'public' || !target) return [];
        const source =
          'threadId' in target ? { threadId: target.threadId, postId: target.postId, title: target.title } : target;
        return [{ target: source }];
      });
      return { status: 200, entries, next: null };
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
      const cursor = query.get('cursor');
      const position = cursor ? positions.get(cursor) : { start: 0, filter };
      if (!position || position.filter !== filter) return { status: 400 };
      if (interruptNextRead) {
        interruptNextRead = false;
        return { status: 503 };
      }
      const { start } = position;
      const entries = rows
        .slice(start, start + 20)
        .map(({ id, target, audience, destination, savedAt }) => ({ id, target, audience, destination, savedAt }));
      const next = rows.length > start + 20 ? crypto.randomUUID() : null;
      if (next) positions.set(next, { start: start + 20, filter });
      return { status: 200, entries, next };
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
      const changes = (await request.json()) as {
        audience?: string;
        note?: string | null;
        expectedNote?: string | null;
        moveToFirst?: true;
      };
      if (changes.note !== undefined) {
        if (entry.note !== changes.expectedNote) return { status: 409 };
        entry.note = changes.note;
        return { status: 200, id: entry.id };
      }
      if (changes.moveToFirst) {
        visit.splice(visit.indexOf(entry), 1);
        visit.unshift(entry);
        return { status: 200, id: entry.id };
      }
      const { audience } = changes;
      if (audience !== 'private' && audience !== 'public') return { status: 400 };
      entry.audience = audience;
      return { status: 200, id: entry.id };
    },
  },
];
