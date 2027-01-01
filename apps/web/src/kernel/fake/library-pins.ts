import { curatedCollectionFields, savedCollectionFrom } from '../fixtures/collection-subject';
import type { KernelRecording } from '../fake.ts';
import type { FakeRoute } from '../fake-modules.ts';
import collectionsRecording from '../recorded/library-collections.json';
import collectionRecording from '../recorded/library-collection.json';
import membersRecording from '../recorded/library-collection-members.json';
import {
  bookReviewMembers,
  readingGroupMembers,
  reviewArchiveBook,
  reviewArchiveSize,
  reviewBooks,
  reviewId,
  reviewMember,
} from '../fixtures/collection-showcase';
import entries from '../recorded/library-entries.json';
import { shelfArtwork } from '../fixtures/library-artwork';
import type { CollectionPreview } from '../../library/collections/directory/collection-preview';

export type LibraryNavigationStoryState = {
  pinCount: number;
  unavailableTarget?: boolean;
  failPins?: boolean;
  collectionsDenied?: boolean;
  collectionsUnavailable?: boolean;
  collectionsError?: boolean;
  builtins: 'none' | 'everything' | 'everything-liked';
  collectionCount: number;
  likedVisit?: { accountId: string; subjectId: string };
  directoryPages?: boolean;
  ruleWindows?: boolean;
  shelfCollections?: ReturnType<typeof mixedShelfCollections>;
  collectionTitles?: readonly string[];
  previews?: 'recorded' | 'pending' | 'unavailable';
  conflict?: boolean;
};

const defaults: LibraryNavigationStoryState = {
  pinCount: 0,
  builtins: 'none',
  collectionCount: collectionsRecording.collections.length,
};
let state: LibraryNavigationStoryState = { ...defaults };
let revision = 3;
let pinIds: string[] = [];

export function setLibraryNavigationStoryState(next: Partial<LibraryNavigationStoryState>): void {
  state = { ...defaults, ...next };
  pinIds = Array.from(
    { length: Math.max(0, state.pinCount) },
    (_, index) => collectionsRecording.collections[index]?.id ?? `story-pinned-${index + 1}`,
  );
  revision = 3;
}

function builtins() {
  const everything = {
    id: 'story-builtin-everything',
    membershipKind: 'dynamic',
    builtinKind: 'everything',
    title: null,
    description: null,
    curatorAccountId: state.likedVisit?.accountId ?? 'story-viewer',
    curator: null,
    visibility: 'private',
  };
  const liked = { ...everything, id: 'story-builtin-liked', builtinKind: 'liked' };
  return state.builtins === 'everything-liked'
    ? [everything, liked]
    : state.builtins === 'everything'
      ? [everything]
      : [];
}

function previewFields(collectionId: string): Partial<CollectionPreview> {
  if (!state.previews || state.previews === 'unavailable') return {};
  if (state.previews === 'pending' || collectionId !== collectionRecording.collection.id)
    return { previewStatus: 'pending', previewMembers: [] };
  return {
    previewStatus: 'ready',
    previewMembers: membersRecording.members
      .slice(0, 3)
      .map(({ subjectId, subject }) => ({ target: { family: 'subject' as const, id: subjectId }, subjectId, subject })),
  };
}

// A reading group archive spans two list windows and several preview windows.
const cities = [
  'Naples',
  'Dublin',
  'Kyoto',
  'Lisbon',
  'Seoul',
  'Lagos',
  'Taipei',
  'Paris',
  'Prague',
  'Oslo',
  'Cairo',
  'Mumbai',
];
const themes = [
  'City walks',
  'Oral histories',
  'Poetry in translation',
  'After dark',
  'Short fiction',
  'Films on location',
  'Independent presses',
  'Railway maps',
  'Winter reading',
  'Food writing',
  'Letters home',
  'River crossings',
];
// Same labels, dates and counts. One book belongs to both private reading groups.
const readingGroups = [
  { index: 1, description: 'Bedtime stories for my nephews.', books: [1, 0, 2, 4] },
  { index: 3, description: 'Harbour book club discussions.', books: [3, 0, 5, 7] },
].map(({ index, description, books }) => {
  const source = collectionsRecording.collections[0]!;
  const id = source.id.slice(0, -4) + String(index).padStart(4, '0');
  const members = books.map((n, i) => reviewMember(reviewBooks[n]!, 9200 + index * 10 + i));
  const updatedAt = new Date(Date.UTC(2026, 10, 7, 12 - index)).toISOString();
  return {
    members,
    collection: {
      ...source,
      id,
      description,
      title: collectionRecording.collection.title,
      curatorAccountId: 'story-viewer',
      curator: { ...source.curator, id: 'story-viewer' },
      membershipKind: 'curated',
      memberCount: members.length,
      coverSource: 'none',
      createdAt: updatedAt,
      updatedAt,
    },
  };
});

/** Explicit MixedShelf population shared by the directory, rail and full Collection reader. */
export function mixedShelfCollections(locale: string) {
  const source = collectionsRecording.collections[0]!;
  const books = entries.libraryEntries.slice(0, 4).map(({ subjectId, subject, createdAt }, index) => ({
    id: reviewId(9400 + index),
    target: { family: 'subject' as const, id: subjectId },
    subjectId,
    subject: { ...subject, id: subjectId, cover: shelfArtwork(subjectId) },
    addedAt: createdAt,
    note: null,
  }));
  const novels = bookReviewMembers(locale);
  const club = [
    ...readingGroupMembers(locale),
    ...novels.filter(({ subjectId }) => subjectId !== reviewBooks[0]!.id && subjectId !== reviewBooks[2]!.id),
  ];
  const dynamic = [...books, ...novels].map(({ subjectId, subject }) => ({ kind: 'dynamic', subjectId, subject }));
  return [
    { title: 'Japanese literature', members: books },
    { title: 'Harbour book club', members: club },
    { title: 'Weekend reading', members: [] },
    { title: 'Novels', members: dynamic },
  ].map(({ title, members }, index) => ({
    members,
    collection: {
      ...(members === dynamic ? savedCollectionFrom(source) : { ...source, memberCount: members.length }),
      id: reviewId(9410 + index),
      title,
    },
  }));
}
const directoryTitles = [
  'To read this winter',
  'Books I come back to',
  '雪国と冬の旅 · Snow Country and the long railway journey through the mountains of Niigata',
  'Books I come back to',
  'Le cinéma de la rive gauche',
  '台北散步地圖 · 城市與記憶',
  'Train journeys',
  'Nuits blanches',
  '夜行列車',
  'Night trains',
  'Field recordings',
  'Nuits blanches',
  '冬の本棚',
  'Cartes postales',
  'Books from home',
  'Livres du quartier',
  '여름 독서회',
  ...cities.flatMap((_, i) => themes.map((theme, j) => theme + ' · ' + cities[(i + j) % cities.length])),
  // A single prefix must span the 100-row owner read, including a tie across the return journey.
  ...cities.flatMap((city) =>
    ['architecture', 'cinema', 'food', 'gardens', 'housing', 'music', 'railways', 'theatre', 'waterways'].map(
      (topic) => `Books about ${city} · ${topic}`,
    ),
  ),
  ...cities.map((city) => 'Books from ' + city),
  'Lighthouses of the Outer Hebrides',
  collectionRecording.collection.title,
];

// All synthetic directory rows can be opened. The last row belongs to the recorded editor and its recovery scenarios.
const directoryHeaders = directoryTitles.slice(0, -1).map((title, index) => {
  const source = collectionsRecording.collections[0]!;
  const id = index ? source.id.slice(0, -4) + String(index).padStart(4, '0') : source.id;
  const curated = readingGroups.find((group) => group.collection.id === id);
  if (curated) return curated.collection;
  const updatedAt = new Date(Date.UTC(2026, 10, 7, 12 - index)).toISOString();
  return {
    ...source,
    id,
    title,
    membershipKind: 'curated' as const,
    curatorAccountId: 'story-viewer',
    curator: { ...source.curator, id: 'story-viewer' },
    createdAt: updatedAt,
    updatedAt,
    memberCount: ((index * 3) % 37) + 2,
  };
});

function readingGroup(id: string) {
  if (state.shelfCollections) return state.shelfCollections.find((row) => row.collection.id === id);
  const index = directoryHeaders.findIndex((row) => row.id === id);
  if (index < 0 || (!state.directoryPages && (index !== 0 || state.collectionCount < 1))) return;
  const curated = readingGroups.find((row) => row.collection.id === id);
  if (curated) return curated;
  const header = directoryHeaders[index]!;
  const title = state.directoryPages ? header.title : (state.collectionTitles?.[0] ?? header.title);
  const members = Array.from({ length: header.memberCount }, (_, offset) => {
    const book = index === 0 ? reviewBooks[offset]! : reviewArchiveBook((index * 3 + offset) % reviewArchiveSize);
    return reviewMember(book, 10000 + index * 100 + offset);
  });
  return { collection: { ...header, title }, members };
}

function ownerCollections(preview: boolean, limit: number, params: URLSearchParams): KernelRecording {
  if (state.collectionsDenied) return { status: 403, code: 'forbidden' };
  if (state.collectionsUnavailable)
    return { status: 503, type: 'https://rezics.com/problems/unavailable', code: 'unavailable' };
  if (state.collectionsError)
    return { status: 500, type: 'https://rezics.com/problems/internal_error', code: 'internal_error' };
  const recorded = collectionsRecording.collections
    .slice(0, Math.max(0, state.collectionCount))
    .map((collection, index) => ({
      ...collection,
      title: state.collectionTitles?.[index] ?? collection.title,
      curatorAccountId: 'story-viewer',
      curator: { ...collection.curator, id: 'story-viewer' },
      ...(preview ? previewFields(collection.id) : {}),
    }));
  const dynamic = builtins().map((collection) => ({
    ...collection,
    ...(preview && state.previews && state.previews !== 'unavailable'
      ? { previewStatus: 'pending', previewMembers: [] }
      : {}),
  }));
  const directory =
    state.shelfCollections?.map(({ collection }) => collection) ??
    (state.directoryPages ? [...directoryHeaders, recorded[1]!] : recorded);
  const key = (title: string) => title.normalize('NFKC').toLowerCase();
  const needle = key(params.get('title') ?? '');
  const stored = needle
    ? directory
        .filter((item) => key(item.title).startsWith(needle))
        .sort((a, b) => {
          const left = key(a.title),
            right = key(b.title);
          return left === right ? a.id.localeCompare(b.id) : left < right ? -1 : 1;
        })
    : directory;
  // In the private Lists fixture whole native account pages may contain only saved rules.
  const rules = (start: number, count: number) =>
    Array.from({ length: count }, (_, index) => ({
      ...directoryHeaders[0]!,
      id: reviewId(5400 + start + index),
      title: 'Saved rule ' + (start + index),
      membershipKind: 'dynamic' as const,
    }));
  const all =
    state.ruleWindows && !needle
      ? [
          ...rules(0, 20),
          ...stored.slice(0, 20),
          ...rules(20, 20),
          ...stored.slice(20, 40),
          ...rules(40, 80),
          ...stored.slice(40),
        ]
      : [...dynamic, ...stored];
  const offset = Number(params.get('cursor')?.match(/^directory-(\d+)$/)?.[1] ?? 0);
  const end = offset + limit;
  const collections = all.slice(offset, end).map((collection) => {
    if (!preview || (!state.shelfCollections && state.previews !== 'recorded')) return collection;
    const group = readingGroup(collection.id);
    if (!group) return { ...collection, ...previewFields(collection.id) };
    return {
      ...collection,
      previewStatus: 'ready',
      previewMembers: group.members.slice(0, 3).map(({ subjectId, subject }) => ({
        target: { family: 'subject' as const, id: subjectId },
        subjectId,
        subject,
      })),
    };
  });
  return { status: 200, collections, next: end < all.length ? 'directory-' + end : null };
}

function openApi(): KernelRecording {
  return {
    status: 200,
    openapi: '3.1.0',
    info: { title: 'REZICS Kernel', version: '1' },
    paths: {
      '/v1/libraryPins': { get: { operationId: 'library_pin.list' } },
      '/v1/libraryPins/{collectionId}': {
        put: { operationId: 'library_pin.put' },
        delete: { operationId: 'library_pin.delete' },
      },
    },
    components: { schemas: {}, securitySchemes: {} },
  };
}

function pinTarget(collectionId: string, index: number): unknown {
  if (state.unavailableTarget && index === 0) return null;
  const group = readingGroup(collectionId);
  if (group) return group.collection;
  const recorded = collectionsRecording.collections.find((collection) => collection.id === collectionId);
  const recordedIndex = collectionsRecording.collections.findIndex((collection) => collection.id === collectionId);
  return {
    id: collectionId,
    title:
      state.collectionTitles?.[recordedIndex] ??
      recorded?.title ??
      (index === 2 ? 'Weekend reading' : `Reading list ${index + 1}`),
    ...curatedCollectionFields(),
    description: null,
    curatorAccountId: 'story-viewer',
    curator: null,
    visibility: 'private',
    memberCount: recorded?.memberCount ?? 0,
  };
}

function pins(limit: number): KernelRecording {
  if (state.failPins) return { status: 503, type: 'https://rezics.com/problems/unavailable', code: 'unavailable' };
  const rows = pinIds.slice(0, limit).map((collectionId, index) => ({
    collectionId,
    target: pinTarget(collectionId, index),
  }));
  return {
    status: 200,
    pins: rows,
    revision,
    next: pinIds.length > limit ? 'more-pins' : null,
  };
}

async function pinWrite(request: Request, collectionId: string, method: 'PUT' | 'DELETE'): Promise<KernelRecording> {
  if (state.conflict) return { status: 409, type: 'https://rezics.com/problems/conflict', code: 'conflict' };
  const payload: unknown =
    method === 'PUT'
      ? await request
          .clone()
          .json()
          .catch(() => ({}))
      : {};
  const value = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  if (typeof value.revision === 'number' && value.revision !== revision)
    return { status: 409, type: 'https://rezics.com/problems/conflict', code: 'conflict' };
  const old = pinIds.indexOf(collectionId);
  if (method === 'PUT' && old < 0 && pinIds.length >= 100)
    return { status: 409, type: 'https://rezics.com/problems/conflict', code: 'collection_full' };
  if (method === 'DELETE') {
    pinIds = pinIds.filter((id) => id !== collectionId);
  } else {
    if (old >= 0) pinIds.splice(old, 1);
    const after = value.after;
    const index = after === null ? 0 : typeof after === 'string' ? pinIds.indexOf(after) + 1 : pinIds.length;
    pinIds.splice(index < 0 ? pinIds.length : index, 0, collectionId);
  }
  revision += 1;
  return { status: 200, revision };
}

async function pinRecord(request: Request): Promise<KernelRecording | undefined> {
  const url = new URL(request.url);
  if (request.method === 'GET' && url.pathname === '/v1/openapi.json') return openApi();
  if (request.method === 'GET' && url.pathname === '/v1/libraryPins') {
    const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit')) || 20));
    return pins(limit);
  }
  const match = /^\/v1\/libraryPins\/([^/]+)$/.exec(url.pathname);
  if (match && (request.method === 'PUT' || request.method === 'DELETE'))
    return pinWrite(request, decodeURIComponent(match[1]!), request.method);
  return undefined;
}

function ownerCollectionRecord(request: Request): KernelRecording | undefined {
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.pathname !== '/v1/collections' || !url.searchParams.has('curatorAccountId'))
    return undefined;
  const preview = url.searchParams.get('preview');
  const limit = Number(url.searchParams.get('limit') ?? 20);
  if (preview !== null && (preview !== '3' || url.searchParams.get('view') !== 'FULL' || limit > 20))
    return { status: 400, code: 'invalid_request' };
  return ownerCollections(preview === '3', limit, url.searchParams);
}

function builtinCollectionRecord(request: Request): KernelRecording | undefined {
  const match = /^\/v1\/collections\/([^/]+)$/.exec(new URL(request.url).pathname);
  if (request.method !== 'GET' || !match) return undefined;
  const id = decodeURIComponent(match[1]!);
  const group = readingGroup(id);
  if (group && request.headers.has('authorization')) return { status: 200, collection: group.collection };
  const aliasKind = id === 'dynamic-everything' ? 'everything' : id === 'dynamic-liked' ? 'liked' : undefined;
  const builtin = builtins().find((item) => item.id === id || item.builtinKind === aliasKind);
  if (builtin && aliasKind) builtin.id = id;
  return builtin ? { status: 200, collection: builtin } : undefined;
}

function builtinMembersRecord(request: Request): KernelRecording | undefined {
  const match = /^\/v1\/collections\/([^/]+)\/members$/.exec(new URL(request.url).pathname);
  if (request.method !== 'GET' || !match) return undefined;
  const id = decodeURIComponent(match[1]!);
  const group = readingGroup(id);
  if (group && request.headers.has('authorization')) {
    const query = new URL(request.url).searchParams;
    const cursor = query.get('cursor');
    const offset = cursor ? Number(cursor.match(/^group-(\d+)$/)?.[1]) : 0;
    if (!Number.isSafeInteger(offset)) return { status: 409, code: 'stale_cursor' };
    const end = offset + Number(query.get('limit') ?? 100);
    return {
      status: 200,
      members: group.members.slice(offset, end),
      next: end < group.members.length ? 'group-' + end : null,
    };
  }
  const aliasKind = id === 'dynamic-everything' ? 'everything' : id === 'dynamic-liked' ? 'liked' : undefined;
  if (id === 'story-builtin-liked' && state.likedVisit) {
    const members = membersRecording.members
      .filter((member) => member.subjectId === state.likedVisit?.subjectId)
      .map(({ subjectId, subject }) => ({ subjectId, subject }));
    return { status: 200, members, next: null };
  }
  return builtins().some((item) => item.id === id || item.builtinKind === aliasKind)
    ? { status: 200, members: [], next: null }
    : undefined;
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/openapi.json',
    story: ({ request }) => pinRecord(request),
    fixture: ({ request }) => pinRecord(request),
  },
  {
    method: 'GET',
    path: '/v1/libraryPins',
    story: ({ request }) => pinRecord(request),
    fixture: ({ request }) => pinRecord(request),
  },
  {
    method: 'PUT',
    path: /^\/v1\/libraryPins\/[^/]+$/,
    story: ({ request }) => pinRecord(request),
    fixture: ({ request }) => pinRecord(request),
  },
  {
    method: 'DELETE',
    path: /^\/v1\/libraryPins\/[^/]+$/,
    story: ({ request }) => pinRecord(request),
    fixture: ({ request }) => pinRecord(request),
  },
  {
    method: 'GET',
    path: '/v1/collections',
    story: ({ request }) => ownerCollectionRecord(request),
    fixture: ({ request }) => ownerCollectionRecord(request),
  },
  {
    method: 'GET',
    path: /^\/v1\/collections\/[^/]+$/,
    story: ({ request }) => builtinCollectionRecord(request),
    fixture: ({ request }) => builtinCollectionRecord(request),
  },
  {
    method: 'GET',
    path: /^\/v1\/collections\/[^/]+\/members$/,
    story: ({ request }) => builtinMembersRecord(request),
    fixture: ({ request }) => builtinMembersRecord(request),
  },
];
