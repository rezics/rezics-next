import { isDeepStrictEqual } from 'node:util';
import { assertCompleteSearch } from './complete-search.ts';
import type { AnyDiscoveryIndexAction } from './discovery-documents.ts';
import { SearchUnavailableError, type OpenSearch } from './opensearch.ts';
import { validateRefreshResponse } from './write-actions.ts';

// The installed Discovery index refreshes every 100 ms. Avoid a new explicit
// refresh per Book while still letting an idle publisher make immediate progress.
const refreshSpacingMs = 100;

export function createDiscoveryBookRefresh(search: OpenSearch, index: string) {
  let next: PromiseWithResolvers<void> | undefined;
  let running = false;
  let nextStart = 0;

  function schedule() {
    if (!next || running) return;
    running = true;
    const delay = Math.ceil(nextStart - performance.now());
    if (delay > 0) setTimeout(dispatch, delay);
    else queueMicrotask(dispatch);
  }

  function dispatch() {
    const current = next!;
    next = undefined;
    nextStart = performance.now() + refreshSpacingMs;
    const refresh = async () => {
      const { status, body } = await search.request<{ _shards?: { total?: number } }>('POST', `/${index}/_refresh`);
      validateRefreshResponse(status, body);
      if (body._shards?.total !== 1) throw new SearchUnavailableError('Discovery refresh serving copy changed');
    };
    // Freeze the set before dispatch. A later mutation needs another barrier.
    void refresh()
      .then(current.resolve, current.reject)
      .finally(() => {
        running = false;
        schedule();
      });
  }

  return () => {
    const wait = (next ??= Promise.withResolvers<void>()).promise;
    schedule();
    return wait;
  };
}

export async function verifyDiscoveryBookBirthVisibility(
  search: OpenSearch,
  index: string,
  actions: readonly AnyDiscoveryIndexAction[],
) {
  type Hit = { _id: string; _index: string; _version: unknown; _source: unknown };
  const { status, body } = await search.request<{ _shards?: { total?: number }; hits?: { hits?: Hit[] } }>(
    'POST',
    `/${index}/_search`,
    {
      size: actions.length,
      version: true,
      track_total_hits: false,
      query: { ids: { values: actions.map(({ id }) => id) } },
    },
    { query: { allow_partial_search_results: false } },
  );
  assertCompleteSearch(body);
  const hits = body.hits?.hits;
  if (status !== 200 || body._shards?.total !== 1 || !Array.isArray(hits) || hits.length !== actions.length)
    throw new SearchUnavailableError('Discovery Book publication is not search-visible');
  const byId = new Map(hits.map((hit) => [hit?._id, hit]));
  for (const action of actions) {
    const hit = byId.get(action.id);
    if (
      action.op !== 'index' ||
      !hit ||
      hit._index !== index ||
      String(hit._version) !== action.version.toString() ||
      !isDeepStrictEqual(hit._source, action.document)
    )
      throw new SearchUnavailableError('Discovery Book publication winner changed');
  }
}
