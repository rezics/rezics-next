import { useRouter, useRouterState } from '@tanstack/react-router';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useLayoutEffect, useReducer, useRef, useSyncExternalStore, type MouseEvent, type RefObject } from 'react';
import { browserObservation } from '../../session';
import { getLocale } from '../../paraglide/runtime.js';
import type { Cursors, Detail, Inventory, Page } from './data';
import {
  directoryOrigin,
  returningPages,
  followManagementLink,
  restoreDirectoryRow,
  type DirectoryRow,
} from './directory-return';
import { ManagementWindow, type Feed, type Movement } from './window';

export type WindowRead<T> = { page: Page<T>; reader: number | null; scope: string };

/** Stamp client work before dispatch; an A/B/A session can never admit the former A's response. */
export async function readManagementWindow<T>(
  client: QueryClient,
  target: string,
  signal: AbortSignal,
  read: (signal: AbortSignal) => Promise<Page<T>>,
): Promise<WindowRead<T>> {
  const observation = browserObservation(client);
  const source = observation.getSnapshot();
  const reader = source.state === 'signed-in' ? source.observation.id : null;
  const scope = `${getLocale()}:${target}`;
  const retired = new AbortController();
  const release =
    source.state === 'signed-in'
      ? observation.subscribe(() => {
          if (observation.getSnapshot() !== source) retired.abort();
        })
      : () => {};
  try {
    return { page: await read(AbortSignal.any([signal, retired.signal])), reader, scope };
  } finally {
    release();
  }
}

export type WindowNavigation = {
  directory?: RefObject<HTMLDivElement | null>;
  follow?: (event: MouseEvent<HTMLElement>, row?: DirectoryRow) => void;
  trail: ManagementWindow['trail'];
  move: (event: MouseEvent<HTMLAnchorElement>, field: Feed, cursor: string | undefined, movement: Movement) => void;
};

export function useRoutedManagementWindow<T extends Inventory | Detail>(
  read: WindowRead<T>,
  cursors: Cursors,
  target: string,
) {
  const router = useRouter();
  return useManagementWindow({
    read,
    cursors,
    target,
    navigate: (search) => {
      void router.navigate({ to: '.', search, resetScroll: false });
    },
    retry: () => {
      void router.invalidate();
    },
  });
}

/** Search navigation retains this owner, unlike the former full-document Next anchors. */
export function useManagementWindow<T extends Inventory | Detail>({
  read,
  cursors,
  target,
  navigate,
  retry,
}: {
  read: WindowRead<T>;
  cursors: Cursors;
  target: string;
  navigate: (cursors: Cursors) => void;
  retry: () => void;
}) {
  const router = useRouter();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const observation = browserObservation(useQueryClient());
  const snapshot = useSyncExternalStore(observation.subscribe, observation.getSnapshot, observation.getServerSnapshot);
  const reader = snapshot.state === 'signed-in' ? snapshot.observation.id : null;
  const scope = `${getLocale()}:${target}`;
  const key = `${scope}:${pathname}:${reader}`;
  const [, render] = useReducer((value: number) => value + 1, 0);
  const directory = useRef<HTMLDivElement>(null);
  const bootstrap = useRef(new WeakSet<object>(read.reader === null ? [read] : []));
  const owner = useRef<{
    key: string;
    pathname: string;
    seen: WeakSet<object>;
    blocked: WeakSet<object>;
    history: ManagementWindow;
    origin: ReturnType<typeof directoryOrigin>;
    initial: WeakSet<object>;
    hydrated: boolean;
    attached: boolean;
    retired: boolean;
    signedOut?: boolean;
    handoff?: { control: HTMLElement; field: Feed; cancel: () => void } | undefined;
  } | null>(null);
  const retire = () => {
    if (!owner.current) return;
    owner.current.retired = true;
    owner.current.history.retire();
    owner.current.handoff?.cancel();
    owner.current.handoff = undefined;
  };
  if (!owner.current || owner.current.key !== key) {
    const hydrated = bootstrap.current.has(read) && (snapshot.state === 'unknown' || snapshot.state === 'signed-in');
    if (reader !== null || snapshot.state === 'signed-out') bootstrap.current = new WeakSet();
    const previous = owner.current;
    const staleAddress =
      previous && previous.pathname !== pathname && (previous.seen.has(read) || previous.blocked.has(read));
    retire();
    const origin = directoryOrigin(router, snapshot);
    owner.current = {
      key,
      pathname,
      seen: new WeakSet(),
      blocked: new WeakSet(staleAddress ? [read] : []),
      history: new ManagementWindow(cursors, target === 'inventory' ? returningPages(origin, cursors) : undefined),
      origin,
      initial: new WeakSet([read]),
      hydrated,
      attached: false,
      retired: false,
    };
  }
  const visit = owner.current;
  const current = () =>
    !visit.retired && observation.getSnapshot() === snapshot && router.state.location.pathname === pathname;
  const accepted =
    current() &&
    !visit.blocked.has(read) &&
    read.scope === scope &&
    ((reader !== null && read.reader === reader) ||
      (visit.hydrated && visit.initial.has(read) && read.reader === null));
  if (accepted) visit.seen.add(read);
  const page: Page<T> = visit.signedOut
    ? { state: 'signed-out' }
    : accepted
      ? read.page
      : { state: snapshot.state === 'signed-out' ? 'signed-out' : 'unavailable' };
  const admitted = (field: Feed) => {
    if (page.state !== 'ready') return false;
    const value = page.value;
    if (field === 'organizationsCursor' && 'organizations' in value) return value.organizations.state === 'ready';
    if (field === 'membersCursor' && 'members' in value) return value.members.state === 'ready';
    return field !== 'operatorsCursor' || value.responsibilities !== null;
  };
  const handoff = (control: HTMLElement, field: Feed) => {
    visit.handoff?.cancel();
    const moved = (event: FocusEvent) => {
      if (event.target !== control) {
        visit.handoff?.cancel();
        visit.handoff = undefined;
      }
    };
    document.addEventListener('focusin', moved);
    visit.handoff = { control, field, cancel: () => document.removeEventListener('focusin', moved) };
  };
  useLayoutEffect(() => {
    if (!current()) return;
    if (accepted && page.state === 'signed-out') {
      visit.signedOut = true;
      retire();
      render();
    }
    if (accepted && target === 'inventory' && visit.origin) {
      const value: Inventory | Detail | null = page.state === 'ready' ? page.value : null;
      const inventory = value && 'viewer' in value ? value : null;
      restoreDirectoryRow(snapshot, visit.origin, inventory, directory.current);
      visit.origin = undefined;
    }
    if (accepted && page.state === 'ready') {
      visit.history.admit(cursors, admitted);
      const focus = visit.handoff;
      if (focus && admitted(focus.field)) {
        const region = document.querySelector<HTMLElement>(`[data-management-feed="${focus.field}"]`);
        const owns = document.activeElement === focus.control || document.activeElement === document.body;
        focus.cancel();
        visit.handoff = undefined;
        if (owns && region) {
          region.focus({ preventScroll: true });
          // The new page can move the finder into the shell during layout.
          region.ownerDocument.defaultView?.requestAnimationFrame(() => {
            if (current() && document.activeElement === region) region.scrollIntoView?.({ block: 'start' });
          });
        }
      }
      render();
    }
  }, [read, cursors, visit, accepted]);
  useLayoutEffect(() => {
    visit.attached = true;
    const release = observation.subscribe(() => {
      if (observation.getSnapshot() !== snapshot) {
        visit.retired = true;
        visit.history.retire();
        visit.handoff?.cancel();
        visit.handoff = undefined;
      }
    });
    return () => {
      release();
      visit.attached = false;
      queueMicrotask(() => {
        if (visit.attached) return;
        visit.retired = true;
        visit.history.retire();
        visit.handoff?.cancel();
        visit.handoff = undefined;
      });
    };
  }, [visit]);
  const navigation: WindowNavigation = {
    directory,
    follow: (event, row) => {
      if (!visit.attached || !current()) {
        event.preventDefault();
        return;
      }
      followManagementLink(
        router,
        snapshot,
        event,
        visit.origin,
        {
          organizationsCursor: visit.history.trail('organizationsCursor').page,
          operatorsCursor: visit.history.trail('operatorsCursor').page,
        },
        row,
      );
    },
    trail: (field) => (admitted(field) ? visit.history.trail(field) : { page: null, prior: [] }),
    move: (event, field, cursor, movement) => {
      if (!visit.attached || !current()) {
        event.preventDefault();
        return;
      }
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (event.detail > 0 || document.activeElement === event.currentTarget) handoff(event.currentTarget, field);
      else {
        visit.handoff?.cancel();
        visit.handoff = undefined;
      }
      navigate(visit.history.request(field, cursor, movement, cursors));
    },
  };
  return {
    page,
    viewerId: accepted && snapshot.state === 'signed-in' ? snapshot.observation.subject : undefined,
    navigation,
    retry: (event?: MouseEvent<HTMLElement>) => {
      if (!visit.attached || !current()) return;
      const field = visit.history.pendingField();
      if (field && event?.detail === 0 && document.activeElement === event.currentTarget)
        handoff(event.currentTarget, field);
      retry();
    },
  };
}
