import { useRef, useState, type PointerEvent } from 'react';

const phoneViewport = '(hover: none) and (pointer: coarse) and ((width < 40rem) or (height < 40rem))';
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

function isCentralReadingTouch(event: PointerEvent<HTMLElement>) {
  if (event.pointerType !== 'touch' || !event.isPrimary || event.defaultPrevented) return false;
  const viewport = event.currentTarget.ownerDocument.defaultView;
  if (!viewport?.matchMedia(phoneViewport).matches || viewport.getSelection()?.isCollapsed === false) return false;
  if (!(event.target instanceof Element)) return false;
  const control = event.target.closest(interactive);
  if (control && control !== event.currentTarget) return false;
  const visible = viewport.visualViewport;
  const width = visible?.width ?? viewport.innerWidth;
  const height = visible?.height ?? viewport.innerHeight;
  const x = event.clientX - (visible?.offsetLeft ?? 0);
  const y = event.clientY - (visible?.offsetTop ?? 0);
  return x >= width / 4 && x <= (width * 3) / 4 && y >= height / 4 && y <= (height * 3) / 4;
}

function moved(touch: Touch, event: PointerEvent<HTMLElement>) {
  return Math.hypot(event.clientX - touch.x, event.clientY - touch.y) > 10;
}

/** The gesture only observes touches. The browser still owns default scrolling and selection. */
export function useMobileReaderTools(visit: object | null, isCurrent: () => boolean, immersive = false) {
  const [toggled, setToggled] = useState<object | null>(null);
  const candidate = useRef<Touch | null>(null);
  const cancel = () => {
    candidate.current = null;
  };

  return {
    hidden: visit !== null && (visit === toggled) !== immersive,
    onPointerDown(event: PointerEvent<HTMLElement>) {
      cancel();
      if (!visit || !isCurrent() || !isCentralReadingTouch(event)) return;
      const viewport = event.currentTarget.ownerDocument.defaultView!;
      candidate.current = {
        visit,
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        scrollX: viewport.scrollX,
        scrollY: viewport.scrollY,
        time: event.timeStamp,
      };
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const touch = candidate.current;
      if (touch && (touch.pointerId !== event.pointerId || moved(touch, event))) cancel();
    },
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onPointerUp(event: PointerEvent<HTMLElement>) {
      const touch = candidate.current;
      cancel();
      if (
        !touch ||
        touch.visit !== visit ||
        touch.pointerId !== event.pointerId ||
        event.timeStamp - touch.time > 300 ||
        moved(touch, event) ||
        !isCurrent() ||
        !isCentralReadingTouch(event)
      )
        return;
      const viewport = event.currentTarget.ownerDocument.defaultView!;
      if (touch.scrollX !== viewport.scrollX || touch.scrollY !== viewport.scrollY) return;
      setToggled((previous) => (previous === visit ? null : visit));
    },
  };
}
