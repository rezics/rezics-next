import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Store, Wallet } from 'lucide-react';
import { useEffect, useId, useSyncExternalStore } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { browserObservation } from '../session/observation';
import { ShellPathLink } from '../shell/path-link';
import { economyHref } from './address';

async function readDestination(subject: string, locale: ReturnType<typeof getLocale>, signal: AbortSignal) {
  const { readEconomyMenu } = await import('./server');
  signal.throwIfAborted();
  return readEconomyMenu({ data: { subject, locale }, signal });
}

/** Mounted only in an open, signed-in account menu. */
export function EconomyAccountMenuLink({ className }: { className: string }) {
  const locale = getLocale();
  const visit = useId();
  const owner = browserObservation(useQueryClient());
  const current = useSyncExternalStore(owner.subscribe, owner.getSnapshot, owner.getServerSnapshot);
  const viewer = current.state === 'signed-in' ? current.observation : null;
  const { data, isSuccess, isPending, fetchStatus, refetch } = useQuery({
    queryKey: ['economy', 'account-menu', visit, viewer?.subject, viewer?.id, locale],
    queryFn: ({ signal }) => readDestination(viewer!.subject, locale, signal),
    enabled: viewer !== null,
    gcTime: 0,
    retry: false,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    refetchInterval: 30_000,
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
