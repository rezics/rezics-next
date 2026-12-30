import { useLayoutEffect, useMemo, useReducer, useRef, type RefObject } from 'react';
import { sameBookLanguagePreference } from './languages';
import {
  BOOK_ANCESTOR_LIMIT,
  BOOK_CONTENTS_LIMIT,
  bookPageMatches,
  sameBookAddress,
  type BookChapterPage,
  type BookReadResult,
  type HostedBookSource,
} from './source';
import { pageGeometry, readingLine, restoreLine, showSpread, type ReadingLine } from './page-position';
import type { ReadingLayout } from './reading-layout';

type Chapter = BookChapterPage;
type Side = 'previous' | 'next';
type Failure = Exclude<BookReadResult, { state: 'ready' }>;
type Edge = { side: Side; result?: Failure; title: string };
type Neighbours = Record<Side, Chapter[]>;

// Nearest first. Several short sections can occupy one viewport without recursively loading a book.
const limit = 3;
export type ChapterTurn = Neighbours & {
  page: Chapter;
  forward: boolean;
  top: number;
  immersive: boolean;
};

export function readingChoicePending(root: HTMLElement) {
  return (
    document.visibilityState !== 'visible' ||
    window.getSelection()?.isCollapsed === false ||
    document.querySelector('[role="dialog"],dialog[open]') ||
    root.querySelector(
      '[data-reading-bar] details[open],[data-reading-pending="true"],[data-bookmarks] [aria-busy="true"]',
    ) ||
    document.activeElement?.matches(
      'input:not([type=range]),input[type=range]:active,textarea,select,[contenteditable="true"]',
    )
  );
}

type ReadingStrip = {
  page: Chapter | null;
  source: HostedBookSource;
  locale: string;
  root: RefObject<HTMLElement | null>;
  article: RefObject<HTMLElement | null>;
  current: () => boolean;
  turn: ((turn: ChapterTurn) => void) | undefined;
  arrival: ChapterTurn | undefined;
  layout: ReadingLayout;
  typography: string;
  hide: () => void;
};

type WindowState = Neighbours & {
  line?: ReadingLine | undefined;
  edge?: Edge | undefined;
  pending?: Side | undefined;
  departing?: ChapterTurn | undefined;
  failures: Partial<Record<Side, Edge>>;
  dismissed?: Side | undefined;
  heightBefore?: number;
  progress: number;
  index: number;
  count: number;
};

function initialWindow(arrival?: ChapterTurn): WindowState {
  return {
    previous: arrival?.previous.slice() ?? [],
    next: arrival?.next.slice() ?? [],
    failures: {},
    progress: 0,
    index: 0,
    count: 1,
  };
}

/** Both renderers use the same admitted neighbours. Only crossing the reading line or turning a page
 * changes the active occurrence. Prepending never asks the user to repeat a gesture. */
export function useContinuousReading({
  page,
  source,
  locale,
  root,
  article,
  current,
  turn,
  arrival,
  layout,
  typography,
  hide,
}: ReadingStrip) {
  const strip = useMemo(() => initialWindow(arrival), [page, arrival]);
  const [, redraw] = useReducer((value: number) => value + 1, 0);
  const hooks = useRef({ turn, hide, layout });
  hooks.current = { turn, hide, layout };
  const actions = useRef<{
    update: () => void;
    step: (forward: boolean) => void;
    seek: (percent: number) => void;
    retry: () => void;
  } | null>(null);
  const paged = layout.mode === 'paged';
  const update = () => actions.current?.update();

  useLayoutEffect(() => {
    const reader = root.current;
    const sheet = article.current?.closest<HTMLElement>('[data-slot="chapter-sheet"]');
    if (!reader || !sheet || !page || !current()) return;
    const owner = page;
    const requests = new Map<Side, AbortController>();
    let frame: number | undefined;
    let lastY = window.scrollY;
    let lastX = sheet.scrollLeft;
    const active = () => current() && !strip.departing;
    const neighbour = (side: Side) => (side === 'previous' ? sheet.previousElementSibling : sheet.nextElementSibling);
    const setEdge = (edge?: Edge) => {
      if (strip.edge === edge) return;
      strip.edge = edge;
      redraw();
    };
    const cross = (side: Side) => {
      const destination = strip[side][0];
      if (!destination || !active() || !hooks.current.turn || readingChoicePending(reader)) return;
      const forward = side === 'next';
      const transfer: ChapterTurn = {
        page: destination,
        forward,
        top: neighbour(side)?.getBoundingClientRect().top ?? 0,
        previous: forward ? [owner, ...strip.previous].slice(0, limit) : strip.previous.slice(1),
        next: forward ? strip.next.slice(1) : [owner, ...strip.next].slice(0, limit),
        immersive: reader.dataset.mobileTools === 'hidden',
      };
      strip.departing = transfer;
      hooks.current.turn(transfer);
    };

    const load = async (side: Side) => {
      if (!active() || !hooks.current.turn || requests.has(side) || strip.failures[side]) return;
      const pages = strip[side];
      const edge = pages.at(-1) ?? owner;
      const step = edge[side];
      if (
        pages.length >= limit ||
        step.state !== 'available' ||
        !sameBookLanguagePreference(owner.address.languagePreference, step.address.languagePreference) ||
        [owner, ...strip.previous, ...strip.next].some((p) => sameBookAddress(p.address, step.address))
      )
        return;
      const request = new AbortController();
      requests.set(side, request);
      const input = {
        address: step.address,
        locale,
        limit: BOOK_CONTENTS_LIMIT,
        ancestorLimit: BOOK_ANCESTOR_LIMIT,
      } as const;
      let result: BookReadResult;
      try {
        result = await source.read(input, request.signal);
      } catch {
        result = { state: 'unavailable' };
      }
      requests.delete(side);
      if (request.signal.aborted || !active()) return;
      if (result.state === 'ready' && result.page.kind === 'chapter' && bookPageMatches(input, result.page)) {
        pages.push(result.page);
        if (strip.edge?.side === side) setEdge();
        redraw();
        if (strip.pending === side) {
          strip.pending = undefined;
          cross(side);
        }
      } else {
        const failure = {
          side,
          title: step.title,
          result: result.state === 'ready' ? { state: 'changed' as const } : result,
        };
        strip.failures[side] = failure;
        if (strip.pending === side) setEdge(failure);
        schedule();
      }
    };
    const visit = (side: Side) => {
      if (!active() || !hooks.current.turn) return;
      if (strip[side].length) return cross(side);
      const step = owner[side];
      if (step.state !== 'available') return;
      strip.pending = side;
      setEdge(strip.failures[side] ?? { side, title: step.title });
      void load(side);
    };
    const measure = () => {
      frame = undefined;
      if (strip.departing) {
        const target = neighbour(strip.departing.forward ? 'next' : 'previous');
        if (target) strip.departing.top = target.getBoundingClientRect().top;
        return;
      }
      if (!active()) return;
      const height = window.innerHeight;
      const bounds = sheet.getBoundingClientRect();
      if (!bounds.height || !height) return;
      const direction = window.scrollY - lastY;
      const moved = paged ? sheet.scrollLeft !== lastX : direction !== 0;
      lastY = window.scrollY;
      lastX = sheet.scrollLeft;
      const blocked = readingChoicePending(reader);
      if (moved && !blocked && !reader.querySelector('[data-slot=chapter-footer] :focus')) hooks.current.hide();
      const { index, count } = paged ? pageGeometry(sheet) : { index: 0, count: 1 };
      const progress = Math.round(
        100 * (paged ? (index + 1) / count : Math.max(0, Math.min(1, (height - bounds.top) / bounds.height))),
      );
      if (progress !== strip.progress || index !== strip.index || count !== strip.count) {
        Object.assign(strip, { progress, index, count });
        redraw();
      }
      if (!paged && !blocked) {
        const line = Math.min(230, height * 0.33);
        if (
          strip.next.length &&
          (bounds.bottom <= line ||
            (direction > 0 &&
              bounds.bottom < height &&
              Math.ceil(lastY + height) >= document.documentElement.scrollHeight))
        ) {
          cross('next');
          return;
        }
        if (strip.previous.length && bounds.top > line) {
          cross('previous');
          return;
        }
      }
      if (!reader.querySelector('[data-reading-bar] details[open]') || moved || !strip.line)
        strip.line = readingLine(sheet);
      for (const side of ['previous', 'next'] as const) {
        const forward = side === 'next';
        const edge = forward ? sheet.parentElement?.lastElementChild : sheet.parentElement?.firstElementChild;
        const box = edge?.getBoundingClientRect() ?? bounds;
        const distance = forward ? box.bottom - height : -box.top;
        if (paged ? strip[side].length === 0 && (forward ? index >= count - 3 : index < 2) : distance < height * 1.5)
          void load(side);
        if (!paged && !strip.edge && distance <= 24 && strip.failures[side] && strip.dismissed !== side)
          setEdge(strip.failures[side]);
        if (!paged && distance > 24) {
          if (strip.edge?.side === side) setEdge();
          if (strip.dismissed === side) strip.dismissed = undefined;
        }
      }
    };
    function schedule() {
      frame ??= requestAnimationFrame(measure);
    }
    const step = (forward: boolean) => {
      if (!active() || readingChoicePending(reader)) return;
      const side = forward ? 'next' : 'previous';
      if (!paged) {
        if (!strip[side].length) return visit(side);
        neighbour(side)?.scrollIntoView({ block: 'start', behavior: 'instant' });
        schedule();
        return;
      }
      const { index, count } = pageGeometry(sheet);
      const next = index + (forward ? 1 : -1);
      strip.pending = undefined;
      setEdge();
      if (next < 0 || next >= count) return visit(side);
      showSpread(sheet, next, hooks.current.layout.motion);
      schedule();
    };
    const seek = (percent: number) => {
      if (!active()) return;
      const fraction = percent / 100;
      if (paged) showSpread(sheet, Math.max(0, Math.round(pageGeometry(sheet).count * fraction) - 1));
      else {
        const rect = sheet.getBoundingClientRect();
        window.scrollBy({ top: rect.top + Math.max(0, rect.height * fraction - innerHeight), behavior: 'instant' });
      }
      schedule();
    };
    const restore = () => {
      if (!active()) return;
      if (!paged) {
        const height = sheet.offsetTop;
        if (strip.heightBefore !== undefined && height !== strip.heightBefore)
          window.scrollBy({ top: height - strip.heightBefore, behavior: 'instant' });
        strip.heightBefore = height;
      }
      schedule();
    };
    const resize = () => {
      if (!active()) return;
      restore();
      if (strip.line) restoreLine(sheet, strip.line);
    };
    const retry = () => {
      if (!strip.edge) return;
      const { side } = strip.edge;
      delete strip.failures[side];
      strip.dismissed = undefined;
      if (paged) visit(side);
      else {
        setEdge();
        void load(side);
      }
    };
    actions.current = { update: restore, step, seek, retry };
    if (paged) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      if (!strip.line) showSpread(sheet, arrival && !arrival.forward ? Infinity : 0);
    } else {
      sheet.scrollLeft = 0;
      strip.heightBefore = sheet.offsetTop;
      if (!strip.line && arrival)
        window.scrollBy({ top: sheet.getBoundingClientRect().top - arrival.top, behavior: 'instant' });
    }
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(restore) : undefined;
    if (sheet.parentElement) observer?.observe(sheet.parentElement);
    observer?.observe(sheet);
    window.addEventListener('scroll', schedule, { passive: true });
    sheet.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', resize);
    document.addEventListener('selectionchange', schedule);
    reader.addEventListener('toggle', schedule, true);
    document.fonts?.addEventListener('loadingdone', resize);
    schedule();
    return () => {
      actions.current = null;
      if (frame !== undefined) cancelAnimationFrame(frame);
      for (const controller of requests.values()) controller.abort();
      observer?.disconnect();
      window.removeEventListener('scroll', schedule);
      sheet.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', resize);
      reader.removeEventListener('toggle', schedule, true);
      document.removeEventListener('selectionchange', schedule);
      document.fonts?.removeEventListener('loadingdone', resize);
    };
  }, [page, source, locale, root, article, current, paged, arrival, strip]);

  useLayoutEffect(update);
  useLayoutEffect(() => {
    const sheet = article.current?.closest<HTMLElement>('[data-slot="chapter-sheet"]');
    if (sheet && strip.line) restoreLine(sheet, strip.line);
  }, [layout, typography, strip, article]);

  return {
    ...strip,
    step: (forward: boolean) => actions.current?.step(forward),
    seek: (percent: number) => actions.current?.seek(percent),
    retry: () => actions.current?.retry(),
    dismiss: () => {
      strip.dismissed = strip.edge?.side;
      strip.edge = undefined;
      strip.pending = undefined;
      redraw();
    },
  };
}
