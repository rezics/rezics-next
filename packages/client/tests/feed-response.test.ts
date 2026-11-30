import { expect, expectTypeOf, test } from 'bun:test';
import { createKernelClient, type FeedContentItem, type FeedPage, type KernelClient } from '../src/index.ts';

expectTypeOf<Awaited<ReturnType<KernelClient['feedItems']['get']>>['data']>().toEqualTypeOf<FeedPage | null>();
expectTypeOf<FeedContentItem['summary']>().toHaveProperty('reviewContext');
expectTypeOf<FeedPage['reactionsAsOf']>().not.toBeNever();

test('the exported mounted feed page preserves empty and retry continuations', async () => {
  for (const following of ['ready', 'unavailable'] as const) {
    const page: FeedPage = {
      feedItems: [],
      next: following === 'unavailable' ? 'original-frontier' : null,
      asOf: '2026-11-04T00:00:00Z',
      sources: { following, discovery: 'not_requested', continue: 'not_requested' },
    };
    const fetch = (async (input: RequestInfo | URL) => {
      expect(String(input)).toBe('https://kernel.test/v1/feedItems?stream=following');
      return Response.json(page);
    }) as typeof globalThis.fetch;
    const result = await createKernelClient('https://kernel.test', { fetch }).feedItems.get({
      query: { stream: 'following' },
    });
    expect(result.error).toBeNull();
    expect(result.data).toEqual(page);
  }
});

test('the generated feed client preserves review, parent and reaction context in one HTTP response', async () => {
  const item: FeedContentItem = {
    id: 'activity-1',
    source: 'following',
    key: { owner: 'content', kind: 'thread', route: 12, id: '00000000-0000-7000-8000-000000000012' },
    occurredAt: null,
    summary: {
      id: '00000000-0000-7000-8000-000000000012',
      kind: 'review',
      title: 'Review',
      createdAt: '2026-11-04T00:00:00Z',
      reviewContext: {
        target: { state: 'absent' },
        citation: {
          state: 'available',
          question: {
            id: '00000000-0000-7000-8000-000000000013',
            revision: 3,
            label: 'How clear was it?',
            grain: 'work',
            scale: { min: 0, max: 20, displayStep: 1 },
          },
          units: 17,
          voteRevision: 4,
        },
      },
      reactionTarget: { targetKind: 'thread', targetId: '00000000-0000-7000-8000-000000000012' },
      reactions: { like: 2 },
      viewerReaction: null,
    },
    destination: { kind: 'thread', id: '00000000-0000-7000-8000-000000000012', title: 'Review' },
  };
  const replyId = '00000000-0000-7000-8000-000000000014';
  const reply: FeedContentItem = {
    id: 'activity-2',
    source: 'following',
    key: { owner: 'content', kind: 'post', route: 12, id: replyId },
    occurredAt: null,
    summary: {
      id: replyId,
      threadId: '00000000-0000-7000-8000-000000000012',
      title: 'Review',
      createdAt: '2026-11-04T00:00:00Z',
      reviewContext: {
        target: {
          state: 'available',
          subject: {
            id: '00000000-0000-7000-8000-000000000017',
            kind: 'schema:Book',
            label: { value: 'Book', language: 'en' },
          },
        },
        citation: {
          state: 'available',
          question: {
            id: '00000000-0000-7000-8000-000000000018',
            revision: 4,
            label: 'How suitable is this book?',
            grain: 'work',
            scale: { min: 0, max: 20, displayStep: 2 },
          },
          units: 14,
          voteRevision: 3,
        },
      },
      parentContext: {
        kind: 'reply',
        parent: {
          state: 'available',
          id: '00000000-0000-7000-8000-000000000015',
          revisionId: '00000000-0000-7000-8000-000000000016',
          createdAt: '2026-11-03T00:00:00Z',
          author: { id: '00000000-0000-7000-8000-000000000019', displayName: 'Reader', handle: 'reader' },
          excerpt: 'Immediate parent only',
          language: 'en',
          spoiler: true,
        },
      },
      reactionTarget: { targetKind: 'post', targetId: replyId },
      reactions: { upvote: 2 },
      viewerReaction: 'upvote',
    },
    destination: {
      kind: 'post',
      id: replyId,
      threadId: '00000000-0000-7000-8000-000000000012',
      postId: replyId,
      title: 'Review',
    },
  };
  const page: FeedPage = {
    feedItems: [item, reply],
    next: null,
    asOf: '2026-11-04T00:00:00Z',
    reactionsAsOf: { epoch: 3, position: '8' },
    sources: { discovery: 'not_requested', following: 'ready', continue: 'not_requested' },
  };
  const fetch = (async (input: RequestInfo | URL) => {
    expect(String(input)).toBe('https://kernel.test/v1/feedItems?stream=following');
    return Response.json(page);
  }) as typeof globalThis.fetch;
  const result = await createKernelClient('https://kernel.test', { fetch }).feedItems.get({
    query: { stream: 'following' },
  });
  expect(result.error).toBeNull();
  expect(result.data).toEqual(page);
});
