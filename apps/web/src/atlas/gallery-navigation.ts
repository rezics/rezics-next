import type { AtlasCard, AtlasQuery } from '@rezics/document/atlas';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef, type MouseEvent } from 'react';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { localizeHref } from '../paraglide/runtime.js';
import { atlasHref, currentAtlasSession, useAtlasSession } from './api';

// The return belongs to a specific push from a particular gallery, never to a copied atlas link.
type Return = { key: string; destination: string; from: string; scope: AtlasQuery['scope']; identity: string };
const returns = new WeakMap<AnyRouter, Return>();

export function useGalleryNavigation(query: AtlasQuery, ready: boolean) {
  const router = useRouter();
  const { identity } = useAtlasSession();
  const root = useRef<HTMLDivElement>(null);
  const exploration = useRef<HTMLAnchorElement>(null);
  useLayoutEffect(() => {
    const list = root.current;
    if (!list || !ready || currentAtlasSession().identity !== identity) return;
    restoreHistoryReturnFocus(router, 'atlas-gallery', list, identity, (key) =>
      key === 'exploration'
        ? (exploration.current ?? undefined)
        : (Array.from(list.querySelectorAll<HTMLAnchorElement>('a[data-history-return-key]')).find(
            (link) => link.dataset.historyReturnKey === key,
          ) ?? list),
    );
  });
  function open(event: MouseEvent<HTMLAnchorElement>) {
    if ((!ready && event.currentTarget !== exploration.current) || currentAtlasSession().identity !== identity) {
      event.preventDefault();
      return;
    }
    const destination = event.currentTarget.getAttribute('href');
    if (!destination || !rememberHistoryReturnFocus(router, 'atlas-gallery', event, identity)) return;
    event.preventDefault();
    const history = router.history;
    const { href: from, state } = history.location;
    const stop = history.subscribe(({ action, location }) => {
      stop();
      const key = location.state.__TSR_key;
      if (
        action.type === 'PUSH' &&
        key &&
        location.href === destination &&
        location.state.__TSR_index === state.__TSR_index + 1
      )
        returns.set(router, { key, destination, from, scope: query.scope, identity });
    });
    void router.navigate({ href: destination }).finally(stop);
  }
  return { root, open, exploration };
}

export function useGalleryReturn(atlas: AtlasCard | 'exploration') {
  const router = useRouter();
  const { identity } = useAtlasSession();
  const current = returns.get(router);
  if (
    !current ||
    current.identity !== identity ||
    current.key !== router.history.location.state.__TSR_key ||
    current.destination !==
      (atlas === 'exploration'
        ? localizeHref('/library/exploration')
        : atlasHref({ id: atlas.id, revision: atlas.revision })) ||
    current.destination !== router.history.location.href
  )
    return;
  return {
    scope: current.scope,
    href: current.from,
    back(event: MouseEvent<HTMLAnchorElement>) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      event.preventDefault();
      if (current.key === router.history.location.state.__TSR_key && currentAtlasSession().identity === identity)
        router.history.back();
    },
  };
}
