import type { FavoriteSort } from '@rezics/client';

export function parseFavoriteSort(value: unknown): FavoriteSort {
  return value === 'newest' || value === 'oldest' ? value : 'manual';
}

export type FavoriteAddress = { sort?: FavoriteSort; cursor?: string };

export function favoriteAddress(input: Record<string, unknown>): FavoriteAddress {
  const sort = parseFavoriteSort(input.sort);
  return {
    ...(sort === 'manual' ? {} : { sort }),
    ...(typeof input.cursor === 'string' && input.cursor && input.cursor.length <= 4096
      ? { cursor: input.cursor }
      : {}),
  };
}
