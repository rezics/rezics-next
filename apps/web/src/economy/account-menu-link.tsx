import { QueryClientContext, useQuery, useQueryClient } from '@tanstack/react-query';
import { Store, Wallet } from 'lucide-react';
import { useContext, useEffect, useId, useSyncExternalStore } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { browserObservation } from '../session/observation';
import { ShellPathLink } from '../shell/path-link';
import { economyHref, isShopSubject } from './address';

async function readDestination(
  subject: string,
  locale: ReturnType<typeof getLocale>,
  signal: AbortSignal,
  shopOnly: boolean,
) {
  const { readEconomyMenu } = await import('./server');
  signal.throwIfAborted();
  return readEconomyMenu({ data: { subject, locale, shopOnly }, signal });
}

function useDestination(expectedReader?: string) {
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
    queryFn: ({ signal }) => readDestination(viewer!.subject, locale, signal, shopOnly),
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
  const destination = viewer && isSuccess && fetchStatus !== 'paused' ? data : null;
  return { destination, pending, locale };
}

type SubjectEntry = { viewer: string; subjectId: string; className: string };

// This private check reads only the viewer's allowed actions. Wallet loads the actual offers after navigation.
export function SubjectShopEntry(props: SubjectEntry) {
  const client = useContext(QueryClientContext);
  return client && isShopSubject(props.subjectId) ? <AdmittedSubjectEntry {...props} /> : null;
}

function AdmittedSubjectEntry({ viewer, subjectId, className }: SubjectEntry) {
  const { destination, pending, locale } = useDestination(viewer);
  if (pending || destination?.kind !== 'wallet') return null;
  const href = economyHref(locale, { kind: 'wallet', search: { shopSubject: subjectId } });
  return (
    <a className={className} href={href + '#wallet-shop'}>
      {m.economy_shop_find_offers()}
    </a>
  );
}

/** Mounted only in an open, signed-in account menu. */
export function EconomyAccountMenuLink({ className }: { className: string }) {
  const { destination, pending, locale } = useDestination();
  const wallet = destination?.kind === 'wallet';
  const Icon = wallet ? Wallet : Store;
  return (
    <div className="contents" data-economy-account-entry aria-busy={pending}>
      {destination && (
        <ShellPathLink
          path={destination.kind === 'market' && destination.search.panel ? undefined : `/economy/${destination.kind}`}
          href={economyHref(locale, destination)}
          className={className}
          aria-disabled={pending || undefined}
          onClick={(event) => {
            if (pending) event.preventDefault();
          }}
        >
          <Icon aria-hidden="true" />
          {wallet ? m.economy_wallet() : m.economy_market()}
        </ShellPathLink>
      )}
    </div>
  );
}
