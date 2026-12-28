import type { DocumentSnapshot } from '@rezics/document';
import type { ReadingPage, ThreadPageAuthor } from '../../threads/thread-page';
import type { FakeRoute } from '../fake-modules';
import { storyAccountId } from './identities';

type Reply = Extract<ReadingPage['replies']['items'][number], { availability: 'available' }>;
type Discussion = {
  page?: ReadingPage;
  sent: Map<string, Reply>;
};
type Visit = { author: ThreadPageAuthor; discussions: Map<string, Discussion> };
let visit: Visit | undefined;
const contentId = () => `0193c252-0000-8000-8000-${crypto.randomUUID().slice(-12)}`;

/** The prepared participant and the exact open discussions belong to one mounted example. */
export function prepareLinkedReplies(author: ThreadPageAuthor, ids: string[]) {
  const current: Visit = { author, discussions: new Map(ids.map((id) => [id, { sent: new Map() }])) };
  visit = current;
  return () => {
    if (visit === current) visit = undefined;
  };
}

function participant(request: Request) {
  return request.headers.get('authorization') === 'Bearer recorded-story-token' && visit?.author.id === storyAccountId()
    ? visit.author
    : undefined;
}

export function readLinkedReplies(request: Request, page: ReadingPage) {
  const discussion = visit?.discussions.get(page.thread.id);
  const reader = participant(request);
  if (
    !discussion ||
    !reader ||
    (page.thread.kind !== 'discussion' && page.thread.kind !== 'review') ||
    page.thread.visibility !== 'published' ||
    page.thread.firstPost.availability !== 'available'
  )
    return;
  page.replies.items.push(...discussion.sent.values());
  if (discussion.sent.size && !page.authors.items.some(({ id }) => id === reader.id)) page.authors.items.push(reader);
  const last = page.replies.items.at(-1);
  page.conversationActivity = {
    state: 'current',
    cohort: 'public',
    count: { kind: 'exact', value: page.replies.items.length },
    lastActivityAt: last?.availability === 'available' ? last.createdAt : null,
  };
  discussion.page = page;
  return reader.id;
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: /^\/v1\/threads\/([^/]+)\/posts\/([^/]+)\/location$/,
    story: ({ match }) => {
      const discussion = visit?.discussions.get(match?.[1] ?? '');
      if (discussion && [...discussion.sent.values()].some((reply) => reply.id === match?.[2]))
        return { status: 200, cursor: null };
    },
  },
  {
    method: 'POST',
    path: /^\/v1\/threads\/([^/]+)\/posts$/,
    story: async ({ match, request }) => {
      const discussion = visit?.discussions.get(match?.[1] ?? '');
      if (!discussion) return;
      const author = participant(request);
      const page = discussion.page;
      if (!request.headers.has('authorization')) return { status: 401, code: 'authentication_required' };
      if (!author || !page) return { status: 403, code: 'forbidden' };
      const input = (await request.clone().json()) as {
        body: DocumentSnapshot;
        licence: string;
        parentId?: string;
        mediaIds?: string[];
      };
      if (input.mediaIds?.length) return;
      const key = request.headers.get('idempotency-key');
      if (!key || !input.body || !input.licence) return { status: 400, code: 'invalid_request' };
      const previous = discussion.sent.get(key);
      if (previous) return { status: 201, post: previous };
      const posts = [page.thread.firstPost, ...page.replies.items];
      if (input.parentId && !posts.some((post) => post.id === input.parentId && post.availability === 'available'))
        return { status: 404, code: 'not_found' };
      const post: Reply = {
        id: contentId(),
        threadId: page.thread.id,
        boardId: page.thread.boardId,
        route: page.thread.firstPost.route,
        authorId: author.id,
        parentId: input.parentId ?? null,
        licence: input.licence,
        subjectIds: [],
        visibility: 'published',
        securityRevision: '1',
        availability: 'available',
        createdAt: new Date().toISOString(),
        revisedAt: null,
        revisionId: contentId(),
        sha256: 'a'.repeat(64),
        mediaIds: [],
        voteCitation: null,
        body: input.body,
        reactions: { upvote: 0, downvote: 0 },
        viewerReaction: null,
      };
      discussion.sent.set(key, post);
      return { status: 201, post };
    },
  },
];
