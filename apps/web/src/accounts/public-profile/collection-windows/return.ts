import { useQueryClient, useSuspenseQuery, type QueryKey } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { returnedLink, returnNeighbors } from '../../../shell/list-return';
import type { AccountView } from '../../../features/pages/account-profile-reading';
import { profileQuery, type ProfileSelection } from '../../../features/pages/agent-queries';
import { useProfileReading } from '../reader-presentation/adapter';

type Withdrawal = { state: 'preparing' } | { state: 'unavailable'; retry: () => void };

type ReturnPoint = { account: string; paths: string[] };

function collectionLinks() {
  const section = document.querySelector<HTMLElement>('[data-slot="account-collections"]');
  const links = [...(section?.querySelectorAll<HTMLAnchorElement>('a[href]') ?? [])].filter(
    (link) =>
      link.origin === document.location.origin &&
      /^\/[^/]+\/collections\/[^/]+$/.test(link.pathname) &&
      link.tabIndex >= 0 &&
      !link.closest('[hidden], [inert], [aria-disabled="true"]'),
  );
  return { section, links };
}

function collectionReturnPoint(account: string): ReturnPoint | undefined {
  const { links } = collectionLinks();
  const active = links.find((link) => link === document.activeElement);
  if (!active) return;
  const paths = links.map((link) => link.pathname);
  return { account, paths: [active.pathname, ...returnNeighbors(paths, active.pathname)] };
}

function restoreCollection(point: ReturnPoint) {
  if (document.activeElement !== document.body && document.activeElement !== document.documentElement) return;
  const { section, links } = collectionLinks();
  const link = returnedLink(links, point.paths, (item) => item.pathname);
  const target = link ?? section?.querySelector('h2') ?? document.querySelector<HTMLElement>(
    '[data-slot="agent-header"] h1, [data-slot="view-heading"] h1',
  );
  if (!target) return;
  if (!link) target.tabIndex = -1;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: link ? 'center' : 'start', inline: 'nearest' });
}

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
  const [stage, setWithdrawal] = useState<Withdrawal | { state: 'published'; minimum: number }>();
  // Query may notify the mounted observer after the loader commits. Wait for that publication or a later one.
  const latest = stage?.state === 'published' && client.getQueryState(query.queryKey);
  const withdrawal: Withdrawal | undefined = stage?.state !== 'published'
    ? stage
    : latest && latest.dataUpdateCount >= stage.minimum && latest.data === data
      ? undefined
      : { state: 'preparing' };
  const point = useRef<ReturnPoint | undefined>(undefined);
  const account = data.kind === 'page' ? data.page.account?.id : undefined;
  const mountedAccount = useRef(account);
  useLayoutEffect(() => {
    mountedAccount.current = account;
    if (stage?.state !== 'published' || withdrawal) return;
    const origin = point.current;
    point.current = undefined;
    setWithdrawal(undefined);
    if (origin && origin.account === account) restoreCollection(origin);
  }, [stage, account, withdrawal]);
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
          setWithdrawal({ state: 'published', minimum: current.dataUpdateCount });
          return;
        }
      } catch {
        // Keep the prior publication withheld if the route could not be refreshed.
      }
      if (attempt === revision) setWithdrawal({ state: 'unavailable', retry: refresh });
    };
    const hide = (event: PageTransitionEvent) => {
      if (!event.isTrusted || !event.persisted) return;
      const owner = mountedAccount.current;
      point.current = owner && (!view || view === 'collections') ? collectionReturnPoint(owner) : undefined;
      withhold();
      void client.cancelQueries({ queryKey, exact: true });
    };
    const show = (event: PageTransitionEvent) => {
      if (event.isTrusted && event.persisted) void refresh();
    };
    const cancelFocus = () => { point.current = undefined; };
    document.addEventListener('pointerdown', cancelFocus, true);
    document.addEventListener('keydown', cancelFocus, true);
    document.addEventListener('focusin', cancelFocus, true);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    return () => {
      revision++;
      cancelFocus();
      document.removeEventListener('pointerdown', cancelFocus, true);
      document.removeEventListener('keydown', cancelFocus, true);
      document.removeEventListener('focusin', cancelFocus, true);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
    };
  }, [client, queryIdentity, router, view]);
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
