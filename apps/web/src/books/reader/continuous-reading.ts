import { sameBookLanguagePreference } from './languages';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import {
  BOOK_ANCESTOR_LIMIT,
  BOOK_CONTENTS_LIMIT,
  bookPageMatches,
  type BookChapterPage,
  type BookReadResult,
  type HostedBookSource,
} from './source';

export type ChapterTurn = {
  page: BookChapterPage;
  /** Keep the part already on screen in place when it becomes the active article. */
  top: number;
  immersive: boolean;
};

type Edge = {
  owner: BookChapterPage;
  forward: boolean;
  distance: number;
  result?: BookReadResult;
};

export function readingChoicePending(root: HTMLElement) {
  return (
    document.visibilityState !== 'visible' ||
    window.getSelection()?.isCollapsed === false ||
    document.querySelector('[role="dialog"],dialog[open]') ||
    root.querySelector('details[open],[data-reading-pending="true"],[data-bookmarks] [aria-busy="true"]') ||
    document.activeElement?.matches('input,textarea,select,[contenteditable="true"]')
  );
}

type ReadingStrip = {
  page: BookChapterPage | null;
  source: HostedBookSource;
  locale: string;
  root: RefObject<HTMLElement | null>;
  article: RefObject<HTMLElement | null>;
  current: () => boolean;
  turn: (turn: ChapterTurn) => void;
  arrival: ChapterTurn | undefined;
};

/**
 * An edge gesture opens one adjacent reading. The current reader owns both sides of the break
 * until the new text crosses the reading line. No scroll observer, restore or resize can start a read.
 */
export function useContinuousReading({ page, source, locale, root, article, current, turn, arrival }: ReadingStrip) {
  const [edge, show] = useState<Edge | null>(null);
  const adjacent = useRef<HTMLElement>(null);
  const retreat = useRef<{ page: BookChapterPage; top: number } | null>(null);
  const turnRef = useRef(turn);
  turnRef.current = turn;
  const live = edge && edge.owner === page && current() ? edge : null;
  const neighbour = live?.result?.state === 'ready' && live.result.page.kind === 'chapter' ? live.result.page : null;
  const attempt = useRef<(() => void) | null>(null);
  const dismiss = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    const reader = root.current;
    const body = article.current;
    if (!reader || !body || !page || !current()) return;
    const start = arrival?.page === page ? arrival : null;
    if (start) window.scrollBy({ top: body.getBoundingClientRect().top - start.top, behavior: 'instant' });

    let request: AbortController | undefined;
    let active: Edge | null = null;
    let transfer = false;
    let frame: number | undefined;
    let touch: { x: number; y: number; edge: number } | undefined;
    let lastWheel = start ? performance.now() : -Infinity;
    let wheelLocked = !!start;
    let distance = 0;
    const atEdge = (forward: boolean) =>
      forward ? document.documentElement.scrollHeight - window.innerHeight - window.scrollY <= 2 : window.scrollY <= 2;
    const blocked = () => !current() || transfer || readingChoicePending(reader);
    const cancel = () => {
      request?.abort();
      request = undefined;
      if (active && !active.forward && adjacent.current)
        retreat.current = { page, top: body.getBoundingClientRect().top };
      active = null;
      show(null);
    };
    dismiss.current = cancel;
    const open = async (forward: boolean, distance: number) => {
      const step = forward ? page.next : page.previous;
      if (
        blocked() ||
        step.state !== 'available' ||
        !sameBookLanguagePreference(step.address.languagePreference, page.address.languagePreference)
      )
        return;
      cancel();
      const controller = new AbortController();
      request = controller;
      const pending = { owner: page, forward, distance };
      active = pending;
      show(pending);
      const input = {
        address: step.address,
        locale,
        limit: BOOK_CONTENTS_LIMIT,
        ancestorLimit: BOOK_ANCESTOR_LIMIT,
      } as const;
      let result: BookReadResult;
      try {
        result = await source.read(input, controller.signal);
      } catch {
        result = { state: 'unavailable' };
      }
      if (controller.signal.aborted || !current()) return;
      if (blocked() || !atEdge(forward)) return cancel();
      if (result.state === 'ready' && (!bookPageMatches(input, result.page) || result.page.kind !== 'chapter'))
        result = { state: 'changed' };
      active = { ...pending, result };
      show(active);
    };
    attempt.current = () => {
      if (active && active.result?.state === 'unavailable') void open(active.forward, active.distance);
    };
    const cross = () => {
      frame = undefined;
      const panel = adjacent.current;
      if (
        touch ||
        !panel ||
        !active ||
        active.result?.state !== 'ready' ||
        active.result.page.kind !== 'chapter' ||
        blocked()
      )
        return;
      const bounds = panel.getBoundingClientRect();
      if (active.forward ? bounds.top >= window.innerHeight : bounds.bottom <= 0) return cancel();
      const line = window.innerHeight * (active.forward ? 0.34 : 0.66);
      if (active.forward ? bounds.top > line : bounds.bottom < line) return;
      const next = panel.querySelector('[data-slot="adjacent-text"]');
      if (!next) return;
      transfer = true;
      turnRef.current({
        page: active.result.page,
        top: next.getBoundingClientRect().top,
        immersive: reader.dataset.mobileTools === 'hidden',
      });
    };
    const scroll = () => {
      if (!active || transfer) return;
      if (active.result?.state === 'ready') {
        if (frame === undefined) frame = requestAnimationFrame(cross);
      } else if (!atEdge(active.forward)) cancel();
    };
    const move = (amount: number) => {
      if (!amount || blocked()) return;
      const forward = amount > 0;
      if (active) {
        if (active.forward === forward) return;
        cancel();
      }
      if (atEdge(forward)) void open(forward, Math.abs(amount));
    };
    const reading = (event: Event) =>
      event.isTrusted &&
      !event.defaultPrevented &&
      event.target instanceof Element &&
      (reader.contains(event.target) || event.target.contains(reader)) &&
      (event.target.closest('[data-slot="chapter-steps"],[data-slot="adjacent-chapter"]') ||
        !event.target.closest('details,button,input,select,textarea,summary,[data-book-reader-tools],[role="dialog"]'));
    const wheel = (event: WheelEvent) => {
      if (
        !reading(event) ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.metaKey ||
        Math.abs(event.deltaY) <= Math.abs(event.deltaX)
      )
        return;
      const now = performance.now();
      if (now - lastWheel > 220) {
        wheelLocked = false;
        distance = 0;
      }
      lastWheel = now;
      if (wheelLocked) return;
      if (!atEdge(event.deltaY > 0)) {
        if (active && !active.result && active.forward !== event.deltaY > 0) cancel();
        distance = 0;
        return;
      }
      distance += event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1);
      if (Math.abs(distance) < 36) return;
      move(distance);
      distance = 0;
    };
    const begin = (event: TouchEvent) => {
      const point = event.touches[0];
      touch =
        reading(event) && point && event.touches.length === 1
          ? { x: point.clientX, y: point.clientY, edge: (atEdge(true) ? 1 : 0) | (atEdge(false) ? 2 : 0) }
          : undefined;
    };
    const end = (event: TouchEvent) => {
      const first = touch;
      touch = undefined;
      const point = event.changedTouches[0];
      if (!first || !point || event.touches.length) return;
      if (active?.result?.state === 'ready') scroll();
      const amount = first.y - point.clientY;
      if (first.edge & (amount > 0 ? 1 : 2) && Math.abs(amount) > Math.max(40, Math.abs(first.x - point.clientX)))
        move(amount);
    };
    const stop = () => {
      touch = undefined;
    };
    const interrupt = () => {
      if (active && !transfer && blocked()) cancel();
    };
    window.addEventListener('wheel', wheel, { passive: true });
    window.addEventListener('touchstart', begin, { passive: true });
    window.addEventListener('touchend', end, { passive: true });
    window.addEventListener('touchcancel', stop);
    window.addEventListener('scroll', scroll, { passive: true });
    document.addEventListener('visibilitychange', interrupt);
    document.addEventListener('toggle', interrupt, true);
    document.addEventListener('selectionchange', interrupt);
    return () => {
      attempt.current = null;
      dismiss.current = null;
      if (frame !== undefined) cancelAnimationFrame(frame);
      if (!transfer) request?.abort();
      window.removeEventListener('wheel', wheel);
      window.removeEventListener('touchstart', begin);
      window.removeEventListener('touchend', end);
      window.removeEventListener('touchcancel', stop);
      window.removeEventListener('scroll', scroll);
      document.removeEventListener('visibilitychange', interrupt);
      document.removeEventListener('toggle', interrupt, true);
      document.removeEventListener('selectionchange', interrupt);
      show(null);
    };
  }, [page, source, locale, root, article, current, arrival]);

  useLayoutEffect(() => {
    const old = retreat.current;
    retreat.current = null;
    if (old && old.page === page && article.current && current())
      window.scrollBy({ top: article.current.getBoundingClientRect().top - old.top, behavior: 'instant' });
    const panel = adjacent.current;
    if (!live || !panel || !neighbour || !current()) return;
    // Prepending should expose only what the reader asked for. Anchor to the old boundary,
    // independent of browser scroll anchoring and whether the entire first chapter fitted.
    const bounds = panel.getBoundingClientRect();
    const amount = Math.min(window.innerHeight * 0.85, Math.max(180, live.distance));
    const offset = live.forward ? bounds.top - window.innerHeight + amount : bounds.bottom - amount;
    window.scrollBy({ top: offset, behavior: 'instant' });
  }, [live, neighbour, current, article, page]);

  return { live, adjacent, neighbour, retry: () => attempt.current?.(), dismiss: () => dismiss.current?.() };
}
