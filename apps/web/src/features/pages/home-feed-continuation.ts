import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { FeedItem } from './home-feed-read';

const key = 'rezics:home-auto-load';
let tabChoice: boolean | undefined;

/** A single device preference shared by Home and Following. It carries no feed or reader data. */
export function useHomeAutoLoad() {
  const [enabled, setEnabled] = useState(true);
  useEffect(() => {
    const read = () => {
      try {
        setEnabled(tabChoice ?? window.localStorage.getItem(key) !== 'off');
      } catch {
        setEnabled(tabChoice ?? true);
      }
    };
    read();
    window.addEventListener('storage', read);
    return () => window.removeEventListener('storage', read);
  }, []);
  return {
    enabled,
    change(value: boolean) {
      setEnabled(value);
      try {
        if (value) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, 'off');
        tabChoice = undefined;
      } catch {
        tabChoice = value;
      }
    },
  };
}

export type ContinueFeed = (cursor: string, beforeAutomaticCommit?: () => boolean) => void;

export function useHomeContinuation({
  region,
  edge,
  enabled,
  next,
  onNext,
  retiring,
}: {
  region: RefObject<HTMLElement | null>;
  edge: RefObject<HTMLButtonElement | null>;
  enabled: boolean;
  next: string | null | undefined;
  onNext: ContinueFeed | undefined;
  retiring: readonly FeedItem[] | undefined;
}) {
  const anchor = useRef<{ row: HTMLElement; top: number } | null>(null);
  useLayoutEffect(() => {
    const saved = anchor.current;
    anchor.current = null;
    if (!saved?.row.isConnected) return;
    // Compensate only for the displacement left by the browser's own scroll anchoring.
    const delta = saved.row.getBoundingClientRect().top - saved.top;
    if (Math.abs(delta) >= 0.5) window.scrollBy({ top: delta, behavior: 'instant' });
  });
  const nearEnd = useEffectEvent((signal: AbortSignal) => {
    const control = edge.current;
    const list = region.current;
    if (!enabled || !control || !list || !next || !onNext || control.getAttribute('aria-disabled') === 'true') return;
    const doc = control.ownerDocument;
    const height = doc.documentElement.clientHeight;
    if (control.getBoundingClientRect().top > height + Math.min(720, height * 0.8)) return;
    const canAdvance = (commit: boolean) => {
      if (
        signal.aborted ||
        doc.hidden ||
        !control.isConnected ||
        control.closest('[inert]') ||
        doc.activeElement === control ||
        doc.activeElement?.closest(
          'footer, [role="dialog"], [role="menu"], input, textarea, [contenteditable="true"]',
        ) ||
        doc.getSelection()?.isCollapsed === false ||
        list.querySelector('[data-feed-id] [aria-expanded="true"], [data-feed-id] [aria-busy="true"]')
      )
        return false;
      if (!retiring?.length) return true;
      const ids = new Set(retiring.map((item) => item.id));
      for (const row of list.querySelectorAll<HTMLElement>('[data-feed-id]')) {
        const rect = row.getBoundingClientRect();
        if (ids.has(row.dataset.feedId!)) {
          if (rect.bottom > 0 || row.contains(doc.activeElement)) return false;
        } else if (rect.bottom > 0 && rect.top < height) {
          if (commit) anchor.current = { row, top: rect.top };
          return true;
        }
      }
      return false;
    };
    // A reader may have scrolled back, paused or begun interacting while the request was in flight.
    if (canAdvance(false)) onNext(next, () => canAdvance(true));
  });
  useEffect(() => {
    if (!enabled || !next) return;
    const controller = new AbortController();
    let last = window.scrollY;
    const scroll = () => {
      const down = window.scrollY > last;
      last = window.scrollY;
      if (down) nearEnd(controller.signal);
    };
    window.addEventListener('scroll', scroll, { passive: true });
    return () => {
      controller.abort();
      window.removeEventListener('scroll', scroll);
    };
  }, [enabled, next]);
}
