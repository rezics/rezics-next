import { isCatalogueTarget, isLibraryCollectionTarget, libraryCollectionTarget } from '@rezics/operations/resource';
import { storyAccountId } from './identities';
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
  const book = { family: 'subject', id: subject.id, title: subject.labels.en };
  return [
    { id: crypto.randomUUID(), target: book, audience: 'public' },
    ...titles.map((title) => ({
      id: crypto.randomUUID(),
      target: { family: 'subject', id: crypto.randomUUID(), title },
      audience: 'public',
    })),
    { id: crypto.randomUUID(), target: null, audience: 'public' },
  ].map((row, index) => ({
    ...row,
    note:
      row.target === null
        ? 'Compare the earlier translation.'
        : row.target.id === subject.id
          ? 'Read the translation aloud.'
          : null,
    savedAt: new Date(Date.UTC(2026, 10, 24 - index, 8)).toISOString(),
  }));
}

function readingList(locale: string) {
  const source = (entry: (typeof reviewBooks)[number]) => {
    const summary = reviewSummary(entry, locale);
    return { family: 'subject', id: entry.id, title: summary.label?.value ?? entry.labels.en };
  };
  const discussion = { family: 'thread', id: thread.id, title: thread.title };
  const reply = (post: (typeof posts)[number]) => ({
    ...discussion,
    family: 'post',
    threadId: thread.id,
    id: post.id,
    post: { authorId: post.authorId, createdAt: post.createdAt, isReply: post.parentId !== null },
  });
  const atlas = source(reviewBooks[0]!);
  const targets = [
    atlas,
    source(reviewMedia[0]!),
    reply(posts[1]!),
    reply(posts[2]!),
    { family: 'subject', id: subject.id, title: subject.labels.en },
    discussion,
    { ...libraryCollectionTarget(collection.id), title: collection.title },
    ...reviewBooks.slice(1).map(source),
    ...reviewMedia.slice(1).map(source),
    ...classicCatalogueBooks.slice(0, 6).map(source),
  ];
  const items = targets.map((target, index) => ({
    target,
    note:
      index === 0
        ? 'Compare the hand-drawn maps in the two editions.'
        : index === 2
          ? 'Check the translation before the reading group.'
          : null,
    audience: index === 3 || index % 3 === 1 ? 'public' : 'private',
  }));
  return items.map((row, index) => ({
    ...row,
    id: crypto.randomUUID(),
    // Two saves in one minute, by the same author in the same discussion.
    savedAt:
      row.target.family === 'post'
        ? '2026-11-23T20:00:00.000Z'
        : new Date(Date.UTC(2026, 10, 24, 8 - index * 4)).toISOString(),
  }));
}

type Link = ReturnType<typeof readingList>[number] | ReturnType<typeof savedLinks>[number];
let visit: Link[] | undefined;
let language = 'en';
const positions = new Map<string, { start: number; filter: string | null }>();
let interruptNextRead = false;
export function interruptRecordRead() {
  interruptNextRead = true;
}

export function withholdSavedPost(postId: string) {
  for (const row of visit ?? []) {
    if (row.target?.family === 'post' && row.target.id === postId) row.target = null;
  }
}

export function prepareSavedLinks(locale?: string, archive = false) {
  const rows: Link[] = locale ? readingList(locale) : savedLinks();
  if (archive) {
    const start = Date.parse(rows[0]!.savedAt);
    const recent = Array.from({ length: 180 }, (_, index) => {
      const item = reviewArchiveBook(index);
      return {
        id: crypto.randomUUID(),
        target: { family: 'subject', id: item.id, title: item.labels.en! },
        audience: index % 3 === 0 ? 'public' : 'private',
        note: null,
        savedAt: new Date(start + (180 - index) * 3600000).toISOString(),
      };
    });
    rows.unshift(...recent);
  }
  return installSavedLinks(rows, locale);
}

export function changeSavedNoteElsewhere(id: string, note: string) {
  const entry = visit?.find((item) => item.id === id);
  if (!entry) throw new Error('Missing saved link');
  entry.note = note;
}

export function prepareUnavailableSaves(locale: string) {
  const rows: Link[] = readingList(locale);
  const unavailable = (id: string, savedAt: string): Link => ({
    id,
    target: null,
    savedAt,
    audience: 'private',
    note: null,
  });
  rows.splice(
    1,
    0,
    unavailable('01a17a3b-70ea-712a-9ff7-81fc6a9381b5', '2026-11-24T07:49:00.000Z'),
    unavailable('01a17a3b-70ea-712a-9ff7-82fc6a9381b5', '2026-11-24T07:49:15.000Z'),
    unavailable('01a17a3b-70ea-712a-9ff7-83fc6a9381b5', '2026-11-24T06:14:00.000Z'),
  );
  return installSavedLinks(rows, locale);
}

export function prepareSavedCollection(locale: string, note: string, visible: () => boolean) {
  const source = { ...libraryCollectionTarget(collection.id), title: collection.title };
  return installSavedLinks(
    [
      {
        id: crypto.randomUUID(),
        get target() {
          return visible() ? source : null;
        },
        audience: 'private',
        note,
        savedAt: '2026-11-24T08:00:00.000Z',
      },
      {
        id: crypto.randomUUID(),
        target: { family: 'subject', id: subject.id, title: subject.labels.en },
        audience: 'private',
        note: null,
        savedAt: '2026-11-23T10:00:00.000Z',
      },
    ],
    locale,
  );
}

type CollectionSave = {
  owner: string;
  visible: () => boolean;
  writes: string[];
  reads: number;
};
let collectionSave: CollectionSave | undefined;

export function prepareCollectionSave(owner: string, visible: () => boolean, namesake: { id: string; title: string }) {
  const state: CollectionSave = { owner, visible, writes: [], reads: 0 };
  collectionSave = state;
  const close = installSavedLinks([
    {
      id: crypto.randomUUID(),
      target: { ...libraryCollectionTarget(namesake.id), title: namesake.title },
      audience: 'private',
      note: null,
      savedAt: '2026-11-24T08:00:00.000Z',
    },
  ]);
  return {
    state,
    moveNamesakeFirst() {
      if (collectionSave !== state || !visit) throw new Error('Missing Favorites visit');
      const index = visit.findIndex((row) => row.target?.id === namesake.id);
      if (index < 0) throw new Error('Missing namesake');
      visit.unshift(...visit.splice(index, 1));
    },
    close() {
      if (collectionSave === state) collectionSave = undefined;
      close();
    },
  };
}

function installSavedLinks(rows: Link[], locale = 'en') {
  positions.clear();
  interruptNextRead = false;
  visit = rows;
  language = locale;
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
    path: '/v1/accounts',
    story: ({ request }) => {
      if (!collectionSave || new URL(request.url).searchParams.get('ids') !== collectionSave.owner) return;
      return {
        status: 200,
        accounts: [
          {
            id: collectionSave.owner,
            kind: 'actor',
            handle: 'avery',
            displayName: 'Avery Reader',
            state: 'active',
            automated: false,
            operatorId: null,
          },
        ],
        next: null,
      };
    },
  },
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
    method: 'PUT',
    path: '/v1/contentFavorites/target',
    story: async ({ request }) => {
      const save = collectionSave;
      const rows = visit;
      if (!save || !rows) return;
      if (storyAccountId() !== save.owner || !request.headers.has('authorization')) return { status: 401 };
      const { target } = (await request.json()) as { target: { family: string; id: string } };
      if (!request.headers.has('idempotency-key') || !isLibraryCollectionTarget(target) || target.id !== collection.id)
        return { status: 400 };
      const { visible } = save;
      if (!visible()) return { status: 404 };
      const existing = rows.find((row) => isLibraryCollectionTarget(row.target) && row.target.id === target.id);
      const id = existing?.id ?? crypto.randomUUID();
      save.writes.push(id);
      if (!existing)
        rows.unshift({
          id,
          get target() {
            return visible() ? { ...libraryCollectionTarget(collection.id), title: collection.title } : null;
          },
          audience: 'private',
          note: null,
          savedAt: '2026-11-24T08:00:32.000Z',
        });
      return { status: 200, id };
    },
  },
  {
    method: 'GET',
    path: '/v1/contentFavorites/states',
    story: ({ request }) => {
      if (!visit || !request.headers.has('authorization')) return;
      const query = new URL(request.url).searchParams;
      if (query.get('family') !== 'subject' || query.get('subjectOwner') !== 'library' || query.has('postIds')) return;
      const saved = visit.find(({ target }) => isLibraryCollectionTarget(target) && target.id === query.get('id'));
      if (collectionSave) {
        if (storyAccountId() !== collectionSave.owner) return { status: 401 };
        if (query.get('id') === collection.id && !saved)
          return { status: 200, available: collectionSave.visible(), favorite: null, posts: [] };
      }
      if (!saved) return;
      return { status: 200, available: true, favorite: { id: saved.id, audience: saved.audience }, posts: [] };
    },
  },
  {
    method: 'GET',
    path: '/v1/contentFavorites',
    story: ({ request }) => {
      if (!visit) return;
      if (!request.headers.has('authorization')) return { status: 401 };
      const query = new URL(request.url).searchParams;
      if (collectionSave) {
        if (storyAccountId() !== collectionSave.owner) return { status: 401 };
        collectionSave.reads++;
      }
      const favoriteId = query.get('favoriteId');
      const rows = favoriteId ? visit.filter((item) => item.id === favoriteId) : visit;
      const entries = rows.map(({ id, target, savedAt, audience, note }) => ({
        id,
        audience,
        target: isLibraryCollectionTarget(target)
          ? libraryCollectionTarget(target.id)
          : target
            ? { family: target.family, id: target.id }
            : null,
        resource: target,
        subjectId: isCatalogueTarget(target) ? target.id : null,
        addedAt: savedAt,
        updatedAt: savedAt,
        note,
      }));
      if (query.get('sort') === 'oldest') entries.reverse();
      const start = Number(query.get('cursor') ?? 0);
      return {
        status: 200,
        collectionId: '01a17a3a-20f5-72aa-9f14-f4cc56678184',
        entries: entries.slice(start, start + 20),
        nextCursor: entries.length > start + 20 ? String(start + 20) : null,
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/publicFavoriteRecords',
    story: ({ request }) => {
      if (!visit || new URL(request.url).searchParams.get('accountId') !== collection.curatorAccountId) return;
      if (!new URL(request.url).searchParams.has('cursor'))
        return { status: 200, entries: [], next: 'after-hidden-saves' };
      const entries = visit.flatMap(({ target, audience }) => {
        if (audience !== 'public' || !target) return [];
        const source =
          'threadId' in target
            ? { family: target.family, id: target.id, threadId: target.threadId, title: target.title }
            : target;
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
        .map(({ id, target, audience, savedAt }) => ({ id, target, audience, savedAt }));
      const next = rows.length > start + 20 ? crypto.randomUUID() : null;
      if (next) positions.set(next, { start: start + 20, filter });
      return { status: 200, entries, next };
    },
  },
  {
    method: 'POST',
    path: /^\/v1\/contentFavorites\/([^/]+)\/remove$/,
    story: async ({ request, match }) => {
      if (!visit) return;
      if (!request.headers.has('authorization')) return { status: 401 };
      const index = visit.findIndex(({ id }) => id === match?.[1]);
      if (index < 0) return { status: 200 };
      const { expectedNote } = (await request.json()) as { expectedNote: string | null };
      if (visit[index]?.note !== expectedNote) return { status: 409 };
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
