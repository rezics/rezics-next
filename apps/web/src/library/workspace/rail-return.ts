import { useRouter } from '@tanstack/react-router';
import { dismissMenuForNavigation } from '@rezics/ui/menu';
import type { MouseEvent } from 'react';
import { browserSessionOwner } from '../../reader/lifetime';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';

/** A title opens a route. Keep its return separate from the detail pane's in-place opener. */
export function useRailReturn(viewer: string | null | undefined) {
  const router = useRouter({ warn: false });
  if (!router || !viewer) return;
  const owner = () => JSON.stringify([viewer, browserSessionOwner.getSnapshot().revision]);

  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    const link = event.currentTarget;
    const href = link.getAttribute('href');
    if (
      !href ||
      href === router.state.resolvedLocation?.publicHref ||
      link.origin !== link.ownerDocument.location.origin
    )
      return;
    if (!rememberHistoryReturnFocus(router, 'library-rail', event, owner())) return;
    event.preventDefault();
    dismissMenuForNavigation(link);
    void router.navigate({ href });
  };

  return {
    link(key: string, current = false) {
      if (current) return;
      // The sheet must let the link capture its opener before retiring the navigation portal.
      return { 'data-history-return-key': key, 'data-menu-navigation-selection': '', onClick: open };
    },

    // The shell can mount its desktop outlet after this view, or replace it with the phone chooser.
    attach(region: HTMLElement | null) {
      if (!region || typeof requestAnimationFrame === 'undefined') return;
      const frame = requestAnimationFrame(() => {
        if (!region.isConnected || region.contains(region.ownerDocument.activeElement)) return;
        restoreHistoryReturnFocus(router, 'library-rail', region, owner(), (key) => {
          const chooser = region.querySelector<HTMLButtonElement>('button[data-library-chooser]');
          if (chooser) return chooser;
          const opener = Array.from(
            region.querySelectorAll<HTMLAnchorElement>('a[data-history-return-key][href]'),
          ).find((link) => link.dataset.historyReturnKey === key);
          if (opener) {
            const details = opener.closest('details');
            if (details) details.open = true;
            opener.scrollIntoView({ block: 'nearest', behavior: 'instant' });
          }
          return opener;
        });
      });
      return () => cancelAnimationFrame(frame);
    },
  };
}
