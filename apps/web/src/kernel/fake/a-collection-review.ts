import { curatedCollectionFields } from '../fixtures/collection-subject';
import type { SearchText } from '../../../../../packages/search-text/src/index.ts';
import { isCatalogueTarget, isCollectionTarget } from '@rezics/operations/resource';
import { chooseLabel } from '@rezics/definitions';
import { exampleSearchLink } from './search-link';
import {
  PAGE_GLOBAL_CONTEXT,
  definedViews,
  planReads,
  platformRegistry,
  profileDigest,
  resolveView,
  type PageContinuation,
  type PresentationProfile,
  type View,
} from '@rezics/composition';
import {
  BOOK_TAG_LIMIT,
  EDITION_CARD_PROPERTIES,
  WORK_EDITION_FACTS,
  directBookTagIds,
  bookCardSelection,
  bookCardFactOrder,
  calendarRangeMatches,
  compareDecimals,
  parseDiscoveryFilter,
  readBookCharacterSearch,
  type DiscoveryFilterDocument,
} from '@rezics/filter';
import profileJson from '@rezics/composition/profiles/platform.json';
import type { KernelRecording } from '../fake';
import { surveyPublication } from './collection-presentation-windows';
import { collectionBookDestination } from './collection-stories';
import { interfaceCursors, interfaceInventory, interfaceRealmId } from './realm-home-interface';
import { storyFollowPoint } from './follow-point';
import type { FakeRoute } from '../fake-modules';
import type { DiscoveryHit, DiscoveryPage } from '../../search/discovery';
import { GLOBAL, QUESTION } from '../../ratings/question-ids';
import { PUBLIC_RATING_SCALE } from '../../ratings/question-contract';
import {
  bookReviewMembers,
  classicCatalogueBooks,
  mediaReviewMembers,
  reviewArchiveBook,
  reviewArchiveBookById,
  reviewArchiveSize,
  reviewBooks,
  reviewDate,
  reviewFacts,
  reviewId,
  reviewItemMap,
  reviewMember,
  reviewLiterary,
  readingGroupMembers,
  reviewSubjectRead,
  reviewSummary,
  type ReviewItem,
} from '../fixtures/collection-showcase';
import definitions from '../recorded/definitions-release.json';
import collectionRecording from '../recorded/library-collection.json';
import { fixtureWindow } from './collection-search-window';
import { addBookShelfFacts, bookShelfAdvice } from './book-discovery-shelf';
import { bookSearchEntry, bookSearchShelfRoutes, prepareBookSearchShelf } from './book-search-shelf';
import { communityAuthor } from './subject-community';
import { storyAccountId, storyViewerId } from './identities';

/** Exact identities keep these illustrative responses separate from recordings and other Web owners. */
export const collectionReviewIds = {
  books: reviewId(701),
  media: reviewId(702),
  owner: reviewId(703),
  empty: reviewId(704),
  sparse: reviewId(705),
  unavailable: reviewId(706),
  readingGroup: reviewId(707),
} as const;
export const collectionReviewCursor = 'collection review /+== native frontier : second';
export const collectionReviewLastCursor = 'collection review /+== sparse frontier : final';
export const bookReviewCursor = 'book catalogue /+== native frontier : second';
const walks = ['Harbour walks', 'Harbour walks'];
const readingCircles = ['South Wharf', 'Windward', 'North Quay', 'Old Port', 'East Pier', 'Shipyard'];
const archive = ['Winter reading', 'New voices', 'Summer crossings', 'After the last train']
  .flatMap((theme) => readingCircles.map((name) => `${theme} · ${name}`))
  .slice(0, 22);
type ReviewCollection = keyof typeof collectionReviewIds | number;
const collectionId = (kind: ReviewCollection) =>
  typeof kind === 'number' ? reviewId(800 + kind) : collectionReviewIds[kind];
export type CollectionSearchOutcome =
  | 'ready'
  | 'interrupted'
  | 'denied'
  | 'restart'
  | 'standalone'
  | 'long'
  | 'windowed'
  | 'preparing'
  | 'prepared'
  | 'index-wait'
  | 'invalid-delay'
  | 'revoked'
  | 'unsupported';
export type PrivateCollectionReads = { authenticated: boolean; input: SearchInput; at: number }[];
export type BookListScenario =
  | 'ready'
  | 'empty'
  | 'sparse'
  | 'unavailable'
  | 'large'
  | { editions: readonly ReviewItem[] }
  | { catalogue: readonly ReviewItem[]; searchOnly?: boolean }
  | {
      collection: 'books';
      accountId: string;
      query: string;
      outcome: CollectionSearchOutcome;
      pageTags?: boolean;
      sharedVisit?: (visit: string) => 'changed' | 'progress' | 'interrupted' | 'ready';
      privateReads?: PrivateCollectionReads | undefined;
      releaseResponse?: Promise<void> | undefined;
    };
let activeBookList: BookListScenario | undefined;
let directory: 'sample' | 'many' | 'preparing' | undefined;
const failures = new Set<string>();

// A linked Work catalogue can reuse Search while retaining its full Subject and reader fixtures.
function hasSubjectFixture() {
  return typeof activeBookList === 'object' && 'catalogue' in activeBookList && activeBookList.searchOnly;
}

// Isolated catalogues carry their own identities. Only known books have fixture figures.
function selectedCatalogue() {
  return typeof activeBookList === 'object' && 'catalogue' in activeBookList ? activeBookList.catalogue : undefined;
}

function collectionSearch() {
  return typeof activeBookList === 'object' && 'collection' in activeBookList ? activeBookList : undefined;
}

// The two adjacent authors have identically titled books across the first page boundary.
export function preparedBook(index: number): ReviewItem {
  const book = reviewArchiveBook(index);
  const group = Math.floor(index / 100);
  const label = ['Lighthouses', 'Ferries', 'Islands', 'Sea charts', 'Harbours'][group]!;
  return {
    ...book,
    id: reviewId(6000 + index),
    labels: { en: `Harbour Journal ` + String(index === 100 ? 100 : index + 1).padStart(3, '0') },
    words: 115600 + index,
    ...(collectionSearch()?.pageTags && {
      chapters: 101,
      keywords: [{ id: reviewId(7100 + group), label, scheme: { id: reviewId(7001), label: 'Themes' } }],
    }),
    description: `A year on the waterfront, told through the harbour keeper’s letters.`,
  };
}

const preparedCursors = [
  'prepared /+== summer',
  'prepared /+== autumn',
  'prepared /+== winter',
  'prepared /+== spring',
];

function canReadCollection(request: Request, input: SearchInput) {
  const search = collectionSearch();
  if (!search) return true;
  const id = input.scope?.kind === 'collection' ? input.scope.id : scopedCollection(input.filter);
  return (
    search.outcome !== 'denied' &&
    (search.sharedVisit
      ? !request.headers.has('authorization')
      : request.headers.has('authorization') && storyAccountId() === search.accountId) &&
    (search.outcome === 'standalone'
      ? !id && input.population?.realm === interfaceRealmId
      : id === collectionReviewIds[search.collection])
  );
}

export function prepareCollectionDirectory(size: 'sample' | 'many' | 'preparing' = 'sample') {
  directory = size;
  failures.clear();
  return () => {
    directory = undefined;
  };
}

/** A new visit resets failures; effect reattachment only resumes its transport selection. */
export function selectBookListReview(scenario?: BookListScenario, reset = true) {
  activeBookList = scenario;
  if (reset) {
    failures.clear();
    prepareBookSearchShelf();
  }
}
const journey = {
  title: 'The last ferry home',
  description:
    'Follow a red pier through books, games and animation. Save your game at the pier. We’ll come back after dark.',
};
function ownerVisit(locale: string) {
  return {
    rows: mediaReviewMembers(locale),
    metadata: {
      revision: 1,
      title: journey.title,
      description: journey.description,
      visibility: 'public' as 'public' | 'private' | 'unlisted',
    },
    receipts: new Map<string, KernelRecording>(),
  };
}
let editor: ReturnType<typeof ownerVisit> | undefined;
let follows = new Set<string>();
export function prepareCollectionVisit(kind: keyof typeof collectionReviewIds, locale: string) {
  activeBookList = undefined;
  failures.clear();
  follows = new Set<string>();
  const visit = kind === 'owner' ? ownerVisit(locale) : undefined;
  editor = visit;
  return () => {
    if (editor === visit) editor = undefined;
  };
}
export function collectionReviewPath(kind: keyof typeof collectionReviewIds, query = '') {
  return `/collections/${collectionReviewIds[kind]}${query ? `?${query}` : ''}`;
}
const localeOf = (request: Request) => request.headers.get('accept-language')?.split(',')[0]?.trim() ?? 'en';
const profile = profileJson as PresentationProfile;
const collectionKinds = new Map<string, ReviewCollection>(
  Object.entries(collectionReviewIds).map(([kind, id]) => [id, kind as keyof typeof collectionReviewIds]),
);

for (let index = 0; index < walks.length + archive.length; index++) collectionKinds.set(collectionId(index), index);

/** This fixture evaluates the closed wire predicate at the fake transport, never in a list consumer. */
function matches(entry: ReviewItem, filter: DiscoveryFilterDocument | undefined): boolean {
  if (!filter) return true;
  if ('and' in filter) return filter.and.every((part) => matches(entry, part));
  if ('or' in filter) return filter.or.some((part) => matches(entry, part));
  if ('not' in filter) return !matches(entry, filter.not);
  if ('type' in filter) return filter.type.in.includes(entry.type);
  if ('kind' in filter) return filter.kind.in.includes(entry.type);
  if ('statement' in filter) {
    const condition = filter.statement;
    if (condition.property === 'schema:keywords' && 'in' in condition)
      return !!entry.keywords?.some(
        (tag) => condition.in.includes(tag.id) && (!condition.concept || condition.concept.scheme === tag.scheme.id),
      );
    const facts = reviewFacts(entry)[condition.property] ?? [];
    if ('in' in condition)
      return facts.some((fact) =>
        fact.kind === 'item'
          ? condition.in.includes(fact.id)
          : fact.kind === 'code' && condition.in.includes(fact.value),
      );
    if ('range' in condition)
      return facts.some((fact) => {
        const range = condition.range;
        if (range.type === 'time') return fact.kind === 'time' && calendarRangeMatches(fact, range);
        if (range.unit !== undefined) {
          if (fact.kind !== 'quantity' || fact.unit !== range.unit) return false;
          const lower = range.gte === undefined ? 0 : compareDecimals(fact.amount, String(range.gte));
          const upper = range.lte === undefined ? 0 : compareDecimals(fact.amount, String(range.lte));
          return lower !== undefined && upper !== undefined && lower >= 0 && upper <= 0;
        }
        if (fact.kind !== 'time') return false;
        return (
          (range.gte === undefined || fact.year >= range.gte) && (range.lte === undefined || fact.year <= range.lte)
        );
      });
    return false;
  }
  // Collection scope is attached by the existing facet reader. The selected catalogue is already bounded to it.
  return 'collection' in filter;
}
function filterOf(request: Request): DiscoveryFilterDocument | undefined {
  const value = new URL(request.url).searchParams.get('filter');
  return value ? (JSON.parse(value) as DiscoveryFilterDocument) : undefined;
}
function firstFailure(key: string) {
  if (failures.has(key)) return false;
  failures.add(key);
  return true;
}
function collectionRows(kind: ReviewCollection, locale: string) {
  if (kind === 'owner' && editor) return editor.rows;
  if (typeof kind === 'number') {
    const pool = kind % 2 ? mediaReviewMembers(locale) : bookReviewMembers(locale);
    const offset = kind < walks.length ? 0 : kind % pool.length;
    return [...pool.slice(offset), ...pool.slice(0, offset)]
      .slice(0, kind < walks.length ? 8 : 2 + (kind % 6))
      .map((member, index) => ({ ...member, id: reviewId(4000 + kind * 10 + index) }));
  }
  if (kind === 'readingGroup') return readingGroupMembers(locale);
  return kind === 'books' ? bookReviewMembers(locale) : kind === 'empty' ? [] : mediaReviewMembers(locale);
}

function reviewCollection(kind: ReviewCollection, all: ReturnType<typeof collectionRows>) {
  const id = collectionId(kind);
  const circle =
    typeof kind === 'number'
      ? {
          id: reviewId(760 + (kind % readingCircles.length)),
          handle: readingCircles[kind % readingCircles.length]!.toLowerCase().replace(' ', '-'),
          displayName:
            kind % readingCircles.length < walks.length
              ? 'Coast Readers'
              : readingCircles[kind % readingCircles.length]!,
        }
      : undefined;
  const book = kind === 'books' || (typeof kind === 'number' && kind % 2 === 0);
  const owner = kind === 'owner';
  const curator =
    circle ??
    (owner
      ? { id: storyViewerId, handle: 'mira', displayName: 'Mira Okabe' }
      : kind === 'readingGroup'
        ? { id: communityAuthor.id, handle: communityAuthor.handle, displayName: communityAuthor.displayName }
        : { id: reviewId(700), handle: 'harbour-library', displayName: 'Harbour Library' });
  return {
    ...collectionRecording.collection,
    id,
    curatorAccountId: curator.id,
    curator,
    title:
      kind === 'readingGroup'
        ? 'The last ferry on page and screen'
        : typeof kind === 'number'
          ? (walks[kind] ?? archive[kind - walks.length]!)
          : kind === 'books'
            ? 'Stories for a slower afternoon'
            : kind === 'empty'
              ? 'The next coastal journey'
              : journey.title,
    description:
      kind === 'readingGroup'
        ? 'Read the novel before and after our screening. Bring a sketch of the harbour to the reading group.'
        : typeof kind === 'number'
          ? kind < walks.length
            ? 'Stories that start at the water’s edge.'
            : ''
          : kind === 'books'
            ? 'Eight stories about finding a place in the world, from a changing coastline to a garden beside the tracks.'
            : kind === 'empty'
              ? 'For the train from the old port to the salt marshes.'
              : journey.description,
    visibility: 'public',
    revision: 1,
    memberCount: all.length,
    presentationKind: book ? 'schema:Book' : null,
    presentationKindSource: book ? 'owner' : 'mixed',
    cover: all[0]?.subject?.cover ?? null,
    coverSource: all.length ? 'member' : 'none',
    updatedAt: reviewDate,
    ...(owner && editor ? editor.metadata : {}),
  } as const;
}

// The owner example retains exact occurrence edits across its routed readback, only for this visit.
const editVisit: NonNullable<FakeRoute['story']> = async ({ request, match }) => {
  const visit = editor;
  if (!visit || !request.headers.has('authorization')) return;
  const key = request.headers.get('idempotency-key');
  const invalid = { status: 400, code: 'invalid_request' };
  if (!key) return invalid;
  const body = (await request.json()) as Record<string, unknown>;
  const replay = visit.receipts.get(key);
  if (replay) return replay;
  const { rows, metadata } = visit;
  const memberId = match?.[1];
  let result: KernelRecording;
  if (memberId) {
    if (request.headers.get('if-match') !== `"${metadata.revision}"`) return { status: 409, code: 'conflict' };
    const row = rows.find((row) => row.id === memberId);
    if (!row) return { status: 404, code: 'not_found' };
    if (request.method === 'PATCH') row.note = typeof body.note === 'string' ? body.note : null;
    else {
      const rest = rows.filter((other) => other !== row);
      const position =
        body.after === undefined
          ? rest.length
          : body.after === null
            ? 0
            : rest.findIndex((other) => other.id === body.after) + 1;
      if (body.after && !position) return invalid;
      rest.splice(position, 0, row);
      visit.rows = rest;
      metadata.revision++;
    }
    result = {
      status: 200,
      member: row,
      ...(request.method === 'POST' ? { headers: { 'Library-Collection-Revision': String(metadata.revision) } } : {}),
    };
  } else if (request.method === 'POST') {
    if (body.expectedVisibility !== metadata.visibility) return { status: 409, code: 'conflict' };
    const item = isCollectionTarget(body.target) && isCatalogueTarget(body.target) && reviewItemMap.get(body.target.id);
    if (!item) return invalid;
    const member = reviewMember(
      item,
      500 + rows.length + 1,
      localeOf(request),
      typeof body.note === 'string' ? body.note : '',
    );
    rows.push(member);
    metadata.revision++;
    result = { status: 201, member };
  } else {
    if (body.revision !== metadata.revision) return { status: 409, code: 'conflict' };
    if (typeof body.title !== 'string') return invalid;
    metadata.title = body.title;
    metadata.description = typeof body.description === 'string' ? body.description : '';
    if (body.visibility === 'public' || body.visibility === 'private' || body.visibility === 'unlisted')
      metadata.visibility = body.visibility;
    metadata.revision++;
    result = { status: 200, collection: reviewCollection('owner', rows) };
  }
  visit.receipts.set(key, structuredClone(result));
  return result;
};

const collectionAnswer: NonNullable<FakeRoute['story']> = ({ request, match }) => {
  const id = match?.[1];
  const kind = id ? collectionKinds.get(id) : undefined;
  if (kind === undefined) return;
  const url = new URL(request.url);
  const locale = localeOf(request);
  if (kind === 'owner' && editor?.metadata.visibility === 'private' && !request.headers.has('authorization'))
    return { status: 404, code: 'not_found' };
  const search = collectionSearch();
  const privateOwner = search?.privateReads && search.collection === kind ? search.accountId : undefined;
  if (privateOwner && (!request.headers.has('authorization') || storyAccountId() !== privateOwner))
    return { status: 404, code: 'not_found' };
  const all = collectionRows(kind, locale);
  if (!match?.[2]) {
    const collection = reviewCollection(kind, all);
    if (privateOwner)
      return {
        status: 200,
        collection: {
          ...collection,
          visibility: 'private',
          curatorAccountId: privateOwner,
          curator: { ...collection.curator, id: privateOwner },
        },
      };
    return { status: 200, collection };
  }
  const cursor = url.searchParams.get('cursor');
  if (cursor !== null && ![collectionReviewCursor, collectionReviewLastCursor].includes(cursor))
    return { status: 409, code: 'stale_cursor' };
  if (kind === 'unavailable' && firstFailure(`${url.href}:${request.headers.get('authorization') ?? 'anonymous'}`))
    return { status: 503, code: 'dependency_unavailable' };
  const filter = filterOf(request);
  const rows = all.filter((member) => matches(reviewItemMap.get(member.subjectId!)!, filter));
  if (kind === 'sparse') {
    if (!cursor) return { status: 200, members: [], next: collectionReviewCursor };
    if (cursor === collectionReviewCursor)
      return { status: 200, members: rows.slice(0, 1), next: collectionReviewLastCursor };
    return { status: 200, members: rows.slice(1), next: null };
  }
  const split = kind === 'books' ? 6 : 7;
  return {
    status: 200,
    members: cursor ? rows.slice(split) : rows.slice(0, split),
    next: !cursor && rows.length > split ? collectionReviewCursor : null,
  };
};

const ratingTiers = 5;
function ratingTier(entry: ReviewItem) {
  return Number(entry.id.slice(-3)) % ratingTiers;
}
function rating(entry: ReviewItem) {
  const score = 7 + ratingTier(entry) * 0.5;
  return {
    questionId: QUESTION,
    populationId: GLOBAL,
    scale: { ...PUBLIC_RATING_SCALE, displayStep: 1 },
    count: 18 + Number(entry.id.slice(-3)),
    state: 'ready' as const,
    mean: score,
    score,
  };
}

// The classics and other isolated titles have no published score. Match the invented
// books by identity so copies with extra keywords keep their original Global figures.
const bookFigures = new Map(reviewBooks.map((entry) => [entry.id, rating(entry)]));
const byName = (a: ReviewItem, b: ReviewItem) =>
  (a.labels.en ?? '').localeCompare(b.labels.en ?? '', 'en') || a.id.localeCompare(b.id);
function byPublicRating(a: ReviewItem, b: ReviewItem) {
  return (bookFigures.get(b.id)?.score ?? -1) - (bookFigures.get(a.id)?.score ?? -1) || byName(a, b);
}

// Two publications in the example Realm rank in the opposite order to Global.
function byRealmRating(rows: ReviewItem[]) {
  const published = [reviewBooks[4]!.id, reviewBooks[0]!.id];
  const tail = rows.filter((row) => !published.includes(row.id));
  return [...published.flatMap((id) => rows.filter((row) => row.id === id)), ...tail.sort(byName)];
}

type SearchInput = {
  descriptions?: boolean;
  textField?: string;
  realmId?: string;
  bookPreviewDay?: number;
  properties?: string[];
  collectionDirectory?: { presentationKind?: string; curator?: string; subject?: string; order: 'recent' | 'popular' };
  representation?: string;
  prepareShare?: boolean;
  text?: SearchText;
  emptyRecovery?: boolean;
  filter?: DiscoveryFilterDocument;
  sort?: string;
  population?: { realm: string };
  cursor?: string;
  limit?: number;
  scope?: { kind: string; id: string };
  languages?: string[];
  kindPage?: { cursor?: string };
  facets?: { property: string; size?: number; cursor?: string }[];
};
type CatalogueHit = Extract<DiscoveryHit, { summary: { kind: 'subject' } }>;
function matchesText(text: SearchText, values: string[]): boolean {
  if (typeof text === 'string') return values.some((value) => value.includes(text.trim().toLocaleLowerCase()));
  if (text.kind === 'not') return !matchesText(text.child, values);
  if (text.kind === 'and') return text.children.every((child) => matchesText(child, values));
  if (text.kind === 'or') return text.children.some((child) => matchesText(child, values));
  return 'value' in text && matchesText(text.value, values);
}

function* searchEntries(input: SearchInput, { offset = 0, facetsOnly = false } = {}) {
  const text = input.text;
  const accepts = (entry: ReviewItem) =>
    matches(entry, input.filter) &&
    (!text ||
      matchesText(
        text,
        [
          ...Object.values(entry.labels),
          entry.description,
          ...Object.values(entry.descriptions ?? {}),
          entry.creator?.label ?? '',
        ].map((value) => value.toLocaleLowerCase()),
      ));
  const scoped = collectionSearch();
  const catalogue =
    scoped?.outcome === 'prepared'
      ? Array.from({ length: 420 }, (_, index) => preparedBook(index))
      : scoped?.outcome === 'long'
        ? Array.from({ length: reviewArchiveSize }, (_, index) => reviewArchiveBook(index))
            .filter((item) => item.labels.en!.startsWith('The '))
            .slice(0, 42)
        : scoped && scoped.outcome !== 'standalone'
          ? collectionRows(scoped.collection, 'en').map((member) => reviewItemMap.get(member.subjectId!)!)
          : editor
            ? [...reviewItemMap.values()]
            : (selectedCatalogue() ?? [
                ...(activeBookList === 'ready' ? classicCatalogueBooks : reviewBooks),
                ...reviewLiterary,
                ...(typeof activeBookList === 'object' && 'editions' in activeBookList ? activeBookList.editions : []),
              ]);
  const entries = catalogue.filter(accepts);
  const ranked = input.sort === 'rating' && activeBookList !== 'ready' && !selectedCatalogue();
  // IDs ascend from the ordinary titles through archive ID 1000 and up. Its suffix starts at
  // zero, so stepping by five yields rating ties in ID order without sorting the whole archive.
  const stride = ranked ? ratingTiers : 1;
  for (let tier = stride - 1; tier >= 0; tier--) {
    for (const entry of entries) {
      if (ranked && ratingTier(entry) !== tier) continue;
      if (offset) offset--;
      else yield entry;
    }
    if (activeBookList !== 'large') continue;
    let start = tier;
    if (!text && (!input.filter || 'type' in input.filter)) {
      // Every archive title is a Book with the same item facets as one of the eight examples.
      if (facetsOnly || !matches(reviewBooks[0]!, input.filter)) continue;
      const skip = Math.min(offset, Math.ceil((reviewArchiveSize - start) / stride));
      offset -= skip;
      start += skip * stride;
    }
    for (let index = start; index < reviewArchiveSize; index += stride) {
      const entry = reviewArchiveBook(index);
      if (!accepts(entry)) continue;
      if (offset) offset--;
      else yield entry;
    }
  }
}

const archiveCursorPrefix = 'book archive /+== native frontier : ';
function archivePage(input: SearchInput) {
  const limit = Math.min(input.limit ?? 20, 20);
  const page = input.cursor ? Number(input.cursor.slice(archiveCursorPrefix.length)) : 1;
  if (input.cursor && (!Number.isSafeInteger(page) || page < 2 || input.cursor !== archiveCursorPrefix + page)) return;
  const selected: ReviewItem[] = [];
  for (const entry of searchEntries(input, { offset: (page - 1) * limit })) {
    if (selected.length === limit) return { selected, next: archiveCursorPrefix + (page + 1) };
    selected.push(entry);
  }
  if (input.cursor && !selected.length) return;
  return { selected, next: null };
}

export function collectionReviewCard(kind: ReviewCollection, members: ReturnType<typeof collectionRows>) {
  const item = reviewCollection(kind, members);
  const preview = members.slice(0, 3).flatMap(({ id, subject }) =>
    subject
      ? [
          {
            id,
            subject: {
              id: subject.id,
              type: subject.type,
              types: subject.types,
              label: typeof subject.label === 'string' ? { value: subject.label, language: 'en' } : subject.label,
            },
          },
        ]
      : [],
  );
  return {
    kind: 'collection' as const,
    id: item.id,
    destination: `/collections/${item.id}` as const,
    title: item.title,
    description: item.description,
    visibility: 'public' as const,
    revision: item.revision,
    sourceGeneration: '1',
    presentationKind: item.presentationKind,
    presentationKindSource: item.presentationKindSource,
    cover: item.cover && {
      ...item.cover,
      credit: item.cover.credit && {
        ...item.cover.credit,
        obligations: [...(item.cover.credit.obligations ?? [])],
      },
    },
    coverSource: item.coverSource,
    curator: {
      state: 'available' as const,
      id: item.curatorAccountId,
      label: item.curator.displayName,
      destination: typeof kind === 'number' || kind === 'readingGroup' ? (`/@${item.curator.handle}` as const) : null,
    },
    ...curatedCollectionFields(item.capabilities),
    memberCount: members.length,
    orderEpoch: 1,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    preview: preview.length
      ? { state: 'available' as const, members: preview, partial: false, truncated: members.length > preview.length }
      : { state: 'empty' as const },
  };
}

function directoryAnswer(input: SearchInput) {
  const selection = input.collectionDirectory;
  const query = typeof input.text === 'string' ? input.text.trim().toLocaleLowerCase() : undefined;
  const kinds: ReviewCollection[] = [
    'books',
    'media',
    ...(directory === 'many' ? archive.map((_, i) => i + walks.length) : []),
    ...(directory ? [0, 1] : []),
    'empty',
  ];
  if (selection?.order === 'popular') kinds.reverse();
  const hits: DiscoveryHit[] = [];
  for (const kind of kinds) {
    const members = collectionRows(kind, input.languages?.[0] ?? 'en');
    const item = collectionReviewCard(kind, members);
    if (
      (query && !`${item.title} ${item.description}`.toLocaleLowerCase().includes(query)) ||
      (selection?.presentationKind && selection.presentationKind !== (item.presentationKind ?? 'mixed')) ||
      (selection?.curator && selection.curator !== item.curator.id) ||
      (selection?.subject && !members.some((member) => member.subject?.id === selection.subject))
    )
      continue;
    hits.push({
      key: { owner: 'library', kind: 'collection', route: 0, id: item.id },
      matchEvidence: { state: 'unsupported' },
      summary: {
        kind: 'collection',
        value: { id: item.id, title: item.title, description: item.description, card: item },
      },
    });
  }
  const key = JSON.stringify([selection, query, input.languages]);
  const gap = directory === 'many' && selection && hits.length > 24 ? 24 : 0;
  const page = fixtureWindow(
    {
      key,
      size: hits.length + gap,
      ...(gap ? { undisclosed: [24, 48] as const } : {}),
    },
    input.cursor ?? null,
    input.limit ?? 24,
    (index) => hits[index >= 48 ? index - gap : index]!,
  );
  if (!page) return { status: 409, code: 'search_restart_required' };
  if (gap && input.cursor && !page.rows.length && firstFailure(input.cursor))
    return { status: 503, code: 'dependency_unavailable' };
  return {
    status: 200,
    hits: page.rows,
    kinds: { values: [{ id: 'collection', labels: { en: 'Collections' }, icon: 'collection' }], next: null },
    next: page.next,
    as_of: reviewDate,
  };
}
const bookSuggestions: NonNullable<FakeRoute['story']> = ({ request }) => {
  if (!activeBookList && !editor) return;
  const params = new URL(request.url).searchParams;
  const text = params.get('q')?.trim();
  if (!text) return;
  const locale = params.get('languages') ?? localeOf(request);
  const limit = Math.min(8, Number(params.get('limit')) || 8);
  const filter = params.get('filter');
  const input: SearchInput = { text };
  if (filter !== null) {
    try {
      input.filter = parseDiscoveryFilter(JSON.parse(filter));
    } catch {
      return { status: 400, code: 'invalid_request' };
    }
  }
  if (!canReadCollection(request, input)) return { status: 403, code: 'forbidden' };
  const catalogue = selectedCatalogue();
  if (catalogue && input.filter && 'type' in input.filter && input.filter.type.in.includes('skos:Concept')) {
    const tags = new Map(catalogue.flatMap((item) => item.keywords ?? []).map((tag) => [tag.id, tag]));
    const subjects = [...tags.values()]
      .flatMap(({ id, label, labels }) => {
        const names = { en: label, ...labels };
        if (
          !matchesText(
            text,
            Object.values(names).map((name) => name.toLocaleLowerCase()),
          )
        )
          return [];
        const chosen = chooseLabel(names, [locale])!;
        return [{ id, type: 'skos:Concept', labels: { [chosen.language]: chosen.value }, summary: null }];
      })
      .slice(0, limit);
    return { status: 200, subjects, as_of: reviewDate };
  }
  const subjects = [];
  if (activeBookList !== 'empty') {
    for (const entry of searchEntries(input)) {
      subjects.push({
        id: entry.id,
        type: entry.type,
        labels: entry.labels,
        facts: reviewFacts(entry),
        summary: reviewSummary(entry, locale),
      });
      if (subjects.length >= limit) break;
    }
  }
  return { status: 200, subjects, as_of: reviewDate };
};

/** The sample index emits a literal fragment from the opened Book's own text. */
function bookMatch(
  entry: ReviewItem,
  query: SearchInput['text'],
  locale: string,
): CatalogueHit['matchEvidence'] | undefined {
  if (!entry.descriptions || typeof query !== 'string' || !query.trim()) return;
  const language = entry.descriptions[locale] ? locale : 'en';
  const title = entry.labels[language] ?? '';
  const phrase = query.trim();
  const field = title.toLowerCase().includes(phrase.toLowerCase()) ? 'title' : 'description';
  const source = field === 'title' ? title : (entry.descriptions[language] ?? entry.description);
  const index = source.toLowerCase().indexOf(phrase.toLowerCase());
  if (index < 0) return;
  const prefix = source.slice(0, index);
  const before = field === 'title' ? prefix : Array.from(prefix).slice(-32).join('');
  const text = before + Array.from(source.slice(index)).slice(0, 42).join('');
  if (
    text.slice(before.length, before.length + phrase.length).toLowerCase() !== phrase.toLowerCase() ||
    new TextEncoder().encode(text).length > 256
  )
    return;
  return {
    state: 'current',
    query: '0'.repeat(64),
    source: { id: entry.id, revision: 1 },
    reasons: [{ field, language, text, spans: [{ start: before.length, end: before.length + phrase.length }] }],
  };
}

const searchAnswer: NonNullable<FakeRoute['story']> = async ({ request }) => {
  const input = (await request.json()) as SearchInput;
  const discovery = input.representation === 'discovery-v1';
  if (discovery && input.collectionDirectory && directory === 'preparing')
    return { status: 503, code: 'index_not_ready' };
  if (discovery && input.collectionDirectory) return directoryAnswer(input);
  if (directory && discovery && typeof input.text === 'string' && input.filter && 'and' in input.filter) {
    const [filter] = input.filter.and;
    if (
      input.filter.and.length === 1 &&
      filter &&
      'kind' in filter &&
      filter.kind.in.length === 1 &&
      filter.kind.in[0] === 'collection'
    )
      return directoryAnswer(input);
  }
  if (!activeBookList) return;
  const scoped = collectionSearch();
  if (scoped?.privateReads) {
    const authenticated = request.headers.has('authorization');
    scoped.privateReads.push({ authenticated, input, at: Date.now() });
    if (!authenticated || storyAccountId() !== scoped.accountId) return { status: 404, code: 'not_found' };
  }
  if (!canReadCollection(request, input)) return { status: 403, code: 'forbidden' };
  if (input.prepareShare) return exampleSearchLink(input);
  if (scoped) {
    // Strict simulated catalogue transport. No mixed page or fallback if the principal, scope or order drift.
    if (scoped.outcome === 'revoked') return { status: 401, code: 'invalid_credentials' };
    if (scoped.outcome === 'unsupported') return { status: 422, code: 'unsupported_query' };
    const ranked = input.population?.realm === interfaceRealmId;
    if (
      input.representation !== undefined ||
      input.kindPage ||
      'kindCountLeaf' in input ||
      'facetPreview' in input ||
      'ratingPopulation' in input ||
      'emptyRecoveryActions' in input ||
      (input.population && (!ranked || input.sort !== 'rating')) ||
      (input.sort !== undefined && input.sort !== 'rating') ||
      (input.text !== undefined && input.text !== scoped.query) ||
      !input.languages?.length ||
      ![1, 3, scoped.outcome === 'standalone' ? 20 : 100].includes(input.limit ?? 0)
    )
      return { status: 422, code: 'unsupported_query' };
    if (scoped.sharedVisit && input.limit === 100) {
      const visit = request.headers.get('Search-Visit');
      if (!visit || !/^[0-9a-f]{64}$/.test(visit)) return { status: 400, code: 'invalid_request' };
      const step = scoped.sharedVisit(visit);
      if (step === 'changed') return { status: 409, code: 'search_restart_required' };
      if (step !== 'ready')
        return {
          status: 503,
          code: 'index_not_ready',
          headers: {
            'cache-control': 'private, no-store',
            'retry-after': '0',
            ...(step === 'progress' ? { 'search-preparation': 'visitor' } : {}),
          },
        };
    }
    if (scoped.outcome === 'interrupted') return { status: 503, code: 'dependency_unavailable' };
    if (scoped.outcome === 'preparing' || scoped.outcome === 'index-wait' || scoped.outcome === 'invalid-delay')
      return {
        status: 503,
        code: 'index_not_ready',
        headers: {
          'cache-control': 'private, no-store',
          'retry-after': scoped.outcome === 'invalid-delay' ? 'later' : '1',
          ...(scoped.outcome === 'index-wait' ? {} : { 'search-preparation': 'collection' }),
        },
      };
    const prepared = scoped.outcome === 'prepared';
    if (
      input.cursor &&
      (prepared
        ? !preparedCursors.includes(input.cursor)
        : scoped.outcome === 'restart' || input.cursor !== bookReviewCursor || !ranked)
    )
      return { status: 409, code: 'search_restart_required' };
    const locale = input.languages[0]!;
    const all = [...searchEntries(input)];
    const ordered = ranked ? byRealmRating(all) : input.sort || input.text ? all : all.sort(byName);
    // Only the small protocol examples inject a short window. The prepared visit uses the full limit.
    const size = ranked && !!input.text && scoped.outcome === 'windowed' ? 1 : input.limit!;
    const page = input.cursor ? (prepared ? preparedCursors.indexOf(input.cursor) + 1 : 1) : 0;
    const rows = ordered.slice(page * size, (page + 1) * size);
    if (scoped.releaseResponse) await scoped.releaseResponse;
    const factsFor = (entry: ReviewItem) => {
      const facts = reviewFacts(entry);
      if (!input.properties) return facts;
      return Object.fromEntries(input.properties.map((key) => [key, facts[key] ?? []]));
    };
    return {
      status: 200,
      subjects: rows.map((entry) => ({
        id: entry.id,
        type: entry.type,
        labels: entry.labels,
        // In this sample the indexed description includes a byline. No creator-only search is implied.
        descriptions: { en: [entry.description, entry.creator?.label].filter(Boolean).join(' — ') },
        summary: reviewSummary(entry, locale),
        facts: factsFor(entry),
        figure: rating(entry),
      })),
      next: ordered.length > (page + 1) * size ? (prepared ? preparedCursors[page]! : bookReviewCursor) : null,
      as_of: reviewDate,
    };
  }
  const exactType =
    input.filter && 'type' in input.filter
      ? input.filter.type.in[0]
      : readBookCharacterSearch(input.filter)
        ? 'schema:Book'
        : undefined;
  if (
    !discovery &&
    (input.representation !== undefined ||
      !exactType ||
      (!['schema:Book', 'schema:BookSeries', 'bf:Instance'].includes(exactType) &&
        !(selectedCatalogue() && ['schema:VideoGame', 'schema:SoftwareApplication'].includes(exactType))))
  )
    return;
  if (activeBookList === 'unavailable' && firstFailure(`search:${JSON.stringify(input)}`))
    return { status: 503, code: 'dependency_unavailable' };
  const locale = input.languages?.[0] ?? localeOf(request);
  let selected: ReviewItem[];
  let next: string | null;
  if (activeBookList === 'large') {
    const result = archivePage(input);
    if (!result) return { status: 409, code: 'search_restart_required' };
    selected = result.selected;
    next = result.next;
  } else {
    let rows = activeBookList === 'empty' ? [] : [...searchEntries(input)];
    if (selectedCatalogue() && input.sort === 'rating') {
      if (input.population && input.population.realm !== interfaceRealmId)
        return { status: 422, code: 'unsupported_query' };
      rows = input.population ? byRealmRating(rows) : rows.sort(byPublicRating);
    }
    if (input.cursor && ![bookReviewCursor, collectionReviewLastCursor].includes(input.cursor))
      return { status: 409, code: 'search_restart_required' };
    const split =
      activeBookList === 'sparse' ||
      (typeof activeBookList === 'object' && 'editions' in activeBookList && exactType === 'bf:Instance')
        ? 1
        : Math.min(input.limit ?? 6, 6);
    selected = input.cursor ? rows.slice(split) : rows.slice(0, split);
    next = !input.cursor && rows.length > selected.length ? bookReviewCursor : null;
  }
  // Match against all recorded fields above. The wire card has a smaller presentation budget.
  const live =
    !!input.descriptions &&
    !input.properties &&
    !input.realmId &&
    !input.collectionDirectory &&
    input.bookPreviewDay === undefined;
  const { bookCounts: activeCounts, bookChoices } = bookCardSelection(input.filter, live, !!input.textField);
  const workEditions = bookChoices === 'workEditions';
  const preferredTags = directBookTagIds(input.filter).slice(0, BOOK_TAG_LIMIT);
  const card = (entry: ReviewItem) => {
    const facts = reviewFacts(entry);
    if (entry.type !== 'schema:Book' && entry.type !== 'bf:Instance') return { facts };
    const keys = definitions.release.types[entry.type].listPresentation.keyFacts;
    const ordered = workEditions
      ? WORK_EDITION_FACTS
      : bookCardFactOrder(
          keys,
          ['rezics:characterCount', 'rezics:chapterCount', 'schema:wordCount'],
          activeCounts,
          bookChoices ? (entry.type === 'schema:Book' ? 'schema:genre' : 'schema:inLanguage') : undefined,
        );
    const shown = Object.fromEntries(
      ordered
        .filter((key) => facts[key]?.length)
        .slice(0, 4)
        .map((key) => [key, facts[key]!]),
    );
    if (!input.descriptions || input.properties || input.bookPreviewDay !== undefined) return { facts: shown };
    if (entry.type === 'bf:Instance') {
      const editionDetails: NonNullable<CatalogueHit['editionDetails']> = {};
      for (const property of EDITION_CARD_PROPERTIES) {
        const item = facts[property]?.[0];
        if (shown[property] || item?.kind !== 'item') continue;
        const label = chooseLabel(item.labels, input.languages ?? [locale]);
        if (label?.value.trim()) editionDetails[property] = { ...item, labels: { [label.language]: label.value } };
      }
      return { facts: shown, ...(Object.keys(editionDetails).length && { editionDetails }) };
    }
    const tags = facts['schema:keywords'] ?? [];
    const seen = new Set<string>();
    const bookTags = [
      ...preferredTags.map((id) => tags.find((tag) => tag.kind === 'item' && tag.id === id)),
      ...tags.slice(0, BOOK_TAG_LIMIT),
    ]
      .flatMap((tag) => {
        if (tag?.kind !== 'item' || seen.has(tag.id)) return [];
        const label = chooseLabel(tag.labels, input.languages ?? [locale]);
        if (!label?.value.trim()) return [];
        seen.add(tag.id);
        return [{ ...tag, labels: { [label.language]: label.value } }];
      })
      .slice(0, BOOK_TAG_LIMIT);
    return { facts: shown, ...(bookTags.length && { bookTags }) };
  };
  const catalogue = selectedCatalogue();
  const figure = (entry: ReviewItem) => {
    const value = catalogue ? bookFigures.get(entry.id) : activeBookList === 'ready' ? undefined : rating(entry);
    return value ? { figure: value } : {};
  };
  const subject = (entry: ReviewItem) => ({
    id: entry.id,
    type: entry.type,
    summary: reviewSummary(entry, locale),
    labels: entry.labels,
    descriptions: { ...(entry.description && { en: entry.description }), ...entry.descriptions },
    matchEvidence: bookMatch(entry, input.text, locale) ?? { state: 'unavailable' as const },
    ...card(entry),
    ...(catalogue ? figure(entry) : {}),
  });
  const atlas = reviewBooks[0]!;
  const title = atlas.labels.en!;
  const recovery =
    !input.cursor &&
    !selected.length &&
    input.emptyRecovery !== false &&
    !input.scope &&
    input.text === 'The Atlas of Quiet Harbuors' &&
    matches(atlas, input.filter)
      ? {
          emptyRecovery: {
            status: 'ready' as const,
            alternatives: [{ query: title, label: title }],
            actions: [{ kind: 'edit-query' as const }],
          },
        }
      : {};
  if (!discovery) return { status: 200, subjects: selected.map(subject), next, as_of: reviewDate, ...recovery };
  const kinds =
    catalogue && catalogue.some((entry) => !['schema:Book', 'schema:BookSeries', 'bf:Instance'].includes(entry.type))
      ? [...new Set(catalogue.map((entry) => entry.type))]
      : (['schema:Book', 'schema:BookSeries', 'bf:Instance'] as const);
  const presentation = (entry: ReviewItem) => {
    if (workEditions)
      return { listPresentation: { imageAspect: 'portrait' as const, keyFacts: Object.keys(card(entry).facts) } };
    const definition = definitions.release.types[entry.type];
    if ('listPresentation' in definition)
      return { listPresentation: definition.listPresentation as NonNullable<CatalogueHit['listPresentation']> };
    return {};
  };
  const page: DiscoveryPage = {
    ...recovery,
    applicability: { type: 'all', statement: 'all' },
    hits: selected.map((entry) => ({
      key: { owner: 'semantic', kind: entry.type, route: 0, id: entry.id },
      matchEvidence: bookMatch(entry, input.text, locale) ?? { state: 'unavailable' },
      summary: { kind: 'subject', value: reviewSummary(entry, locale) },
      labels: entry.labels,
      descriptions: { ...(entry.description && { en: entry.description }), ...entry.descriptions },
      ...card(entry),
      ...figure(entry),
      ...presentation(entry),
    })),
    kinds: {
      values: kinds.map((id) => ({
        id,
        labels: definitions.release.types[id].labels,
        icon: id === 'schema:Book' ? 'book' : 'catalogue',
      })),
      next: null,
    },
    next,
    as_of: reviewDate,
  };
  if (!hasSubjectFixture() && !scoped) addBookShelfFacts(page, request, bookSearchEntry);
  return { status: 200, ...page };
};
function scopedCollection(filter: unknown): string | undefined {
  if (!filter || typeof filter !== 'object') return;
  if ('collection' in filter) return (filter.collection as { id: string }).id;
  if ('and' in filter) return (filter.and as unknown[]).map(scopedCollection).find(Boolean);
}
const facetFrontier = (offset: number) => `facet review /+== native frontier : ${offset}`;
const facetsAnswer: NonNullable<FakeRoute['story']> = async ({ request }) => {
  const input = (await request.json()) as SearchInput;
  const scope = input.scope?.kind === 'collection' ? input.scope.id : scopedCollection(input.filter);
  if (!canReadCollection(request, input)) return { status: 403, code: 'forbidden' };
  if (collectionSearch()?.pageTags) return { status: 503, code: 'semantic_not_ready', headers: { 'retry-after': '1' } };
  const kind = scope ? collectionKinds.get(scope) : undefined;
  if (!activeBookList && kind === undefined) return;
  const entries = collectionSearch()
    ? searchEntries(input)
    : kind !== undefined
      ? collectionRows(kind, 'en')
          .map((row) => reviewItemMap.get(row.subjectId!)!)
          .filter((entry) => matches(entry, input.filter))
      : searchEntries(input, { facetsOnly: true });
  const facets = (input.facets ?? []).map((request) => ({
    ...request,
    values: new Map<string, { value: string; labels: Record<string, string> }>(),
  }));
  for (const entry of entries) {
    const facts = reviewFacts(entry);
    for (const { property, values } of facets) {
      if (property === 'type')
        values.set(entry.type, { value: entry.type, labels: definitions.release.types[entry.type].labels });
      for (const fact of facts[property] ?? []) {
        if (fact.kind === 'item') values.set(fact.id, { value: fact.id, labels: fact.labels });
        else if (property === 'schema:inLanguage' && fact.kind === 'code')
          values.set(fact.value, { value: fact.value, labels: {} });
      }
    }
  }
  return {
    status: 200,
    as_of: reviewDate,
    facets: facets.map(({ property, size = 10, cursor, values }) => {
      const rows = [...values.values()];
      const offset = cursor ? rows.findIndex((_, index) => facetFrontier(index + 1) === cursor) + 1 : 0;
      return {
        property,
        values: rows.slice(offset, offset + size),
        next: rows.length > offset + size ? facetFrontier(offset + size) : null,
      };
    }),
  };
};

function reviewEntry(id: string) {
  if (collectionSearch()?.outcome === 'prepared') {
    const index = Number(id.slice(-12)) - 6000;
    if (Number.isInteger(index) && index >= 0 && index < 420 && reviewId(6000 + index) === id)
      return preparedBook(index);
  }
  if (typeof activeBookList === 'object' && !('collection' in activeBookList)) {
    const items = 'catalogue' in activeBookList ? activeBookList.catalogue : activeBookList.editions;
    const item = items.find((item) => item.id === id);
    if (item) return item;
  }
  return (
    reviewItemMap.get(id) ??
    (activeBookList === 'large' || collectionSearch()?.outcome === 'long' ? reviewArchiveBookById(id) : undefined)
  );
}

/** The same released composition and Subject envelope as production; empty sections stay explicitly empty. */
const subjectPageAnswer: NonNullable<FakeRoute['story']> = async ({ request }) => {
  if (hasSubjectFixture()) return;
  const input = (await request.json()) as {
    target: { subject?: string; view?: View };
    languages?: string[];
    continuation?: PageContinuation;
  };
  const id = input.target.subject;
  if (!id) return;
  const locale = input.languages?.[0] ?? localeOf(request);
  const subject = reviewSubjectRead(
    id,
    locale,
    reviewEntry(id) ?? collectionBookDestination(id) ?? surveyPublication(id),
    selectedCatalogue(),
  );
  if (!subject) return;
  const definition = definitions.release.types[subject.subject.type as keyof typeof definitions.release.types];
  const target = { type: subject.subject.type, bases: definition.bases };
  const resolved = resolveView(profile, target, input.target.view ?? 'overview');
  if (!resolved) return { status: 404, code: 'not_found' };
  const context = { id: PAGE_GLOBAL_CONTEXT, population: { kind: 'global' as const } };
  const plan = planReads(platformRegistry, resolved.document, {
    subject: id,
    context,
    ...(input.continuation ? { continuation: input.continuation } : {}),
  });
  const reads: Record<string, { status: number; body: unknown }> = {};
  for (const [key, read] of Object.entries(plan.reads)) {
    if (read.kind === 'subject') reads[key] = { status: 200, body: subject };
    else if (read.kind === 'relatedWorks') reads[key] = { status: 200, body: { items: [], next: null } };
    else if (read.kind === 'links' || read.kind === 'relations')
      reads[key] = {
        status: 200,
        body: { [read.kind]: [], count: { value: 0, exact: true }, next: null },
      };
    else if (read.kind === 'collections')
      reads[key] = {
        status: 200,
        body: { collections: [], count: { value: 0, exact: true }, next: null },
      };
    else reads[key] = { status: 404, body: { code: 'not_found' } };
  }
  return {
    status: 200,
    subject: id,
    context,
    profile: profileDigest(profile),
    template: { scope: resolved.scope, key: resolved.key },
    document: resolved.document,
    views: definedViews(profile, target),
    reads,
    ...(input.continuation ? { continuation: input.continuation } : {}),
  };
};

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/me/realms',
    story: ({ request }) => {
      const search = collectionSearch();
      if (!search || search.accountId !== storyAccountId() || !request.headers.has('authorization')) return;
      return { status: 200, ...interfaceInventory(interfaceCursors.member) };
    },
  },
  {
    method: 'POST',
    path: '/v1/viewerActions',
    story: async ({ request }) => {
      const { resources } = (await request.json()) as { resources: { type: string; id: string }[] };
      const resource = resources[0];
      if (
        editor &&
        resources.length === 1 &&
        resource?.type === 'library.collection' &&
        resource.id === collectionReviewIds.owner &&
        request.headers.has('authorization')
      )
        return {
          status: 200,
          resources: [
            {
              ...resource,
              viewerActions: [
                {
                  action: 'collection:update',
                  operations: [
                    'collection.update',
                    'collection_member.create',
                    'collection_member.move',
                    'collection_member.update',
                  ],
                },
              ],
            },
          ],
        };
      if (
        resources.length === 1 &&
        resources[0]?.type === 'library.collection' &&
        resources[0].id === collectionReviewIds.readingGroup
      )
        return { status: 503, code: 'dependency_unavailable' };
    },
  },
  { method: 'PATCH', path: `/v1/collections/${collectionReviewIds.owner}`, story: editVisit },
  { method: 'POST', path: `/v1/collections/${collectionReviewIds.owner}/members`, story: editVisit },
  {
    method: 'PATCH',
    path: new RegExp(`^/v1/collections/${collectionReviewIds.owner}/members/([^/:]+)$`),
    story: editVisit,
  },
  {
    method: 'POST',
    path: new RegExp(`^/v1/collections/${collectionReviewIds.owner}/members/([^/:]+)(?::move|/\\$move)$`),
    story: editVisit,
  },
  ...['GET', 'PUT', 'DELETE', 'PATCH'].map((method): FakeRoute => ({
    method,
    path: `/v1/follows/${collectionReviewIds.media}`,
    story: ({ request }) => {
      if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
      const targetId = collectionReviewIds.media;
      if (method === 'PUT') follows.add(targetId);
      if (method === 'DELETE') follows.delete(targetId);
      return storyFollowPoint(
        follows,
        request,
        {
          targetId,
          targetType: 'collection',
          state: follows.has(targetId) ? 'following' : 'unfollowed',
          reason: 'explicit',
          updatedAt: reviewDate,
        },
        'private',
      );
    },
  })),
  { method: 'GET', path: /^\/v1\/collections\/([^/]+)(\/members)?$/, story: collectionAnswer },
  { method: 'POST', path: '/v1/subjects:search', story: searchAnswer },
  { method: 'GET', path: '/v1/subjects:suggest', story: bookSuggestions },
  { method: 'POST', path: '/v1/subjects:facets', story: facetsAnswer },
  { method: 'POST', path: '/v1/pages:read', story: subjectPageAnswer },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)$/,
    story: ({ match, request }) => {
      const id = match![1]!;
      if (hasSubjectFixture()) return;
      const read = reviewSubjectRead(
        id,
        localeOf(request),
        reviewEntry(id) ?? collectionBookDestination(id) ?? surveyPublication(id),
        selectedCatalogue(),
      );
      return read ? { status: 200, ...read } : undefined;
    },
  },
  bookShelfAdvice((id) => {
    if (!activeBookList || hasSubjectFixture() || collectionSearch()) return;
    const catalogue = selectedCatalogue();
    return catalogue ? catalogue.find((item) => item.id === id)?.type : reviewEntry(id)?.type;
  }),
  ...bookSearchShelfRoutes((id) => (hasSubjectFixture() ? undefined : reviewEntry(id)?.type)),
];
