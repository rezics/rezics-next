import { useLocation, useRouter, type AnyRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react';
import { browserSessionOwner } from '../reader/lifetime';

type Cursor = string | null;
type Window = {
  owner: string;
  href: string;
  cursor: Cursor;
  before: readonly Cursor[];
};
const visits = new WeakMap<AnyRouter, Map<string, Window>>();
const depth = 8;

// A history entry identifies a visit. Keep opaque coordinates only, never results or a portable history.
export function useDiscussionTrail(
  scope: string,
  cursor: string | undefined,
  next: string | null,
  current: () => boolean,
) {
  const router = useRouter({ warn: false });
  const location = useLocation();
  const key = location.state.__TSR_key;
  const session = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const owner = JSON.stringify([session.revision, scope]);
  const entry = key && router ? visits.get(router)?.get(key) : undefined;
  const before =
    entry && entry.owner === owner && entry.href === location.publicHref && entry.cursor === (cursor ?? null)
      ? entry.before
      : [];
  const previous = before.at(-1);
  const forward = next && next !== cursor && !before.includes(next) ? next : null;
  const cancel = useRef<(() => void) | undefined>(undefined);
  const focus = useRef<{ entry: string; link: HTMLAnchorElement } | undefined>(undefined);
  useEffect(() => () => cancel.current?.(), []);

  function record(target: Cursor, path: readonly Cursor[], href: string, link?: HTMLAnchorElement) {
    if (!router || !key || !current() || browserSessionOwner.getSnapshot() !== session) return;
    cancel.current?.();
    focus.current = undefined;
    const stop = router.subscribe('onBeforeNavigate', ({ fromLocation, toLocation }) => {
      stop();
      cancel.current = undefined;
      const targetKey = toLocation.state.__TSR_key;
      if (
        !targetKey ||
        !fromLocation ||
        fromLocation.state.__TSR_key !== key ||
        fromLocation.publicHref !== location.publicHref ||
        toLocation.publicHref !== href ||
        browserSessionOwner.getSnapshot() !== session
      )
        return;
      const windows = visits.get(router) ?? new Map<string, Window>();
      visits.set(router, windows);
      windows.set(targetKey, { owner, href, cursor: target, before: path });
      if (windows.size > depth + 1) windows.delete(windows.keys().next().value!);
      if (link) focus.current = { entry: targetKey, link };
    });
    cancel.current = stop;
  }

  function move(target: Cursor, path: readonly Cursor[]) {
    return (event: MouseEvent<HTMLAnchorElement>) => {
      if (!current() || browserSessionOwner.getSnapshot() !== session) {
        event.preventDefault();
        return;
      }
      if (
        !router || !key || event.defaultPrevented || event.button !== 0 ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
      )
        return;
      const link = event.currentTarget;
      const href = link.getAttribute('href');
      if (!href) return;
      record(target, path, href, link);
    };
  }

  // Only an explicit movement may move focus. Back and Forward retain browser restoration.
  function takeFocus() {
    const pending = focus.current;
    if (!pending || pending.entry !== key) return false;
    focus.current = undefined;
    const active = document.activeElement;
    return active === pending.link || active === document.body || active === document.documentElement;
  }
  return {
    previous,
    next: forward,
    recordJump(target: Cursor, href: string) {
      record(target, [...before, cursor ?? null].slice(-depth), href);
    },
    onPrevious: move(previous ?? null, before.slice(0, -1)),
    onFirst: move(null, []),
    onNext: move(forward, [...before, cursor ?? null].slice(-depth)),
    takeFocus,
  };
}

/** A pagehide retires reader visits irreversibly, even for a document restored from the back-forward cache. */
export function useDiscussionRestoration() {
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    function resume(event: PageTransitionEvent) {
      if (event.persisted) setGeneration((value) => value + 1);
    }
    window.addEventListener('pageshow', resume);
    return () => window.removeEventListener('pageshow', resume);
  }, []);
  return generation;
}
