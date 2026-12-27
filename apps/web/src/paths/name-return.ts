import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef, type MouseEvent } from 'react';
import { browserSessionOwner } from '../session/browser-state';

type Opener = {
  entry: string;
  address: string;
  viewer: string | null;
  session: number;
  binding: string;
  top: number;
};

// A workspace Root alias can open a directory whose child opens a second reader.
// Keep one opener per step, never the records or a position shared across visits.
const origins = {
  workspace: new WeakMap<AnyRouter, Opener>(),
  directory: new WeakMap<AnyRouter, Opener>(),
};
const selector = 'a[data-path-binding][href]';

export function useNameReturn(step: keyof typeof origins, page: { viewer: string | null }) {
  const router = useRouter();
  const ref = useRef<HTMLElement>(null);
  const pending = origins[step];
  useLayoutEffect(() => {
    const root = ref.current;
    const opener = pending.get(router);
    const current = router.history.location;
    if (!root || !opener || opener.entry !== current.state.__TSR_key) return;
    pending.delete(router);
    if (
      opener.address !== current.href ||
      opener.viewer !== page.viewer ||
      opener.session !== browserSessionOwner.getSnapshot().revision
    )
      return;
    const doc = root.ownerDocument;
    const active = doc.activeElement;
    if (active && active !== doc.body && active !== doc.documentElement && active.id !== 'main-content') return;
    const link = Array.from(root.querySelectorAll<HTMLAnchorElement>(selector)).find(
      (item) => item.dataset.pathBinding === opener.binding,
    );
    if (!link) return;
    const disclosure = link.closest('details');
    if (disclosure) disclosure.open = true;
    link.focus({ preventScroll: true });
    const view = doc.defaultView;
    if (doc.activeElement !== link || !view) return;
    const bounds = link.getBoundingClientRect();
    if (opener.top < 0 || opener.top + bounds.height > view.innerHeight) {
      link.scrollIntoView({ block: 'center', behavior: 'instant' });
    } else {
      view.scrollBy({ top: bounds.top - opener.top, behavior: 'instant' });
    }
  }, [page, pending, router]);

  function onClick(event: MouseEvent<HTMLElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>(selector) : null;
    const href = link?.getAttribute('href');
    const binding = link?.dataset.pathBinding;
    const current = router.history.location;
    const entry = current.state.__TSR_key;
    if (
      !link ||
      !href ||
      !binding ||
      !entry ||
      !event.currentTarget.contains(link) ||
      entry !== router.state.resolvedLocation?.state.__TSR_key ||
      current.href !== router.state.resolvedLocation?.publicHref
    )
      return;
    pending.set(router, {
      entry,
      address: current.href,
      viewer: page.viewer,
      session: browserSessionOwner.getSnapshot().revision,
      binding,
      top: link.getBoundingClientRect().top,
    });
    event.preventDefault();
    void router.navigate({ href });
  }

  return { ref, onClick };
}
