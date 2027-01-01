import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef, type MouseEvent } from 'react';
import {
  rememberHistoryReturnFocus,
  rememberHistoryReturnTarget,
  restoreHistoryReturnFocus,
} from '../../shell/history-return-focus';

type PendingFocus = { owner: string; href: string; target: string; entry?: string; dispose: () => void };

// A classification query can replace the entire Realm host. Only a single activation crosses that remount.
const subjectArrivals = new WeakMap<AnyRouter, PendingFocus>();

// The shell owns Back for this exact history entry. A Thread breadcrumb has its own validated return.
export function useDiscoveryNavigation(
  owner: string,
  current: () => boolean,
  settled = true,
  transfer?: 'classification',
) {
  const router = useRouter({ warn: false });
  const root = useRef<HTMLDivElement>(null);
  const pending = useRef<PendingFocus | null>(null);
  useLayoutEffect(() => () => pending.current?.dispose(), []);
  useLayoutEffect(() => {
    const intent = transfer && router ? subjectArrivals.get(router) : pending.current;
    if (intent && intent.owner !== owner) {
      intent.dispose();
      return;
    }
    if (intent && settled && !root.current) intent.dispose();
    if (!router || !settled || !current() || !root.current) return;
    const page = root.current;
    const heading = page.querySelector<HTMLElement>('[data-history-return-heading]');
    const restored = restoreHistoryReturnFocus(
      router,
      'realm-discovery',
      page,
      owner,
      (key) =>
        Array.from(page.querySelectorAll<HTMLElement>('a[href],button[data-history-return-key]')).find(
          (link) =>
            (link.dataset.historyReturnKey ?? link.dataset.contentItemLink) === key ||
            'page/' + link.getAttribute('href') === key,
        ) ??
        heading ??
        undefined,
    );
    if (restored) {
      const active = page.ownerDocument.activeElement;
      if (active && page.contains(active)) active.scrollIntoView?.({ block: 'nearest' });
      return;
    }
    if (!intent || router.state.location.publicHref !== intent.href) return;
    if (intent.entry && intent.entry !== router.state.location.state.__TSR_key) return;
    intent.dispose();
    const target = page.querySelector<HTMLElement>(`[data-discovery-heading="${intent.target}"]`);
    const destination = target ?? heading;
    destination?.focus();
    if (transfer)
      destination?.scrollIntoView?.({
        block: intent.target === 'results' || intent.target === 'fields' ? 'start' : 'nearest',
      });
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
    navigate(link.getAttribute('href')!, link.dataset.discoveryFocus, link.ownerDocument);
  }

  function navigate(href: string, target: string | undefined, document: Document) {
    if (!router || !current()) return;
    pending.current?.dispose();
    if (transfer) subjectArrivals.get(router)?.dispose();
    if (target) {
      // Only the initiating activation may move focus when an asynchronous list replaces its controls.
      const intent: PendingFocus = { owner, href, target, dispose };
      const stop = router.subscribe('onBeforeNavigate', ({ toLocation }) => {
        if (toLocation.publicHref !== intent.href) return dispose();
        const entry = toLocation.state.__TSR_key;
        // Realm readback can invalidate the route while its classification query is pending.
        // Only a refresh of that same history entry belongs to this activation.
        if (intent.entry && intent.entry !== entry) return dispose();
        if (transfer && entry && !intent.entry) {
          intent.entry = entry;
          subjectArrivals.set(router, intent);
          pending.current = null;
        }
      });
      function dispose() {
        if (pending.current === intent) pending.current = null;
        if (subjectArrivals.get(router) === intent) subjectArrivals.delete(router);
        stop();
        document.defaultView?.removeEventListener('pagehide', dispose);
        document.removeEventListener('pointerdown', dispose, true);
        document.removeEventListener('keydown', dispose, true);
        document.removeEventListener('focusin', dispose, true);
      }
      pending.current = intent;
      document.defaultView?.addEventListener('pagehide', dispose);
      document.addEventListener('pointerdown', dispose, true);
      document.addEventListener('keydown', dispose, true);
      document.addEventListener('focusin', dispose, true);
    }
    void router.navigate({ href, resetScroll: !target });
  }

  function turn(href: string, target: string, trigger: HTMLElement) {
    if (
      !router ||
      !current() ||
      !rememberHistoryReturnTarget(router, 'realm-discovery', 'page/' + href, owner, trigger)
    )
      return false;
    navigate(href, target, trigger.ownerDocument);
    return true;
  }
  // An admitted empty address can be replaced before the requested page settles.
  // Extend only a still-live focus request. A new gesture or different address retires it.
  async function follow(href: string) {
    if (!router || !current()) return;
    const intent = transfer ? subjectArrivals.get(router) : pending.current;
    const { publicHref, state } = router.state.location;
    if (
      intent &&
      intent.owner === owner &&
      intent.href === publicHref &&
      (!intent.entry || intent.entry === state.__TSR_key)
    ) {
      intent.href = href;
      delete intent.entry;
    }
    await router.navigate({ href, replace: true, resetScroll: false });
  }

  return {
    root,
    follow,
    guard,
    visit,
    turn,
    submit: (href: string, document: Document) => navigate(href, 'results', document),
  };
}
