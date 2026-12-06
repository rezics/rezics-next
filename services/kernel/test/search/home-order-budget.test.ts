import { expect, test } from 'bun:test';
import type { Pool } from 'pg';
import { accountPoolQueries } from '../../src/database/pool.ts';
import { createHomeOrderBudget } from '../../src/search/home-order-budget.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';

test('Home shares its byte allowance across two refills and current Source SQL', async () => {
  const reply = JSON.stringify({ hits: { hits: [{ _source: { name_sort: 'a'.repeat(1_300_000) } }] } });
  const requests: unknown[] = [];
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      requests.push(await request.json());
      return new Response(reply, {
        headers: { 'content-type': 'application/json', 'content-length': String(reply.length) },
      });
    },
  });
  try {
    const search = createOpenSearch(server.url.href);
    const deadline = Date.now() + 10_000;
    const budget = createHomeOrderBudget(search, deadline);
    const first = { size: 3, pit: { id: 'fixed' } };
    const refill = { ...first, search_after: ['first frontier'] };
    const lastRefill = { ...first, search_after: ['second frontier'] };
    expect((await budget.search.request('POST', '/_search', first)).status).toBe(200);
    budget.raw(1);
    const source = accountPoolQueries({
      async query() {
        return { rows: [{ summary: 's'.repeat(450_000) }] };
      },
    } as unknown as Pool);
    await budget.owner(1, () => source.query('SELECT summary FROM current_subject'));
    expect((await budget.search.request('POST', '/_search', refill)).status).toBe(200);
    budget.raw(1);
    await expect(budget.search.request('POST', '/_search', lastRefill)).rejects.toMatchObject({
      code: 'index_not_ready',
    });
    expect(requests).toEqual([first, refill, lastRefill]);

    const withoutSource = createHomeOrderBudget(search, deadline);
    for (const window of [first, refill, lastRefill]) {
      expect((await withoutSource.search.request('POST', '/_search', window)).status).toBe(200);
      withoutSource.raw(1);
    }
  } finally {
    await server.stop(true);
  }
});
