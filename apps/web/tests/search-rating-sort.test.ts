import { expect, test } from 'bun:test';
import { readSearchPage } from '../src/search/search-request.ts';

test('the rating search read costs one request per page and two after a stale cursor', async () => {
  const relevanceCalls: unknown[] = [];
  await readSearchPage({ text: 'Kokoro' }, async (request) => {
    relevanceCalls.push(request);
    return { status: 200 };
  });
  expect(relevanceCalls).toHaveLength(1);

  const ratingCalls: Record<string, unknown>[] = [];
  const { response, restarted } = await readSearchPage(
    { text: 'Kokoro', sort: 'rating', cursor: 'outdated', filter: { type: { in: ['schema:Book'] } } },
    async (request) => {
      ratingCalls.push(request);
      return { status: ratingCalls.length === 1 ? 409 : 200 };
    },
  );
  expect(response.status).toBe(200);
  expect(restarted).toBe(true);
  expect(ratingCalls).toHaveLength(2);
  expect(ratingCalls[0]).toHaveProperty('cursor', 'outdated');
  expect(ratingCalls[1]).not.toHaveProperty('cursor');
  expect(ratingCalls[1]).toMatchObject({ text: 'Kokoro', sort: 'rating', filter: { type: { in: ['schema:Book'] } } });
});
