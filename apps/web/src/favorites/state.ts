import { useQuery } from '@tanstack/react-query';
import type { CollectionTarget } from '@rezics/operations/resource';
import { favoritesKey, readCurrentFavorites } from './current';
import type { FavoritesReader } from './reader';

/** The bookmark and audience editor share a single exact-target read and refresh after the same command. */
export function useFavoriteState(reader: FavoritesReader | null, target: CollectionTarget, enabled: boolean) {
  return useQuery({
    queryKey: [...favoritesKey, reader?.id, 'single', target],
    enabled: !!reader && enabled,
    queryFn: ({ signal }) =>
      readCurrentFavorites(reader!, { subject: reader!.subject, kind: 'states', target }, signal),
    retry: false,
    gcTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  });
}
