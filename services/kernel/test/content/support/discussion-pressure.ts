import { expect } from 'bun:test';
import type { FeedPage } from '../../../src/content/feed-contract.ts';
import type { CallResult, ReactionRelayBase } from '../reaction-relay-convergence-fixture.ts';

/**
 * Closed-loop waves. The viewer always reads the same two resources. A second
 * account changes a personal vote under fixed aggregate lag. Delivery and recovery
 * are timed independently by the discussion journey with the real relay running.
 */
export async function exerciseDiscussionPressure(
  world: ReactionRelayBase,
  ids: readonly string[],
  following: () => Promise<CallResult>,
  expectedReplies?: readonly string[],
) {
  const samples: { operation: string; status: number; bytes: number; ms: number }[] = [];
  const timed = async (operation: string, run: () => Promise<CallResult>) => {
    const start = performance.now();
    const result = await run();
    samples.push({
      operation,
      ms: performance.now() - start,
      status: result.response.status,
      bytes: Buffer.byteLength(result.text),
    });
    return result;
  };
  const shapes = ['idle', 'hot', 'spread'] as const;
  const first = ids[0]!;
  try {
    for (let round = 0; round < 6; round++) {
      // Rotate the order so a cold reader or background activity does not always burden the same case.
      for (let offset = 0; offset < shapes.length; offset++) {
        const shape = shapes[(round + offset) % shapes.length]!;
        const target = shape === 'spread' ? ids[1 + round]! : first;
        for (const kind of ['upvote', 'downvote', null] as const) {
          const [feed, thread, vote] = await Promise.all([
            timed(shape + '-feed', following),
            timed(shape + '-thread', () =>
              world.call('GET', `/v1/threads/${first}/reading-page`, { bearer: world.other.bearer }),
            ),
            shape === 'idle'
              ? undefined
              : timed(shape + '-vote', () =>
                  world.call(kind ? 'PUT' : 'DELETE', `/v1/threads/${target}/reaction`, {
                    bearer: world.author.bearer,
                    key: crypto.randomUUID(),
                    ...(kind ? { body: { kind } } : {}),
                  }),
                ),
          ]);
          expect(feed.response.status, feed.text).toBe(200);
          const current = feed.value as FeedPage;
          expect(current.sources.following).toBe('ready');
          expect(current.feedItems.map(({ key }) => key.id)).toEqual([...ids]);
          for (const item of current.feedItems)
            expect(item.summary).toMatchObject({ reactions: {}, viewerReaction: null });
          expect(thread.response.status, thread.text).toBe(200);
          expect(thread.value?.target.threadId).toBe(first);
          if (expectedReplies)
            expect(thread.value?.replies.items.map((reply: { id: string }) => reply.id)).toEqual(expectedReplies);
          if (vote) {
            expect(vote.response.status, vote.text).toBe(kind ? 200 : 204);
            if (kind) expect(vote.value).toEqual({ kind });
          }
        }
      }
    }
  } finally {
    console.info(expectedReplies ? 'long-pressure-samples' : 'pressure-samples', JSON.stringify(samples));
  }
  expect(samples).toHaveLength(144);
}
