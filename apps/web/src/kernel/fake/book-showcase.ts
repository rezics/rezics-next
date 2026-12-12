import {
  PAGE_GLOBAL_CONTEXT,
  definedViews,
  planReads,
  platformRegistry,
  profileDigest,
  resolveView,
  walkStructuralContent,
  type PageContinuation,
  type PresentationProfile,
  type SelectedContext,
  type SubjectReviewQuery,
  type View,
} from '@rezics/composition';
import profileJson from '@rezics/composition/profiles/platform.json';
import { createReleasedRelationDirectionResolver } from '@rezics/definitions/contract';
import { fromPlainText } from '@rezics/document';
import { literaryReaderType } from '../../features/catalogue/literary-reader/model';
import type { SubjectPageData } from '../../features/pages/subject';
import {
  atlasBiographyDocument,
  atlasBiographyDocumentId,
  book,
  bookAuthor,
  bookContext,
  bookEditions,
  bookId,
  bookLong,
  bookRealm,
  bookShowcaseDefinitions,
  bookSparse,
  bookShort,
  bookSubjectMap,
  bookSubjects,
  bookSubjectRead,
  bookPageSubjectRead,
  bookSynopsisDocument,
  bookSummary,
  isBookShowcase,
} from '../fixtures/book-showcase';
import { atlasAuthorFollowerCount, atlasSimilarBooks } from '../fixtures/book-overview-atlas';
import type { FakeRoute } from '../fake-modules';
import { isCatalogueStressSubject } from '../fixtures/book-catalogue-stress';
import {
  communityCurrentEntry,
  communityFeedRecording,
  communityThread,
  communityThreadPage,
  withShowcaseReviewReport,
} from './subject-community';
import {
  atlasReviewExamples,
  atlasReviewPopulation,
  bookFixtureReviewQuery,
  bookReviewReaderAuthor,
  matchingBookReviews,
  withBookReviewAuthor,
} from './book-review-fixtures';
import { authoredReadingPage } from './thread-reading-page';
import { GLOBAL, QUESTION, ratingsFixtures } from './ratings';
import { recordedBookState } from './library-entry-states';
import { storyAccountId } from './identities';
import collectionRecording from '../recorded/library-collection.json';

const profile = profileJson as PresentationProfile;
const { digest, release } = bookShowcaseDefinitions;
const catalogueDirection = createReleasedRelationDirectionResolver(release, digest);
export const staleComparisonEdition = bookEditions[14]!;
export type BookScenario =
  | 'rich'
  | 'sparse'
  | 'failure'
  | 'rating-retry'
  | 'limited'
  | 'long'
  | 'short'
  | 'stale-edition-work'
  | 'withheld-author'
  | 'unavailable-author';
function createBookVisit(scenario: BookScenario) {
  const votes = new Map<string, { units: number; revision: number }>();
  const libraryEntries = new Map<string, { state: string; revision: number }>();
  if (scenario !== 'sparse')
    for (const { id } of [book, bookLong]) {
      votes.set(id, { units: 17, revision: 1 });
      libraryEntries.set(id, { state: recordedBookState(1)!, revision: 1 });
    }
  return { scenario, failed: false, followingAtlasAuthor: false, votes, libraryEntries };
}
type BookVisit = ReturnType<typeof createBookVisit>;
let selected = createBookVisit('rich');

/** State belongs to a mounted story; navigation does not reset it. */
export function selectBookShowcase(next: BookScenario = 'rich') {
  selected = createBookVisit(next);
}

/** A retired story releases only its own selection, including after a source refresh. */
export function prepareBookShowcase(next: BookScenario = 'rich'): () => void {
  const visit = createBookVisit(next);
  selected = visit;
  return () => {
    if (selected === visit) selectBookShowcase();
  };
}
export const bookStorySubject = (state: BookScenario) =>
  state === 'sparse' ? bookSparse : state === 'long' ? bookLong : state === 'short' ? bookShort : book;

const emptyCommunity = (id: string) => id === bookSparse.id || id === bookShort.id || isCatalogueStressSubject(id);
const language = (request: Request) => request.headers.get('accept-language')?.split(',')[0]?.trim() ?? 'en';
const freshness = { consistency: 'eventual', target_seconds: 10, caught_up: true };
type BookCursor = { scope: string; node: string; offset: number };
const cursorByAddress = new Map<string, string>();
const addressByCursor = new Map<string, BookCursor>();
let cursorSequence = 0;
function opaqueCursor(scope: string, node: string, offset: number): string {
  const address = `${scope}\0${node}\0${offset}`;
  const known = cursorByAddress.get(address);
  if (known) return known;
  if (addressByCursor.size >= 256) {
    const oldest = addressByCursor.entries().next().value as [string, BookCursor] | undefined;
    if (oldest) {
      addressByCursor.delete(oldest[0]);
      cursorByAddress.delete(`${oldest[1].scope}\0${oldest[1].node}\0${oldest[1].offset}`);
    }
  }
  const cursor = `book-window-${bookId(9000 + cursorSequence++)}`;
  cursorByAddress.set(address, cursor);
  addressByCursor.set(cursor, { scope, node, offset });
  return cursor;
}

export const bookReviewTitles = atlasReviewExamples.map(({ title }) => title);
export const bookDiscussionTitles = [
  'Which map did you notice first?',
  'Reading order for The Tide Archive',
  'How does the English translation handle the names?',
  'The harbour’s changing geography',
  'Favourite illustrated spread?',
  'A spoiler-free guide to the interludes',
  'The closing festival and the opening letter',
  'Differences in the revised edition',
  'Our next group reread',
];
function bookReviewEntry(
  kind: 'review' | 'discussion',
  subject: { id: string; label: string },
  place: string,
  member?: boolean,
  limited?: boolean,
) {
  if (kind !== 'review' || (place !== GLOBAL && place !== bookRealm)) return;
  const item = bookSubjectMap.get(subject.id);
  if (!item || !literaryReaderType(item.type, release.types[item.type]!.bases)) return;
  return communityCurrentEntry(kind, subject, place, !member ? 'sign-in' : limited ? 'denied' : 'allowed');
}

function threadRows(kind: 'review' | 'discussion', id: string, member: boolean) {
  const subject = { id, label: bookSubjectMap.get(id)!.labels.en! };
  const examples = id === book.id ? atlasReviewPopulation : atlasReviewExamples;
  return (kind === 'review' ? examples.map(({ title }) => title) : bookDiscussionTitles).map(
    (title, index): ReturnType<typeof communityThread> => {
      const author = kind === 'review' ? (id === book.id && index < 2 ? 1 - index : index) : 0;
      const base = withBookReviewAuthor(communityThread(kind, false, subject), author);
      const example = kind === 'review' ? examples[index] : undefined;
      const addedId = index < atlasReviewExamples.length ? undefined : 3000 + index * 3;
      const threadId = bookId(addedId ?? (kind === 'review' ? 1000 : 1100) + index);
      const createdAt = example ? new Date(Date.UTC(2026, 9, 24 - index)).toISOString() : base.createdAt;
      const row: ReturnType<typeof communityThread> = {
        ...base,
        id: threadId,
        title,
        createdAt,
        licence: 'CC0-1.0',
        ...(example?.spoiler && base.card?.state === 'current' && base.card.presentation.state === 'current'
          ? { card: { ...base.card, presentation: { ...base.card.presentation, spoiler: true } } }
          : {}),
        firstPost: {
          id: bookId(addedId === undefined ? (kind === 'review' ? 1200 : 1300) + index : addedId + 1),
          threadId,
          route: 1,
          authorId: base.authorId,
          boardId: base.boardId,
          parentId: null,
          licence: 'CC0-1.0',
          subjectIds: [id],
          visibility: 'published',
          securityRevision: '1',
          createdAt,
          revisedAt: null,
          mediaIds: [],
          revisionId: bookId(addedId === undefined ? (kind === 'review' ? 1400 : 1500) + index : addedId + 2),
          body: fromPlainText(
            example?.text ??
              `${title} We are comparing passages from the original and the revised edition. Please identify your edition and mark spoilers for readers who have not reached the final festival.`,
            'blocks',
          ),
          sha256: 'a'.repeat(64),
          availability: 'available',
          voteCitation: example?.units != null ? { questionId: QUESTION, units: example.units, revision: 1 } : null,
        },
        reactions: { upvote: 4 + index * 3, like: 19 - index, insightful: index + 1 },
        viewerReaction: member ? 'like' : null,
      };
      return id === book.id && kind === 'review' && index === 0 ? withShowcaseReviewReport(row, member) : row;
    },
  );
}

const collectionTitles = [
  'Cities that remember',
  'Illustrated journeys',
  'Japanese fiction in translation',
  'The quiet fantastic',
  'Maps, letters and unreliable memories',
  'The Tide Archive reading group',
  'Books for a rainy ferry crossing',
  'Stories of finding home',
  'Small presses, lasting books',
];
function collections(id: string) {
  return collectionTitles.map((title, index) => ({
    ...collectionRecording.collection,
    id: bookId(800 + index),
    title,
    description: `${title}: a considered reading list with notes on language, editions and reading order.`,
    memberCount: 4,
    cover: bookSummary(id).cover,
    coverSource: 'member',
    presentationKind: 'schema:Book',
    presentationKindSource: 'owner',
  }));
}

/** Match actual directed statements, keeping their identity and qualifiers through both directions. */
function relationRows(id: string, property: string, inverse: boolean, locale: string) {
  const owners = inverse ? bookSubjects : [bookSubjectMap.get(id)!];
  return owners.flatMap((owner) =>
    (owner.statements[property] ?? []).flatMap((statement) => {
      if (statement.value.type !== 'value' || typeof statement.value.content !== 'string') return [];
      const target = inverse ? owner.id : statement.value.content;
      if (inverse && statement.value.content !== id) return [];
      if (!bookSubjectMap.has(target)) return [];
      const summary = bookSummary(target, locale);
      return [
        {
          subject: target,
          target,
          external: null,
          property,
          label: summary.label.value,
          type: summary.type,
          summary,
          statement,
          assertion: statement,
          related: bookSubjectRead(owner.id, locale).related,
        },
      ];
    }),
  );
}

function windowOf<T>(rows: T[], limit: number, node: string, cursor?: string, scope = node) {
  const address = cursor ? addressByCursor.get(cursor) : undefined;
  const offset = cursor
    ? address?.scope === scope && address.node === node
      ? Math.min(address.offset, rows.length)
      : rows.length
    : 0;
  const boundedLimit = Number.isSafeInteger(limit) ? Math.min(24, Math.max(1, limit)) : 12;
  const page = rows.slice(offset, offset + boundedLimit);
  return {
    rows: page,
    count: { value: rows.length, exact: true },
    next: offset + page.length < rows.length ? opaqueCursor(scope, node, offset + page.length) : null,
  };
}

/** Resolve the shipped template and answer its ordinary read plan; no alternate Book renderer. */
export function bookShowcasePage(
  id = book.id,
  view: View = 'overview',
  options: {
    locale?: string;
    realm?: string;
    continuation?: PageContinuation;
    stream?: string;
    member?: boolean;
    limited?: boolean;
    failEditions?: boolean;
    withholdFirstAuthor?: boolean;
    withdrawEditionWork?: boolean;
    reviewQuery?: SubjectReviewQuery;
  } = {},
): SubjectPageData {
  const locale = options.locale ?? 'en';
  const item = bookSubjectMap.get(id)!;
  const target = { type: item.type, bases: release.types[item.type]!.bases };
  const resolved = resolveView(profile, target, view)!;
  const context: SelectedContext = options.realm
    ? { id: bookContext, population: { kind: 'realm', id: options.realm, title: 'The Tide Archive reading group' } }
    : { id: PAGE_GLOBAL_CONTEXT, population: { kind: 'global' } };
  const plan = planReads(platformRegistry, resolved.document, {
    subject: id,
    context,
    ...(view === 'overview' && literaryReaderType(item.type, target.bases) ? { literaryReviewPreview: true } : {}),
    ...(options.continuation ? { continuation: options.continuation } : {}),
    ...(options.reviewQuery ? { reviewQuery: options.reviewQuery } : {}),
  });
  const relationStreams: NonNullable<SubjectPageData['streams']>['entries'] = [];
  if (view !== 'overview') {
    for (const node of walkStructuralContent(platformRegistry, resolved.document.content)) {
      const key = plan.nodes[node.props.id];
      const read = key === undefined ? undefined : plan.reads[key];
      if (node.props.paged === true && (read?.kind === 'links' || read?.kind === 'relations'))
        relationStreams.push({
          node: node.props.id,
          property: read.property,
          direction: read.kind === 'links' ? 'inverse' : 'forward',
        });
    }
  }
  const requestedStream = options.stream ?? options.continuation?.node;
  const activeStream = relationStreams.find(({ node }) => node === requestedStream);
  const selectedNode = activeStream?.node ?? options.continuation?.node;
  const selected = selectedNode === undefined ? undefined : plan.nodes[selectedNode];
  const reads: SubjectPageData['reads'] = {};
  const catalogueDirections: NonNullable<NonNullable<SubjectPageData['catalogue']>['directions']> = [];
  const providedDirections = new Set<string>();
  const addDirection = (property: string, direction: 'forward' | 'inverse') => {
    const key = `${property}:${direction}`;
    if (providedDirections.has(key)) return;
    providedDirections.add(key);
    catalogueDirections.push(catalogueDirection.resolve(item.type, property, direction));
  };
  // Native catalogue metadata includes declared relations even when this view does not stream them.
  for (const property of release.types[item.type]!.properties)
    if (release.properties[property]?.relation) addDirection(property, 'forward');
  for (const read of Object.values(plan.reads)) {
    if (read.kind !== 'links' && read.kind !== 'relations') continue;
    addDirection(read.property, read.kind === 'links' ? 'inverse' : 'forward');
  }
  const sparse = emptyCommunity(id);
  for (const [key, read] of Object.entries(plan.reads)) {
    const node = Object.keys(plan.nodes).find((name) => plan.nodes[name] === key)!;
    if (read.kind === 'subject') {
      const body = bookPageSubjectRead(id, locale, context.id);
      if (options.withdrawEditionWork)
        body.subject.statements = { ...body.subject.statements, 'schema:exampleOfWork': [] };
      if (options.withholdFirstAuthor && id === book.id) {
        const [first, ...later] = body.subject.statements['schema:author'] ?? [];
        if (first) {
          body.subject.statements = {
            ...body.subject.statements,
            'schema:author': [
              {
                ...first,
                qualifiers: [
                  ...first.qualifiers,
                  {
                    property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
                    value: { type: 'value', content: { amount: '+2', unit: '1' } },
                  },
                ],
              },
              ...later,
            ],
          };
        }
      }
      reads[key] = { status: 200, body };
      continue;
    }
    if (
      selected &&
      selected !== key &&
      (read.kind === 'links' || read.kind === 'relations' || read.kind === 'subjectThreads')
    ) {
      reads[key] = { status: 204, body: {} };
      continue;
    }
    if (options.failEditions && node === 'editions') {
      reads[key] = { status: 503, body: { code: 'dependency_unavailable' } };
      continue;
    }
    if (read.kind === 'links' || read.kind === 'relations') {
      const rows = relationRows(id, read.property, read.kind === 'links', locale);
      const page = windowOf(rows, read.limit, node, read.cursor, `${id}:${context.id}:${resolved.key}:${node}`);
      reads[key] = {
        status: 200,
        body: {
          [read.kind === 'links' ? 'links' : 'relations']: page.rows.map((row) =>
            read.kind === 'links' ? { ...row, statement: row.statement.id } : row,
          ),
          count: page.count,
          next: page.next,
          freshness,
        },
      };
    } else if (read.kind === 'subjectThreads') {
      const subject = { id, label: item.labels.en! };
      const page = windowOf(
        sparse || read.place !== GLOBAL
          ? []
          : matchingBookReviews(threadRows(read.threadKind, id, options.member ?? false), read.reviewQuery),
        read.limit,
        node,
        read.cursor,
        `${id}:${context.id}:${node}:${read.place}:${read.threadKind}:${JSON.stringify(read.reviewQuery ?? {})}`,
      );
      reads[key] = {
        status: 200,
        body: {
          ...communityThreadPage(
            read.threadKind,
            subject,
            page.rows,
            page.next,
            read.place,
            bookReviewEntry(read.threadKind, subject, read.place, options.member, options.limited),
          ),
          ...(read.reviewQuery ? { reviewQuery: read.reviewQuery } : {}),
        },
      };
    } else if (read.kind === 'collections') {
      const rows = sparse ? [] : collections(id);
      const page = windowOf(rows, read.limit, node, undefined, `${id}:${context.id}:${node}`);
      reads[key] = {
        status: 200,
        body: { collections: page.rows, count: page.count, next: page.next },
      };
    }
  }
  return {
    subject: id,
    context,
    profile: profileDigest(profile),
    template: { scope: resolved.scope, key: resolved.key },
    document: resolved.document,
    views: definedViews(profile, target),
    catalogue: {
      state: 'released',
      type: item.type,
      digest,
      definitions: release,
      directions: catalogueDirections,
    },
    reads,
    ...(relationStreams.length
      ? { streams: { entries: relationStreams, ...(activeStream ? { selected: activeStream.node } : {}) } }
      : {}),
    ...(options.continuation ? { continuation: options.continuation } : {}),
  };
}

type PageInput = {
  target: { subject?: string; view?: View; realm?: string; reviewQuery?: SubjectReviewQuery };
  languages?: string[];
  continuation?: PageContinuation;
  stream?: string;
};
const pageAnswer: NonNullable<FakeRoute['story']> = async ({ request }) => {
  const visit = selected;
  const input = (await request.json()) as PageInput;
  if (!isBookShowcase(input.target.subject)) return;
  const target = input.target;
  const failEditions = visit.scenario === 'failure' && !visit.failed;
  if (failEditions && target.view === 'editions') visit.failed = true;
  return {
    status: 200,
    ...bookShowcasePage(target.subject!, target.view, {
      locale: input.languages?.[0] ?? language(request),
      ...('realm' in target && target.realm ? { realm: target.realm } : {}),
      ...(input.continuation ? { continuation: input.continuation } : {}),
      ...(input.stream ? { stream: input.stream } : {}),
      member: request.headers.has('authorization'),
      limited: visit.scenario === 'limited',
      failEditions,
      withholdFirstAuthor: visit.scenario === 'withheld-author',
      withdrawEditionWork: visit.scenario === 'stale-edition-work' && target.subject === staleComparisonEdition.id,
      ...(target.reviewQuery ? { reviewQuery: target.reviewQuery } : {}),
    }),
  };
};

function entry(visit: BookVisit, id: string, locale: string) {
  return {
    subjectId: id,
    ...visit.libraryEntries.get(id)!,
    createdAt: '2026-10-20T12:00:00.000Z',
    updatedAt: '2026-11-10T12:00:00.000Z',
    subject: bookSummary(id, locale),
  };
}
const libraryAnswer: NonNullable<FakeRoute['story']> = async ({ request, match }) => {
  const visit = selected;
  const { libraryEntries } = visit;
  const id = match?.[1];
  if (!isBookShowcase(id)) return;
  if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
  if (visit.scenario === 'limited' && request.method !== 'GET') return { status: 403, code: 'forbidden' };
  if (request.method === 'GET')
    return libraryEntries.has(id!)
      ? { status: 200, libraryEntry: entry(visit, id!, language(request)) }
      : { status: 404, code: 'not_found' };
  const revision = (libraryEntries.get(id!)?.revision ?? 0) + 1;
  if (request.method === 'PUT') {
    const body = (await request.json()) as { state: string };
    libraryEntries.set(id!, { state: body.state, revision });
    return { status: 200, libraryEntry: entry(visit, id!, language(request)) };
  }
  libraryEntries.delete(id!);
  return {
    status: 204,
    headers: { 'Library-Entry-Deletion-Id': bookId(99), 'Library-Entry-Deletion-Revision': String(revision) },
  };
};
const voteAnswer: NonNullable<FakeRoute['story']> = async ({ request, match }) => {
  const visit = selected;
  const { votes } = visit;
  const id = match?.[1];
  if (!isBookShowcase(id)) return;
  if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
  if (visit.scenario === 'limited' && request.method !== 'GET') return { status: 403, code: 'forbidden' };
  if (request.method === 'PUT') {
    const { units } = (await request.json()) as { units: number };
    votes.set(id!, { units, revision: (votes.get(id!)?.revision ?? 0) + 1 });
  }
  if (request.method === 'DELETE') {
    votes.delete(id!);
    return { status: 204 };
  }
  const vote = votes.get(id!);
  return vote ? { status: 200, ...vote, at: '2026-11-10T12:00:00.000Z' } : { status: 404, code: 'not_found' };
};

export const routes: FakeRoute[] = [
  ...(['GET', 'PUT', 'DELETE'] as const).map((method): FakeRoute => ({
    method,
    path: `/v1/follows/${bookAuthor.id}`,
    story: ({ request }) => {
      if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
      if (method !== 'GET') selected.followingAtlasAuthor = method === 'PUT';
      return {
        status: 200,
        follow: {
          targetId: bookAuthor.id,
          targetType: 'subject',
          state: selected.followingAtlasAuthor ? 'following' : 'unfollowed',
          reason: 'explicit',
          updatedAt: '2026-11-01T00:00:00.000Z',
        },
      };
    },
  })),
  {
    method: 'GET',
    path: `/v1/followCounts/subject/${bookAuthor.id}`,
    story: ({ request }) =>
      request.headers.has('authorization')
        ? {
            status: 200,
            targetType: 'subject',
            targetId: bookAuthor.id,
            followerCount: atlasAuthorFollowerCount,
          }
        : { status: 403, code: 'forbidden' },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/figure$/,
    story: ({ match }) => {
      if (selected.scenario === 'rating-retry' && match?.[1] === book.id && !selected.failed) {
        selected.failed = true;
        return { status: 503, code: 'overloaded' };
      }
      const sample = atlasSimilarBooks.find(({ ordinal }) => bookId(ordinal) === match?.[1]);
      if (!sample) return;
      const { figure } = ratingsFixtures['book-showcase-ratings'].preview;
      return {
        status: 200,
        figure: { ...figure, subjectId: match![1]!, count: sample.count, mean: sample.mean, score: sample.mean },
      };
    },
  },
  { method: 'POST', path: '/v1/pages:read', story: pageAnswer },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)$/,
    story: ({ request, match }) =>
      isBookShowcase(match?.[1]) ? { status: 200, ...bookSubjectRead(match![1]!, language(request)) } : undefined,
  },
  {
    method: 'GET',
    path: /^\/v1\/documents\/([^/]+)$/,
    story: ({ match }) => {
      if (match?.[1] === atlasBiographyDocumentId) {
        return selected.scenario === 'unavailable-author'
          ? { status: 503, code: 'dependency_unavailable' }
          : { status: 200, document: atlasBiographyDocument() };
      }
      const id = match?.[1] === bookId(90) ? book.id : match?.[1] === bookId(91) ? bookLong.id : undefined;
      return id ? { status: 200, document: bookSynopsisDocument(id) } : undefined;
    },
  },
  ...(['GET', 'PUT', 'DELETE'] as const).map((method): FakeRoute => ({
    method,
    path: /^\/v1\/libraryEntries\/([^/]+)$/,
    story: libraryAnswer,
  })),
  ...(['GET', 'PUT', 'DELETE'] as const).map((method): FakeRoute => ({
    method,
    path: /^\/v1\/subjects\/([^/]+)\/ratings\/([^/]+)\/vote$/,
    story: voteAnswer,
  })),
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/ratings$/,
    story: ({ request, match }) => {
      if (!isBookShowcase(match?.[1])) return;
      const figure =
        ratingsFixtures[emptyCommunity(match![1]!) ? 'subject-ratings-empty' : 'book-showcase-ratings'].aggregate;
      const populations = new URL(request.url).searchParams.getAll('population');
      return {
        status: 200,
        ...figure,
        subject: match![1]!,
        figures: (populations.length ? populations : [GLOBAL]).map(
          (population) =>
            figure.figures.find((row) => row.population === population) ?? {
              population,
              count: 0,
              freshness: { asOf: null, updating: false },
            },
        ),
      };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/source-statistics$/,
    story: ({ match }) => (isBookShowcase(match?.[1]) ? { status: 200, __responseBody: [] } : undefined),
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/collections$/,
    story: ({ request, match }) => {
      if (!isBookShowcase(match?.[1])) return;
      const page = windowOf(
        emptyCommunity(match![1]!) ? [] : collections(match![1]!),
        6,
        'lists',
        new URL(request.url).searchParams.get('cursor') ?? undefined,
        `${match?.[1]}:collections`,
      );
      return { status: 200, collections: page.rows, count: page.count, next: page.next };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/community$/,
    story: ({ request, match }) => {
      const id = match?.[1];
      if (!id || !isBookShowcase(id)) return;
      const member = request.headers.has('authorization');
      return communityFeedRecording(
        request,
        { id, label: bookSubjectMap.get(id)!.labels.en! },
        emptyCommunity(id) ? [] : [...threadRows('discussion', id, member), ...threadRows('review', id, member)],
      );
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/community-realms$/,
    story: ({ match }) => {
      const id = match?.[1];
      if (isBookShowcase(id)) return { status: 200, realms: [], next: null };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/threads$/,
    story: ({ request, match }) => {
      if (!isBookShowcase(match?.[1])) return;
      const query = new URL(request.url).searchParams;
      const kind = query.get('kind') as 'review' | 'discussion';
      const reviewQuery = bookFixtureReviewQuery(kind, query);
      const subject = { id: match![1]!, label: bookSubjectMap.get(match![1]!)!.labels.en! };
      const place = query.get('place') ?? GLOBAL;
      const member = request.headers.has('authorization');
      const page = windowOf(
        emptyCommunity(subject.id) || place !== GLOBAL
          ? []
          : matchingBookReviews(threadRows(kind, subject.id, member), reviewQuery),
        Number(query.get('limit') ?? 6),
        kind === 'review' ? 'reviews' : 'threads',
        query.get('cursor') ?? undefined,
        `${match?.[1]}:threads:${kind}:${query.get('place') ?? GLOBAL}:${JSON.stringify(reviewQuery ?? {})}`,
      );
      return {
        status: 200,
        ...communityThreadPage(
          kind,
          subject,
          page.rows,
          page.next,
          place,
          bookReviewEntry(kind, subject, place, member, selected.scenario === 'limited'),
        ),
        ...(reviewQuery ? { reviewQuery } : {}),
      };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/(links|relations)$/,
    story: ({ request, match }) => {
      if (!isBookShowcase(match?.[1])) return;
      const query = new URL(request.url).searchParams;
      const property = query.get('property')!;
      const inverse = match![2] === 'links';
      const type = query.get('type');
      const page = windowOf(
        relationRows(match![1]!, property, inverse, language(request)).filter(
          (row) => !type || row.summary.types.includes(type),
        ),
        Number(query.get('limit') ?? 12),
        property,
        query.get('cursor') ?? undefined,
        `${match?.[1]}:relations:${property}:${inverse ? 'inverse' : 'forward'}`,
      );
      return {
        status: 200,
        [inverse ? 'links' : 'relations']: page.rows.map((row) =>
          inverse ? { ...row, statement: row.statement.id } : row,
        ),
        count: page.count,
        next: page.next,
        freshness,
      };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/threads\/([^/]+)(\/reading-page|\/posts)?$/,
    story: ({ request, match }) => {
      const member = request.headers.has('authorization');
      const thread = [...threadRows('review', book.id, member), ...threadRows('discussion', book.id, member)].find(
        (row) => row.id === match?.[1],
      );
      if (!thread) return;
      if (match?.[2] === '/posts') return { status: 200, posts: [thread.firstPost], next: null };
      if (!match?.[2]) return { status: 200, thread };
      const page = authoredReadingPage(thread, [], bookReviewReaderAuthor(thread.authorId));
      if (member) {
        page.viewer = { kind: 'account', id: storyAccountId() };
        page.watch = { state: 'unavailable', retryable: true };
        page.currentness.watch = 'unavailable';
      }
      return { status: 200, __responseBody: page };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/collections\/([^/]+)(\/members)?$/,
    story: ({ match }) => {
      const collection = collections(book.id).find((row) => row.id === match?.[1]);
      if (!collection) return;
      if (!match?.[2]) return { status: 200, collection };
      return {
        status: 200,
        members: [book.id, bookId(300), bookId(301), bookId(302)].map((id, index) => ({
          id: bookId(900 + index),
          subjectId: id,
          note: index === 0 ? 'Begin here, before the other three volumes.' : null,
          addedAt: '2026-11-01T00:00:00.000Z',
          subject: bookSummary(id),
        })),
        next: null,
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/accounts',
    story: ({ request }) =>
      isBookShowcase(new URL(request.url).searchParams.get('agent') ?? undefined)
        ? { status: 200, accounts: [], next: null }
        : undefined,
  },
  {
    method: 'GET',
    path: /^\/v1\/realms\/([^/]+)$/,
    story: ({ match, recordings }) =>
      match?.[1] === bookRealm
        ? {
            status: 200,
            realm: {
              ...(recordings.realm?.realm as object),
              realmId: bookRealm,
              contextId: bookContext,
              title: 'The Tide Archive reading group',
            },
          }
        : undefined,
  },
];
