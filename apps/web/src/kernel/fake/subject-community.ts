import {
  BOOK_REVIEW_QUESTION_ID,
  PAGE_GLOBAL_CONTEXT,
  planReads,
  platformRegistry,
  type CompositionDocument,
  type PageContinuation,
  type SubjectThreadSort,
  type SubjectReviewQuery,
} from '@rezics/composition';
import demoFixtures from '../fixtures.json';
import myRealms from '../recorded/my-realms.json';
import club from '../recorded/realm.json';
import type { SubjectPageData } from '../../features/pages/subject';
import type { Fixtures, KernelRecording } from '../fake';
import { fromPlainText } from '@rezics/document';
import type { KernelClient } from '@rezics/client';
import type { NativeCommunityThread, CommunityKind } from '../../features/pages/subject-community';
import { GLOBAL } from '../../features/pages/subject-ratings';
import type { FakeRoute } from '../fake-modules';
import { isRecord } from './languages';
import { labelStoryBookRead } from './library-label-assignments';
import { subjectSourcesPage } from './subject-sources';
import { authoredReadingPage, discussionReaderId } from './thread-reading-page';
import { storyAccountId } from './identities';
import { searchExampleDiscussions } from './discussion-selection';

export const communitySubject = { id: '01a17a3b-0884-721b-91ef-d7ffd7bb58e4', label: 'The Little Prince' };
export const communityCharacter = { id: '01a17a3b-0884-721b-91ef-d7ffd7bb58e5', label: 'The fox' };

type ClubVisit = { title?: string; fallback?: boolean; refuseReviews?: boolean };
let clubVisit: ClubVisit | undefined;

export function prepareNovelClubReading(options: ClubVisit = {}) {
  const visit = { ...options };
  clubVisit = visit;
  return () => {
    if (clubVisit === visit) clubVisit = undefined;
  };
}

export function isCommunityPageTarget(target: unknown): boolean {
  return (
    isRecord(target) &&
    target.subject === communitySubject.id &&
    (!target.realm || (clubVisit !== undefined && target.realm === club.realm.realmId)) &&
    (target.view === undefined ||
      target.view === 'overview' ||
      target.view === 'reviews' ||
      target.view === 'discussion')
  );
}

export const communityAuthor = {
  id: '01a17a3a-20f5-72aa-9f14-f4cc56678188',
  kind: 'actor',
  handle: 'mira',
  displayName: 'Mira Okabe',
  state: 'active',
  automated: false,
  operatorId: null,
} as const;
const id = (suffix: string) => `01a1a000-0000-7000-8000-0000000000${suffix}`;

// One discussion linked to both the book and the character. Its public count and reader share these posts.
const visitor = { id: id('60'), handle: 'noa', displayName: 'Noa Lin', avatar: null };
const foxReplies = [
  {
    id: id('61'),
    revisionId: id('63'),
    route: 2,
    parentId: null,
    authorId: visitor.id,
    text: 'For me it starts when the fox asks him to come back at the same hour. Even waiting becomes a part of their friendship.',
    createdAt: '2026-10-24T09:15:00.000Z',
  },
  {
    id: id('62'),
    revisionId: id('64'),
    route: 3,
    parentId: id('61'),
    authorId: communityAuthor.id,
    text: 'That makes me think of the wheat fields. I love that he will still see the prince in their colour.',
    createdAt: '2026-10-24T11:25:00.000Z',
  },
];

export const limitedFoxReader = id('66');

const roseReplies = [
  {
    id: id('13'),
    revisionId: id('14'),
    route: 2,
    parentId: null,
    authorId: visitor.id,
    text: 'The rose wants shelter from the wind at night.',
    createdAt: '2026-10-20T16:30:00.000Z',
  },
  {
    id: id('15'),
    revisionId: id('16'),
    route: 3,
    parentId: null,
    authorId: communityAuthor.id,
    text: 'The glass globe also shows how carefully the prince listens to her.',
    createdAt: '2026-10-22T12:00:00.000Z',
  },
];

// The limited reader loses the fox's newest reply and the rose's accepted reply independently.
function discussionEvidence(thread: Pick<NativeCommunityThread, 'id' | 'subjectIds'>, request?: Request) {
  const supplied = !thread.subjectIds.includes(communitySubject.id)
    ? []
    : thread.id === id('91')
      ? foxReplies
      : thread.id === roseQuestion.id
        ? roseReplies
        : [];
  const limited = request?.headers.has('authorization') && storyAccountId() === limitedFoxReader;
  const replies = limited ? supplied.filter((reply) => reply !== foxReplies[1] && reply !== roseReplies[0]) : supplied;
  const answer = replies.find((reply) => reply === foxReplies[0] || reply === roseReplies[0]);
  return {
    replies,
    withheld: replies.length < supplied.length,
    acceptedAnswer: answer && { postId: answer.id, revisionId: answer.revisionId, excerpt: answer.text },
  };
}

export function communityThread(
  kind: CommunityKind,
  later = false,
  subject: typeof communitySubject = communitySubject,
): NativeCommunityThread & {
  firstPost: Extract<NativeCommunityThread['firstPost'], { availability: 'available' }>;
} {
  const threadId = id(kind === 'review' ? (later ? '84' : '81') : later ? '94' : '91');
  const boardId = id(kind === 'review' ? '80' : '90');
  const shared =
    kind === 'discussion' && !later && (subject.id === communitySubject.id || subject.id === communityCharacter.id);
  const subjectIds = shared ? [communitySubject.id, communityCharacter.id] : [subject.id];
  const createdAt = '2026-10-24T00:00:00.000Z';
  return {
    id: threadId,
    route: 1,
    authorId: communityAuthor.id,
    kind,
    placeId: PAGE_GLOBAL_CONTEXT,

    boardId,
    title:
      kind === 'review'
        ? later
          ? 'Reading it again'
          : 'A small book with lasting questions'
        : later
          ? 'The final meeting'
          : 'What does the fox teach the prince?',
    subjectIds,
    licence: 'MIT',
    visibility: 'published',
    securityRevision: '1',
    availability: 'available',
    createdAt,
    firstPost: {
      id: id(kind === 'review' ? (later ? '86' : '82') : later ? '95' : '92'),
      threadId,
      route: 1,
      authorId: communityAuthor.id,
      boardId,
      parentId: null,
      licence: 'MIT',
      subjectIds,
      visibility: 'published',
      securityRevision: '1',
      createdAt,
      revisedAt: null,
      mediaIds: [],
      voteCitation: kind === 'review' ? { questionId: id('85'), units: 14, revision: 2 } : null,
      revisionId: id(kind === 'review' ? (later ? '87' : '83') : later ? '96' : '93'),
      body: fromPlainText(
        kind === 'review'
          ? 'The desert journey leaves room for tenderness and responsibility.'
          : later
            ? 'Which detail of their farewell stayed with you?'
            : 'I used to think the lesson came at the end. On rereading, I think it starts with the time they spend together.',
        'blocks',
      ),
      sha256: 'a'.repeat(64),
      availability: 'available',
    },
    reactions: { upvote: 3, like: 2, insightful: 1 },
    viewerReaction: 'like',
    card: {
      state: 'current',
      authors: {
        thread: {
          state: 'current',
          identity: { handle: communityAuthor.handle, displayName: communityAuthor.displayName, avatar: null },
        },
        openingPost: {
          state: 'current',
          identity: { handle: communityAuthor.handle, displayName: communityAuthor.displayName, avatar: null },
        },
      },
      presentation: { state: 'current', language: 'en', spoiler: false },
      media: { state: 'none', images: [] },
      comments: {
        state: 'current',
        cohort: 'public',
        count: { kind: 'exact', value: shared ? foxReplies.length : 0 },
        lastActivityAt: shared ? foxReplies.at(-1)!.createdAt : null,
        source: { epoch: 1, position: '1' },
      },
      actions: { state: 'unavailable', retryable: true, references: [] },
      reply: { state: 'unavailable' },
      watch: { state: 'unavailable', retryable: true },
      currentness: {
        source: 'current',
        place: 'current',
        authors: 'current',
        reactions: 'current',
        actions: 'unavailable',
        watch: 'unavailable',
        media: 'not_applicable',
        comments: 'current',
      },
    },
  };
}

function directQuestion(prefix: string, title: string, text: string, createdAt: string) {
  const thread = communityThread('discussion', true);
  const threadId = id(prefix + '0');
  return {
    ...thread,
    id: threadId,
    question: true as const,
    title,
    createdAt,
    firstPost: {
      ...thread.firstPost,
      id: id(prefix + '1'),
      threadId,
      createdAt,
      revisionId: id(prefix + '2'),
      body: fromPlainText(text, 'blocks'),
    },
  };
}

export const roseQuestion = directQuestion(
  '1',
  'Why does the rose need a glass globe?',
  'What is the prince protecting the flower from?',
  '2026-10-20T08:00:00.000Z',
);
export const railwayQuestion = directQuestion(
  '2',
  'What does the railway switchman mean by speed?',
  'Why are the passengers in such a hurry?',
  '2026-10-21T10:00:00.000Z',
);

function withDiscussionEvidence(thread: ReturnType<typeof communityThread>, request?: Request) {
  const { replies, withheld, acceptedAnswer } = discussionEvidence(thread, request);
  return {
    ...thread,
    card: {
      ...thread.card,
      ...(acceptedAnswer ? { acceptedAnswer } : {}),
      ...(withheld
        ? {
            comments: { state: 'withheld' as const },
            currentness: { ...thread.card.currentness, comments: 'not_applicable' as const },
          }
        : {
            comments: {
              state: 'current' as const,
              cohort: 'public' as const,
              count: { kind: 'exact' as const, value: replies.length },
              lastActivityAt: replies.at(-1)?.createdAt ?? null,
              source: { epoch: 1, position: '1' },
            },
          }),
    },
  };
}

export function withShowcaseReviewReport(
  row: ReturnType<typeof communityThread>,
  member: boolean,
): ReturnType<typeof communityThread> {
  if (row.card?.state !== 'current') return row;
  return {
    ...row,
    card: {
      ...row.card,
      actions: {
        state: 'current',
        retryable: false,
        references: [
          {
            type: 'content.thread',
            id: row.id,
            sourceRevisionId: row.firstPost.revisionId,
            state: 'current',
            operations: [
              {
                action: 'report:create',
                operationId: 'report.create',
                state: member ? 'available' : 'sign_in_required',
              },
            ],
          },
        ],
      },
      currentness: { ...row.card.currentness, actions: 'current' },
    },
  };
}

export function communityThreadPage(
  kind: CommunityKind,
  subject: typeof communitySubject,
  threads: unknown[],
  next: string | null,
  place = GLOBAL,
  entry?: unknown,
  realmTitle = 'Selected Realm',
  visibility: 'public' | 'protected' = 'public',
) {
  const context = {
    subject: {
      id: subject.id,
      label: { value: subject.label, language: 'en' },
      source: { partition: 1, epoch: 1, position: '1' },
    },
    place:
      place === GLOBAL
        ? { kind: 'global' as const, id: GLOBAL }
        : {
            kind: 'realm' as const,
            id: place,
            title: realmTitle,
            headRevisionId: id('97'),
            visibility,
          },
    kind,
  };
  return {
    threads,
    next,
    reactionsAsOf: { epoch: 1, position: '1' },
    context,
    entry: entry ?? { state: 'unavailable', request: { subjectId: subject.id, placeId: place, kind } },
  };
}

export function communityCurrentEntry(
  kind: CommunityKind,
  subject: { id: string; label: string },
  place = GLOBAL,
  createThread: 'allowed' | 'denied' | 'sign-in' | 'unavailable' = 'allowed',
) {
  return {
    state: 'current' as const,
    request: { subjectId: subject.id, placeId: place, kind },
    policy: { title: kind === 'review' ? 'Reviews' : 'Discussions', revision: '1', community: null },
    actions: { createThread },
  };
}

export function communityWindow<
  T extends { publishedAt: string; activity?: { replyStatus: string; latestReply?: { at: string } } } & (
    | { thread: { id: string } }
    | { id: string }
  ),
>(params: URLSearchParams, id: string, kind: string, limit: number, entries: T[]) {
  const sort = params.get('sort') ?? 'newest';
  const oldest = sort === 'oldest';
  const time = (item: T) => (sort === 'active' && item.activity?.latestReply?.at) || item.publishedAt;
  const key = (item: T) => ('thread' in item ? item.thread.id : item.id);
  const replyStatus = params.get('replyStatus');
  if (replyStatus) entries = entries.filter((item) => item.activity?.replyStatus === replyStatus);
  entries.sort(
    (a, b) =>
      (oldest ? -1 : 1) *
      (time(b).localeCompare(time(a)) || key(b).localeCompare(key(a)) || Number('thread' in a) - Number('thread' in b)),
  );
  const prefix = `${id}:${kind}:${limit}:${sort}:`;
  return { entries, prefix: replyStatus ? prefix + replyStatus + ':' : prefix };
}

function communityRows<T extends NativeCommunityThread>(
  request: Request,
  subject: { id: string; label: string },
  threads: readonly T[],
  kind: string,
  dedicated?: { id: string; title: string; visibility: 'public' | 'protected' },
) {
  return threads.flatMap((thread) => {
    const direct = thread.subjectIds.includes(subject.id);
    const place = thread.placeId === dedicated?.id ? dedicated : undefined;
    const realm = !thread.question && !!place;
    const rowKind = thread.question ? 'question' : thread.kind;
    if ((!direct && !realm) || (kind !== 'all' && rowKind !== kind)) return [];
    const { replies, acceptedAnswer } = discussionEvidence(thread, request);
    const latest = replies.at(-1);
    const activity = latest
      ? {
          replyStatus: acceptedAnswer ? 'answered' : 'unaccepted',
          latestReply: { postId: latest.id, at: latest.createdAt },
        }
      : thread.activity ?? { replyStatus: 'no-replies' };
    return [
      {
        kind: rowKind,
        source: realm ? (direct ? 'both' : 'realm') : 'direct',
        thread,
        context: communityThreadPage(
          thread.kind,
          subject,
          [],
          null,
          thread.placeId,
          undefined,
          place?.title,
          place?.visibility,
        ).context,
        publishedAt: thread.createdAt,
        ...(thread.kind === 'discussion' ? { activity } : {}),
      },
    ];
  });
}

export function communityFeedRecording(
  request: Request,
  subject: { id: string; label: string },
  threads: readonly NativeCommunityThread[],
  dedicated?: { id: string; title: string; visibility: 'public' | 'protected' },
) {
  const search = new URL(request.url).searchParams;
  const kind = search.get('kind') ?? 'all';
  const limit = Math.max(1, Math.min(20, Number(search.get('limit')) || 20));
  const { entries: matching, prefix: scope } = communityWindow(
    search,
    subject.id,
    kind,
    limit,
    communityRows(request, subject, threads, kind, dedicated),
  );
  const cursor = search.get('cursor');
  const start = cursor?.startsWith(scope) ? Number(cursor.slice(scope.length)) : cursor ? NaN : 0;
  if (!Number.isSafeInteger(start) || start < 0 || start > matching.length)
    return { status: 400, code: 'invalid_cursor' };
  return {
    status: 200,
    entries: matching.slice(start, start + limit),
    next: start + limit < matching.length ? `${scope}${start + limit}` : null,
    entry: communityCurrentEntry(
      'discussion',
      subject,
      GLOBAL,
      request.headers.has('authorization') ? 'allowed' : 'sign-in',
    ),
  };
}

function subjectExamples(request: Request, subject: typeof communitySubject) {
  const fox = communityPageThread('discussion', false, request);
  if (subject !== communitySubject) return [fox];
  return [
    fox,
    communityPageThread('review', false),
    communityPageThread('discussion', true),
    communityPageThread('review', true),
    withDiscussionEvidence(roseQuestion, request),
    railwayQuestion,
  ];
}

const subjectFeed: FakeRoute['story'] = ({ request, match }) => {
  const subject = [communitySubject, communityCharacter].find(({ id }) => id === match?.[1]);
  if (!subject) return;
  return communityFeedRecording(request, subject, subjectExamples(request, subject));
};

const subjectSearch: FakeRoute['story'] = ({ request, match }) => {
  const subject = [communitySubject, communityCharacter].find(({ id }) => id === match?.[1]);
  if (!subject) return;
  const threads = subjectExamples(request, subject);
  return searchExampleDiscussions(
    request,
    (params, kind) => communityWindow(params, subject.id, kind, 20, communityRows(request, subject, threads, kind)),
    (thread) => discussionPosts(request, thread),
  );
};

const subjectRealms: FakeRoute['story'] = ({ match }) => {
  if ([communitySubject.id, communityCharacter.id].includes(match?.[1] ?? ''))
    return { status: 200, realms: [], next: null };
};

function communityContinuation(sort?: SubjectThreadSort) {
  return sort ? `community-next-${sort}` : 'community-next';
}

// This opening belongs to the club. Its author, citation and post also identify the reading page.
async function clubReview() {
  const { withBookReviewAuthor } = await import('./book-review-fixtures');
  const thread = withBookReviewAuthor(communityThread('review'), 1);
  const threadId = id('71');
  const boardId = id('70');
  return {
    ...thread,
    id: threadId,
    boardId,
    placeId: club.realm.realmId,
    title: 'Why the fox asks for four o’clock',
    firstPost: {
      ...thread.firstPost,
      id: id('72'),
      revisionId: id('73'),
      threadId,
      boardId,
      voteCitation: { questionId: BOOK_REVIEW_QUESTION_ID, units: 17, revision: 2 },
      body: fromPlainText(
        'We read the fox’s chapter aloud twice. The second time I noticed that the pleasure of a four o’clock visit begins an hour before the prince arrives.',
        'blocks',
      ),
    },
  };
}

async function clubReviews(request: Request, query?: SubjectReviewQuery, sort?: SubjectThreadSort) {
  const { matchingBookReviews } = await import('./book-review-fixtures');
  const place = club.realm.realmId;
  const entry = communityCurrentEntry(
    'review',
    communitySubject,
    place,
    request.headers.has('authorization') ? 'allowed' : 'sign-in',
  );
  const rows = matchingBookReviews([await clubReview()], query, sort);
  return {
    ...communityThreadPage('review', communitySubject, rows, null, place, entry, clubVisit?.title ?? club.realm.title),
    ...(sort ? { sort } : {}),
    ...(query ? { reviewQuery: query } : {}),
  };
}

const subjectThreads: FakeRoute['story'] = async ({ request, match }) => {
  const query = new URL(request.url).searchParams;
  const subject = [communitySubject, communityCharacter].find(({ id }) => id === match?.[1]);
  if (
    clubVisit &&
    subject === communitySubject &&
    query.get('place') === club.realm.realmId &&
    query.get('kind') === 'review'
  ) {
    const { bookFixtureReviewQuery, bookFixtureSort } = await import('./book-review-fixtures');
    return {
      status: 200,
      ...(await clubReviews(request, bookFixtureReviewQuery('review', query), bookFixtureSort(query))),
    };
  }
  // The signed-in review chooser reads this membership. Its entry can be admitted even
  // when the secondary community presentation is missing.
  const realm = myRealms.items.find((item) => item.realmId === query.get('place'));
  if (
    realm &&
    subject === communitySubject &&
    query.get('kind') === 'review' &&
    query.get('limit') === '1' &&
    !query.has('cursor') &&
    request.headers.has('authorization')
  ) {
    const entry = communityCurrentEntry('review', subject, realm.realmId);
    const page = communityThreadPage('review', subject, [], null, realm.realmId, entry);
    return {
      status: 200,
      ...page,
      context: { ...page.context, place: { ...page.context.place, title: realm.name } },
    };
  }
  if (!subject || query.get('place') !== GLOBAL) return;
  const kind = query.get('kind');
  if (kind !== 'review' && kind !== 'discussion') return;
  const cursor = query.get('cursor');
  const sort = query.get('sort') ?? undefined;
  if (sort !== undefined && sort !== 'newest' && sort !== 'oldest') return { status: 400 };
  if (cursor !== null && cursor !== communityContinuation(sort)) return { status: 400 };
  const place = query.get('place') ?? GLOBAL;
  const later = sort === 'newest' ? !cursor : !!cursor;
  return {
    status: 200,
    ...(sort ? { sort } : {}),
    ...communityThreadPage(
      kind,
      subject,
      [
        kind === 'discussion'
          ? communityPageThread(kind, later, request, subject)
          : communityThread(kind, later, subject),
      ],
      cursor ? null : communityContinuation(sort),
      place,
      communityCurrentEntry(kind, subject, place, request.headers.has('authorization') ? 'allowed' : 'sign-in'),
    ),
  };
};

function communityPageThread(kind: CommunityKind, later: boolean, request?: Request, subject = communitySubject) {
  const thread = communityThread(kind, later, subject);
  if (kind === 'discussion') {
    if (!later) return withDiscussionEvidence(thread, request);
    // The second opening lands between the two replies to the first discussion.
    const createdAt = '2026-10-24T10:30:00.000Z';
    return { ...thread, createdAt, firstPost: { ...thread.firstPost, createdAt } };
  }
  return {
    ...thread,
    firstPost: {
      ...thread.firstPost,
      voteCitation: { questionId: BOOK_REVIEW_QUESTION_ID, units: later ? 18 : 14, revision: 2 },
      ...(later && {
        body: fromPlainText(
          'On a second reading, the lamplighter seemed less ridiculous and much more alone.',
          'blocks',
        ),
      }),
    },
  };
}

/** The shared page renderer receives the same existing story DTOs through composition leaves. */
const composedPage: FakeRoute['story'] = async ({ request }) => {
  const input = (await request.clone().json()) as {
    target?: { subject?: string; realm?: string; sort?: SubjectThreadSort; reviewQuery?: SubjectReviewQuery };
    continuation?: PageContinuation;
  };
  if (!isCommunityPageTarget(input.target) || subjectSourcesPage(input)) return;
  const visit = input.target?.realm === club.realm.realmId ? clubVisit : undefined;
  const context =
    visit &&
    (visit.fallback
      ? { id: PAGE_GLOBAL_CONTEXT, population: { kind: 'global' as const } }
      : {
          id: club.realm.contextId,
          population: { kind: 'realm' as const, id: club.realm.realmId, title: visit.title ?? club.realm.title },
        });
  // Canonical redirects and repeated reads of the same fixture must agree on publication.
  const { pageRead } = await import('../fake');
  const response = await pageRead(demoFixtures as unknown as Fixtures, request.clone() as Request);
  const page = (await response.json()) as SubjectPageData;
  if (response.status !== 200) return { status: response.status, __responseBody: page };
  const plan = planReads(platformRegistry, page.document as CompositionDocument, {
    subject: communitySubject.id,
    ...(context ? { context } : {}),
    ...(input.target?.sort ? { sort: input.target.sort } : {}),
    ...(input.target?.reviewQuery ? { reviewQuery: input.target.reviewQuery } : {}),
    ...(input.continuation ? { continuation: input.continuation } : {}),
  });
  const selected = input.continuation ? plan.nodes[input.continuation.node] : undefined;
  for (const [key, read] of Object.entries(plan.reads)) {
    if (read.kind === 'subject') {
      const book = labelStoryBookRead(read.id) ?? page.reads[key]?.body;
      if (isRecord(book) && isRecord(book.subject) && book.subject.id === read.id)
        page.reads[key] = {
          status: 200,
          body: context ? { ...book, subject: { resolution: {}, ...book.subject, context: context.id } } : book,
        };
    } else if (
      selected &&
      key !== selected &&
      (read.kind === 'links' || read.kind === 'relations' || read.kind === 'subjectThreads')
    ) {
      page.reads[key] = { status: 204, body: {} };
    } else if (read.kind === 'subjectThreads' && visit && read.place === club.realm.realmId) {
      if (read.threadKind === 'review') {
        if (visit.refuseReviews) {
          visit.refuseReviews = false;
          page.reads[key] = { status: 503, body: { code: 'dependency_unavailable' } };
        } else {
          page.reads[key] = { status: 200, body: await clubReviews(request, read.reviewQuery, read.sort) };
        }
      } else {
        page.reads[key] = {
          status: 200,
          body: communityThreadPage(
            read.threadKind,
            communitySubject,
            [],
            null,
            read.place,
            undefined,
            visit.title ?? club.realm.title,
          ),
        };
      }
    } else if (read.kind === 'subjectThreads') {
      const { matchingBookReviews } = await import('./book-review-fixtures');
      const rows = matchingBookReviews(
        [communityPageThread(read.threadKind, false, request), communityPageThread(read.threadKind, true, request)],
        read.reviewQuery,
        read.sort,
      );
      const continuation =
        communityContinuation(read.sort) +
        (read.reviewQuery ? ':' + encodeURIComponent(JSON.stringify(read.reviewQuery)) : '');
      const offset = read.cursor ? 1 : 0;
      page.reads[key] =
        read.cursor && read.cursor !== continuation
          ? { status: 400, body: { code: 'invalid_cursor' } }
          : {
              status: 200,
              body: {
                ...(read.sort ? { sort: read.sort } : {}),
                ...(read.reviewQuery ? { reviewQuery: read.reviewQuery } : {}),
                ...communityThreadPage(
                  read.threadKind,
                  communitySubject,
                  rows.slice(offset, offset + 1),
                  rows.length > offset + 1 ? continuation : null,
                  read.place,
                  communityCurrentEntry(
                    read.threadKind,
                    communitySubject,
                    read.place,
                    request.headers.has('authorization') ? 'allowed' : 'sign-in',
                  ),
                ),
              },
            };
    }
  }
  return {
    status: 200,
    ...page,
    ...(context ? { context } : {}),
    ...(input.continuation ? { continuation: input.continuation } : {}),
  } as KernelRecording;
};

function discussionPosts(request: Request, thread: ReturnType<typeof communityThread>) {
  return discussionEvidence(thread, request).replies.map(({ text, ...reply }) => ({
    ...thread.firstPost,
    ...reply,
    subjectIds: [],
    body: fromPlainText(text, 'blocks'),
  }));
}

const discussions = [
  communityThread('discussion'),
  communityPageThread('discussion', true),
  roseQuestion,
  railwayQuestion,
];

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/accounts',
    story: ({ request }) => {
      // Opening the selected revision loads its byline outside the Thread page.
      if (new URL(request.url).searchParams.get('ids') === visitor.id)
        return { status: 200, accounts: [{ ...communityAuthor, ...visitor }], next: null };
    },
  },
  ...discussions.flatMap((thread): FakeRoute[] => [
    ...discussionEvidence(thread).replies.flatMap((reply): FakeRoute[] => [
      {
        method: 'GET',
        path: `/v1/threads/${thread.id}/posts/${reply.id}/location`,
        story: ({ request }) =>
          discussionEvidence(thread, request).replies.includes(reply)
            ? { status: 200, cursor: null }
            : { status: 404, code: 'not_found' },
      },
      {
        method: 'GET',
        path: `/v1/posts/${reply.id}/revisions/${reply.revisionId}`,
        story: ({ request }) => {
          const post = discussionPosts(request, thread).find((post) => post.id === reply.id);
          return post ? { status: 200, post } : { status: 404, code: 'not_found' };
        },
      },
    ]),
    {
      method: 'GET',
      path: `/v1/threads/${thread.id}/read-frontier`,
      story: ({ request }) => {
        if (!request.headers.has('authorization')) return { status: 401 };
        if (thread.id !== id('91') || storyAccountId() !== discussionReaderId) return { status: 200, state: 'none' };
        return {
          status: 200,
          state: 'marked',
          version: id('65'),
          mark: { postId: foxReplies[0]!.id, edge: 'through' },
          next: { state: 'unread', postId: foxReplies[1]!.id },
        };
      },
    },
    {
      method: 'GET',
      path: `/v1/threads/${thread.id}`,
      story: ({ request }) => ({ status: 200, thread: withDiscussionEvidence(thread, request) }),
    },
    {
      method: 'GET',
      path: `/v1/threads/${thread.id}/reply-lock`,
      story: () => ({ status: 200, __responseBody: { version: null, reason: null, canManage: false } }),
    },
  ]),
  ...[...discussions, communityPageThread('review', false), communityPageThread('review', true), 'club' as const].map(
    (example): FakeRoute => ({
      method: 'GET',
      path: `/v1/threads/${example === 'club' ? id('71') : example.id}/reading-page`,
      story: async ({ request }) => {
        if (example === 'club' && !clubVisit) return;
        const thread =
          example === 'club'
            ? await clubReview()
            : example.kind === 'discussion'
              ? withDiscussionEvidence(example, request)
              : example;
        const kind = thread.kind;
        const replies = kind === 'discussion' ? discussionPosts(request, thread) : [];
        const page =
          kind === 'review'
            ? (await import('./book-review-fixtures')).workThreadReadingPage(thread, {
                id: communitySubject.id,
                type: 'schema:Book',
                label: { value: communitySubject.label, language: 'en' },
              })
            : authoredReadingPage(thread, replies, [
                {
                  id: communityAuthor.id,
                  handle: communityAuthor.handle,
                  displayName: communityAuthor.displayName,
                  avatar: null,
                },
                ...(replies.length ? [visitor] : []),
              ]);
        const signedIn = request.headers.has('authorization');
        if (kind === 'discussion') {
          const { withheld, acceptedAnswer } = discussionEvidence(thread, request);
          if (withheld) page.conversationActivity = { state: 'withheld' };
          if (acceptedAnswer) page.acceptedAnswer = acceptedAnswer;
          page.currentness.actions = 'current';
          page.currentness.slowMode = 'current';
          page.slowMode = {
            state: 'current',
            intervalSeconds: 0,
            retryAt: null,
            nextEligibleAt: null,
            canChange: false,
            exempt: false,
            admissionState: 'ready',
            retryAfterSeconds: 0,
          };
          page.actions = {
            state: 'current',
            retryable: false,
            references: [],
            reply: { state: signedIn ? 'available' : 'sign_in_required' },
          };
        }
        if (signedIn) {
          page.viewer = { kind: 'account', id: storyAccountId() };
          page.watch = { state: 'unavailable', retryable: true };
          page.currentness.watch = 'unavailable';
        }
        return { status: 200, __responseBody: page };
      },
    }),
  ),
  { method: 'POST', path: /^\/v1\/subjects\/([^/]+)\/community-search$/, story: subjectSearch, fixture: subjectSearch },
  { method: 'GET', path: /^\/v1\/subjects\/([^/]+)\/community$/, story: subjectFeed, fixture: subjectFeed },
  { method: 'GET', path: /^\/v1\/subjects\/([^/]+)\/community-realms$/, story: subjectRealms, fixture: subjectRealms },
  { method: 'POST', path: '/v1/pages:read', story: composedPage, fixture: composedPage },
  { method: 'GET', path: /^\/v1\/subjects\/([^/]+)\/threads$/, story: subjectThreads, fixture: subjectThreads },
];
