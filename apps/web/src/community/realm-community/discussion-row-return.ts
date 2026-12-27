import { useLocation } from '@tanstack/react-router';
import { useEffect, useRef, type RefObject } from 'react';

export function useDiscussionRowReturn(root: RefObject<HTMLElement | null>, ready: boolean) {
  const location = useLocation();
  const entry = location.state.__TSR_key;
  // The return fragment can arrive before the Realm query has mounted its rows.
  const restored = useRef<string | undefined>(undefined);
  const hash = location.hash.replace(/^#/, '');
  useEffect(() => {
    const list = root.current;
    if (!ready || !list || !hash.startsWith('discussion-')) return;
    const key = JSON.stringify([entry, hash]);
    if (restored.current === key) return;
    restored.current = key;
    // History restoration may already have focused another link in this window.
    if (list.contains(list.ownerDocument.activeElement)) return;
    const row = list.ownerDocument.getElementById(hash);
    const target = row && list.contains(row) ? row.querySelector<HTMLAnchorElement>('a[data-content-item-link]') : null;
    const destination = target ?? list.querySelector<HTMLElement>('[data-history-return-heading]');
    (target ? row : destination)?.scrollIntoView?.({ block: 'start' });
    destination?.focus({ preventScroll: true });
  }, [entry, hash, ready, root]);
}
