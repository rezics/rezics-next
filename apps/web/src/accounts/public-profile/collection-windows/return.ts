import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';

type Withdrawal = { state: 'preparing' } | { state: 'unavailable'; retry: () => void };

/** The overview and the named window can both outlive their public listing in browser history. */
export function useProfileCollectionReturn(queryIdentity: string | undefined) {
  const router = useRouter();
  const client = useQueryClient();
  const [withdrawal, setWithdrawal] = useState<Withdrawal>();
  useLayoutEffect(() => {
    setWithdrawal(undefined);
    if (!queryIdentity) return;
    const queryKey: QueryKey = JSON.parse(queryIdentity);
    let revision = 0;
    const withhold = () => {
      revision++;
      // Freeze without the old rows or actionable cursor, even if the next read is slow.
      flushSync(() => setWithdrawal({ state: 'preparing' }));
    };
    const refresh = async () => {
      withhold();
      const attempt = revision;
      try {
        // A read already in flight at departure cannot certify the restored document.
        await client.cancelQueries({ queryKey, exact: true });
        if (attempt !== revision) return;
        const previous = client.getQueryState(queryKey)?.dataUpdateCount ?? 0;
        await router.invalidate({ sync: true });
        if (attempt !== revision) return;
        const current = client.getQueryState(queryKey);
        if (
          current?.status === 'success' &&
          current.fetchStatus === 'idle' &&
          !current.isInvalidated &&
          current.dataUpdateCount > previous
        ) {
          setWithdrawal(undefined);
          return;
        }
      } catch {
        // Keep the prior publication withheld if the route could not be refreshed.
      }
      if (attempt === revision) setWithdrawal({ state: 'unavailable', retry: refresh });
    };
    const hide = (event: PageTransitionEvent) => {
      if (event.isTrusted && event.persisted) withhold();
    };
    const show = (event: PageTransitionEvent) => {
      if (event.isTrusted && event.persisted) void refresh();
    };
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    return () => {
      revision++;
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
    };
  }, [client, queryIdentity, router]);
  return withdrawal;
}
