import { useLayoutEffect, useRef, type DOMAttributes } from 'react';

function nativeContext(button: HTMLButtonElement, target: EventTarget) {
  const selection = button.ownerDocument.getSelection();
  return (
    (selection && !selection.isCollapsed) ||
    (target instanceof Element && target.closest('a[href], img, video, input, textarea, [contenteditable=true]'))
  );
}

/** Bind only to a dedicated button. The callback opens the same panel as a visible control. */
export function useSecondaryAction(
  open: (source: HTMLButtonElement) => void,
  disabled = false,
): DOMAttributes<HTMLButtonElement> {
  const latest = useRef(open);
  const hold = useRef<{ id: number; x: number; y: number; stop: () => void } | null>(null);
  const suppress = useRef(false);
  useLayoutEffect(() => {
    latest.current = open;
  });
  function cancel() {
    if (!hold.current) return;
    suppress.current = true;
    hold.current.stop();
  }
  useLayoutEffect(() => () => cancel(), [disabled]);

  return {
    onPointerDown(event) {
      if (hold.current) {
        cancel();
        return;
      }
      suppress.current = false;
      const button = event.currentTarget;
      if (disabled || event.button !== 0 || !event.isPrimary || nativeContext(button, event.target)) return;
      const view = button.ownerDocument.defaultView!;
      function stop() {
        clearTimeout(timer);
        view.removeEventListener('scroll', cancel, true);
        view.removeEventListener('blur', cancel);
        hold.current = null;
      }
      const timer = setTimeout(() => {
        cancel();
        if (button.isConnected && !nativeContext(button, button)) latest.current(button);
      }, 500);
      hold.current = { id: event.pointerId, x: event.clientX, y: event.clientY, stop };
      view.addEventListener('scroll', cancel, true);
      view.addEventListener('blur', cancel);
    },
    onPointerMove(event) {
      const start = hold.current;
      if (start?.id === event.pointerId && Math.hypot(start.x - event.clientX, start.y - event.clientY) > 10) {
        cancel();
      }
    },
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    onLostPointerCapture: cancel,
    onPointerUp: () => hold.current?.stop(),
    onContextMenu(event) {
      if (disabled || nativeContext(event.currentTarget, event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      hold.current?.stop();
      if (!suppress.current) open(event.currentTarget);
      suppress.current = true;
    },
    onKeyDown(event) {
      if (event.key === 'Escape') cancel();
      if (disabled || !(event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey))) return;
      if (nativeContext(event.currentTarget, event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) open(event.currentTarget);
    },
    onClickCapture(event) {
      // A new pointerdown starts a new gesture. Keyboard and assistive clicks have no click count.
      if (suppress.current && event.detail !== 0) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
  };
}
