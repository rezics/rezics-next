import { variantUrl } from '../../../../../fixtures/storybook/images';
import { progressListSession, recordedProgressPresentation } from './library-progress-labels';
import { discoveryActions } from './library-progress-story';
import { emptyProgressJournal } from './empty-progress-journal';
import {
  PAGE_GLOBAL_CONTEXT,
  profileDigest,
  resolveCatalogueSubjectView,
  type PageContinuation,
  type PresentationProfile,
  type SelectedContext,
  type SubjectReviewQuery,
  type SubjectThreadSort,
  type View,
} from '@rezics/composition';
import profileJson from '@rezics/composition/profiles/platform.json';
import { collectionProfile } from '@rezics/definitions/contract';
import { fromPlainText } from '@rezics/document';
import type { SubjectOffersPage } from '../../checkout/subject-offers';
import type { SubjectPageData } from '../../features/pages/page-model';
import {
  anime,
  animeContext,
  animeDigest,
  animeEpisodes,
  animeFileExtras,
  animeGlobal,
  animeId,
  animePageSubjectRead,
  animeProfiles,
  animeRealm,
  screenQuestion,
  animeRelated,
  animeRelease,
  animeSeasons,
  animeSpecial,
  animeSubjectMap,
  animeSubjects,
  animeSubjectRead,
  animeSummary,
  animeSynopsisDocument,
  animeSynopsisChoices,
  filmStills,
  isAnimeShowcase,
} from '../fixtures/anime-showcase';
import type { FakeRoute } from '../fake-modules';
import { createShowcaseSubjectPlan } from './showcase-subject-plan';
import filmMedia from '../fixtures/anime-film-media.json';
import type { DocumentImagePresentation } from '../../threads/document-media';
import { subjectReactionKinds } from '../../threads/reaction-request';
import {
  communityCurrentEntry,
  communityThreadPage,
  communityFeedRecording,
  communityThread,
} from './subject-community';
import {
  matchingBookReviews,
  bookFixtureReviewQuery,
  bookFixtureSort,
  showcaseThreadPage,
  workThreadReadPath,
  workThreadReadingPage,
  openingPostLocation,
} from './book-review-fixtures';
import { votePairKey } from '../../ratings/own-votes/inventory';
import { GLOBAL, QUESTION, ratingsFixtures, ratingPopulationRealms } from './ratings';
import { storyAccountId } from './identities';
import collectionRecording from '../recorded/library-collection.json';

const profile = profileJson as PresentationProfile;
const showcasePlan = createShowcaseSubjectPlan(animeRelease, animeDigest);
type AnimeFailure =
  | 'episode-page-recovery'
  | 'failure'
  | 'failed-episodes'
  | 'failed-counts'
  | 'failed-own-reaction'
  | 'failed-listings';
export type AnimeScenario =
  | 'rich'
  | 'mixed-episode-positions'
  | 'checklist-pages'
  | 'episode-file'
  | 'episode-file-loss'
  | 'episode-file-retry'
  | 'episode-return'
  | 'episode-search'
  | 'realm-fallback'
  | 'synopses'
  | AnimeFailure
  | 'withheld-episodes'
  | 'withheld-cover';
let scenario: AnimeScenario | undefined;
let failureShown = false;
let checklistFailure: 409 | 503 | undefined;
let filmReaction: (typeof subjectReactionKinds)[number] | null = null;
const entries = new Map<string, { state: string; revision: number; audience: 'private' | 'public' }>();
const votes = new Map<string, { units: number; revision: number; audience: 'public' | 'private' }>();
type ProgressState = {
  amount: string | null;
  revision: number;
  state: 'active' | 'completed' | 'abandoned';
  completedAt: string | null;
};
const progress = new Map<string, ProgressState>();
const regularSeason = animeEpisodes.filter((episode) =>
  episode.statements['schema:isPartOf']?.some(
    ({ value }) => value.type === 'value' && value.content === animeSeasons[0]!.id,
  ),
);
let seasonEpisodes = regularSeason;
let fileContinuationReads = 0;
const marks = new Set<string>();
const markReceipts = new Map<string, { revision: number; body: string }>();
const progressReplays = new Map<string, ReturnType<typeof animeProgressSession>>();
const freshness = { consistency: 'eventual', target_seconds: 10, caught_up: true };
const language = (request: Request) => request.headers.get('accept-language')?.split(',')[0]?.trim() ?? 'en';
const sparse = (id: string) => id === animeSeasons[2]!.id;

export function failNextChecklistPage(status: 409 | 503) {
  checklistFailure = status;
}

function failOnce(failure: AnimeFailure) {
  if (scenario !== failure || failureShown) return false;
  failureShown = true;
  return true;
}

/** The Series has no supplied totals. Only the companion film has an authored reaction history. */
function reactionSummary(id: string) {
  if (id === anime.id) return { counts: [], watermark: null };
  if (id !== animeSpecial.id) return;
  return {
    counts: [
      { kind: 'like', count: filmReaction === 'like' ? 19 : 18 },
      ...(filmReaction && filmReaction !== 'like' ? [{ kind: filmReaction, count: 1 }] : []),
    ],
    watermark: null,
  };
}

/** Installed Library vocabulary; Season, Series and Episode keep independent saved state. */
function activeState(id: string) {
  const type = animeSubjectMap.get(id)!.type;
  const profileId = animeRelease.types[type]?.library?.profileId;
  return profileId
    ? animeRelease.libraryProfiles![profileId]!.entryStateSet!.states.find((state) => state.role === 'active')!.id
    : undefined;
}
export function selectAnimeShowcase(next?: AnimeScenario) {
  scenario = next;
  fileContinuationReads = 0;
  seasonEpisodes =
    next === 'episode-file' || next === 'episode-file-loss' ? [...regularSeason, ...animeFileExtras] : regularSeason;
  failureShown = false;
  checklistFailure = undefined;
  filmReaction = null;
  entries.clear();
  votes.clear();
  progress.clear();
  progressReplays.clear();
  marks.clear();
  // Exact marks leave a gap and remain independent of the three-episode scalar.
  marks.add(seasonEpisodes[0]!.id);
  marks.add(seasonEpisodes[2]!.id);
  if (seasonEpisodes !== regularSeason) {
    marks.add(seasonEpisodes[15]!.id);
    marks.add(seasonEpisodes[23]!.id);
  }
  if (scenario === 'episode-return') marks.add(seasonEpisodes[15]!.id);
  if (scenario === 'episode-search') {
    for (const episode of seasonEpisodes.slice(0, 20)) marks.add(episode.id);
  }
  markReceipts.clear();
  if (!scenario) return;
  for (const id of [anime.id, animeSeasons[0]!.id, animeSpecial.id]) {
    entries.set(id, { state: activeState(id)!, audience: 'private', revision: 1 });
    votes.set(votePairKey({ targetId: id, questionId: QUESTION }), { units: 17, audience: 'private', revision: 1 });
    if (id !== animeSpecial.id) progress.set(id, { amount: '3', revision: 1, state: 'active', completedAt: null });
  }
}

export const animeReviewTitles = [
  'A place worth keeping the lights on for',
  'The city is a character too',
  'Patient skies, unforgettable people',
  'The music between the conversations',
  'A second season that finds its own path',
  'Cloudy evenings can be beautiful',
  'What changes when you look up',
];
const discussionTitles = [
  'Which visitor stayed with you?',
  'The star charts on the office wall',
  'Comparing the two opening themes',
  'The night bus route',
];
const reviewBodies = [
  'The observatory feels like a place that existed before the story began. The long pauses and small acts of care make its visitors memorable. No ending spoilers here: watch the changing light in the backgrounds.',
  'I came for the painted skies and stayed for the conversations. The series makes room for people of different ages without turning every encounter into a lesson.',
  'Mika Sen’s score knows when to fall silent. The sound of footsteps on the hill does as much work as the music. The second season changes the setting while keeping that attention to ordinary life.',
];
const filmReviewTitles = [
  'A city caught between stops',
  'The night route has its own pace',
  'The final handoff',
  'A familiar place at an unfamiliar hour',
  'Give the letter time',
  'A clear view from the seawall',
  'A small story with room to breathe',
];
const filmReviewBodies = [
  'The film follows one route closely enough that I began to recognize the regular passengers by the way they waited.',
  'The decision to keep the journey within a single shift gives every detour a purpose. I especially liked the empty stop on the seawall.',
  'The quiet scene at the depot made the return trip feel different even though the driver took the same streets.',
];

function threads(kind: 'review' | 'discussion', id: string, member: boolean) {
  if (sparse(id)) return [];
  const item = animeSubjectMap.get(id)!;
  const subject = { id, label: item.labels.en! };
  const isFilm = id === animeSpecial.id;
  const reviewTitles = isFilm ? filmReviewTitles : animeReviewTitles;
  const reviewText = isFilm ? filmReviewBodies : reviewBodies;
  const topics = isFilm ? ['What did you notice on the night route?'] : discussionTitles;
  return (kind === 'review' ? reviewTitles : topics).map((title, index): ReturnType<typeof communityThread> => {
    const base = communityThread(kind, false, subject);
    // This fixture factory supplies an available opening post for both thread kinds.
    const firstPost = base.firstPost as Extract<typeof base.firstPost, { availability: 'available' }>;
    const boardId = animeId(kind === 'review' ? 80 : 81);
    // Subject-local identity prevents a Season review opening the Series' thread.
    const subjectIndex = animeSubjects.findIndex((row) => row.id === id);
    const threadId = animeId(20000 + subjectIndex * 100 + (kind === 'review' ? 0 : 50) + index);
    return {
      ...base,
      id: threadId,
      boardId,
      title,
      licence: 'CC0-1.0',
      firstPost: {
        ...firstPost,
        id: animeId(30000 + subjectIndex * 100 + (kind === 'review' ? 0 : 50) + index),
        threadId,
        boardId,
        licence: 'CC0-1.0',
        voteCitation: kind === 'review' ? { questionId: QUESTION, units: 14 + (index % 6), revision: 1 } : null,
        revisionId: animeId(40000 + subjectIndex * 100 + (kind === 'review' ? 0 : 50) + index),
        body: fromPlainText(
          kind === 'review'
            ? reviewText[index % reviewText.length]!
            : `${title} Please name the season and episode you are discussing and mark spoilers for later visitors.`,
          'blocks',
        ),
      },
      reactions: { like: 12 + index, insightful: 3 + index },
      viewerReaction: member ? 'like' : null,
    };
  });
}
// This visiting reviewer is outside the club's membership aggregate.
function visitorReview(member: boolean) {
  const opening = threads('review', anime.id, member)[0]!;
  const id = animeId(9501);
  const boardId = animeId(9502);
  return {
    ...opening,
    id,
    boardId,
    placeId: animeRealm,
    title: 'The missing night bus',
    firstPost: {
      ...opening.firstPost,
      id: animeId(9503),
      revisionId: animeId(9504),
      threadId: id,
      boardId,
      voteCitation: { questionId: QUESTION, units: 8, revision: 1 },
      body: fromPlainText(
        'I came to the club screening as a guest. I wish the last episode had followed the driver home.',
        'blocks',
      ),
    },
  };
}
const collectionTitles = ['Small places, wide skies', 'Quiet anime for a rainy evening', 'Cities after the last train'];
function collections(id: string) {
  if (sparse(id)) return [];
  const isFilm = id === animeSpecial.id;
  const titles = isFilm ? ['Films that stay on the night shift'] : collectionTitles;
  return titles.map((title, index) => ({
    ...collectionRecording.collection,
    id: animeId((isFilm ? 810 : 800) + index),
    title,
    description: 'An authored list of animated stories about ordinary people and the places they share.',
    memberCount: 1,
    cover: animeSummary(id).cover,
    coverSource: 'member',
    presentationKind: isFilm ? 'schema:Movie' : 'schema:TVSeries',
    presentationKindSource: 'owner',
  }));
}

// Vary only the disclosed membership. The episode's own number and the native row order stay intact.
const mixedEpisodePositions = new Map<string, string[]>([
  [animeEpisodes[13]!.id, []],
  [animeEpisodes[14]!.id, ['15', '34']],
  [animeEpisodes[15]!.id, ['SP 1']],
  [animeEpisodes[16]!.id, ['28']],
]);

/** Membership assertions supply both directions. Array order is the fixture's native order. */
export function animeRelationRows(id: string, property: string, inverse: boolean, locale = 'en') {
  const owners = inverse
    ? seasonEpisodes !== regularSeason
      ? [...animeSubjects, ...animeFileExtras]
      : animeSubjects
    : [animeSubjectMap.get(id)!];
  return owners.flatMap((owner) =>
    (owner.statements[property] ?? []).flatMap((statement) => {
      if (statement.value.type !== 'value' || typeof statement.value.content !== 'string') return [];
      if (inverse && statement.value.content !== id) return [];
      const target = inverse ? owner.id : statement.value.content;
      if (!animeSubjectMap.has(target)) return [];
      const summary = animeSummary(target, locale);
      if (
        (scenario === 'episode-return' || seasonEpisodes !== regularSeason) &&
        inverse &&
        property === 'schema:isPartOf'
      ) {
        // Identical catalogue labels and positions can lead to separate episode records.
        if (target === seasonEpisodes[4]!.id) summary.label = animeSummary(seasonEpisodes[3]!.id, locale).label;
        if (target === seasonEpisodes[5]!.id) summary.label = { value: '夜の帰り道', language: 'ja' };
      }
      const positions =
        scenario === 'mixed-episode-positions' && inverse && property === 'schema:isPartOf'
          ? mixedEpisodePositions.get(owner.id)
          : undefined;
      const assertion = positions
        ? {
            ...statement,
            qualifiers: positions.map((content) => ({
              property: { id: 'schema:position', data_type: 'string' },
              value: { type: 'value' as const, content },
            })),
          }
        : statement;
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
          assertion,
          related: animeRelated([statement], locale),
        },
      ];
    }),
  );
}
function windowOf<T>(rows: T[], limit: number, node: string, cursor?: string) {
  const offset = cursor ? Number(cursor.split(':').at(-1)) : 0;
  const items = rows.slice(offset, offset + limit);
  return {
    items,
    count: { value: rows.length, exact: true },
    next: offset + items.length < rows.length ? `anime:${node}:${offset + items.length}` : null,
  };
}

/** Resolve the installed page document and answer its declared read plan. */
export function animeShowcasePage(
  id = anime.id,
  view: View = 'overview',
  options: {
    locale?: string;
    realm?: string;
    continuation?: PageContinuation;
    stream?: string;
    member?: boolean;
    sort?: SubjectThreadSort;
    reviewQuery?: SubjectReviewQuery;
  } = {},
): SubjectPageData {
  const locale = options.locale ?? 'en';
  const item = animeSubjectMap.get(id)!;
  const { resolved, views } = resolveCatalogueSubjectView(profile, animeRelease, item.type, view)!;
  const context: SelectedContext = options.realm
    ? { id: animeContext, population: { kind: 'realm', id: options.realm, title: 'Observatory night visitors' } }
    : { id: PAGE_GLOBAL_CONTEXT, population: { kind: 'global' } };
  const { document, plan, directions, streams, selected } = showcasePlan(
    item,
    view,
    resolved.document,
    {
      subject: id,
      context,
      ...(options.continuation ? { continuation: options.continuation } : {}),
      ...(options.sort ? { sort: options.sort } : {}),
      ...(options.reviewQuery ? { reviewQuery: options.reviewQuery } : {}),
    },
    options.stream,
  );
  const reads: SubjectPageData['reads'] = {};
  for (const [key, read] of Object.entries(plan.reads)) {
    const node = Object.keys(plan.nodes).find((name) => plan.nodes[name] === key)!;
    if (read.kind === 'subject') {
      const body = animePageSubjectRead(id, locale, context.id, scenario === 'synopses');
      const cover = body.summary?.cover;
      const summary =
        scenario === 'withheld-cover' && id === animeSpecial.id && cover
          ? { ...body.summary!, cover: { ...cover, withheld: 'suitability' } }
          : body.summary;
      reads[key] = { status: 200, body: { ...body, summary } };
    } else if (selected && selected !== key) {
      reads[key] = { status: 204, body: null };
    } else if (read.kind === 'links' || read.kind === 'relations') {
      const page = windowOf(
        animeRelationRows(id, read.property, read.kind === 'links', locale),
        read.limit,
        node,
        read.cursor,
      );
      reads[key] = {
        status: 200,
        body: {
          [read.kind === 'links' ? 'links' : 'relations']: page.items.map((row) =>
            read.kind === 'links' ? { ...row, statement: row.statement.id } : row,
          ),
          count: page.count,
          next: page.next,
          freshness,
        },
      };
    } else if (read.kind === 'reactions') {
      const summary = reactionSummary(read.id);
      if (summary) reads[key] = { status: 200, body: summary };
    } else if (read.kind === 'subjectThreads') {
      const member = options.member ?? false;
      if (id === anime.id && read.place === animeRealm && read.threadKind === 'review') {
        const rows = matchingBookReviews([visitorReview(member)], read.reviewQuery, read.sort);
        reads[key] = {
          status: 200,
          body: {
            ...communityThreadPage(
              'review',
              anime,
              rows,
              null,
              animeRealm,
              communityCurrentEntry('review', anime, animeRealm, member ? 'allowed' : 'sign-in'),
              'Observatory night visitors',
            ),
            reviewTotal: { state: 'exact', value: rows.length },
            ...(read.sort ? { sort: read.sort } : {}),
            ...(read.reviewQuery ? { reviewQuery: read.reviewQuery } : {}),
          },
        };
        continue;
      }
      reads[key] = {
        status: 200,
        body: showcaseThreadPage({
          subject: { id, label: item.labels.en! },
          kind: read.threadKind,
          place: read.place,
          member,
          limit: read.limit,
          cursor: read.cursor,
          prefix: `anime:${node}`,
          population: threads(read.threadKind, id, member),
          sort: read.sort,
          reviewQuery: read.reviewQuery,
        }),
      };
    } else if (read.kind === 'collections') {
      const page = windowOf(collections(id), read.limit, node);
      reads[key] = { status: 200, body: { collections: page.items, count: page.count, next: page.next } };
    }
  }
  return {
    subject: id,
    context,
    profile: profileDigest(profile),
    template: { scope: resolved.scope, key: resolved.key },
    document,
    streams,
    views,
    catalogue: { state: 'released', type: item.type, digest: animeDigest, definitions: animeRelease, directions },
    reads,
    ...(options.continuation ? { continuation: options.continuation } : {}),
  };
}

type PageInput = {
  target: { subject?: string; view?: View; realm?: string; sort?: SubjectThreadSort; reviewQuery?: SubjectReviewQuery };
  languages?: string[];
  continuation?: PageContinuation;
  stream?: string;
};
const pageAnswer: NonNullable<FakeRoute['story']> = async ({ request }) => {
  const input = (await request.json()) as PageInput;
  const id = input.target.subject;
  if (!isAnimeShowcase(id)) return;
  if (id === anime.id && failOnce('failure')) {
    return { status: 503, code: 'dependency_unavailable' };
  }
  return {
    status: 200,
    ...animeShowcasePage(id, input.target.view, {
      locale: input.languages?.[0] ?? language(request),
      member: request.headers.has('authorization'),
      ...(input.target.realm && scenario !== 'realm-fallback' ? { realm: input.target.realm } : {}),
      ...(input.target.sort ? { sort: input.target.sort } : {}),
      ...(input.target.reviewQuery ? { reviewQuery: input.target.reviewQuery } : {}),
      ...(input.continuation ? { continuation: input.continuation } : {}),
      ...(input.stream ? { stream: input.stream } : {}),
    }),
  };
};
export function animeStoryEntry(id: string) {
  return entries.get(id);
}

function libraryEntry(id: string) {
  return {
    subjectId: id,
    ...entries.get(id)!,
    subject: animeSummary(id),
    createdAt: '2026-10-20T12:00:00.000Z',
    updatedAt: '2026-11-10T12:00:00.000Z',
  };
}
const libraryAnswer: NonNullable<FakeRoute['story']> = async ({ request, match }) => {
  const id = match?.[1];
  if (!isAnimeShowcase(id)) return;
  if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
  if (request.method === 'GET')
    return entries.has(id) ? { status: 200, libraryEntry: libraryEntry(id) } : { status: 404, code: 'not_found' };
  const revision = (entries.get(id)?.revision ?? 0) + 1;
  if (request.method === 'PUT') {
    const { state, audience } = (await request.json()) as { state: string; audience?: 'private' | 'public' };
    entries.set(id, { state, revision, audience: audience ?? entries.get(id)?.audience ?? 'private' });
    return { status: 200, libraryEntry: libraryEntry(id) };
  }
  entries.delete(id);
  return {
    status: 204,
    headers: { 'Library-Entry-Deletion-Id': animeId(99), 'Library-Entry-Deletion-Revision': String(revision) },
  };
};
const voteAnswer: NonNullable<FakeRoute['story']> = async ({ request, match }) => {
  const id = match?.[1];
  if (!isAnimeShowcase(id)) return;
  const questionId = match?.[2];
  if (!questionId || (questionId !== QUESTION && (id !== anime.id || questionId !== screenQuestion.id))) return;
  const pair = votePairKey({ targetId: id, questionId });
  if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
  if (request.method === 'PUT') {
    const { units, audience } = (await request.json()) as { units: number; audience?: 'public' | 'private' };
    votes.set(pair, {
      units,
      audience: audience ?? votes.get(pair)?.audience ?? 'private',
      revision: (votes.get(pair)?.revision ?? 0) + 1,
    });
  }
  if (request.method === 'DELETE') {
    votes.delete(pair);
    return { status: 204 };
  }
  const vote = votes.get(pair);
  return vote ? { status: 200, ...vote, at: '2026-11-10T12:00:00.000Z' } : { status: 404, code: 'not_found' };
};

/** Scalar progress is private, independent of public membership and never episode completion identity. */
export function animeProgressSession(id = anime.id, locale = 'en') {
  const summary = animeSummary(id, locale);
  return {
    id: animeId(id === anime.id ? 500 : 501),
    subjectId: id,
    versionSubjectId: null,
    mode: 'scalar_amount',
    unit: 'episode',
    total: id === anime.id ? '28' : String(seasonEpisodes.length),
    locator: null,
    position: null,
    completedUnitCount: 0,
    startedAt: '2026-11-01T18:00:00.000Z',
    ...progress.get(id)!,
    subject: { ...summary, label: summary.label.value },
    versionSubject: null,
    presentation: {
      ...recordedProgressPresentation(
        'scalar_amount',
        'episode',
        locale,
        {
          state: 'supported',
          inputRules: { min: '0', step: '1', total: 'optional' },
        },
        'anime.series',
      ),
      dimension: 'episode',
    },
  };
}

function progressSubject(sessionId: string | undefined) {
  return sessionId === animeId(500) ? anime.id : sessionId === animeId(501) ? animeSeasons[0]!.id : undefined;
}

/** The existing private editor writes one scalar; it never edits public episode membership. */
const progressAnswer: NonNullable<FakeRoute['story']> = async ({ request, match }) => {
  const id = progressSubject(match?.[1]);
  if (!id) return;
  if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
  const body = (await request.json()) as { revision: number; amount?: string; clear?: true };
  const replayKey = `${match![1]}:${request.headers.get('idempotency-key')}`;
  const replay = progressReplays.get(replayKey);
  if (replay) return { status: 200, progressSession: replay };
  const previous = progress.get(id)!;
  // For example, a second editor submitting revision 1 after revision 2 must not overwrite it.
  if (body.revision !== previous.revision)
    return { status: 409, code: 'revision_conflict', effect_status: 'not_applied' };
  const action = match![2];
  progress.set(id, {
    amount: action === 'record' ? (body.clear ? null : body.amount!) : previous.amount,
    revision: previous.revision + 1,
    state: action === 'record' ? previous.state : action === 'complete' ? 'completed' : 'abandoned',
    completedAt: action === 'complete' ? '2026-11-14T12:00:00.000Z' : previous.completedAt,
  });
  const session = animeProgressSession(id, language(request));
  progressReplays.set(replayKey, session);
  return { status: 200, progressSession: session };
};

const screenJournal = {
  id: screenQuestion.realmId,
  title: 'Screen Journal',
  address: null,
  summary: 'Motion and animation.',
};

function screenQuestions(query: URLSearchParams) {
  const prefix = query.get('prefix') ?? '';
  return screenQuestion.label.toLowerCase().startsWith(prefix.normalize('NFKC').toLowerCase()) ? [screenQuestion] : [];
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/rating-questions/work',
    story: ({ request }) => {
      if (!scenario) return;
      const questions = screenQuestions(new URL(request.url).searchParams);
      return {
        status: 200,
        rows: questions.map((question) => ({ question, community: screenJournal })),
        next: null,
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/rating-questions',
    story: ({ request }) => {
      const query = new URL(request.url).searchParams;
      if (!scenario || query.get('realm') !== screenQuestion.realmId || query.get('grain') !== 'work') return;
      return { status: 200, ratingQuestions: screenQuestions(query), next: null };
    },
  },
  {
    method: 'GET',
    path: '/v1/realms/' + screenJournal.id,
    story: ({ recordings }) => {
      if (!scenario) return;
      const { id, ...label } = screenJournal;
      return { status: 200, realm: { ...(recordings.realm?.realm as object), realmId: id, ...label } };
    },
  },
  {
    method: 'GET',
    path: '/v1/rating-questions/' + screenQuestion.id,
    story: () => ({ status: 200, ...screenQuestion }),
  },
  { method: 'POST', path: '/v1/pages:read', story: pageAnswer },
  {
    method: 'GET',
    path: '/v1/definitions/active',
    story: () => (scenario ? { status: 200, digest: animeDigest } : undefined),
  },
  {
    method: 'GET',
    path: /^\/v1\/definitions\/releases\/([^/]+)$/,
    story: ({ match }) =>
      scenario && decodeURIComponent(match![1]!) === animeDigest
        ? { status: 200, digest: animeDigest, release: animeRelease }
        : undefined,
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)$/,
    story: ({ request, match }) => {
      const id = match?.[1];
      if (!isAnimeShowcase(id)) return;
      const query = new URL(request.url).searchParams;
      const context = query.get('context') ?? animeGlobal;
      const read = animeSubjectRead(id, query.get('language') ?? language(request), context, scenario === 'synopses');
      const documents = query.get('includeDocuments') === 'true' && animeProfiles.bySubject.get(id);
      return { status: 200, ...read, ...(documents && { documents }) };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/documents\/([^/]+)$/,
    story: ({ match }) => {
      if (scenario === 'synopses') {
        const choice = animeSynopsisChoices.find(({ document }) => document.id === match?.[1]);
        if (choice) return { status: 200, document: choice.document };
      }
      const biography = animeProfiles.documents.get(match![1]!);
      if (biography) return { status: 200, document: biography };
      if (match?.[1] === animeId(90)) return { status: 200, document: animeSynopsisDocument() };
      if (match?.[1] === animeId(94)) return { status: 200, document: animeSynopsisDocument(animeSpecial.id) };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/offers$/,
    story: ({ request, match }) => {
      const id = match?.[1];
      if (id !== anime.id && id !== animeSpecial.id) return;
      if (new URL(request.url).searchParams.has('cursor')) return { status: 400, code: 'invalid_cursor' };
      if (id === anime.id && failOnce('failed-listings')) return { status: 503, code: 'dependency_unavailable' };
      const page: SubjectOffersPage = { offers: [], next: null, projectionState: 'ready' };
      return { status: 200, ...page };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/reactions$/,
    story: ({ match }) => {
      const id = match?.[1];
      if (!id) return;
      if (id === anime.id && failOnce('failed-counts')) return { status: 503, code: 'dependency_unavailable' };
      const summary = reactionSummary(id);
      if (summary) return { status: 200, ...summary };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/reaction$/,
    story: ({ request, match }) => {
      const id = match?.[1];
      if (id !== anime.id && id !== animeSpecial.id) return;
      if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
      if (id === anime.id && failOnce('failed-own-reaction')) return { status: 503, code: 'dependency_unavailable' };
      return { status: 200, kind: id === anime.id ? null : filmReaction };
    },
  },
  ...(['PUT', 'DELETE'] as const).map((method): FakeRoute => ({
    method,
    path: /^\/v1\/subjects\/([^/]+)\/reaction$/,
    story: async ({ request, match }) => {
      if (match?.[1] !== animeSpecial.id) return;
      if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
      const kind = method === 'PUT' ? ((await request.json()) as { kind?: typeof filmReaction }).kind : null;
      if (kind !== null && !subjectReactionKinds.some((allowed) => allowed === kind)) {
        return { status: 400, code: 'invalid_reaction' };
      }
      filmReaction = kind ?? null;
      return { status: 204 };
    },
  })),
  {
    method: 'POST',
    path: '/v1/media/presentations',
    story: async ({ request }) => {
      const { ids } = (await request.json()) as { ids?: string[] };
      const id = ids?.[0];
      if (ids?.length !== 1 || !id || !filmStills.some((still) => still.id === id)) return;
      const digest = filmMedia[id as keyof typeof filmMedia];
      if (!digest) return;
      const image: DocumentImagePresentation = {
        id,
        containerId: animeSpecial.id,
        digest,
        width: 640,
        height: 360,
        variants: [{ format: 'webp', width: 640, height: 360 }],
        placeholder: null,
        focalPoint: null,
        credit: {
          rightsHolder: 'REZICS Film Demo',
          via: {
            name: 'Authored Observatory artwork',
            url: variantUrl(id, 640),
          },
          license: 'CC0-1.0',
          obligations: [],
        },
      };
      return { status: 200, images: [image] };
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
      const id = match?.[1];
      if (!isAnimeShowcase(id)) return;
      const figure = ratingsFixtures[sparse(id) ? 'subject-ratings-empty' : 'subject-ratings-global'].aggregate;
      const populations = new URL(request.url).searchParams.getAll('population');
      return {
        status: 200,
        ...figure,
        subject: id,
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
    story: ({ match }) => (isAnimeShowcase(match?.[1]) ? { status: 200, __responseBody: [] } : undefined),
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/(links|relations|members)$/,
    story: ({ request, match }) => {
      const id = match?.[1];
      if (!isAnimeShowcase(id)) return;
      const query = new URL(request.url).searchParams;
      const property = query.get('property')!;
      const membership = match![2] === 'members';
      const inverse = membership ? query.get('direction') === 'inverse' : match![2] === 'links';
      const seriesMembership = inverse && property === 'schema:isPartOf' && id === anime.id;
      if (seriesMembership && failOnce('failed-episodes')) {
        return { status: 503, code: 'dependency_unavailable' };
      }
      const cursor = query.get('cursor') ?? undefined;
      const seasonMembership = inverse && property === 'schema:isPartOf' && id === animeSeasons[0]!.id;
      if (seasonMembership && scenario === 'episode-file-loss' && cursor && ++fileContinuationReads > 1) {
        return { status: 403, code: 'forbidden' };
      }
      // The first continuation fails. Its replacement later changes during file verification.
      if (seasonMembership && scenario === 'episode-file-retry' && cursor && ++fileContinuationReads === 1) {
        return { status: 503, code: 'dependency_unavailable' };
      }
      // A failed continuation can recover to a sparse result with a later visible episode.
      const recovering =
        seasonMembership && scenario === 'episode-page-recovery' && cursor === 'anime:schema:isPartOf:20';
      if (recovering && failOnce('episode-page-recovery')) return { status: 503, code: 'dependency_unavailable' };
      const checklist = seasonMembership && (scenario === 'checklist-pages' || scenario === 'episode-search');
      if (checklist && checklistFailure) {
        const status = checklistFailure;
        checklistFailure = undefined;
        return { status, code: status === 409 ? 'stale_cursor' : 'dependency_unavailable' };
      }
      // Four short windows let readers retrace this season while another page is still ahead.
      const locale = query.get('language') ?? language(request);
      const rows = animeRelationRows(id, property, inverse, locale);
      if (seasonMembership && scenario === 'episode-file-retry') {
        rows.push(rows[0]!);
        if (fileContinuationReads >= 3)
          rows[20]!.summary.label = { value: 'Before the Observatory Closes', language: 'en' };
      }
      const limit = Number(query.get('limit') ?? 12);
      const page = windowOf(rows, checklist ? Math.min(limit, 6) : limit, property, cursor);
      const withheld = seriesMembership && scenario === 'withheld-episodes';
      // Count the withheld membership without exposing its target in either representation.
      const visible = recovering ? [] : page.items.filter((_, index) => !withheld || index !== 1);
      const envelope = {
        status: 200,
        count: page.count,
        next: recovering ? 'anime:schema:isPartOf:21' : page.next,
        freshness,
      };
      if (membership) {
        const { subject } = animeSubjectRead(id, locale, query.get('context') ?? animeGlobal);
        const direction = inverse ? 'inverse' : 'forward';
        const profile = collectionProfile(animeRelease, subject.type);
        return {
          ...envelope,
          collection: {
            id,
            type: subject.type,
            revision: subject.revision,
            context: subject.context,
            release: subject.release,
            property,
            direction,
            capabilities: profile?.property === property && profile.direction === direction ? profile.capabilities : [],
          },
          members: visible.map((row) => ({
            id: row.assertion.id,
            holder: inverse ? row.subject : id,
            target: { family: 'subject', id: row.summary.id },
            statement: row.assertion,
            summary: row.summary,
            related: row.related,
          })),
        };
      }
      return {
        ...envelope,
        [inverse ? 'links' : 'relations']: visible.map((row) =>
          inverse ? { ...row, statement: row.statement.id } : row,
        ),
      };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/community$/,
    story: ({ request, match }) => {
      const id = match?.[1];
      if (!isAnimeShowcase(id)) return;
      const member = request.headers.has('authorization');
      return communityFeedRecording(request, { id, label: animeSubjectMap.get(id)!.labels.en! }, [
        ...threads('discussion', id, member),
        ...threads('review', id, member),
      ]);
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/community-realms$/,
    story: ({ match }) => {
      const id = match?.[1];
      if (isAnimeShowcase(id)) return { status: 200, realms: [], next: null };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/threads$/,
    story: ({ request, match }) => {
      const id = match?.[1];
      if (!isAnimeShowcase(id)) return;
      const query = new URL(request.url).searchParams;
      const kind = query.get('kind') as 'review' | 'discussion';
      const member = request.headers.has('authorization');
      const place = query.get('place');
      if (
        id === anime.id &&
        kind === 'review' &&
        place &&
        [animeRealm, animeId(9220), ratingPopulationRealms[1]!.id].includes(place)
      ) {
        const subject = anime;
        const reviewQuery = bookFixtureReviewQuery(kind, query);
        const sort = bookFixtureSort(query);
        const rows = matchingBookReviews(place === animeRealm ? [visitorReview(member)] : [], reviewQuery, sort);
        const page = communityThreadPage(
          kind,
          subject,
          rows,
          null,
          place,
          communityCurrentEntry(kind, subject, place, member ? 'allowed' : 'sign-in'),
        );
        if (page.context.place.kind === 'realm')
          page.context.place.title =
            place === animeRealm
              ? 'Observatory night visitors'
              : place === animeId(9220)
                ? 'Screen Journal'
                : 'Night Shift Translators';
        return { status: 200, ...page, reviewQuery, sort, reviewTotal: { state: 'exact', value: rows.length } };
      }
      return {
        status: 200,
        ...showcaseThreadPage({
          subject: { id, label: animeSubjectMap.get(id)!.labels.en! },
          kind,
          place: query.get('place') ?? GLOBAL,
          member,
          limit: Number(query.get('limit') ?? 6),
          cursor: query.get('cursor') ?? undefined,
          prefix: `anime:${kind}`,
          population: threads(kind, id, member),
          sort: bookFixtureSort(query),
          reviewQuery: bookFixtureReviewQuery(kind, query),
          includeTotal: query.get('reviewTotal') === '1',
        }),
      };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/collections$/,
    story: ({ request, match }) => {
      const id = match?.[1];
      if (!isAnimeShowcase(id)) return;
      const page = windowOf(collections(id), 6, 'lists', new URL(request.url).searchParams.get('cursor') ?? undefined);
      return { status: 200, collections: page.items, count: page.count, next: page.next };
    },
  },
  {
    method: 'GET',
    path: workThreadReadPath,
    story: ({ request, match }) => {
      if (!match?.[1]?.startsWith('0193a000-')) return;
      const member = request.headers.has('authorization');
      const thread = animeSubjects
        .flatMap((item) => [...threads('review', item.id, member), ...threads('discussion', item.id, member)])
        .concat(visitorReview(member))
        .find((row) => row.id === match[1]);
      if (!thread) return;
      if (match?.[3]) return openingPostLocation(thread, match[3]);
      if (match[2] === '/posts') return { status: 200, posts: [thread.firstPost], next: null };
      if (!match[2]) return { status: 200, thread };
      const page = workThreadReadingPage(thread, animeSummary(thread.subjectIds[0]!, language(request)));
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
      const subject = match?.[1] === animeId(810) ? animeSpecial.id : anime.id;
      const collection = collections(subject).find((row) => row.id === match?.[1]);
      if (!collection) return;
      if (!match?.[2]) return { status: 200, collection };
      return {
        status: 200,
        members: [
          {
            id: animeId(subject === animeSpecial.id ? 910 : 900),
            target: { family: 'subject', id: subject },
            subjectId: subject,
            note:
              subject === animeSpecial.id
                ? 'Watch the streets change as the route turns inland.'
                : 'Start with the first season.',
            addedAt: '2026-11-01T00:00:00.000Z',
            subject: animeSummary(subject),
          },
        ],
        next: null,
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/progressSessionDiscovery',
    story: ({ request }) => {
      if (scenario !== 'episode-file') return;
      if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
      const query = new URL(request.url).searchParams;
      const session = animeProgressSession(animeSeasons[0]!.id, language(request));
      const match =
        !query.has('cursor') &&
        !query.has('profileId') &&
        (!query.has('subjectId') || query.get('subjectId') === session.subjectId) &&
        (!query.has('state') || query.get('state') === session.state) &&
        (!query.has('mode') || query.get('mode') === session.mode);
      return {
        status: 200,
        viewerState: 'signed_in',
        progressSessions: match ? [{ ...session, allowedActions: discoveryActions }] : [],
        next: null,
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/progressSessions',
    story: ({ request }) => {
      const query = new URL(request.url).searchParams;
      const id = query.get('subjectId') ?? undefined;
      if (!isAnimeShowcase(id)) return;
      if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
      const sessions = [anime.id, animeSeasons[0]!.id].includes(id)
        ? [animeProgressSession(id, language(request))]
        : [];
      return {
        status: 200,
        progressSessions: query.get('presentation') === 'FULL' ? sessions.map(progressListSession) : sessions,
        next: null,
      };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/progressSessions\/([^/]+)(\/changes|\/completedUnits|\/journal)?$/,
    story: ({ request, match }) => {
      const id = progressSubject(match?.[1]);
      if (!id) return;
      if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
      if (match?.[2] === '/journal') return { status: 200, journal: emptyProgressJournal(match[1]!) };
      if (match?.[2] === '/completedUnits') return { status: 200, completedUnits: [], next: null };
      if (match?.[2] === '/changes') {
        return {
          status: 200,
          changes: [
            {
              id: animeId(id === anime.id ? 502 : 503),
              createdAt: '2026-11-01T18:30:00.000Z',
              revision: 1,
              intent: { amount: '3' },
            },
          ],
          next: null,
        };
      }
      return { status: 200, progressSession: animeProgressSession(id, language(request)) };
    },
  },
  {
    method: 'GET',
    path: `/v1/progressSessions/${animeId(501)}/episodes`,
    story: ({ request }) => {
      const session = progress.get(animeSeasons[0]!.id);
      if (!session) return;
      if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
      const query = new URL(request.url).searchParams;
      const ids = query.get('ids')?.split(',') ?? [...marks];
      if (ids.length > 20 || ids.some((id) => !seasonEpisodes.some((episode) => episode.id === id)))
        return { status: 400, code: 'invalid_request' };
      return {
        status: 200,
        revision: session.revision,
        next: null,
        episodes: ids.map((episodeSubjectId) => ({
          episodeSubjectId,
          completed: marks.has(episodeSubjectId),
          membership: 'member',
          ordinal:
            (scenario === 'episode-return' || seasonEpisodes !== regularSeason) &&
            episodeSubjectId === seasonEpisodes[15]!.id
              ? 'SP 1'
              : (scenario === 'episode-return' || seasonEpisodes !== regularSeason) &&
                  (episodeSubjectId === seasonEpisodes[4]!.id || episodeSubjectId === animeFileExtras[2]!.id)
                ? '4'
                : String(seasonEpisodes.findIndex(({ id }) => id === episodeSubjectId) + 1),
        })),
      };
    },
  },
  {
    method: 'POST',
    path: `/v1/progressSessions/${animeId(501)}:recordEpisodes`,
    story: async ({ request }) => {
      const session = progress.get(animeSeasons[0]!.id);
      if (!session) return;
      if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
      const key = request.headers.get('idempotency-key');
      if (!key) return { status: 400, code: 'invalid_request' };
      const body = await request.text();
      const receipt = markReceipts.get(key);
      if (receipt)
        return receipt.body === body
          ? { status: 200, revision: receipt.revision }
          : { status: 409, code: 'idempotency_conflict' };
      const {
        revision,
        add = [],
        remove = [],
        clear,
      } = JSON.parse(body) as {
        revision: number;
        add?: string[];
        remove?: string[];
        clear?: true;
      };
      if (session.revision !== revision) return { status: 409, code: 'revision_conflict' };
      const ids = [...add, ...remove];
      if (
        (clear ? ids.length !== 0 : !ids.length) ||
        ids.length > 20 ||
        new Set(ids).size !== ids.length ||
        ids.some((id) => !seasonEpisodes.some((episode) => episode.id === id))
      )
        return { status: 400, code: 'invalid_request' };
      if (clear) marks.clear();
      for (const id of add) marks.add(id);
      for (const id of remove) marks.delete(id);
      session.revision++;
      markReceipts.set(key, { body, revision: session.revision });
      return { status: 200, revision: session.revision };
    },
  },
  { method: 'POST', path: /^\/v1\/progressSessions\/([^/:]+):(record|complete|abandon)$/, story: progressAnswer },
  {
    method: 'GET',
    path: /^\/v1\/realms\/([^/]+)$/,
    story: ({ match, recordings }) =>
      match?.[1] === animeRealm
        ? {
            status: 200,
            realm: {
              ...(recordings.realm?.realm as object),
              realmId: animeRealm,
              contextId: animeContext,
              title: 'Observatory night visitors',
            },
          }
        : undefined,
  },
];
