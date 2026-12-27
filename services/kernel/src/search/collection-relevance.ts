import { readTextExpression } from '@rezics/search-text';
import { routeOf } from '../route/contract.ts';
import { assertCompleteSearch } from './complete-search.ts';
import { subjectIndexName } from './indices.ts';
import { type OpenSearch, SearchUnavailableError } from './opensearch.ts';
import type { SearchHit } from './query.ts';
import { admitHitPayload } from './query-payload.ts';
import { HIT_TEMPLATE } from './query-templates.ts';
import { compileText, type TextNode } from './text.ts';

type RelevancePage = {
  _shards: { total: number; skipped: number };
  hits: {
    hits: {
      _id: string;
      _index: string;
      _score: number;
      _source: { partition: number; security_revision: number };
      sort: [number, string];
      matched_queries?: string[];
    }[];
  };
};

/** The caller supplies every authorized current match and verifies its returned revision before disclosure. */
export async function readCollectionRelevance({
  search,
  prefix,
  generation,
  indexUuid,
  text,
  ids,
  deadline,
}: {
  search: OpenSearch;
  prefix: string;
  generation: number;
  indexUuid: string;
  text: TextNode;
  ids: readonly string[];
  deadline: number;
}): Promise<readonly SearchHit[]> {
  const target = subjectIndexName(prefix, generation);
  if (typeof indexUuid !== 'string' || !indexUuid.trim() || indexUuid === '_na_')
    throw new SearchUnavailableError('Missing Subject index identity');
  if (!Array.isArray(ids) || ids.length > 100)
    throw new RangeError('Collection relevance requires a bounded selection');
  const keys = [...ids];
  const requested = new Set(keys);
  if (requested.size !== keys.length || keys.some((id) => routeOf(id) === null))
    throw new TypeError('Collection relevance requires distinct routed Subject IDs');
  if (!keys.length) return [];

  const expression = readTextExpression(text);
  if (!expression) throw new TypeError('Collection relevance requires admitted catalogue text');
  const compiled = compileText(expression, { field: 'search_text', prefix: 't' });
  const boost = compiled.leaves
    .filter((leaf) => !leaf.negated)
    .map((leaf) => leaf.value)
    .join(' ');

  function remaining() {
    const ms = deadline - Date.now();
    if (!Number.isFinite(deadline) || ms <= 0)
      throw new SearchUnavailableError('Collection relevance deadline expired');
    return ms;
  }

  // A complete response from fewer shards than this physical index owns cannot prove coverage.
  async function pinnedShards() {
    const { status, body } = await search.request<
      Record<string, { settings?: { index?: { uuid?: string; number_of_shards?: number | string } } }>
    >('GET', `/${target}/_settings`, undefined, {
      query: { filter_path: '*.settings.index.uuid,*.settings.index.number_of_shards,error,status' },
      timeoutMs: remaining(),
    });
    const settings = body?.[target]?.settings?.index;
    if (status !== 200 || settings?.uuid !== indexUuid || Object.keys(body).length !== 1)
      throw new SearchUnavailableError('Collection relevance index identity changed or is unavailable');
    const raw = settings.number_of_shards;
    const count = typeof raw === 'string' && /^[1-9][0-9]*$/.test(raw) ? Number(raw) : raw;
    if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 1)
      throw new SearchUnavailableError('Collection relevance shard count is unavailable');
    return count;
  }

  // One search gives the whole selection a common scoring corpus, even across primary shards.
  const shards = await pinnedShards();
  const { status, body } = await search.request<RelevancePage>(
    'POST',
    `/${target}/_search/template`,
    {
      id: prefix + HIT_TEMPLATE,
      params: {
        query: compiled.query,
        has_query: true,
        filter: { terms: { id: keys } },
        has_filter: true,
        boost: JSON.stringify(boost),
        has_boost: true,
        sort: [{ _score: 'desc' }, { id: 'asc' }],
        size: requested.size,
        has_after: false,
        has_overflow: false,
      },
    },
    {
      query: { allow_partial_search_results: false, request_cache: false, search_type: 'dfs_query_then_fetch' },
      timeoutMs: remaining(),
    },
  );
  assertCompleteSearch(body);
  if (status !== 200 || body._shards.total !== shards || body._shards.skipped !== 0)
    throw new SearchUnavailableError('Collection relevance did not cover every shard');
  admitHitPayload(body, { sort: 'relevance', size: requested.size, generation }, prefix);
  if (body.hits.hits.length !== requested.size)
    throw new SearchUnavailableError('Collection relevance did not cover every requested Subject');

  const hits = body.hits.hits.map((hit): SearchHit => {
    if (!requested.has(hit._id) || hit._score !== hit.sort[0] || hit._score < 0)
      throw new SearchUnavailableError('Collection relevance returned an unexpected Subject or score');
    return {
      id: hit._id,
      index: hit._index,
      partition: hit._source.partition,
      securityRevision: hit._source.security_revision,
      matched: [...(hit.matched_queries ?? [])],
      sort: [...hit.sort],
    };
  });
  if ((await pinnedShards()) !== shards) throw new SearchUnavailableError('Collection relevance shard count changed');
  remaining();
  return hits;
}
