import { useLayoutEffect, useRef } from 'react';
import { useRouter } from '@tanstack/react-router';
import { SEARCH_WINDOW_LIMIT } from '../search-window/history';

/** Store offsets only for recently visited entries belonging to this header mount. */
export function useSearchOverlayPosition(historyKey: string | undefined) {
  const router = useRouter({ warn: false });
  const area = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const element = area.current;
    if (!historyKey || !element) return;
    const offsets = positions.current;
    const target = offsets.get(historyKey) ?? 0;
    const visit = router?.state.location;
    const view = element.ownerDocument.defaultView;
    const settled = () => Boolean(element.querySelector('[data-search-overlay-settled]'));
    let departed = false;
    let restoring = target > 0;
    let frame: number | undefined;
    const store = () => {
      if (departed || restoring || !settled()) return;
      offsets.delete(historyKey);
      offsets.set(historyKey, element.scrollTop);
      if (offsets.size > SEARCH_WINDOW_LIMIT) offsets.delete(offsets.keys().next().value!);
    };
    const stopRestoring = () => {
      restoring = false;
      if (frame !== undefined) view?.cancelAnimationFrame(frame);
      resize?.disconnect();
      content?.disconnect();
    };
    const restore = () => {
      if (!restoring || frame !== undefined || !view || !element.clientHeight || !settled()) return;
      const height = element.clientHeight;
      const fullHeight = element.scrollHeight;
      frame = view.requestAnimationFrame(() => {
        frame = undefined;
        if (departed || !settled()) return;
        // Back briefly paints a folded header and a loading result. Wait for the open panel to settle.
        if (height !== element.clientHeight || fullHeight !== element.scrollHeight) {
          restore();
          return;
        }
        element.scrollTop = Math.min(target, Math.max(0, fullHeight - height));
        stopRestoring();
      });
    };
    const resize = restoring && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(restore) : undefined;
    const content = restoring && typeof MutationObserver !== 'undefined' ? new MutationObserver(restore) : undefined;
    element.scrollTop = 0;
    resize?.observe(element);
    if (element.firstElementChild) resize?.observe(element.firstElementChild);
    content?.observe(element, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-search-overlay-settled'],
    });
    restore();
    element.addEventListener('scroll', store, { passive: true });
    element.addEventListener('pointerdown', store, true);
    element.addEventListener('click', store, true);
    const beforeNavigate = router?.subscribe('onBeforeNavigate', ({ toLocation }) => {
      if (toLocation.publicHref === visit?.publicHref && toLocation.state.__TSR_key === visit.state.__TSR_key) return;
      store();
      // An outgoing result may retire before the overlay detaches and collapse its scroll height.
      departed = true;
    });
    element.addEventListener('wheel', stopRestoring, { passive: true });
    element.addEventListener('touchstart', stopRestoring, { passive: true });
    return () => {
      if (element.isConnected) store();
      stopRestoring();
      beforeNavigate?.();
      element.removeEventListener('scroll', store);
      element.removeEventListener('pointerdown', store, true);
      element.removeEventListener('click', store, true);
      element.removeEventListener('wheel', stopRestoring);
      element.removeEventListener('touchstart', stopRestoring);
    };
  }, [historyKey, router]);
  return area;
}
