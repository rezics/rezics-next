import { useRouter } from '@tanstack/react-router';
import { useCallback, useSyncExternalStore } from 'react';
import { literaryVisitLocation } from './navigation';

function subscribeBrowser(listener: () => void) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('popstate', listener);
  return () => window.removeEventListener('popstate', listener);
}

function browserSearch() {
  return typeof window === 'undefined' ? '' : window.location.search;
}

/** Read the committed route intent. Independent mounts use their document address. */
export function useLiteraryVisitLocation() {
  const router = useRouter({ warn: false });
  const subscribe = useCallback(
    (listener: () => void) => (router ? router.subscribe('onResolved', listener) : subscribeBrowser(listener)),
    [router],
  );
  const search = useCallback(() => router?.state.location.searchStr ?? browserSearch(), [router]);
  const current = useSyncExternalStore(subscribe, search, () => '');
  return literaryVisitLocation(current);
}
