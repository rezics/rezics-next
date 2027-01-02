import { useEffect, useEffectEvent, useLayoutEffect, useRef, type RefObject } from 'react';

export type ContinueList = (cursor: string, beforeAutomaticCommit?: () => boolean) => void;

/** Observe the document or a panel's own scrollport. The owner rechecks the guard
 * immediately before committing rows and owns the request, retry and retention limits. */
export function useContinuousList({
  region,
  scrollContainer,
  edge,
  enabled,
  next,
  onNext,
  rowAttribute,
  retiringKeys,
  previous,
  automatic = false,
}: {
  region: RefObject<HTMLElement | null>;
  scrollContainer?: RefObject<HTMLElement | null>;
  edge: RefObject<HTMLElement | null>;
  enabled: boolean;
  automatic?: boolean;
  next: string | null | undefined;
  onNext: ContinueList | undefined;
  rowAttribute: `data-${string}`;
  retiringKeys?: readonly string[] | undefined;
  previous?: {
    edge: RefObject<HTMLElement | null>;
    cursor?: string | undefined;
    enabled: boolean;
    retiringKeys?: readonly string[] | undefined;
    onPrevious: (beforeAutomaticCommit: () => boolean) => void;
  };
}) {
  const anchor = useRef<{ row: HTMLElement; top: number } | null>(null);
  const compensated = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    const saved = anchor.current;
    anchor.current = null;
    if (!saved) return;
    const id = saved.row.getAttribute(rowAttribute);
    const row = saved.row.isConnected
      ? saved.row
      : Array.from(region.current?.querySelectorAll<HTMLElement>(`[${rowAttribute}]`) ?? []).find(
          (candidate) => candidate.getAttribute(rowAttribute) === id,
        );
    if (!row) return;
    // Compensate only for the displacement left by the browser's own scroll anchoring.
    const panel = scrollContainer?.current;
    const delta = row.getBoundingClientRect().top - (panel?.getBoundingClientRect().top ?? 0) - saved.top;
    const view = row.ownerDocument.defaultView;
    if (Math.abs(delta) >= 0.5) (panel ?? view)?.scrollBy({ top: delta, behavior: 'instant' });
    compensated.current = panel?.scrollTop ?? view?.scrollY;
  });
  const nearEnd = useEffectEvent((signal: AbortSignal, backwards = false): void => {
    const control = backwards ? previous?.edge.current : edge.current;
    const list = region.current;
    if (!control || !list || control.getAttribute('aria-disabled') === 'true') return;
    if (backwards ? !previous?.enabled : !enabled || !next || !onNext) return;
    const doc = control.ownerDocument;
    const panel = scrollContainer?.current;
    const bounds = () => {
      const top = panel ? panel.getBoundingClientRect().top + panel.clientTop : 0;
      const height = (panel ?? doc.documentElement).clientHeight;
      return { top, height, bottom: top + height };
    };
    const near = () => {
      const { top, height, bottom } = bounds();
      if (panel && (!height || !control.getClientRects().length)) return false;
      const margin = Math.min(720, height * (panel ? 0.35 : 0.8));
      const rect = control.getBoundingClientRect();
      return backwards ? rect.bottom >= top - margin : rect.top <= bottom + margin;
    };
    if (!near()) return;
    const retiring = backwards ? previous?.retiringKeys : retiringKeys;
    const rowSelector = `[${rowAttribute}]`;
    const canAdvance = (commit: boolean) => {
      if (
        signal.aborted ||
        doc.hidden ||
        !control.isConnected ||
        (commit && !near()) ||
        control.closest('[inert]') ||
        (panel ? control.contains(doc.activeElement) : doc.activeElement === control) ||
        (!automatic &&
          (doc.activeElement?.closest(
            'footer, [role="dialog"], [role="menu"], input, textarea, [contenteditable="true"]',
          ) ||
            doc.getSelection()?.isCollapsed === false ||
            list.querySelector(`${rowSelector} [aria-expanded="true"], ${rowSelector} [aria-busy="true"]`)))
      )
        return false;
      if (!backwards && !retiring?.length) return true;
      const { top, bottom } = bounds();
      const ids = new Set(retiring);
      const selection = doc.getSelection();
      const article = ':scope > [id][tabindex="-1"]';
      let visible: HTMLElement | undefined;
      let moveFocus = false;
      for (const row of list.querySelectorAll<HTMLElement>(rowSelector)) {
        const rect = row.getBoundingClientRect();
        if (ids.has(row.getAttribute(rowAttribute)!)) {
          if (backwards ? rect.top < bottom : rect.bottom > top) return false;
          if (row.contains(doc.activeElement)) {
            // A panel row or a fragment's static article can hand off focus. Leave nested controls alone.
            if (!automatic || (panel ? row : row.querySelector(article)) !== doc.activeElement) return false;
            moveFocus = true;
          }
          if (
            automatic &&
            (row.querySelector('[aria-expanded="true"], [aria-busy="true"]') ||
              (!selection?.isCollapsed && selection?.containsNode(row, true)))
          )
            return false;
        } else if (!visible && rect.bottom > top && rect.top < bottom) {
          visible = row;
        }
      }
      if (commit && moveFocus && visible)
        (panel ? visible : visible.querySelector<HTMLElement>(article))?.focus({ preventScroll: true });
      if (commit && visible)
        anchor.current = {
          row: visible,
          top: visible.getBoundingClientRect().top - (panel?.getBoundingClientRect().top ?? 0),
        };
      return !!visible || automatic;
    };
    // A reader may have scrolled back, paused or begun interacting while the request was in flight.
    if (!canAdvance(false)) return;
    const confirm = () => {
      if (canAdvance(true)) return true;
      // A fast reversal may have reached the opposite edge while the owner
      // was still busy. Recheck after it releases this read, even at rest.
      if (panel && !signal.aborted && !near()) queueMicrotask(() => nearEnd(signal, !backwards));
      return false;
    };
    if (backwards) previous?.onPrevious(confirm);
    else if (next) onNext?.(next, confirm);
  });
  useEffect(() => {
    if ((!enabled || !next) && !previous?.enabled) return;
    const view = region.current?.ownerDocument.defaultView;
    const panel = scrollContainer?.current;
    if (!view || (scrollContainer && !panel)) return;
    const target = panel ?? view;
    const position = () => panel?.scrollTop ?? view.scrollY;
    const controller = new view.AbortController();
    let last = position();
    const scroll = () => {
      const delta = position() - last;
      last = position();
      const adjusted = compensated.current;
      compensated.current = undefined;
      if (!delta || last === adjusted) return;
      nearEnd(controller.signal, delta < 0);
    };
    const check = () => {
      nearEnd(controller.signal);
      if (panel) nearEnd(controller.signal, true);
    };
    const options = { signal: controller.signal };
    if (automatic && edge.current) {
      const observer =
        typeof view.IntersectionObserver === 'function'
          ? new view.IntersectionObserver(check, {
              root: panel ?? null,
              rootMargin: panel ? '720px 0px' : '0px 0px 720px',
            })
          : undefined;
      observer?.observe(edge.current);
      if (panel && previous?.edge.current) observer?.observe(previous.edge.current);
      const resize = panel && typeof view.ResizeObserver === 'function' ? new view.ResizeObserver(check) : undefined;
      if (panel) resize?.observe(panel);
      controller.signal.addEventListener('abort', () => {
        observer?.disconnect();
        resize?.disconnect();
      });
      view.addEventListener('resize', check, options);
      view.document.addEventListener('visibilitychange', check, options);
      view.document.addEventListener('selectionchange', check, options);
      (panel ?? view.document).addEventListener('focusin', check, options);
      check();
    }
    target.addEventListener('scroll', scroll, { passive: true });
    return () => {
      controller.abort();
      target.removeEventListener('scroll', scroll);
    };
  }, [automatic, enabled, next, region, edge, scrollContainer, previous?.enabled, previous?.cursor, previous?.edge]);

  // Before changing presentation, keep the page containing the active or visible item.
  // Return its identity so the owner can discard other batches without another request.
  return function rememberReadingRow() {
    const list = region.current;
    const view = list?.ownerDocument.defaultView;
    if (!list || !view) return;
    const panel = scrollContainer?.current;
    const offset = panel?.getBoundingClientRect().top ?? 0;
    const top = offset + (panel?.clientTop ?? 0);
    const height = panel?.clientHeight ?? view.innerHeight;
    const selector = `[${rowAttribute}]`;
    const focused = list.ownerDocument.activeElement?.closest<HTMLElement>(selector);
    // Scrolling past a keyboard selection can leave focus several batches behind.
    const bounds = focused && list.contains(focused) ? focused.getBoundingClientRect() : undefined;
    const rows = Array.from(list.querySelectorAll<HTMLElement>(selector));
    const row =
      focused && bounds && bounds.bottom > top && bounds.top < top + height
        ? focused
        : (rows.find((item) => item.getBoundingClientRect().bottom > top + height * 0.2) ?? rows.at(-1));
    if (!row) return;
    const rect = row.getBoundingClientRect();
    if ((panel || view.scrollY > 0) && rect.bottom > top && rect.top < top + height)
      anchor.current = { row, top: rect.top - offset };
    return row.getAttribute(rowAttribute);
  };
}
