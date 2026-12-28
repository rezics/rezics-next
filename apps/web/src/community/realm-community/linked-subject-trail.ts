import type { LinkedDiscussionPage } from './linked-subject-address';
import type { QueryClient } from '@tanstack/react-query';
import type { AnyRouter } from '@tanstack/react-router';
import { useLayoutEffect, useReducer, useRef, useSyncExternalStore, type MouseEvent } from 'react';
import { operationIsAdmitted, publicDiscussionExposureKey, publicDiscussionOpen } from '../../kernel/exposure';
import { viewerExposureQuery, type ViewerExposure } from '../../kernel/viewer-exposure';
import { browserObservation, type BrowserReader, type BrowserObservationSnapshot } from '../../reader/lifetime/index';
import {
  classificationHref,
  managedAddress,
  managedHref,
  sharedManagedHref,
  type ManagedFilters,
} from './managed-address';
import { linkedSubjectAddress, type LinkedSubjectAddress } from './linked-subject-address';

const depth = 8;
export type SubjectView = { order: 'original' | 'title'; query: string };
type Trail = { directory?: string; view?: SubjectView; windows: readonly string[]; results: readonly string[] };
type DirectoryRead = 'realm.discussion_subjects' | 'realm.discussion_classifications';
type Entry = { href: string; trail: Trail; operation: DirectoryRead };
type History = {
  router: AnyRouter;
  reader: BrowserObservationSnapshot;
  owner: string;
  entries: Map<string, Entry>;
  subscribe: (listener: () => void) => () => void;
  clear: () => void;
};
const histories = new WeakMap<QueryClient, History>();
const idle = () => () => {};
const empty = () => undefined;

export function hasSubjectAccess(
  client: QueryClient,
  reader: BrowserReader,
  operation: DirectoryRead | 'realm.discussion_search' | 'realm.discussion_links',
) {
  const exposure = client.getQueryState<ViewerExposure>(viewerExposureQuery(reader).queryKey);
  return (
    exposure?.status === 'success' &&
    !exposure.isInvalidated &&
    exposure.data?.subject === reader.subject &&
    exposure.data.state !== 'denied' &&
    exposure.data.state !== 'unavailable' &&
    operationIsAdmitted(operation, exposure.data.admitted)
  );
}

// A Realm remount can temporarily remove the exposure query. An observed refusal retires the entire trail.
function start(
  client: QueryClient,
  router: AnyRouter,
  reader: BrowserObservationSnapshot,
  owner: string,
  publicRead: boolean,
) {
  histories.get(client)?.clear();
  const readers = browserObservation(client);
  const account = reader.state === 'signed-in' ? reader.observation : undefined;
  const exposure = account && viewerExposureQuery(account).queryKey;
  const listeners = new Set<() => void>();
  const retire = readers.subscribeRetirement(clear);
  const stop = client.getQueryCache().subscribe(({ type, query }) => {
    if (type !== 'updated' && type !== 'removed') return;
    const matches = (key: readonly unknown[]) =>
      key.length === query.queryKey.length && key.every((part, index) => part === query.queryKey[index]);
    if (!(exposure && matches(exposure)) && !(publicRead && matches(publicDiscussionExposureKey))) return;
    if (type === 'removed') {
      if (query.getObserversCount()) clear();
      return;
    }
    if (query.state.status === 'pending') return;
    if (
      query.state.isInvalidated ||
      query.state.status === 'error' ||
      (query.state.fetchStatus === 'idle' && !stillAdmitted())
    )
      clear();
  });
  function stillAdmitted() {
    if (publicRead) return publicDiscussionOpen(client);
    if (!account) return false;
    // Back can return to either directory. Check each operation represented in this trail.
    const operations = new Set(Array.from(history.entries.values(), (entry) => entry.operation));
    for (const operation of operations) if (!hasSubjectAccess(client, account, operation)) return false;
    return true;
  }
  function clear() {
    retire();
    stop();
    if (histories.get(client) === history) histories.delete(client);
    for (const notify of listeners) readers.publish(notify);
    listeners.clear();
  }
  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }
  const history: History = { router, reader, owner, entries: new Map(), subscribe, clear };
  histories.set(client, history);
  return history;
}

function storeEntry(history: History, key: string, href: string, trail: Trail, operation: DirectoryRead) {
  history.entries.set(key, { href, trail, operation });
  if (history.entries.size > depth + 1) history.entries.delete(history.entries.keys().next().value!);
}

function move(before: readonly string[], cursor: string | undefined, target: string | undefined, next: string | null) {
  // First already covers the null operand, including on the second page.
  if (!target || !cursor) return [];
  if (target === cursor) return before;
  if (target === before.at(-1)) return before.slice(0, -1);
  if (target !== next || before.includes(target)) return [];
  return [...before, cursor].slice(-depth);
}

export function useSubjectTrail(options: {
  client: QueryClient;
  router: AnyRouter;
  reader: BrowserObservationSnapshot;
  publicRead: boolean;
  owner: string;
  path: string;
  address: LinkedSubjectAddress;
  page: LinkedDiscussionPage | null;
  fieldDirectory?: boolean;
  managed?: { query: ManagedFilters; nextCursor: string | null } | undefined;
  retired: boolean;
  current: () => boolean;
  visit: (event: MouseEvent<HTMLElement>) => void;
}) {
  const { client, router, reader, publicRead, owner, path, address, page, managed, retired, current, visit } = options;
  const operation =
    managed || options.fieldDirectory ? 'realm.discussion_classifications' : 'realm.discussion_subjects';
  const location = router.state.location;
  const key = location.state.__TSR_key;
  const cancellation = useRef<(() => void) | undefined>(undefined);
  const saved = useSyncExternalStore(histories.get(client)?.subscribe ?? idle, () => histories.get(client), empty);
  const history =
    saved && saved.reader === reader && saved.router === router && saved.owner === owner ? saved : undefined;
  const entry = key ? history?.entries.get(key) : undefined;
  const trail = entry && entry.href === location.publicHref ? entry.trail : undefined;

  useLayoutEffect(() => () => cancellation.current?.(), []);
  useLayoutEffect(() => {
    if (retired && history && router.latestLocation.state.__TSR_key === key) history.clear();
  }, [retired, history, router, key]);

  const [, refresh] = useReducer((value: number) => value + 1, 0);
  function remember(update: { view: SubjectView } | { directory: string }) {
    if (!key || !current() || ('view' in update ? !page?.selection : !page && !options.fieldDirectory)) return;
    const active = histories.get(client);
    const store =
      active?.owner === owner && active.reader === reader && active.router === router
        ? active
        : start(client, router, reader, owner, publicRead);
    storeEntry(store, key, location.publicHref, { windows: [], results: [], ...trail, ...update }, operation);
    refresh();
  }

  function follow(event: MouseEvent<HTMLElement>) {
    cancellation.current?.();
    if (trail && histories.get(client) !== history) return event.preventDefault();
    const link = event.target instanceof Element ? event.target.closest('a[data-discovery-focus]') : null;
    const href = link?.getAttribute('href');
    if (!href || (!page && !managed) || !key || event.defaultPrevented || !current()) return visit(event);
    const params = new URL(href, 'https://rezics.invalid').searchParams;
    const target = linkedSubjectAddress(params);
    let windows: readonly string[] = [];
    let results: readonly string[] = [];
    let view: SubjectView | undefined;
    let directory: string | undefined;
    if (managed) {
      const next = managedAddress(params);
      if (
        !next ||
        href !== managedHref(path, next) ||
        sharedManagedHref(path, next) !== sharedManagedHref(path, managed.query)
      )
        return visit(event);
      results = move(trail?.results ?? [], managed.query.cursor, next.cursor, managed.nextCursor);
    } else if (page) {
      if (target.expired || target.subjectType !== address.subjectType || href !== classificationHref(path, target))
        return visit(event);
      windows = move(trail?.windows ?? [], address.directoryCursor, target.directoryCursor, page.nextDirectoryCursor);
      results =
        address.subjectId && address.subjectId === target.subjectId
          ? move(trail?.results ?? [], address.threadCursor, target.threadCursor, page.nextThreadCursor)
          : [];
      view = address.subjectId && address.subjectId === target.subjectId ? trail?.view : undefined;
      // Carry a local filter back to its matching directory row. A global suggestion can be absent here.
      const sameDirectory = address.directoryCursor === target.directoryCursor;
      const localSelection = !address.subjectId && link?.hasAttribute('data-discovery-heading');
      directory =
        sameDirectory && (!target.subjectId || target.subjectId === address.subjectId || localSelection)
          ? trail?.directory
          : undefined;
    }
    if (!windows.length && !results.length && !view && !directory) return visit(event);

    // Transfer operands only to the exact new entry. A direct visit to its URL has no predecessor.
    const stop = router.subscribe('onBeforeNavigate', ({ fromLocation, toLocation }) => {
      dispose();
      const destination = toLocation.state.__TSR_key;
      const observed = browserObservation(client).getSnapshot();
      if (
        !destination ||
        destination === key ||
        histories.get(client) !== saved ||
        observed !== reader ||
        !(publicRead
          ? publicDiscussionOpen(client)
          : reader.state === 'signed-in' && hasSubjectAccess(client, reader.observation, operation)) ||
        !fromLocation ||
        fromLocation.state.__TSR_key !== key ||
        fromLocation.publicHref !== location.publicHref ||
        toLocation.publicHref !== href
      )
        return;
      const active = history ?? start(client, router, reader, owner, publicRead);
      const next: Trail = { windows, results };
      if (directory) next.directory = directory;
      if (view) next.view = address.threadCursor === target.threadCursor ? view : { ...view, query: '' };
      storeEntry(active, destination, href, next, operation);
    });
    function dispose() {
      stop();
      cancellation.current = undefined;
    }
    cancellation.current = dispose;
    visit(event);
    // Discovery navigation leaves non-current history entries to the browser.
    if (!event.defaultPrevented) dispose();
  }

  return {
    view: trail?.view,
    remember: (view: SubjectView) => remember({ view }),
    directory: trail?.directory ?? '',
    rememberDirectory: (directory: string) => remember({ directory }),
    previousDirectory: page ? trail?.windows.at(-1) : undefined,
    previousResults: managed || (page && address.subjectId) ? trail?.results.at(-1) : undefined,
    follow,
  };
}
