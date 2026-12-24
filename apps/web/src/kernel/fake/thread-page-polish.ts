import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { conversationLong, conversationUntitled } from './board-conversation';
import type { FakeRoute } from '../fake-modules.ts';

const threadId = '01a17a3b-09b4-77bf-a24b-1234ebeab5b2';

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: `/v1/publication-places/${PAGE_GLOBAL_CONTEXT}/slow-mode`,
    story: ({ request }) => {
      if (new URL(request.url).searchParams.get('kind') !== 'discussion') return;
      if (!request.headers.has('authorization')) return { status: 401 };
      return {
        status: 200,
        __responseBody: {
          intervalSeconds: 0,
          retryAt: null,
          nextEligibleAt: null,
          canChange: false,
          exempt: false,
          admissionState: 'ready',
          retryAfterSeconds: 0,
        },
      };
    },
  },
  {
    method: 'GET',
    path: `/v1/publication-places/${PAGE_GLOBAL_CONTEXT}/threads`,
    story: ({ recordings }) => {
      const recording = recordings['board-threads'];
      const threads = recording?.threads;
      if (!recording || !Array.isArray(threads) || !threads[0]) return undefined;
      const original = threads[0] as Record<string, unknown>;
      return {
        ...recording,
        placeId: PAGE_GLOBAL_CONTEXT,
        threads: [{ ...original, placeId: PAGE_GLOBAL_CONTEXT }, conversationLong, conversationUntitled],
      };
    },
  },
  {
    method: 'GET',
    path: `/v1/threads/${threadId}/posts`,
    story: ({ recordings }) => {
      const recording = recordings['thread-posts'];
      const posts = recording?.posts;
      if (!recording || !Array.isArray(posts)) return undefined;
      const revisedPosts = posts.map((post, index) => {
        if (!post || typeof post !== 'object') return post;
        const copy = { ...(post as Record<string, unknown>) };
        if (index === 1) delete copy.revisedAt;
        if (index === 2 && typeof copy.createdAt === 'string') copy.revisedAt = copy.createdAt;
        return copy;
      });
      return { ...recording, posts: revisedPosts };
    },
  },
];
