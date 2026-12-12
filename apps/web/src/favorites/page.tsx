import { Button } from '@rezics/ui/shadcn/button';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useBlocker, useRouter, useRouterState } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { RouteState } from '../shell/route-state';
import { favoriteAddress, type FavoriteAddress } from './contract';
import {
  favoritesKey,
  readCurrentFavorites,
  useFavoriteAdmission,
  useFavoriteCommand,
  useFavoritesReader,
  type FavoritesReader,
} from './current';
import { FavoritesList, type FavoriteFilters } from './list';

type FavoritesNavigation = { address: FavoriteAddress; change: (address: FavoriteAddress) => void };

// One same-tab departure per live reader. Never serialize private filter text into history.
type FavoriteReturn = {
  key: string;
  href: string;
  pages: FavoriteAddress[];
  filters: FavoriteFilters;
  entryId: string;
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

function CurrentFavoritesPage({ reader, address, change }: FavoritesNavigation & { reader: FavoritesReader }) {
  const { sort = 'manual', cursor } = address;
  const router = useRouter();
  const [arrival] = useState(() => {
    const saved = returns.get(reader.snapshot);
    const location = router.history.location;
    return saved && saved.key === location.state.__TSR_key && saved.href === location.href ? saved : undefined;
  });
  useEffect(() => {
    returns.delete(reader.snapshot);
  }, [reader.snapshot]);
  const [pages, setPages] = useState<FavoriteAddress[]>(arrival?.pages ?? []);
  const [editing, setEditing] = useState(false);
  useBlocker({
    shouldBlockFn: () => {
      if (!editing || !reader.current()) return false;
      document.querySelector<HTMLTextAreaElement>('[data-favorite-editor]')?.focus();
      return true;
    },
    enableBeforeUnload: editing,
  });
  function first() {
    setPages([]);
    change(favoriteAddress({ sort }));
  }
  function previous() {
    change(pages.at(-1) ?? favoriteAddress({ sort }));
    setPages((history) => history.slice(0, -1));
  }
  const canUpdate = useFavoriteAdmission('update') === 'available' && !!reader.csrfToken;
  const canRemove = useFavoriteAdmission('remove') === 'available' && !!reader.csrfToken;
  const query = useQuery({
    queryKey: [...favoritesKey, reader.id, 'list', getLocale(), sort, cursor],
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => ({
      sort,
      cursor,
      value: await readCurrentFavorites(
        reader,
        {
          subject: reader.subject,
          kind: 'list',
          sort,
          ...(cursor === undefined ? {} : { cursor }),
        },
        signal,
      ),
    }),
    enabled: reader.current(),
    gcTime: 0,
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  useLoadingFeedback(query.isPlaceholderData);
  const result = query.data?.value;
  const page = result?.kind === 'list' ? result.page : null;
  const historyKey = useRouterState({ select: (state) => state.location.state.__TSR_key });
  // A transient list failure pauses recovery without retiring the same visit's command key.
  const manual = canUpdate && sort === 'manual' && result?.kind !== 'closed' && result?.kind !== 'missing';
  const moveVisit = useMemo(() => (manual ? {} : undefined), [manual, reader, historyKey, cursor]);
  const linkVisit = useCallback(
    () => reader.current() && router.history.location.state.__TSR_key === historyKey,
    [reader, router, historyKey, sort, cursor],
  );
  const command = useFavoriteCommand(
    reader,
    ({ kind }) => !!page && !query.isError && !query.isPlaceholderData && (kind === 'remove' ? canRemove : canUpdate),
    moveVisit,
  );
  if (!reader.current() || result?.kind === 'closed') return <RouteState kind="closed" />;
  const unavailable = query.isError || (query.data !== undefined && !page);
  const recovery = unavailable ? (
    <RouteState
      kind="unavailable"
      heading={m.favorites_heading()}
      onRetry={() => void query.refetch()}
      retrying={query.isFetching}
      recovery={
        cursor && !editing ? (
          <Button type="button" variant="link" onClick={first}>
            {m.footprint_first()}
          </Button>
        ) : undefined
      }
    />
  ) : null;

  return (
    <FavoritesList
      linkVisit={page && !unavailable && !query.isPlaceholderData ? linkVisit : undefined}
      recovery={recovery}
      refresh={() => void query.refetch()}
      initialFilters={arrival?.filters}
      returnEntry={arrival?.entryId}
      onEditing={setEditing}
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
        if (!reader.current() || query.isPlaceholderData || command.busy) return;
        const location = router.history.location;
        const key = location.state.__TSR_key;
        if (key && !editing && location.href === router.state.resolvedLocation?.publicHref)
          returns.set(reader.snapshot, { key, href: location.href, pages, filters, entryId });
        void router.navigate({ href });
      }}
      entries={unavailable ? [] : (page?.entries ?? [])}
      sort={query.data?.sort ?? sort}
      loading={query.isFetching || !page}
      updating={command.busy || !!command.batch}
      moves={
        moveVisit && page && !query.isPlaceholderData
          ? {
              visit: moveVisit,
              progress: command.batch,
              dismiss: command.dismissBatch,
              submit: (ids, done) => {
                if (editing || query.isFetching || command.busy) return;
                const selected = page.entries
                  .filter((entry, index) => (cursor || index > 0) && ids.includes(entry.id))
                  .map((entry) => entry.id);
                if (!command.batch && (!ids.length || selected.length !== ids.length)) return;
                command.moveFirst(selected, () => {
                  done();
                  first();
                });
              },
            }
          : undefined
      }
      failed={command.failed}
      hasPrevious={!!query.data?.cursor}
      previousIsFirst={!pages.length}
      hasNext={!!page?.nextCursor}
      canUpdate={canUpdate}
      canRemove={canRemove}
      onSort={(next) => {
        if (command.busy) return;
        setPages([]);
        change(favoriteAddress({ sort: next }));
      }}
      onPrevious={previous}
      onNext={() => {
        const next = page?.nextCursor;
        if (!next) return;
        setPages((previous) => [...previous, address].slice(-20));
        change(favoriteAddress({ sort, cursor: next }));
      }}
      onCommand={(action, onSuccess) => {
        void command.run(action, () => {
          if (action.kind === 'move') first();
          if (action.kind === 'remove' && page?.entries.length === 1 && cursor && !page.nextCursor) previous();
          onSuccess?.();
        });
      }}
    />
  );
}
