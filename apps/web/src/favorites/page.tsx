import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useOperationAdmission } from '../kernel/exposure';
import { Button } from '@rezics/ui/shadcn/button';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { useQuery } from '@tanstack/react-query';
import { useBlocker, useRouter, useRouterState } from '@tanstack/react-router';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { RouteState } from '../shell/route-state';
import { favoriteAddress, type FavoriteAddress } from './address';
import {
  favoritesKey,
  lastSavedFavorite,
  readCurrentFavorites,
  useFavoriteAdmission,
  useFavoriteCommand,
} from './current';
import { useFavoritesReader, type FavoritesReader } from './reader';
import { FavoritesList, type FavoriteFilters } from './list';

type FavoritesNavigation = { address: FavoriteAddress };

// One same-tab departure per live reader. Never serialize private filter text into history.
type FavoriteReturn = {
  key: string;
  href: string;
  previous: readonly (string | undefined)[];
  filters: FavoriteFilters;
  entryId?: string;
  pageTurn?: true;
};
const returns = new WeakMap<FavoritesReader['snapshot'], FavoriteReturn>();
const noPrevious: FavoriteReturn['previous'] = [];
const previousLimit = 20;

export function FavoritesPage(props: FavoritesNavigation) {
  const { reader } = useFavoritesReader();
  const admission = useFavoriteAdmission('list');
  if (admission === 'denied') return <RouteState kind="closed" />;
  if (admission === 'unavailable') return <RouteState kind="unavailable" heading={m.favorites_heading()} />;
  if (admission !== 'available' || !reader)
    return (
      <p className="mx-auto max-w-3xl px-4 py-5 text-sm" role="status">
        {m.candidate_loading()}
      </p>
    );
  return <CurrentFavoritesPage key={getLocale() + reader.id} reader={reader} {...props} />;
}

function CurrentFavoritesPage({ reader, address }: FavoritesNavigation & { reader: FavoritesReader }) {
  const { sort = 'manual', cursor } = address;
  const router = useRouter();
  const historyKey = useRouterState({ select: (state) => state.location.state.__TSR_key });
  const arrival = useMemo(() => {
    const saved = returns.get(reader.snapshot);
    const location = router.history.location;
    return saved && saved.key === location.state.__TSR_key && saved.href === location.href ? saved : undefined;
  }, [reader.snapshot, router, historyKey]);
  const previous = arrival?.previous ?? noPrevious;
  // Clipped history or a deep link no longer proves an ordinal.
  const currentPage = !cursor ? 1 : previous.length && previous[0] === undefined ? previous.length + 1 : null;

  const [editing, setEditing] = useState(false);
  const [removalConflict, setRemovalConflict] = useState<{ id: string }>();
  const [noteConflict, setNoteConflict] = useState<{ id: string; phase: 'reload' | 'compare' } | null>(null);
  const conflict = removalConflict ?? (noteConflict?.phase === 'reload' ? noteConflict : undefined);
  const checked = useRef<object | undefined>(undefined);
  const [interrupted, setInterrupted] = useState<object>();
  const blocked = !!conflict && interrupted === conflict;
  useLayoutEffect(() => {
    setRemovalConflict(undefined);
    setNoteConflict(null);
    setInterrupted(undefined);
  }, [historyKey]);
  const trackEditing = useCallback((open: boolean) => {
    setEditing(open);
    if (!open) setNoteConflict(null);
  }, []);
  useBlocker({
    shouldBlockFn: () => {
      if (!editing || !reader.current()) return false;
      document.querySelector<HTMLTextAreaElement>('[data-favorite-editor]')?.focus();
      return true;
    },
    enableBeforeUnload: editing,
  });
  // Store committed filters only. A trip to global search may come back to this exact history entry.
  const resolved = useRouterState({ select: (state) => state.resolvedLocation });
  function change(search: FavoriteAddress, trail = noPrevious, pageTurn = false) {
    if (!linkVisit() || editing) return;
    const saved = returns.get(reader.snapshot);
    const filters =
      saved && saved.key === historyKey && saved.href === router.history.location.href ? saved.filters : undefined;
    const destination = { to: '/favorites' as const, search };
    const href = router.buildLocation(destination).publicHref;
    // A private route can remount during admission. Carry only the exact replacement across that boundary.
    const stop = router.history.subscribe(({ action, location }) => {
      stop();
      const key = location.state.__TSR_key;
      if (action.type === 'REPLACE' && key && location.href === href && reader.current() && filters)
        returns.set(reader.snapshot, { key, href, previous: trail, filters, ...(pageTurn ? { pageTurn: true } : {}) });
    });
    void router.navigate({ ...destination, replace: true, resetScroll: false }).finally(stop);
  }
  function first(pageTurn = false) {
    change(favoriteAddress({ sort }), noPrevious, pageTurn);
  }
  function back(pageTurn = false, index = previous.length - 1) {
    if (!previous.length) return first(pageTurn);
    if (index < 0 || index >= previous.length) return;
    change(favoriteAddress({ sort, cursor: previous[index] }), previous.slice(0, index), pageTurn);
  }
  const canAdd =
    useOperationAdmission('collection_member.create', undefined, true) === 'available' && !!reader.csrfToken;
  const canUpdate = useFavoriteAdmission('update') === 'available' && !!reader.csrfToken;
  const canRemove = useFavoriteAdmission('remove') === 'available' && !!reader.csrfToken;
  const query = useQuery({
    queryKey: [...favoritesKey, reader.id, 'list', getLocale(), sort, cursor],
    queryFn: async ({ signal }) => {
      const response = await readCurrentFavorites(
        reader,
        { subject: reader.subject, kind: 'list', sort, ...(cursor ? { cursor } : {}) },
        signal,
      );
      if (response.kind !== 'list') throw new Error(response.kind);
      if (
        response.page.nextCursor &&
        (response.page.nextCursor === cursor || previous.includes(response.page.nextCursor))
      )
        throw new Error('unavailable');
      return response.page;
    },
    enabled: reader.current(),
    gcTime: 0,
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  useLoadingFeedback(query.isPending && query.isFetching);
  // Back can beat cache eviction. Keep rows through a refresh only after this visit has read them.
  const page = query.isFetchedAfterMount && query.isSuccess && !blocked ? query.data : undefined;
  const trackFilters = useCallback(
    (filters: FavoriteFilters) => {
      const location = router.history.location;
      const key = location.state.__TSR_key;
      if (page && key && key === resolved?.state.__TSR_key && location.href === resolved.publicHref && reader.current())
        returns.set(reader.snapshot, { key, href: location.href, previous, filters });
    },
    [reader, router, resolved, page, previous],
  );
  const failure = query.error?.message;
  const refreshing = query.fetchStatus !== 'idle';
  // A transient list failure pauses recovery without retiring the same visit's command key.
  const manual = canUpdate && sort === 'manual' && failure !== 'closed' && failure !== 'missing';
  const visit = useMemo(() => ({}), [manual, canUpdate, reader, historyKey, sort, cursor]);
  const linkVisit = useCallback(
    () => reader.current() && router.history.location.state.__TSR_key === historyKey,
    [reader, router, historyKey, sort, cursor],
  );
  const command = useFavoriteCommand(
    reader,
    (action, expected, replayingMove) => {
      if (!linkVisit() || !page || refreshing || action.kind === 'save') return false;
      if (action.kind === 'remove' ? !canRemove : !canUpdate) return false;
      // A prepend whose receipt was lost may already have taken that row off this page.
      // Only the identical request with its original receipt key may then be retried.
      if (action.kind === 'move' && manual && replayingMove) return true;
      const entry = page.entries.find((item) => item.id === action.id);
      if (!entry) return false;
      if (action.kind === 'move') return manual;
      if (
        action.kind === 'remove' &&
        (editing || removalConflict?.id === entry.id || action.expectedNote !== entry.note)
      )
        return false;
      if (action.kind === 'visibility' && (editing || (!entry.target && action.audience !== 'private'))) return false;
      if (
        action.kind === 'annotate' &&
        (!editing || noteConflict?.phase === 'reload' || action.expectedNote !== entry.note)
      )
        return false;
      return entry === expected;
    },
    visit,
    (id, kind) => {
      if (kind === 'remove') setRemovalConflict({ id });
      else setNoteConflict({ id, phase: 'reload' });
    },
  );
  async function refresh() {
    if (!linkVisit() || refreshing) return;
    try {
      const next = await query.refetch({ throwOnError: true });
      if (!linkVisit() || !next.isSuccess) return;
      setInterrupted(undefined);
      if (removalConflict) setRemovalConflict((current) => (current === removalConflict ? undefined : current));
      // A background read, failed read or missing row cannot unlock a rejected edit.
      if (noteConflict?.phase === 'reload') {
        if (next.data.entries.some((entry) => entry.id === noteConflict.id))
          setNoteConflict((current) => (current === noteConflict ? { ...noteConflict, phase: 'compare' } : current));
        else setInterrupted(noteConflict);
      }
    } catch {
      // A passive focus read cannot unlock the draft after a failed comparison.
      if (conflict && linkVisit()) setInterrupted(conflict);
    }
  }
  // Only the admitted owner list already showing these notes can compare without another disclosure.
  useVisibleRead(conflict, conflict && !refreshing && !command.busy ? 0 : null, () => {
    if (!conflict || checked.current === conflict || !linkVisit()) return;
    checked.current = conflict;
    void refresh();
  });
  function forward() {
    if (refreshing || command.busy || command.batch || !page?.nextCursor) return;
    change(favoriteAddress({ sort, cursor: page.nextCursor }), [...previous, cursor].slice(-previousLimit), true);
  }
  if (!reader.current() || failure === 'closed') return <RouteState kind="closed" />;
  const recovery =
    query.isError || blocked ? (
      <RouteState
        kind="unavailable"
        heading={m.favorites_heading()}
        onRetry={() => void refresh()}
        retrying={refreshing}
        recovery={
          cursor && !editing ? (
            <Button className="ui-control" type="button" variant="link" onClick={() => first(true)}>
              {m.footprint_first()}
            </Button>
          ) : undefined
        }
      />
    ) : null;

  return (
    <FavoritesList
      canAdd={canAdd}
      linkVisit={page ? linkVisit : undefined}
      recovery={recovery}
      refresh={() => void refresh()}
      noteConflict={noteConflict}
      removalConflict={removalConflict?.id}
      initialFilters={arrival?.filters}
      returnEntry={arrival?.entryId}
      pageTurn={arrival?.pageTurn && resolved?.state.__TSR_key === historyKey ? historyKey : undefined}
      lastSavedId={lastSavedFavorite(reader)}
      onEditing={trackEditing}
      onFilters={trackFilters}
      onVisit={(event, entryId, filters) => {
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        const href = event.currentTarget.getAttribute('href');
        if (!href) return;
        event.preventDefault();
        if (!linkVisit() || !page || refreshing || command.busy || command.batch) return;
        if (editing) {
          document.querySelector<HTMLTextAreaElement>('[data-favorite-editor]')?.focus();
          return;
        }
        const location = router.history.location;
        const key = location.state.__TSR_key;
        if (key && location.href === router.state.resolvedLocation?.publicHref)
          returns.set(reader.snapshot, { key, href: location.href, previous, filters, entryId });
        void router.navigate({ href });
      }}
      entries={page?.entries ?? []}
      sort={sort}
      loading={refreshing || !page || (!!conflict && checked.current !== conflict)}
      updating={command.busy || !!command.batch}
      moves={
        manual && page
          ? {
              visit,
              progress: command.batch,
              dismiss: command.dismissBatch,
              submit: (ids, done) => {
                if (editing || refreshing || command.busy) return;
                const selected = page.entries
                  .filter((entry, index) => (cursor || index > 0) && ids.includes(entry.id))
                  .map((entry) => entry.id);
                if (!command.batch && (!ids.length || selected.length !== ids.length)) return;
                command.moveFirst(selected, () => {
                  if (!linkVisit()) return;
                  done();
                  first();
                });
              },
            }
          : undefined
      }
      failed={command.failed}
      currentPage={currentPage}
      onFirst={previous.length && previous.at(-1) === undefined ? undefined : () => first(true)}
      onPrevious={previous.length ? (number) => back(true, number === undefined ? undefined : number - 1) : undefined}
      onNext={page?.nextCursor ? forward : undefined}
      canUpdate={canUpdate}
      canRemove={canRemove}
      onSort={(next) => {
        if (command.busy) return;
        change(favoriteAddress({ sort: next }));
      }}
      onCommand={(action, onSuccess) => {
        if (action.kind === 'save') return;
        const expected = page?.entries.find((item) => item.id === action.id);
        if (!expected) return;
        void command.run(
          action,
          () => {
            if (action.kind === 'move') first();
            if (action.kind === 'remove' && page?.entries.length === 1 && cursor && !page.nextCursor) back();
            onSuccess?.();
          },
          expected,
        );
      }}
    />
  );
}
