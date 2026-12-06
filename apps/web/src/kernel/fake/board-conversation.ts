import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { BoardPageResponse, KernelClient, ReadingPageResponse } from '@rezics/client';
import { documentText, fromPlainText, type DocumentSnapshot } from '@rezics/document';
import type { FakeRoute } from '../fake-modules';
import type { KernelRecording } from '../fake';
import { storyAccountId, storyViewerId } from './identities';
import { authoredReadingPage } from './thread-reading-page';
import recordedSubject from '../recorded/subject.json';

/** Authored examples for the mounted routes. Counts and advice describe these fixtures only. */
const id = (value: number) => `0193c100-0000-7000-8000-${String(value).padStart(12, '0')}`;
export const conversationBoardId = id(1);
export const largeConversationBoardId = id(2);
export const questionBoardId = id(3);
export const questionBoardTitle = 'Questions about translation';
const answeredQuestionCursor = (sort: string) => `questions/${sort}/answered+next==`;
export const questionBoardAnsweredCursor = answeredQuestionCursor('hot');
export const largeConversationBoardTitle = 'The translation forum';
export const largeBoardThreadCount = 246;
export const largeThreadReplyCount = 237;
export const conversationPageSize = 20;
export const conversationBoardTitle = 'The reading room';
export const conversationBoardCursor = 'reading+room/position==';
export const conversationSparseCursor = 'reading+room/sparse==';
export const conversationThreadCursor = 'reply+branch/next==';
export const conversationQuestionId = id(90);
export const conversationSubjectId = recordedSubject.subject.id;
const createdAt = '2026-11-04T10:00:00.000Z';
const source = { epoch: 2, position: '18' };
const authors = [
  { id: 'story-viewer', displayName: 'Casey Reader', handle: 'casey', avatar: null },
  { id: id(20), displayName: 'Mira Okabe', handle: 'mira', avatar: null },
  { id: id(21), displayName: 'Jonas Lind', handle: 'jonas', avatar: null },
  {
    id: id(22),
    displayName: 'A reader with a long name who keeps detailed notes',
    handle: 'careful_reader',
    avatar: null,
  },
];
const questionAuthor = { ...authors[0]!, id: id(23) };
const questionAuthors = [...authors, questionAuthor];
type SuppliedReactions = { reactions: { like: number }; viewerReaction: null };
type AvailablePost = Extract<ReadingPageResponse['thread']['firstPost'], { availability: 'available' }> &
  SuppliedReactions;
type Thread = Omit<ReadingPageResponse['thread'], 'firstPost'> &
  SuppliedReactions & {
    availability: 'available';
    firstPost: AvailablePost;
  };

function post(threadId: string, index: number, text: string, parentId: string | null = null): AvailablePost {
  return {
    id: id(1000 + index),
    threadId,
    boardId: conversationBoardId,
    route: index,
    authorId: authors[1 + (index % (authors.length - 1))]!.id,
    parentId,
    licence: 'CC-BY-4.0',
    subjectIds: [],
    visibility: 'published',
    securityRevision: '1',
    availability: 'available',
    createdAt,
    revisedAt: null,
    revisionId: id(2000 + index),
    sha256: 'a'.repeat(64),
    mediaIds: [],
    voteCitation: null,
    body: fromPlainText(text, 'blocks'),
    reactions: { like: index === 1 ? 2 : 0 },
    viewerReaction: null,
  };
}

function thread(
  index: number,
  title: string | null,
  text: string,
  kind: 'discussion' | 'review' = 'discussion',
  illustration?: { id: string; alt: string },
): Thread {
  const threadId = id(100 + index);
  const opening = post(threadId, index * 20, text);
  const firstPost: AvailablePost = {
    ...opening,
    voteCitation: kind === 'review' ? { questionId: conversationQuestionId, units: 0, revision: 3 } : null,
    ...(illustration
      ? {
          mediaIds: [illustration.id],
          body: {
            ...opening.body,
            doc: {
              type: 'doc',
              content: [
                ...opening.body.doc.content!,
                {
                  type: 'image',
                  attrs: { id: 'unavailable-illustration', src: illustration.id, alt: illustration.alt },
                },
              ],
            },
          },
        }
      : {}),
  };
  return {
    id: threadId,
    placeId: PAGE_GLOBAL_CONTEXT,
    audienceId: conversationBoardId,
    boardId: conversationBoardId,
    route: index,
    authorId: opening.authorId,
    kind,
    title,
    licence: opening.licence,
    subjectIds: [],
    visibility: 'published',
    securityRevision: '1',
    availability: 'available',
    createdAt,
    firstPost,
    reactions: { like: 3 },
    viewerReaction: null,
  };
}

export const conversationDiscussion = thread(
  0,
  'What changes when we read the same story again?',
  'On my first reading I followed the journey. This time I noticed the pauses between each visit.\n\n' +
    'Which small detail changed the story for you? Share a passage or an observation, and tell us what made it stay with you.',
);
export const conversationReview = thread(
  1,
  'A small book with room for a second reading',
  'The quiet conversations are what make this book worth returning to. The illustrations slow the reading down in a useful way.\n\n' +
    'I wanted more time with the final encounter, but its restraint is also part of the appeal. This is a review of the work, with the rating I cited when I published it.',
  'review',
);
export const conversationLong = thread(
  2,
  'Reading together across editions, translations and a very long winter evening',
  [
    'A reading notebook',
    'We compared two translations at the library, with each reader choosing a short passage. A different word could change the rhythm without changing the event.',
    'The first reader noticed the repeated questions. The second paid attention to what the narrator left unanswered. Neither observation cancelled the other; we put them beside each other.',
    'Our notes became a conversation about rereading: what we remember, what we miss, and how another reader gives a familiar scene a different shape.',
    'We kept the original passages beside our notes so that anyone joining later could follow the comparison. Long notes should still be readable on a phone and leave room for a short response.',
    'The final question is open: which translation would you recommend for reading aloud, and why?',
  ].join('\n\n'),
);
export const conversationFailure = thread(
  3,
  'An illustration we can still discuss',
  'The text remains available while the illustration and activity summary cannot be loaded. You can still follow the supplied replies and keep writing a response.',
  'discussion',
  { id: id(80), alt: 'A sketch of the opening scene' },
);
export const conversationUntitled = thread(
  4,
  null,
  'A question from the margins: what did you notice on your last reading?',
);

function questionOpening(index: number, title: string, body: string, authorId: string): Thread {
  const value = thread(index, title, body);
  return {
    ...value,
    boardId: questionBoardId,
    authorId,
    firstPost: { ...value.firstPost, boardId: questionBoardId, authorId },
  };
}

function questionReply(value: Thread, index: number, body: string): AvailablePost {
  return { ...post(value.id, index, body, value.firstPost.id), boardId: questionBoardId };
}

export const questionThread = questionOpening(
  5,
  'Which translation keeps the repeated line?',
  'I found two translations in the library. Which translation repeats the line at the end of each visit?',
  questionAuthor.id,
);
export const unansweredQuestionThread = questionOpening(
  6,
  'Where can I find the translator’s notes?',
  'My edition has a short introduction. Is there a translation with notes on the recurring imagery?',
  authors[1]!.id,
);
export const otherAuthorsQuestionThread = questionOpening(
  7,
  'Does the illustrated edition use the original translation?',
  'I would like to compare the original translation with the edition we borrowed for the reading group.',
  authors[2]!.id,
);
export const questionReplyTexts = [
  'The library translation repeats the line at the end of all three visits.',
  'The revised translation keeps the repeated line and restores the pause before it.',
] as const;
export const questionReplies = questionReplyTexts.map((body, index) =>
  questionReply(questionThread, 101 + index, body),
);
const otherAuthorsAnswer = questionReply(
  otherAuthorsQuestionThread,
  141,
  'The copyright page credits the original translation. The new illustrator is listed separately.',
);
const questionThreads = [otherAuthorsQuestionThread, questionThread, unansweredQuestionThread];

type AcceptedAnswerResource = ReturnType<KernelClient['threads']>['accepted-answer'];
type QuestionSelection = NonNullable<Awaited<ReturnType<AcceptedAnswerResource['get']>>['data']>;
type QuestionCommand = Parameters<AcceptedAnswerResource['put']>[0];
type QuestionStatus = NonNullable<BoardPageResponse['questions']>[number]['status'];

const questionSelections = new Map<string, QuestionSelection>();
const questionCommands = new Map<string, string>();
let questionConcealment:
  | { answer: NonNullable<QuestionSelection['answer']>; denyBoard: boolean; concealed: boolean }
  | undefined;

function answerReference(post: AvailablePost) {
  return { postId: post.id, revisionId: post.revisionId };
}

export function resetQuestionExamples() {
  questionSelections.clear();
  questionCommands.clear();
  questionConcealment = undefined;
  for (const value of questionThreads) accepted.delete(value.id);
  questionSelections.set(otherAuthorsQuestionThread.id, {
    selectionId: id(91),
    answer: answerReference(otherAuthorsAnswer),
  });
}

export function seedAcceptedQuestionAnswer(index = 0, { concealed = false } = {}) {
  const answer = questionReplies[index];
  if (!answer) throw new Error('The accepted answer fixture must identify a supplied reply');
  const reference = answerReference(answer);
  questionSelections.set(questionThread.id, { selectionId: id(92), answer: reference });
  if (concealed) questionConcealment = { answer: reference, denyBoard: false, concealed: true };
}

/** The card stays readable until its exact link reaches the fixture's native revision read. */
export function concealQuestionAnswerOnExactRead({ denyBoard = false } = {}) {
  const answer = questionSelections.get(questionThread.id)?.answer;
  if (!answer) throw new Error('Seed a selected question answer before concealing its revision');
  questionConcealment = { answer, denyBoard, concealed: false };
}

function questionViewer(request: Request): string | undefined {
  return request.headers.get('authorization') === 'Bearer recorded-story-token' ? storyAccountId() : undefined;
}

const boardTopics = [
  'The translation we borrowed from the library',
  'An illustrated edition with unusually generous margins',
  'Which chapters change most when we compare the two translations side by side?',
  'A question about the ending',
];
const threadIndexStart = 1000;
const replyIndexStart = 50_000;

function largeBoardThread(index: number): Thread {
  const subject = boardTopics[index % boardTopics.length]!;
  const date = new Date(Date.UTC(2026, 10, 30, 12) - index * 2 * 60 * 60_000).toISOString();
  const value = thread(
    threadIndexStart + index,
    index % 17 === 16 ? null : `${subject} · ${index + 1}`,
    index % 4 === 2
      ? 'We paired each passage with notes from the reading group. The translators make different choices about where a sentence ends.\n\n' +
          'Which version sounds more natural when you read it aloud?'
      : 'Share a passage with the group so we can compare editions.',
  );
  return {
    ...value,
    boardId: largeConversationBoardId,
    createdAt: date,
    firstPost: { ...value.firstPost, boardId: largeConversationBoardId, createdAt: date },
  };
}

export const largeConversationThread = largeBoardThread(0);

const replyTexts = [
  'I kept coming back to the first sentence.',
  'Our group borrowed both editions. We started by reading the short passages aloud, then compared where each translator paused.',
  'The illustration is placed before the passage in my copy, which changes how I read the last line.',
  'I checked the printing date. It is a different edition.',
];

function largeThreadReply(index: number): AvailablePost {
  const previous = index > 0 && index % 4 !== 0;
  return {
    ...post(
      largeConversationThread.id,
      replyIndexStart + index,
      `${replyTexts[index % replyTexts.length]} (Reading note ${index + 1})`,
      previous ? id(1000 + replyIndexStart + index - 1) : largeConversationThread.firstPost.id,
    ),
    boardId: largeConversationBoardId,
    createdAt: new Date(Date.UTC(2026, 10, 30, 12) + index * 60_000).toISOString(),
  };
}

function pageOffset(cursor: string | null, prefix: 'board' | 'replies', total: number) {
  if (cursor === null) return 0;
  const token = new RegExp(`^${prefix}/([1-9][0-9]*)[+]=$`).exec(cursor);
  if (!token) return null;
  const offset = Number(token[1]);
  return offset < total && offset % conversationPageSize === 0 ? offset : null;
}

function pageCursor(prefix: 'board' | 'replies', offset: number, total: number) {
  return offset < total ? `${prefix}/${offset}+=` : null;
}

const allThreads = [
  conversationDiscussion,
  conversationReview,
  conversationLong,
  conversationFailure,
  conversationUntitled,
];
const board: BoardPageResponse['board'] = {
  id: conversationBoardId,
  realmId: null,
  community: null,
  route: 0,
  title: conversationBoardTitle,
  purpose: 'discussion',
  visibility: 'published',
  securityRevision: '1',
  availability: 'available',
  createdAt,
};
const questionBoard = { ...board, id: questionBoardId, title: questionBoardTitle };

export const conversationDiscussionReplies = [
  post(
    conversationDiscussion.id,
    1,
    'The pause before the fox answers changed the whole scene for me.',
    conversationDiscussion.firstPost.id,
  ),
  post(conversationDiscussion.id, 2, 'I agree. Reading it aloud makes the pause much easier to hear.', id(1001)),
  post(
    conversationDiscussion.id,
    3,
    'Our group compared that scene in two translations. The shorter sentence felt more patient.',
    id(1002),
  ),
  post(conversationDiscussion.id, 4, 'I came back to the opening illustration. It asks the reader to look twice.'),
  post(
    conversationDiscussion.id,
    5,
    'That is a lovely way to connect the opening with the later encounters.',
    id(1004),
  ),
];
const reviewReplies = [
  post(
    conversationReview.id,
    21,
    'Thank you for separating the publication-time rating from the discussion of the ending.',
    conversationReview.firstPost.id,
  ),
  post(conversationReview.id, 22, 'The restraint worked better for me on a second reading.', id(1021)),
];
const failureReplies = [
  post(
    conversationFailure.id,
    61,
    'The written description gives us enough to continue the conversation.',
    conversationFailure.firstPost.id,
  ),
];
const accepted = new Map<string, AvailablePost[]>();
const commands = new Map<string, AvailablePost>();
const failedCommands = new Set<string>();
const watching = new Set<string>();

/** Each PageStory mount starts with a stable review state; only explicit commands change it. */
export function resetConversationExamples() {
  accepted.clear();
  commands.clear();
  failedCommands.clear();
  watching.clear();
}

function suppliedQuestionReplies(value: Thread): AvailablePost[] {
  return value.id === questionThread.id
    ? questionReplies
    : value.id === otherAuthorsQuestionThread.id
      ? [otherAuthorsAnswer]
      : [];
}

function publicQuestionReplies(value: Thread): AvailablePost[] {
  const concealed = questionConcealment?.concealed ? questionConcealment.answer : undefined;
  return [...suppliedQuestionReplies(value), ...(accepted.get(value.id) ?? [])].filter(
    (reply) =>
      reply.visibility === 'published' &&
      !(concealed && reply.id === concealed.postId && reply.revisionId === concealed.revisionId),
  );
}

function selectedQuestionReply(value: Thread): AvailablePost | undefined {
  const answer = questionSelections.get(value.id)?.answer;
  if (!answer) return;
  return publicQuestionReplies(value).find(
    ({ id, revisionId }) => id === answer.postId && revisionId === answer.revisionId,
  );
}

function questionStatusOf(value: Thread): QuestionStatus {
  if (selectedQuestionReply(value)) return 'answered';
  return publicQuestionReplies(value).length > 0 ? 'unaccepted' : 'no-public-replies';
}

function questionWindow(request: Request) {
  const search = new URL(request.url).searchParams;
  const status = search.get('questionStatus');
  if (status && !['answered', 'unaccepted', 'no-public-replies'].includes(status)) return null;
  const query = search.get('query')?.toLowerCase();
  const cursor = search.get('cursor');
  const sort = search.get('sort') ?? 'active';
  // The opaque frontier divides the fixture's candidate order, including rows which leave this filter.
  const continuation = !query && status === 'answered' ? answeredQuestionCursor(sort) : null;
  if (cursor !== null && cursor !== continuation) return null;
  const candidates =
    continuation === null ? questionThreads : cursor === null ? questionThreads.slice(0, 1) : questionThreads.slice(1);
  const rows = candidates
    .map((value) => ({ value, status: questionStatusOf(value) }))
    .filter(
      ({ value, status: current }) =>
        (!status || current === status) && (!query || documentText(value.firstPost.body).toLowerCase().includes(query)),
    );
  return {
    threads: rows.map(({ value }) => value),
    questions: rows.map(({ value, status }) => ({ threadId: value.id, status })),
    next: cursor === null ? continuation : null,
  };
}

function card(value: Thread, signedIn: boolean, index: number): BoardPageResponse['threads'][number] {
  const sourceAuthors = value.boardId === questionBoardId ? questionAuthors : authors;
  const author = sourceAuthors.find((item) => item.id === value.authorId)!;
  return {
    thread: value,
    target: { kind: 'thread', id: value.id, boardId: value.boardId },
    authors: {
      thread: { ...author, state: 'available', kind: 'actor', automated: false },
      openingPost: { ...author, state: 'available', kind: 'actor', automated: false },
    },
    media: { state: 'none', images: [] },
    interaction: {
      target: { kind: 'thread', id: value.id },
      counts: index === 3 ? { state: 'unavailable' } : { state: 'as-of', values: { like: 3 }, source },
      viewer: signedIn ? { state: 'current', reaction: null } : { state: 'not-applicable' },
    },
    comments:
      value.id === largeConversationThread.id
        ? {
            state: 'current',
            cohort: 'public',
            count: { kind: 'exact', value: largeThreadReplyCount + (accepted.get(value.id)?.length ?? 0) },
            lastActivityAt: largeThreadReply(largeThreadReplyCount - 1).createdAt,
            source,
          }
        : index === 3
          ? { state: 'unavailable' }
          : {
              state: 'current',
              cohort: 'public',
              count: index === 0 ? { kind: 'lower-bound', value: 5 } : { kind: 'exact', value: index === 1 ? 2 : 0 },
              lastActivityAt: index < 2 ? createdAt : null,
              source,
            },
    actions: { reply: signedIn ? 'allowed' : 'sign-in', react: signedIn ? 'allowed' : 'sign-in', share: 'available' },
  };
}

const largeBoard = { ...board, id: largeConversationBoardId, title: largeConversationBoardTitle };

function suppliedThread(threadId: string | undefined) {
  const current =
    allThreads.find((thread) => thread.id === threadId) ?? questionThreads.find((thread) => thread.id === threadId);
  if (current) return current;
  const candidate = /^0193c100-0000-7000-8000-(\d{12})$/.exec(threadId ?? '');
  const index = Number(candidate?.[1]) - 100 - threadIndexStart;
  return index >= 0 && index < largeBoardThreadCount ? largeBoardThread(index) : undefined;
}

function questionBoardPage(
  request: Request,
  window: NonNullable<ReturnType<typeof questionWindow>>,
): BoardPageResponse {
  const signedIn = questionViewer(request) !== undefined;
  return {
    board: questionBoard,
    pinRevision: '1',
    pinnedThreads: [],
    threads: window.threads.map((value) => {
      const replies = publicQuestionReplies(value);
      return {
        ...card(value, signedIn, 0),
        comments: {
          state: 'current',
          cohort: 'public',
          count: { kind: 'exact', value: replies.length },
          lastActivityAt: replies.at(-1)?.createdAt ?? null,
          source,
        },
      };
    }),
    next: window.next,
    questions: window.questions,
    rankRefreshedAt: null,
    reactionsAsOf: null,
    viewer: { participation: signedIn ? 'allowed' : 'sign-in' },
    actions: { createThread: signedIn ? 'allowed' : 'sign-in' },
  };
}

function boardPage(request: Request, selectedBoard: BoardPageResponse['board']): BoardPageResponse | null {
  const signedIn = request.headers.has('authorization');
  const cursor = new URL(request.url).searchParams.get('cursor');
  if (selectedBoard.id === largeConversationBoardId) {
    const start = pageOffset(cursor, 'board', largeBoardThreadCount);
    if (start === null) return null;
    const end = Math.min(start + conversationPageSize, largeBoardThreadCount);
    return {
      board: selectedBoard,
      pinRevision: '1',
      pinnedThreads: [],
      threads: Array.from({ length: end - start }, (_, i) => card(largeBoardThread(start + i), signedIn, start + i)),
      next: pageCursor('board', end, largeBoardThreadCount),
      rankRefreshedAt: null,
      reactionsAsOf: null,
      viewer: { participation: signedIn ? 'allowed' : 'sign-in' },
      actions: { createThread: signedIn ? 'allowed' : 'sign-in' },
    };
  }
  const sparse = cursor === conversationSparseCursor;
  const continued = cursor === conversationBoardCursor;
  return {
    board,
    pinRevision: '1',
    pinnedThreads: continued || sparse ? [] : [card(conversationReview, signedIn, 1)],
    threads: sparse
      ? []
      : (continued
          ? [conversationDiscussion]
          : [conversationDiscussion, conversationLong, conversationFailure, conversationUntitled]
        ).map((value) => card(value, signedIn, allThreads.indexOf(value))),
    next: sparse ? conversationBoardCursor : continued ? null : conversationSparseCursor,
    rankRefreshedAt: null,
    reactionsAsOf: null,
    viewer: { participation: signedIn ? 'allowed' : 'sign-in' },
    actions: { createThread: signedIn ? 'allowed' : 'sign-in' },
  };
}

function readingPage(value: Thread, request: Request): ReadingPageResponse | null {
  const isQuestion = value.boardId === questionBoardId;
  const viewerId = isQuestion
    ? questionViewer(request)
    : request.headers.has('authorization')
      ? storyViewerId
      : undefined;
  const signedIn = viewerId !== undefined;
  const cursor = new URL(request.url).searchParams.get('cursor');
  const replies = isQuestion
    ? publicQuestionReplies(value)
    : value.id === conversationDiscussion.id
      ? conversationDiscussionReplies
      : value.id === conversationReview.id
        ? reviewReplies
        : value.id === conversationFailure.id
          ? failureReplies
          : [];
  const largeThread = value.id === largeConversationThread.id;
  const savedReplies = isQuestion ? [] : (accepted.get(value.id) ?? []);
  const total = (largeThread ? largeThreadReplyCount : replies.length) + savedReplies.length;
  const start = largeThread ? pageOffset(cursor, 'replies', total) : 0;
  if (start === null) return null;
  const end = Math.min(start + conversationPageSize, total);
  const currentReplies = largeThread
    ? Array.from({ length: end - start }, (_, i) => {
        const index = start + i;
        return index < largeThreadReplyCount ? largeThreadReply(index) : savedReplies[index - largeThreadReplyCount]!;
      })
    : [...replies, ...savedReplies];
  const page = authoredReadingPage(
    value,
    cursor === conversationThreadCursor ? [] : currentReplies,
    isQuestion ? questionAuthors : authors,
  );
  page.query.cursor = cursor;
  page.viewer = viewerId ? { kind: 'account', id: viewerId } : { kind: 'anonymous' };
  page.replies.next = largeThread
    ? pageCursor('replies', end, total)
    : value.id === conversationDiscussion.id && cursor === null
      ? conversationThreadCursor
      : null;
  page.conversationActivity =
    value.id === conversationFailure.id
      ? { state: 'withheld' }
      : {
          state: 'current',
          cohort: 'public',
          count:
            value.id === conversationDiscussion.id
              ? { kind: 'lower-bound', value: 5 }
              : { kind: 'exact', value: total },
          lastActivityAt: largeThread
            ? (savedReplies.at(-1)?.createdAt ?? largeThreadReply(largeThreadReplyCount - 1).createdAt)
            : currentReplies.length
              ? createdAt
              : null,
        };
  const operationState: 'available' | 'sign_in_required' = signedIn ? 'available' : 'sign_in_required';
  page.actions = {
    state: 'current',
    retryable: false,
    reply: { state: operationState },
    references: [value.firstPost, ...page.replies.items].map((item, index) => ({
      type: index === 0 ? 'content.thread' : 'content.post',
      id: index === 0 ? value.id : item.id,
      ...(item.availability === 'available' ? { sourceRevisionId: item.revisionId } : {}),
      state: 'current',
      operations: [
        {
          operationId: `${index === 0 ? 'thread' : 'post'}.set_reaction`,
          action: 'reaction:set',
          state: operationState,
        },
        {
          operationId: `${index === 0 ? 'thread' : 'post'}.clear_reaction`,
          action: 'reaction:clear',
          state: operationState,
        },
        ...(index === 0
          ? [
              { operationId: 'thread.watch', action: 'thread:watch', state: operationState },
              { operationId: 'thread.unwatch', action: 'thread:watch', state: operationState },
            ]
          : []),
      ],
    })),
  };
  page.currentness.actions = 'current';
  if (isQuestion && viewerId === value.firstPost.authorId) {
    page.actions.references.push({
      type: 'content.post',
      id: value.firstPost.id,
      sourceRevisionId: value.firstPost.revisionId,
      state: 'current',
      operations: [{ operationId: 'post.revise', action: 'post:revise', state: 'available' }],
    });
  }
  const answer = isQuestion ? selectedQuestionReply(value) : undefined;
  if (answer)
    page.acceptedAnswer = { ...answerReference(answer), excerpt: documentText(answer.body).slice(0, 320) || null };
  page.watch = !signedIn
    ? { state: 'sign_in_required' }
    : value.id === conversationFailure.id
      ? { state: 'unavailable', retryable: true }
      : { state: 'current', watching: watching.has(value.id) };
  page.currentness.watch = page.watch.state;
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
  page.currentness.slowMode = 'current';
  if (value.kind === 'review')
    page.reviewContext = {
      source: {
        threadId: value.id,
        postId: value.firstPost.id,
        revisionId: value.firstPost.availability === 'available' ? value.firstPost.revisionId : null,
      },
      target: {
        state: 'available',
        subject: { id: conversationSubjectId, kind: 'book', label: { value: 'The Little Prince', language: 'en' } },
      },
      citations: {
        state: 'current',
        items: [
          {
            postId: value.firstPost.id,
            sourceRevisionId: value.firstPost.availability === 'available' ? value.firstPost.revisionId : null,
            citation: {
              state: 'available',
              questionId: conversationQuestionId,
              units: 0,
              voteRevision: 3,
              metadata: { state: 'unavailable' },
            },
          },
        ],
      },
    };
  return page;
}

async function changeQuestionAnswer(request: Request, value: Thread): Promise<KernelRecording> {
  const viewerId = questionViewer(request);
  if (!viewerId) return { status: 401, code: 'authentication_required' };
  if (viewerId !== value.firstPost.authorId) return { status: 403, code: 'forbidden' };
  const key = request.headers.get('idempotency-key');
  const command = (await request.json().catch(() => undefined)) as QuestionCommand | undefined;
  if (
    !key ||
    !command ||
    (command.expectedSelectionId !== null && typeof command.expectedSelectionId !== 'string') ||
    (command.answer !== null &&
      (!command.answer || typeof command.answer.postId !== 'string' || typeof command.answer.revisionId !== 'string'))
  )
    return { status: 400, code: 'invalid_request' };

  const keyScope = `${value.id}:${key}`;
  const intent = JSON.stringify([command.expectedSelectionId, command.answer?.postId, command.answer?.revisionId]);
  const replay = questionCommands.get(keyScope);
  if (replay !== undefined) return replay === intent ? { status: 204 } : { status: 422, code: 'idempotency_conflict' };
  if ((questionSelections.get(value.id)?.selectionId ?? null) !== command.expectedSelectionId)
    return { status: 412, code: 'precondition_failed' };
  const answer = command.answer;
  if (
    answer &&
    !publicQuestionReplies(value).some(({ id, revisionId }) => id === answer.postId && revisionId === answer.revisionId)
  )
    return { status: 412, code: 'precondition_failed' };

  questionSelections.set(value.id, { selectionId: crypto.randomUUID(), answer });
  questionCommands.set(keyScope, intent);
  return { status: 204 };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: /^\/v1\/threads\/([^/]+)\/posts\/([^/]+)\/location$/,
    story: ({ match }) => {
      const question = questionThreads.find(({ id }) => id === match?.[1]);
      if (question) {
        const postId = match?.[2];
        return question.firstPost.id === postId || publicQuestionReplies(question).some(({ id }) => id === postId)
          ? { status: 200, cursor: null }
          : { status: 404, code: 'not_found' };
      }
      if (match?.[1] !== largeConversationThread.id) return;
      if (match[2] === largeConversationThread.firstPost.id) return { status: 200, cursor: null };
      const candidate = /^0193c100-0000-7000-8000-(\d{12})$/.exec(match[2] ?? '');
      const index = Number(candidate?.[1]) - 1000 - replyIndexStart;
      if (index >= 0 && index < largeThreadReplyCount) {
        const offset = index - (index % conversationPageSize);
        return { status: 200, cursor: offset ? pageCursor('replies', offset, largeThreadReplyCount) : null };
      }
      return { status: 404 };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/audiences\/([^/]+)(\/page|\/threads)?$/,
    story: ({ request, match }) => {
      const selected =
        match?.[1] === questionBoardId
          ? questionBoard
          : match?.[1] === largeConversationBoardId
            ? largeBoard
            : match?.[1] === conversationBoardId
              ? board
              : null;
      if (!selected) return;
      if (selected.id === questionBoardId && questionConcealment?.concealed && questionConcealment.denyBoard)
        return { status: 404, code: 'not_found' };
      if (!match?.[2]) return { status: 200, board: selected };
      if (selected.id === questionBoardId) {
        const window = questionWindow(request);
        if (!window)
          return {
            status: 400,
            code:
              match[2] === '/page' && new URL(request.url).searchParams.has('cursor')
                ? 'invalid_cursor'
                : 'invalid_request',
          };
        if (match[2] === '/threads') return { status: 200, pinnedThreads: [], rankRefreshedAt: null, ...window };
        return { status: 200, ...questionBoardPage(request, window) };
      }
      if (new URL(request.url).searchParams.has('questionStatus')) return { status: 400, code: 'invalid_request' };
      if (match[2] === '/threads') return;
      const page = boardPage(request, selected);
      return page ? { status: 200, ...page } : { status: 400, code: 'invalid_cursor' };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/threads\/([^/]+)\/accepted-answer$/,
    story: ({ request, match }) => {
      const value = questionThreads.find(({ id }) => id === match?.[1]);
      if (!value) return;
      const selection = questionSelections.get(value.id);
      const reply = selectedQuestionReply(value);
      const writer = questionViewer(request) === value.firstPost.authorId;
      const mayReadSelection = reply || writer;
      return {
        status: 200,
        headers: { 'cache-control': 'private, no-store' },
        selectionId: mayReadSelection ? (selection?.selectionId ?? null) : null,
        answer: reply ? answerReference(reply) : null,
        ...(writer && selection?.answer && !reply ? { canClear: true } : {}),
      };
    },
  },
  {
    method: 'PUT',
    path: /^\/v1\/threads\/([^/]+)\/accepted-answer$/,
    story: ({ request, match }) => {
      const value = questionThreads.find(({ id }) => id === match?.[1]);
      if (value) return changeQuestionAnswer(request, value);
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/posts\/([^/]+)\/revisions\/([^/]+)$/,
    story: ({ match }) => {
      if (
        questionConcealment &&
        match?.[1] === questionConcealment.answer.postId &&
        match[2] === questionConcealment.answer.revisionId
      ) {
        questionConcealment.concealed = true;
        return { status: 404, code: 'not_found' };
      }
      const post = questionThreads.flatMap(publicQuestionReplies).find(({ id }) => id === match?.[1]);
      if (!post) return;
      return post.revisionId === match?.[2]
        ? { status: 200, post, headers: { etag: JSON.stringify(post.revisionId) } }
        : { status: 404, code: 'not_found' };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/threads\/([^/]+)(\/reading-page|\/reaction|\/watch)?$/,
    story: ({ request, match }) => {
      const value = suppliedThread(match?.[1]);
      if (!value) return;
      if (match?.[2] === '/reading-page') {
        const page = readingPage(value, request);
        return page ? { status: 200, __responseBody: page } : { status: 400, code: 'invalid_cursor' };
      }
      if (match?.[2] === '/reaction') return { status: 200, kind: null };
      if (match?.[2] === '/watch')
        return value.id === conversationFailure.id
          ? { status: 503, code: 'dependency_unavailable' }
          : { status: 200, watching: watching.has(value.id) };
      return { status: 200, thread: value };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/posts\/([^/]+)\/location$/,
    story: ({ match }) =>
      [
        ...conversationDiscussionReplies,
        ...reviewReplies,
        ...failureReplies,
        ...Array.from(accepted.values()).flat(),
      ].some((item) => item.id === match?.[1])
        ? { status: 200, cursor: null }
        : undefined,
  },
  {
    method: 'POST',
    path: /^\/v1\/threads\/([^/]+)\/posts$/,
    story: async ({ request, match }): Promise<KernelRecording | undefined> => {
      const value = suppliedThread(match?.[1]);
      if (!value) return;
      const viewerId = value.boardId === questionBoardId ? questionViewer(request) : storyViewerId;
      if (!viewerId) return { status: 401, code: 'authentication_required' };
      const key = `${value.id}:${request.headers.get('idempotency-key')}`;
      if (value.id === conversationFailure.id && !failedCommands.has(key)) {
        failedCommands.add(key);
        return { status: 503, code: 'dependency_unavailable' };
      }
      if (commands.has(key)) return { status: 200, post: commands.get(key) };
      const body = (await request.json()) as { body: DocumentSnapshot; parentId?: string };
      const reply = {
        ...post(value.id, 300 + commands.size, '', body.parentId ?? null),
        boardId: value.boardId,
        body: body.body,
        authorId: viewerId,
      };
      commands.set(key, reply);
      accepted.set(value.id, [...(accepted.get(value.id) ?? []), reply]);
      return { status: 201, post: reply };
    },
  },
  ...(['PUT', 'DELETE'] as const).map((method): FakeRoute => ({
    method,
    path: /^\/v1\/threads\/([^/]+)\/watch$/,
    story: ({ match }) => {
      const value = suppliedThread(match?.[1]);
      if (!value) return;
      if (value.id === conversationFailure.id) return { status: 503, code: 'dependency_unavailable' };
      if (method === 'PUT') watching.add(value.id);
      else watching.delete(value.id);
      return { status: 204 };
    },
  })),
];
