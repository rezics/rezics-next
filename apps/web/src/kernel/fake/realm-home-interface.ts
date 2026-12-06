import { fromPlainText } from '@rezics/document';
import type { ReadingPageResponse } from '@rezics/client';
import type { NativeRealmHomePage } from '../../community/realm-home-native';
import type { FeedItem } from '../../features/pages/home-feed-read';
import type { MyRealmsNativePage } from '../../community/my-realms-current/contract';
import { parseSearchResourceScope, removeSearchResourceScope } from '../../search/advanced-scope';
import type { FakeRoute } from '../fake-modules';
import searchRecording from '../recorded/search-typed.json';
import { image, bannerImage } from './community';
import { chosenLabels, isRecord, languageList } from './languages';
import { authoredReadingPage } from './thread-reading-page';
import { storyAccountId } from './identities';

// Deliberately synthetic installed-contract responses for the actual route stories.
// These supply no native producer, workflow or browser verification evidence.
const id = (suffix: number) => `01a1a800-0000-7000-8000-${String(suffix).padStart(12, '0')}`;
export const interfaceRealmId = id(2);
export const interfaceSpaceId = id(1);
export const interfaceSpaceAddress = 'readers-realm';
export const interfaceSpaceTitle = 'The Evening Reading Room';
export const interfaceRealmTitle = 'Readers Across Languages';
export const interfaceGlobalTitle = 'The Open Reading Space';
export const interfaceThreadTitle = 'Which translation stayed with you?';
export const interfaceBoardId = id(11);
export const interfaceBoardTitle = 'Reading together';
export const interfaceReviewBoardTitle = 'Reviews and rereads';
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
  spaceId: interfaceSpaceId,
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
  authorId: id(4),
  kind: 'discussion',
  licence: 'CC-BY-4.0',
  subjectIds: [],
  placeId: interfaceRealmId,

  boardId: interfaceBoardId,
  visibility: 'published',
  securityRevision: '1',
  availability: 'available',
  createdAt,
  firstPost: {
    id: id(14),
    threadId: id(12),
    route: 1,
    authorId: id(4),
    parentId: null,
    licence: 'CC-BY-4.0',
    subjectIds: [],
    boardId: interfaceBoardId,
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
type BoardCard = Extract<NativeRealmHomePage['discussions'], { state: 'current' }>['threads'][number];
const fixtureVotes = new Map<string, Map<string, Vote>>();
let votePosition = 1;
const voteSource = () => ({ epoch: 1, position: String(votePosition) });
const commentTexts = [
  'I liked the one that kept the fox’s lines short.',
  'The older edition felt more direct to me.',
  'The notes changed how I read the opening.',
  'I want to read both translations side by side.',
];
const fixtureReplies = commentTexts.map((text, index) => ({
  ...thread.firstPost,
  id: id(70 + index),
  revisionId: id(74 + index),
  parentId: thread.firstPost.id,
  body: fromPlainText(text, 'blocks'),
}));
function discussionComments(threadId: string) {
  return threadId === thread.id
    ? { ...emptyComments, count: { kind: 'exact' as const, value: fixtureReplies.length }, lastActivityAt: createdAt }
    : emptyComments;
}

function voteSummary(threadId: string, signedIn: boolean) {
  const voters = fixtureVotes.get(threadId);
  const viewerReaction = signedIn ? (voters?.get(storyAccountId()) ?? null) : null;
  const reactions = threadId === thread.id ? { upvote: 291, downvote: 3 } : { upvote: 0, downvote: 0 };
  for (const vote of voters?.values() ?? []) reactions[vote]++;
  return { reactions, viewerReaction };
}

export function interfaceDiscussionFeed() {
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
      excerpt: 'Which translation would you read again?',
      reactionTarget: target,
      ...voteSummary(thread.id, true),
      reactionAdvice: { state: 'current', target, allowed: ['upvote', 'downvote'] },
      conversationActivity: {
        state: 'current',
        cohort: 'public',
        count: comments.count,
        lastActivityAt: comments.lastActivityAt,
      },
    },
    destination: { kind: 'thread', id: thread.id, title: thread.title },
  };
  return { item, reactionsAsOf: voteSource() };
}

function discussionEngagement(threadId: string, signedIn: boolean): Pick<BoardCard, 'interaction' | 'actions'> {
  const { reactions, viewerReaction } = voteSummary(threadId, signedIn);
  return {
    interaction: {
      target: { kind: 'thread', id: threadId },
      counts: { state: 'as-of', values: reactions, source: voteSource() },
      viewer: signedIn ? { state: 'current', reaction: viewerReaction } : { state: 'not-applicable' },
    },
    actions: {
      reply: signedIn ? 'allowed' : 'sign-in',
      react: signedIn ? 'allowed' : 'sign-in',
      share: 'available',
    },
  };
}

const boardDetails = {
  realmId: interfaceRealmId,
  route: 1,
  visibility: 'published',
  securityRevision: '1',
  createdAt,
  availability: 'available',
} as const;
const reviewBoardId = id(13);
const translationBoardId = id(40);

function fixtureThread(suffix: number, boardId: string, title: string, text: string, date: string, sha256: string) {
  const body = fromPlainText(text, 'blocks');
  const createdAt = `${date}T18:00:00.000Z`;
  return {
    ...thread,
    id: id(suffix),
    title,
    boardId,

    createdAt,
    firstPost: {
      ...thread.firstPost,
      id: id(suffix + 1),
      revisionId: id(suffix + 2),
      threadId: id(suffix),
      boardId,
      body,
      createdAt,
      sha256,
    },
  } satisfies ReadingPageResponse['thread'];
}

function recentThreads(...threads: ReadingPageResponse['thread'][]) {
  return {
    state: 'current' as const,
    pinRevision: '0',
    complete: true,
    threads: threads.map((thread) => ({
      thread,
      pinned: false,
      target: { kind: 'thread' as const, id: thread.id, boardId: thread.boardId! },
      comments: discussionComments(thread.id),
      ...discussionEngagement(thread.id, false),
    })),
  };
}

const boards = [
  {
    ...boardDetails,
    id: interfaceBoardId,
    title: interfaceBoardTitle,
    purpose: 'discussion',
    recent: recentThreads(
      thread,
      fixtureThread(
        50,
        interfaceBoardId,
        'What are you reading this month?',
        'I’m starting an annotated edition of The Odyssey. Tell us what is on your desk and what made you pick it up.',
        '2026-10-29',
        '507cf54f3ed5e6bbe55fa4eb3d908eaf372df1ce630817c498d724e60be782e4',
      ),
    ),
  },
  {
    ...boardDetails,
    id: reviewBoardId,
    title: interfaceReviewBoardTitle,
    purpose: 'reviews',
    recent: recentThreads(
      fixtureThread(
        53,
        reviewBoardId,
        'Reading The Little Prince again as an adult',
        'The conversations with the fox felt different this time. Which childhood favourite surprised you when you came back to it?',
        '2026-10-31',
        '24c98d4497f4410e2b6d6a1ceea74db24de9c7813dc12e5019f9bb434ba0839b',
      ),
      fixtureThread(
        56,
        reviewBoardId,
        'A short book that rewards a second reading',
        'A place for the passages, echoes and deliberate repetitions you only noticed the second time through.',
        '2026-10-26',
        '3873aba60705f2d928229d13562cc4f2a0cd795cb59bfa57edb0004390137d1f',
      ),
    ),
  },
  {
    ...boardDetails,
    id: translationBoardId,
    title: 'The translation desk',
    purpose: 'discussion',
    recent: recentThreads(
      fixtureThread(
        59,
        translationBoardId,
        'How do you compare two translations?',
        'Do you read the same chapter side by side, or finish each edition before checking how the translators handled a particular passage?',
        '2026-10-28',
        'cfc07c9e2b52245c2e4bdda5f24cc8ef06ccffa253bf2328bceb684200a96648',
      ),
    ),
  },
];
export const interfaceRealmDiscussionThreads = boards.flatMap((board) =>
  board.recent.threads.map(({ thread }) => thread),
);

function workSummary(languages: readonly string[]) {
  const [language, value] = Object.entries(chosenLabels(interfaceWork.labels, languages))[0] ?? [
    'en',
    interfaceWork.labels.en,
  ];
  return { ...interfaceWork.summary, label: { language, value } };
}

export function interfaceRealmHome(signedIn: boolean, languages: readonly string[] = ['en']): NativeRealmHomePage {
  return {
    realm: {
      ...metadata,
      realmId: interfaceRealmId,
      spaceId: interfaceSpaceId,
      contextId: id(7),
      visibility: 'public',
      title: interfaceRealmTitle,
      summary: description,
      ownershipState: 'owned',
      orphanedAt: null,
      claimEligibleAt: null,
      governanceReadOnly: false,
      votes: {},
      presentation: { avatarMediaId: image.id, bannerMediaId: bannerImage.id, rules: null },
    },
    space: {
      ...metadata,
      spaceId: interfaceSpaceId,
      realmId: interfaceRealmId,
      address: interfaceSpaceAddress,
      title: interfaceSpaceTitle,
      summary: 'A shared place for reading notes, thoughtful reviews, and conversations across languages.',
    },
    presentation,
    discussions: {
      state: 'current',
      complete: true,
      pinRevision: '0',
      threads: boards[0]!.recent.threads.map((row) => ({
        ...row,
        pinned: false,
        ...discussionEngagement(row.thread.id, signedIn),
      })),
    },
    publications: {
      items: [
        {
          publication: {
            realmId: interfaceRealmId,
            subjectId: interfaceWork.id,
            publicationId: id(22),
            verdict: 'adopt',
            subjectRevisionId: null,
            publishedAt: createdAt,
          },
          summary: workSummary(languages),
        },
      ],
      next: null,
    },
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
          spaceId: interfaceSpaceId,
          viewer: { readability: 'allowed', membership, participation: 'allowed' },
          actions,
        },
      },
    ],
    next: null,
  };
}

let participationFixture:
  | {
      member: boolean;
      following: boolean;
      followReadsUntilJoined: number;
      watching: boolean;
      watchRevision: number;
    }
  | undefined;

export function prepareRealmParticipationFixture(member: boolean) {
  participationFixture = { member, following: member, followReadsUntilJoined: 0, watching: false, watchRevision: 0 };
  return () => {
    participationFixture = undefined;
  };
}

function fixtureRealmHome(signedIn: boolean, languages: readonly string[]) {
  const home = interfaceRealmHome(signedIn, languages);
  if (signedIn && participationFixture && !participationFixture.member && home.actions.state === 'current') {
    home.viewer = {
      readability: 'allowed',
      membership: { state: 'none', since: null, reservationId: null, transactionId: null },
      participation: 'allowed',
    };
    home.actions.leave = { state: 'prohibited', reason: 'not_authorized' };
  }
  return home;
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/viewerActions',
    story: async ({ request }) => {
      if (!participationFixture || !request.headers.has('authorization')) return;
      const { resources } = (await request.json()) as { resources: { id: string; type: string }[] };
      if (resources.length !== 1 || resources[0]?.type !== 'community.realm' || resources[0].id !== interfaceRealmId)
        return;
      return {
        status: 200,
        resources: [{ ...resources[0], viewerActions: [{ action: 'realm:join', operations: ['realm.join'] }] }],
      };
    },
  },
  {
    method: 'POST',
    path: `/v1/realms/${interfaceRealmId}/membership`,
    story: ({ request }) => {
      if (!participationFixture || !request.headers.has('authorization')) return;
      participationFixture.member = true;
      // Let the read confirm membership before the workflow's follow becomes visible.
      if (!participationFixture.following) participationFixture.followReadsUntilJoined = 1;
      return { status: 202, workflowId: id(90) };
    },
  },
  ...(['GET', 'PUT', 'DELETE'] as const).map((method): FakeRoute => ({
    method,
    path: `/v1/follows/${interfaceSpaceId}`,
    story: ({ request }) => {
      const fixture = participationFixture;
      if (!fixture || !request.headers.has('authorization')) return;
      if (method !== 'GET') {
        fixture.following = method === 'PUT';
        fixture.followReadsUntilJoined = 0;
      }
      const following = fixture.following;
      if (method === 'GET' && fixture.followReadsUntilJoined > 0 && --fixture.followReadsUntilJoined === 0)
        fixture.following = true;
      return { status: 200, follow: { targetId: interfaceSpaceId, state: following ? 'following' : 'unfollowed' } };
    },
  })),
  {
    method: 'GET',
    path: `/v1/publication-places/${interfaceRealmId}/watch`,
    story: ({ request }) => {
      const fixture = participationFixture;
      if (!fixture || !request.headers.has('authorization')) return;
      const { watching, watchRevision } = fixture;
      return {
        status: 200,
        placeId: interfaceRealmId,
        accountId: storyAccountId(),
        viewer: { state: 'current', watching, revision: watchRevision },
        actions: {
          watch: watching ? 'not-applicable' : 'available',
          unwatch: watching ? 'available' : 'not-applicable',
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
      const { watching, expectedRevision } = (await request.json()) as { watching: boolean; expectedRevision: number };
      if (fixture.watchRevision !== expectedRevision) return { status: 409 };
      fixture.watching = watching;
      return { status: 200, watching, revision: ++fixture.watchRevision };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/spaceAddresses\/(readers-realm|readers-global)$/,
    story: ({ match }) => ({ status: 200, spaceId: match?.[1] === 'readers-global' ? id(31) : interfaceSpaceId }),
  },
  {
    method: 'GET',
    path: `/v1/spaces/${interfaceSpaceId}`,
    story: ({ request }) => {
      const signedIn = request.headers.has('authorization');
      return {
        status: 200,
        space: interfaceRealmHome(false).space,
        community: {
          ...presentation,
          join: signedIn ? { membership: 'member', action: 'leave' } : { membership: 'unknown', action: 'sign-in' },
        },
      };
    },
  },
  {
    method: 'GET',
    path: `/v1/spaces/${id(31)}`,
    story: () => ({
      status: 200,
      space: {
        ...metadata,
        spaceId: id(31),
        realmId: null,
        address: 'readers-global',
        title: interfaceGlobalTitle,
        summary: 'An open meeting place for readers. This Space has no Realm catalogue or discussion boards attached.',
      },
    }),
  },
  {
    method: 'GET',
    path: `/v1/realms/${interfaceRealmId}`,
    story: () => ({ status: 200, realm: interfaceRealmHome(false).realm }),
  },
  {
    method: 'GET',
    path: `/v1/realms/${interfaceRealmId}/home`,
    story: ({ request }) => ({
      status: 200,
      ...fixtureRealmHome(request.headers.has('authorization'), requestLanguages(request)),
    }),
  },
  {
    method: 'GET',
    path: `/v1/realms/${interfaceRealmId}/publicationShelf`,
    story: ({ request }) => ({ status: 200, ...interfaceRealmHome(false, requestLanguages(request)).publications }),
  },
  {
    method: 'GET',
    path: /^\/v1\/threads\/([^/]+)(\/reading-page)?$/,
    story: ({ match, request }) => {
      const selected = interfaceRealmDiscussionThreads.find((item) => item.id === match?.[1]);
      if (!selected) return;
      const signedIn = request.headers.has('authorization');
      const voter = storyAccountId();
      const observation = voteSummary(selected.id, signedIn);
      const countedThread = signedIn
        ? { ...selected, ...observation }
        : { ...selected, reactions: observation.reactions };
      if (!match?.[2]) return { status: 200, thread: countedThread, reactionsAsOf: voteSource() };
      const replies = selected.id === thread.id ? fixtureReplies : [];
      const page = authoredReadingPage(countedThread, replies, [author]);
      const comments = discussionComments(selected.id);
      page.conversationActivity = {
        state: 'current',
        cohort: 'public',
        count: comments.count,
        lastActivityAt: comments.lastActivityAt,
      };
      page.reactionsAsOf = voteSource();
      page.viewer = signedIn && voter ? { kind: 'account', id: voter } : { kind: 'anonymous' };
      const state = signedIn ? 'available' : 'sign_in_required';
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
      return { status: 200, __responseBody: page };
    },
  },
  {
    method: 'PUT',
    path: /^\/v1\/threads\/([^/]+)\/reaction$/,
    story: async ({ match, request }) => {
      const selected = interfaceRealmDiscussionThreads.find((item) => item.id === match?.[1]);
      if (!selected) return;
      if (!request.headers.has('authorization')) return { status: 401, code: 'need_authentication' };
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
      const selected = interfaceRealmDiscussionThreads.find((item) => item.id === match?.[1]);
      if (!selected) return;
      if (!request.headers.has('authorization')) return { status: 401, code: 'need_authentication' };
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
