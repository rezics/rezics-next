import { useLayoutEffect, useRef } from 'react';

/** A phone menu can finish its history traversal after the editor has already received focus. */
export function useEditorHeading(visible = true) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const target = heading.current;
    if (!visible || !target) return;
    const reveal = () => {
      if (document.activeElement === target) target.scrollIntoView?.({ block: 'start' });
    };
    target.focus();
    reveal();
    let frame: number | undefined;
    const afterSheet = () => {
      frame = requestAnimationFrame(reveal);
    };
    window.addEventListener('popstate', afterSheet, { once: true });
    return () => {
      window.removeEventListener('popstate', afterSheet);
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [visible]);
  return heading;
}
