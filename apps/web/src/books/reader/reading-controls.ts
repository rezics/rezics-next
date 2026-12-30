import { useEffect, useRef, useState, type PointerEvent } from 'react';

const interactive = [
  'a',
  'button',
  'input',
  'label',
  'select',
  'textarea',
  'summary',
  'audio',
  'video',
  'img',
  'figure',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]:not([tabindex^="-"])',
  '[data-slot="post-reading-controls"]',
  '[data-slot="subject-map"]',
  '[role="button"]',
  '[role="link"]',
  '[role="checkbox"]',
  '[role="slider"]',
].join(', ');

type Touch = {
  visit: object;
  pointerId: number;
  x: number;
  y: number;
  scrollX: number;
  scrollY: number;
  time: number;
};

function selectable(event: PointerEvent<HTMLElement>) {
  return (
    event.isPrimary &&
    !event.defaultPrevented &&
    event.target instanceof Element &&
    !event.target.closest(interactive + ',[data-book-reader-tools],[data-reading-bar]') &&
    window.getSelection()?.isCollapsed !== false
  );
}

export function useReaderControls(visit: object | null, isCurrent: () => boolean, immersive = true) {
  const [revealed, setRevealed] = useState<{ visit: object | null; show: boolean } | null>(null);
  const candidate = useRef<Touch | null>(null);
  const hidden = revealed?.visit === visit ? !revealed.show : immersive;
  const show = (value: boolean) => {
    if (value === hidden) setRevealed({ visit, show: value });
  };
  useEffect(() => {
    if (!visit) return;
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Tab' && isCurrent()) show(true);
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('dialog[open],[role=dialog]'))
        show(false);
    };
    document.addEventListener('keydown', keyboard);
    return () => document.removeEventListener('keydown', keyboard);
  }, [visit, isCurrent, hidden]);
  return {
    hidden,
    show,
    gestures: (paged: boolean, rtl: boolean, step: (forward: boolean) => void) => ({
      onPointerDown(event: PointerEvent<HTMLElement>) {
        candidate.current = null;
        if (
          !visit ||
          !isCurrent() ||
          event.button !== 0 ||
          !selectable(event) ||
          event.currentTarget.querySelector('[data-reading-bar] details[open]')
        )
          return;
        candidate.current = {
          visit,
          pointerId: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          scrollX: window.scrollX,
          scrollY: window.scrollY,
          time: event.timeStamp,
        };
      },
      onPointerCancel() {
        candidate.current = null;
      },
      onPointerUp(event: PointerEvent<HTMLElement>) {
        const start = candidate.current;
        candidate.current = null;
        if (
          !start ||
          start.pointerId !== event.pointerId ||
          start.visit !== visit ||
          start.scrollX !== window.scrollX ||
          start.scrollY !== window.scrollY ||
          !isCurrent() ||
          !selectable(event)
        )
          return;
        const x = event.clientX - start.x;
        const y = event.clientY - start.y;
        if (paged && event.pointerType === 'touch' && Math.abs(x) > Math.max(38, Math.abs(y) * 1.4)) {
          step(x < 0 !== rtl);
          return;
        }
        if (Math.hypot(x, y) > 10 || event.timeStamp - start.time > 350) return;
        const ratio = event.clientX / window.innerWidth;
        if (paged && (ratio < 0.3 || ratio > 0.7)) step(ratio > 0.7 !== rtl);
        else show(hidden);
      },
    }),
  };
}
