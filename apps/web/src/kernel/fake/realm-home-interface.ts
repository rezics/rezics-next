import { newestPublication } from './discussion-selection';
import { readingClub, readingClubPollId } from './realm-club';
import { storyFollowPoint } from './follow-point';
import { documentText, fromPlainText } from '@rezics/document';
import type { ReadingPageResponse } from '@rezics/client';
import type { NativeRealmHomePage, NativeRealmPublicationPage } from '../../community/realm-home-native';
import type { FeedItem } from '../../features/pages/home-feed-read';
import type { MyRealmsNativePage } from '../../community/my-realms-current/contract';
import { parseSearchResourceScope, removeSearchResourceScope } from '../../search/advanced-scope';
import type { FakeRoute } from '../fake-modules';
import searchRecording from '../recorded/search-typed.json';
import { image, bannerImage } from './community';
import { chosenLabels, isRecord, languageList } from './languages';
import { discussionAuthors } from './board-conversation';
import { authoredReadingPage, prepareLinkedDiscussion } from './thread-reading-page';
import { storyAccountId } from './identities';
import { storyPublicationReview, type StoryDecision } from './publication-review';
import { classicBook, classicBooks, classicFixtureId, classicSummary } from '../fixtures/classic-books';
import classics from '../../../../../fixtures/literature/classics.json';
import { communityCharacter } from './subject-community';

// Deliberately synthetic installed-contract responses for the actual route stories.
// These supply no native producer, workflow or browser verification evidence.
const id = (suffix: number) => `01a1a800-0000-7000-8000-${String(suffix).padStart(12, '0')}`;
export const interfaceRealmId = id(2);
export const participationAccountId = id(91);
export const interfaceRealmAddress = 'readers-realm';
export const interfaceRealmTitle = 'Readers Across Languages';
export const interfaceThreadTitle = 'Which translation stayed with you?';
const discussionPolicyId = id(11);
export const interfaceWork = searchRecording.subjects[0]!;
export const interfaceCursors = {
  member: 'community-interface.member',
  withheld: 'community-interface.withheld',
  sparse: 'community-interface.sparse',
  next: 'community-interface.next',
} as const;
const createdAt = '2026-11-01T18:00:00.000Z';
const metadata = {
  state: 'active' as const,
  headRevisionId: id(3),
  createdAt,
  creator: id(4),
  predecessor: null,
  revisionCreatedAt: createdAt,
  author: id(4),
};
const membership = {
  state: 'member' as const,
  since: createdAt,
  reservationId: id(5),
  transactionId: id(6),
};
const avatar = {
  state: 'available' as const,
  value: { ...image, containerId: interfaceRealmId, variants: image.variants.map((variant) => ({ ...variant })) },
};
const banner = {
  state: 'available' as const,
  value: {
    ...bannerImage,
    containerId: interfaceRealmId,
    variants: bannerImage.variants.map((variant) => ({ ...variant })),
  },
};
const description = 'Read slowly, compare translations, and make room for another interpretation.';
const presentation = {
  realmId: interfaceRealmId,
  contextId: id(7),
  name: interfaceRealmTitle,
  description,
  avatar,
  banner,
  rules: { state: 'none', value: null },
  members: { state: 'current', count: 128, version: '1' },
} satisfies NativeRealmHomePage['presentation'];

const thread = {
  id: id(12),
  title: interfaceThreadTitle,
  route: 1,
  authorId: id(21),
  kind: 'discussion',
  licence: 'CC-BY-4.0',
  subjectIds: [],
  placeId: interfaceRealmId,

  boardId: discussionPolicyId,
  visibility: 'published',
  securityRevision: '1',
  availability: 'available',
  createdAt,
  publishedAt: createdAt,
  firstPost: {
    id: id(14),
    threadId: id(12),
    route: 1,
    authorId: id(21),
    parentId: null,
    licence: 'CC-BY-4.0',
    subjectIds: [],
    boardId: discussionPolicyId,
    visibility: 'published',
    securityRevision: '1',
    availability: 'available',
    createdAt,
    revisedAt: null,
    revisionId: id(15),
    mediaIds: [],
    voteCitation: null,
    body: {
      version: 'rezics-document-v1',
      profile: 'blocks',
      doc: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            attrs: { id: 'translation-question', dir: null, lang: null, textAlign: null },
            content: [{ type: 'text', text: 'Which translation would you read again?' }],
          },
        ],
      },
    },
    sha256: 'c4d60a7309564d7b1b338e7369bde8fd33dc9a2412b01cce4393382aca666947',
  },
} satisfies ReadingPageResponse['thread'];
const author = { id: thread.authorId, displayName: 'Nina Laurent', handle: null, avatar: null };
const emptyComments = {
  state: 'current',
  cohort: 'public',
  count: { kind: 'exact', value: 0 },
  lastActivityAt: null,
  source: { epoch: 1, position: '1' },
} as const;
type Vote = 'upvote' | 'downvote';
type DiscussionCard = Extract<NativeRealmHomePage['discussions'], { state: 'current' }>['threads'][number];
const fixtureVotes = new Map<string, Map<string, Vote>>();
let votePosition = 1;
const voteSource = () => ({ epoch: 1, position: String(votePosition) });
const { mira, jonas } = discussionAuthors;
export const interfaceRealmReplies = [
  { writer: mira, text: 'I liked the one that kept the fox’s lines short.' },
  { writer: jonas, text: 'The older edition felt more direct to me.' },
  { writer: mira, text: 'The notes changed how I read the opening.' },
  { writer: author, text: 'I want to read both translations side by side.' },
].map(({ writer, text }, index) => ({
  ...thread.firstPost,
  authorId: writer.id,
  route: index + 2,
  createdAt: new Date(Date.parse(createdAt) + (index + 1) * 300_000).toISOString(),
  id: id(70 + index),
  revisionId: id(74 + index),
  parentId: thread.firstPost.id,
  body: fromPlainText(text, 'blocks'),
}));
export const realmProfilePost = {
  ...interfaceRealmReplies[2]!,
  parentContext: {
    kind: 'reply',
    parent: {
      state: 'available',
      id: thread.firstPost.id,
      revisionId: thread.firstPost.revisionId,
      excerpt: documentText(thread.firstPost.body),
      spoiler: false,
      language: 'en',
      author,
    },
  },
  thread: { id: thread.id, title: thread.title },
};
function discussionComments(threadId: string) {
  const replies = realmDiscussionReplies(threadId);
  return replies.length
    ? {
        ...emptyComments,
        count: { kind: 'exact' as const, value: replies.length },
        lastActivityAt: replies.at(-1)!.createdAt,
      }
    : emptyComments;
}

function voteSummary(threadId: string, signedIn: boolean) {
  const voters = fixtureVotes.get(threadId);
  const viewerReaction = signedIn ? (voters?.get(storyAccountId()) ?? null) : null;
  const reactions = threadId === thread.id ? { upvote: 291, downvote: 3 } : { upvote: 0, downvote: 0 };
  for (const vote of voters?.values() ?? []) reactions[vote]++;
  return { reactions, viewerReaction };
}

let retryActivity = false;

export function interruptDiscussionActivity() {
  retryActivity = true;
  return () => {
    retryActivity = false;
  };
}

export function interfaceDiscussionFeed(
  thread = newestRealmDiscussions[0]!,
  coverage?: 'conversation-counts' | 'conversation-withheld',
) {
  const target = { targetKind: 'thread', targetId: thread.id } as const;
  const comments = discussionComments(thread.id);
  const item: FeedItem = {
    id: `activity:${thread.id}`,
    source: 'following',
    key: { owner: 'content', kind: 'thread', route: thread.route, id: thread.id },
    occurredAt: thread.createdAt,
    summary: {
      id: thread.id,
      kind: thread.kind,
      title: thread.title,
      createdAt: thread.createdAt,
      author: { displayName: author.displayName, handle: author.handle, avatar: author.avatar },
      excerpt: documentText(thread.firstPost.body),
      reactionTarget: target,
      ...voteSummary(thread.id, true),
      reactionAdvice: { state: 'current', target, allowed: ['upvote', 'downvote'] },
      conversationActivity:
        coverage === 'conversation-withheld'
          ? { state: 'withheld' }
          : {
              state: 'current',
              cohort: 'public',
              count: coverage === 'conversation-counts' ? { kind: 'lower-bound', value: 3 } : comments.count,
              lastActivityAt: comments.lastActivityAt,
            },
    },
    destination: { kind: 'thread', id: thread.id, title: thread.title },
  };
  return { item, reactionsAsOf: voteSource() };
}

function readOnlyParticipant() {
  return participationFixture?.access === 'read-only' && storyAccountId() === participationAccountId;
}

function discussionEngagement(threadId: string, signedIn: boolean): Pick<DiscussionCard, 'interaction' | 'actions'> {
  const { reactions, viewerReaction } = voteSummary(threadId, signedIn);
  const access = !signedIn ? 'sign-in' : readOnlyParticipant() ? 'denied' : 'allowed';
  return {
    interaction: {
      target: { kind: 'thread', id: threadId },
      counts: { state: 'as-of', values: reactions, source: voteSource() },
      viewer: signedIn ? { state: 'current', reaction: viewerReaction } : { state: 'not-applicable' },
    },
    actions: {
      reply: access,
      react: access,
      share: 'available',
    },
  };
}

function fixtureThread(
  suffix: number,
  title: string,
  text: string,
  date: string,
  sha256: string,
  flags: Pick<ReadingPageResponse['thread'], 'question' | 'publishedByDelegate'> = {},
) {
  const body = fromPlainText(text, 'blocks');
  const createdAt = `${date}T18:00:00.000Z`;
  return {
    ...thread,
    ...flags,
    id: id(suffix),
    title,
    createdAt,
    publishedAt: createdAt,
    firstPost: {
      ...thread.firstPost,
      ...(flags.publishedByDelegate ? { publishedByDelegate: true as const } : {}),
      id: id(suffix + 1),
      revisionId: id(suffix + 2),
      threadId: id(suffix),
      body,
      createdAt,
      sha256,
    },
  } satisfies ReadingPageResponse['thread'];
}

export const interfaceRealmDiscussionThreads = [
  { ...thread, question: true as const },
  fixtureThread(
    50,
    'What are you reading this month?',
    'I’m starting an annotated edition of The Odyssey. Tell us what is on your desk and what made you pick it up.',
    '2026-10-29',
    '507cf54f3ed5e6bbe55fa4eb3d908eaf372df1ce630817c498d724e60be782e4',
  ),
  fixtureThread(
    53,
    'Reading The Little Prince again as an adult',
    'The conversations with the fox felt different this time. Which childhood favourite surprised you when you came back to it?',
    '2026-10-31',
    '24c98d4497f4410e2b6d6a1ceea74db24de9c7813dc12e5019f9bb434ba0839b',
  ),
  fixtureThread(
    56,
    'A short book that rewards a second reading',
    'A place for the passages, echoes and deliberate repetitions you only noticed the second time through.',
    '2026-10-26',
    '3873aba60705f2d928229d13562cc4f2a0cd795cb59bfa57edb0004390137d1f',
  ),
  fixtureThread(
    59,
    'How do you compare two translations?',
    'Do you read the same chapter side by side, or finish each edition before checking how the translators handled a particular passage?',
    '2026-10-28',
    'cfc07c9e2b52245c2e4bdda5f24cc8ef06ccffa253bf2328bceb684200a96648',
    { question: true, publishedByDelegate: true },
  ),
];

const earlier = interfaceRealmDiscussionThreads[4]!;
export const lateComparisonReply = {
  ...interfaceRealmReplies[0]!,
  id: id(601),
  revisionId: id(602),
  threadId: earlier.id,
  parentId: earlier.firstPost.id,
  createdAt: '2026-11-04T15:32:00.000Z',
  body: fromPlainText('I mark the passages that sound different, then read those pages side by side.', 'blocks'),
};

export const newestRealmDiscussions = interfaceRealmDiscussionThreads.toSorted(newestPublication);

const reports = [
  ['Long chapters lose their final paragraph', 'The last paragraph goes missing only in chapters above 8,000 words.'],
  ['Apostrophes split proper names', 'In the French edition, O’Connor appears as two names in the index.'],
  ['Mixed scripts change the line order', 'The source and translation switch places in a bilingual caption.'],
  ['The glossary repeats the first entry', 'Each new page starts with a translated copy of the same term.'],
  ['Why do translated footnotes disappear?', 'I can see the markers, but the notes disappear after export.'],
] as const;
let bugReports: ReturnType<typeof createBugReports> | undefined;

function createBugReports(subjectId: string) {
  const discussions = reports.map(([title, description], index) => {
    const item = fixtureThread(400 + index * 3, title, description, '2026-11-0' + (6 - index), 'd'.repeat(64), {
      question: true,
    });
    const subjectIds = [subjectId];
    return { ...item, subjectIds, firstPost: { ...item.firstPost, subjectIds } };
  });
  const footnotes = discussions.at(-1)!;
  const replies = [
    'Does the source have endnotes or footnotes?',
    'Footnotes, with a separate marker for each note.',
    'The first edition uses the same markers. I can reproduce it there.',
    'I still see the translated notes in the editor.',
    'The preview shows every note for me as well.',
    'Which languages did you select?',
    'French to English. It happens in English to Spanish too.',
    'I tried a short passage with two notes and both survived.',
    'Try it with notes on different pages.',
    'That did it. My second page loses its notes.',
    'I see the markers on both pages after saving.',
    'Plain text export keeps the notes at the end.',
    'Can you try the side-by-side layout?',
    'The two-column layout keeps only the source notes.',
    'I checked the output before the layout step. The notes are missing there already.',
    'Does splitting the chapters change the output?',
    'Yes, but the numbering starts over for each part.',
    'Could the model be treating markers as ordinary punctuation?',
    'The old model keeps the same markers, even on long chapters.',
    'The issue began after I changed the export preset.',
    'Which setting keeps the markers and the translated text together?',
    'Choose decoder_42% in the export preset. It preserves note numbers across page breaks.',
  ].map((text, index) => ({
    ...thread.firstPost,
    threadId: footnotes.id,
    authorId: (index % 2 ? mira : jonas).id,
    id: id(500 + index),
    revisionId: id(600 + index),
    parentId: index === 21 ? id(520) : footnotes.firstPost.id,
    createdAt: new Date(Date.parse(footnotes.createdAt) + (index + 1) * 300_000).toISOString(),
    body: fromPlainText(text, 'blocks'),
  }));
  return { discussions, replies };
}

export function prepareBugReports(subjectId: string) {
  const visit = createBugReports(subjectId);
  bugReports = visit;
  return {
    discussions: visit.discussions,
    release: () => {
      if (bugReports === visit) bugReports = undefined;
    },
  };
}

function discussionById(threadId?: string) {
  return (
    interfaceRealmDiscussionThreads.find((item) => item.id === threadId) ??
    bugReports?.discussions.find((item) => item.id === threadId)
  );
}

export function realmDiscussionReplies(threadId: string, signedIn = false) {
  if (threadId === earlier.id && signedIn && storyAccountId() === metadata.creator) return [lateComparisonReply];
  if (threadId === thread.id) return interfaceRealmReplies;
  return bugReports?.replies[0]?.threadId === threadId ? bugReports.replies : [];
}

const lateReplies = 'later_footnotes';
const replyWindow = 20;

function workSummary(languages: readonly string[]) {
  const [language, value] = Object.entries(chosenLabels(interfaceWork.labels, languages))[0] ?? [
    'en',
    interfaceWork.labels.en,
  ];
  return { ...interfaceWork.summary, label: { language, value } };
}

function adoption(summary: ReturnType<typeof classicSummary>, publicationId: string) {
  return {
    publication: {
      realmId: interfaceRealmId,
      subjectId: summary.id,
      publicationId,
      verdict: 'adopt',
      subjectRevisionId: null,
      publishedAt: createdAt,
    },
    summary,
  } satisfies NativeRealmPublicationPage['items'][number];
}

// Only these current publications belong to this Realm. Category pages retain the same order and identities.
function originalAdoptions(languages: readonly string[]) {
  const locale = languages[0] ?? 'en';
  const character = (subjectId: string) =>
    adoption(classicSummary(subjectId, locale), classicFixtureId(subjectId, 800));
  return [
    adoption(workSummary(languages), id(22)),
    adoption(
      {
        id: communityCharacter.id,
        type: 'wd:Q95074',
        types: ['wd:Q95074', 'schema:Thing'],
        label: { language: 'en', value: communityCharacter.label },
        creativeWork: false,
        cover: null,
      },
      id(75),
    ),
    adoption(classicSummary(classics.concepts.familyRelationships.id, locale), id(7401)),
    adoption(classicSummary(classicBook('dream-of-the-red-chamber').id, locale), id(7402)),
    character('0193d100-0000-7000-8000-000000000111'), // Lin Daiyu
    adoption(classicSummary(classics.concepts.society.id, locale), id(7403)),
    adoption(classicSummary(classicBook('les-miserables').id, locale), id(7404)),
    character('0193d100-0000-7000-8000-000000000310'), // Jean Valjean
    adoption(classicSummary(classicBook('war-and-peace').id, locale), id(7405)),
    character('0193d100-0000-7000-8000-000000000218'), // Prince Nikolai Bolkonsky
    adoption(classicSummary(classicBook('ulysses').id, locale), id(7406)),
    character('0193d100-0000-7000-8000-000000000414'), // Stephen Dedalus
  ];
}

// This visit starts just before the curator adds Dream of the Red Chamber.
// Keep every other Realm story on its original published window.
export const curatorId = id(7450);
export const candidateBook = classicBook('dream-of-the-red-chamber');
type ShelfDecisions = Map<string, NonNullable<StoryDecision>>;
let decisions: ShelfDecisions | undefined;

export function prepareCuratorShelf() {
  const visit: ShelfDecisions = new Map();
  for (const { publication } of originalAdoptions(['en'])) {
    if (publication.subjectId !== candidateBook.id)
      visit.set(publication.subjectId, {
        publicationId: publication.publicationId,
        verdict: 'adopt',
        decidedAt: publication.publishedAt,
      });
  }
  decisions = visit;
  return () => {
    if (decisions === visit) decisions = undefined;
  };
}

function adoptions(languages: readonly string[]) {
  const original = originalAdoptions(languages);
  if (!decisions || storyAccountId() !== curatorId) return original;
  return [...decisions.entries()].flatMap(([subjectId, decision]) => {
    const item = original.find(({ summary }) => summary.id === subjectId);
    if (!item || decision.verdict !== 'adopt') return [];
    return [
      {
        ...item,
        publication: { ...item.publication, publicationId: decision.publicationId, publishedAt: decision.decidedAt },
      },
    ];
  });
}

function curatorRequest(request: Request) {
  return storyAccountId() === curatorId && request.headers.has('authorization') ? decisions : undefined;
}

const categoryIds = { characters: id(74), works: id(7410), concepts: id(7411) };

function categoryPage<Key extends keyof typeof categoryIds>(key: Key, languages: readonly string[]) {
  return {
    category: { id: categoryIds[key], key },
    items: adoptions(languages).filter(({ summary }) => {
      if (key === 'characters') return summary.type === 'wd:Q95074';
      if (key === 'concepts') return summary.type === 'skos:Concept';
      return (
        key === 'works' && (summary.type === 'schema:CreativeWork' || summary.types.includes('schema:CreativeWork'))
      );
    }),
    next: null,
  };
}

export function interfaceCharacters(locale = 'en') {
  return categoryPage('characters', [locale]);
}

export function interfaceWorks(locale = 'en') {
  return categoryPage('works', [locale]);
}

export function interfaceConcepts(locale = 'en') {
  return categoryPage('concepts', [locale]);
}

let protectedVisit: { readable: boolean } | undefined;

export function prepareProtectedClub() {
  const visit = { readable: true };
  protectedVisit = visit;
  return () => {
    if (protectedVisit === visit) protectedVisit = undefined;
  };
}

export function withdrawClubAccess() {
  if (protectedVisit) protectedVisit.readable = false;
}

export function clubAccessDenied(request: Request) {
  return protectedVisit && (!protectedVisit.readable || !request.headers.has('authorization'));
}

export function isProtectedClub() {
  return protectedVisit !== undefined;
}

export function interfaceRealmHome(signedIn: boolean, languages: readonly string[] = ['en']): NativeRealmHomePage {
  return {
    realm: {
      ...metadata,
      realmId: interfaceRealmId,
      address: interfaceRealmAddress,
      contextId: id(7),
      visibility: isProtectedClub() ? 'protected' : 'public',
      discoverability: isProtectedClub() ? 'hidden' : 'listed',
      joinPolicy: isProtectedClub() ? 'invite_only' : 'open',
      publicDescription: '',
      title: interfaceRealmTitle,
      summary: description,
      ownershipState: 'owned',
      orphanedAt: null,
      claimEligibleAt: null,
      governanceReadOnly: false,
      votes: {},
      presentation: { avatarMediaId: image.id, bannerMediaId: bannerImage.id, rules: null },
    },
    presentation,
    discussions: {
      state: 'current',
      complete: newestRealmDiscussions.length <= 3,
      pinRevision: '0',
      threads: newestRealmDiscussions.slice(0, 3).map((discussion) => ({
        thread: discussion,
        pinned: false,
        target: { kind: 'thread', id: discussion.id, boardId: discussionPolicyId },
        comments: discussionComments(discussion.id),
        ...discussionEngagement(discussion.id, signedIn),
      })),
    },
    publications: { items: adoptions(languages), next: null },
    viewer: signedIn ? { readability: 'allowed', membership, participation: 'allowed' } : { state: 'anonymous' },
    actions: signedIn
      ? {
          state: 'current',
          enter: {
            state: 'available',
            method: 'GET',
            path: `/v1/realms/${interfaceRealmId}`,
            body: null,
            expectedStatus: 200,
          },
          manage: { state: 'prohibited', reason: 'not_authorized' },
          leave: {
            state: 'available',
            method: 'DELETE',
            path: `/v1/realms/${interfaceRealmId}/membership`,
            body: null,
            expectedStatus: 202,
          },
        }
      : { state: 'sign-in' },
  };
}

function requestLanguages(request: Request): string[] {
  return new URL(request.url).searchParams.getAll('languages');
}

/** Only named opaque fixture coordinates change the supplied inventory page. */
export function interfaceInventory(cursor: string | null): MyRealmsNativePage | undefined {
  if (cursor === interfaceCursors.sparse) return { items: [], next: interfaceCursors.next };
  if (cursor !== interfaceCursors.member && cursor !== interfaceCursors.withheld && cursor !== interfaceCursors.next)
    return;
  const actions: MyRealmsNativePage['items'][number]['current']['actions'] = {
    state: 'current',
    enter:
      cursor === interfaceCursors.withheld
        ? { state: 'prohibited', reason: 'not_authorized' }
        : {
            state: 'available',
            method: 'GET',
            path: `/v1/realms/${interfaceRealmId}`,
            body: null,
            expectedStatus: 200,
          },
    manage:
      cursor === interfaceCursors.withheld
        ? { state: 'prohibited', reason: 'not_authorized' }
        : {
            state: 'available',
            method: 'GET',
            path: `/v1/realms/${interfaceRealmId}/settings`,
            body: null,
            expectedStatus: 200,
          },
    leave: {
      state: 'available',
      method: 'DELETE',
      path: `/v1/realms/${interfaceRealmId}/membership`,
      body: null,
      expectedStatus: 202,
    },
  };
  return {
    items: [
      {
        realmId: interfaceRealmId,
        name: interfaceRealmTitle,
        role: 'member',
        current: {
          description,
          avatar,
          banner,
          destination: { kind: 'realm', realmId: interfaceRealmId },
          viewer: { readability: 'allowed', membership, participation: 'allowed' },
          actions,
        },
      },
    ],
    next: null,
  };
}

export type ParticipationAccess = 'allowed' | 'read-only' | 'join-denied';

type JoinResponse = 'immediate' | 'delayed' | 'lost';
type HomeRecovery = {
  title: string;
  failNext: 'public' | 'personal' | null;
  address?: 'closed' | 'reassigned';
};

let participationFixture:
  | {
      member: boolean;
      access: ParticipationAccess;
      following: boolean;
      followReadsUntilJoined: number;
      join: JoinResponse | 'publishing';
      watching: boolean;
      watchRevision: number;
      watchChoiceIds?: readonly string[];
      recovery?: { reader: string; outcome: HomeRecovery };
    }
  | undefined;

export function prepareRealmParticipationFixture(
  member: boolean,
  access: ParticipationAccess = 'allowed',
  following = member,
  join: JoinResponse = 'immediate',
  watchChoiceIds?: readonly string[],
) {
  participationFixture = {
    member,
    access,
    following,
    followReadsUntilJoined: 0,
    join,
    watching: !!watchChoiceIds,
    watchRevision: watchChoiceIds ? 1 : 0,
    ...(watchChoiceIds ? { watchChoiceIds } : {}),
  };
  return () => {
    participationFixture = undefined;
  };
}

export function prepareRealmHomeRecovery(recovery: HomeRecovery) {
  const release = prepareRealmParticipationFixture(true, 'allowed', false);
  participationFixture!.recovery = { reader: storyAccountId(), outcome: recovery };
  return release;
}

function homeRecovery() {
  const recovery = participationFixture?.recovery;
  return recovery?.reader === storyAccountId() ? recovery.outcome : undefined;
}

function fixtureRealmHome(request: Request) {
  const signedIn = request.headers.has('authorization');
  if (clubAccessDenied(request)) return { status: 404 };
  const recovery = homeRecovery();
  if (recovery?.failNext === (signedIn ? 'personal' : 'public')) {
    recovery.failNext = null;
    return { status: 503, code: 'dependency_unavailable' };
  }
  const home = interfaceRealmHome(signedIn, requestLanguages(request));
  const club = signedIn && readingClub();
  if (club) home.presentation = { ...home.presentation, readingSchedule: club.schedule };
  if (recovery) {
    home.realm.title = recovery.title;
    home.presentation = { ...home.presentation, name: recovery.title };
  }
  if (signedIn && participationFixture && !participationFixture.member && home.actions.state === 'current') {
    home.viewer = {
      readability: 'allowed',
      membership: { state: 'none', since: null, reservationId: null, transactionId: null },
      participation: participationFixture.access === 'read-only' ? 'denied' : 'allowed',
    };
    home.actions.leave = { state: 'prohibited', reason: 'not_authorized' };
    // The invalidated Home still observes the pre-join state. Only a later read sees publication.
    if (participationFixture.join === 'publishing') participationFixture.member = true;
  }
  return { status: 200, ...home };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/subjects:suggest',
    story: ({ request }) => {
      if (!decisions || storyAccountId() !== curatorId) return;
      const params = new URL(request.url).searchParams;
      const query = params.get('q')?.trim().toLowerCase();
      if (!query || params.has('filter')) return;
      const languages = requestLanguages(request);
      const subjects = classicBooks
        .filter((book) => Object.values(book.title).some((text) => text.toLowerCase().includes(query)))
        .map((book) => ({
          id: book.id,
          type: 'schema:Book',
          labels: chosenLabels(book.title, languages),
          summary: classicSummary(book.id, languages[0]),
          facts: { 'schema:datePublished': [{ kind: 'time', year: book.year }] },
        }));
      if (subjects.length) return { status: 200, subjects, as_of: createdAt };
    },
  },
  {
    method: 'GET',
    path: new RegExp(`^/v1/realms/${interfaceRealmId}/publications/([^/]+)/preparation$`),
    story: ({ request, match }) => {
      const visit = curatorRequest(request);
      if (!visit) return;
      const subjectId = match?.[1];
      const locale = request.headers.get('accept-language')?.split(',')[0] ?? 'en';
      const item = originalAdoptions([locale]).find(({ summary }) => summary.id === subjectId);
      if (!item || !subjectId) return { status: 404, code: 'not_found' };
      const { label, cover } = item.summary;
      const preparation = storyPublicationReview(
        curatorId,
        { realmId: interfaceRealmId, contextId: id(7), title: { state: 'available', value: interfaceRealmTitle } },
        subjectId,
        {
          label: label ? { state: 'available', ...label } : { state: 'empty' },
          cover: cover ? { state: 'available', value: cover } : { state: 'empty' },
        },
        visit.get(subjectId) ?? null,
      );
      return { status: 200, preparation };
    },
  },
  {
    method: 'POST',
    path: new RegExp(`^/v1/realms/${interfaceRealmId}/publications(?:/([^/]+):(withdraw|reject))?$`),
    story: async ({ request, match }) => {
      const visit = curatorRequest(request);
      if (!visit) return;
      const body: unknown = match?.[1] ? null : await request.json();
      const subjectId = match?.[1] ?? (isRecord(body) ? body.subjectId : undefined);
      const verdict = match?.[2] ?? 'adopt';
      if (
        typeof subjectId !== 'string' ||
        !originalAdoptions(['en']).some(({ summary }) => summary.id === subjectId) ||
        !request.headers.has('idempotency-key') ||
        (verdict !== 'adopt' && verdict !== 'withdraw' && verdict !== 'reject')
      ) {
        return { status: 400, code: 'invalid_request' };
      }
      const existing = visit.get(subjectId);
      if (
        (!existing && verdict !== 'adopt') ||
        request.headers.get('if-match') !== (existing ? JSON.stringify(existing.publicationId) : null)
      )
        return { status: 412, code: 'precondition_failed' };
      const publicationId = crypto.randomUUID();
      const publishedAt = new Date().toISOString();
      visit.delete(subjectId);
      const rest = [...visit.entries()];
      visit.clear();
      visit.set(subjectId, { publicationId, verdict, decidedAt: publishedAt });
      for (const [key, value] of rest) visit.set(key, value);
      return {
        status: 201,
        publication: {
          realmId: interfaceRealmId,
          subjectId,
          publicationId,
          verdict,
          publishedAt,
          subjectRevisionId: null,
          predecessor: existing?.publicationId ?? null,
        },
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/accounts',
    story: ({ request }) => {
      if (new URL(request.url).searchParams.get('ids') !== author.id) return;
      return { status: 200, accounts: [{ ...author, state: 'active', kind: 'actor', automated: false }], next: null };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/threads\/([^/]+)\/posts\/([^/]+)\/location$/,
    story: ({ match, request }) => {
      const selected = discussionById(match?.[1]);
      if (!selected) return;
      const post = match?.[2];
      if (post === selected.firstPost.id) return { status: 200, cursor: null };
      const replies = realmDiscussionReplies(selected.id, request.headers.has('authorization'));
      const index = replies.findIndex((reply) => reply.id === post);
      if (index < 0) return { status: 404, code: 'not_found' };
      const position = new URL(request.url).searchParams.get('sort') === 'new' ? replies.length - index - 1 : index;
      return { status: 200, cursor: position >= replyWindow ? lateReplies : null };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/accounts\/([^/]+)\/(posts|threads)$/,
    story: ({ match, request }) => {
      const params = new URL(request.url).searchParams;
      if (
        params.get('realmId') !== interfaceRealmId ||
        match?.[1] !== storyAccountId() ||
        !request.headers.has('authorization')
      )
        return;
      const reader = match[1];
      const oldest = params.get('order') === 'oldest';
      if (match[2] === 'posts') {
        const posts = interfaceRealmReplies
          .filter((post) => post.authorId === reader)
          .map((post) => ({ ...post, thread: { id: thread.id, title: thread.title } }));
        return { status: 200, posts: oldest ? posts : posts.reverse(), next: null };
      }
      const threads = newestRealmDiscussions.filter(
        (row) => row.authorId === reader && row.kind === params.get('kind'),
      );
      if (oldest) threads.reverse();
      const next = oldest ? 'newer/+posts=' : 'older/+posts=';
      if (params.has('cursor'))
        return params.get('cursor') === next && threads.length > 3
          ? { status: 200, threads: threads.slice(3), next: null }
          : { status: 400, code: 'invalid_cursor' };
      return { status: 200, threads: threads.slice(0, 3), next: threads.length > 3 ? next : null };
    },
  },
  {
    method: 'POST',
    path: '/v1/viewerActions',
    story: async ({ request }) => {
      const fixture = participationFixture;
      if (!fixture || storyAccountId() !== participationAccountId || !request.headers.has('authorization')) return;
      const { resources } = (await request.json()) as { resources: { id: string; type: string }[] };
      if (resources.length !== 1 || resources[0]?.type !== 'community.realm' || resources[0].id !== interfaceRealmId)
        return;
      if (fixture !== participationFixture || storyAccountId() !== participationAccountId) return;
      const viewerActions =
        !fixture.member && fixture.access === 'allowed' ? [{ action: 'realm:join', operations: ['realm.join'] }] : [];
      return { status: 200, resources: [{ ...resources[0], viewerActions }] };
    },
  },
  {
    method: 'POST',
    path: `/v1/realms/${interfaceRealmId}/membership`,
    story: ({ request }) => {
      if (!participationFixture || storyAccountId() !== participationAccountId || !request.headers.has('authorization'))
        return;
      if (participationFixture.access !== 'allowed') return { status: 403 };
      if (participationFixture.join === 'delayed') participationFixture.join = 'publishing';
      else participationFixture.member = true;
      // Let the read confirm membership before the workflow's follow becomes visible.
      if (!participationFixture.following) participationFixture.followReadsUntilJoined = 1;
      if (participationFixture.join === 'lost') {
        participationFixture.join = 'immediate';
        return { status: 503 };
      }
      return { status: 202, workflowId: id(90) };
    },
  },
  ...(['GET', 'PUT', 'DELETE', 'PATCH'] as const).map((method): FakeRoute => ({
    method,
    path: `/v1/follows/${interfaceRealmId}`,
    story: ({ request }) => {
      const fixture = participationFixture;
      if (!fixture || !request.headers.has('authorization')) return;
      if (method === 'PUT' || method === 'DELETE') {
        fixture.following = method === 'PUT';
        fixture.followReadsUntilJoined = 0;
      }
      const following = fixture.following;
      if (method === 'GET' && fixture.followReadsUntilJoined > 0 && --fixture.followReadsUntilJoined === 0)
        fixture.following = true;
      return storyFollowPoint(fixture, request, {
        targetId: interfaceRealmId,
        state: following ? 'following' : 'unfollowed',
      });
    },
  })),
  {
    method: 'GET',
    path: `/v1/publication-places/${interfaceRealmId}/watch`,
    story: async ({ request }) => {
      const fixture = participationFixture;
      if (!fixture || !request.headers.has('authorization')) return;
      const { watching, watchRevision } = fixture;
      return {
        status: 200,
        placeId: interfaceRealmId,
        accountId: storyAccountId(),
        viewer: {
          state: 'current',
          watching,
          revision: watchRevision,
          ...(fixture.watchChoiceIds
            ? { scope: (await import('./discussion-watch')).storyWatchScope(fixture.watchChoiceIds) }
            : {}),
        },
        actions: {
          watch: watching ? 'not-applicable' : 'available',
          unwatch: watching ? 'available' : 'not-applicable',
          replace: watching ? 'available' : 'not-applicable',
        },
        source: { epoch: 1, position: String(watchRevision) },
      };
    },
  },
  {
    method: 'PUT',
    path: `/v1/publication-places/${interfaceRealmId}/watch`,
    story: async ({ request }) => {
      const fixture = participationFixture;
      if (!fixture || !request.headers.has('authorization')) return;
      const { watching, expectedRevision, selection, replace } = (await request.json()) as {
        watching: boolean;
        expectedRevision: number;
        selection?: { choiceIds: string[]; policyRevision: number };
        replace?: true;
      };
      const replacing =
        fixture.watching &&
        watching &&
        selection?.choiceIds.toSorted().join(',') !== fixture.watchChoiceIds?.toSorted().join(',');
      if (fixture.watchRevision !== expectedRevision || !!replace !== replacing) return { status: 409 };
      if (selection) {
        const scope = (await import('./discussion-watch')).storyWatchScope(selection.choiceIds);
        if (!scope || scope.incomplete) return { status: 404 };
        if (scope.policyRevision !== selection.policyRevision) return { status: 409 };
        fixture.watchChoiceIds = selection.choiceIds;
      } else delete fixture.watchChoiceIds;
      fixture.watching = watching;
      return { status: 200, watching, revision: ++fixture.watchRevision };
    },
  },
  {
    method: 'GET',
    path: `/v1/realmAddresses/${interfaceRealmAddress}`,
    story: () => {
      const address = homeRecovery()?.address;
      if (address === 'closed') return { status: 403, code: 'platform_closed' };
      return { status: 200, realmId: address === 'reassigned' ? id(98) : interfaceRealmId };
    },
  },
  {
    method: 'GET',
    path: `/v1/realms/${interfaceRealmId}/presentation`,
    story: ({ request }) => ({
      status: 200,
      community: {
        ...presentation,
        join: request.headers.has('authorization')
          ? { membership: 'member', action: 'leave' }
          : { membership: 'unknown', action: 'sign-in' },
      },
    }),
  },
  {
    method: 'GET',
    path: `/v1/realms/${interfaceRealmId}`,
    story: ({ request }) =>
      clubAccessDenied(request) ? { status: 404 } : { status: 200, realm: interfaceRealmHome(false).realm },
  },
  {
    method: 'GET',
    path: `/v1/realms/${interfaceRealmId}/home`,
    story: ({ request }) => fixtureRealmHome(request),
  },
  {
    method: 'GET',
    path: `/v1/realms/${interfaceRealmId}/publicationShelf`,
    story: ({ request }) => {
      const query = new URL(request.url).searchParams;
      if (query.has('cursor')) return { status: 400, code: 'invalid_cursor' };
      if (query.getAll('category').length > 1) return { status: 400, code: 'invalid_request' };
      const languages = requestLanguages(request);
      const category = query.get('category');
      if (category === null) return { status: 200, items: adoptions(languages), next: null };
      if (category !== 'characters' && category !== 'works' && category !== 'concepts')
        return { status: 400, code: 'invalid_request' };
      return { status: 200, ...categoryPage(category, languages) };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/threads\/([^/]+)\/read-frontier$/,
    story: ({ match, request }) => {
      const selected = interfaceRealmDiscussionThreads.find((item) => item.id === match?.[1]);
      if (!selected) return;
      if (request.headers.get('authorization') !== 'Bearer recorded-story-token') return { status: 401 };
      if (storyAccountId() !== metadata.creator || selected.id !== thread.id) return { status: 200, state: 'none' };
      return {
        status: 200,
        state: 'marked',
        version: id(7420),
        mark: { postId: thread.firstPost.id, edge: 'through' },
        next: { state: 'unread', postId: interfaceRealmReplies[0]!.id },
      };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/threads\/([^/]+)\/reply-lock$/,
    story: ({ match }) => {
      if (!discussionById(match?.[1])) return;
      return { status: 200, __responseBody: { version: null, reason: null, canManage: false } };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/threads\/([^/]+)(\/reading-page)?$/,
    story: ({ match, request }) => {
      const selected = discussionById(match?.[1]);
      if (!selected) return;
      const signedIn = request.headers.has('authorization');
      const voter = storyAccountId();
      const observation = voteSummary(selected.id, signedIn);
      const countedThread = signedIn
        ? { ...selected, ...observation }
        : { ...selected, reactions: observation.reactions };
      if (!match?.[2]) return { status: 200, thread: countedThread, reactionsAsOf: voteSource() };
      const params = new URL(request.url).searchParams;
      const replies = realmDiscussionReplies(selected.id, request.headers.has('authorization'));
      const ordered = params.get('sort') === 'new' ? replies.toReversed() : replies;
      const cursor = params.get('cursor');
      if (cursor && (cursor !== lateReplies || ordered.length <= replyWindow))
        return { status: 400, code: 'invalid_cursor' };
      const items = cursor ? ordered.slice(replyWindow) : ordered.slice(0, replyWindow);
      const page = authoredReadingPage(countedThread, items, items.length ? [author, mira, jonas] : [author]);
      if (signedIn && selected.id === readingClubPollId && readingClub()) page.hasPoll = true;
      page.query.cursor = cursor;
      page.replies.next = !cursor && ordered.length > replyWindow ? lateReplies : null;
      const comments = discussionComments(selected.id);
      page.conversationActivity = {
        state: 'current',
        cohort: 'public',
        count: { kind: 'exact', value: replies.length },
        lastActivityAt: replies.at(-1)?.createdAt ?? comments.lastActivityAt,
      };
      if (retryActivity && selected.id === thread.id) {
        retryActivity = false;
        page.conversationActivity = { state: 'unavailable', retryable: true };
      }
      page.reactionsAsOf = voteSource();
      page.viewer = signedIn && voter ? { kind: 'account', id: voter } : { kind: 'anonymous' };
      const state = !signedIn ? 'sign_in_required' : readOnlyParticipant() ? 'denied' : 'available';
      page.actions = {
        state: 'current',
        retryable: false,
        references: [
          {
            type: 'content.thread',
            id: selected.id,
            state: 'current',
            operations: [
              { operationId: 'thread.set_reaction', action: 'reaction:set', state },
              { operationId: 'thread.clear_reaction', action: 'reaction:clear', state },
            ],
          },
        ],
        reply: { state },
      };
      page.currentness.actions = 'current';
      if (state === 'available') prepareLinkedDiscussion(request, page);
      return { status: 200, __responseBody: page };
    },
  },
  {
    method: 'PUT',
    path: /^\/v1\/threads\/([^/]+)\/reaction$/,
    story: async ({ match, request }) => {
      const selected = discussionById(match?.[1]);
      if (!selected) return;
      if (!request.headers.has('authorization')) return { status: 401, code: 'need_authentication' };
      if (readOnlyParticipant()) return { status: 403 };
      const { kind } = (await request.json()) as { kind?: unknown };
      if (kind !== 'upvote' && kind !== 'downvote') return { status: 400, code: 'invalid' };
      const voters = fixtureVotes.get(selected.id) ?? new Map<string, Vote>();
      voters.set(storyAccountId(), kind);
      fixtureVotes.set(selected.id, voters);
      votePosition++;
      return { status: 200, targetKind: 'thread', targetId: selected.id, kind };
    },
  },
  {
    method: 'DELETE',
    path: /^\/v1\/threads\/([^/]+)\/reaction$/,
    story: ({ match, request }) => {
      const selected = discussionById(match?.[1]);
      if (!selected) return;
      if (!request.headers.has('authorization')) return { status: 401, code: 'need_authentication' };
      if (readOnlyParticipant()) return { status: 403 };
      fixtureVotes.get(selected.id)?.delete(storyAccountId());
      votePosition++;
      return { status: 200, targetKind: 'thread', targetId: selected.id, kind: null };
    },
  },
  {
    method: 'POST',
    path: '/v1/subjects:search',
    story: async ({ request }) => {
      const body: unknown = await request.json();
      if (!isRecord(body) || body.representation !== undefined) return;
      const filter = JSON.stringify(body.filter);
      const { scope } = parseSearchResourceScope(filter);
      if (scope?.kind !== 'realm' || scope.id !== interfaceRealmId) return;
      if (body.sort === 'rating' || body.cursor || removeSearchResourceScope(filter))
        return { status: 503, code: 'unavailable' };
      if (body.text !== undefined && typeof body.text !== 'string') return { status: 503, code: 'unavailable' };
      const text = body.text?.trim().toLocaleLowerCase() ?? '';
      const match = Object.values(interfaceWork.labels).some((label) => label.toLocaleLowerCase().includes(text));
      const summary = workSummary(languageList(body.languages));
      const subjects = match ? [{ ...interfaceWork, summary }] : [];
      return { status: 200, subjects, next: null, as_of: createdAt };
    },
  },
];
