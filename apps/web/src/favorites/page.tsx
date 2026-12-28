import { useOperationAdmission } from '../kernel/exposure';
import { Button } from '@rezics/ui/shadcn/button';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useBlocker, useRouter, useRouterState } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { RouteState } from '../shell/route-state';
import { favoriteAddress, type FavoriteAddress } from './contract';
import {
  favoritesKey,
  lastSavedFavorite,
  readCurrentFavorites,
  useFavoriteAdmission,
  useFavoriteCommand,
  useFavoritesReader,
  type FavoritesReader,
} from './current';
import { FavoritesList, type FavoriteFilters } from './list';

type FavoritesNavigation = { address: FavoriteAddress };

// One same-tab departure per live reader. Never serialize private filter text into history.
type FavoriteReturn = {
  key: string;
  href: string;
  depth: number;
  filters: FavoriteFilters;
  entryId?: string;
};
const returns = new WeakMap<FavoritesReader['snapshot'], FavoriteReturn>();

export function FavoritesPage(props: FavoritesNavigation) {
  const reader = useFavoritesReader();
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
  const [arrival] = useState(() => {
    const saved = returns.get(reader.snapshot);
    const location = router.history.location;
    return saved && saved.key === location.state.__TSR_key && saved.href === location.href ? saved : undefined;
  });

  const [editing, setEditing] = useState(false);
  const [removalConflict, setRemovalConflict] = useState<string>();
  const [noteConflict, setNoteConflict] = useState<{ id: string; phase: 'reload' | 'compare' } | null>(null);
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
  function change(search: FavoriteAddress) {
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
        returns.set(reader.snapshot, { key, href, depth: 1, filters });
    });
    void router.navigate({ ...destination, replace: true, resetScroll: false }).finally(stop);
  }
  function first() {
    change(favoriteAddress({ sort }));
  }
  const canAdd =
    useOperationAdmission('collection_member.create', undefined, true) === 'available' && !!reader.csrfToken;
  const canUpdate = useFavoriteAdmission('update') === 'available' && !!reader.csrfToken;
  const canRemove = useFavoriteAdmission('remove') === 'available' && !!reader.csrfToken;
  const query = useInfiniteQuery({
    queryKey: [...favoritesKey, reader.id, 'list', getLocale(), sort, cursor],
    initialPageParam: cursor as string | undefined,
    queryFn: async ({ signal, pageParam }) => {
      const response = await readCurrentFavorites(
        reader,
        { subject: reader.subject, kind: 'list', sort, ...(pageParam ? { cursor: pageParam } : {}) },
        signal,
      );
      if (response.kind !== 'list') throw new Error(response.kind);
      return response.page;
    },
    getNextPageParam: (last, _pages, _current, seen) =>
      last.nextCursor && !seen.includes(last.nextCursor) ? last.nextCursor : undefined,
    enabled: reader.current(),
    gcTime: 0,
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  useLoadingFeedback(query.isPending && query.isFetching);
  const depth = query.data?.pages.length ?? 0;
  const page = useMemo(() => {
    if (!query.data) return null;
    const seen = new Set<string>();
    const entries = query.data.pages.flatMap((part) =>
      part.entries.filter((entry) => {
        if (seen.has(entry.id)) return false;
        seen.add(entry.id);
        return true;
      }),
    );
    return { entries, nextCursor: query.data.pages.at(-1)?.nextCursor };
  }, [query.data]);
  const trackFilters = useCallback(
    (filters: FavoriteFilters) => {
      const location = router.history.location;
      const key = location.state.__TSR_key;
      if (
        depth &&
        key &&
        key === resolved?.state.__TSR_key &&
        location.href === resolved.publicHref &&
        reader.current()
      )
        returns.set(reader.snapshot, { key, href: location.href, depth, filters });
    },
    [reader, router, resolved, depth],
  );
  const failure = query.error?.message;
  const refreshing = query.isFetching && !query.isFetchingNextPage;
  const appendFailed = query.isFetchNextPageError && failure !== 'closed' && failure !== 'missing';
  const unavailable = query.isError && !appendFailed;
  const historyKey = useRouterState({ select: (state) => state.location.state.__TSR_key });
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
      if (!linkVisit() || !page || unavailable || refreshing || action.kind === 'save') return false;
      if (action.kind === 'remove' ? !canRemove : !canUpdate) return false;
      // A prepend whose receipt was lost may already have taken that row off this page.
      // Only the identical request with its original receipt key may then be retried.
      if (action.kind === 'move' && manual && replayingMove) return true;
      const entry = page.entries.find((item) => item.id === action.id);
      if (!entry) return false;
      if (action.kind === 'move') return manual;
      if (action.kind === 'remove' && (editing || removalConflict === entry.id || action.expectedNote !== entry.note))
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
      if (kind === 'remove') setRemovalConflict(id);
      else setNoteConflict({ id, phase: 'reload' });
    },
  );
  async function refresh() {
    if (!linkVisit() || refreshing) return;
    try {
      const next = await query.refetch({ throwOnError: true });
      if (removalConflict && linkVisit() && next.isSuccess)
        setRemovalConflict((id) => (id === removalConflict ? undefined : id));
      // A background read, failed read or missing row cannot unlock a rejected edit.
      if (
        noteConflict?.phase === 'reload' &&
        linkVisit() &&
        next.isSuccess &&
        next.data.pages.some((part) => part.entries.some((entry) => entry.id === noteConflict.id))
      ) {
        setNoteConflict((current) => (current === noteConflict ? { ...noteConflict, phase: 'compare' } : current));
      }
    } catch {
      // The query owns the retry surface. Preserve the draft and the explicit reload requirement.
    }
  }
  // Rebuild the visited prefix from current cursors. Store no private rows or continuation tokens on departure.
  const restoring = arrival?.key === historyKey && depth < (arrival?.depth ?? 0) && query.hasNextPage && !query.isError;
  const append = useCallback(() => {
    if (!linkVisit() || query.isFetching || !query.hasNextPage || command.busy || command.batch || editing) return;
    void query.fetchNextPage({ cancelRefetch: false });
  }, [query.fetchNextPage, query.hasNextPage, query.isFetching, command.busy, command.batch, editing, linkVisit]);
  useEffect(() => {
    if (restoring) append();
  }, [restoring, append, depth]);
  if (!reader.current() || failure === 'closed') return <RouteState kind="closed" />;
  const recovery = unavailable ? (
    <RouteState
      kind="unavailable"
      heading={m.favorites_heading()}
      onRetry={() => void refresh()}
      retrying={query.isFetching}
      recovery={
        cursor && !editing ? (
          <Button className="ui-control" type="button" variant="link" onClick={first}>
            {m.footprint_first()}
          </Button>
        ) : undefined
      }
    />
  ) : null;

  return (
    <FavoritesList
      canAdd={canAdd}
      linkVisit={page && !unavailable ? linkVisit : undefined}
      recovery={recovery}
      refresh={() => void refresh()}
      noteConflict={noteConflict}
      removalConflict={removalConflict}
      initialFilters={arrival?.filters}
      returnEntry={arrival?.entryId}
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
          returns.set(reader.snapshot, { key, href: location.href, depth, filters, entryId });
        void router.navigate({ href });
      }}
      entries={unavailable ? [] : (page?.entries ?? [])}
      sort={sort}
      loading={refreshing || restoring || !page}
      updating={command.busy || !!command.batch}
      moves={
        manual && page && !unavailable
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
      fromCursor={!!cursor}
      onFirst={first}
      continuation={
        query.hasNextPage && page?.nextCursor
          ? { cursor: page.nextCursor, append, loading: query.isFetchingNextPage, failed: appendFailed }
          : undefined
      }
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
            if (action.kind === 'remove' && page?.entries.length === 1 && cursor && !page.nextCursor) first();
            onSuccess?.();
          },
          expected,
        );
      }}
    />
  );
}
