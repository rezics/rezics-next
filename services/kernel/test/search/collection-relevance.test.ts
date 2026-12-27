import { expect, test } from 'bun:test';
import {
  closePreparedCollectionRelevance,
  readCollectionRelevance,
  readPreparedCollectionRelevance,
} from '../../src/search/collection-relevance.ts';
import { type OpenSearch, OpenSearchError, SearchUnavailableError } from '../../src/search/opensearch.ts';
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

function build() {
  const { input, calls, page, closing } = selection();
  const open = { pit_id: 'physical/reader-7=', _shards: { ...page._shards } };
  const reply = { ...page, pit_id: open.pit_id as string | undefined };
  const fault: { read?: Error; close?: Error } = {};
  const search: OpenSearch = {
    ...input.search,
    async request<T>(...args: Parameters<OpenSearch['request']>) {
      const [method, path] = args;
      if (method === 'GET') return input.search.request<T>(...args);
      calls.push(args);
      if (method === 'POST' && path === `/${target}/_search/point_in_time`) return { status: 200, body: open as T };
      if (method === 'POST' && path === '/_search/template') {
        if (fault.read) throw fault.read;
        return { status: 200, body: reply as T };
      }
      if (method === 'DELETE' && path === '/_search/point_in_time') {
        if (fault.close) throw fault.close;
        return { status: 200, body: { pits: [{ pit_id: open.pit_id, successful: true }] } as T };
      }
      throw new Error('Unexpected prepared request');
    },
  };
  const read = (reader: string | null, ids = input.ids) =>
    readPreparedCollectionRelevance({ ...input, search, reader, ids });
  return { read, search, calls, open, reply, fault, closing, input };
}

test('no eligible keys open no PIT, a sole trailing match uses the ordinary catalogue query on one pinned reader', async () => {
  const { read, calls, open, reply, search, input } = build();
  expect(await read(null, [])).toEqual({ hits: [], reader: null });
  expect(calls).toHaveLength(0);
  const direct = selection();
  direct.page.hits.hits = reply.hits.hits = [hit(other, 12, 42)];
  const directHits = await readCollectionRelevance({ ...direct.input, ids: [other] });
  const prepared = await read(null, [other]);
  expect(prepared.hits).toEqual(directHits);
  expect(prepared.reader).toBeTruthy();
  expect(prepared.reader).not.toContain('Mizuno');
  expect(prepared.reader).not.toContain(other);
  expect(calls[1]![3]?.query).toEqual({ keep_alive: '5m', allow_partial_pit_creation: false });
  const directParams = (direct.calls[1]![2] as { params: object }).params;
  expect(calls[2]![2]).toEqual({
    id: 'selected-subjects-scope-hits-v1',
    params: { ...directParams, pit: { id: open.pit_id, keep_alive: '5m' } },
  });
  expect(calls[2]![3]?.query).toEqual(direct.calls[1]![3]?.query);
  await closePreparedCollectionRelevance(search, prepared.reader!, input.deadline);
  expect(calls.at(-1)?.slice(0, 3)).toEqual(['DELETE', '/_search/point_in_time', { pit_id: [open.pit_id] }]);
});

test('5,000 matches keep the original DFS corpus through an empty slice and preserve a late best score', async () => {
  const { read, calls, open, reply } = build();
  let reader: string | null = null;
  const scores: unknown[] = [];
  for (let start = 0; start < 5000; start += 100) {
    if (start === 100) {
      reply.hits.hits = [];
      const empty = await read(reader, []);
      expect(empty.hits).toEqual([]);
      expect(empty.reader).toBeTruthy();
      expect(calls.at(-2)?.[2]).toMatchObject({
        params: { pit: { id: open.pit_id, keep_alive: '5m' }, has_filter: true, filter: { match_none: {} } },
      });
      reader = empty.reader;
    }
    const keys = Array.from({ length: 100 }, (_, offset) => id(start + offset + 1));
    reply.hits.hits = keys.map((key) => hit(key, key === id(5000) ? 27.25 : 0.125));
    if (start === 4900) reply.hits.hits.unshift(reply.hits.hits.pop()!);
    const result = read(reader, keys);
    keys.splice(0, keys.length);
    const batch = await result;
    reader = batch.reader;
    scores.push(...batch.hits.map((item) => item.sort));
  }
  expect(scores).toHaveLength(5000);
  expect(scores[0]).toEqual([0.125, id(1)]);
  expect(scores[4900]).toEqual([27.25, id(5000)]);
  expect(calls.filter(([, path]) => path.endsWith('/point_in_time'))).toHaveLength(1);
  const searches = calls.filter(([, path]) => path === '/_search/template');
  expect(searches).toHaveLength(51);
  for (const [, , body, options] of searches) {
    expect(body).toMatchObject({ params: { pit: { id: open.pit_id, keep_alive: '5m' } } });
    expect(options?.query?.search_type).toBe('dfs_query_then_fetch');
  }
  expect(searches.at(-1)?.[2]).toMatchObject({
    params: { filter: { terms: { id: Array.from({ length: 100 }, (_, i) => id(4901 + i)) } } },
  });
});

test('refuse incomplete PIT creation and oversized readers before sending any text or keys', async () => {
  for (const corrupt of [
    (open: ReturnType<typeof build>['open']) => {
      open._shards.total = open._shards.successful = 1;
    },
    (open: ReturnType<typeof build>['open']) => {
      open.pit_id = 'r'.repeat(65_536);
    },
    (open: ReturnType<typeof build>['open']) => {
      open.pit_id = '_all';
    },
  ]) {
    const { read, calls, open } = build();
    corrupt(open);
    await expect(read(null)).rejects.toThrow(SearchUnavailableError);
    expect(calls.map(([, path]) => path)).toEqual([`/${target}/_settings`, `/${target}/_search/point_in_time`]);
  }
});

test('one missing shard invalidates scores even when every requested key came back', async () => {
  const { read, reply } = build();
  const { reader } = await read(null);
  reply.hits.hits = [hit(other, 19)];
  reply._shards.skipped = 1;
  await expect(read(reader, [other])).rejects.toThrow(SearchUnavailableError);
  reply._shards = { total: 1, successful: 1, failed: 0, skipped: 0 };
  await expect(read(reader, [other])).rejects.toThrow(SearchUnavailableError);
});

const losses: Record<string, (fixture: ReturnType<typeof build>) => void> = {
  'expired context': ({ fault }) => {
    fault.read = new OpenSearchError(404, { error: { type: 'search_context_missing_exception' } });
  },
  'one lost shard context': ({ fault }) => {
    fault.read = new OpenSearchError(500, {
      error: { failed_shards: [{ reason: { type: 'search_context_missing_exception' } }] },
    });
  },
  'rotated PIT': ({ reply }) => {
    reply.pit_id = 'different-context';
  },
  'missing PIT': ({ reply }) => {
    reply.pit_id = undefined;
  },
  'recreated physical index': ({ closing }) => {
    closing.uuid = 'different-index';
  },
  'absent authorized key': ({ reply }) => {
    reply.hits.hits = [];
  },
};
for (const [reason, lose] of Object.entries(losses)) {
  test(`restart the whole build without adopting another reader on ${reason}`, async () => {
    const fixture = build();
    const { reader } = await fixture.read(null);
    fixture.reply.hits.hits = [hit(other, 16)];
    lose(fixture);
    await expect(fixture.read(reader, [other])).rejects.toMatchObject({ code: 'search_restart_required' });
    expect(fixture.calls.filter(([, path]) => path.endsWith('/point_in_time'))).toHaveLength(1);
  });
}

test('an expired reader cannot reseed an empty slice and failed cleanup cannot undo a seal', async () => {
  const { read, calls, fault, search, input } = build();
  const { reader } = await read(null);
  const before = calls.length;
  const expired = JSON.parse(reader!);
  expired[expired.length - 1] = Date.now() - 1;
  await expect(read(JSON.stringify(expired), [])).rejects.toMatchObject({ code: 'search_restart_required' });
  await expect(read('missing', [])).rejects.toMatchObject({ code: 'search_restart_required' });
  expect(calls).toHaveLength(before);
  fault.close = new SearchUnavailableError();
  await closePreparedCollectionRelevance(search, reader!, input.deadline);
  await closePreparedCollectionRelevance(search, reader!, Date.now() - 1);
  expect(calls).toHaveLength(before + 1);
});

test('an empty renewal distinguishes a missing native resource from a temporary refusal', async () => {
  const { read, fault } = build();
  const { reader } = await read(null);
  const refused = new OpenSearchError(429, { error: { type: 'rejected_execution_exception' } });
  fault.read = refused;
  await expect(read(reader, [])).rejects.toBe(refused);
  fault.read = new OpenSearchError(404, { error: { type: 'resource_not_found_exception' } });
  await expect(read(reader, [])).rejects.toMatchObject({ code: 'search_restart_required' });
});
