import { editionDiscussion, editionDiscussionRow, hasEditionDiscussion } from './book-reply-evidence';
import { atlasAboutBody, atlasAboutChinese } from '../fixtures/atlas-about';
import {
  PAGE_GLOBAL_CONTEXT,
  publicRelatedWorkStatement,
  rankRelatedWorks,
  relatedWorkProperties,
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
import { authoredHistory } from './thread-history';
import { authoredReadingPage } from './thread-reading-page';
import { fromMarkdown, fromPlainText } from '@rezics/document';
import { literaryReaderType } from '../../features/catalogue/literary-reader/model';
import { comparisonProperties, editionProperty } from '../../features/catalogue/work-release-cards';
import type { SubjectPageData } from '../../features/pages/subject';
import type { CurrentEntry, EntryStateChange } from '../../library/entry-state-history/contract';
import {
  atlasCovers,
  ferryman,
  ferrymanIntroduction,
  ferryImage,
  atlasIntroduction,
  atlasIntroductionChinese,
  atlasEditorial,
  atlasBiographyDocument,
  atlasBiographyDocumentId,
  atlasHistoryDocument,
  atlasHistoryDocumentId,
  book,
  bookAuthor,
  bookContext,
  bookEditions,
  atlasEditions,
  bookId,
  bookLong,
  bookRealm,
  numberedClub,
  bookGroupIndex,
  bookShowcaseDefinitions,
  bookSparse,
  bookShort,
  bookSubjectMap,
  bookStatement,
  seriesVolumes,
  bookSubjects,
  bookSubjectRead,
  bookPageSubjectRead,
  bookSynopsisDocument,
  bookSummary,
  editionSpecs,
  isBookShowcase,
} from '../fixtures/book-showcase';
import { authorAvatar, authorBanner, profileArtwork } from '../fixtures/profile-artwork';
import { atlasAuthorFollowerCount, atlasRelatedBooks } from '../fixtures/book-overview-atlas';
import type { FakeRoute } from '../fake-modules';
import { createShowcaseSubjectPlan } from './showcase-subject-plan';
import { bookPersonalQuestions, bookPersonalQuestionRoutes } from './book-personal-questions';
import { bookFollowRoutes } from './book-follows';
import {
  communityCurrentEntry,
  communityFeedRecording,
  communityThread,
  communityThreadPage,
  withShowcaseReviewReport,
} from './subject-community';
import {
  assignAtlasThemes,
  bookReviewThemes,
  atlasReviewExamples,
  bookReviewReaderAuthor,
  harbourShowcaseReviewer,
  atlasReviewEditor as editor,
  atlasReviewPopulation,
  bookFixtureReviewQuery,
  bookFixtureSort,
  workThreadReadPath,
  workThreadReadingPage,
  openingPostLocation,
  matchingBookReviews,
  withBookReviewAuthor,
  ownReviewRoute,
} from './book-review-fixtures';
import { GLOBAL, QUESTION, ratingsFixtures } from './ratings';
import { votePairKey } from '../../ratings/own-votes/inventory';
import { recordedBookState } from './library-entry-states';
import { prepareLinkedDiscussion } from './thread-reading-page';
import { storyAccountId } from './identities';
import collectionRecording from '../recorded/library-collection.json';

const profile = profileJson as PresentationProfile;
const { digest, release } = bookShowcaseDefinitions;
const showcasePlan = createShowcaseSubjectPlan(release, digest);
export const mergedEditionId = bookId(9901);
export const staleComparisonEdition = bookEditions[14]!;
const bunkoRecord = bookStatement('rezics:chapterCount', { amount: '+120', unit: '1' });
const translationCredits = new Map([
  [atlasEditions[2].id, { person: bookId(7), credit: bookStatement('schema:translator', bookId(7)) }],
  [atlasEditions[0].id, { person: bookId(405), credit: bookStatement('schema:translator', bookId(405)) }],
]);
export type BookScenario =
  | 'edition-find'
  | 'edition-isbn'
  | 'serial-updates'
  | 'branching-sequels'
  | 'edition-reading'
  | 'edition-bookmark-retry'
  | 'editions-denied'
  | 'relations-retry'
  | 'bibliography-gap'
  | 'bibliography-restart'
  | 'edition-coverage'
  | 'isbn-comparison'
  | 'rich'
  | 'entry-history'
  | 'sparse'
  | 'failure'
  | 'related-unavailable'
  | 'about-retry'
  | 'summary-withdrawn'
  | 'summary-sources'
  | 'summary-only'
  | 'summary-editor'
  | 'summary-interrupted'
  | 'following-reviews'
  | 'about-withdrawn'
  | 'rating-retry'
  | 'narration'
  | 'rating-directory'
  | 'rating-directory-sparse'
  | 'personal-rating-search'
  | 'narration-uncertain'
  | 'limited'
  | 'long'
  | 'short'
  | 'stale-edition-work'
  | 'withheld-author'
  | 'unavailable-author';

function bookHistory() {
  const changes: EntryStateChange[] = [];
  const pin = {
    provenance: 'profile' as const,
    releaseDigest: digest,
    acceptingType: 'schema:Book',
    profileId: release.types['schema:Book']!.library!.profileId,
  };
  function record(
    state: string,
    changedAt: string,
    commandKind: EntryStateChange['commandKind'] = 'library.entry.put',
  ) {
    const prior = changes[0];
    changes.unshift({
      revision: (prior?.revision ?? 0) + 1,
      priorRevision: prior?.revision ?? null,
      beforeState: prior?.afterState ?? null,
      beforeProfilePin: prior?.afterProfilePin ?? null,
      afterState: state,
      afterProfilePin: pin,
      commandId: crypto.randomUUID(),
      commandKind,
      changedAt,
    });
  }
  record(recordedBookState('planned')!, '2026-10-20T12:00:00.000Z');
  record(recordedBookState('active')!, '2026-10-24T17:30:00.000Z');
  record(recordedBookState('paused')!, '2026-11-02T09:20:00.000Z');
  record(recordedBookState('active')!, '2026-11-10T12:00:00.000Z');
  return {
    changes,
    record,
    incarnationId: crypto.randomUUID(),
    replays: new Map<string, CurrentEntry>(),
  };
}

export const narrationQuestion = {
  id: bookId(9701),
  realmId: bookRealm,
  label: 'How distinct are the two narrators in this work?',
  meaning: 'Consider how each narrator tells the story across the work as a whole.',
  revision: 1,
  lifecycle: { state: 'active', revision: 1 },
  grain: 'work',
  scale: { min: 0, max: 4, displayStep: 1 },
} as const;

function createBookVisit(scenario: BookScenario) {
  const votes = new Map<string, { units: number; revision: number; audience: 'public' | 'private' }>();
  const libraryEntries = new Map<string, { state: string; revision: number; audience?: 'private' | 'public' }>();
  const history = scenario === 'entry-history' ? bookHistory() : undefined;
  if (scenario !== 'sparse')
    for (const { id } of [book, bookLong]) {
      votes.set(votePairKey({ targetId: id, questionId: QUESTION }), { units: 17, audience: 'private', revision: 1 });
      const latest = id === book.id ? history?.changes[0] : undefined;
      libraryEntries.set(id, { state: latest?.afterState ?? recordedBookState(1)!, revision: latest?.revision ?? 1 });
    }
  return {
    scenario,
    // Volume four also continues the first book, independently of volume two.
    sequels: new Map(
      (scenario === 'branching-sequels' ? [seriesVolumes[1]!, seriesVolumes[3]!] : []).map(
        (volume) => [volume.id, bookStatement('wdt:P155', book.id)] as const,
      ),
    ),
    summaryPostId: atlasEditorial.postId as string | null,
    summaryVersion: 0,
    interruptedSummary: undefined as string | undefined,
    failed: false,
    isbnReads: 0,
    follows: new Set<string>(),
    votes,
    personalQuestions: bookPersonalQuestions(scenario === 'personal-rating-search'),
    clearedRevisions: new Map<string, number>(),
    ratingTrace: null as { pair: string; writes: { key: string | null; revision: number | null | undefined }[] } | null,
    narration: scenario === 'narration' || scenario === 'narration-uncertain',
    narrationScale: { ...narrationQuestion.scale } as { min: number; max: number; displayStep: number },
    interrupted: null as { key: string; body: string } | null,
    libraryEntries,
    history,
  };
}
type BookVisit = ReturnType<typeof createBookVisit>;
let selected = createBookVisit('rich');

/** A different visit changes the Entry after this reader opens a restore review. */
export function changeReviewedBookState() {
  const current = selected.libraryEntries.get(book.id);
  if (!selected.history || !current) throw new Error('Expected a current book with Entry history');
  const state = recordedBookState('planned')!;
  selected.history.record(state, new Date().toISOString());
  selected.libraryEntries.set(book.id, { ...current, state, revision: current.revision + 1 });
}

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
export function bookStoryEntry(id: string) {
  return selected.libraryEntries.get(id);
}

export function changePersonalScoreElsewhere(units: number) {
  const { questions, answers, receipts } = selected.personalQuestions;
  const key = questions[0]!.id + book.id;
  answers.set(key, { units, revision: answers.get(key)!.revision + 1 });
  return { current: () => answers.get(key), writes: () => receipts.size };
}

export function mergeBookWhileRating() {
  const visit = selected.personalQuestions;
  visit.merged = true;
  return () => visit.questions.length;
}

/** A second tab advances only this answer after the first tab has opened its editor. */
export function changeBookRatingElsewhere(questionId: string, units: number) {
  const visit = selected;
  const pair = votePairKey({ targetId: book.id, questionId });
  const revision = (visit.votes.get(pair)?.revision ?? visit.clearedRevisions.get(pair) ?? 0) + 1;
  visit.votes.set(pair, { units, audience: 'public', revision });
  visit.ratingTrace = { pair, writes: [] };
  return { current: () => visit.votes.get(pair), writes: visit.ratingTrace.writes };
}

/** Malformed upstream data can disagree on the scale even with the same title, ID and revision. */
export function replaceNarrationScale() {
  selected.narrationScale = { min: 0, max: 5, displayStep: 1 };
}

export const bookStorySubject = (state: BookScenario) =>
  state === 'sparse' ? bookSparse : state === 'long' ? bookLong : state === 'short' ? bookShort : book;

// The recorded reviews, discussions and collections describe the Atlas and its long-title variant.
const emptyCommunity = (id: string) => id !== book.id && id !== bookLong.id && !hasEditionDiscussion(id);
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
export const bookDiscussionIds = bookDiscussionTitles.map((_, index) => bookId(1100 + index));
const discussionEdition = bookEditions[2]!;
const editionRealm = {
  id: bookRealm,
  title: 'The Tide Archive reading group',
  visibility: 'public' as const,
  official: false,
  includeInFeed: true,
};
const readingTime = '2026-10-29T10:00:00.000Z';
const editionOpenings = [
  {
    title: 'Saturday’s map reading',
    body: 'We’ll meet at the library at ten. Bring a copy if you have one.',
    subjectIds: [],
    placeId: bookRealm,
  },
  {
    title: 'Which harbour names changed in translation?',
    body: 'The foldout map calls it Beacon Quay, but the English text says Lantern Pier.',
    subjectIds: [discussionEdition.id],
    placeId: bookRealm,
  },
  {
    title: 'The extra map on the endpapers',
    body: 'My English hardback has a small map inside the back cover. Is it in every printing?',
    subjectIds: [
      ...bookEditions
        .filter(({ id }) => id !== discussionEdition.id)
        .slice(0, 9)
        .map(({ id }) => id),
      discussionEdition.id,
    ],
    placeId: GLOBAL,
  },
  {
    title: 'A city measured in tides',
    body: 'I loved the different ways people keep time in each district.',
    subjectIds: [book.id],
    placeId: bookRealm,
  },
].map(({ title, body, subjectIds, placeId }, index): ReturnType<typeof communityThread> => {
  const isReview = subjectIds[0] === book.id;
  const row = withBookReviewAuthor(communityThread(isReview ? 'review' : 'discussion'), index + 1);
  const id = bookId(7400 + index * 3);
  const boardId = placeId === GLOBAL ? row.boardId : bookId(isReview ? 7431 : 7430);
  const createdAt = new Date(Date.UTC(2026, 9, 28 - index)).toISOString();
  const summary = bookSummary(book.id, 'en');
  return {
    ...row,
    id,
    boardId,
    placeId,
    createdAt,
    title,
    subjectIds,
    ...(isReview && {
      reviewContext: {
        target: { state: 'available', subject: { id: book.id, kind: summary.type, label: summary.label } },
        citation: { state: 'absent' },
      },
    }),
    ...(row.card.state === 'current' &&
      row.card.comments.state === 'current' && {
        card: {
          ...row.card,
          comments: {
            ...row.card.comments,
            count: { kind: 'exact', value: index === 0 ? 1 : 0 },
            lastActivityAt: index === 0 ? readingTime : null,
          },
        },
      }),
    firstPost: {
      ...row.firstPost,
      id: bookId(7401 + index * 3),
      threadId: id,
      boardId,
      createdAt,
      subjectIds,
      revisionId: bookId(7402 + index * 3),
      voteCitation: null,
      body: fromPlainText(body, 'blocks'),
    },
  };
});
export const editionDiscussionIds = editionOpenings.filter((row) => row.kind === 'discussion').map(({ id }) => id);
const editionReply = {
  ...editionOpenings[0]!.firstPost,
  id: bookId(7420),
  revisionId: bookId(7421),
  authorId: harbourShowcaseReviewer.id,
  createdAt: readingTime,
  body: fromPlainText('I’ll bring the foldout map and a magnifying glass.', 'blocks'),
};

function numberedClubName(id: string) {
  const index = bookGroupIndex(id);
  return index ? numberedClub(index).title : undefined;
}

function bookReviewEntry(
  kind: 'review' | 'discussion',
  subject: { id: string; label: string },
  place: string,
  member?: boolean,
  limited?: boolean,
) {
  if (kind !== 'review' || (place !== GLOBAL && !bookGroupIndex(place))) return;
  const item = bookSubjectMap.get(subject.id);
  if (!item || !literaryReaderType(item.type, release.types[item.type]!.bases)) return;
  return communityCurrentEntry(kind, subject, place, !member ? 'sign-in' : limited ? 'denied' : 'allowed');
}

function threadRows(kind: 'review' | 'discussion', id: string, member: boolean) {
  if (hasEditionDiscussion(id)) return kind === 'discussion' ? [editionDiscussionRow()] : [];
  const subject = { id, label: bookSubjectMap.get(id)!.labels.en! };
  const privateExample = selected.scenario === 'following-reviews' && id === book.id && kind === 'review';
  const examples = privateExample
    ? atlasReviewPopulation.slice(0, 36).map((review, index): typeof review =>
        index === 11
          ? {
              title: 'I missed the harbour bell',
              text: 'The map finally made sense when I counted the bells instead of the streets.',
              units: null,
            }
          : review,
      )
    : id === book.id
      ? atlasReviewPopulation
      : atlasReviewExamples;
  return (kind === 'review' ? examples.map(({ title }) => title) : bookDiscussionTitles).map(
    (title, index): ReturnType<typeof communityThread> => {
      const author = kind === 'review' ? (id === book.id && index < 2 ? 1 - index : index) : 0;
      // The followed author has one unscored review beyond the first public window.
      const slot = privateExample ? (index === 11 ? 2 : author % 5 === 2 ? 3 : author) : author;
      const base = withBookReviewAuthor(communityThread(kind, false, subject), slot, id === book.id && slot === 0);
      const example = kind === 'review' ? examples[index] : undefined;
      const addedId = index < atlasReviewExamples.length ? undefined : 3000 + index * 3;
      const threadId = kind === 'discussion' ? bookDiscussionIds[index]! : bookId(addedId ?? 1000 + index);
      const createdAt = example ? new Date(Date.UTC(2026, 9, 24 - index)).toISOString() : base.createdAt;
      const voteCitation = example?.units != null ? { questionId: QUESTION, units: example.units, revision: 1 } : null;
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
          voteCitation,
          ...(voteCitation && example?.aspect ? { voteCitations: [voteCitation, example.aspect] } : {}),
        },
        reactions: { upvote: 4 + index * 3, like: Math.max(1, 19 - index), insightful: index + 1 },
        viewerReaction: member ? 'like' : null,
      };
      if (id === book.id && example && selected.scenario !== 'summary-only') assignAtlasThemes(row, example);
      return id === book.id && kind === 'review' && index === 0 ? withShowcaseReviewReport(row, member) : row;
    },
  );
}

function currentBookReviews(id: string, member: boolean) {
  const rows = threadRows('review', id, member);
  if (id !== book.id || selected.scenario !== 'summary-sources') return rows;
  const first = rows[0]!;
  return [
    {
      ...first,
      firstPost: {
        ...first.firstPost,
        revisionId: bookId(2250),
        body: fromPlainText('Correction. The fish market appears only on the first map.', 'blocks'),
      },
    },
    ...rows.slice(2),
  ];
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
  return owners.flatMap((owner) => {
    const sequel = property === 'wdt:P155' && selected.sequels.get(owner.id);
    return (sequel ? [sequel] : (owner.statements[property] ?? [])).flatMap((statement) => {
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
    });
  });
}

function editionCards(rows: ReturnType<typeof relationRows>, locale: string) {
  return {
    workReleaseCards: {
      state: 'available',
      cards: rows.map(({ subject, type, summary, assertion }) => {
        const edition = bookSubjectMap.get(subject)!;
        const related: Record<string, ReturnType<typeof bookSummary>> = {};
        const fields = Object.fromEntries(
          Object.keys(comparisonProperties).map((property) => {
            const statements = edition.statements[property];
            if (!statements?.length) {
              const admitted = release.types[type]?.properties.includes(property);
              return [property, { state: admitted ? 'missing' : 'unsupported' }];
            }
            const targets: typeof related = {};
            for (const statement of statements) {
              if (statement.property.data_type !== 'wikibase-item' || statement.value.type !== 'value') continue;
              const id = statement.value.content;
              if (typeof id === 'string' && bookSubjectMap.has(id)) targets[id] = bookSummary(id, locale);
            }
            Object.assign(related, targets);
            return [property, { state: 'available', statements, related: targets }];
          }),
        );
        return { subject, type, summary, membership: assertion, related, fields };
      }),
    },
  };
}

function windowOf<T>(rows: T[], limit: number, node: string, cursor?: string, scope = node, maximum = 24) {
  const address = cursor ? addressByCursor.get(cursor) : undefined;
  const offset = cursor
    ? address?.scope === scope && address.node === node
      ? Math.min(address.offset, rows.length)
      : rows.length
    : 0;
  const boundedLimit = Number.isSafeInteger(limit) ? Math.min(maximum, Math.max(1, limit)) : 12;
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
    denyEditions?: boolean;
    failRelated?: boolean;
    withholdFirstAuthor?: boolean;
    concealedFirstReviews?: boolean;
    withdrawEditionWork?: boolean;
    compareIsbn?: boolean;
    isbnCheck?: 'changed' | 'other' | 'multiple' | 'sparse';
    readingEditions?: 'edition-reading' | 'edition-coverage' | 'edition-find';
    sort?: SubjectThreadSort;
    reviewQuery?: SubjectReviewQuery;
  } = {},
): SubjectPageData {
  const locale = options.locale ?? 'en';
  const item = bookSubjectMap.get(id)!;
  const { resolved, views } = resolveCatalogueSubjectView(profile, release, item.type, view)!;
  const context: SelectedContext = options.realm
    ? { id: bookContext, population: { kind: 'realm', id: options.realm, title: 'The Tide Archive reading group' } }
    : { id: PAGE_GLOBAL_CONTEXT, population: { kind: 'global' } };
  const { document, plan, directions, streams, selected } = showcasePlan(
    item,
    view,
    resolved.document,
    {
      subject: id,
      context,
      ...(view === 'overview' && literaryReaderType(item.type, release.types[item.type]!.bases)
        ? { literaryReviewPreview: true }
        : {}),
      ...(options.continuation ? { continuation: options.continuation } : {}),
      ...(options.sort ? { sort: options.sort } : {}),
      ...(options.reviewQuery ? { reviewQuery: options.reviewQuery } : {}),
    },
    options.stream,
  );
  const reads: SubjectPageData['reads'] = {};
  const sparse = emptyCommunity(id);
  for (const [key, read] of Object.entries(plan.reads)) {
    const node = Object.keys(plan.nodes).find((name) => plan.nodes[name] === key)!;
    if (read.kind === 'subject') {
      const body = bookPageSubjectRead(id, locale, context.id, view === 'details');
      if (options.compareIsbn) applyComparisonIsbn(body);
      const listing = options.readingEditions && atlasEditions.find((edition) => edition.id === id);
      if (options.readingEditions === 'edition-find') {
        const translation = translationCredits.get(id);
        if (translation) {
          const { person, credit } = translation;
          body.subject.statements = { ...body.subject.statements, 'schema:translator': [credit] };
          body.related = {
            ...body.related,
            [person]: { ...bookSummary(person, locale), labels: bookSubjectMap.get(person)!.labels },
          };
        }
        if (bookEditions.some((edition) => edition.id === id)) {
          body.subject.labels = { en: book.label };
          body.summary = { ...bookSummary(id, locale), label: { value: book.label, language: 'en' } };
        }
      }
      if (listing) {
        body.subject.labels = { en: book.label };
        if (options.readingEditions === 'edition-coverage' && id === atlasEditions[1].id)
          body.subject.statements = { ...body.subject.statements, 'rezics:chapterCount': [bunkoRecord] };
        body.subject.descriptions = { en: listing.description };
        body.summary = {
          ...bookSummary(id, locale),
          label: { value: book.label, language: 'en' },
          description: { value: listing.description, language: 'en' },
        };
      }
      if (options.isbnCheck === 'sparse') body.subject.relationCounts = {};
      if (options.isbnCheck === 'changed') body.subject.release = 'f'.repeat(64);
      if (options.isbnCheck === 'other' || options.isbnCheck === 'multiple') {
        const property = 'schema:exampleOfWork';
        const other = { ...bookSummary(bookSparse.id, locale), labels: bookSubjectMap.get(bookSparse.id)!.labels };
        const links = options.isbnCheck === 'multiple' ? [...body.subject.statements[property]!] : [];
        links.push(bookStatement(property, bookSparse.id));
        body.subject.statements = { ...body.subject.statements, [property]: links };
        body.subject.relationCounts = { ...body.subject.relationCounts, [property]: links.length };
        body.related = { ...body.related, [bookSparse.id]: other };
      }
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
    if (options.denyEditions && node === 'editions' && read.kind === 'links') {
      reads[key] = { status: 403, body: { code: 'forbidden' } };
      continue;
    }
    if (read.kind === 'relatedWorks') {
      if (options.failRelated) {
        reads[key] = { status: 503, body: { code: 'dependency_unavailable' } };
        continue;
      }
      const parents = new Set<string>();
      const candidates = relatedWorkProperties.flatMap((property) =>
        [false, true].flatMap((inverse) =>
          relationRows(id, property, inverse, locale).flatMap(({ summary, statement }) => {
            if (!publicRelatedWorkStatement(statement)) return [];
            if (read.preview && !inverse && property === 'rezics:sideStoryOf') parents.add(summary.id);
            return [
              {
                summary,
                reason: {
                  property,
                  direction: inverse ? ('in' as const) : ('out' as const),
                  holder: inverse ? summary.id : id,
                  statement: statement.id,
                },
              },
            ];
          }),
        ),
      );
      const rows = rankRelatedWorks(id, candidates, parents);
      const scope = [id, context.id, resolved.key, node, view, locale].join(':');
      const offset = read.cursor ? addressByCursor.get(read.cursor) : undefined;
      if (read.cursor && offset?.scope !== scope) {
        reads[key] = { status: 409, body: { code: 'stale_cursor' } };
        continue;
      }
      const page = windowOf(rows, read.limit, node, read.cursor, scope);
      const previous =
        offset && offset.offset > read.limit ? opaqueCursor(scope, node, offset.offset - read.limit) : null;
      reads[key] = {
        status: 200,
        body: {
          items: page.rows.map(({ additional, ...row }) =>
            additional && !read.preview ? { ...row, additional } : row,
          ),
          ...(read.preview ? { more: !!page.next, next: null } : { next: page.next, previous }),
        },
      };
      continue;
    }
    if (read.kind === 'links' || read.kind === 'relations') {
      const rows = relationRows(id, read.property, read.kind === 'links', locale);
      if (options.readingEditions && id === book.id && read.kind === 'links' && read.property === editionProperty) {
        // Keep the three equal titles together beyond the first native page.
        const finding = options.readingEditions === 'edition-find';
        if (finding)
          for (const row of rows) {
            row.label = book.label;
            row.summary.label = { value: book.label, language: 'en' };
          }
        const order = finding ? [atlasEditions[2], atlasEditions[0], atlasEditions[1]] : atlasEditions;
        for (const listing of order) {
          const index = rows.findIndex(({ subject }) => subject === listing.id);
          if (index < 0) continue;
          const row = rows.splice(index, 1)[0]!;
          row.label = book.label;
          row.summary.label = { value: book.label, language: 'en' };
          row.summary.description = { value: listing.description, language: 'en' };
          rows.push(row);
        }
      }
      const page = windowOf(rows, read.limit, node, read.cursor, `${id}:${context.id}:${resolved.key}:${node}`);
      reads[key] = {
        status: 200,
        body: {
          [read.kind === 'links' ? 'links' : 'relations']: page.rows.map((row) =>
            read.kind === 'links' ? { ...row, statement: row.statement.id } : row,
          ),
          ...(read.kind === 'links' && read.property === editionProperty ? editionCards(page.rows, locale) : {}),
          count: page.count,
          next: page.next,
          freshness,
        },
      };
    } else if (read.kind === 'subjectThreads') {
      const subject = { id, label: item.labels.en! };
      const matching =
        sparse || read.place !== GLOBAL
          ? []
          : matchingBookReviews(threadRows(read.threadKind, id, options.member ?? false), read.reviewQuery, read.sort);
      const sparseReviews =
        options.concealedFirstReviews &&
        read.threadKind === 'review' &&
        view === 'reviews' &&
        !read.sort &&
        !read.reviewQuery &&
        read.place === GLOBAL;
      // A continuation can arrive through either the composed page or its native list.
      const scope = sparseReviews
        ? `${id}:threads:review:false:${GLOBAL}::{}`
        : `${id}:${context.id}:${node}:${read.place}:${read.threadKind}:${read.sort ?? ''}:${JSON.stringify(read.reviewQuery ?? {})}`;
      const page =
        sparseReviews && !read.cursor
          ? {
              rows: [],
              count: { value: matching.length },
              next: opaqueCursor(scope, 'reviews', 0),
            }
          : windowOf(matching, read.limit, sparseReviews ? 'reviews' : node, read.cursor, scope);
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
            numberedClubName(read.place),
          ),
          ...bookReviewThemes(matching, read.reviewQuery, !read.cursor),
          ...(read.threadKind === 'review' && !read.cursor && read.place === GLOBAL
            ? { reviewTotal: { state: 'exact' as const, value: page.count.value } }
            : {}),
          ...(read.sort ? { sort: read.sort } : {}),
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
    document,
    streams,
    views,
    catalogue: {
      state: 'released',
      type: item.type,
      digest,
      definitions: release,
      directions,
    },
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
  const visit = selected;
  const input = (await request.json()) as PageInput;
  if (!isBookShowcase(input.target.subject)) return;
  const target = input.target;
  if (
    target.subject === book.id &&
    ((visit.scenario === 'edition-bookmark-retry' && target.realm === bookRealm && target.view === 'editions') ||
      (visit.scenario === 'relations-retry' && target.view === 'relations' && input.stream === 'side-stories')) &&
    !visit.failed
  ) {
    visit.failed = true;
    return { status: 503, code: 'dependency_unavailable' };
  }
  // Simulate a new release between preview and confirmation for this printing only.
  if (visit.scenario === 'edition-isbn' && target.subject === bookEditions[5]!.id) {
    visit.isbnReads++;
  }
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
      compareIsbn: visit.scenario === 'isbn-comparison' || visit.scenario === 'edition-isbn',
      ...(visit.scenario === 'edition-isbn' && {
        readingEditions: 'edition-find' as const,
        ...(target.subject === bookEditions[12]!.id && { isbnCheck: 'sparse' as const }),
        ...(target.subject === bookEditions[4]!.id && { isbnCheck: 'other' as const }),
        ...(target.subject === bookEditions[6]!.id && { isbnCheck: 'multiple' as const }),
        ...(target.subject === bookEditions[5]!.id && visit.isbnReads > 1 && { isbnCheck: 'changed' as const }),
      }),
      ...((visit.scenario === 'edition-find' ||
        visit.scenario === 'edition-reading' ||
        visit.scenario === 'edition-coverage') && {
        readingEditions: visit.scenario,
      }),
      failEditions,
      denyEditions:
        visit.scenario === 'editions-denied' &&
        target.subject === book.id &&
        (target.view ?? 'overview') === 'overview',
      failRelated: visit.scenario === 'related-unavailable',
      withholdFirstAuthor: visit.scenario === 'withheld-author',
      concealedFirstReviews: visit.scenario === 'following-reviews',
      withdrawEditionWork:
        (visit.scenario === 'stale-edition-work' || visit.scenario === 'edition-isbn') &&
        target.subject === staleComparisonEdition.id,
      ...(target.sort ? { sort: target.sort } : {}),
      ...(target.reviewQuery ? { reviewQuery: target.reviewQuery } : {}),
    }),
  };
};

function entry(visit: BookVisit, id: string, locale: string) {
  const history = id === book.id ? visit.history : undefined;
  return {
    subjectId: id,
    ...visit.libraryEntries.get(id)!,
    ...(history ? { incarnationId: history.incarnationId } : {}),
    createdAt: history?.changes.at(-1)?.changedAt ?? '2026-10-20T12:00:00.000Z',
    updatedAt: history?.changes[0]?.changedAt ?? '2026-11-10T12:00:00.000Z',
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
  const history = id === book.id ? visit.history : undefined;
  if (request.method === 'PUT') {
    const body = (await request.json()) as { state: string; audience?: 'private' | 'public' };
    history?.record(body.state, new Date().toISOString());
    libraryEntries.set(id!, {
      state: body.state,
      revision,
      audience: body.audience ?? libraryEntries.get(id!)?.audience ?? 'private',
    });
    return { status: 200, libraryEntry: entry(visit, id!, language(request)) };
  }
  libraryEntries.delete(id!);
  if (history) {
    history.changes.length = 0;
    history.replays.clear();
    history.incarnationId = crypto.randomUUID();
  }
  return {
    status: 204,
    headers: { 'Library-Entry-Deletion-Id': bookId(99), 'Library-Entry-Deletion-Revision': String(revision) },
  };
};
const historyAnswer: NonNullable<FakeRoute['story']> = async ({ request, match }) => {
  const visit = selected;
  const { history, libraryEntries } = visit;
  if (!history) return;
  if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
  const current = libraryEntries.get(book.id);
  if (!current) return { status: 404, code: 'not_found' };
  const { changes, incarnationId } = history;
  const revision = match?.[1];
  if (!revision) {
    const query = new URL(request.url).searchParams;
    const limit = Number(query.get('limit') ?? 20);
    const offset = Number(query.get('cursor') ?? 0);
    return {
      status: 200,
      incarnationId,
      currentRevision: current.revision,
      changes: changes.slice(offset, offset + limit),
      coverage: 'complete',
      next: offset + limit < changes.length ? String(offset + limit) : null,
    };
  }
  const change = changes.find((row) => row.revision === Number(revision));
  if (!change) return { status: 404, code: 'not_found' };
  if (request.method === 'GET')
    return {
      status: 200,
      change,
      current: { ...current, incarnationId },
      availability: change.beforeState === null ? 'no_prior_state' : 'available',
    };

  const body = (await request.json()) as { incarnationId: string; currentRevision: number };
  const key = request.headers.get('idempotency-key');
  if (!key) return { status: 400, code: 'invalid_request' };
  const replayKey = JSON.stringify([key, revision, body.currentRevision, body.incarnationId]);
  const replay = history.replays.get(replayKey);
  if (replay) return { status: 200, libraryEntry: replay };
  if (body.incarnationId !== history.incarnationId || body.currentRevision !== libraryEntries.get(book.id)?.revision)
    return { status: 409, code: 'library_entry_state_restore_stale' };
  if (change.beforeState === null) return { status: 409, code: 'library_entry_state_restore_unavailable' };
  if (change.beforeState === current.state) return { status: 409, code: 'library_entry_state_restore_unchanged' };
  history.record(change.beforeState, new Date().toISOString(), 'library.entry.state.restore');
  libraryEntries.set(book.id, { ...current, state: change.beforeState, revision: current.revision + 1 });
  const restored = entry(visit, book.id, language(request));
  history.replays.set(replayKey, restored);
  return { status: 200, libraryEntry: restored };
};

const voteAnswer: NonNullable<FakeRoute['story']> = async ({ request, match }) => {
  const visit = selected;
  const { votes } = visit;
  const id = match?.[1];
  const questionId = match?.[2];
  if (!id || !isBookShowcase(id) || !questionId) return;
  const pair = votePairKey({ targetId: id, questionId });
  if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
  if (visit.scenario === 'limited' && request.method !== 'GET') return { status: 403, code: 'forbidden' };
  if (request.method === 'PUT') {
    const body = await request.text();
    const { units, audience, expectedRevision } = JSON.parse(body) as {
      units: number;
      audience?: 'private' | 'public';
      expectedRevision?: number | null;
    };
    const previous = votes.get(pair);
    const key = request.headers.get('idempotency-key');
    if (visit.ratingTrace?.pair === pair) visit.ratingTrace.writes.push({ key, revision: expectedRevision });
    if (questionId === narrationQuestion.id) {
      if (
        id !== book.id ||
        request.headers.has('x-rating-observation') ||
        !key ||
        !Number.isInteger(units) ||
        units < 0 ||
        units > 4
      )
        return { status: 400, code: 'invalid_request' };
      if (visit.interrupted?.key === key)
        return visit.interrupted.body === body
          ? { status: 200, ...previous, at: '2026-11-10T12:00:00.000Z' }
          : { status: 422, code: 'invalid_request' };
    }
    if (
      (questionId === narrationQuestion.id || expectedRevision !== undefined) &&
      expectedRevision !== (previous?.revision ?? null)
    )
      return { status: 409, code: 'vote_review_stale' };
    votes.set(pair, {
      units,
      audience: audience ?? previous?.audience ?? 'private',
      revision: (previous?.revision ?? visit.clearedRevisions.get(pair) ?? 0) + 1,
    });
    if (questionId === narrationQuestion.id && visit.scenario === 'narration-uncertain' && !visit.interrupted && key) {
      visit.interrupted = { key, body };
      return { status: 503, code: 'dependency_unavailable' };
    }
  }
  if (request.method === 'DELETE') {
    const observation = request.headers.get('x-rating-observation');
    const expected = new URL(request.url).searchParams.get('expectedRevision');
    if (questionId === narrationQuestion.id && (expected === null || observation))
      return { status: 400, code: 'invalid_request' };
    const revision =
      expected !== null ? Number(expected) : observation ? JSON.parse(observation).ownVoteRevision : undefined;
    if (visit.ratingTrace?.pair === pair)
      visit.ratingTrace.writes.push({ key: request.headers.get('idempotency-key'), revision });
    const current = votes.get(pair);
    if (revision !== undefined && revision !== (current?.revision ?? null))
      return { status: 409, code: 'vote_review_stale' };
    if (current) visit.clearedRevisions.set(pair, current.revision + 1);
    votes.delete(pair);
    return { status: 204 };
  }
  const vote = votes.get(pair);
  return vote ? { status: 200, ...vote, at: '2026-11-10T12:00:00.000Z' } : { status: 404, code: 'not_found' };
};

// An official illustrated introduction without a prose opening. Keep the image description on the image.
const ferryPicture = ferryImage.image.id;
const ferryBase = communityThread('discussion', false, ferryman);
const ferryArticle = {
  ...ferryBase.firstPost,
  id: ferrymanIntroduction.postId,
  revisionId: ferrymanIntroduction.revisionId,
  threadId: ferryImage.image.containerId,
  mediaIds: [ferryPicture],
  body: fromMarkdown(`![${ferryImage.alt}](${ferryPicture})`),
};
const ferryThread = { ...ferryBase, id: ferryArticle.threadId, title: 'The last boat', firstPost: ferryArticle };

const base = communityThread('discussion', false, book);
const article = {
  ...base.firstPost,
  id: atlasIntroduction.postId,
  revisionId: atlasIntroduction.revisionId,
  threadId: bookId(2130),
  licence: 'CC0-1.0',
  body: atlasAboutBody,
};
const chineseArticle = {
  ...article,
  id: atlasIntroductionChinese.postId,
  revisionId: atlasIntroductionChinese.revisionId,
  threadId: bookId(2131),
  body: atlasAboutChinese,
};
const chineseThread = {
  ...base,
  id: chineseArticle.threadId,
  title: '港口指南',
  licence: chineseArticle.licence,
  firstPost: chineseArticle,
};
// The discussion has moved on. The catalogue still cites the previous text.
const articleThread = {
  ...base,
  id: article.threadId,
  title: 'A guide to the harbour',
  licence: article.licence,
  firstPost: {
    ...article,
    revisionId: bookId(2141),
    sha256: 'b'.repeat(64),
    body: fromPlainText('A new map of the east quay is now available.', 'blocks'),
  },
};

const site = globalThis.location?.origin ?? 'https://rezics.com';
const october = `Léonie Reed chose two October reviews of the maps. [Gwen Field](${site}/en/posts/${bookId(1200)}/revisions/${bookId(1400)}) traces the fish market from one drawing to the next. [Mira Okabe](${site}/en/posts/${bookId(1201)}/revisions/${bookId(1401)}) asks what we notice when the illustrator leaves a building out.

Both readers went back to earlier pages. One found the changing narrators slow going, while the other wanted a larger foldout.`;
const editorial = {
  ...article,
  authorId: editor.id,
  id: atlasEditorial.postId,
  revisionId: atlasEditorial.revisionId,
  threadId: bookId(2152),
  body: fromMarkdown(october),
};
export const summaryDraft = editorial.body;
const editorialHead = {
  ...editorial,
  revisionId: bookId(2153),
  revisedAt: '2026-11-03T12:00:00.000Z',
  body: fromMarkdown(october + '\n\nIn November a third reader compared the English maps to the original edition.'),
};
const editorialThread = {
  ...articleThread,
  id: editorial.threadId,
  authorId: editor.id,
  title: 'Reading the maps',
  firstPost: editorialHead,
};

const summaryPath = `/v1/publication-places/${PAGE_GLOBAL_CONTEXT}/review-summaries/${book.id}`;
function currentSummary(postId: string | null) {
  const post =
    postId === editorial.id && selected.scenario !== 'summary-withdrawn'
      ? editorialHead
      : postId === article.id
        ? articleThread.firstPost
        : null;
  return post && { postId: post.id, revisionId: post.revisionId };
}
function summaryManager(request: Request) {
  return (
    request.headers.has('authorization') &&
    (selected.scenario === 'summary-editor' ||
      selected.scenario === 'summary-interrupted' ||
      selected.scenario === 'summary-withdrawn')
  );
}

const comparisonEditions = [bookEditions[2]!, bookEditions[3]!];
const comparisonIsbn = editionSpecs[2][4];

// The two lookup hits must keep the same ISBN on their ordinary Edition pages.
function applyComparisonIsbn({ subject }: ReturnType<typeof bookSubjectRead>) {
  if (!comparisonEditions.some(({ id }) => id === subject.id)) return;
  const isbn = subject.statements['schema:isbn']![0]!;
  subject.statements = {
    ...subject.statements,
    'schema:isbn': [{ ...isbn, value: { type: 'value', content: comparisonIsbn } }],
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/follows',
    story: ({ request }) => {
      const query = new URL(request.url).searchParams;
      if (
        selected.scenario === 'serial-updates' &&
        request.headers.has('authorization') &&
        query.get('targetType') === 'subject' &&
        !query.has('accountKind')
      ) {
        return {
          status: 200,
          follows: Array.from(selected.follows, (targetId) => ({
            targetId,
            targetType: 'subject',
            state: 'following',
            reason: 'explicit',
            target: bookSummary(targetId, language(request)),
          })),
          next: null,
        };
      }
      return selected.narration && new URL(request.url).searchParams.get('targetType') === 'realm'
        ? {
            status: 200,
            follows: [
              {
                state: 'following',
                targetId: bookRealm,
                targetType: 'realm',
                destination: { kind: 'realm', realmId: bookRealm },
                target: { id: bookRealm },
              },
            ],
            next: null,
          }
        : undefined;
    },
  },
  {
    method: 'GET',
    path: '/v1/rating-questions/' + narrationQuestion.id,
    story: () => ({ status: 200, ...narrationQuestion, scale: selected.narrationScale }),
  },
  {
    method: 'GET',
    path: '/v1/subjects/previews',
    story: ({ request }) => {
      const original = new URL(request.url).searchParams.get('ids');
      if (original === book.id)
        return {
          status: 200,
          previews: [
            { original, summary: bookSummary(original, language(request)), typeLabel: 'Book', artwork: atlasCovers },
          ],
        };
      if (original !== bookAuthor.id) return;
      return {
        status: 200,
        previews: [
          {
            original: bookAuthor.id,
            summary: bookSummary(bookAuthor.id),
            artwork: profileArtwork(authorAvatar, authorBanner),
          },
        ],
      };
    },
  },
  ownReviewRoute((id) => (!isBookShowcase(id) ? undefined : id === book.id ? currentBookReviews(id, true) : [])),
  {
    method: 'GET',
    path: '/v1/subjects/isbn',
    story: ({ request }) => {
      const isbn = new URL(request.url).searchParams.get('isbn');
      if (
        selected.scenario === 'isbn-comparison' ||
        (selected.scenario === 'edition-isbn' && (isbn === comparisonIsbn || isbn === '9784991000034'))
      ) {
        return {
          status: 200,
          complete: isbn !== '9784991000034',
          editions: isbn === comparisonIsbn ? comparisonEditions.map(({ id }) => ({ id, label: book.label })) : [],
        };
      }
      const edition = bookEditions[editionSpecs.findIndex((spec) => spec[4] === isbn)];
      if (!edition) return;
      return { status: 200, complete: true, editions: [{ id: edition.id, label: edition.labels.en }] };
    },
  },
  {
    method: 'GET',
    path: new RegExp('^/v1/subjects/(' + comparisonEditions.map(({ id }) => id).join('|') + ')/source-updates$'),
    story: () =>
      selected.scenario === 'isbn-comparison'
        ? {
            status: 200,
            reports: [
              {
                id: bookId(3900),
                evidenceUrl: 'https://lantern-quay.example/books/atlas/revisions',
                sourceModifiedOn: '2025-04-17',
                recordedAt: '2025-04-19T07:30:00.000Z',
              },
            ],
          }
        : undefined,
  },
  {
    method: 'GET',
    path: summaryPath,
    story: ({ request }) => {
      const preview = new URL(request.url).searchParams.get('previewPostId');
      const manager = summaryManager(request);
      if (preview && !manager) return { status: 403, code: 'forbidden' };
      return {
        status: 200,
        placeId: PAGE_GLOBAL_CONTEXT,
        subjectId: book.id,
        article: currentSummary(preview ?? selected.summaryPostId),
        ...(manager
          ? { management: { selectionId: bookId(2160 + selected.summaryVersion), canClear: !!selected.summaryPostId } }
          : {}),
      };
    },
  },
  {
    method: 'PUT',
    path: summaryPath,
    story: async ({ request }) => {
      if (!summaryManager(request)) return { status: 403, code: 'forbidden' };
      const body = (await request.json()) as {
        expectedSelectionId: string;
        article: { postId: string; revisionId: string } | null;
      };
      if (
        body.expectedSelectionId !== bookId(2160 + selected.summaryVersion) ||
        (body.article && currentSummary(body.article.postId)?.revisionId !== body.article.revisionId)
      )
        return { status: 412, code: 'precondition_failed' };
      if (selected.scenario === 'summary-interrupted' && selected.summaryVersion === 0) {
        const key = request.headers.get('Idempotency-Key');
        if (!key || (selected.interruptedSummary && selected.interruptedSummary !== key))
          return { status: 412, code: 'precondition_failed' };
        if (!selected.interruptedSummary) {
          selected.interruptedSummary = key;
          return { status: 503, code: 'dependency_unavailable' };
        }
      }
      selected.summaryPostId = body.article?.postId ?? null;
      selected.summaryVersion++;
      if (selected.scenario === 'summary-interrupted' && selected.summaryVersion === 1)
        return { status: 503, code: 'dependency_unavailable' };
      return { status: 204 };
    },
  },
  {
    method: 'GET',
    path: `/v1/posts/${editorial.id}/revisions`,
    story: ({ request }) => {
      if (selected.scenario === 'summary-withdrawn') return { status: 404, code: 'not_found' };
      const { id, title, authorId, boardId, subjectIds, createdAt } = editorialThread;
      return {
        status: 200,
        ...authoredHistory(
          request,
          { id, kind: 'discussion', title, authorId, boardId, placeId: GLOBAL, subjectIds, createdAt },
          { id: GLOBAL, kind: 'global' },
          editorialHead,
          [editorialHead, editorial],
          [
            {
              id: authorId,
              state: 'available',
              displayName: editor.displayName,
              handle: editor.handle,
              avatar: null,
            },
          ],
        ),
      };
    },
  },
  {
    method: 'GET',
    path: `/v1/posts/${editorialHead.id}/revisions/${editorialHead.revisionId}`,
    story: () =>
      selected.scenario === 'summary-withdrawn'
        ? { status: 404, code: 'not_found' }
        : { status: 200, post: editorialHead },
  },
  {
    method: 'GET',
    path: `/v1/posts/${bookId(1200)}/revisions/${bookId(2250)}`,
    story: () =>
      selected.scenario === 'summary-sources'
        ? { status: 200, post: currentBookReviews(book.id, false)[0]!.firstPost }
        : undefined,
  },
  ...[0, 1, 2, 3, 4, 5].map((index): FakeRoute => ({
    method: 'GET',
    path: `/v1/posts/${bookId(1200 + index)}/revisions/${bookId(1400 + index)}`,
    story: () =>
      selected.scenario === 'summary-sources' && index === 1
        ? { status: 404, code: 'not_found' }
        : { status: 200, post: threadRows('review', book.id, false)[index]!.firstPost },
  })),
  {
    method: 'GET',
    path: `/v1/posts/${editorial.id}/revisions/${editorial.revisionId}`,
    story: () => ({ status: 200, post: editorial }),
  },
  { method: 'GET', path: `/v1/threads/${editorial.threadId}`, story: () => ({ status: 200, thread: editorialThread }) },
  {
    method: 'GET',
    path: `/v1/threads/${editorial.threadId}/reading-page`,
    story: () => ({ status: 200, __responseBody: authoredReadingPage(editorialThread, [], [editor]) }),
  },
  { method: 'GET', path: `/v1/threads/${ferryThread.id}`, story: () => ({ status: 200, thread: ferryThread }) },
  {
    method: 'GET',
    path: `/v1/threads/${ferryThread.id}/reading-page`,
    story: () => ({ status: 200, __responseBody: authoredReadingPage(ferryThread) }),
  },
  {
    method: 'POST',
    path: '/v1/media/presentations',
    story: async ({ request }) => {
      const { ids } = (await request.json()) as { ids?: string[] };
      if (ids?.length !== 1 || ids[0] !== ferryPicture) return;
      return {
        status: 200,
        images: [ferryImage.image],
      };
    },
  },
  ...[article, chineseArticle, ferryArticle].map((selectedArticle) => ({
    method: 'GET' as const,
    path: `/v1/posts/${selectedArticle.id}/revisions/${selectedArticle.revisionId}`,
    story: () => {
      if (selected.scenario === 'about-withdrawn') return { status: 404, code: 'not_found' };
      if (selected.scenario === 'about-retry' && !selected.failed) {
        selected.failed = true;
        return { status: 503, code: 'overloaded' };
      }
      return { status: 200, post: selectedArticle };
    },
  })),
  { method: 'GET', path: `/v1/threads/${chineseThread.id}`, story: () => ({ status: 200, thread: chineseThread }) },
  {
    method: 'GET',
    path: `/v1/threads/${chineseThread.id}/reading-page`,
    story: () => ({ status: 200, __responseBody: authoredReadingPage(chineseThread) }),
  },
  {
    method: 'GET',
    path: `/v1/posts/${article.id}/revisions/${articleThread.firstPost.revisionId}`,
    story: () => ({ status: 200, post: articleThread.firstPost }),
  },
  { method: 'GET', path: `/v1/threads/${articleThread.id}`, story: () => ({ status: 200, thread: articleThread }) },
  {
    method: 'GET',
    path: `/v1/threads/${articleThread.id}/reading-page`,
    story: () => ({ status: 200, __responseBody: authoredReadingPage(articleThread) }),
  },
  ...bookPersonalQuestionRoutes(() => selected.personalQuestions),
  ...bookFollowRoutes(isBookShowcase, () => selected.follows),
  {
    method: 'GET',
    path: `/v1/followCounts/subject/${bookAuthor.id}`,
    story: ({ request }) =>
      request.headers.has('authorization')
        ? {
            status: 200,
            targetType: 'subject',
            targetId: bookAuthor.id,
            followerCount: atlasAuthorFollowerCount + Number(selected.follows.has(bookAuthor.id)),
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
      const sample = atlasRelatedBooks.find(({ ordinal }) => bookId(ordinal) === match?.[1]);
      if (!sample) {
        const id = match?.[1];
        if (!id || !isBookShowcase(id) || !emptyCommunity(id)) return;
        return { status: 200, figure: { ...ratingsFixtures['subject-ratings-empty'].preview.figure, subjectId: id } };
      }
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
    story: ({ request, match }) => {
      const id = match?.[1];
      if (id === mergedEditionId) {
        const to = bookEditions[2]!.id;
        return { status: 308, headers: { location: `/v1/subjects/${to}` }, redirect: { from: id, to } };
      }
      if (id && selected.scenario === 'isbn-comparison' && comparisonEditions.some((item) => item.id === id)) {
        const read = bookSubjectRead(id, language(request));
        read.subject.labels = { en: book.label };
        applyComparisonIsbn(read);
        return {
          status: 200,
          ...read,
          ...(new URL(request.url).searchParams.get('includeViewerActions') === 'true' && {
            viewerActions: {
              state: 'available',
              actions: [{ action: 'statement:propose', operations: ['subject.propose'] }],
            },
          }),
        };
      }
      if (id && isBookShowcase(id)) return { status: 200, ...bookSubjectRead(id, language(request)) };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/documents\/([^/]+)$/,
    story: ({ match }) => {
      if (match?.[1] === atlasHistoryDocumentId) return { status: 200, document: atlasHistoryDocument() };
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
  {
    method: 'GET',
    path: new RegExp(`^/v1/libraryEntries/${book.id}/state-history(?:/([0-9]+))?$`),
    story: historyAnswer,
  },
  {
    method: 'POST',
    path: new RegExp(`^/v1/libraryEntries/${book.id}/state-history/([0-9]+):restore$`),
    story: historyAnswer,
  },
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
      if (id === discussionEdition.id && !hasEditionDiscussion(id))
        return communityFeedRecording(
          request,
          { id, label: discussionEdition.labels.en! },
          editionOpenings,
          editionRealm,
        );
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
    story: ({ request, match }) => {
      const id = match?.[1];
      const realm = new URL(request.url).searchParams.get('realmId');
      if (id === discussionEdition.id && (!realm || realm === bookRealm))
        return { status: 200, realms: [editionRealm], next: null };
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
      const sort = bookFixtureSort(query);
      const reviewQuery = bookFixtureReviewQuery(kind, query);
      const subject = { id: match![1]!, label: bookSubjectMap.get(match![1]!)!.labels.en! };
      const place = query.get('place') ?? GLOBAL;
      const member = request.headers.has('authorization');
      const following = query.get('following') === '1';
      if (following && (!member || kind !== 'review')) return { status: 403, code: 'forbidden' };
      const matching =
        emptyCommunity(subject.id) || place !== GLOBAL
          ? []
          : matchingBookReviews(
              kind === 'review' ? currentBookReviews(subject.id, member) : threadRows(kind, subject.id, member),
              reviewQuery,
              sort,
            ).filter((row) => !following || row.authorId === harbourShowcaseReviewer.id);
      const scope = `${match?.[1]}:threads:${kind}:${following}:${place}:${sort ?? ''}:${JSON.stringify(reviewQuery ?? {})}`;
      const page =
        following && selected.scenario === 'following-reviews' && !query.has('cursor')
          ? { rows: [], next: opaqueCursor(scope, 'reviews', 0), count: { value: matching.length } }
          : windowOf(
              matching,
              Number(query.get('limit') ?? 6),
              kind === 'review' ? 'reviews' : 'threads',
              query.get('cursor') ?? undefined,
              scope,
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
          numberedClubName(place),
        ),
        ...(following ? { following: true } : {}),
        ...bookReviewThemes(
          matching,
          reviewQuery,
          !following && query.get('reviewTotal') === '1' && !query.get('cursor'),
        ),
        ...(!following &&
        kind === 'review' &&
        query.get('reviewTotal') === '1' &&
        !query.get('cursor') &&
        place === GLOBAL
          ? { reviewTotal: { state: 'exact' as const, value: page.count.value } }
          : {}),
        ...(sort ? { sort } : {}),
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
      const scope = `${match?.[1]}:relations:${property}:${inverse ? 'inverse' : 'forward'}`;
      const bibliography = inverse && match?.[1] === bookAuthor.id && property === 'schema:author' && !type;
      if (bibliography && (selected.scenario === 'bibliography-gap' || selected.scenario === 'bibliography-restart')) {
        // One scanned window holds no publishable rows. Its cursor precedes the first disclosed book.
        const next = opaqueCursor(scope, property, 0);
        if (!query.has('cursor') && !selected.failed) return { status: 200, links: [], next, freshness };
        if (query.get('cursor') === next && selected.scenario === 'bibliography-restart') {
          selected.failed = true;
          return { status: 503, code: 'dependency_unavailable' };
        }
      }
      const page = windowOf(
        relationRows(match![1]!, property, inverse, language(request)).filter(
          (row) => !type || row.summary.types.includes(type),
        ),
        Number(query.get('limit') ?? 12),
        property,
        query.get('cursor') ?? undefined,
        scope,
        bibliography ? 100 : 24,
      );
      return {
        status: 200,
        [inverse ? 'links' : 'relations']: page.rows.map((row) =>
          inverse ? { ...row, statement: row.statement.id } : row,
        ),
        ...(inverse && property === editionProperty ? editionCards(page.rows, language(request)) : {}),
        count: page.count,
        next: page.next,
        freshness,
      };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/threads\/([^/]+)\/reply-lock$/,
    story: ({ match }) => {
      const id = match?.[1];
      if (!id || (!bookDiscussionIds.includes(id) && !editionDiscussionIds.includes(id) && id !== editionDiscussion.id))
        return;
      return { status: 200, __responseBody: { version: null, reason: null, canManage: false } };
    },
  },
  {
    method: 'GET',
    path: workThreadReadPath,
    story: ({ request, match }) => {
      const member = request.headers.has('authorization');
      const thread = [
        ...editionOpenings,
        ...currentBookReviews(book.id, member),
        ...threadRows('discussion', book.id, member),
      ].find((row) => row.id === match?.[1]);
      if (!thread) return;
      const replies = thread.id === editionReply.threadId ? [editionReply] : [];
      if (match?.[3] && replies.some((reply) => reply.id === match[3])) return { status: 200, cursor: null };
      if (match?.[3]) return openingPostLocation(thread, match[3]);
      if (match?.[2] === '/posts') return { status: 200, posts: [thread.firstPost, ...replies], next: null };
      if (!match?.[2]) return { status: 200, thread };
      const page = thread.subjectIds[0]
        ? workThreadReadingPage(thread, bookSummary(thread.subjectIds[0], language(request)))
        : authoredReadingPage(thread, replies, [
            ...bookReviewReaderAuthor(thread.authorId),
            ...bookReviewReaderAuthor(editionReply.authorId),
          ]);
      if (member) {
        page.viewer = { kind: 'account', id: storyAccountId() };
        page.watch = { state: 'unavailable', retryable: true };
        page.currentness.watch = 'unavailable';
      }
      if (thread.kind === 'discussion') prepareLinkedDiscussion(request, page);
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
          target: { family: 'subject', id: id },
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
    path: /^\/v1\/realms\/([^/]+)$/,
    story: ({ match, recordings }) =>
      match?.[1] === bookRealm
        ? {
            status: 200,
            realm: {
              ...(recordings.realm?.realm as object),
              realmId: bookRealm,
              contextId: bookContext,
              address: 'tide-archive',
              title: 'The Tide Archive reading group',
            },
          }
        : undefined,
  },
];
