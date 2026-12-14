import { SearchUnavailableError, type OpenSearch } from './opensearch.ts';
import { validateRefreshResponse } from './write-actions.ts';

// The installed Discovery index refreshes every 100 ms. Avoid a new explicit
// refresh per Book while still letting an idle publisher make immediate progress.
export const DISCOVERY_BOOK_REFRESH_SPACING_MS = 100;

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
    nextStart = performance.now() + DISCOVERY_BOOK_REFRESH_SPACING_MS;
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

  function refresh() {
    const wait = (next ??= Promise.withResolvers<void>()).promise;
    schedule();
    return wait;
  }

  // Only the spacing already imposed by this generation may pace new writes.
  // Reserve half the interval for custody, transport and the next refresh.
  return Object.assign(refresh, {
    gatherMs: () => Math.max(0, Math.floor(nextStart - performance.now() - DISCOVERY_BOOK_REFRESH_SPACING_MS / 2)),
  });
}
