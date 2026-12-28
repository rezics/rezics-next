import { useLayoutEffect, useRef } from 'react';
import { dismissMenuForNavigation } from '@rezics/ui/menu';

/** A keyboard shortcut can move focus straight from the popup itself to header search. */
export function useReviewMenuHost() {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const dialog = host.current?.closest<HTMLElement>('[role="dialog"]');
    if (!dialog) return;
    const leave = (event: FocusEvent) => {
      const next = event.relatedTarget;
      // A nested picker can own focus in a portal outside this DOM subtree.
      // Menu handles normal outside presses. Only intercept the search shortcut.
      if (next instanceof HTMLElement && next.closest('[data-header-search]') && !dialog.contains(next))
        dismissMenuForNavigation(host.current);
    };
    dialog.addEventListener('focusout', leave);
    return () => dialog.removeEventListener('focusout', leave);
  }, []);
  return host;
}
