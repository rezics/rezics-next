import { useLocation, useRouter, type AnyRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react';
import { browserSessionOwner } from '../reader/lifetime';

type Cursor = string | null;
type Window = {
  owner: string;
  href: string;
  cursor: Cursor;
  before: readonly Cursor[];
  number: number | undefined;
};
const visits = new WeakMap<AnyRouter, Map<string, Window>>();
const depth = 8;

// The ordinary breadcrumb is a portable link. For a direct same-tab row visit, popping the
// exact board entry also recovers its cursor trail, viewport and opener through shell history.
const openings = new WeakMap<AnyRouter, { entry: string; href: string; revision: number }>();

function plainClick(event: MouseEvent) {
  return !(event.defaultPrevented || event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey);
}

export function useDiscussionOpening(returnHref: string, visitHref = returnHref) {
  const router = useRouter();
  const cancel = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => cancel.current?.(), []);
  function remember(href: string, rowId: string) {
    const from = router.state.location;
    if (!from.state.__TSR_key || from.publicHref.split('#')[0] !== visitHref) return;
    const target = `${returnHref}#${rowId}`;
    const revision = browserSessionOwner.getSnapshot().revision;
    cancel.current?.();
    const stop = router.subscribe('onBeforeNavigate', ({ fromLocation, toLocation }) => {
      stop();
      cancel.current = undefined;
      const entry = toLocation.state.__TSR_key;
      if (
        entry &&
        fromLocation?.state.__TSR_key === from.state.__TSR_key &&
        toLocation.state.__TSR_index === from.state.__TSR_index + 1 &&
        toLocation.publicHref === href
      ) {
        openings.set(router, { entry, href: target, revision });
      }
    });
    cancel.current = stop;
  }
  return {
    onClick(event: MouseEvent<HTMLLIElement>) {
      if (!plainClick(event) || !(event.target instanceof Element)) return;
      const href = event.target.closest('a[data-content-item-link], a[data-discussion-activity]')?.getAttribute('href');
      if (href) remember(href, event.currentTarget.id);
    },
    onUnread(href: string, trigger: HTMLElement) {
      const rowId = trigger.closest('li')?.id;
      if (rowId) remember(href, rowId);
    },
  };
}

export function returnToDiscussionBoard(router: AnyRouter, event: MouseEvent<HTMLAnchorElement>) {
  if (!plainClick(event)) return;
  const opening = openings.get(router);
  if (
    opening &&
    router.history.location.state.__TSR_key === opening.entry &&
    opening.revision === browserSessionOwner.getSnapshot().revision &&
    opening.href === event.currentTarget.getAttribute('href')
  ) {
    event.preventDefault();
    router.history.back();
  }
}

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
  const visit =
    entry && entry.owner === owner && entry.href === location.publicHref && entry.cursor === (cursor ?? null)
      ? entry
      : undefined;
  const before = visit?.before ?? [];
  const number = cursor ? visit?.number : 1;
  const previous = before.at(-1);
  const forward = next && next !== cursor && !before.includes(next) ? next : null;
  const cancel = useRef<(() => void) | undefined>(undefined);
  const focus = useRef<{ entry: string; link: HTMLElement } | undefined>(undefined);
  useEffect(() => () => cancel.current?.(), []);

  function record(target: Cursor, path: readonly Cursor[], href: string, link?: HTMLElement, position?: number) {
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
      windows.set(targetKey, { owner, href, cursor: target, before: path, number: position });
      if (windows.size > depth + 1) windows.delete(windows.keys().next().value!);
      if (link) focus.current = { entry: targetKey, link };
    });
    cancel.current = stop;
  }

  function move(target: Cursor, path: readonly Cursor[], position?: number) {
    return (event: MouseEvent<HTMLAnchorElement>) => {
      if (!current() || browserSessionOwner.getSnapshot() !== session) {
        event.preventDefault();
        return;
      }
      if (!router || !key || !plainClick(event)) return;
      const link = event.currentTarget;
      const href = link.getAttribute('href');
      if (!href) return;
      record(target, path, href, link, position);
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
    number,
    before,
    choose(target: Cursor, href: string, control: HTMLButtonElement) {
      const index = before.indexOf(target);
      if (!router || !key || !number || index < 0 || !current() || browserSessionOwner.getSnapshot() !== session)
        return;
      record(target, before.slice(0, index), href, control, number - before.length + index);
      void router.navigate({ href });
    },
    previous,
    next: forward,
    recordJump(target: Cursor, href: string) {
      record(target, [...before, cursor ?? null].slice(-depth), href);
    },
    onPrevious: move(previous ?? null, before.slice(0, -1), number && number - 1),
    onFirst: move(null, [], 1),
    onNext: move(forward, [...before, cursor ?? null].slice(-depth), number && number + 1),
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
