import { expect, test } from 'bun:test';
import { readCollectionRelevance } from '../../src/search/collection-relevance.ts';
import { type OpenSearch, SearchUnavailableError } from '../../src/search/opensearch.ts';
import { parseText } from '../../src/search/text.ts';

const target = 'selected-subjects-g7';
const id = (n: number) => `018f0000-0000-7000-8000-00a0${String(n).padStart(8, '0')}`;
const [a, b, c, d, other] = [id(1), id(2), id(3), id(4), id(5)] as const;

function hit(key: string, score: number, revision = 3) {
  return {
    _id: key,
    _index: target,
    _source: { partition: 10, security_revision: revision },
    _score: score,
    sort: [score, key],
    matched_queries: ['t0', 't2'],
  };
}

function selection() {
  const calls: Parameters<OpenSearch['request']>[] = [];
  const page = {
    timed_out: false,
    _shards: { total: 2, successful: 2, skipped: 0, failed: 0 },
    hits: { hits: [hit(b, 9, 17), hit(a, 3), hit(c, 3), hit(d, 0)] },
  };
  const opening = { uuid: 'physical-7', number_of_shards: '2' };
  const closing = { ...opening };
  const search: OpenSearch = {
    async request<T>(...args: Parameters<OpenSearch['request']>) {
      calls.push(args);
      const index = calls.length === 1 ? opening : closing;
      const body = args[0] === 'GET' ? { [target]: { settings: { index } } } : page;
      return { status: 200, body: body as T };
    },
    async bulk() {
      throw new Error('Unexpected write');
    },
  };
  const input = {
    search,
    prefix: 'selected-',
    generation: 7,
    indexUuid: opening.uuid,
    text: parseText('"Nao Mizuno" · 文庫 -archive'),
    ids: [d, c, b, a],
    deadline: Date.now() + 10_000,
  };
  return { input, calls, opening, closing, page };
}

test('one complete keyed selection retains catalogue scoring, numeric ties and each native revision', async () => {
  const { input, calls } = selection();
  const result = readCollectionRelevance(input);
  input.ids.splice(0, 4, other);
  if (input.text.kind === 'and') input.text.children.length = 0;
  const hits = await result;
  expect(calls.map(([method, path]) => [method, path])).toEqual([
    ['GET', `/${target}/_settings`],
    ['POST', `/${target}/_search/template`],
    ['GET', `/${target}/_settings`],
  ]);
  const [, , body, options] = calls[1]!;
  expect(options?.query).toMatchObject({
    allow_partial_search_results: false,
    request_cache: false,
    search_type: 'dfs_query_then_fetch',
  });
  expect(body).toMatchObject({
    id: 'selected-subjects-hits-v1',
    params: {
      has_query: true,
      query: {
        bool: {
          must: [
            { match_phrase: { search_text: { query: 'Nao Mizuno' } } },
            { bool: { minimum_should_match: 1 } },
            { match: { search_text: { query: '文庫', operator: 'and' } } },
          ],
          must_not: [{ match: { search_text: { query: 'archive' } } }],
        },
      },
      has_boost: true,
      boost: JSON.stringify('Nao Mizuno · 文庫'),
      has_filter: true,
      filter: { terms: { id: [d, c, b, a] } },
      sort: [{ _score: 'desc' }, { id: 'asc' }],
      size: 4,
      has_after: false,
    },
  });
  expect(hits.map(({ id, sort }) => [id, ...sort])).toEqual([
    [b, 9, b],
    [a, 3, a],
    [c, 3, c],
    [d, 0, d],
  ]);
  expect(hits[0]).toMatchObject({ index: target, partition: 10, securityRevision: 17, matched: ['t0', 't2'] });
});

test('an invalid or empty selection never dispatches a broader search', async () => {
  const { input, calls } = selection();
  expect(await readCollectionRelevance({ ...input, ids: [] })).toEqual([]);
  for (const ids of [[a, a], [a, 'invalid'], Array.from({ length: 101 }, (_, i) => id(i))])
    await expect(readCollectionRelevance({ ...input, ids })).rejects.toThrow();
  await expect(readCollectionRelevance({ ...input, deadline: Date.now() })).rejects.toThrow(SearchUnavailableError);
  expect(calls).toHaveLength(0);
});

const faults: Record<string, (fixture: ReturnType<typeof selection>) => void> = {
  'lost tail': ({ page }) => {
    page.hits.hits.pop();
  },
  'duplicate with a different score': ({ page }) => {
    page.hits.hits[3] = hit(b, 0);
  },
  'unrequested replacement': ({ page }) => {
    page.hits.hits[3] = hit(other, 0);
  },
  'another generation': ({ page }) => {
    page.hits.hits[0]!._index = 'selected-subjects-g8';
  },
  'invalid revision': ({ page }) => {
    page.hits.hits[0]!._source.security_revision = 3.5;
  },
  'score disagrees with tuple': ({ page }) => {
    page.hits.hits[0]!._score = 8;
  },
  'negative score': ({ page }) => {
    page.hits.hits[3] = hit(d, -1);
  },
  'nonfinite score': ({ page }) => {
    page.hits.hits[0] = hit(b, Infinity);
  },
  'inverted tie': ({ page }) => {
    page.hits.hits.splice(1, 2, hit(c, 3), hit(a, 3));
  },
  'fewer shards claiming success': ({ page }) => {
    page._shards.total = page._shards.successful = 1;
  },
  'skipped shard': ({ page }) => {
    page._shards.skipped = 1;
  },
  'stale opening': ({ opening }) => {
    opening.uuid = 'replacement';
  },
  'same name recreated during scoring': ({ closing }) => {
    closing.uuid = 'replacement';
  },
};
for (const [reason, corrupt] of Object.entries(faults)) {
  test(`refuse the whole relevance order on ${reason}`, async () => {
    const fixture = selection();
    corrupt(fixture);
    await expect(readCollectionRelevance(fixture.input)).rejects.toThrow(SearchUnavailableError);
  });
}
