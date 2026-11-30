import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react';

const pullThreshold = 70;

function atTop(document: Document) {
  return (document.scrollingElement?.scrollTop ?? 0) <= 0;
}

const interactive = 'button, input, textarea, select, [contenteditable], [role="dialog"]';

/** The scroll fallback stays actionable when IntersectionObserver is unavailable or a native page is sparse. */
export function useHomeFeedPaging(
  root: RefObject<HTMLElement | null>,
  next: string | null | undefined,
  autoNext: boolean,
  onNext: ((cursor: string) => void) | undefined,
  onRefresh: (() => void) | undefined,
) {
  const more = useRef<HTMLDivElement>(null);
  const [pull, setPull] = useState<'pulling' | 'ready' | null>(null);
  const advance = useEffectEvent((cursor: string) => onNext?.(cursor));
  const refresh = useEffectEvent(() => onRefresh?.());
  const refreshEnabled = onRefresh !== undefined;
  useEffect(() => {
    if (!autoNext || !next || !more.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        observer.disconnect();
        advance(next);
      },
      { rootMargin: '0px 0px 320px 0px' },
    );
    observer.observe(more.current);
    return () => observer.disconnect();
  }, [autoNext, next]);

  useEffect(() => {
    const node = root.current;
    if (!node || !refreshEnabled) return;
    const document = node.ownerDocument;
    let start: { x: number; y: number } | undefined;
    let ready = false;
    const reset = () => {
      start = undefined;
      ready = false;
      setPull(null);
    };
    const begin = (event: TouchEvent) => {
      if (event.touches.length !== 1 || !atTop(document) || (event.target as Element).closest?.(interactive)) return;
      const touch = event.touches[0]!;
      start = { x: touch.clientX, y: touch.clientY };
    };
    const move = (event: TouchEvent) => {
      if (!start) return;
      if (event.touches.length !== 1 || !atTop(document)) return reset();
      const touch = event.touches[0]!;
      const x = Math.abs(touch.clientX - start.x);
      const y = touch.clientY - start.y;
      if (y < -8 || (x > 8 && x > y)) return reset();
      if (y <= 8) {
        ready = false;
        setPull(null);
        return;
      }
      if (event.cancelable) event.preventDefault();
      ready = y >= pullThreshold;
      setPull(ready ? 'ready' : 'pulling');
    };
    const end = () => {
      const shouldRefresh = ready && atTop(document);
      reset();
      if (shouldRefresh) refresh();
    };
    const html = document.documentElement;
    const ownsOverscroll = !html.classList.contains('overscroll-y-none');
    if (ownsOverscroll) html.classList.add('overscroll-y-none');
    node.addEventListener('touchstart', begin, { passive: true });
    node.addEventListener('touchmove', move, { passive: false });
    node.addEventListener('touchend', end);
    node.addEventListener('touchcancel', reset);
    return () => {
      node.removeEventListener('touchstart', begin);
      node.removeEventListener('touchmove', move);
      node.removeEventListener('touchend', end);
      node.removeEventListener('touchcancel', reset);
      if (ownsOverscroll) html.classList.remove('overscroll-y-none');
    };
  }, [root, refreshEnabled]);

  return { more, pull };
}
