import { useQueryClient, useSuspenseQuery, type QueryKey } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import type { AccountView } from '../../../features/pages/account-profile-reading';
import { profileQuery, type ProfileSelection } from '../../../features/pages/agent-queries';
import { useProfileReading } from '../reader-presentation/adapter';

type Withdrawal = { state: 'preparing' } | { state: 'unavailable'; retry: () => void };

/** The overview and the named window can both outlive their public listing in browser history. */
export function usePublicProfileVisit(selection: ProfileSelection<Exclude<AccountView, 'overview' | 'realms'>>) {
  const { handle, locale, view } = selection;
  const query = profileQuery(selection);
  const { data, dataUpdatedAt } = useSuspenseQuery(
    view === 'collections'
      ? { ...query, refetchOnMount: false, refetchOnWindowFocus: false, refetchOnReconnect: false }
      : query,
  );
  // The query recreates the public key on render. Keep the same visit until its coordinates change.
  const queryIdentity = JSON.stringify(query.queryKey);
  const router = useRouter();
  const client = useQueryClient();
  const [withdrawal, setWithdrawal] = useState<Withdrawal>();
  useLayoutEffect(() => {
    setWithdrawal(undefined);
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
  useEffect(() => {
    if (view !== 'collections' && view !== 'discussion' && view !== 'posts' && view !== 'reviews') return;
    // Cursor coordinates survive. Predecessor response bodies must leave the cache on departure.
    return () => {
      client.removeQueries({ queryKey: JSON.parse(queryIdentity), exact: true });
    };
  }, [client, queryIdentity, view]);
  // Withdraw private preferences with the public response. A book directory has no profile reading controls.
  const reading = useProfileReading({
    handle,
    locale,
    path: view === undefined ? { kind: 'overview' } : { kind: 'view', view },
    enabled: !withdrawal && data.kind === 'page' && (view !== undefined || !data.bookCredits),
    owner: data,
  });
  return { data, dataUpdatedAt, queryKey: query.queryKey, withdrawal, reading };
}
