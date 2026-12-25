import { useLayoutEffect, useRef } from 'react';

/** Interaction or retirement cancels both a pending read's focus and an already queued frame. */
export function catalogueReturnFocus(document: Document, current: () => boolean) {
  const view = document.defaultView!;
  let cancelled = false;
  let frame: number | undefined;
  const events = ['pointerdown', 'keydown', 'focusin', 'wheel'] as const;
  function cancel() {
    cancelled = true;
    if (frame !== undefined) view.cancelAnimationFrame(frame);
    for (const event of events) document.removeEventListener(event, cancel, true);
  }
  for (const event of events) document.addEventListener(event, cancel, true);
  return {
    cancel,
    settle(target: HTMLElement) {
      if (cancelled) return;
      frame = view.requestAnimationFrame(() => {
        if (!cancelled && current() && target.isConnected) {
          cancel();
          target.focus({ preventScroll: true });
          target.scrollIntoView?.({ block: 'nearest' });
        } else cancel();
      });
    },
  };
}

/** Return to a response only while the user is still waiting for that operation. */
export function useCatalogueOutcomeFocus(busy: boolean) {
  const pending = useRef<ReturnType<typeof catalogueReturnFocus> | undefined>(undefined);
  const outcome = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => () => pending.current?.cancel(), []);
  useLayoutEffect(() => {
    if (busy || !pending.current) return;
    if (outcome.current) pending.current.settle(outcome.current);
    else pending.current.cancel();
  }, [busy]);
  return {
    outcome,
    expectResult(current: () => boolean) {
      pending.current?.cancel();
      pending.current = catalogueReturnFocus(document, current);
    },
  };
}
