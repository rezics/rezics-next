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
  calendarRangeMatches,
  compareDecimals,
  parseDiscoveryFilter,
  type DiscoveryFilterDocument,
} from '@rezics/filter';
import profileJson from '@rezics/composition/profiles/platform.json';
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
  reviewLiterary,
  reviewSubjectRead,
  reviewSummary,
  type ReviewItem,
} from '../fixtures/collection-showcase';
import definitions from '../recorded/definitions-release.json';
import collectionRecording from '../recorded/library-collection.json';
import { storyViewerId } from './identities';

/** Exact identities keep these illustrative responses separate from recordings and other Web owners. */
export const collectionReviewIds = {
  books: reviewId(701),
  media: reviewId(702),
  owner: reviewId(703),
  empty: reviewId(704),
  sparse: reviewId(705),
  unavailable: reviewId(706),
} as const;
export const collectionReviewCursor = 'collection review /+== native frontier : second';
export const collectionReviewLastCursor = 'collection review /+== sparse frontier : final';
export const bookReviewCursor = 'book catalogue /+== native frontier : second';
const directoryReviewCursor = 'collection directory /+== native frontier : second';
export type BookListScenario = 'ready' | 'empty' | 'sparse' | 'unavailable' | 'large';
let activeBookList: BookListScenario | undefined;
let pagedDirectory = false;
const failures = new Set<string>();

export function prepareCollectionDirectoryContinuation() {
  pagedDirectory = true;
  return () => {
    pagedDirectory = false;
  };
}

/** A new visit resets failures; effect reattachment only resumes its transport selection. */
export function selectBookListReview(scenario?: BookListScenario, reset = true) {
  activeBookList = scenario;
  if (reset) failures.clear();
}
export function resetCollectionReview() {
  activeBookList = undefined;
  failures.clear();
}
export function collectionReviewPath(kind: keyof typeof collectionReviewIds, query = '') {
  return `/collections/${collectionReviewIds[kind]}${query ? `?${query}` : ''}`;
}
const localeOf = (request: Request) => request.headers.get('accept-language')?.split(',')[0]?.trim() ?? 'en';
const profile = profileJson as PresentationProfile;
const collectionKinds = new Map<string, keyof typeof collectionReviewIds>(
  Object.entries(collectionReviewIds).map(([kind, id]) => [id, kind as keyof typeof collectionReviewIds]),
);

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
function collectionRows(kind: keyof typeof collectionReviewIds, locale: string) {
  return kind === 'books' ? bookReviewMembers(locale) : kind === 'empty' ? [] : mediaReviewMembers(locale);
}

function reviewCollection(kind: keyof typeof collectionReviewIds, all: ReturnType<typeof collectionRows>) {
  const id = collectionReviewIds[kind];
  const owner = kind === 'owner';
  return {
    ...collectionRecording.collection,
    id,
    curatorAccountId: owner ? storyViewerId : reviewId(700),
    curator: owner
      ? { id: storyViewerId, handle: 'mira', displayName: 'Mira Okabe' }
      : { id: reviewId(700), handle: 'harbour-library', displayName: 'Harbour Library' },
    title:
      kind === 'books'
        ? 'Stories for a slower afternoon'
        : kind === 'empty'
          ? 'The next coastal journey'
          : 'Across the harbour: books, games and animation',
    description:
      kind === 'books'
        ? 'Eight stories about finding a place in the world, from a changing coastline to a garden beside the tracks.'
        : kind === 'empty'
          ? 'For the train from the old port to the salt marshes.'
          : 'Walk the same imagined coastline through a novel, a game and an animated film.',
    visibility: 'public',
    revision: 1,
    memberCount: all.length,
    presentationKind: kind === 'books' ? 'schema:Book' : null,
    presentationKindSource: kind === 'books' ? 'owner' : 'mixed',
    cover: all[0]?.subject?.cover ?? null,
    coverSource: all.length ? 'member' : 'none',
    updatedAt: reviewDate,
  } as const;
}

const collectionAnswer: NonNullable<FakeRoute['story']> = ({ request, match }) => {
  const id = match?.[1];
  const kind = id && collectionKinds.get(id);
  if (!kind) return;
  const url = new URL(request.url);
  const locale = localeOf(request);
  const all = collectionRows(kind, locale);
  if (!match?.[2]) return { status: 200, collection: reviewCollection(kind, all) };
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
type SearchInput = {
  collectionDirectory?: { presentationKind?: string; curator?: string; subject?: string; order: 'recent' | 'popular' };
  representation?: string;
  text?: string;
  filter?: DiscoveryFilterDocument;
  sort?: string;
  cursor?: string;
  limit?: number;
  scope?: { kind: string; id: string };
  languages?: string[];
  kindPage?: { cursor?: string };
  facets?: { property: string; size?: number; cursor?: string }[];
};
type CatalogueHit = Extract<DiscoveryHit, { summary: { kind: 'subject' } }>;
function* searchEntries(input: SearchInput, { offset = 0, facetsOnly = false } = {}) {
  const text = input.text?.trim().toLocaleLowerCase();
  const accepts = (entry: ReviewItem) =>
    matches(entry, input.filter) &&
    (!text ||
      [...Object.values(entry.labels), entry.description, entry.creator?.label ?? ''].some((value) =>
        value.toLocaleLowerCase().includes(text),
      ));
  const catalogue = [...(activeBookList === 'ready' ? classicCatalogueBooks : reviewBooks), ...reviewLiterary];
  const entries = catalogue.filter(accepts);
  const ranked = input.sort === 'rating' && activeBookList !== 'ready';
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

export function collectionReviewCard(
  kind: keyof typeof collectionReviewIds,
  members: ReturnType<typeof collectionRows>,
) {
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
      destination: null,
    },
    membershipKind: 'curated' as const,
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
  const selection = input.collectionDirectory!;
  if (input.cursor && (!pagedDirectory || input.cursor !== directoryReviewCursor))
    return { status: 409, code: 'stale_cursor' };
  const kinds =
    selection.order === 'popular' ? (['media', 'books', 'empty'] as const) : (['books', 'media', 'empty'] as const);
  const hits: DiscoveryHit[] = [];
  for (const kind of kinds) {
    const members = collectionRows(kind, input.languages?.[0] ?? 'en');
    const item = collectionReviewCard(kind, members);
    if (
      (selection.presentationKind && selection.presentationKind !== (item.presentationKind ?? 'mixed')) ||
      (selection.curator && selection.curator !== item.curator.id) ||
      (selection.subject && !members.some((member) => member.subject?.id === selection.subject))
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
  return {
    status: 200,
    hits: pagedDirectory ? (input.cursor ? hits.slice(2) : hits.slice(0, 2)) : hits,
    kinds: { values: [{ id: 'collection', labels: { en: 'Collections' }, icon: 'collection' }], next: null },
    next: pagedDirectory && !input.cursor && hits.length > 2 ? directoryReviewCursor : null,
    as_of: reviewDate,
  };
}
const bookSuggestions: NonNullable<FakeRoute['story']> = ({ request }) => {
  if (!activeBookList) return;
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
  const subjects = [];
  if (activeBookList !== 'empty') {
    for (const entry of searchEntries(input)) {
      subjects.push({ id: entry.id, type: entry.type, labels: entry.labels, summary: reviewSummary(entry, locale) });
      if (subjects.length >= limit) break;
    }
  }
  return { status: 200, subjects, as_of: reviewDate };
};

const searchAnswer: NonNullable<FakeRoute['story']> = async ({ request }) => {
  const input = (await request.json()) as SearchInput;
  const discovery = input.representation === 'discovery-v1';
  if (discovery && input.collectionDirectory) return directoryAnswer(input);
  if (!activeBookList) return;
  const exactType = input.filter && 'type' in input.filter ? input.filter.type.in[0] : undefined;
  if (
    !discovery &&
    (input.representation !== undefined ||
      !exactType ||
      !['schema:Book', 'schema:BookSeries', 'bf:Instance'].includes(exactType))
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
    const rows = activeBookList === 'empty' ? [] : [...searchEntries(input)];
    if (input.cursor && ![bookReviewCursor, collectionReviewLastCursor].includes(input.cursor))
      return { status: 409, code: 'search_restart_required' };
    const split = activeBookList === 'sparse' ? 1 : 6;
    selected = input.cursor ? rows.slice(split) : rows.slice(0, split);
    next = !input.cursor && rows.length > selected.length ? bookReviewCursor : null;
  }
  const subject = (entry: ReviewItem) => ({
    id: entry.id,
    type: entry.type,
    summary: reviewSummary(entry, locale),
    labels: entry.labels,
    descriptions: entry.description ? { en: entry.description } : {},
    facts: reviewFacts(entry),
  });
  if (!discovery) return { status: 200, subjects: selected.map(subject), next, as_of: reviewDate };
  const page: DiscoveryPage = {
    hits: selected.map((entry) => ({
      key: { owner: 'semantic', kind: entry.type, route: 0, id: entry.id },
      matchEvidence: { state: 'unavailable' },
      summary: { kind: 'subject', value: reviewSummary(entry, locale) },
      labels: entry.labels,
      descriptions: entry.description ? { en: entry.description } : {},
      facts: reviewFacts(entry),
      ...(activeBookList === 'ready' ? {} : { figure: rating(entry) }),
      listPresentation: definitions.release.types[entry.type].listPresentation as NonNullable<
        CatalogueHit['listPresentation']
      >,
    })),
    kinds: {
      values: ['schema:Book', 'schema:BookSeries', 'bf:Instance'].map((id) => ({
        id,
        labels: definitions.release.types[id as 'schema:Book'].labels,
        icon: 'book',
      })),
      next: null,
    },
    next,
    as_of: reviewDate,
  };
  return { status: 200, ...page };
};
function scopedCollection(filter: unknown): string | undefined {
  if (!filter || typeof filter !== 'object') return;
  if ('collection' in filter) return (filter.collection as { id: string }).id;
  if ('and' in filter) return (filter.and as unknown[]).map(scopedCollection).find(Boolean);
}
const facetFrontiers = Array.from({ length: 10 }, (_, index) => `facet review /+== native frontier : ${index + 1}`);
const facetsAnswer: NonNullable<FakeRoute['story']> = async ({ request }) => {
  const input = (await request.json()) as SearchInput;
  const scope = input.scope?.kind === 'collection' ? input.scope.id : scopedCollection(input.filter);
  const kind = scope && collectionKinds.get(scope);
  if (!activeBookList && !kind) return;
  const entries = kind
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
      for (const fact of facts[property] ?? [])
        if (fact.kind === 'item') values.set(fact.id, { value: fact.id, labels: fact.labels });
    }
  }
  return {
    status: 200,
    as_of: reviewDate,
    facets: facets.map(({ property, size = 10, cursor, values }) => {
      const rows = [...values.values()];
      const offset = cursor ? facetFrontiers.indexOf(cursor) + 1 : 0;
      return {
        property,
        values: rows.slice(offset, offset + size),
        next: rows.length > offset + size ? facetFrontiers[offset + size - 1]! : null,
      };
    }),
  };
};

function reviewEntry(id: string) {
  return reviewItemMap.get(id) ?? (activeBookList === 'large' ? reviewArchiveBookById(id) : undefined);
}

/** The same released composition and Subject envelope as production; empty sections stay explicitly empty. */
const subjectPageAnswer: NonNullable<FakeRoute['story']> = async ({ request }) => {
  const input = (await request.json()) as {
    target: { subject?: string; view?: View };
    languages?: string[];
    continuation?: PageContinuation;
  };
  const id = input.target.subject;
  if (!id) return;
  const locale = input.languages?.[0] ?? localeOf(request);
  const subject = reviewSubjectRead(id, locale, reviewEntry(id));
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
      const read = reviewSubjectRead(id, localeOf(request), reviewEntry(id));
      return read ? { status: 200, ...read } : undefined;
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/libraryEntries\/([^/]+)$/,
    story: ({ match, request }) =>
      reviewEntry(match![1]!)
        ? { status: request.headers.has('authorization') ? 404 : 401, code: 'not_found' }
        : undefined,
  },
];
