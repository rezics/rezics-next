import { QueryClientContext, useQuery, useQueryClient } from '@tanstack/react-query';
import { Gift, Package, Store, Wallet } from 'lucide-react';
import { useContext, useEffect, useId, useSyncExternalStore } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { browserObservation } from '../reader/lifetime/index';
import { ShellPathLink } from '../shell/path-link';
import { economyHref, isShopSubject } from './address';

async function readDestinations(
  subject: string,
  locale: ReturnType<typeof getLocale>,
  signal: AbortSignal,
  shopOnly: boolean,
) {
  const { readEconomyMenu } = await import('./server');
  signal.throwIfAborted();
  return readEconomyMenu({ data: { subject, locale, shopOnly }, signal });
}

function useDestinations(expectedReader?: string) {
  const locale = getLocale();
  const shopOnly = expectedReader !== undefined;
  const visit = useId();
  const owner = browserObservation(useQueryClient());
  const current = useSyncExternalStore(owner.subscribe, owner.getSnapshot, owner.getServerSnapshot);
  const viewer =
    current.state === 'signed-in' && (!shopOnly || current.observation.subject === expectedReader)
      ? current.observation
      : null;
  const { data, isSuccess, isPending, fetchStatus, refetch } = useQuery({
    queryKey: ['economy', 'account-menu', visit, viewer?.subject, viewer?.id, locale, shopOnly],
    queryFn: ({ signal }) => readDestinations(viewer!.subject, locale, signal, shopOnly),
    enabled: viewer !== null && typeof window !== 'undefined',
    gcTime: 0,
    retry: false,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    refetchInterval: shopOnly ? false : 30_000,
  });
  useEffect(() => {
    if (!viewer) return;
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) void refetch({ cancelRefetch: false });
    };
    window.addEventListener('pageshow', restored);
    return () => window.removeEventListener('pageshow', restored);
  }, [viewer, refetch]);

  const pending = !viewer || isPending || fetchStatus !== 'idle';
  const destinations = viewer && isSuccess && fetchStatus !== 'paused' ? data : null;
  return { destinations, pending, locale };
}

type SubjectEntry = { viewer: string; subjectId: string; className: string };

// This private check reads only the viewer's allowed actions. Wallet loads the actual offers after navigation.
export function SubjectShopEntry(props: SubjectEntry) {
  const client = useContext(QueryClientContext);
  return client && isShopSubject(props.subjectId) ? <AdmittedSubjectEntry {...props} /> : null;
}

function AdmittedSubjectEntry({ viewer, subjectId, className }: SubjectEntry) {
  const { destinations, pending, locale } = useDestinations(viewer);
  if (pending || !destinations?.some((entry) => entry.kind === 'wallet')) return null;
  const href = economyHref(locale, { kind: 'wallet', search: { shopSubject: subjectId } });
  return (
    <a className={className} href={href + '#wallet-shop'}>
      {m.economy_shop_find_offers()}
    </a>
  );
}

/** Mounted only in an open, signed-in account menu. */
export function EconomyAccountMenuLink({ className }: { className: string }) {
  const { destinations, pending, locale } = useDestinations();
  const entries = {
    giveaways: [Gift, m.giveaway_title],
    inventory: [Package, m.economy_inventory],
    wallet: [Wallet, m.economy_wallet],
    market: [Store, m.economy_market],
  } as const;
  return (
    <div className="contents" data-economy-account-entry aria-busy={pending}>
      {destinations?.map((destination) => {
        const [Icon, label] = entries[destination.kind];
        return (
          <ShellPathLink
            key={destination.kind}
            path={`/economy/${destination.kind}`}
            search={destination.search}
            href={economyHref(locale, destination)}
            className={className}
            aria-disabled={pending || undefined}
            onClick={(event) => {
              if (pending) event.preventDefault();
            }}
          >
            <Icon aria-hidden="true" />
            {label()}
          </ShellPathLink>
        );
      })}
    </div>
  );
}
