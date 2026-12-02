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
  const location = useRouter({ warn: false })?.stores.location;
  const subscribe = useCallback(
    (listener: () => void) => (location ? location.subscribe(listener).unsubscribe : subscribeBrowser(listener)),
    [location],
  );
  const search = useCallback(() => location?.get().searchStr ?? browserSearch(), [location]);
  const current = useSyncExternalStore(subscribe, search, () => '');
  return literaryVisitLocation(current);
}
