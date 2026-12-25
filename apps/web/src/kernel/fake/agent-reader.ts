import { agentAccount } from '../agent-fixtures';
import { pageRead, type Fixtures, type KernelRecording } from '../fake';
import type { FakeRoute } from '../fake-modules';
import fixtures from '../fixtures.json';
import activity from '../recorded/agent-page-reader.json';
import { storyAccountId } from './identities';
import { isRecord } from './languages';
import { communityAuthor } from './subject-community';

// The isolated activity example reuses the public contributor's handle under a different ID.
// On the shared route use the recorded byline and only replies published by that same account.
function contributor(recordings: Record<string, KernelRecording>) {
  const roster = recordings.accounts?.accounts;
  if (!Array.isArray(roster)) return;
  const author = roster.find((row) => row.handle === communityAuthor.handle && row.state === 'active');
  if (author?.id !== communityAuthor.id) return;
  const thread = recordings.thread?.thread;
  const posts = recordings['thread-posts']?.posts;
  if (!isRecord(thread) || !isRecord(thread.firstPost) || !Array.isArray(posts)) return;
  const opening = thread.firstPost.id;
  const published = thread.visibility === 'published' && thread.availability === 'available';
  return {
    ...agentAccount({ ...communityAuthor, publicViews: { posts: true, reviews: false, collections: false } }),
    posts: posts
      .filter(
        (post) =>
          published &&
          post.threadId === thread.id &&
          post.id !== opening &&
          post.authorId === author.id &&
          post.availability === 'available' &&
          post.visibility === 'published',
      )
      .map(({ id, authorId, threadId, body, createdAt }) => ({
        id,
        authorId,
        threadId,
        body,
        createdAt,
        thread: { id: threadId, title: thread.title },
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/pages:read',
    story: async ({ request, recordings }) => {
      const body: unknown = await request
        .clone()
        .json()
        .catch(() => undefined);
      if (!isRecord(body) || !isRecord(body.target) || body.target.account !== communityAuthor.handle) return;
      const profile = recordings['agent-page-reader'];
      if (profile?.account !== activity.account || profile.handle !== communityAuthor.handle) return;
      const account = contributor(recordings);
      if (!account) return { status: 404, code: 'not_found' };
      const response = await pageRead({ ...fixtures, accounts: [account] } as unknown as Fixtures, request);
      const page: unknown = await response.json();
      if (isRecord(page)) return { ...page, status: response.status };
    },
  },
  {
    method: 'GET',
    path: `/v1/accounts/${communityAuthor.id}/posts`,
    story: ({ request, recordings }) => {
      const query = new URL(request.url).searchParams;
      const account = contributor(recordings);
      if (!account || query.has('cursor')) return;
      const posts = query.get('order') === 'oldest' ? [...account.posts].reverse() : account.posts;
      return { status: 200, posts, next: null };
    },
  },
  {
    method: 'POST',
    path: '/v1/viewerActions',
    story: async ({ request }) => {
      if (
        request.headers.get('authorization') !== 'Bearer recorded-story-token' ||
        storyAccountId() === communityAuthor.id
      )
        return;
      const body: unknown = await request.json().catch(() => undefined);
      if (!isRecord(body) || !Array.isArray(body.resources) || body.resources.length !== 1) return;
      const [resource] = body.resources;
      if (resource?.type !== 'access.account' || resource.id !== communityAuthor.id) return;
      // The signed-in visitor to this public account has no management actions.
      return { status: 200, resources: [{ ...resource, viewerActions: [] }] };
    },
  },
];
