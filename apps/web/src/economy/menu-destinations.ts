import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useSyncExternalStore } from 'react';
import { getLocale } from '../paraglide/runtime.js';
import { browserObservation } from '../reader/lifetime/index';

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

export function useDestinations(expectedReader?: string) {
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
