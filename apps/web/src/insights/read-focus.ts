import { useLayoutEffect, useRef } from 'react';

export function useInsightReadFocus(busy: boolean, result: unknown) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const readControl = useRef<HTMLElement | null>(null);

  function remember(control: HTMLElement) {
    readControl.current = control === control.ownerDocument.activeElement ? control : null;
  }

  // A denial or a successful retry can remove its own trigger. Keep any newer focus choice.
  useLayoutEffect(() => {
    if (busy) return;
    const control = readControl.current;
    readControl.current = null;
    if (control && !control.isConnected && control.ownerDocument.activeElement === control.ownerDocument.body)
      titleRef.current?.focus();
  }, [busy, result]);

  return { titleRef, remember };
}
