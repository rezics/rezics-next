import type { CollectionMembership, CollectionTarget, ResourceSummary } from '@rezics/operations/resource';
import type { KernelClient } from './index.ts';

export type FavoriteSort = 'manual' | 'newest' | 'oldest';
type Audience = 'private' | 'public';
export type FavoriteEntry = CollectionMembership & {
  resource: ResourceSummary | null;
  audience: Audience;
  updatedAt: string;
};
export type FavoritePage = { collectionId: string; entries: FavoriteEntry[]; nextCursor: string | null };
export type FavoriteStates = {
  available: boolean;
  favorite: { id: string; audience: Audience } | null;
  posts: { postId: string; favoriteId: string; audience: Audience }[];
};

type Options = { headers: { authorization: string }; fetch: { cache: 'no-store'; signal: AbortSignal } };
type WriteOptions = Options & { headers: { 'idempotency-key': string } };
type Result<T> = Promise<{ data: T | null; error?: unknown; status: number }>;
type FavoriteId = { id: string };

type ContentFavoritesClient = {
  get(
    options: Options & { query: { sort: FavoriteSort; limit: number; cursor?: string } | { favoriteId: string } },
  ): Result<FavoritePage>;
  states: {
    get(
      options: Options & {
        query: CollectionTarget & { postIds?: string };
      },
    ): Result<FavoriteStates>;
  };
  target: {
    put(body: { target: CollectionTarget }, options: WriteOptions): Result<FavoriteId>;
  };
  (input: FavoriteId): {
    patch(
      body:
        | { audience: 'public' | 'private' }
        | { note: string | null; expectedNote: string | null; moveToFirst?: true }
        | { moveToFirst: true; note?: never; expectedNote?: never },
      options: WriteOptions,
    ): Result<FavoriteId>;
    remove: { post(body: { expectedNote: string | null }, options: WriteOptions): Result<Record<string, never>> };
  };
};

/** Keep private favorite reads and conditional note edits on the mounted Content routes. */
export function contentFavorites(client: KernelClient): ContentFavoritesClient {
  return (client as unknown as { contentFavorites: ContentFavoritesClient }).contentFavorites;
}
