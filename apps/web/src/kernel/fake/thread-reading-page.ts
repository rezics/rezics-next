import { readLinkedReplies } from './authored-replies';
import { storyAccountId, storyViewerId } from './identities';
import owned from '../recorded/thread-owned.json';
import type { PageAuthor } from '../../identity/read';
import { conversationActivity } from '../../threads/activity';
import type { ReadingPage, ThreadPageAuthor } from '../../threads/thread-page';
import type { FakeRoute } from '../fake-modules';
import recordedPosts from '../recorded/thread-posts.json';

/** Authored example of the installed DTO; unavailable owners are deliberately explicit. */
export function authoredReadingPage(
  thread: ReadingPage['thread'],
  items: ReadingPage['replies']['items'] = [],
  authors: ReadingPage['authors']['items'] = [],
): ReadingPage {
  const card = 'card' in thread ? thread.card : undefined;
  const activity =
    card && typeof card === 'object' && 'comments' in card ? conversationActivity(card.comments) : undefined;
  return {
    target: { threadId: thread.id, boardId: thread.boardId, boardSecurityRevision: '1' },
    viewer: { kind: 'anonymous' },
    query: { cursor: null, limit: 20 },
    thread,
    conversationActivity:
      activity?.state === 'current' ? { ...activity, cohort: 'public' } : { state: 'unavailable', retryable: true },
    documentMedia: { state: 'unavailable', documents: [] },
    replies: { items, next: null },
    authors: { state: 'current', retryable: false, items: authors },
    actions: { state: 'unavailable', retryable: true, references: [], reply: { state: 'unavailable' } },
    watch: { state: 'sign_in_required' },
    slowMode: { state: 'unavailable', retryable: true },
    currentness: {
      source: 'current',
      place: 'current',
      reactions: 'current',
      authors: 'current',
      actions: 'unavailable',
      watch: 'sign_in_required',
      slowMode: 'unavailable',
    },
    reactionsAsOf: null,
  };
}

export const discussionReaderId = '0193c100-0000-7000-8000-000000000025';

/** An open lock alone does not supply reply advice or any other operation. */
function prepareDiscussionReply(
  page: ReadingPage,
  viewerId?: string,
  locked = false,
): 'available' | 'sign_in_required' {
  page.viewer = viewerId ? { kind: 'account', id: viewerId } : { kind: 'anonymous' };
  const operationState = viewerId ? 'available' : 'sign_in_required';
  page.actions = {
    state: 'current',
    retryable: false,
    reply: { state: locked ? 'denied' : operationState },
    references: [],
  };
  page.currentness.actions = 'current';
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
  return operationState;
}

export function prepareLinkedDiscussion(request: Request, page: ReadingPage) {
  const reader = readLinkedReplies(request, page);
  if (!reader && request.headers.has('authorization')) return false;
  const state = prepareDiscussionReply(page, reader);
  page.actions.references.push({
    type: 'content.thread',
    id: page.thread.id,
    state: 'current',
    operations: [{ operationId: 'post.create', action: 'post:create', state }],
  });
  if (reader) {
    page.watch = { state: 'unavailable', retryable: true };
    page.currentness.watch = 'unavailable';
  }
  return true;
}

export function prepareDiscussionControls(page: ReadingPage, viewerId?: string, locked = false) {
  const operationState = prepareDiscussionReply(page, viewerId, locked);
  page.actions.references = [page.thread.firstPost, ...page.replies.items].map((item, index) => ({
    type: index === 0 ? 'content.thread' : 'content.post',
    id: index === 0 ? page.thread.id : item.id,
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
  }));
}

let interactiveOpening = false;
export function prepareInteractiveOpening() {
  interactiveOpening = true;
  return () => {
    interactiveOpening = false;
  };
}

const discussions = ['thread', 'thread-owned', 'board-realm-thread'];
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: /^\/v1\/threads\/([^/]+)\/reply-lock$/,
    story: ({ match, recordings }) => {
      if (!discussions.some((key) => (recordings[key]?.thread as ReadingPage['thread'] | undefined)?.id === match?.[1]))
        return;
      return { status: 200, __responseBody: { version: null, reason: null, canManage: false } };
    },
  },
  {
    method: 'GET',
    path: '/v1/threads/' + owned.thread.id + '/posts/' + owned.thread.firstPost.id + '/location',
    story: () => (interactiveOpening ? { status: 200, cursor: null } : undefined),
  },
  ...recordedPosts.posts
    .filter((post) => post.availability === 'available')
    .map((post): FakeRoute => ({
      method: 'GET',
      path: `/v1/threads/${post.threadId}/posts/${post.id}/location`,
      story: () => ({ status: 200, cursor: null }),
    })),
  {
    method: 'GET',
    path: /^\/v1\/threads\/([^/]+)\/reading-page$/,
    story: ({ request, recordings, match }) => {
      // These are the same admitted recorded documents used by the ordinary prepared thread reader.
      const recorded = Object.entries(recordings).find(
        ([key, value]) =>
          (key.startsWith('thread') || key.endsWith('-thread')) &&
          value.thread &&
          typeof value.thread === 'object' &&
          'id' in value.thread &&
          value.thread.id === match?.[1],
      );
      if (!recorded) return;
      const thread = recorded[1].thread as ReadingPage['thread'];
      const posts = recordings[`${recorded[0]}-posts`]?.posts as ReadingPage['replies']['items'] | undefined;
      const items = (posts ?? []).filter((post) => post.id !== thread.firstPost.id).slice(0, 20);
      const ids = new Set(
        [thread.firstPost, ...items].flatMap((post) => (post.availability === 'available' ? [post.authorId] : [])),
      );
      const accounts = recordings.accounts?.accounts as PageAuthor[] | undefined;
      const page = authoredReadingPage(
        thread,
        items,
        (accounts ?? []).flatMap<ThreadPageAuthor>((author) => {
          const { id, kind, state } = author;
          if (!ids.has(id)) return [];
          if (state === 'deleted') return kind === 'actor' || kind === 'organization' ? [{ id, kind, state }] : [];
          if (state !== 'active') return [];
          return [
            {
              id,
              displayName: author.displayName ?? null,
              handle: author.handle ?? null,
              avatar: 'avatar' in author ? (author.avatar ?? null) : null,
            },
          ];
        }),
      );
      page.query.cursor = new URL(request.url).searchParams.get('cursor');
      const member =
        request.headers.get('authorization') === 'Bearer recorded-story-token' ? storyAccountId() : undefined;
      if (recorded[0] === 'thread' && member && prepareLinkedDiscussion(request, page))
        return { status: 200, __responseBody: page };
      const own = recorded[0] === 'thread-owned' && member === owned.thread.authorId;
      if (discussions.includes(recorded[0]) && (!member || own || member === discussionReaderId)) {
        // These complete recorded windows predate the public activity and personal action slots.
        const prepared: ReadingPage = own
          ? JSON.parse(JSON.stringify(page).replaceAll(storyViewerId, owned.thread.authorId))
          : structuredClone(page);
        if (own && interactiveOpening) prepared.thread.interactivePilot = true;
        prepareDiscussionControls(prepared, member);
        const latest = items.at(-1);
        prepared.conversationActivity = {
          state: 'current',
          cohort: 'public',
          count: { kind: 'exact', value: items.length },
          lastActivityAt: latest?.availability === 'available' ? latest.createdAt : null,
        };
        if (!member) return { status: 200, __responseBody: prepared };
        const observed: ReadingPage = {
          ...prepared,
          thread: { ...prepared.thread, viewerReaction: null },
          replies: {
            ...prepared.replies,
            items: prepared.replies.items.map((item) =>
              item.availability === 'available' ? { ...item, viewerReaction: null } : item,
            ),
          },
        };
        return { status: 200, __responseBody: observed };
      }
      return { status: 200, __responseBody: page };
    },
  },
];
