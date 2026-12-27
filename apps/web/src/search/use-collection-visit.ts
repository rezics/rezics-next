import { useMemo } from 'react';
import type { AnyRouter } from '@tanstack/react-router';
import { SEARCH_WINDOW_LIMIT } from './search-window/history';

type Visit = { viewer: string; nonce: string };
const returns = new WeakMap<AnyRouter, Map<string, Visit>>();

function newVisit() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** The Search and Feed hosts are keyed by criteria, not cursor. Only their visible page reads call this.
 * Keep Back in this tab working without writing the visit to history, saved criteria or a query key. */
export function useCollectionVisit(router: AnyRouter | undefined, viewer: string | undefined) {
  return useMemo(() => {
    if (!viewer || typeof window === 'undefined') return;
    let nonce: string | undefined;
    return () => {
      const key = router?.state.location.state.__TSR_key;
      if (!router || !key) return (nonce ??= newVisit());
      const entries = returns.get(router) ?? new Map<string, Visit>();
      const restored = entries.get(key);
      nonce ??= restored?.viewer === viewer ? restored.nonce : newVisit();
      entries.delete(key);
      entries.set(key, { viewer, nonce });
      if (entries.size > SEARCH_WINDOW_LIMIT) entries.delete(entries.keys().next().value!);
      returns.set(router, entries);
      return nonce;
    };
  }, [router, viewer]);
}
