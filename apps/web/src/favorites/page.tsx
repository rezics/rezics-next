import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { m } from '../paraglide/messages.js';
import { RouteState } from '../shell/route-state';
import { type FavoriteSort } from './contract';
import {
  favoritesKey,
  readCurrentFavorites,
  useFavoriteAdmission,
  useFavoriteCommand,
  useFavoritesReader,
  type FavoritesReader,
} from './current';
import { FavoritesList } from './list';

export function FavoritesPage() {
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
  return <CurrentFavoritesPage key={reader.id} reader={reader} />;
}

function CurrentFavoritesPage({ reader }: { reader: FavoritesReader }) {
  const [sort, setSort] = useState<FavoriteSort>('manual');
  const [pages, setPages] = useState<string[]>([]);
  const cursor = pages.at(-1);
  const canUpdate = useFavoriteAdmission('update') === 'available' && !!reader.csrfToken;
  const canRemove = useFavoriteAdmission('remove') === 'available' && !!reader.csrfToken;
  const query = useQuery({
    queryKey: [...favoritesKey, reader.id, 'list', sort, cursor],
    queryFn: ({ signal }) =>
      readCurrentFavorites(
        reader,
        {
          subject: reader.subject,
          kind: 'list',
          sort,
          ...(cursor === undefined ? {} : { cursor }),
        },
        signal,
      ),
    enabled: reader.current(),
    gcTime: 0,
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  const page = query.data?.kind === 'list' ? query.data.page : null;
  const command = useFavoriteCommand(reader, ({ kind }) => !!page && (kind === 'remove' ? canRemove : canUpdate));
  if (!reader.current() || query.data?.kind === 'closed') return <RouteState kind="closed" />;
  if (query.isError || (query.data !== undefined && !page))
    return (
      <RouteState
        kind="unavailable"
        heading={m.favorites_heading()}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );

  return (
    <FavoritesList
      entries={page?.entries ?? []}
      sort={sort}
      loading={query.isFetching || !page}
      updating={command.busy}
      failed={command.failed}
      hasPrevious={pages.length > 0}
      hasNext={!!page?.nextCursor}
      canUpdate={canUpdate}
      canRemove={canRemove}
      onSort={(next) => {
        if (command.busy) return;
        setSort(next);
        setPages([]);
      }}
      onPrevious={() => setPages((previous) => previous.slice(0, -1))}
      onNext={() => {
        const next = page?.nextCursor;
        if (next) setPages((previous) => [...previous, next]);
      }}
      onCommand={(action, onSuccess) => {
        void command.run(action, () => {
          if (action.kind === 'move') setPages([]);
          if (action.kind === 'remove' && page?.entries.length === 1) setPages((previous) => previous.slice(0, -1));
          onSuccess?.();
        });
      }}
    />
  );
}
