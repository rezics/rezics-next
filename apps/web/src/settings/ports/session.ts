import type { QueryClient } from '@tanstack/react-query';
import { sessionQueryKey, type BrowserSession } from '../../reader/lifetime/contract';

function isSessionQuery(key: readonly unknown[]) {
  return key.length === 1 && key[0] === sessionQueryKey[0];
}

/** Observe the installed session without importing a shell, starting a fetch or opening a second cache. */
export const installedSession = {
  sessionQueryKey,
  isSessionQuery,
  sessionQueryState: (client: QueryClient) => client.getQueryState<BrowserSession>(sessionQueryKey),
  subscribeSessionQuery: (client: QueryClient, onChange: () => void) =>
    client.getQueryCache().subscribe(({ query }) => {
      if (isSessionQuery(query.queryKey)) onChange();
    }),
};

export function sessionQueryData(client: QueryClient) {
  return client.getQueryData<BrowserSession>(sessionQueryKey);
}
