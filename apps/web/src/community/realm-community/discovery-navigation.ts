import { useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef, type MouseEvent } from 'react';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';

type PendingFocus = { owner: string; href: string; target: string; dispose: () => void };

// The shell owns Back for this exact history entry. No cursor or return address enters a Thread link.
export function useDiscoveryNavigation(owner: string, current: () => boolean, settled = true) {
  const router = useRouter({ warn: false });
  const root = useRef<HTMLDivElement>(null);
  const pending = useRef<PendingFocus | null>(null);
  useLayoutEffect(() => () => pending.current?.dispose(), []);
  useLayoutEffect(() => {
    const intent = pending.current;
    if (intent && intent.owner !== owner) intent.dispose();
    if (!router || !settled || !current() || !root.current) return;
    const page = root.current;
    const heading = page.querySelector<HTMLElement>('[data-history-return-heading]');
    const restored = restoreHistoryReturnFocus(
      router,
      'realm-discovery',
      page,
      owner,
      (key) =>
        Array.from(page.querySelectorAll<HTMLAnchorElement>('a[href]')).find(
          (link) => (link.dataset.historyReturnKey ?? link.dataset.contentItemLink) === key,
        ) ??
        heading ??
        undefined,
    );
    if (restored) {
      const active = page.ownerDocument.activeElement;
      if (active && page.contains(active)) active.scrollIntoView?.({ block: 'nearest' });
      return;
    }
    if (!intent || intent !== pending.current || router.state.location.publicHref !== intent.href) return;
    intent.dispose();
    const target = page.querySelector<HTMLElement>(`[data-discovery-heading="${intent.target}"]`);
    (target ?? heading)?.focus();
  });

  function guard(event: MouseEvent<HTMLElement>) {
    if (!current()) event.preventDefault();
  }

  function visit(event: MouseEvent<HTMLElement>) {
    guard(event);
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
    const key = link?.dataset.historyReturnKey ?? link?.dataset.contentItemLink;
    if (!link || !key || !router || !rememberHistoryReturnFocus(router, 'realm-discovery', event, owner, { link, key }))
      return;
    event.preventDefault();
    const href = link.getAttribute('href')!;
    const target = link.dataset.discoveryFocus;
    pending.current?.dispose();
    if (target) {
      // Only the initiating activation may move focus when an asynchronous list replaces its controls.
      const document = link.ownerDocument;
      const stop = router.subscribe('onBeforeNavigate', ({ toLocation }) => {
        if (toLocation.publicHref !== href) dispose();
      });
      function dispose() {
        pending.current = null;
        stop();
        document.removeEventListener('pointerdown', dispose, true);
        document.removeEventListener('keydown', dispose, true);
        document.removeEventListener('focusin', dispose, true);
      }
      pending.current = { owner, href, target, dispose };
      document.addEventListener('pointerdown', dispose, true);
      document.addEventListener('keydown', dispose, true);
      document.addEventListener('focusin', dispose, true);
    }
    void router.navigate({ href, resetScroll: !target });
  }

  return { root, guard, visit };
}
