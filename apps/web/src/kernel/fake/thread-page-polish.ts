import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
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
      const firstPost = original.firstPost as Record<string, unknown>;
      const longTitle = {
        ...original,
        id: '01a17a3b-09b4-77bf-a24b-1234ebeab5b3',
        title: 'A long title about the quiet planet, the little fox, and the stars that guide every traveler home',
      };
      const untitled = {
        ...original,
        id: '01a17a3b-09b4-77bf-a24b-1234ebeab5b4',
        title: null,
        firstPost: {
          ...firstPost,
          body: {
            version: 'rezics-document-v1',
            profile: 'blocks',
            doc: {
              type: 'doc',
              content: [
                {
                  type: 'paragraph',
                  attrs: { id: 'opening-thought' },
                  content: [{ type: 'text', text: 'When the stars are quiet, where does the fox sleep?' }],
                },
              ],
            },
          },
        },
      };
      return {
        ...recording,
        placeId: PAGE_GLOBAL_CONTEXT,
        threads: [original, longTitle, untitled].map((row) => ({ ...row, placeId: PAGE_GLOBAL_CONTEXT })),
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
