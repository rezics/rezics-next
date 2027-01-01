import { useLayoutEffect, useRef } from 'react';

/** Keep one explicit continuation eligible while its button is disabled or replaced. */
export function usePageResultFocus(owner: unknown) {
  const pending = useRef<{ source: HTMLElement; release: () => void } | null>(null);
  function cancel() {
    pending.current?.release();
    pending.current = null;
  }
  useLayoutEffect(() => cancel, [owner]);

  function capture(source: HTMLElement) {
    cancel();
    const document = source.ownerDocument;
    if (document.activeElement !== source && document.activeElement !== document.body) return;
    const moved = (event: FocusEvent) => {
      if (event.target !== source && event.target !== document.body && event.target !== document.documentElement)
        cancel();
    };
    document.addEventListener('focusin', moved, true);
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('visibilitychange', cancel);
    document.addEventListener('keydown', cancel, true);
    pending.current = {
      source,
      release() {
        document.removeEventListener('focusin', moved, true);
        document.removeEventListener('pointerdown', cancel, true);
        document.removeEventListener('visibilitychange', cancel);
        document.removeEventListener('keydown', cancel, true);
      },
    };
  }

  function settle(target: HTMLElement | null) {
    if (!pending.current) return;
    const { source } = pending.current;
    cancel();
    const document = source.ownerDocument;
    const active = document.activeElement;
    if (active === source || active === document.body || active === document.documentElement) target?.focus();
  }
  return { capture, settle };
}
