import type { FakeRoute } from '../fake-modules';
import { subject } from '../recorded/subject.json';
import { collections } from '../recorded/library-collections.json';
import { storyAccountId } from './identities';

type Bookmark = { audience: 'private' | 'public'; id: string };
let entries: Map<string, Bookmark> | undefined;
const notes = new WeakMap<Bookmark, string | null>();
let statusReads: { singles: number; batches: number; writes: number; failures: number } | undefined;

export function interruptFavoriteStatus() {
  statusReads = { singles: 0, batches: 0, writes: 0, failures: 1 };
  return statusReads;
}

let discussion: string | undefined;
export const readingGroupTitle =
  'Winter reading for the city book club and the riverside library’s annual exchange of translated fiction and poetry';
const readingLists = [
  ...collections,
  ...Array.from({ length: 22 }, (_, index) => ({
    ...collections[index % 2]!,
    id: '01a17a3b-6ef3-71cc-80d0-' + String(index + 1).padStart(12, '0'),
    title:
      index === 1 || index === 20
        ? readingGroupTitle
        : ['Book club', 'Translation notes', 'Reading seminar'][index % 3] + ' · ' + (2026 - Math.floor(index / 3)),
  })),
];
const book = { id: subject.id, family: 'subject' };
let page = book;
export function prepareFavoriteChoices(threadId?: string, existing = false, resource = book) {
  placements.clear();
  statusReads = undefined;
  loseReceipt = false;
  page = resource;
  discussion = threadId;
  const current = new Map<string, Bookmark>();
  entries = current;
  if (existing) savePublicLinkElsewhere();
  return () => {
    if (entries === current) {
      entries = undefined;
      statusReads = undefined;
      discussion = undefined;
    }
  };
}

export function savedDiscussionEntries(threadId: string) {
  if (discussion !== threadId || !entries) return;
  return [...entries].map(([key, copy]) => [key, { ...copy, note: notes.get(copy) ?? null }] as const);
}

export function savePublicLinkElsewhere() {
  if (!entries || entries.has('')) throw new Error('Expected an unsaved page');
  const entry: Bookmark = { id: crypto.randomUUID(), audience: 'public' };
  entries.set('', entry);
  notes.set(entry, 'Compare the two translations.');
}

export function editPublicLinkNote(note: string) {
  const copy = entries?.get('');
  if (!copy) throw new Error('Missing saved page');
  notes.set(copy, note);
}

export function savedAudience() {
  return entries?.get('')?.audience;
}
const placements = new Map<string, string>();
let loseReceipt = false;
export function interruptPlacementReceipt() {
  loseReceipt = true;
}
export function placementCount() {
  return placements.size;
}
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/collections',
    story: ({ request }) => {
      const query = new URL(request.url).searchParams;
      const preview =
        !discussion &&
        page.family === 'subject' &&
        query.get('ownerManagement') === 'true' &&
        query.get('preview') === '3';
      if (
        !entries ||
        !request.headers.has('authorization') ||
        (query.has('ownerManagement') && !preview) ||
        query.get('curatorAccountId') !== storyAccountId()
      )
        return;
      const rows = discussion ? readingLists : collections;
      const start = query.get('cursor') === 'winter' ? 20 : 0;
      return {
        status: 200,
        ...(preview ? { ownerManagement: 'owner', ownerAccountId: storyAccountId() } : {}),
        next: rows.length > start + 20 ? 'winter' : null,
        collections: rows.slice(start, start + 20).map((row) => ({
          ...row,
          ...(preview
            ? {
                previewStatus: 'ready',
                previewMembers: row.visibility === 'public' ? [{ target: book, subjectId: subject.id, subject }] : [],
              }
            : {}),
          membershipKind: 'curated',
          curatorAccountId: storyAccountId(),
          curator: { ...row.curator, id: storyAccountId() },
        })),
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/contentFavorites',
    story: ({ request }) => {
      const id = new URL(request.url).searchParams.get('favoriteId');
      if (!id || discussion || !entries || !request.headers.has('authorization')) return;
      const copy = entries.get('');
      const date = '2026-11-24T08:00:00.000Z';
      return {
        status: 200,
        collectionId: '01a17a3a-20f5-72aa-9f14-f4cc56678184',
        nextCursor: null,
        entries:
          copy?.id === id
            ? [
                {
                  ...copy,
                  note: notes.get(copy) ?? null,
                  target: page,
                  resource: { ...page, title: subject.labels.en },
                  subjectId: page.family === 'subject' ? page.id : null,
                  addedAt: date,
                  updatedAt: date,
                },
              ]
            : [],
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/contentFavorites/states',
    story: ({ request }) => {
      if (!entries || !request.headers.has('authorization')) return;
      const query = new URL(request.url).searchParams;
      const family = query.get('family'),
        id = query.get('id');
      if (!id || (discussion ? family !== 'post' && id !== discussion : id !== page.id || family !== page.family))
        return;
      if (statusReads) {
        if (query.has('postIds')) statusReads.batches++;
        else statusReads.singles++;
        if (statusReads.failures > 0) {
          statusReads.failures--;
          return { status: 503 };
        }
      }
      const rows = entries;
      return {
        status: 200,
        available: true,
        favorite: rows.get(discussion && family === 'post' ? id : '') ?? null,
        posts: (query.get('postIds') ?? '').split(',').flatMap((postId) => {
          const entry = postId && rows.get(postId);
          return entry ? [{ postId, favoriteId: entry.id, audience: entry.audience }] : [];
        }),
      };
    },
  },
  {
    method: 'PUT',
    path: '/v1/contentFavorites/target',
    story: async ({ request }) => {
      const active = entries;
      if (!active || !request.headers.has('authorization') || !request.headers.has('idempotency-key')) return;
      const { target } = (await request.json()) as { target: { id: string; family: string } };
      if (
        discussion
          ? target.family !== 'post' && target.id !== discussion
          : target.id !== page.id || target.family !== page.family
      )
        return;
      const key = discussion && target.family === 'post' ? target.id : '';
      if (statusReads) statusReads.writes++;
      const entry = active.get(key) ?? { id: crypto.randomUUID(), audience: 'private' as const };
      active.set(key, entry);
      return { status: 200, id: entry.id };
    },
  },
  {
    method: 'POST',
    path: /^\/v1\/collections\/([^/]+)\/members$/,
    story: async ({ request, match }) => {
      if (!entries || !request.headers.has('authorization')) return;
      const key = request.headers.get('idempotency-key');
      const list = readingLists.find((row) => row.id === match?.[1]);
      const { target, expectedVisibility } = (await request.json()) as {
        target: { id: string; family: string };
        expectedVisibility: string;
      };
      if (!key || !list || !target.id || expectedVisibility !== list.visibility) return { status: 409 };
      const id = placements.get(key) ?? crypto.randomUUID();
      placements.set(key, id);
      if (loseReceipt) {
        loseReceipt = false;
        return { status: 503 };
      }
      return { status: 200, member: { id, target } };
    },
  },
  {
    method: 'PATCH',
    path: /^\/v1\/contentFavorites\/([^/]+)$/,
    story: async ({ request, match }) => {
      if (!entries || !request.headers.has('authorization') || !request.headers.has('idempotency-key')) return;
      const entry = [...entries].find(([, row]) => row.id === match?.[1]);
      if (!entry) return { status: 404 };
      const [key, copy] = entry;
      const { audience, note, expectedNote, moveToFirst } = (await request.json()) as {
        audience?: string;
        note?: string | null;
        expectedNote?: string | null;
        moveToFirst?: boolean;
      };
      if (discussion && (note !== undefined || moveToFirst)) {
        if (note !== undefined) {
          if ((notes.get(copy) ?? null) !== expectedNote) return { status: 409 };
          notes.set(copy, note);
        }
        if (moveToFirst) {
          entries.delete(key);
          entries.set(key, copy);
        }
        return { status: 200, id: copy.id };
      }
      if (audience !== 'private' && audience !== 'public') return { status: 400 };
      copy.audience = audience;
      return { status: 200, id: copy.id };
    },
  },
  {
    method: 'POST',
    path: /^\/v1\/contentFavorites\/([^/]+)\/remove$/,
    story: async ({ request, match }) => {
      if (!entries || !request.headers.has('authorization') || !request.headers.has('idempotency-key')) return;
      for (const [key, copy] of entries) {
        if (copy.id !== match?.[1]) continue;
        const { expectedNote } = (await request.json()) as { expectedNote: string | null };
        if ((notes.get(copy) ?? null) !== expectedNote) return { status: 409 };
        entries.delete(key);
        return { status: 200 };
      }
      return { status: 200 };
    },
  },
];
