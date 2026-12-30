import { expect, test } from 'bun:test';
import { createKernelClient } from '../src/index.ts';
import { AboutSearchError, searchSubjectAbout } from '../src/about-search.ts';
import { rezicsAgent } from '../src/agent/index.ts';

test('Subject About preserves a sparse position and both predicates across the agent and typed SDK', async () => {
  const requests: Request[] = [];
  const origin = 'https://kernel.test';
  const cursor = 'retained/+key?=';
  const hit = {
    subjectId: Bun.randomUUIDv7(),
    type: 'schema:Book',
    title: '港口',
    excerpt: '海边晚霞',
    matchedBy: 'about',
    language: 'zh',
    postId: Bun.randomUUIDv7(),
    revisionId: Bun.randomUUIDv7(),
  };
  const fetcher = (async (input, init) => {
    requests.push(new Request(input, init));
    if (requests.length === 1) return Response.json({ hits: [], nextCursor: cursor });
    if (requests.length === 2) return Response.json({ hits: [hit], nextCursor: null });
    return Response.json({}, { status: 409 });
  }) as typeof fetch;
  const client = createKernelClient(origin, { fetch: fetcher });
  const agent = rezicsAgent({ origin, topics: ['subjects'], fetch: fetcher });
  const query = {
    text: '晚霞 mist',
    language: 'zh-Hans',
    filter: { type: { in: [hit.type] } },
    includeNames: true,
    alternativeFilter: { statement: { property: 'schema:keywords', in: [Bun.randomUUIDv7()] } },
    limit: 2,
  };
  const first = await searchSubjectAbout(client, query);
  expect(first).toEqual({ hits: [], nextCursor: cursor });
  const continued = { ...query, cursor: first.nextCursor };
  expect(await agent.call('subject_search_about', continued)).toEqual({ hits: [hit], nextCursor: null });
  expect(requests.map(({ url }) => new URL(url).pathname)).toEqual([
    '/v1/subjects:searchAbout',
    '/v1/subjects:searchAbout',
  ]);
  expect(await requests[0]!.json()).toEqual(query);
  expect(await requests[1]!.json()).toEqual(continued);
  await expect(searchSubjectAbout(client, { ...query, cursor })).rejects.toBeInstanceOf(AboutSearchError);
  expect(requests.length).toBe(3);
});
