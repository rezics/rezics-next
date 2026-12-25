import { useEffect, useEffectEvent, useLayoutEffect, useRef, type RefObject } from 'react';

export type ContinueList = (cursor: string, beforeAutomaticCommit?: () => boolean) => void;

/** For document scrolling. Keep a keyboard action at the edge. The owner rechecks the guard
 * before an automatic read removes any rows and owns the request, retry and retention limits. */
export function useContinuousList({
  region,
  edge,
  enabled,
  next,
  onNext,
  rowAttribute,
  retiringKeys,
}: {
  region: RefObject<HTMLElement | null>;
  edge: RefObject<HTMLButtonElement | null>;
  enabled: boolean;
  next: string | null | undefined;
  onNext: ContinueList | undefined;
  rowAttribute: `data-${string}`;
  retiringKeys?: readonly string[] | undefined;
}) {
  const anchor = useRef<{ row: HTMLElement; top: number } | null>(null);
  useLayoutEffect(() => {
    const saved = anchor.current;
    anchor.current = null;
    if (!saved?.row.isConnected) return;
    // Compensate only for the displacement left by the browser's own scroll anchoring.
    const delta = saved.row.getBoundingClientRect().top - saved.top;
    if (Math.abs(delta) >= 0.5) saved.row.ownerDocument.defaultView?.scrollBy({ top: delta, behavior: 'instant' });
  });
  const nearEnd = useEffectEvent((signal: AbortSignal) => {
    const control = edge.current;
    const list = region.current;
    if (!enabled || !control || !list || !next || !onNext || control.getAttribute('aria-disabled') === 'true') return;
    const doc = control.ownerDocument;
    const height = doc.documentElement.clientHeight;
    if (control.getBoundingClientRect().top > height + Math.min(720, height * 0.8)) return;
    const rowSelector = `[${rowAttribute}]`;
    const canAdvance = (commit: boolean) => {
      if (
        signal.aborted ||
        doc.hidden ||
        !control.isConnected ||
        control.closest('[inert]') ||
        doc.activeElement === control ||
        doc.activeElement?.closest(
          'footer, [role="dialog"], [role="menu"], input, textarea, [contenteditable="true"]',
        ) ||
        doc.getSelection()?.isCollapsed === false ||
        list.querySelector(`${rowSelector} [aria-expanded="true"], ${rowSelector} [aria-busy="true"]`)
      )
        return false;
      if (!retiringKeys?.length) return true;
      const ids = new Set(retiringKeys);
      for (const row of list.querySelectorAll<HTMLElement>(rowSelector)) {
        const rect = row.getBoundingClientRect();
        if (ids.has(row.getAttribute(rowAttribute)!)) {
          if (rect.bottom > 0 || row.contains(doc.activeElement)) return false;
        } else if (rect.bottom > 0 && rect.top < height) {
          if (commit) anchor.current = { row, top: rect.top };
          return true;
        }
      }
      return false;
    };
    // A reader may have scrolled back, paused or begun interacting while the request was in flight.
    if (canAdvance(false)) onNext(next, () => canAdvance(true));
  });
  useEffect(() => {
    if (!enabled || !next) return;
    const controller = new AbortController();
    const view = region.current?.ownerDocument.defaultView;
    if (!view) return;
    let last = view.scrollY;
    const scroll = () => {
      const down = view.scrollY > last;
      last = view.scrollY;
      if (down) nearEnd(controller.signal);
    };
    view.addEventListener('scroll', scroll, { passive: true });
    return () => {
      controller.abort();
      view.removeEventListener('scroll', scroll);
    };
  }, [enabled, next, region]);

  // Before changing presentation, keep the page containing the active or visible item.
  // Return its identity so the owner can discard other batches without another request.
  return function rememberReadingRow() {
    const list = region.current;
    const view = list?.ownerDocument.defaultView;
    if (!list || !view) return;
    const selector = `[${rowAttribute}]`;
    const focused = list.ownerDocument.activeElement?.closest<HTMLElement>(selector);
    // Scrolling past a keyboard selection can leave focus several batches behind.
    const bounds = focused && list.contains(focused) ? focused.getBoundingClientRect() : undefined;
    const rows = Array.from(list.querySelectorAll<HTMLElement>(selector));
    const row =
      focused && bounds && bounds.bottom > 0 && bounds.top < view.innerHeight
        ? focused
        : (rows.find((item) => item.getBoundingClientRect().bottom > view.innerHeight * 0.2) ?? rows.at(-1));
    if (!row) return;
    const rect = row.getBoundingClientRect();
    if (view.scrollY > 0 && rect.bottom > 0 && rect.top < view.innerHeight) anchor.current = { row, top: rect.top };
    return row.getAttribute(rowAttribute);
  };
}
