import { useSparseNavigation, type SparseTurn } from '../../search/use-sparse-navigation';
import { useDiscoveryNavigation } from './discovery-navigation';
import type { PageActivation } from '../../search/visited-page-navigation';
import { startTrail, advanceTrail, type PageTrail, type PageMove } from '../../search/visited-pages';
import type { LinkedDiscussionPage } from './linked-subject-address';
import type { QueryClient } from '@tanstack/react-query';
import type { AnyRouter } from '@tanstack/react-router';
import { useLayoutEffect, useMemo, useReducer, useRef, useSyncExternalStore, type MouseEvent } from 'react';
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
type Pane = 'directory' | 'results';
type Trail = {
  pane?: Pane;
  hold?: boolean;
  automatic?: SparseTurn;
  directory?: string;
  view?: SubjectView;
  windows?: PageTrail | undefined;
  results?: PageTrail | undefined;
};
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

function move(
  before: PageTrail | undefined,
  cursor: string | undefined,
  target: string | undefined,
  next: string | null,
) {
  if (!target) return;
  if (target === cursor) return before;
  const trail = before ?? startTrail(cursor);
  if (trail.prior.includes(target)) return advanceTrail(trail, cursor, target, 'previous');
  if (target === next) return advanceTrail(trail, cursor, target, 'next', depth);
}

export type SubjectPaging = {
  trail: PageTrail | undefined;
  offered: string | null;
  onMove: (activation: PageActivation, target: string | undefined, movement: PageMove) => void | false;
};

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
  managed?: { query: ManagedFilters; nextCursor: string | null; empty?: boolean; start?: PageTrail } | undefined;
  retired: boolean;
  current: () => boolean;
  settled: boolean;
  navigationCurrent?: () => boolean;
}) {
  const { client, router, reader, publicRead, owner, path, address, page, managed, retired, current } = options;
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
    storeEntry(store, key, location.publicHref, { ...trail, ...update }, operation);
    refresh();
  }

  // Only the list the reader opened may progress. In particular, a sparse directory beside
  // a selected subject cannot move that subject's timeline or choose another subject.
  const resultTrail = trail?.results ?? managed?.start;
  const pane: Pane = managed ? 'results' : (trail?.pane ?? (address.subjectId ? 'results' : 'directory'));
  const directory = pane === 'directory';
  const cursor = directory ? address.directoryCursor : (managed?.query.cursor ?? address.threadCursor);
  const next = directory ? page?.nextDirectoryCursor : (managed?.nextCursor ?? page?.nextThreadCursor);
  const emptyPage = managed
    ? managed.empty
    : page && (directory ? !(address.subjectType ? page.subjects : page.types).length : !page.discussions.length);
  const local = useMemo<SparseTurn>(() => ({}), [owner, key]);
  const automatic = trail?.automatic ?? local;
  const { pending, cycle } = useSparseNavigation({
    turn: automatic,
    cursor: cursor ?? null,
    next: key && emptyPage && !trail?.hold ? next : null,
    prior: (directory ? trail?.windows : resultTrail)?.prior,
    replace: (target) => {
      const href = managed
        ? managedHref(path, { ...managed.query, cursor: target })
        : classificationHref(
            path,
            directory ? { ...address, directoryCursor: target } : { ...address, threadCursor: target },
          );
      cancellation.current?.();
      if (stage(href, false, { pane, automatic })) void navigation.follow(href);
    },
  });
  const navigation = useDiscoveryNavigation(
    owner,
    options.navigationCurrent ?? current,
    options.settled && !pending,
    'classification',
  );

  function stage(href: string, localSelection: boolean, movement?: Pick<Trail, 'pane' | 'hold' | 'automatic'>) {
    if ((!page && !managed) || !key || !current()) return;
    const params = new URL(href, 'https://rezics.invalid').searchParams;
    const target = linkedSubjectAddress(params);
    let windows: PageTrail | undefined;
    let results: PageTrail | undefined;
    let view: SubjectView | undefined;
    let directory: string | undefined;
    if (managed) {
      const next = managedAddress(params);
      if (
        !next ||
        href !== managedHref(path, next) ||
        sharedManagedHref(path, next) !== sharedManagedHref(path, managed.query)
      )
        return;
      results = move(resultTrail, managed.query.cursor, next.cursor, managed.nextCursor);
    } else if (page) {
      if (target.expired || target.subjectType !== address.subjectType || href !== classificationHref(path, target))
        return;
      windows = move(trail?.windows, address.directoryCursor, target.directoryCursor, page.nextDirectoryCursor);
      results =
        address.subjectId && address.subjectId === target.subjectId
          ? move(trail?.results, address.threadCursor, target.threadCursor, page.nextThreadCursor)
          : undefined;
      view = address.subjectId && address.subjectId === target.subjectId ? trail?.view : undefined;
      // Carry a local filter back to its matching directory row. A global suggestion can be absent here.
      const sameDirectory = address.directoryCursor === target.directoryCursor;
      directory =
        sameDirectory && (!target.subjectId || target.subjectId === address.subjectId || localSelection)
          ? trail?.directory
          : undefined;
    }
    if (movement?.automatic) {
      // An empty intermediate address replaces the current slot. It is never a previous page.
      if (movement.pane === 'directory') windows = trail?.windows ?? startTrail(address.directoryCursor);
      else results = trail?.results ?? startTrail(cursor);
    }
    if (!movement && !windows && !results && !view && !directory) return;

    // Transfer operands only to the exact new entry. A direct visit to its URL has no predecessor.
    const stop = router.subscribe('onBeforeNavigate', ({ fromLocation, toLocation }) => {
      dispose();
      const destination = toLocation.state.__TSR_key;
      const observed = browserObservation(client).getSnapshot();
      if (
        !destination ||
        (destination === key && !movement?.automatic) ||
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
      const next: Trail = { windows, results, ...movement };
      if (directory) next.directory = directory;
      if (view) next.view = address.threadCursor === target.threadCursor ? view : { ...view, query: '' };
      storeEntry(active, destination, href, next, operation);
    });
    function dispose() {
      stop();
      cancellation.current = undefined;
    }
    cancellation.current = dispose;
    return dispose;
  }

  function follow(event: MouseEvent<HTMLElement>) {
    if (event.defaultPrevented) return;
    cancellation.current?.();
    if (trail && histories.get(client) !== history) return event.preventDefault();
    const link = event.target instanceof Element ? event.target.closest('a[data-discovery-focus]') : null;
    const href = link?.getAttribute('href');
    const dispose =
      href && link ? stage(href, !address.subjectId && link.hasAttribute('data-discovery-heading')) : undefined;
    navigation.visit(event);
    if (!event.defaultPrevented) dispose?.();
  }

  function paging(target: Pane, path: PageTrail | undefined, offered: string | null | undefined): SubjectPaging {
    return {
      trail: path,
      offered:
        pane === target && (cycle || (offered && automatic.target === cursor && automatic.skipped?.includes(offered)))
          ? null
          : (offered ?? null),
      onMove({ href, trigger }, _cursor, action) {
        if (!current() || (trail && histories.get(client) !== history)) return;
        cancellation.current?.();
        const dispose = stage(href, false, {
          pane: target,
          hold: action === 'previous' || (action === 'first' && !!path?.prior.length),
        });
        if (!navigation.turn(href, target === 'directory' ? 'classification' : 'results', trigger)) {
          dispose?.();
          return false;
        }
      },
    };
  }

  return {
    view: trail?.view,
    remember: (view: SubjectView) => remember({ view }),
    directory: trail?.directory ?? '',
    rememberDirectory: (directory: string) => remember({ directory }),
    navigation,
    pending,
    directoryPaging: paging('directory', trail?.windows, page?.nextDirectoryCursor),
    resultsPaging: paging('results', resultTrail, managed?.nextCursor ?? page?.nextThreadCursor),
    follow,
  };
}
