import { globalAnswersEnabled } from './answer-policy-state';
import { savedDiscussionEntries } from './favorite-defaults';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { isEnabledContentVote, type KernelClient, type ReadingPageResponse } from '@rezics/client';
import {
  boardDefinition,
  documentText,
  fromMarkdown,
  fromPlainText,
  type DocumentSnapshot,
  type SubjectBoard,
} from '@rezics/document';
import type { FakeRoute } from '../fake-modules';
import { exampleActivity, newestPublication, searchExampleDiscussions } from './discussion-selection';
import type { KernelRecording } from '../fake';
import { bookFollowRoutes } from './book-follows';
import { storyAccountId } from './identities';
import { authoredReadingPage, prepareDiscussionControls, discussionReaderId } from './thread-reading-page';
import recordedSubject from '../recorded/subject.json';

/** Authored examples for the mounted routes. Counts and advice describe these fixtures only. */
const id = (value: number) => `0193c100-0000-7000-8000-${String(value).padStart(12, '0')}`;
export { discussionReaderId };
export const missingDiscussionId = id(92);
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
export const discussionAuthors = {
  mira: { id: id(20), displayName: 'Mira Okabe', handle: 'mira', avatar: null },
  jonas: { id: id(21), displayName: 'Jonas Lind', handle: 'jonas', avatar: null },
  ana: { id: id(22), displayName: 'Ana María Torres de la Vega', handle: 'careful_reader', avatar: null },
};
const authors = [
  { id: discussionReaderId, displayName: 'Casey Reader', handle: 'casey', avatar: null },
  discussionAuthors.mira,
  discussionAuthors.jonas,
  discussionAuthors.ana,
];
export function conversationAuthor(id: string) {
  const { displayName, handle } = authors.find((author) => author.id === id)!;
  return { displayName, handle, avatar: null };
}

const questionAuthor = { ...authors[0]!, id: id(23) };
const questionAuthors = [...authors, questionAuthor];
type Vote = 'upvote' | 'downvote';
type SuppliedReactions = { reactions: Record<Vote, number>; viewerReaction: Vote | null };
type AvailablePost = Extract<ReadingPageResponse['thread']['firstPost'], { availability: 'available' }> &
  SuppliedReactions;
type Thread = Omit<ReadingPageResponse['thread'], 'firstPost'> &
  SuppliedReactions & {
    availability: 'available';
    firstPost: AvailablePost;
  };

function post(
  threadId: string,
  index: number,
  text: string | DocumentSnapshot,
  parentId: string | null = null,
): AvailablePost {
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
    body: typeof text === 'string' ? fromPlainText(text, 'blocks') : text,
    reactions: { upvote: index === 1 ? 8 : 0, downvote: index === 1 ? 2 : 0 },
    viewerReaction: null,
  };
}

function thread(
  index: number,
  title: string | null,
  text: string | DocumentSnapshot,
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
    reactions: { upvote: 14, downvote: 2 },
    viewerReaction: null,
  };
}

export const conversationDiscussion = thread(
  0,
  'What changes when we read the same story again?',
  'On my first reading I followed the journey. This time I noticed the pauses between each visit.\n\n' +
    'Which small detail changed the story for you? Share a passage or an observation, and tell us what made it stay with you.',
);
export const conversationSpoilers = thread(
  9,
  'Who left the lamp on?',
  fromMarkdown(
    [
      'The lamp burns in the east window every night. I took it for a signal until I reread the [first chapter](https://harbour.example/chapter/one).',
      '## Where the ferry went',
      'Chapter six gives us one clue. >!The **last boat** turned back, according to the [harbour log](https://harbour.example/log#midnight).!< That changes the walk home.',
      '## The last page',
      'I missed one detail about the light. >!It was a reflection in the ticket office window.!< Did anyone notice it earlier?',
    ].join('\n\n'),
    'blocks',
  ),
);
export const conversationReview = thread(
  1,
  'A small book with room for a second reading',
  'The quiet conversations are what make this book worth returning to. The illustrations slow the reading down in a useful way.\n\n' +
    'I wanted more time with the final encounter, but its restraint is also part of the appeal. This is a review of the work, with the rating I cited when I published it.',
  'review',
);
function publishedExample(value: Thread, at: string): Thread {
  return { ...value, createdAt: at, publishedAt: at, firstPost: { ...value.firstPost, createdAt: at } };
}

export const conversationLong = publishedExample(
  thread(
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
  ),
  '2026-11-04T10:01:00.000Z',
);
export const conversationFailure = thread(
  3,
  'An illustration we can still discuss',
  'The text remains available while the illustration and activity summary cannot be loaded. You can still follow the supplied replies and keep writing a response.',
  'discussion',
  { id: id(80), alt: 'A sketch of the opening scene' },
);
export const conversationUntitled = publishedExample(
  thread(4, null, 'A question from the margins: what did you notice on your last reading?'),
  '2026-10-31T09:00:00.000Z',
);

function questionOpening(index: number, title: string, body: string, authorId: string): Thread {
  const value = thread(index, title, body);
  return {
    ...value,
    boardId: questionBoardId,
    question: true,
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
export const questionReplies = [
  questionReply(questionThread, 101, questionReplyTexts[0]),
  { ...questionReply(questionThread, 102, questionReplyTexts[1]), createdAt: '2026-12-02T14:02:01.000001Z' },
];
const otherAuthorsAnswer = questionReply(
  otherAuthorsQuestionThread,
  141,
  'The copyright page credits the original translation. The new illustrator is listed separately.',
);
const questionThreads = [otherAuthorsQuestionThread, questionThread, unansweredQuestionThread];

type AcceptedAnswerResource = ReturnType<KernelClient['threads']>['accepted-answer'];
type QuestionSelection = NonNullable<Awaited<ReturnType<AcceptedAnswerResource['get']>>['data']>;
type QuestionCommand = Parameters<AcceptedAnswerResource['put']>[0];

const answerSelections = new Map<string, QuestionSelection>();
const answerCommands = new Map<string, string>();
let incomingSelection: QuestionSelection | undefined;
export function changeAnswerBeforeCommand() {
  incomingSelection = { selectionId: id(95), answer: answerReference(questionReplies[0]!) };
}
let questionConcealment:
  | { answer: NonNullable<QuestionSelection['answer']>; denyBoard: boolean; concealed: boolean }
  | undefined;

function answerReference(post: AvailablePost) {
  return { postId: post.id, revisionId: post.revisionId };
}

export function resetQuestionExamples() {
  answerSelections.clear();
  answerCommands.clear();
  incomingSelection = undefined;
  questionConcealment = undefined;
  for (const value of questionThreads) accepted.delete(value.id);
  // Narrowing the policy hides this ordinary discussion's existing selection until it is eligible again.
  answerSelections.set(conversationDiscussion.id, {
    selectionId: id(93),
    answer: answerReference(conversationDiscussionReplies[0]!),
  });
  answerSelections.set(otherAuthorsQuestionThread.id, {
    selectionId: id(91),
    answer: answerReference(otherAuthorsAnswer),
  });
}

export function seedAcceptedQuestionAnswer(index = 0, { concealed = false } = {}) {
  const answer = questionReplies[index];
  if (!answer) throw new Error('The accepted answer fixture must identify a supplied reply');
  const reference = answerReference(answer);
  answerSelections.set(questionThread.id, { selectionId: id(92), answer: reference });
  if (concealed) questionConcealment = { answer: reference, denyBoard: false, concealed: true };
}

/** The card stays readable until its exact link reaches the fixture's native revision read. */
export function concealQuestionAnswerOnExactRead({ denyBoard = false } = {}) {
  const answer = answerSelections.get(questionThread.id)?.answer;
  if (!answer) throw new Error('Seed a selected question answer before concealing its revision');
  questionConcealment = { answer, denyBoard, concealed: false };
}

function questionViewer(request: Request): string | undefined {
  return request.headers.get('authorization') === 'Bearer recorded-story-token' ? storyAccountId() : undefined;
}

const boardTopics = [
  [
    'The translation we borrowed from the library',
    'On page six of the blue edition the ferryman asks “Going home?” Our library copy just says “Home?” Which lines changed when you read the two side by side?',
  ],
  [
    'An illustrated edition with unusually generous margins',
    'I found a pencil sketch beside the first chapter. Does the original have it too?',
  ],
  [
    'Which chapters change most when we compare the two translations side by side?',
    'We paired each passage with notes from the reading group. The translators make different choices about where a sentence ends.',
  ],
  ['A question about the ending', 'Is the lantern still lit when they leave the house? My copy cuts off at the gate.'],
  [
    '雪国 in English',
    'The train comes out of the tunnel a little differently in each version. I’m looking for a good recording of the first paragraph.',
  ],
  [
    'Friday reading group · chapters 6–8',
    'We’ll start with the letters. Bring a passage you would like to read aloud.',
  ],
  ['Where does the old ferry cross?', 'There is no river on the endpaper map. Did anyone manage to trace the walk?'],
  ['Reading the poems aloud', 'The rhyme disappears in English. I tried to keep the pace by shortening the last line.'],
  [
    'How do you keep two editions in sync?',
    'My paperback has no chapter numbers and the audiobook has very short tracks.',
  ],
  [
    'The red scarf in the station scene',
    'Once I saw it on the platform I started to notice it in all the earlier illustrations.',
  ],
  [
    'What does “家” mean here?',
    'At breakfast she talks about her family. By the end of the scene I hear her describing a building.',
  ],
  [
    'Notes from our bilingual book club',
    'We recorded the names we know from different parts of the coast. Here are the ones we disagree on.',
  ],
  [
    'A second narrator in chapter nine?',
    'My edition has an extra line break before the last paragraph. Who do you think is speaking?',
  ],
  ['Looking for the 1987 radio version', 'The archive has the first two episodes but the third is missing.'],
  [
    'Footnotes or endnotes for a first reading?',
    'I kept losing my place until I put a second bookmark in the glossary.',
  ],
  ['Winter reading list', 'Shall we pair the short stories with the travel diaries this year?'],
  ['Postcards', 'I found a postcard tucked into the library copy. The date on it matches the date in the dedication.'],
  [
    'The missing preface',
    'Does anyone know when the author added a note to her sister? Our classroom copies open on the bridge.',
  ],
  [
    'A different kind of silence',
    'Three dots become a dash in my translation. How would you read this exchange on stage?',
  ],
  ['Restoring the chapter titles', 'A bookseller photographed the contents page of a first edition for us.'],
  [
    'From the sea to the station in one afternoon',
    'I tried the walk from the second chapter and got as far as the orchard before sunset.',
  ],
  ['Listening to two narrators', 'One reader uses the same voice for the twins right up to the last chapter.'],
  ['When the glossary spoils the ending', 'Skip the family tree until you finish the last few pages.'],
  ['Small changes between printings', 'The colophon lists six corrections but the publisher only mentions five.'],
  [
    'My favourite sentence from the epilogue',
    'I can finally hear why the opening paragraph repeats that verb three times.',
  ],
] as const;
const threadIndexStart = 1000;
const replyIndexStart = 50_000;

export function largeBoardThread(index: number): Thread {
  const [subject, body] = boardTopics[index % boardTopics.length]!;
  const date = new Date(Date.UTC(2026, 10, index < 17 ? 30 : 4, 12) - index * 2 * 60 * 60_000).toISOString();
  const value = thread(
    threadIndexStart + index,
    index % 17 === 16 ? null : index < boardTopics.length ? subject : `${subject} · ${index + 1}`,
    body,
  );
  // The newest opening was saved privately before the other discussions.
  const saved = index === 0 ? '2026-10-03T08:00:00.000Z' : date;
  return {
    ...value,
    boardId: largeConversationBoardId,
    createdAt: saved,
    publishedAt: date,
    firstPost: { ...value.firstPost, boardId: largeConversationBoardId, createdAt: saved },
  };
}

export const largeConversationThread = largeBoardThread(0);

// Start with a few real exchanges. The remaining pages compare the same scenes in several editions.
const comparisons = [
  'In mine he asks “Back again?” It sounds like they already know each other.',
  'That fits the little drawing of two tickets on the page before. Which edition do you have?',
  'The green paperback with a boat on the spine. The tickets are on the title page in that one.',
  'I just checked. Both tickets are for Tuesday, so she came back the same day.',
  'The first line gave me trouble. Is the river “still” in both copies?',
  'Only in the blue one. The other translator has “quiet”, even though a boat is moving.',
  'We tried reading that passage aloud. It sounds like the whole town has gone to bed.',
  'Try it again with the next sentence. You can hear the oars!',
  'On page 16 the dock has a name in one copy and a number in the other.',
  'North Pier? My library copy has a map on the inside cover with both.',
  'Yes! Do the other stops on the map have names?',
  'Just North Pier and the market. Everything across the river has a number.',
  'Can someone check whether the letter in chapter three has a date?',
  'Blue edition, second printing. July 8. There’s a tea stain across the year in the drawing.',
  'No date in the first printing. I thought she wrote it on the boat.',
  'That was my reading too. She folds the letter just as they pass the market.',
  'I borrowed the audiobook and the narrator sings the bit about the bell.',
  'We read that as a counting rhyme. Does she repeat the last line?',
  'Twice. The second time there’s another voice answering her.',
  'I wish our book had kept that. The whole last page is blank in my copy.',
  'The lamplighter calls her by her first name in the library edition.',
  'I missed that. Where do we learn her name in the blue one?',
  'On the envelope. You can just make out the address under the postmark.',
  'Found it! I needed a magnifying glass to read it.',
];
const editions = [
  'illustrated edition',
  'paperback',
  'hardback',
  'school edition',
  'large print edition',
  'pocket edition',
];
const scenes = [
  'market',
  'boathouse',
  'bridge',
  'lighthouse',
  'bakery',
  'garden',
  'station',
  'orchard',
  'town hall',
  'inn',
];
function readingNote(index: number) {
  if (comparisons[index]) return comparisons[index]!;
  const group = Math.floor((index - comparisons.length) / 4);
  const edition = editions[Math.floor(group / scenes.length)];
  const scene = scenes[group % scenes.length];
  return [
    `In the ${edition}, is there a picture of the ${scene}?`,
    `I have the ${edition} open. The ${scene} is visible in the distance in the foldout map.`,
    `Look on the back too. There’s a sketch of the ${scene} in the corner.`,
    `Thanks, I’ll take a closer look when we compare the maps at our next meeting.`,
  ][index % 4]!;
}

const rankingIndex = 22;
export const sharedRanking = {
  postId: id(1000 + replyIndexStart + rankingIndex),
  revisionId: id(2000 + replyIndexStart + rankingIndex),
  occurrenceId: 'evening.reading',
};
type RankingState = 'current' | 'revised' | 'withdrawn' | 'opening' | 'long';
let rankingState: RankingState | undefined;

export function prepareSharedRanking(state: RankingState) {
  rankingState = state;
  return () => {
    rankingState = undefined;
  };
}

function rankingBody(): DocumentSnapshot {
  const title = 'Which translation would you read aloud?';
  const entries: SubjectBoard['items'] = [
    {
      key: 'first',
      label: 'The Little Prince · first translation',
      subjectId: conversationSubjectId,
      cell: 0,
      note: 'I like the short sentences.',
    },
    { key: 'ferry', label: 'The Ferryman', cell: 0 },
    { key: 'new', label: 'The Little Prince · new translation', subjectId: conversationSubjectId, cell: 0 },
    { key: 'home', label: 'Going Home', cell: -1 },
  ];
  const items =
    rankingState === 'long'
      ? Array.from({ length: 200 }, (_, index) => ({
          key: String(index),
          label: 'Reading ' + (index + 1),
          cell: 0,
        }))
      : entries;
  function block(name: string, candidates: SubjectBoard['items']) {
    const payload: SubjectBoard = {
      kind: 'ranking',
      title,
      rows: [],
      columns: [],
      colors: [],
      slots: [],
      style: { mode: 'text' },
      gap: 8,
      items: candidates,
    };
    return {
      type: 'extensionBlock',
      attrs: { id: name, definition: boardDefinition, version: '1', payload, fallback: title },
    };
  }
  const body = fromPlainText('We tried two passages in the morning.\nThe evening group tried a longer list.', 'blocks');
  const [morning, evening] = body.doc.content!;
  return {
    ...body,
    doc: {
      type: 'doc',
      content: [morning!, block('morning', entries.slice(0, 2)), evening!, block(sharedRanking.occurrenceId, items)],
    },
  };
}

function rankingOpening() {
  return { ...largeConversationThread.firstPost, body: rankingBody() };
}

function visibleReplyCount() {
  return largeThreadReplyCount - (rankingState === 'withdrawn' ? 1 : 0);
}

function largeThreadReply(index: number, original = false): AvailablePost {
  // The second answer to the chapter three question follows a sibling, rather than its parent.
  const previous = index === 14 ? 12 : index % 4 === 0 ? null : index - 1;
  return {
    ...post(
      largeConversationThread.id,
      replyIndexStart + index,
      readingNote(index),
      previous === null ? largeConversationThread.firstPost.id : id(1000 + replyIndexStart + previous),
    ),
    boardId: largeConversationBoardId,
    ...(rankingState && rankingState !== 'opening' && index === rankingIndex
      ? {
          body: rankingBody(),
          ...(!original && rankingState === 'revised' ? { revisionId: id(90000) } : {}),
        }
      : {}),
    ...(index === 7 ? { publishedByDelegate: true as const } : {}),
    authorId: [discussionAuthors.mira, discussionAuthors.jonas, discussionAuthors.mira, discussionAuthors.ana][
      index % 4
    ]!.id,
    reactions: { upvote: Math.max(0, 24 - index), downvote: index % 5 === 3 ? 1 : 0 },
    createdAt: new Date(Date.UTC(2026, 10, 30, 12) + (index + 1) * 60_000).toISOString(),
  };
}

export const savedDiscussionPostId = largeThreadReply(22).id;
const expiredOffset = Math.ceil(largeThreadReplyCount / conversationPageSize) * conversationPageSize;
export const expiredDiscussionCursor = `replies/${expiredOffset}+=`;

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
  conversationSpoilers,
];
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
const votes = new Map<string, Map<string, Vote>>();
let interruptedVote: 'after' | 'before' | 'observed' | undefined;

export function interruptVote(when: 'after' | 'before') {
  interruptedVote = when;
  return resetConversationExamples;
}

function withVotes<T extends SuppliedReactions & { id: string }>(item: T, viewer: string | undefined) {
  let readers = votes.get(item.id);
  if (!readers) {
    readers = new Map();
    votes.set(item.id, readers);
  }
  const reactions = { ...item.reactions };
  for (const vote of readers.values()) reactions[vote]++;
  return { ...item, reactions, viewerReaction: viewer ? (readers.get(viewer) ?? null) : null };
}
let concluded = false;
let discussionFailure: 'title' | 'challenge' | undefined;

export function interruptDiscussionTitle() {
  discussionFailure = 'title';
}

export function challengeDiscussionRead() {
  discussionFailure = 'challenge';
}

function discussionChallenge(request: Request, threadId: string | undefined) {
  if (
    discussionFailure !== 'challenge' ||
    threadId !== largeConversationThread.id ||
    !request.headers.has('authorization')
  )
    return;
  return {
    status: 401,
    code: 'invalid_credentials',
    headers: { 'WWW-Authenticate': 'Bearer error="invalid_token"', 'Content-Type': 'application/problem+json' },
  };
}

let continuationInterrupted = false;
export function interruptReplyContinuation() {
  continuationInterrupted = true;
}

let countInterrupted = false;
export function interruptReplyCount() {
  countInterrupted = true;
  return resetConversationExamples;
}

type ReplyAccessExample = 'interrupted' | 'interrupted-again' | 'denied' | 'managed' | 'reopened';
let replyAccess: ReplyAccessExample | undefined;

export function prepareReplyAccess(state: ReplyAccessExample) {
  concluded = state === 'managed';
  replyAccess = state;
  return resetConversationExamples;
}

export function concludeDiscussion() {
  concluded = true;
  return resetConversationExamples;
}

/** Each PageStory mount starts with a stable review state; only explicit commands change it. */
let recovery: { outcome: 'lost' | 'conflict'; until: string } | undefined;
export function prepareReplyRecovery(outcome: NonNullable<typeof recovery>['outcome']) {
  recovery = { outcome, until: new Date(Date.now() + 86400000).toISOString() };
  return () => {
    recovery = undefined;
  };
}

export function resetConversationExamples() {
  recovery = undefined;
  rankingState = undefined;
  accepted.clear();
  position = undefined;
  commands.clear();
  failedCommands.clear();
  watching.clear();
  votes.clear();
  interruptedVote = undefined;
  follows.clear();
  concluded = false;
  discussionFailure = undefined;
  continuationInterrupted = false;
  countInterrupted = false;
  replyAccess = undefined;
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

export function publicAcceptedAnswer(threadId: string) {
  if (!answerSelections.has(threadId)) return;
  const thread = suppliedThread(threadId);
  const reply = thread && selectedDiscussionReply(thread);
  return reply && answerReference(reply);
}

function allowsAnswer(value: Thread) {
  return value.kind === 'discussion' && globalAnswersEnabled(value.question === true);
}

function selectedDiscussionReply(value: Thread): AvailablePost | undefined {
  if (!allowsAnswer(value)) return;
  const answer = answerSelections.get(value.id)?.answer;
  if (!answer) return;
  return globalReplies(value).find(({ id, revisionId }) => id === answer.postId && revisionId === answer.revisionId);
}

const ordinaryExamples = Array.from({ length: 24 }, (_, index) => largeBoardThread(index + 1));
export const globalDiscussionWindows = {
  newest: [
    largeConversationThread,
    ...ordinaryExamples.slice(0, 16),
    conversationLong,
    unansweredQuestionThread,
    otherAuthorsQuestionThread,
  ],
  hot: [
    otherAuthorsQuestionThread,
    largeConversationThread,
    ...ordinaryExamples.slice(0, 16),
    conversationLong,
    unansweredQuestionThread,
  ],
  second: [questionThread, ...ordinaryExamples.slice(16)],
};

function globalReplies(value: Thread) {
  if (value.question) return publicQuestionReplies(value);
  const supplied = value.id === conversationDiscussion.id ? conversationDiscussionReplies : [];
  const saved = accepted.get(value.id) ?? [];
  if (value.id !== largeConversationThread.id) return [...supplied, ...saved];
  return [
    ...Array.from({ length: largeThreadReplyCount }, (_, index) => largeThreadReply(index)).filter(
      (post) => rankingState !== 'withdrawn' || post.id !== sharedRanking.postId,
    ),
    ...saved,
  ];
}

export function globalBoardRow(value: Thread) {
  const latest =
    value.id === largeConversationThread.id
      ? (accepted.get(value.id)?.at(-1) ?? largeThreadReply(largeThreadReplyCount - 1))
      : globalReplies(value).at(-1);
  return { ...value, activity: exampleActivity(latest, !!publicAcceptedAnswer(value.id)) };
}

function suppliedThread(threadId: string | undefined) {
  const current =
    allThreads.find((thread) => thread.id === threadId) ?? questionThreads.find((thread) => thread.id === threadId);
  if (current) return current;
  const candidate = /^0193c100-0000-7000-8000-(\d{12})$/.exec(threadId ?? '');
  const index = Number(candidate?.[1]) - 100 - threadIndexStart;
  return index >= 0 && index < largeBoardThreadCount ? largeBoardThread(index) : undefined;
}

function readingPage(value: Thread, request: Request): ReadingPageResponse | null {
  const isQuestion = value.boardId === questionBoardId;
  const viewerId = isQuestion
    ? questionViewer(request)
    : request.headers.has('authorization')
      ? storyAccountId()
      : undefined;
  // Return a public fallback until the requested member page becomes available.
  if (
    viewerId === discussionReaderId &&
    value.id === conversationDiscussion.id &&
    (replyAccess === 'interrupted' || replyAccess === 'interrupted-again')
  ) {
    replyAccess = replyAccess === 'interrupted-again' ? 'interrupted' : undefined;
    const anonymous = new Request(request);
    anonymous.headers.delete('authorization');
    return readingPage(value, anonymous);
  }
  const signedIn = viewerId !== undefined;
  const cursor = new URL(request.url).searchParams.get('cursor');
  const newest = new URL(request.url).searchParams.get('sort') === 'new';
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
  if (largeThread && rankingState === 'opening') value = { ...value, firstPost: rankingOpening() };
  const savedReplies = isQuestion ? [] : (accepted.get(value.id) ?? []);
  const total = (largeThread ? visibleReplyCount() : replies.length) + savedReplies.length;
  const start = largeThread ? pageOffset(cursor, 'replies', total) : 0;
  if (start === null) return null;
  const end = Math.min(start + conversationPageSize, total);
  const currentReplies = largeThread
    ? Array.from({ length: end - start }, (_, i) => {
        const rank = newest ? total - 1 - start - i : start + i;
        const index = rankingState === 'withdrawn' && rank >= rankingIndex ? rank + 1 : rank;
        return index < largeThreadReplyCount ? largeThreadReply(index) : savedReplies[index - largeThreadReplyCount]!;
      })
    : newest
      ? [...replies, ...savedReplies].reverse()
      : [...replies, ...savedReplies];
  const page = authoredReadingPage(
    withVotes(value, viewerId),
    cursor === conversationThreadCursor ? [] : currentReplies.map((item) => withVotes(item, viewerId)),
    isQuestion ? questionAuthors : authors,
  );
  const first = conversationDiscussionReplies[0]!;
  if (recovery && page.replies.items[0]?.id === first.id) {
    const { id, threadId, route, parentId } = first;
    page.replies.items[0] = {
      id,
      threadId,
      route,
      parentId,
      availability: 'erased',
      removed: true,
      sha256: null,
      body: null,
      ...(viewerId === first.authorId ? { restorableUntil: recovery.until } : {}),
    };
  }
  page.query.cursor = cursor;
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
  if (countInterrupted && value.id === conversationUntitled.id && viewerId === discussionReaderId) {
    countInterrupted = false;
    page.conversationActivity = { state: 'unavailable', retryable: true };
  }
  prepareDiscussionControls(
    page,
    viewerId,
    (concluded || replyAccess === 'denied') && value.id === conversationDiscussion.id,
  );
  if (isQuestion && viewerId === value.firstPost.authorId) {
    page.actions.references.push({
      type: 'content.post',
      id: value.firstPost.id,
      sourceRevisionId: value.firstPost.revisionId,
      state: 'current',
      operations: [{ operationId: 'post.revise', action: 'post:revise', state: 'available' }],
    });
  }
  if (signedIn && allowsAnswer(value)) page.answerSelectionEnabled = true;
  const answer = selectedDiscussionReply(value);
  if (answer)
    page.acceptedAnswer = { ...answerReference(answer), excerpt: documentText(answer.body).slice(0, 320) || null };
  page.watch = !signedIn
    ? { state: 'sign_in_required' }
    : value.id === conversationFailure.id
      ? { state: 'unavailable', retryable: true }
      : { state: 'current', watching: watching.has(value.id) };
  page.currentness.watch = page.watch.state;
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

async function changeDiscussionAnswer(request: Request, value: Thread): Promise<KernelRecording> {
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
  const replay = answerCommands.get(keyScope);
  if (replay !== undefined) return replay === intent ? { status: 204 } : { status: 422, code: 'idempotency_conflict' };
  if (incomingSelection && value.id === questionThread.id) {
    answerSelections.set(value.id, incomingSelection);
    incomingSelection = undefined;
  }
  if ((answerSelections.get(value.id)?.selectionId ?? null) !== command.expectedSelectionId)
    return { status: 412, code: 'precondition_failed' };
  const answer = command.answer;
  if (
    answer &&
    !globalReplies(value).some(({ id, revisionId }) => id === answer.postId && revisionId === answer.revisionId)
  )
    return { status: 412, code: 'precondition_failed' };

  answerSelections.set(value.id, { selectionId: crypto.randomUUID(), answer });
  answerCommands.set(keyScope, intent);
  return { status: 204 };
}

function largeReplyIndex(postId: string) {
  const candidate = /^0193c100-0000-7000-8000-(\d{12})$/.exec(postId);
  const index = Number(candidate?.[1]) - 1000 - replyIndexStart;
  if (index >= 0 && index < largeThreadReplyCount) return index;
  const created = accepted.get(largeConversationThread.id)?.findIndex((post) => post.id === postId) ?? -1;
  return created >= 0 ? largeThreadReplyCount + created : -1;
}

type PositionScenario = 'empty' | 'saved' | 'missing' | 'uncertain';
let position:
  | {
      state: { state: 'none' | 'restart' } | { state: 'saved'; postId: string };
      uncertain: boolean;
      pending?: { key: string; postId: string | null };
    }
  | undefined;

export function prepareDiscussionPosition(scenario: PositionScenario) {
  position = {
    state:
      scenario === 'saved'
        ? { state: 'saved', postId: savedDiscussionPostId }
        : { state: scenario === 'missing' ? 'restart' : 'none' },
    uncertain: scenario === 'uncertain',
  };
  return () => {
    position = undefined;
  };
}

const follows = new Set<string>();
const profiles = authors.slice(1).map((author, index) => ({
  ...author,
  state: 'active',
  kind: 'actor',
  automated: false,
  operatorId: null,
  subject: { id: id(40 + index), label: author.displayName, type: 'schema:Person' },
}));

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: `/v1/publication-places/${PAGE_GLOBAL_CONTEXT}/discussion-search`,
    story: ({ request }) =>
      searchExampleDiscussions(
        request,
        [
          ...globalDiscussionWindows.newest,
          ...globalDiscussionWindows.second,
          conversationUntitled,
          conversationDiscussion,
        ].sort(newestPublication),
        (thread, { questionsOnly, replyStatus }) => {
          if (questionsOnly && !thread.question) return;
          if (replyStatus && replyStatus !== globalBoardRow(thread).activity.replyStatus) return;
          return globalReplies(thread);
        },
        globalAnswersEnabled(),
        conversationDiscussion,
      ),
  },
  {
    method: 'GET',
    path: '/v1/subjects/previews',
    story: ({ request }) => {
      if (!rankingState || new URL(request.url).searchParams.get('ids') !== conversationSubjectId) return;
      const summary = {
        id: conversationSubjectId,
        types: ['schema:Book'],
        label: { value: 'The Little Prince', language: 'en' },
        cover: null,
      };
      return { status: 200, previews: [{ original: conversationSubjectId, summary, artwork: [] }] };
    },
  },
  ...(['GET', 'PUT'] as const).map((method): FakeRoute => ({
    method,
    path: /^\/v1\/threads\/([^/]+)\/reading-position$/,
    story: async ({ request, match }) => {
      const current = position;
      if (!current || match?.[1] !== largeConversationThread.id) return;
      if (questionViewer(request) !== discussionReaderId) return { status: 403, code: 'forbidden' };
      if (method === 'GET') return { status: 200, __responseBody: current.state };
      const key = request.headers.get('idempotency-key');
      const { postId } = (await request.json()) as { postId: string | null };
      if (!key || (postId !== null && postId !== largeConversationThread.firstPost.id && largeReplyIndex(postId) < 0))
        return { status: 400, code: 'invalid_request' };
      if (current.uncertain) {
        current.uncertain = false;
        current.pending = { key, postId };
        return { status: 503, code: 'dependency_unavailable' };
      }
      if (current.pending && (current.pending.key !== key || current.pending.postId !== postId))
        return { status: 422, code: 'idempotency_conflict' };
      delete current.pending;
      current.state = postId === null ? { state: 'none' } : { state: 'saved', postId };
      return { status: 204 };
    },
  })),
  ...(['GET', 'PUT', 'DELETE'] as const).map((method): FakeRoute => ({
    method,
    path: /^\/v1\/(?:threads|posts)\/([^/]+)\/reaction$/,
    story: async ({ request, match }) => {
      const readers = votes.get(match?.[1] ?? '');
      if (!readers) return;
      if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
      const viewer = storyAccountId();
      if (method === 'GET') return { status: 200, kind: readers.get(viewer) ?? null };
      const lost = match?.[1] === conversationDiscussion.id && interruptedVote && interruptedVote !== 'observed';
      if (lost && interruptedVote === 'before') {
        interruptedVote = 'observed';
        return { status: 503, code: 'dependency_unavailable' };
      }
      if (method === 'PUT') {
        const { kind } = (await request.json()) as { kind?: unknown };
        if (!isEnabledContentVote(kind)) return { status: 400, code: 'invalid_reaction' };
        readers.set(viewer, kind);
      } else readers.delete(viewer);
      if (lost) {
        interruptedVote = 'observed';
        return { status: 503, code: 'dependency_unavailable' };
      }
      return { status: 204 };
    },
  })),
  ...bookFollowRoutes(
    (target) => storyAccountId() === discussionReaderId && profiles.some(({ subject }) => subject.id === target),
    () => follows,
  ),
  {
    method: 'GET',
    path: '/v1/contentFavorites',
    story: ({ request }) => {
      const saved = savedDiscussionEntries(conversationDiscussion.id);
      if (!saved || !request.headers.has('authorization') || storyAccountId() !== discussionReaderId) return;
      const favoriteId = new URL(request.url).searchParams.get('favoriteId');
      const entries = saved.reverse().flatMap(([postId, entry]) => {
        if (favoriteId && entry.id !== favoriteId) return [];
        const post = [conversationDiscussion.firstPost, ...conversationDiscussionReplies].find(
          (row) => row.id === postId,
        );
        const target = {
          threadId: conversationDiscussion.id,
          title: conversationDiscussion.title,
          family: postId ? 'post' : 'thread',
          id: postId || conversationDiscussion.id,
          ...(post
            ? { post: { authorId: post.authorId, createdAt: post.createdAt, isReply: post.parentId !== null } }
            : {}),
        };
        const savedAt = '2026-11-08T15:41:20.000Z';
        return [
          {
            ...entry,
            target: postId && !post ? null : target,
            resource: postId && !post ? null : target,
            subjectId: null,
            addedAt: savedAt,
            updatedAt: savedAt,
          },
        ];
      });
      return { status: 200, collectionId: '01a17a3a-20f5-72aa-9f14-f4cc56678184', entries, nextCursor: null };
    },
  },
  {
    method: 'GET',
    path: '/v1/accounts',
    story: ({ request }) => {
      const query = new URL(request.url).searchParams;
      const ids = query.get('ids');
      // The public revision reader asks for one byline independently of the conversation.
      const author = profiles.find((profile) => profile.id === ids);
      if (author && (!request.headers.has('authorization') || position)) return { status: 200, accounts: [author] };
      if (storyAccountId() !== discussionReaderId) return;
      if (ids && savedDiscussionEntries(conversationDiscussion.id)) {
        const requested = new Set(ids.split(','));
        const accounts = authors
          .filter(({ id }) => requested.has(id))
          .map((author) => ({ ...author, state: 'active', kind: 'actor', automated: false, operatorId: null }));
        if (accounts.length) return { status: 200, accounts, next: null };
      }
      const handle = query.get('handle');
      const profile = profiles.find((item) => item.handle === handle);
      if (profile) return { status: 200, accounts: [profile] };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/threads\/([^/]+)\/reply-lock$/,
    story: ({ match }) => {
      const value = suppliedThread(match?.[1]);
      if (value?.kind !== 'discussion') return;
      const discussion = value.id === conversationDiscussion.id;
      const locked = discussion && concluded;
      const reopened = discussion && replyAccess === 'reopened';
      return {
        status: 200,
        __responseBody: {
          version: locked ? id(91) : reopened ? id(92) : null,
          reason: locked ? 'concluded' : null,
          canManage: discussion && (replyAccess === 'managed' || reopened),
        },
      };
    },
  },
  {
    method: 'PUT',
    path: /^\/v1\/threads\/([^/]+)\/reply-lock$/,
    story: async ({ match, request }) => {
      if (match?.[1] !== conversationDiscussion.id || replyAccess !== 'managed') return;
      const body = (await request.json()) as { expectedVersion?: string; reason?: string | null };
      if (body.reason !== null || body.expectedVersion !== id(91)) return { status: 409 };
      concluded = false;
      replyAccess = 'reopened';
      return { status: 204 };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/threads\/([^/]+)\/posts\/([^/]+)\/location$/,
    story: ({ match, request }) => {
      const challenge = discussionChallenge(request, match?.[1]);
      if (challenge) return challenge;
      const question = questionThreads.find(({ id }) => id === match?.[1]);
      if (question) {
        const postId = match?.[2];
        return question.firstPost.id === postId || publicQuestionReplies(question).some(({ id }) => id === postId)
          ? { status: 200, cursor: null }
          : { status: 404, code: 'not_found' };
      }
      if (match?.[1] === conversationDiscussion.id) {
        const postId = match[2];
        return conversationDiscussion.firstPost.id === postId ||
          [...conversationDiscussionReplies, ...(accepted.get(conversationDiscussion.id) ?? [])].some(
            ({ id }) => id === postId,
          )
          ? { status: 200, cursor: null }
          : { status: 404, code: 'not_found' };
      }
      if (match?.[1] !== largeConversationThread.id) return;
      if (match[2] === largeConversationThread.firstPost.id) return { status: 200, cursor: null };
      const index = largeReplyIndex(match[2] ?? '');
      if (index >= 0) {
        const total = visibleReplyCount() + (accepted.get(largeConversationThread.id)?.length ?? 0);
        if (rankingState === 'withdrawn' && index === rankingIndex) return { status: 404, code: 'not_found' };
        const visible = rankingState === 'withdrawn' && index > rankingIndex ? index - 1 : index;
        const rank = new URL(request.url).searchParams.get('sort') === 'new' ? total - 1 - visible : visible;
        const offset = rank - (rank % conversationPageSize);
        return { status: 200, cursor: offset ? pageCursor('replies', offset, total) : null };
      }
      return { status: 404 };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/threads\/([^/]+)\/accepted-answer$/,
    story: ({ request, match }) => {
      const value = suppliedThread(match?.[1]);
      if (!value) return;
      if (!allowsAnswer(value)) return { status: 404, code: 'not_found' };
      const selection = answerSelections.get(value.id);
      const reply = selectedDiscussionReply(value);
      const writer = questionViewer(request) === value.firstPost.authorId;
      const mayReadSelection = reply || writer;
      return {
        status: 200,
        headers: { 'cache-control': 'private, no-store' },
        selectionId: mayReadSelection ? (selection?.selectionId ?? null) : null,
        answer: reply ? answerReference(reply) : null,
        ...(writer
          ? {
              canChange: true,
              writerOpening: {
                revisionId: value.firstPost.revisionId,
                securityRevision: value.firstPost.securityRevision,
              },
            }
          : {}),
        ...(writer && selection?.answer && !reply ? { canClear: true } : {}),
      };
    },
  },
  {
    method: 'PUT',
    path: /^\/v1\/threads\/([^/]+)\/accepted-answer$/,
    story: ({ request, match }) => {
      const value = suppliedThread(match?.[1]);
      if (!value) return;
      if (!allowsAnswer(value)) return { status: 404, code: 'not_found' };
      return changeDiscussionAnswer(request, value);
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
      const index = largeReplyIndex(match?.[1] ?? '');
      if (rankingState === 'withdrawn' && index === rankingIndex) return { status: 404, code: 'not_found' };
      const post =
        rankingState === 'opening' && match?.[1] === largeConversationThread.firstPost.id
          ? rankingOpening()
          : index >= 0 && index < largeThreadReplyCount
            ? largeThreadReply(index, match?.[2] === sharedRanking.revisionId)
            : [...questionThreads.flatMap(publicQuestionReplies), ...globalReplies(conversationDiscussion)].find(
                ({ id }) => id === match?.[1],
              );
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
      if (match?.[1] === missingDiscussionId) return { status: 404, code: 'not_found' };
      if (!value) return;
      if (!match?.[2] || match[2] === '/reading-page') {
        const challenge = discussionChallenge(request, value.id);
        if (challenge) return challenge;
      }
      if (value.id === largeConversationThread.id && !match?.[2] && discussionFailure === 'title') {
        discussionFailure = undefined;
        return { status: 503, code: 'dependency_unavailable' };
      }
      if (match?.[2] === '/reading-page') {
        const page = readingPage(value, request);
        if (continuationInterrupted && value.id === largeConversationThread.id && page?.query.cursor) {
          continuationInterrupted = false;
          return { status: 503, code: 'dependency_unavailable' };
        }
        return page ? { status: 200, __responseBody: page } : { status: 400, code: 'invalid_cursor' };
      }
      if (match?.[2] === '/reaction') return { status: 200, kind: null };
      if (match?.[2] === '/watch')
        return value.id === conversationFailure.id
          ? { status: 503, code: 'dependency_unavailable' }
          : { status: 200, watching: watching.has(value.id) };
      if (interruptedVote && value.id === conversationDiscussion.id) {
        const viewer = request.headers.has('authorization') ? storyAccountId() : undefined;
        return { status: 200, thread: withVotes(value, viewer), reactionsAsOf: { epoch: 1, position: '2' } };
      }
      return { status: 200, thread: value };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/posts\/([^/]+)$/,
    story: ({ match }) => {
      const index = largeReplyIndex(match?.[1] ?? '');
      if (index < 0 || index >= largeThreadReplyCount) return;
      if (rankingState === 'withdrawn' && index === rankingIndex) return { status: 404, code: 'not_found' };
      const post = largeThreadReply(index);
      return { status: 200, post, headers: { etag: JSON.stringify(post.revisionId) } };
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
    path: '/v1/posts/' + conversationDiscussionReplies[0]!.id + ':restore',
    story: ({ request }) => {
      if (!recovery || !request.headers.has('authorization') || !request.headers.has('idempotency-key')) return;
      if (recovery.outcome === 'conflict') return { status: 409, code: 'conflict' };
      recovery = undefined;
      return { status: 503, code: 'dependency_unavailable' };
    },
  },
  {
    method: 'POST',
    path: /^\/v1\/threads\/([^/]+)\/posts$/,
    story: async ({ request, match }): Promise<KernelRecording | undefined> => {
      const value = suppliedThread(match?.[1]);
      if (!value) return;
      if (concluded && value.id === conversationDiscussion.id) return { status: 409, code: 'thread_locked' };
      const viewerId = value.boardId === questionBoardId ? questionViewer(request) : storyAccountId();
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
        ...(value.id === largeConversationThread.id
          ? {
              createdAt: new Date(
                Date.parse(value.createdAt) + (largeThreadReplyCount + 1 + commands.size) * 60_000,
              ).toISOString(),
            }
          : {}),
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
