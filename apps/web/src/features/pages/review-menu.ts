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
      if (
        next instanceof HTMLElement &&
        next.matches('input, textarea, button, a[href], [contenteditable=true]') &&
        next.getAttribute('aria-controls') !== dialog.id &&
        !dialog.contains(next)
      )
        dismissMenuForNavigation(host.current);
    };
    dialog.addEventListener('focusout', leave);
    return () => dialog.removeEventListener('focusout', leave);
  }, []);
  return host;
}
