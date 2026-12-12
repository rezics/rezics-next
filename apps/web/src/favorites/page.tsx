import { Button } from '@rezics/ui/shadcn/button';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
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
import { FavoritesList } from './list';

type FavoritesNavigation = { address: FavoriteAddress; change: (address: FavoriteAddress) => void };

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
  const [pages, setPages] = useState<FavoriteAddress[]>([]);
  function first() {
    setPages([]);
    change(favoriteAddress({ sort }));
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
  const command = useFavoriteCommand(reader, ({ kind }) => !!page && (kind === 'remove' ? canRemove : canUpdate));
  if (!reader.current() || result?.kind === 'closed') return <RouteState kind="closed" />;
  if (query.isError || (query.data !== undefined && !page))
    return (
      <RouteState
        kind="unavailable"
        heading={m.favorites_heading()}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
        recovery={
          cursor ? (
            <Button type="button" variant="link" onClick={first}>
              {m.footprint_first()}
            </Button>
          ) : undefined
        }
      />
    );

  return (
    <FavoritesList
      entries={page?.entries ?? []}
      sort={query.data?.sort ?? sort}
      loading={query.isFetching || !page}
      updating={command.busy}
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
      onPrevious={() => {
        change(pages.at(-1) ?? favoriteAddress({ sort }));
        setPages((previous) => previous.slice(0, -1));
      }}
      onNext={() => {
        const next = page?.nextCursor;
        if (!next) return;
        setPages((previous) => [...previous, address].slice(-20));
        change(favoriteAddress({ sort, cursor: next }));
      }}
      onCommand={(action, onSuccess) => {
        void command.run(action, () => {
          if (action.kind === 'move' || (action.kind === 'remove' && page?.entries.length === 1 && cursor)) first();
          onSuccess?.();
        });
      }}
    />
  );
}
