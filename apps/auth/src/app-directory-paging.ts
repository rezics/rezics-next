import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { DirectoryFailure, DirectoryPage, DirectorySource } from './app-directory';

type Position = { number: number; cursors: (string | null)[] };
const first: Position = { number: 1, cursors: [null] };

type View = {
  current: (DirectoryPage & Position) | null;
  failure: { reason: DirectoryFailure; target: Position } | null;
  pending: boolean;
};
const initial: View = { current: null, failure: null, pending: true };

export function useDirectory(source: DirectorySource, appId: string | null) {
  const [view, setView] = useState<View>(initial);
  const position = useRef(first);
  const active = useRef<AbortController | null>(null);
  const focus = useRef<HTMLHeadingElement>(null);
  const initiator = useRef<Element | null>(null);

  const load = useCallback(
    async (target: Position, manual = true) => {
      if (active.current) return;
      const controller = new AbortController();
      active.current = controller;
      initiator.current = manual ? document.activeElement : null;
      setView((old) => (appId ? initial : { ...old, pending: true }));
      const request = appId === null ? { after: target.cursors.at(-1) ?? null } : { appId };
      const result = await source(request, controller.signal).catch(() => 'unavailable' as const);
      if (active.current !== controller) return;
      active.current = null;
      if (typeof result === 'string') {
        setView((old) => ({
          current: result === 'withdrawn' ? null : old.current,
          failure: { reason: result, target },
          pending: false,
        }));
        return;
      }
      // Commit history only with the corresponding rows. Retry always targets the failed read.
      position.current = target;
      setView({ current: { ...target, ...result }, failure: null, pending: false });
    },
    [source, appId],
  );

  useLayoutEffect(() => {
    if (view.pending) return;
    if (
      initiator.current &&
      (initiator.current === document.activeElement || document.activeElement === document.body)
    ) {
      focus.current?.focus();
      focus.current?.scrollIntoView?.({ block: 'start' });
    }
    initiator.current = null;
  }, [view]);

  useLayoutEffect(() => {
    function retire() {
      active.current?.abort();
      active.current = null;
    }
    function hide() {
      retire();
      flushSync(() => setView(initial));
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) void load(position.current, false);
    }
    void load(position.current, false);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restore);
    return () => {
      retire();
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
    };
  }, [load]);

  const { current, failure } = view;
  return {
    ...view,
    focus,
    retry: () => failure && void load(failure.target),
    start: () => void load(first),
    previous:
      current && current.cursors.length > 1
        ? () => void load({ number: current.number - 1, cursors: current.cursors.slice(0, -1) })
        : null,
    next: current?.next
      ? () => void load({ number: current.number + 1, cursors: [...current.cursors.slice(-31), current.next] })
      : null,
  };
}
