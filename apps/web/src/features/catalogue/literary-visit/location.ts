import { useRouter } from '@tanstack/react-router';
import { useCallback, useSyncExternalStore } from 'react';
import { literaryVisitLocation, type LiteraryVisitLocation } from './navigation';

function subscribeBrowser(listener: () => void) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('popstate', listener);
  return () => window.removeEventListener('popstate', listener);
}

function browserSearch() {
  return typeof window === 'undefined' ? '' : window.location.search;
}

const emptySearch = () => '';

/** Read the committed route intent. Independent mounts use their document address. */
export function useLiteraryVisitLocation(): LiteraryVisitLocation;
export function useLiteraryVisitLocation(active: boolean): LiteraryVisitLocation | undefined;
export function useLiteraryVisitLocation(active = true) {
  const router = useRouter({ warn: false });
  const subscribe = useCallback(
    (listener: () => void) => {
      if (!active) return () => {};
      return router ? router.subscribe('onResolved', listener) : subscribeBrowser(listener);
    },
    [router, active],
  );
  const search = useCallback(() => router?.state.location.searchStr ?? browserSearch(), [router]);
  const current = useSyncExternalStore(subscribe, active ? search : emptySearch, emptySearch);
  return active ? literaryVisitLocation(current) : undefined;
}
