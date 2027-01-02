import { useMemo } from 'react';
import type { AnyRouter } from '@tanstack/react-router';
import { SEARCH_WINDOW_LIMIT } from './search-window/history';

type Visit = { viewer: string; criteria: string | undefined; nonce: string };
const returns = new WeakMap<AnyRouter, Map<string, Visit>>();

function newVisit() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** The collection visit follows its criteria across cursor reads. Search can change
 * criteria without unmounting, while Feed starts a new host.
 * Keep Back in this tab working without writing the visit to history, saved criteria or a query key. */
export function useCollectionVisit(router: AnyRouter | undefined, viewer: string | undefined, criteria?: string) {
  return useMemo(() => {
    if (!viewer || typeof window === 'undefined') return;
    let nonce: string | undefined;
    return () => {
      const key = router?.state.location.state.__TSR_key;
      if (!router || !key) return (nonce ??= newVisit());
      const entries = returns.get(router) ?? new Map<string, Visit>();
      const restored = entries.get(key);
      nonce ??= restored?.viewer === viewer && restored.criteria === criteria ? restored.nonce : newVisit();
      entries.delete(key);
      entries.set(key, { viewer, criteria, nonce });
      if (entries.size > SEARCH_WINDOW_LIMIT) entries.delete(entries.keys().next().value!);
      returns.set(router, entries);
      return nonce;
    };
  }, [router, viewer, criteria]);
}
