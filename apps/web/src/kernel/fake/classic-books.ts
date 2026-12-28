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
import type { KernelClient } from '@rezics/client';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { literaryReaderType } from '../../features/catalogue/literary-reader/model';
import type { SubjectPageData } from '../../features/pages/subject';
import type { CommunityKind } from '../../features/pages/subject-community';
import type { FakeRoute } from '../fake-modules';
import { searchExampleDiscussions } from './discussion-selection';
import { createShowcaseSubjectPlan } from './showcase-subject-plan';
import { bodySearch, hostedBookHref } from '../../books/reader/address';
import { afterwordManuscript, releaseStoryChapter } from './hosted-book-release-story';
import { savedStoryChapter } from './book-catalogue-stress';
import { bookFollowRoutes } from './book-follows';
import {
  classicBookDefinitions,
  classicBooks,
  classicFixtureId,
  classicRelationPage,
  classicSubjectRead,
  classicSummary,
  isClassicBookSubject,
  longSerial,
  redChamberChapterId,
} from '../fixtures/classic-books';
import {
  communityAuthor,
  communityCurrentEntry,
  communityThread,
  communityWindow,
  communityThreadPage,
  withShowcaseReviewReport,
} from './subject-community';
import {
  bookFixtureReviewQuery,
  bookFixtureSort,
  bookReviewThemes,
  workReviewVisit,
  workThreadReadingPage,
  bookReviewReaderAuthor,
  atlasShowcaseReviewer,
  harbourShowcaseReviewer,
  chamberReviewExamples,
  matchingBookReviews,
  withBookReviewAuthor,
  ownReviewRoute,
} from './book-review-fixtures';
import { storyAccountId } from './identities';
import { prepareDiscussionControls } from './thread-reading-page';
import { QUESTION, standardRatingQuestion } from './ratings';
import { validRatingUnits } from '../../features/pages/subject-ratings';
import { recordedBookState } from './library-entry-states';

const profile = profileJson as PresentationProfile;
const { digest, release } = classicBookDefinitions;
const showcasePlan = createShowcaseSubjectPlan(release, digest);
const freshness = { consistency: 'eventual', target_seconds: 10, caught_up: true };
const language = (request: Request) => request.headers.get('accept-language')?.split(',')[0]?.trim() ?? 'en';

type AuthoredDocument = NonNullable<
  Awaited<ReturnType<ReturnType<KernelClient['documents']>['get']>>['data']
>['document'];
const synopsisSources = classicBooks.flatMap((work) =>
  Object.entries(work.synopsis).map(([language, text], index) => ({
    id: classicFixtureId(work.id, 400 + index),
    candidateId: classicFixtureId(work.id, 420 + index),
    work,
    language,
    text,
  })),
);
const synopsisCache = new Map<string, Promise<AuthoredDocument>>();

function synopsisDocument(source: (typeof synopsisSources)[number]): Promise<AuthoredDocument> {
  const known = synopsisCache.get(source.id);
  if (known) return known;
  const document = (async (): Promise<AuthoredDocument> => {
    const body = fromPlainText(source.text, 'blocks');
    const bytes = new TextEncoder().encode(serializeDocument(body));
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return {
      id: source.id,
      subjectId: source.work.id,
      candidateId: source.candidateId,
      revision: 1,
      origin: 'account',
      author: communityAuthor.id,
      licence: 'CC0-1.0',
      language: source.language,
      digest: Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join(''),
      availability: 'available',
      body,
    };
  })();
  synopsisCache.set(source.id, document);
  return document;
}

export async function pageSubjectRead(id: string, locale: string, context?: string) {
  const read = classicSubjectRead(id, locale, context);
  function link(href: string, statement: string, placement?: string) {
    (read.subject.statements['rezics:hostedChapter'] ??= []).push({
      id: statement,
      rank: 'normal',
      property: { id: 'rezics:hostedChapter', data_type: 'string' },
      value: { type: 'value', content: href },
      qualifiers: placement
        ? [
            {
              property: { id: 'rezics:chapterPlacement', data_type: 'string' },
              value: { type: 'value', content: placement },
            },
          ]
        : [],
      references: [
        {
          hash: href,
          parts: [
            {
              property: { id: 'schema:url', data_type: release.properties['schema:url']!.datatype },
              value: { type: 'value', content: 'https://rezics.invalid' + href },
            },
          ],
        },
      ],
      rezics: { release: digest, revision: 1 },
    });
  }
  // Only the first catalogue chapter has an editorial match, despite similar titles in the hosted book.
  if (id === redChamberChapterId(1)) {
    const reading = await savedStoryChapter(chamber.id, 1, new Request('https://rezics.invalid/'));
    if (reading)
      link(
        hostedBookHref(reading.publication.catalogueId, 'en', {
          view: 'chapter',
          release: reading.publication.revisionId,
          occurrence: reading.metadata.occurrenceId,
          ...bodySearch(reading.metadata.target),
          ...(reading.metadata.bodyLanguage ? { bodyLanguage: reading.metadata.bodyLanguage } : {}),
        }),
        classicFixtureId(chamber.id, 740),
      );
  }
  // One Post, two cited revisions and an unbound opening excerpt. Only one of
  // the identically titled afterwords links to a manuscript.
  for (const [chapter, placement, edition] of [
    [2003, 2006, 'earlier'],
    [2003, 2016, 'current'],
    [2005, 2017, 'manuscript'],
  ] as const) {
    if (id === longSerial.chapter(chapter)) {
      const { identity, occurrence } =
        edition === 'manuscript' ? await afterwordManuscript() : await releaseStoryChapter(edition);
      link(
        hostedBookHref(identity.catalogueId, 'en', {
          view: 'chapter',
          release: identity.revisionId,
          occurrence: occurrence.occurrenceId,
          ...bodySearch(occurrence.target),
          bodyLanguage: occurrence.selectedLanguage,
        }),
        longSerial.membership(placement + 2000),
        longSerial.membership(placement),
      );
    }
  }
  const sources = synopsisSources.filter((source) => source.work.id === id);
  if (!sources.length) return read;
  const documents = await Promise.all(sources.map(synopsisDocument));
  const property = { id: 'schema:abstract', data_type: release.properties['schema:abstract']!.datatype };
  return {
    ...read,
    subject: {
      ...read.subject,
      statements: {
        ...read.subject.statements,
        [property.id]: documents.map((document) => ({
          id: document.candidateId,
          property,
          rank: 'normal' as const,
          value: {
            type: 'value' as const,
            content: { language: document.language, document: document.id, digest: document.digest },
          },
          qualifiers: [],
          references: [],
          rezics: { release: digest, revision: 1 },
        })),
      },
    },
    documents: Object.fromEntries(documents.map((document) => [document.candidateId, document])),
  };
}

const bookComments: Record<string, readonly [string, string]> = {
  'dream-of-the-red-chamber': [
    'A family seen from inside its household',
    'The garden brings different generations together before the novel begins to pull them apart. I kept returning to the poems and the ordinary conversations between the larger family scenes.\n\nThe younger characters can speak to each other in ways that would be impossible in front of their elders. That makes the garden feel like a place with rules of its own.\n\nA shared errand can put two people on equal footing just long enough for a conversation. Later, someone remembers who was present and tells the story in a different way. I kept noticing those changes on rereading. They made the small scenes in the garden as consequential as the formal visits. The little misunderstandings matter because the novel gives even a hurried remark time to come back.\n\nThe household looks different when the poems lead the way back into the novel.',
  ],
  'war-and-peace': [
    'The shifts between drawing rooms and battlefields',
    'The novel changes scale so quickly that a conversation can overturn the certainty of a battlefield account. The effect is strongest when Pierre tries to reconcile what he has read with what he has seen.',
  ],
  'les-miserables': [
    'What mercy changes',
    'The Bishop’s encounter with Valjean gives the book a question it keeps returning to. Javert tells us what the law demands, while the people Valjean meets ask what responsibility demands.',
  ],
  ulysses: [
    'The city is a way into the book',
    'Following Bloom from place to place made the changes of style easier to read. The recurring streets and small errands give the formal experiments somewhere to return.',
  ],
};

const comments = {
  state: 'current',
  cohort: 'public',
  count: { kind: 'exact', value: 0 },
  lastActivityAt: null,
  source: { epoch: 1, position: '1' },
} as const;

const openingThreads = classicBooks.flatMap((book) => {
  const subject = { id: book.id, label: book.title.en! };
  const chamber = book.key === 'dream-of-the-red-chamber';
  const [title, text] = bookComments[book.key]!;
  const entries = [
    { kind: 'review' as const, title, text, units: chamber ? 17 : null, ids: [500, 510, 520], author: 0 },
    {
      kind: 'discussion' as const,
      title: `Reading ${subject.label} together`,
      text: 'Which scene would you bring to a first reading-group meeting, and which edition are you reading?',
      units: null,
      ids: [501, 511, 521],
      author: 0,
    },
    ...(chamber
      ? chamberReviewExamples.map((example, index) => {
          const firstId = 2000 + index * 3;
          return { kind: 'review' as const, ...example, ids: [firstId, firstId + 1, firstId + 2], author: index + 1 };
        })
      : []),
  ];
  return entries.map(({ kind, title, text, units, ids, author }) => {
    const row = withBookReviewAuthor(communityThread(kind, false, subject), author);
    const id = classicFixtureId(book.id, ids[0]!);
    // Replies lift the featured review above later publications. Two openings tie at the page boundary.
    const createdAt = new Date(Date.UTC(2026, 9, author === 0 ? 15 : 25 - (author === 7 ? 6 : author))).toISOString();
    const vote = units === null ? null : { questionId: QUESTION, units, revision: 1 };
    return {
      ...row,
      createdAt,
      id,
      title,
      licence: 'CC0-1.0',
      viewerReaction: null,
      ...(row.card?.state === 'current'
        ? { card: { ...row.card, comments, currentness: { ...row.card.currentness, comments: 'current' as const } } }
        : {}),
      ...(kind === 'review'
        ? {
            reviewContext: {
              target: {
                state: 'available' as const,
                subject: { id: subject.id, kind: 'schema:Book', label: classicSummary(subject.id).label },
              },
              citation: vote
                ? {
                    state: 'available' as const,
                    question: standardRatingQuestion,
                    units: vote.units,
                    voteRevision: vote.revision,
                  }
                : { state: 'absent' as const },
            },
          }
        : {}),
      firstPost: {
        ...row.firstPost,
        createdAt,
        id: classicFixtureId(book.id, ids[1]!),
        threadId: id,
        revisionId: classicFixtureId(book.id, ids[2]!),
        body: fromPlainText(text, 'blocks'),
        licence: 'CC0-1.0',
        voteCitation: vote,
      },
    };
  });
});

const chamber = classicBooks.find((book) => book.key === 'dream-of-the-red-chamber')!;
const chamberSubject = { id: chamber.id, label: chamber.title.en! };
export const chamberReviewId = classicFixtureId(chamber.id, 7100);
const chamberPostId = (revision: number) => classicFixtureId(chamber.id, 7101 + revision);
export const chamberRealm = {
  id: classicFixtureId(chamber.id, 7000),
  title: 'Red Chamber Reading Circle',
  visibility: 'public' as const,
  official: true,
  includeInFeed: true,
};
const poetryAnswer = {
  postId: classicFixtureId(chamber.id, 7013),
  revisionId: classicFixtureId(chamber.id, 7014),
  excerpt: 'My edition translates the names. I keep a bookmark with each poet’s everyday name beside their pen name.',
};
const poetryActivity = {
  ...comments,
  count: { ...comments.count, value: 1 },
  lastActivityAt: '2026-10-27T10:00:00.000Z',
};
const chamberQuestions = [
  {
    suffix: 7001,
    title: 'Which chapter introduces the Grand View Garden?',
    text: 'I am comparing two editions and would like a chapter reference.',
    createdAt: '2026-10-26T00:00:00.000Z',
  },
  {
    suffix: 7010,
    title: 'Do your editions translate the names in the poetry club?',
    text: 'My edition gives the poets new names. How do you keep track of who wrote each poem?',
    createdAt: '2026-10-27T00:00:00.000Z',
  },
  {
    suffix: 7020,
    title: 'Where can I find a family tree without spoilers?',
    text: 'I have just reached the first visit to the Jia household and want to follow the two branches.',
    createdAt: '2026-10-25T00:00:00.000Z',
  },
  {
    suffix: 7030,
    title: 'Which translation keeps the wordplay in the opening couplet?',
    text: 'I would like to compare how different translators handle truth and illusion.',
    createdAt: '2026-10-10T00:00:00.000Z',
  },
  {
    suffix: 7040,
    title: 'Is there a bilingual edition with notes beside the poems instead of at the end of each volume?',
    text: 'Turning to the endnotes interrupts the rhythm when we read aloud.',
    createdAt: '2026-10-10T00:00:00.000Z',
  },
  {
    suffix: 7050,
    title: 'Where does the story of the stone reappear?',
    text: 'Our reading group wants to trace the framing story across the first volume.',
    createdAt: '2026-10-11T00:00:00.000Z',
  },
].map(({ suffix, title, text, createdAt }, author) => {
  const thread = withBookReviewAuthor(communityThread('discussion', false, chamberSubject), author);
  const id = classicFixtureId(chamber.id, suffix);
  return {
    ...thread,
    id,
    question: true as const,
    title,
    createdAt,
    licence: 'CC0-1.0',
    viewerReaction: null,
    ...(thread.card?.state === 'current'
      ? {
          card: {
            ...thread.card,
            ...(suffix === 7010 ? { acceptedAnswer: poetryAnswer, comments: poetryActivity } : { comments }),
            currentness: { ...thread.card.currentness, comments: 'current' as const },
          },
        }
      : {}),
    firstPost: {
      ...thread.firstPost,
      id: classicFixtureId(chamber.id, suffix + 1),
      threadId: id,
      createdAt,
      revisionId: classicFixtureId(chamber.id, suffix + 2),
      licence: 'CC0-1.0',
      body: fromPlainText(text, 'blocks'),
    },
  };
});
const poetryQuestion = chamberQuestions.find((row) => row.id === classicFixtureId(chamber.id, 7010))!;
const poetryReply = {
  ...poetryQuestion.firstPost,
  id: poetryAnswer.postId,
  authorId: harbourShowcaseReviewer.id,
  revisionId: poetryAnswer.revisionId,
  createdAt: poetryActivity.lastActivityAt,
  subjectIds: [],
  body: fromPlainText(poetryAnswer.excerpt, 'blocks'),
};
// The exact answer reader and preview keep the earlier reply when its author edits the list entry.
const revisedPoetryReply = {
  ...poetryReply,
  revisionId: classicFixtureId(chamber.id, 7015),
  revisedAt: '2026-10-28T08:00:00.000Z',
  body: fromPlainText('I added a third column to the bookmark for the poems each person wrote.', 'blocks'),
};
const featuredReview = openingThreads.find((row) => row.id === classicFixtureId(chamber.id, 500))!;
const replyPageSize = 20;
const featuredReplies = [
  {
    author: atlasShowcaseReviewer,
    text: 'I read the poems twice. The second time I tried to guess who wrote each one before looking at the name.',
    votes: 12,
  },
  {
    author: communityAuthor,
    text: 'Did you recognise Daiyu? Her crabapple poem was the first one I could pick out.',
    parent: 0,
    votes: 5,
  },
  {
    author: harbourShowcaseReviewer,
    text: 'The errands stood out to me too. A maid carrying a cup of tea gets to hear both sides of an argument.',
    votes: 8,
  },
].map(({ author, text, votes, parent }, index) => ({
  ...featuredReview.firstPost,
  id: classicFixtureId(chamber.id, 910 + index),
  route: index + 2,
  revisionId: classicFixtureId(chamber.id, 920 + index),
  authorId: author.id,
  createdAt: `2026-10-25T0${index + 1}:00:00.000Z`,
  parentId: parent === undefined ? null : classicFixtureId(chamber.id, 910 + parent),
  subjectIds: [],
  voteCitation: null,
  body: fromPlainText(text, 'blocks'),
  reactions: { upvote: votes },
  viewerReaction: null,
}));

function reviewConversation(id?: string) {
  if (id === featuredReview.id) return { thread: featuredReview, replies: selectedVisit.replies };
  const thread = selectedVisit.review?.thread;
  if (thread && id === thread.id) return { thread, replies: selectedVisit.publishedReplies };
}

function reviewActivity(replies: typeof featuredReplies) {
  return {
    ...comments,
    count: { kind: 'exact' as const, value: replies.length },
    lastActivityAt: replies.at(-1)?.createdAt ?? null,
  };
}

function withReplyCount<T extends ReturnType<typeof communityThread>>(thread: T) {
  const conversation = reviewConversation(thread.id);
  if (!conversation || thread.card?.state !== 'current') return thread;
  return { ...thread, card: { ...thread.card, comments: reviewActivity(conversation.replies) } };
}

function currentOpenings(): ReturnType<typeof communityThread>[] {
  const published = selectedVisit.review?.thread;
  return published ? [published, ...openingThreads] : openingThreads;
}

function communityThreads() {
  return [...currentOpenings(), ...chamberQuestions];
}
const chamberQuoteId = classicFixtureId(chamber.id, 7004);
const chamberQuoteSource = {
  id: classicFixtureId(chamber.id, 7005),
  candidateId: classicFixtureId(chamber.id, 7006),
  work: chamber,
  language: 'zh-Hant',
  text: '假作真時真亦假，無為有處有還無。',
};
const chamberQuoteLabel = 'Truth within illusion';
const chamberQuotation = {
  kind: 'quotation' as const,
  id: chamberQuoteId,
  label: chamberQuoteLabel,
  publishedAt: '2026-10-25T00:00:00.000Z',
};

async function chamberQuotationRead(locale: string, context?: string) {
  const read = classicSubjectRead(chamber.id, locale, context);
  const property = { id: 'schema:text', data_type: release.properties['schema:text']!.datatype };
  const document = await chamberQuotationDocument();
  return {
    ...read,
    summary: null,
    related: { [chamber.id]: { type: read.subject.type, labels: read.subject.labels } },
    subject: {
      ...read.subject,
      id: chamberQuoteId,
      type: 'schema:Quotation',
      labels: { en: chamberQuoteLabel, 'zh-Hant': '假作真時真亦假' },
      descriptions: {},
      statements: {
        'schema:about': [
          {
            id: classicFixtureId(chamber.id, 7007),
            property: { id: 'schema:about', data_type: 'wikibase-item' },
            rank: 'normal',
            value: { type: 'value', content: chamber.id },
            qualifiers: [],
            references: [],
            rezics: { release: digest, revision: 1 },
          },
        ],
        [property.id]: [
          {
            id: document.candidateId,
            property,
            rank: 'normal',
            value: {
              type: 'value',
              content: { language: document.language, document: document.id, digest: document.digest },
            },
            qualifiers: [],
            references: [
              {
                hash: 'sha256:chamber-quotation-source',
                parts: [
                  {
                    property: { id: 'schema:citation', data_type: 'wikibase-item' },
                    value: { type: 'value', content: chamber.id },
                  },
                ],
              },
            ],
            rezics: { release: digest, revision: 1 },
          },
        ],
      },
    },
  };
}

async function chamberQuotationDocument() {
  return { ...(await synopsisDocument(chamberQuoteSource)), subjectId: chamberQuoteId };
}

function classicCommunityThreads(subject: { id: string; label: string }, filter: string) {
  const { id } = subject;
  return communityThreads().flatMap((thread) => {
    if (!thread.subjectIds.includes(id)) return [];
    const kind = 'question' in thread && thread.question ? 'question' : thread.kind;
    if (filter !== 'all' && filter !== kind) return [];
    const context = communityThreadPage(thread.kind, subject, [], null, PAGE_GLOBAL_CONTEXT).context;
    return [
      {
        kind,
        source: 'direct',
        thread: withReplyCount(thread),
        context,
        publishedAt: thread.createdAt,
        ...(thread.kind === 'discussion'
          ? {
              activity:
                thread.id === poetryQuestion.id
                  ? {
                      replyStatus: 'answered',
                      latestReply: { postId: poetryReply.id, at: poetryActivity.lastActivityAt },
                    }
                  : { replyStatus: 'no-replies' },
            }
          : {}),
      },
    ];
  });
}

function classicCommunityVisit(id: string, request: Request) {
  const params = new URL(request.url).searchParams;
  const filter = params.get('kind') ?? 'all';
  const limit = Math.max(1, Math.min(20, Number(params.get('limit')) || 20));
  const subject = { id, label: classicSummary(id, language(request)).label.value };
  const threadRows = classicCommunityThreads(subject, filter);
  const quotes = id === chamber.id && (filter === 'all' || filter === 'quotation') ? [chamberQuotation] : [];
  const { entries, prefix } = communityWindow(params, id, filter, limit, [...threadRows, ...quotes]);
  const cursor = params.get('cursor');
  const start = cursor?.startsWith(prefix) ? Number(cursor.slice(prefix.length)) : cursor ? NaN : 0;
  if (!Number.isInteger(start) || start < 0 || start > entries.length) return { status: 400, code: 'invalid_cursor' };
  return {
    status: 200,
    entries: entries.slice(start, start + limit),
    next: start + limit < entries.length ? `${prefix}${start + limit}` : null,
    entry: communityCurrentEntry(
      'discussion',
      subject,
      PAGE_GLOBAL_CONTEXT,
      request.headers.has('authorization') ? 'allowed' : 'sign-in',
    ),
  };
}

function reviewFavoriteKey(threadId: string) {
  return `${storyAccountId()}:${threadId}`;
}

function threadPage(
  id: string,
  kind: CommunityKind,
  place: string,
  limit: number,
  cursor?: string,
  reviewQuery?: SubjectReviewQuery,
  member = false,
  sort?: SubjectThreadSort,
  locale = 'en',
) {
  const summary = classicSummary(id);
  const subject = { id, label: summary.label.value };
  const rows =
    place === PAGE_GLOBAL_CONTEXT
      ? matchingBookReviews(
          currentOpenings().filter((thread) => thread.kind === kind && thread.subjectIds.includes(id)),
          reviewQuery,
          sort,
        )
      : [];
  const prefix = `classic:${id}:threads:${kind}:${place}:${sort ?? ''}:${reviewQuery ? encodeURIComponent(JSON.stringify(reviewQuery)) + ':' : ''}`;
  const requested = cursor?.startsWith(prefix) ? Number(cursor.slice(prefix.length)) : NaN;
  const offset = cursor
    ? Number.isSafeInteger(requested) && requested > 0
      ? Math.min(requested, rows.length)
      : rows.length
    : 0;
  return {
    ...communityThreadPage(
      kind,
      subject,
      rows.slice(offset, offset + limit).map((row) => withShowcaseReviewReport(withReplyCount(row), member)),
      offset + limit < rows.length ? `${prefix}${offset + limit}` : null,
      place,
      kind === 'review' &&
        (summary.type === 'schema:Book' || summary.type === 'schema:Chapter') &&
        (place === PAGE_GLOBAL_CONTEXT || (id === chamber.id && place === chamberRealm.id))
        ? communityCurrentEntry(kind, subject, place, member ? 'allowed' : 'sign-in')
        : undefined,
    ),
    ...(kind === 'review' && place === PAGE_GLOBAL_CONTEXT ? bookReviewThemes(rows, reviewQuery, !cursor, locale) : {}),
    ...(kind === 'review' && !cursor && place === PAGE_GLOBAL_CONTEXT
      ? { reviewTotal: { state: 'exact' as const, value: rows.length } }
      : {}),
    ...(sort ? { sort } : {}),
    ...(reviewQuery ? { reviewQuery } : {}),
  };
}

function relations(
  id: string,
  property: string,
  inverse: boolean,
  locale: string,
  limit: number,
  cursor?: string,
  query?: URLSearchParams,
) {
  return { ...classicRelationPage(id, property, inverse, locale, limit, cursor, query), freshness };
}

type PageInput = {
  target: { subject?: string; view?: View; realm?: string; sort?: SubjectThreadSort; reviewQuery?: SubjectReviewQuery };
  languages?: string[];
  continuation?: PageContinuation;
  stream?: string;
};

export async function classicBookPage(
  { target, languages, continuation, stream }: PageInput,
  locale = languages?.[0] ?? 'en',
  member = false,
) {
  const id = target.subject;
  if (!isClassicBookSubject(id)) return;
  const read = await pageSubjectRead(id, locale, target.realm);
  const type = read.subject.type;
  const view = target.view ?? 'overview';
  const page = resolveCatalogueSubjectView(profile, release, type, view);
  if (!page) return;
  const { resolved, views } = page;
  const context: NonNullable<SubjectPageData['context']> = target.realm
    ? { id: target.realm, population: { kind: 'realm', id: target.realm, title: 'World Literature' } }
    : { id: PAGE_GLOBAL_CONTEXT, population: { kind: 'global' } };
  const { document, plan, directions, streams, selected } = showcasePlan(
    read.subject,
    view,
    resolved.document,
    {
      subject: id,
      context,
      ...(view === 'overview' && literaryReaderType(type, release.types[type]!.bases)
        ? { literaryReviewPreview: true }
        : {}),
      ...(continuation ? { continuation } : {}),
      ...(target.sort ? { sort: target.sort } : {}),
      ...(target.reviewQuery ? { reviewQuery: target.reviewQuery } : {}),
    },
    stream,
  );
  const reads: SubjectPageData['reads'] = {};
  for (const [key, descriptor] of Object.entries(plan.reads)) {
    if (descriptor.kind === 'subject') {
      reads[key] = { status: 200, body: read };
    } else if (descriptor.kind === 'relatedWorks') {
      reads[key] = { status: 200, body: { items: [], next: null } };
    } else if (descriptor.kind === 'links' || descriptor.kind === 'relations') {
      const inverse = descriptor.kind === 'links';
      reads[key] =
        selected && selected !== key
          ? { status: 204, body: null }
          : {
              status: 200,
              body: relations(id, descriptor.property, inverse, locale, descriptor.limit, descriptor.cursor),
            };
    } else if (selected && selected !== key) {
      reads[key] = { status: 204, body: null };
    } else if (descriptor.kind === 'subjectThreads') {
      reads[key] = {
        status: 200,
        body: threadPage(
          id,
          descriptor.threadKind,
          descriptor.place,
          descriptor.limit,
          descriptor.cursor,
          descriptor.reviewQuery,
          member,
          descriptor.sort,
          locale,
        ),
      };
    } else if (descriptor.kind === 'collections') {
      reads[key] = { status: 200, body: { collections: [], count: { value: 0, exact: true }, next: null } };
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
    catalogue: { state: 'released', type, digest, definitions: release, directions },
    reads,
    ...(continuation ? { continuation } : {}),
  } satisfies SubjectPageData;
}

function freshLibraryEntries() {
  return new Map(
    classicBooks.map(({ id }) => [
      id,
      {
        state: recordedBookState('active')!,
        audience: 'private' as 'private' | 'public',
        revision: 1,
        incarnationId: classicFixtureId(id, 970),
      },
    ]),
  );
}
function classicBookVisit(writing = false) {
  const votes = new Map<string, { units: number; revision: number; audience: 'public' | 'private' }>();
  return {
    libraryEntries: freshLibraryEntries(),
    replies: [...featuredReplies],
    publishedReplies: [] as typeof featuredReplies,
    sent: new Map<string, (typeof featuredReplies)[number]>(),
    follows: new Set<string>(),
    votes,
    review: writing
      ? workReviewVisit(chamberSubject, chamberReviewId, chamberPostId, (question) =>
          question === QUESTION ? votes.get(chamber.id) : undefined,
        )
      : undefined,
    watches: new Set<string>(),
    favorites: new Map<string, { id: string; audience: 'public' | 'private' }>(),
  };
}

let selectedVisit = classicBookVisit();

let heldReviewPage: { started: () => void; wait: Promise<void>; release: () => void } | undefined;

export function holdClassicBookReviewPage() {
  heldReviewPage?.release();
  const started = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  const hold = {
    started: () => started.resolve(),
    wait: gate.promise,
    release: () => {
      gate.resolve();
      if (heldReviewPage === hold) heldReviewPage = undefined;
    },
  };
  heldReviewPage = hold;
  return { started: started.promise, release: hold.release };
}

export function prepareUntrackedClassics() {
  const release = prepareClassicBookFixture();
  selectedVisit.libraryEntries.clear();
  return release;
}

export function prepareClassicBookFixture() {
  const visit = classicBookVisit(true);
  selectedVisit = visit;
  return () => {
    if (selectedVisit !== visit) return;
    heldReviewPage?.release();
    selectedVisit = classicBookVisit();
  };
}

export function prepareChamberReview() {
  const release = prepareClassicBookFixture();
  selectedVisit.votes.set(chamber.id, { units: 19, revision: 1, audience: 'private' });
  return release;
}

/** A different tab published after this writer opened the form. */
export function publishEarlierChamberReview() {
  selectedVisit.review?.publish({
    title: 'The garden in winter',
    body: fromPlainText('The garden feels different after the first snowfall.', 'blocks'),
  });
}

const libraryAnswer: NonNullable<FakeRoute['story']> = async ({ request, match }) => {
  const id = match?.[1];
  if (!isClassicBookSubject(id) || classicSummary(id).type !== 'schema:Book') return;
  if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
  const visit = selectedVisit.libraryEntries;
  const previous = visit.get(id);
  if (request.method === 'DELETE') {
    visit.delete(id);
    return {
      status: 204,
      headers: {
        'Library-Entry-Deletion-Id': classicFixtureId(id, 980),
        'Library-Entry-Deletion-Revision': String((previous?.revision ?? 0) + 1),
      },
    };
  }
  if (request.method === 'PUT') {
    const { state, audience } = (await request.json()) as { state: string; audience?: 'private' | 'public' };
    visit.set(id, {
      state,
      audience: audience ?? previous?.audience ?? 'private',
      revision: (previous?.revision ?? 0) + 1,
      incarnationId: previous?.incarnationId ?? crypto.randomUUID(),
    });
  }
  const entry = visit.get(id);
  if (!entry) return { status: 404, code: 'not_found' };
  return {
    status: 200,
    libraryEntry: {
      subjectId: id,
      ...entry,
      createdAt: '2026-10-20T12:00:00.000Z',
      updatedAt: '2026-11-10T12:00:00.000Z',
      subject: classicSummary(id, language(request)),
    },
  };
};

const voteAnswer: NonNullable<FakeRoute['story']> = async ({ request, match }) => {
  const id = match?.[1];
  if (!isClassicBookSubject(id) || classicSummary(id).type !== 'schema:Book' || match?.[2] !== QUESTION) return;
  if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
  const { votes } = selectedVisit;
  if (request.method === 'DELETE') {
    votes.delete(id);
    return { status: 204 };
  }
  if (request.method === 'PUT') {
    const { units, audience } = (await request.json()) as { units: number; audience?: 'public' | 'private' };
    if (!validRatingUnits(units, standardRatingQuestion.scale)) return { status: 422, code: 'invalid_rating' };
    votes.set(id, {
      units,
      audience: audience ?? votes.get(id)?.audience ?? 'private',
      revision: (votes.get(id)?.revision ?? 0) + 1,
    });
  }
  const vote = votes.get(id);
  return vote ? { status: 200, ...vote, at: '2026-11-10T12:00:00.000Z' } : { status: 404, code: 'not_found' };
};

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: /^\/v1\/subjects\/([^/]+)\/community-search$/,
    story: ({ request, match }) => {
      const id = match?.[1];
      if (!isClassicBookSubject(id)) return;
      const subject = { id, label: classicSummary(id, language(request)).label.value };
      return searchExampleDiscussions(
        request,
        (params, kind) => communityWindow(params, id, kind, 20, classicCommunityThreads(subject, kind)),
        (thread) =>
          reviewConversation(thread.id)?.replies ?? (thread.id === poetryQuestion.id ? [revisedPoetryReply] : []),
      );
    },
  },
  ownReviewRoute((id) => (isClassicBookSubject(id) ? currentOpenings() : undefined)),
  { method: 'GET', path: '/v1/subjects:suggest', story: ({ request }) => selectedVisit.review?.suggest(request) },
  { method: 'POST', path: '/v1/threads', story: ({ request }) => selectedVisit.review?.create(request) },
  {
    method: 'POST',
    path: `/v1/posts/${chamberPostId(0)}/revisions`,
    story: ({ request }) => selectedVisit.review?.revise(request),
  },
  ...bookFollowRoutes(isClassicBookSubject, () => selectedVisit.follows),
  ...(['GET', 'PUT', 'DELETE'] as const).map((method): FakeRoute => ({
    method,
    path: /^\/v1\/subjects\/([^/]+)\/ratings\/([^/]+)\/vote$/,
    story: voteAnswer,
  })),
  {
    method: 'GET',
    path: /^\/v1\/libraryEntries\/([^/]+)\/personal$/,
    story: ({ request, match }) => {
      const id = match?.[1];
      if (!isClassicBookSubject(id) || classicSummary(id).type !== 'schema:Book') return;
      if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
      if (!selectedVisit.libraryEntries.has(id)) return { status: 404, code: 'not_found' };
      return {
        status: 200,
        personalEntry: {
          subjectId: id,
          annotationRevision: 0,
          annotationUpdatedAt: null,
          note: null,
          priority: null,
          sourceObservations: [],
        },
      };
    },
  },
  ...(['copies', 'progressSessions', 'libraryLabelAssignments'] as const).map((resource): FakeRoute => ({
    method: 'GET',
    path: `/v1/${resource}`,
    story: ({ request }) => {
      const id = new URL(request.url).searchParams.get('subjectId');
      if (!isClassicBookSubject(id ?? undefined)) return;
      if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
      return { status: 200, [resource === 'libraryLabelAssignments' ? 'assignments' : resource]: [], next: null };
    },
  })),
  ...(['GET', 'PUT', 'DELETE'] as const).map((method): FakeRoute => ({
    method,
    path: /^\/v1\/libraryEntries\/([^/]+)$/,
    story: libraryAnswer,
  })),
  {
    method: 'POST',
    path: '/v1/pages:read',
    story: async ({ request }) => {
      const input = (await request.json()) as PageInput;
      const page = await classicBookPage(
        input,
        input.languages?.[0] ?? language(request),
        request.headers.has('authorization'),
      );
      if (page && input.target.view === 'reviews' && heldReviewPage) {
        const held = heldReviewPage;
        held.started();
        await held.wait;
      }
      return page ? { status: 200, ...page } : undefined;
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/documents\/([^/]+)$/,
    story: async ({ match }) => {
      if (match?.[1] === chamberQuoteSource.id) return { status: 200, document: await chamberQuotationDocument() };
      const source = synopsisSources.find((item) => item.id === match?.[1]);
      if (source) return { status: 200, document: await synopsisDocument(source) };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)$/,
    story: async ({ request, match }) => {
      const id = match?.[1];
      if (id === chamberQuoteId)
        return {
          status: 200,
          ...(await chamberQuotationRead(
            language(request),
            new URL(request.url).searchParams.get('context') ?? undefined,
          )),
        };
      if (isClassicBookSubject(id)) return { status: 200, ...(await pageSubjectRead(id, language(request))) };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/reactions$/,
    story: ({ match }) => (isClassicBookSubject(match?.[1]) ? { status: 200, counts: [], watermark: null } : undefined),
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/reaction$/,
    story: ({ request, match }) => {
      if (!isClassicBookSubject(match?.[1])) return;
      return request.headers.has('authorization') ? { status: 200, kind: null } : { status: 401, code: 'unauthorized' };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/community$/,
    story: ({ request, match }) => {
      const id = match?.[1];
      if (isClassicBookSubject(id)) return classicCommunityVisit(id, request);
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/community-realms$/,
    story: ({ request, match }) => {
      const id = match?.[1];
      if (!isClassicBookSubject(id)) return;
      if (new URL(request.url).searchParams.has('cursor')) return { status: 400, code: 'invalid_cursor' };
      return { status: 200, realms: id === chamber.id ? [chamberRealm] : [], next: null };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/(links|relations|threads|collections)$/,
    story: ({ request, match }) => {
      const id = match?.[1];
      if (!isClassicBookSubject(id)) return;
      const query = new URL(request.url).searchParams;
      const target = match?.[2];
      if (target === 'collections')
        return { status: 200, collections: [], count: { value: 0, exact: true }, next: null };
      if (target === 'threads' && id === chamber.id && query.get('place') === chamberRealm.id) {
        const kind = query.get('kind') === 'review' ? 'review' : 'discussion';
        const result = communityThreadPage(kind, chamberSubject, [], null, chamberRealm.id);
        const entry = communityCurrentEntry(
          kind,
          chamberSubject,
          chamberRealm.id,
          request.headers.has('authorization') ? 'allowed' : 'sign-in',
        );
        return {
          status: 200,
          ...result,
          entry: {
            ...entry,
            policy: {
              ...entry.policy,
              community: {
                realmId: chamberRealm.id,
                contextId: null,
                name: chamberRealm.title,
                description: 'A slow read of the novel, one chapter at a time.',
                avatar: { state: 'none', value: null },
                banner: { state: 'none', value: null },
                members: { state: 'unknown', count: null, version: null },
                rules: { state: 'none', value: null },
                join: { membership: request.headers.has('authorization') ? 'member' : 'unknown', action: null },
              },
            },
          },
          context: { ...result.context, place: { ...result.context.place, title: chamberRealm.title } },
        };
      }
      if (target === 'threads')
        return {
          status: 200,
          ...threadPage(
            id,
            query.get('kind') === 'review' ? 'review' : 'discussion',
            query.get('place') ?? PAGE_GLOBAL_CONTEXT,
            Math.max(1, Math.min(24, Number(query.get('limit')) || 6)),
            query.get('cursor') ?? undefined,
            bookFixtureReviewQuery(query.get('kind') ?? 'discussion', query),
            request.headers.has('authorization'),
            bookFixtureSort(query),
            language(request),
          ),
        };
      const limit = Math.max(1, Math.min(24, Number(query.get('limit')) || 12));
      return {
        status: 200,
        ...relations(
          id,
          query.get('property') ?? '',
          target === 'links',
          query.get('language') ?? language(request),
          limit,
          query.get('cursor') ?? undefined,
          query,
        ),
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/contentFavorites/states',
    story: ({ request }) => {
      const query = new URL(request.url).searchParams;
      const threadId = query.get('family') === 'thread' ? query.get('id') : null;
      if (!threadId || !currentOpenings().some((row) => row.id === threadId)) return;
      if (!request.headers.has('authorization')) return { status: 401 };
      const selected = selectedVisit.favorites.get(reviewFavoriteKey(threadId)) ?? null;
      return {
        status: 200,
        available: true,
        favorite: selected,
        posts: [],
      };
    },
  },
  {
    method: 'PUT',
    path: '/v1/contentFavorites/target',
    story: async ({ request }) => {
      const { target } = (await request.json()) as { target: { family: string; id: string } };
      const threadId = target.family === 'thread' ? target.id : null;
      const audience = 'private' as const;
      if (!threadId || !currentOpenings().some((row) => row.id === threadId)) return;
      if (!request.headers.has('authorization')) return { status: 401 };
      const key = reviewFavoriteKey(threadId);
      const copy = selectedVisit.favorites.get(key) ?? { id: crypto.randomUUID(), audience };
      selectedVisit.favorites.set(key, copy);
      return { status: 200, id: copy.id };
    },
  },
  {
    method: 'POST',
    path: /^\/v1\/contentFavorites\/([^/]+)\/remove$/,
    story: async ({ request, match }) => {
      if (!request.headers.has('authorization')) return { status: 401 };
      for (const [key, { id }] of selectedVisit.favorites) {
        if (id !== match?.[1] || !key.startsWith(`${storyAccountId()}:`)) continue;
        if (((await request.json()) as { expectedNote: string | null }).expectedNote !== null) return { status: 409 };
        selectedVisit.favorites.delete(key);
        return { status: 200 };
      }
    },
  },
  ...(['GET', 'PUT', 'DELETE'] as const).map((method): FakeRoute => ({
    method,
    path: /^\/v1\/threads\/([^/]+)\/watch$/,
    story: ({ request, match }) => {
      if (!currentOpenings().some((row) => row.id === match?.[1])) return;
      if (!request.headers.has('authorization')) return { status: 401 };
      const key = `${storyAccountId()}:${match?.[1]}`;
      if (method === 'GET') return { status: 200, watching: selectedVisit.watches.has(key) };
      if (method === 'PUT') selectedVisit.watches.add(key);
      else selectedVisit.watches.delete(key);
      return { status: 204 };
    },
  })),
  {
    method: 'GET',
    path: `/v1/threads/${poetryQuestion.id}/reply-lock`,
    story: () => ({ status: 200, __responseBody: { version: null, reason: null, canManage: false } }),
  },
  {
    method: 'GET',
    path: `/v1/posts/${poetryAnswer.postId}/revisions/${poetryAnswer.revisionId}`,
    story: () => ({ status: 200, post: poetryReply }),
  },
  {
    method: 'GET',
    path: /^\/v1\/threads\/([^/]+)\/posts\/([^/]+)\/location$/,
    story: ({ match }) => {
      if (match?.[1] === poetryQuestion.id && match[2] === poetryReply.id) return { status: 200, cursor: null };
      const conversation = reviewConversation(match?.[1]);
      if (!conversation) return;
      if (match?.[2] === conversation.thread.firstPost.id) return { status: 200, cursor: null };
      const index = conversation.replies.findIndex((post) => post.id === match?.[2]);
      if (index === -1) return { status: 404, code: 'not_found' };
      const start = index - (index % replyPageSize);
      return { status: 200, cursor: start ? String(start) : null };
    },
  },
  {
    method: 'POST',
    path: /^\/v1\/threads\/([^/]+)\/posts$/,
    story: async ({ request, match }) => {
      const conversation = reviewConversation(match?.[1]);
      if (!conversation) return;
      if (!request.headers.has('authorization')) return { status: 401, code: 'authentication_required' };
      const { replies, thread } = conversation;
      const { sent } = selectedVisit;
      const intent = request.headers.get('idempotency-key');
      if (!intent) return { status: 400, code: 'invalid_request' };
      const key = `${thread.id}:${intent}`;
      if (sent.has(key)) return { status: 200, post: sent.get(key) };
      const { body, parentId, licence } = (await request.json()) as {
        body: (typeof featuredReplies)[number]['body'];
        parentId?: string;
        licence: string;
      };
      const post = {
        ...featuredReplies[0]!,
        threadId: thread.id,
        boardId: thread.boardId,
        id: crypto.randomUUID(),
        revisionId: crypto.randomUUID(),
        authorId: storyAccountId(),
        route: replies.length + 2,
        createdAt: new Date().toISOString(),
        parentId: parentId ?? null,
        body,
        licence,
        reactions: { upvote: 0 },
      };
      sent.set(key, post);
      replies.push(post);
      return { status: 201, post };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/threads\/([^/]+)(\/reading-page|\/posts)?$/,
    story: ({ request, match }) => {
      const thread = communityThreads().find((row) => row.id === match?.[1]);
      if (!thread) return;
      const conversation = reviewConversation(thread.id);
      const poetry = thread.id === poetryQuestion.id;
      const replies = conversation?.replies ?? (poetry ? [revisedPoetryReply] : []);
      if (match?.[2] === '/posts') return { status: 200, posts: [thread.firstPost, ...replies], next: null };
      if (!match?.[2]) return { status: 200, thread };
      const page = workThreadReadingPage(thread, classicSummary(thread.subjectIds[0]!, language(request)));
      page.conversationActivity = conversation
        ? reviewActivity(conversation.replies)
        : poetry
          ? poetryActivity
          : comments;
      if (poetry) {
        page.acceptedAnswer = poetryAnswer;
        page.replies.items = [revisedPoetryReply];
        page.authors.items.push(...bookReviewReaderAuthor(poetryReply.authorId));
        prepareDiscussionControls(page, request.headers.has('authorization') ? storyAccountId() : undefined);
      }
      if (conversation) {
        const cursor = new URL(request.url).searchParams.get('cursor');
        const start = Number(cursor);
        if (
          cursor !== null &&
          (!Number.isInteger(start) || start <= 0 || start % replyPageSize || start >= replies.length)
        )
          return { status: 400, code: 'invalid_cursor' };
        page.query = { cursor, limit: replyPageSize };
        const end = start + replyPageSize;
        page.replies = { items: replies.slice(start, end), next: end < replies.length ? String(end) : null };
        if (thread.id === featuredReview.id) {
          page.authors.items.push(
            ...bookReviewReaderAuthor(atlasShowcaseReviewer.id),
            ...bookReviewReaderAuthor(harbourShowcaseReviewer.id),
          );
        }
        page.currentness.actions = 'current';
        page.actions = {
          state: 'current',
          retryable: false,
          references: [],
          reply: { state: request.headers.has('authorization') ? 'available' : 'sign_in_required' },
        };
      }
      if (request.headers.has('authorization')) {
        const review = selectedVisit.review;
        if (review?.thread === thread && thread.authorId === storyAccountId() && page.reviewContext) {
          page.reviewContext.themes = review.themes(language(request));
        }
        page.viewer = { kind: 'account', id: storyAccountId() };
        page.watch = { state: 'unavailable', retryable: true };
        page.currentness.watch = 'unavailable';
      }
      return { status: 200, __responseBody: page };
    },
  },
];
