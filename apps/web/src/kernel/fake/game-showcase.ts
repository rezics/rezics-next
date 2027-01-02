import { artworkRoles, chooseArtwork, type ArtworkRole } from '@rezics/composition/display';
import { candidateFixture } from './subject-candidates';
import { statementFixture } from './catalogue-statements';
import { relationActions } from './catalogue-actions';
import { subjectReactionKinds } from '../../features/pages/reaction-page-admission';
import {
  PAGE_GLOBAL_CONTEXT,
  profileDigest,
  resolveCatalogueSubjectView,
  type PageContinuation,
  type PresentationProfile,
  type SubjectReviewQuery,
  type SubjectThreadSort,
  type View,
} from '@rezics/composition';
import profileJson from '@rezics/composition/profiles/platform.json';
import { fromMarkdown, fromPlainText } from '@rezics/document';
import gameGalleryMedia from '../fixtures/game-gallery-media.json';
import preferences from '../recorded/settings-preferences.json';
import type { SubjectPageData } from '../../features/pages/page-model';
import {
  game,
  gameSparse,
  gameAddon,
  gameId,
  gameDefinitions,
  gameDigest,
  gameGallery,
  gameCovers,
  gameSource,
  gameStorySubjects,
  gameSubjectMap,
  gameSubjectRead,
  gamePageSubjectRead,
  gameProfiles,
  gameSummary,
  gameReleaseCard,
  gameReleases,
  languageReleases,
  gamePlaytests,
  gameSynopsisDocument,
  gameSynopsisId,
  trailerDocuments,
  isGameShowcase,
} from '../fixtures/game-showcase';
import type { FakeRoute } from '../fake-modules';
import { createShowcaseSubjectPlan } from './showcase-subject-plan';
import { communityAuthor, communityCurrentEntry, communityThread, withShowcaseReviewReport } from './subject-community';
import { authoredHistory } from './thread-history';
import { prepareLinkedDiscussion } from './thread-reading-page';
import {
  bookFixtureReviewQuery,
  bookFixtureSort,
  workThreadReadPath,
  workThreadReadingPage,
  openingPostLocation,
  assignHarbourThemes,
  workReviewVisit,
  showcaseThreadPage,
  withBookReviewAuthor,
  ownReviewRoute,
} from './book-review-fixtures';
import { GLOBAL, QUESTION, ratingsFixtures, reviewQuestions } from './ratings';
import { storyAccountId } from './identities';
import collectionRecording from '../recorded/library-collection.json';

const profile = profileJson as PresentationProfile;
const showcasePlan = createShowcaseSubjectPlan(gameDefinitions, gameDigest);
const freshness = { consistency: 'eventual', target_seconds: 10, caught_up: true };
export type GameShowcaseState =
  | 'rich'
  | 'small-community'
  | 'invalid-channels'
  | 'sparse'
  | 'release-failure'
  | 'release-pages'
  | 'language-pages'
  | 'playtests'
  | 'package-failure'
  | 'prerequisite-withdrawn'
  | 'release-withheld'
  | 'review-failure'
  | 'theme-failure'
  | 'description-missing'
  | 'recommendation-failure'
  | 'gallery-failure'
  | 'gallery-correction'
  | 'covers';
let scenario: GameShowcaseState = 'rich';
let coverEditor: ReturnType<typeof statementFixture> | undefined;
const failures = new Set<string>();
const entries = new Map<string, { state: string; revision: number; audience: 'private' | 'public' }>();
let gameVisit: ReturnType<typeof workReviewVisit> | undefined;
const voteKey = (subject: string, question: string) => subject + '/' + question;
const votes = new Map<string, { units: number; revision: number; audience: 'public' | 'private' }>();
type SubjectReaction = (typeof subjectReactionKinds)[number];
const reactions = new Map<string, SubjectReaction>();
const reactionSummary = (id: string) => {
  const member = reactions.get(id);
  const counts = subjectReactionKinds.flatMap((kind) => {
    const count = (id === game.id && kind === 'like' ? 34 : 0) + Number(kind === member);
    return count ? [{ kind, count }] : [];
  });
  return { counts, watermark: null };
};
export function gameStoryEntry(id: string) {
  return entries.get(id);
}

export const gameEntryState = (index: number) =>
  gameDefinitions.libraryProfiles!['game.playing']!.entryStateSet!.states[index]!.id;

/** Called once per story entry; navigating tabs, destinations and history keeps the same viewer state. */
export function selectGameShowcase(state: GameShowcaseState = 'rich') {
  scenario = state;
  coverEditor = undefined;
  if (state === 'covers') {
    const read = gameSubjectRead(game.id);
    read.subject.statements = { ...read.subject.statements, 'schema:image': gameCovers };
    const base = candidateFixture('ready', 'en', 'schema:image', read);
    base.candidates.length = 0;
    base.candidate.statement.references = structuredClone(gameCovers[0]!.references);
    coverEditor = statementFixture('ready', 'en', 'schema:image', base);
  }
  failures.clear();
  entries.clear();
  votes.clear();
  gameVisit = undefined;
  reactions.clear();
  if (state !== 'sparse') {
    entries.set(game.id, { state: gameEntryState(1), audience: 'private', revision: 1 });
    votes.set(voteKey(game.id, reviewQuestions[1].id), { units: 13, audience: 'private', revision: 2 });
    votes.set(voteKey(game.id, QUESTION), { units: 17, audience: 'private', revision: 1 });
  }
}
let fixturePreferences: 'blur' | 'show' | undefined;

export function prepareGameShowcase(state: GameShowcaseState, suitability?: 'blur' | 'show') {
  selectGameShowcase(state);
  fixturePreferences = suitability;
  gameVisit = workReviewVisit(
    { id: game.id, label: gameSummary(game.id, 'en').label.value },
    newGameReviewId(),
    (revision) => gameId(990001 + revision),
    (question) => votes.get(voteKey(game.id, question)),
  );
  return () => {
    fixturePreferences = undefined;
    selectGameShowcase();
  };
}

const language = (request: Request) => request.headers.get('accept-language')?.split(',')[0]?.trim() ?? 'en';
export const gameReviewTitles = [
  'A place worth coming home to',
  'The sound of the harbour after dark',
  'I lost my evening to the ferry timetable',
  'The Switch release on a long train ride',
  'Playing in Japanese after the English version',
  'Tiny labels made the chart unusable',
  'Returning with The Last Ferry',
  'Small puzzles, generous storytelling',
  'A long walk back after a missed clue',
  'One save slot for the whole family',
  'The keeper’s log rewards a second visit',
  'A quiet game for two people on one sofa',
];
const reviewBodies = [
  'The harbour changes with every tide, but the people are what made me return. I liked the quiet routine of mending the lamp before setting out. The last crossing gives those small choices a satisfying shape.\n\nOn my first afternoon I rushed from the pier to the lighthouse. On my second I stayed in the boat shed and listened to the keeper trying to remember the words of a song. By evening I knew which ferry was coming in without looking at the map. The game lets you learn those things by hanging around, which made the town feel unusually familiar.\n\nThe route clues are occasionally too easy to miss. I would have appreciated a way to hear one early hint again, especially after leaving the game for a week. Still, I was glad to take the long way on the final crossing. The spare oil I had carried since the first morning finally came in handy, and the old lamp turned out to be a better ending than the one I had guessed.',
  'Ship bells, gulls and a piano heard through an open window: the sound design makes North Quay feel lived in. There is enough silence for the conversations to land. Play with headphones if you can.',
  'I missed the boat by a few steps. After two more walks along the same empty pier I put the game down. Let me sit on the bench and skip to the next crossing.',
  'Suspending the game between stops worked well. The map takes a moment to load on the game card, but I could finish a delivery before the next station.',
  'The ferryman sounds much more formal in Japanese. The notes in the log helped me follow his directions, although I missed a few jokes the second time.',
  'Even on my monitor I had to lean in to read the reef names. I could enlarge the dialogue but the chart stayed the same size. I stopped at the first navigation puzzle.',
  'I bought the winter story to see what happened to Tariq. The best part was recognising familiar windows from the water and guessing who was still awake.',
  'The environmental puzzles ask you to notice a place rather than search an inventory. A few early routes feel slow, but the map opens naturally as you learn who lives where. A thoughtful weekend adventure.',
  'The cliff path is lovely once. It gets old on the fourth trip to ask about the lens. A shortcut to the workshop would have saved half an hour.',
  'My daughter started her own story and overwrote mine. We both enjoyed the opening, but losing a week of progress means I won’t go back.',
  'I kept finding pencilled replies in the margins. By the end I was checking yesterday’s pages before I even opened the new entry.',
  'My partner read out the signals and I steered. We spent most of Sunday drawing a map on the back of an envelope.',
];
const discussionTitles = [
  'A spoiler-free guide to the low-water paths',
  'Which release includes The Last Ferry?',
  'Favourite music from North Quay?',
  'Controller or keyboard for the map?',
  'Language options in the Switch game card',
  'The lamp-room puzzle: hints before answers',
  'Our next community replay',
];
// Half-point buckets from 0 to 10. More players choose whole points.
const reviewHistogram = [21, 5, 10, 6, 19, 8, 25, 14, 38, 22, 45, 46, 92, 97, 187, 168, 620, 489, 811, 510, 1024];
const ratingCount = reviewHistogram.reduce((sum, count) => sum + count, 0);
const reviewScores = [18, 20, 6, 16, 15, 2, 19, 17, 10, 4, 20, 18];
// The long pagination example draws subsequent entries from the common higher scores.
const reviewIndex = (index: number) => (index < reviewScores.length ? index : [0, 7, 3, 11, 6, 1, 4, 10][index % 8]!);
const reviewUnits = (index: number) => reviewScores[reviewIndex(index)]!;
const reviewMean = reviewHistogram.reduce((sum, count, unit) => sum + count * unit, 0) / ratingCount;

export function gamePublicFigure(id: string) {
  const { figure } = ratingsFixtures[id === gameSparse.id ? 'subject-ratings-empty' : 'subject-ratings-global'].preview;
  return id === game.id ? { ...figure, count: ratingCount, mean: reviewMean / 2, score: reviewMean / 2 } : figure;
}

type GameThreadKind = 'review' | 'discussion';

function gameThreadBase(subjectId: string, kind: GameThreadKind) {
  return 1_000_000 + Number(subjectId.slice(-12)) * 50_000 + (kind === 'review' ? 0 : 25_000);
}

export const harbourShowcaseReviewId = gameId(gameThreadBase(game.id, 'review'));
export function newGameReviewId() {
  return gameId(gameThreadBase(game.id, 'review') + threadCount('review', game.id));
}

function threadCount(kind: GameThreadKind, subjectId: string) {
  const type = gameSubjectMap.get(subjectId)?.type;
  if (subjectId === gameId(930) && kind === 'discussion') return 1;
  if (!type || !['schema:VideoGame', 'wd:Q20631656', 'wd:Q209163'].includes(type) || subjectId === gameSparse.id)
    return 0;
  if (scenario === 'small-community' && subjectId === game.id && kind === 'review') return 4;
  return subjectId === game.id ? (kind === 'review' ? 128 : discussionTitles.length) : 1;
}

const trailerNode = { type: 'video', attrs: { id: gameId(2130), reference: { subjectId: gameId(930) } } };

export function trailerAppearance() {
  const { firstPost, title } = threadAt('discussion', game.id, false, 0);
  return {
    title: title ?? null,
    post: {
      threadId: firstPost.threadId,
      postId: firstPost.id,
      revisionId: firstPost.revisionId,
      nodeId: trailerNode.attrs.id,
    },
    reference: trailerNode.attrs.reference,
    documentKind: 'opening' as const,
    createdAt: firstPost.createdAt,
  };
}

function threadAt(
  kind: GameThreadKind,
  subjectId: string,
  member: boolean,
  index: number,
): ReturnType<typeof communityThread> {
  const item = gameSubjectMap.get(subjectId)!;
  const primary = subjectId === game.id;
  const trailer = subjectId === gameId(930) && kind === 'discussion';
  const title = trailer
    ? 'Did anyone spot the second light?'
    : primary
      ? kind === 'review'
        ? (gameReviewTitles[index] ?? `${gameReviewTitles[reviewIndex(index)]} · Player ${index + 1}`)
        : discussionTitles[index]!
      : kind === 'review'
        ? subjectId === gameAddon.id
          ? 'The night shift suits Tariq'
          : `Playing ${item.labels.en}`
        : `Questions about ${item.labels.en}`;
  const identity = gameThreadBase(subjectId, kind);
  const base = communityThread(kind, false, { id: subjectId, label: item.labels.en! });
  const id = gameId(identity + index);
  const row: ReturnType<typeof communityThread> = {
    ...base,
    id,
    title,
    licence: 'CC0-1.0',
    firstPost: {
      id: gameId(identity + 10000 + index),
      threadId: id,
      route: 1,
      authorId: communityAuthor.id,
      boardId: base.boardId,
      parentId: null,
      subjectIds: [subjectId],
      visibility: 'published',
      securityRevision: '1',
      createdAt: base.createdAt,
      revisedAt: null,
      mediaIds: [],
      revisionId: gameId(identity + 20000 + index),
      licence: 'CC0-1.0',
      body: fromPlainText(
        kind === 'review'
          ? primary
            ? reviewBodies[reviewIndex(index)]!
            : subjectId === gameAddon.id
              ? 'I kept the ferry at the last stop a little longer each night to hear Tariq talk to the deckhand. I wish the winter route had one more crossing.'
              : `I played ${item.labels.en} with headphones. I could tell which pier I was approaching by the sound of the rigging before I saw a light through the fog.`
          : trailer
            ? 'At 0:37 a light flashes across the bay. Is it the ferry or the signal tower?'
            : `${title} Please name your exact release and language when comparing versions. Keep story spoilers marked so new players can join the conversation.`,
        'blocks',
      ),
      sha256: 'a'.repeat(64),
      availability: 'available',
      voteCitation:
        kind === 'review' && subjectId !== gameAddon.id
          ? { questionId: QUESTION, units: reviewUnits(index), revision: 1 }
          : null,
    },
    reactions: { like: 12 + index, insightful: 3 + index },
    viewerReaction: member ? 'like' : null,
  };
  if (primary && kind === 'discussion' && index === 0) {
    const body = fromPlainText(
      'Watch the waterline as the keeper crosses the sea wall. When the tide is low you can walk around the foot of the cliff to the next station.',
      'blocks',
      () => gameId(2131),
    );
    row.firstPost.body = { ...body, doc: { ...body.doc, content: [...body.doc.content!, trailerNode] } };
  }
  if (kind === 'discussion' && subjectId === gameReleases[0]!.id) {
    const review = threadAt('review', subjectId, false, 0).firstPost;
    const site = globalThis.location?.origin ?? 'https://rezics.com';
    return {
      ...row,
      title: 'Windows 版遊玩心得',
      firstPost: {
        ...row.firstPost,
        body: fromMarkdown(
          `十月的[這篇評論](${site}/zh-Hant/posts/${review.id}/revisions/${review.revisionId})談的是 Windows 數位版。玩家喜歡在港邊靜靜探索，也提到沿途變化的環境音效。`,
        ),
      },
    };
  }
  if (!primary || kind !== 'review') return row;
  const authored = withBookReviewAuthor(row, index + 2);
  const presented = index === 0 ? withShowcaseReviewReport(authored, member) : authored;
  assignHarbourThemes(presented, reviewIndex(index));
  return presented;
}
const collectionMembers = [game.id, gameId(71), gameId(72)];
function collections() {
  return [
    'Places to return to',
    'Quiet adventures for a rainy weekend',
    'Games that listen',
    'The North Quay shelf',
  ].map((title, index) => ({
    ...collectionRecording.collection,
    id: gameId(800 + index),
    title,
    description: 'A synthetic community selection of narrative games, with notes about languages and releases.',
    memberCount: collectionMembers.length,
    cover: gameSummary(game.id).cover,
    coverSource: 'member',
    presentationKind: 'schema:VideoGame',
    presentationKindSource: 'owner',
  }));
}
const subjectCollections = (id: string) => (collectionMembers.includes(id) ? collections() : []);
function relationRows(id: string, property: string, inverse: boolean, locale: string) {
  const directory =
    scenario === 'language-pages' && id === game.id && property === 'schema:exampleOfWork'
      ? languageReleases
      : scenario === 'playtests'
        ? [...gameStorySubjects, ...gamePlaytests]
        : gameStorySubjects;
  return (inverse ? directory : [gameSubjectMap.get(id)!]).flatMap((owner) =>
    (owner.statements[property] ?? []).flatMap((assertion) => {
      if (assertion.value.type !== 'value' || typeof assertion.value.content !== 'string') return [];
      if (inverse && assertion.value.content !== id) return [];
      const target = inverse ? owner.id : assertion.value.content;
      if (!isGameShowcase(target)) return [];
      const summary = gameSummary(target, locale);
      return [
        {
          subject: target,
          target,
          external: null,
          property,
          label: summary.label.value,
          type: summary.type,
          summary,
          statement: assertion,
          assertion,
          related: gameSubjectRead(owner.id, locale).related,
        },
      ];
    }),
  );
}
function windowOf<T>(rows: T[], limit: number, node: string, cursor?: string) {
  const offset = cursor ? Number(cursor.split(':').at(-1)) : 0;
  const page = rows.slice(offset, offset + limit);
  return {
    rows: page,
    count: { value: rows.length, exact: true },
    next: offset + page.length < rows.length ? `game:${node}:${offset + page.length}` : null,
  };
}
function threadWindow(
  kind: GameThreadKind,
  id: string,
  member: boolean,
  limit: number,
  node: string,
  cursor: string | undefined,
  place: string,
  reviewQuery?: SubjectReviewQuery,
  includeTotal = true,
  sort?: SubjectThreadSort,
) {
  const added = kind === 'review' && id === game.id ? gameVisit?.thread : undefined;
  const item = gameSubjectMap.get(id)!;
  const subject = { id, label: item.labels.en! };
  const page = showcaseThreadPage({
    subject,
    kind,
    place,
    member,
    limit,
    cursor,
    prefix: `game:${node}`,
    population: {
      length: threadCount(kind, id) + Number(!!added),
      at: (index) => {
        if (added && index === 0) return added;
        return threadAt(kind, id, member, added ? index - 1 : index);
      },
    },
    reviewQuery,
    sort,
    includeTotal,
  });
  if (kind === 'discussion' && item.type === 'rezics:VideoWork' && place === GLOBAL)
    return { ...page, entry: communityCurrentEntry(kind, subject, place, member ? 'allowed' : 'sign-in') };
  return page;
}

export function gameRelationPage(
  id: string,
  property: string,
  inverse: boolean,
  locale: string,
  limit: number,
  cursor?: string,
  type?: string,
) {
  const releasePage = inverse && property === 'schema:exampleOfWork';
  const paged = releasePage && scenario === 'release-pages';
  const sparse = `game:${property}:sparse:4`;
  const trailerGallery =
    !inverse && property === 'rezics:galleryVideo' && id === game.id && scenario === 'recommendation-failure';
  const size = paged || trailerGallery ? (cursor === sparse ? 0 : Math.min(2, limit)) : limit;
  const rows = relationRows(id, property, inverse, locale);
  const page = windowOf(type ? rows.filter((row) => row.type === type) : rows, size, property, cursor);
  // An empty intermediate page still has a next token and supplies no release facts.
  if (paged && cursor !== sparse && page.next === `game:${property}:4`) page.next = sparse;
  return {
    [inverse ? 'links' : 'relations']: page.rows.map((row) =>
      inverse ? { ...row, statement: row.statement.id } : row,
    ),
    count: page.count,
    next: page.next,
    freshness,
    ...(releasePage
      ? {
          workReleaseCards: {
            state: 'available',
            cards: page.rows.map((row) => {
              const card = gameReleaseCard(row.subject, locale, row.statement.id);
              if (scenario === 'release-withheld' && row.subject === gameReleases[4]!.id)
                card.fields['schema:publisher'] = { state: 'withheld' };
              return card;
            }),
          },
        }
      : {}),
  };
}
type Options = {
  locale?: string;
  member?: boolean;
  continuation?: PageContinuation;
  stream?: string;
  failReleases?: boolean;
  failReviews?: boolean;
  sort?: SubjectThreadSort;
  reviewQuery?: SubjectReviewQuery;
};
/** The released application template owns every tab and read; the showcase only supplies native-shaped results. */
export function gameShowcasePage(id = game.id, view: View = 'overview', options: Options = {}): SubjectPageData {
  const locale = options.locale ?? 'en';
  const item = gameSubjectMap.get(id)!;
  const { resolved, views } = resolveCatalogueSubjectView(profile, gameDefinitions, item.type, view)!;
  const context = { id: PAGE_GLOBAL_CONTEXT, population: { kind: 'global' as const } };
  const { document, plan, directions, streams, selected } = showcasePlan(
    item,
    view,
    resolved.document,
    {
      subject: id,
      context,
      ...(options.sort ? { sort: options.sort } : {}),
      ...(options.reviewQuery ? { reviewQuery: options.reviewQuery } : {}),
      ...(options.continuation ? { continuation: options.continuation } : {}),
    },
    options.stream,
  );
  const reads: SubjectPageData['reads'] = {};
  for (const [key, read] of Object.entries(plan.reads)) {
    const node = Object.keys(plan.nodes).find((name) => plan.nodes[name] === key)!;
    if (read.kind === 'subject') {
      const missing = scenario === 'description-missing' && id === game.id;
      const body = missing ? gameSubjectRead(id, locale) : gamePageSubjectRead(id, locale);
      if (missing) body.subject.descriptions = {};
      if (scenario === 'invalid-channels' && id === game.id) {
        const statements = { ...body.subject.statements };
        for (const property of ['rezics:gamePlayUrl', 'rezics:gameStoreUrl']) {
          statements[property] = (statements[property] ?? []).map((row) => ({
            ...row,
            value: { type: 'value', content: 'not a destination' },
          }));
        }
        body.subject = { ...body.subject, statements };
      }
      reads[key] = { status: 200, body };
    } else if (selected && selected !== key) {
      reads[key] = { status: 204, body: null };
    } else if (
      (options.failReleases && read.kind === 'links' && read.property === 'schema:exampleOfWork') ||
      (options.failReviews && read.kind === 'subjectThreads' && read.threadKind === 'review')
    ) {
      reads[key] = { status: 503, body: { code: 'dependency_unavailable' } };
    } else if (read.kind === 'links' || read.kind === 'relations') {
      reads[key] = {
        status: 200,
        body: gameRelationPage(id, read.property, read.kind === 'links', locale, read.limit, read.cursor),
      };
    } else if (read.kind === 'subjectThreads') {
      reads[key] = {
        status: 200,
        body: threadWindow(
          read.threadKind,
          id,
          options.member ?? false,
          read.limit,
          node,
          read.cursor,
          read.place,
          read.reviewQuery,
          true,
          read.sort,
        ),
      };
    } else if (read.kind === 'reactions') {
      reads[key] = { status: 200, body: reactionSummary(id) };
    } else if (read.kind === 'collections') {
      const page = windowOf(subjectCollections(id), read.limit, node);
      reads[key] = { status: 200, body: { collections: page.rows, count: page.count, next: page.next } };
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
    reads,
    catalogue: { state: 'released', type: item.type, digest: gameDigest, definitions: gameDefinitions, directions },
    ...(options.continuation ? { continuation: options.continuation } : {}),
  };
}
const pageAnswer: NonNullable<FakeRoute['story']> = async ({ request }) => {
  const input = (await request.json()) as {
    target: { subject?: string; view?: View; sort?: SubjectThreadSort; reviewQuery?: SubjectReviewQuery };
    languages?: string[];
    continuation?: PageContinuation;
    stream?: string;
  };
  if (!isGameShowcase(input.target.subject)) return;
  const failReleases = scenario === 'release-failure' && !failures.has('releases');
  const failReviews =
    (scenario === 'review-failure' && !failures.has('reviews')) ||
    (scenario === 'theme-failure' && !!input.target.reviewQuery?.reviewTagId);
  const page = gameShowcasePage(input.target.subject, input.target.view, {
    locale: input.languages?.[0] ?? language(request),
    member: request.headers.has('authorization'),
    ...(input.continuation ? { continuation: input.continuation } : {}),
    ...(input.stream ? { stream: input.stream } : {}),
    ...(input.target.sort ? { sort: input.target.sort } : {}),
    ...(input.target.reviewQuery ? { reviewQuery: input.target.reviewQuery } : {}),
    failReleases,
    failReviews,
  });
  if (failReleases) failures.add('releases');
  if (failReviews) failures.add('reviews');
  return { status: 200, ...page };
};
const entry = (id: string, locale: string) => ({
  subjectId: id,
  ...entries.get(id)!,
  subject: gameSummary(id, locale),
  createdAt: '2026-10-20T12:00:00.000Z',
  updatedAt: '2026-11-10T12:00:00.000Z',
});
const libraryAnswer: NonNullable<FakeRoute['story']> = async ({ request, match }) => {
  const id = match?.[1];
  if (!isGameShowcase(id)) return;
  if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
  if (request.method === 'GET')
    return entries.has(id)
      ? { status: 200, libraryEntry: entry(id, language(request)) }
      : { status: 404, code: 'not_found' };
  const revision = (entries.get(id)?.revision ?? 0) + 1;
  if (request.method === 'PUT') {
    const { state, audience } = (await request.json()) as { state: string; audience?: 'private' | 'public' };
    entries.set(id, { state, revision, audience: audience ?? entries.get(id)?.audience ?? 'private' });
    return { status: 200, libraryEntry: entry(id, language(request)) };
  }
  entries.delete(id);
  return {
    status: 204,
    headers: { 'Library-Entry-Deletion-Id': gameId(99), 'Library-Entry-Deletion-Revision': String(revision) },
  };
};
const voteAnswer: NonNullable<FakeRoute['story']> = async ({ request, match }) => {
  const id = match?.[1];
  if (!isGameShowcase(id)) return;
  if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
  const key = voteKey(id, match![2]!);
  if (request.method === 'PUT') {
    const { units, audience } = (await request.json()) as { units: number; audience?: 'public' | 'private' };
    votes.set(key, {
      units,
      audience: audience ?? votes.get(key)?.audience ?? 'private',
      revision: (votes.get(key)?.revision ?? 0) + 1,
    });
  } else if (request.method === 'DELETE') {
    votes.delete(key);
    return { status: 204 };
  }
  return votes.has(key)
    ? { status: 200, ...votes.get(key)!, at: '2026-11-10T12:00:00.000Z' }
    : { status: 404, code: 'not_found' };
};
// This release has Reviews and no catalogue introduction property.
const releaseId = gameReleases[0]!.id;
const releaseDiscussion = threadAt('discussion', releaseId, false, 0);
const releasePost = releaseDiscussion.firstPost;
const releaseReview = threadAt('review', releaseId, false, 0).firstPost;

function galleryPresentation(title: string) {
  return {
    width: 960,
    height: 540,
    variants: [
      { format: 'webp' as const, width: 320, height: 180 },
      { format: 'webp' as const, width: 960, height: 540 },
    ],
    placeholder: null,
    focalPoint: null,
    credit: {
      rightsHolder: 'REZICS Harbour Lights fixture',
      license: 'CC0-1.0',
      obligations: [],
      via: { name: title, url: gameSource },
    },
  };
}

// Exercise the ordinary proposal, acceptance and selection transport. A proposal alone never changes the board.
const editArtwork: NonNullable<FakeRoute['story']> = async ({ request }) => {
  if (!gameVisit || !coverEditor) return;
  const proposing = request.method === 'POST' && new URL(request.url).pathname.endsWith('/candidates');
  if (proposing) {
    coverEditor.candidate.id = gameId(33800 + coverEditor.candidates.length);
    coverEditor.candidate.statement.id = coverEditor.candidate.id;
  }
  const response = await coverEditor.fetcher(request);
  const body = await response.json();
  if (proposing && response.ok && body.candidate === coverEditor.candidate.id)
    coverEditor.candidates.unshift(structuredClone(coverEditor.candidate));
  return { status: response.status, ...body };
};

function selectedArtwork(locale: string) {
  const jacket = gameSummary(gameReleases[0]!.id, locale).cover!;
  const title = gameSummary(game.id, locale).cover!;
  const sources = [
    jacket,
    title,
    ...gameGallery.map(({ id, title }) => ({
      media: id,
      ...galleryPresentation(title),
      placeholder: { thumbhash: '', color: '#173e4c' },
    })),
  ];
  const current = coverEditor?.publicRead.subject.statements['schema:image'] ?? [];
  return current.flatMap((statement) => {
    const media = statement.value.type === 'value' ? statement.value.content : undefined;
    const file = sources.find((file) => file.media === media);
    if (!file || statement.rank === 'deprecated') return [];
    function qualifier(key: string) {
      const part = statement.qualifiers.find((part) => part.property.id === 'rezics:' + key);
      return part?.value.type === 'value' && typeof part.value.content === 'string' ? part.value.content : undefined;
    }
    const role: ArtworkRole = artworkRoles.find((role) => role === qualifier('imageRole')) ?? 'cover';
    const frame = qualifier('imageAspectRatio')?.split(':').map(Number);
    const zoom = Number(qualifier('imageZoom') ?? 100);
    return [
      {
        role,
        cover: {
          ...file,
          statement: statement.id,
          ...(frame && { aspectRatio: frame[0]! / frame[1]! }),
          ...(zoom > 100 && { zoom }),
          focalPoint: {
            x: Number(qualifier('imageFocusX') ?? 50) / 100,
            y: Number(qualifier('imageFocusY') ?? 50) / 100,
          },
        },
      },
    ];
  });
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/knowledgeDocuments$/,
    story: ({ request, match }) => {
      const query = new URL(request.url).searchParams;
      if (!gameVisit || gameSubjectMap.get(match?.[1] ?? '')?.type !== 'rezics:VideoWork') return;
      if (query.size !== 1 || query.get('limit') !== '20') return;
      return {
        status: 200,
        state: 'ready',
        documents: [],
        next: null,
        headers: { 'cache-control': 'private, no-store' },
      };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/accounts\/([^/]+)\/knowledge\/notebooks$/,
    story: ({ request, match }) => {
      const query = new URL(request.url).searchParams;
      if (!gameVisit || gameSubjectMap.get(query.get('subjectId') ?? '')?.type !== 'rezics:VideoWork') return;
      if (match?.[1] !== storyAccountId() || !request.headers.has('authorization')) return;
      if (query.size !== 2 || query.get('limit') !== '20') return;
      return { status: 200, notebooks: [], next: null, headers: { 'cache-control': 'private, no-store' } };
    },
  },
  { method: 'GET', path: '/v1/subjects/' + game.id + '/candidates', story: editArtwork },
  {
    method: 'POST',
    path: new RegExp('^/v1/subjects/' + game.id + '(?:/candidates(?:/[^/]+:(?:accept|reject))?|:adopt)$'),
    story: editArtwork,
  },
  ownReviewRoute((id) => {
    if (!gameVisit || !gameSubjectMap.has(id)) return;
    if (id === game.id) return gameVisit.thread ? [gameVisit.thread] : [];
    return threadCount('review', id) ? [threadAt('review', id, true, 0)] : [];
  }),
  {
    method: 'POST',
    path: '/v1/viewerActions',
    story: async ({ request }) => {
      if (!fixturePreferences || !request.headers.has('authorization')) return;
      const body = (await request.json()) as { resources?: { type: string; id: string }[] };
      if (!body.resources?.some((item) => item.type === 'semantic.subject' && item.id === game.id)) return;
      const response = relationActions(request, body, [game.id], true);
      const data = await response.json();
      if (coverEditor) {
        for (const item of data.resources)
          if (item.type === 'semantic.context' && item.viewerActions) {
            item.viewerActions.push(
              { action: 'context:accept', operations: ['subject.accept_candidate', 'subject.reject_candidate'] },
              { action: 'context:adopt', operations: ['subject.adopt'] },
            );
          }
      }
      return { status: response.status, ...data };
    },
  },
  {
    method: 'GET',
    path: '/v1/subjects/previews',
    story: ({ request }) => {
      const query = new URL(request.url).searchParams;
      if (!gameVisit) return;
      const ids = query.get('ids')?.split(',');
      const selected = query.get('artworkStatement');
      if (!ids?.length || !ids.every(isGameShowcase)) return;
      if (ids.length !== 1 || ids[0] !== game.id) {
        if (selected) return;
        return {
          status: 200,
          previews: ids.map((original) => ({
            original,
            summary: gameSummary(original, language(request)),
            artwork: [],
            typeLabel: '',
          })),
        };
      }
      if (selected && scenario === 'gallery-correction' && !failures.has('preview')) {
        failures.add('preview');
        return { status: 503, code: 'dependency_unavailable' };
      }
      const summary = gameSummary(game.id, language(request));
      const statements = gameSubjectMap.get(game.id)!.statements['rezics:galleryImage']!;
      const exact = statements.findIndex((item) => item.id === selected);
      const images = gameGallery.map(({ id, title }, index) => ({
        role: 'gallery',
        cover: {
          media: id,
          statement: statements[index]!.id,
          ...galleryPresentation(title),
          placeholder: { thumbhash: '', color: '#173e4c' },
        },
      }));
      if (coverEditor) {
        const artwork = selectedArtwork(language(request));
        const cover = chooseArtwork(artwork, 'cover', 5 / 7)?.cover ?? null;
        return {
          status: 200,
          previews: [
            {
              original: game.id,
              summary: { ...summary, cover },
              artwork: [...artwork, ...images.slice(0, 4)],
              typeLabel: '',
            },
          ],
        };
      }
      // A correction reserves one of the seven slots for its current artwork.
      const artwork = [
        ...(exact < 0 ? [] : [images[exact]]),
        { role: 'cover', cover: { ...summary.cover, statement: gameCovers[0]!.id } },
        ...images.slice(0, selected ? 5 : 6).filter((_, index) => index !== exact),
      ];
      return { status: 200, previews: [{ original: game.id, summary, artwork, typeLabel: '' }] };
    },
  },
  { method: 'GET', path: '/v1/subjects:suggest', story: ({ request }) => gameVisit?.suggest(request) },
  {
    method: 'POST',
    path: `/v1/posts/${gameId(990001)}/revisions`,
    story: ({ request }) => gameVisit?.revise(request),
  },
  { method: 'POST', path: '/v1/threads', story: ({ request }) => gameVisit?.create(request) },
  {
    method: 'GET',
    path: '/v1/rating-questions',
    story: ({ request }) =>
      gameVisit && !new URL(request.url).searchParams.has('realm')
        ? { status: 200, ratingQuestions: reviewQuestions.slice(0, 2), next: null }
        : undefined,
  },
  {
    method: 'GET',
    path: `/v1/publication-places/${PAGE_GLOBAL_CONTEXT}/review-summaries/${releaseId}`,
    story: () => ({
      status: 200,
      placeId: PAGE_GLOBAL_CONTEXT,
      subjectId: releaseId,
      article: { postId: releasePost.id, revisionId: releasePost.revisionId },
    }),
  },
  ...[releasePost, releaseReview].map((post): FakeRoute => ({
    method: 'GET',
    path: `/v1/posts/${post.id}/revisions/${post.revisionId}`,
    story: () => ({ status: 200, post }),
  })),
  {
    method: 'GET',
    path: `/v1/posts/${releasePost.id}/revisions`,
    story: ({ request }) => {
      const { id, title, authorId, boardId, subjectIds, createdAt } = releaseDiscussion;
      return {
        status: 200,
        ...authoredHistory(
          request,
          { id, kind: 'discussion', title, authorId, boardId, subjectIds, createdAt, placeId: PAGE_GLOBAL_CONTEXT },
          { kind: 'global', id: PAGE_GLOBAL_CONTEXT },
          releasePost,
          [releasePost],
          [
            {
              id: authorId,
              state: 'available',
              displayName: communityAuthor.displayName,
              handle: communityAuthor.handle,
              avatar: null,
            },
          ],
        ),
      };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/graph$/,
    story: ({ request, match }) => {
      const id = match?.[1];
      if (!isGameShowcase(id)) return;
      const query = new URL(request.url).searchParams;
      const property = 'rezics:requires';
      if (
        query.getAll('property').join() !== property ||
        query.get('direction') !== 'out' ||
        query.get('depth') !== '2'
      )
        return;
      const locale = language(request);
      const targets = (from: string) =>
        relationRows(from, property, false, locale).map(({ target, assertion }) => ({
          from,
          to: target,
          property,
          statement: assertion.id,
        }));
      const first = targets(id);
      const edges = [...first, ...first.flatMap(({ to }) => targets(to))];
      const nodes = [...new Set([id, ...edges.map(({ to }) => to)])].map((id) => {
        const summary = gameSummary(id, locale);
        return { id, type: summary.type, label: summary.label.value, summary };
      });
      return { status: 200, nodes, edges, truncated: [] };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/reactions$/,
    story: ({ match }) => {
      const id = match?.[1];
      if (isGameShowcase(id)) return { status: 200, ...reactionSummary(id) };
    },
  },
  ...(['GET', 'PUT', 'DELETE'] as const).map((method): FakeRoute => ({
    method,
    path: /^\/v1\/subjects\/([^/]+)\/reaction$/,
    story: async ({ request, match }) => {
      const id = match?.[1];
      if (!isGameShowcase(id)) return;
      if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
      if (method === 'GET') return { status: 200, kind: reactions.get(id) ?? null };
      if (method === 'DELETE') {
        reactions.delete(id);
      } else {
        const { kind } = (await request.json()) as { kind?: SubjectReaction };
        if (!kind || !subjectReactionKinds.includes(kind)) return { status: 400, code: 'invalid_reaction' };
        reactions.set(id, kind);
      }
      return { status: 204 };
    },
  })),
  {
    method: 'GET',
    path: /^\/v1\/accounts\/([^/]+)\/preferences$/,
    story: ({ match }) =>
      !fixturePreferences || match?.[1] !== storyAccountId()
        ? undefined
        : {
            ...preferences,
            status: 200,
            spoilerLevel: 0,
            suitability: fixturePreferences,
            reading: { ...preferences.reading, effective: { spoilerLevel: 0, suitability: fixturePreferences } },
          },
  },

  {
    method: 'POST',
    path: '/v1/media/presentations',
    story: async ({ request }) => {
      const input: { ids?: string[] } = await request.json();
      if (!input.ids?.length || input.ids.some((id) => !gameGallery.some((entry) => entry.id === id))) return;
      if (scenario === 'gallery-failure' && !failures.has('gallery')) {
        failures.add('gallery');
        return { status: 503, code: 'dependency_unavailable' };
      }
      return {
        status: 200,
        images: input.ids.map((id) => {
          const index = gameGallery.findIndex((entry) => entry.id === id);
          return {
            id,
            containerId: game.id,
            digest: gameGalleryMedia[index]!.digest,
            ...galleryPresentation(gameGallery[index]!.title),
          };
        }),
      };
    },
  },
  { method: 'POST', path: '/v1/pages:read', story: pageAnswer },
  {
    method: 'GET',
    path: /^\/v1\/documents\/([^/]+)$/,
    story: ({ match }) => {
      const id = match![1]!;
      const document =
        id === gameSynopsisId ? gameSynopsisDocument() : (trailerDocuments.get(id) ?? gameProfiles.documents.get(id));
      if (document) return { status: 200, document };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)$/,
    story: ({ request, match }) => {
      const id = match?.[1];
      if (!isGameShowcase(id)) return;
      const query = new URL(request.url).searchParams;
      const read = gameSubjectRead(
        id,
        query.get('language') ?? language(request),
        query.get('context') ?? PAGE_GLOBAL_CONTEXT,
      );
      if (scenario === 'prerequisite-withdrawn' && id === gameId(546)) {
        // The old label is still present, but the related record now redirects to a namesake.
        read.related[gameId(547)] = { ...read.related[gameId(547)]!, redirect: gameId(549) };
      }
      const documents = query.get('includeDocuments') === 'true' && gameProfiles.bySubject.get(id);
      if (documents) read.documents = documents;
      if (coverEditor && id === game.id) {
        read.subject.statements = {
          ...read.subject.statements,
          'schema:image': coverEditor.publicRead.subject.statements['schema:image'] ?? [],
        };
        if (read.summary)
          read.summary.cover = chooseArtwork(selectedArtwork(language(request)), 'cover', 5 / 7)?.cover ?? null;
      }
      return { status: 200, ...read };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/(links|relations)$/,
    story: ({ request, match }) => {
      const id = match?.[1];
      if (!isGameShowcase(id)) return;
      const query = new URL(request.url).searchParams;
      if (
        scenario === 'recommendation-failure' &&
        match![2] === 'relations' &&
        id === game.id &&
        query.get('property') === 'rezics:galleryVideo' &&
        !failures.has('recommendations')
      ) {
        failures.add('recommendations');
        return { status: 503, code: 'dependency_unavailable' };
      }
      if (
        scenario === 'package-failure' &&
        match![2] === 'links' &&
        query.get('property') === 'rezics:requires' &&
        query.has('cursor') &&
        !failures.has('packages')
      ) {
        failures.add('packages');
        return { status: 503, code: 'dependency_unavailable' };
      }
      if (
        scenario === 'release-failure' &&
        match![2] === 'links' &&
        query.get('property') === 'schema:exampleOfWork' &&
        !failures.has('releases')
      ) {
        failures.add('releases');
        return { status: 503, code: 'dependency_unavailable' };
      }
      return {
        status: 200,
        ...gameRelationPage(
          id,
          query.get('property')!,
          match![2] === 'links',
          language(request),
          Number(query.get('limit') ?? 12),
          query.get('cursor') ?? undefined,
          query.get('type') ?? undefined,
        ),
      };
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
    path: /^\/v1\/subjects\/([^/]+)\/figure$/,
    story: ({ match }) => {
      const id = match?.[1];
      if (!isGameShowcase(id)) return;
      return { status: 200, figure: gamePublicFigure(id) };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/ratings$/,
    story: ({ request, match }) => {
      const id = match?.[1];
      if (!isGameShowcase(id)) return;
      const figure =
        ratingsFixtures[id === gameSparse.id ? 'subject-ratings-empty' : 'subject-ratings-global'].aggregate;
      const populations = new URL(request.url).searchParams.getAll('population');
      return {
        status: 200,
        ...figure,
        subject: id,
        figures: (populations.length ? populations : [GLOBAL]).map((population) =>
          id === game.id && population === GLOBAL
            ? {
                population,
                count: ratingCount,
                mean: reviewMean,
                histogram: reviewHistogram,
                freshness: { asOf: null, updating: false },
              }
            : (figure.figures.find((row) => row.population === population) ?? {
                population,
                count: 0,
                freshness: { asOf: null, updating: false },
              }),
        ),
      };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/source-statistics$/,
    story: ({ match }) => (isGameShowcase(match?.[1]) ? { status: 200, __responseBody: [] } : undefined),
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/threads$/,
    story: ({ request, match }) => {
      const id = match?.[1];
      if (!isGameShowcase(id)) return;
      const query = new URL(request.url).searchParams;
      if (query.has('comments')) return;
      const kind = query.get('kind') as 'review' | 'discussion';
      if (kind === 'review' && scenario === 'review-failure' && !failures.has('reviews')) {
        failures.add('reviews');
        return { status: 503, code: 'dependency_unavailable' };
      }
      if (kind !== 'review' && kind !== 'discussion') return;
      const place = query.get('place') ?? GLOBAL;
      const page = threadWindow(
        kind,
        id,
        request.headers.has('authorization'),
        Number(query.get('limit') ?? 6),
        kind,
        query.get('cursor') ?? undefined,
        place,
        bookFixtureReviewQuery(kind, query),
        query.get('reviewTotal') === '1',
        bookFixtureSort(query),
      );
      return { status: 200, ...page };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/collections$/,
    story: ({ request, match }) => {
      const id = match?.[1];
      if (!isGameShowcase(id)) return;
      const page = windowOf(
        subjectCollections(id),
        6,
        'lists',
        new URL(request.url).searchParams.get('cursor') ?? undefined,
      );
      return { status: 200, collections: page.rows, count: page.count, next: page.next };
    },
  },
  {
    method: 'GET',
    path: workThreadReadPath,
    story: ({ request, match }) => {
      const member = request.headers.has('authorization');
      const address = match?.[1];
      const ordinal = Number(address?.slice(-12)) - 1000000;
      const owner = gameId(Math.floor(ordinal / 50000));
      const kind = ordinal % 50000 < 25000 ? 'review' : 'discussion';
      const index = ordinal % 25000;
      const published = gameVisit?.thread?.id === address ? gameVisit?.thread : undefined;
      if (!published && (ordinal < 0 || index >= threadCount(kind, owner) || gameId(ordinal + 1000000) !== address))
        return;
      const thread = published ?? threadAt(kind, owner, member, index);
      if (match?.[3]) return openingPostLocation(thread, match[3]);
      if (match?.[2] === '/posts') return { status: 200, posts: [thread.firstPost], next: null };
      if (!match?.[2]) return { status: 200, thread };
      const page = workThreadReadingPage(thread, gameSummary(thread.subjectIds[0]!, language(request)));
      if (member) {
        if (gameVisit && published?.authorId === storyAccountId() && page.reviewContext) {
          page.reviewContext.themes = gameVisit.themes(language(request));
          prepareLinkedDiscussion(request, page);
        }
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
      const collection = collections().find((row) => row.id === match?.[1]);
      if (!collection) return;
      if (!match?.[2]) return { status: 200, collection };
      return {
        status: 200,
        members: collectionMembers.map((id, index) => ({
          id: gameId(900 + index),
          target: { family: 'subject', id: id },
          subjectId: id,
          note:
            index === 0
              ? 'Begin at the lighthouse; choose your exact platform release.'
              : 'Another story in the North Quay setting.',
          addedAt: '2026-11-01T00:00:00.000Z',
          subject: gameSummary(id),
        })),
        next: null,
      };
    },
  },
];
