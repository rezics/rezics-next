import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { GamebookSession, Reading } from './session';
import { precedingStep } from './reading-window';

type Anchor = { id: string | null; index: number; offset: number };
type Entry = Anchor & { visit: string };

function entries(store: Storage, key: string): Entry[] {
  try {
    const data: unknown = JSON.parse(store.getItem(key) ?? '[]');
    return Array.isArray(data)
      ? data
          .slice(0, 24)
          .filter(
            (row) =>
              row &&
              typeof row.visit === 'string' &&
              (row.id === null || typeof row.id === 'string') &&
              Number.isInteger(row.index) &&
              row.index >= 0 &&
              Number.isFinite(row.offset) &&
              row.offset >= 0 &&
              row.offset <= 1,
          )
      : [];
  } catch {
    return [];
  }
}

function write(store: Storage, key: string, visit: string, anchor: Anchor) {
  try {
    const others = entries(store, key)
      .filter((row) => row.visit !== visit)
      .slice(0, 23);
    store.setItem(key, JSON.stringify([{ visit, ...anchor }, ...others]));
  } catch {
    // A disabled or full device store never blocks a choice.
  }
}

const readingLine = () => Math.max(68, Math.min(112, Math.round(window.innerHeight * 0.12)));
function measure(blocks: HTMLElement[]): Anchor | undefined {
  const line = readingLine();
  for (const [index, block] of blocks.entries()) {
    const { top, bottom, height } = block.getBoundingClientRect();
    if (!height || bottom <= line) continue;
    if (top > line + 36) return;
    return { id: block.dataset.blockId ?? null, index, offset: Math.max(0, (line - top) / height) };
  }
}

export function findAnchor(blocks: HTMLElement[], anchor: Anchor) {
  // Never fall back to a numeric index when a translation removed the actual block.
  return anchor.id === null ? blocks[anchor.index] : blocks.find((block) => block.dataset.blockId === anchor.id);
}

function restore(blocks: HTMLElement[], anchor: Anchor) {
  const block = findAnchor(blocks, anchor);
  if (!block) return;
  const { top, height } = block.getBoundingClientRect();
  window.scrollBy({ top: top + height * anchor.offset - readingLine(), behavior: 'instant' });
  return block;
}

function announce(target: HTMLElement) {
  // Chromium exposes a focusable paragraph to Orca as both its name and its text. Focus a
  // temporary named region instead, so a single sentence is spoken and the prose remains plain.
  const body =
    target.tagName === 'P' ? target.closest<HTMLElement>('.post-reading-body, [data-slot="choice-reply"]') : null;
  if (body) {
    const segmenter = new Intl.Segmenter(body.lang || undefined, { granularity: 'sentence' });
    const sentence = segmenter.segment(target.innerText).containing(0)?.segment.trim();
    if (sentence) {
      body.tabIndex = -1;
      body.setAttribute('role', 'region');
      body.setAttribute('aria-label', sentence);
      body.addEventListener(
        'blur',
        () => {
          body.removeAttribute('role');
          body.removeAttribute('aria-label');
          body.removeAttribute('tabindex');
        },
        { once: true },
      );
      body.focus({ preventScroll: true });
      return;
    }
  }
  if (target.tabIndex < 0) target.tabIndex = -1;
  target.focus({ preventScroll: true });
}

type Props = {
  session: GamebookSession;
  reading: Reading;
  display: object;
  active: RefObject<HTMLDivElement | null>;
  heading: RefObject<HTMLHeadingElement | null>;
  end: number;
  ready: boolean;
};

/** A device-local block position has no authority over the recorded story cursor. Only the
 * active passage tracks scrolling. Browsing a previous page cannot change the restore point. */
export function useReadingPosition({ session, reading, display, active, heading, end, ready }: Props) {
  const previous = useRef<
    | { visit: string; end: number; anchor?: Anchor | undefined; offerId: string | undefined; waitingForReply: boolean }
    | undefined
  >(undefined);
  const { chapter, timeline, step } = reading;
  const visit = JSON.stringify([timeline.page.generation, step, chapter.occurrenceId, chapter.language]);
  const key = session.anchorKey;
  const trial = session.source.trial;
  const offerId = session.source.offer?.id;
  const waitingForReply = !!reading.replyUnavailable;
  const inline = precedingStep(reading) !== undefined;
  useLayoutEffect(() => {
    const root = active.current;
    if (!ready || !root) return;
    let store: Storage | undefined;
    try {
      if (key && trial !== 'page') store = trial === 'tab' ? window.sessionStorage : window.localStorage;
    } catch {
      // The current page can still keep its place while storage is unavailable.
    }
    const current = end === step;
    const blocks = Array.from(root.querySelectorAll<HTMLElement>('.post-reading-document > *'));
    const first =
      blocks[0] ??
      root.querySelector<HTMLElement>('h2, legend') ??
      root.querySelector<HTMLElement>('p, button') ??
      root;
    const last = previous.current;
    const changed = last?.visit !== visit || last.end !== end;
    const position = {
      visit,
      end,
      offerId,
      waitingForReply,
      anchor: !changed
        ? last?.anchor
        : store && key && current && (!last || step > 0 || last.visit === visit)
          ? entries(store, key).find((item) => item.visit === visit)
          : undefined,
    };
    previous.current = position;
    const appearance = root
      .closest('.book-reading-display')
      ?.parentElement?.querySelector<HTMLDetailsElement>('[data-slot="book-display-settings"]');
    const presentingTrial = !!offerId && offerId !== last?.offerId;
    const restored = !presentingTrial && !appearance?.open && position.anchor && restore(blocks, position.anchor);
    if (!changed && last?.waitingForReply && !waitingForReply && document.activeElement === document.body) {
      // Reloading can remove the focused button. Stay with the restored response,
      // or the start of the passage when that response has been withdrawn.
      const reply = root.querySelector<HTMLElement>('[data-slot="choice-reply"] p') ?? first;
      announce(reply);
      reply.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    } else if (changed && !presentingTrial) {
      if (restored) announce(restored);
      else if (inline || !current || last?.visit === visit || position.anchor) {
        // The new paragraph itself is the one announcement, with no duplicate live region.
        announce(first);
        const { top } = first.getBoundingClientRect();
        if (top < readingLine() || top > window.innerHeight - 144 || !current) {
          window.scrollBy({ top: top - Math.max(readingLine(), window.innerHeight * 0.24), behavior: 'instant' });
        }
      } else if ((last || step > 0) && heading.current) {
        announce(heading.current);
        heading.current.scrollIntoView({ block: 'start', behavior: 'instant' });
      }
    }
    if (!current || !blocks.length) return;
    let frame = 0;
    let timer: number | undefined;
    let restoredTop = restored ? window.scrollY : undefined;
    const resize = () => {
      if (position.anchor && !appearance?.open) {
        restore(blocks, position.anchor);
        restoredTop = window.scrollY;
      }
    };
    // The shell may finish resizing after the first layout. Follow that shift only until
    // the reader has moved. Never pull them back when they scroll up to inspect an answer.
    const observer: ResizeObserver | undefined =
      typeof ResizeObserver !== 'undefined' && restored
        ? new ResizeObserver(() => {
            if (restoredTop === window.scrollY) resize();
            else observer?.disconnect();
          })
        : undefined;
    observer?.observe(document.body);
    const closeAppearance = () => {
      if (!appearance?.open && position.anchor) {
        const back = restore(blocks, position.anchor);
        if (back) announce(back);
      }
    };
    const flush = () => {
      window.clearTimeout(timer);
      if (store && key && position.anchor) write(store, key, visit, position.anchor);
    };
    const capture = () => {
      frame = 0;
      const anchor = measure(blocks);
      if (!anchor) return;
      position.anchor = anchor;
      window.clearTimeout(timer);
      timer = window.setTimeout(flush, 300);
    };
    const scroll = () => {
      if (window.scrollY === restoredTop || appearance?.open) return;
      restoredTop = undefined;
      observer?.disconnect();
      if (!frame) frame = window.requestAnimationFrame(capture);
    };
    appearance?.addEventListener('toggle', closeAppearance);
    window.addEventListener('scroll', scroll, { passive: true });
    window.addEventListener('resize', resize);
    window.addEventListener('pagehide', flush);
    return () => {
      observer?.disconnect();
      appearance?.removeEventListener('toggle', closeAppearance);
      window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', scroll);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [key, trial, offerId, visit, end, ready, step, display, active, heading, inline, waitingForReply]);
}
