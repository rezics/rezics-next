import type { KernelClient } from './index.ts';

export type FavoriteSort = 'manual' | 'newest' | 'oldest';
export type FavoriteEntry = {
  id: string;
  note: string | null;
  createdAt: string;
  updatedAt: string;
  target: { threadId: string; postId: string | null; title: string | null } | null;
};
export type FavoritePage = { entries: FavoriteEntry[]; nextCursor: string | null };
export type FavoriteStates = {
  available: boolean;
  threadId: string | null;
  threadFavoriteId: string | null;
  posts: { postId: string; favoriteId: string }[];
};

type Options = { headers: { authorization: string }; fetch: { cache: 'no-store'; signal: AbortSignal } };
type WriteOptions = Options & { headers: { 'idempotency-key': string } };
type Result<T> = Promise<{ data: T | null; error?: unknown; status: number }>;
type FavoriteId = { id: string };

type ContentFavoritesClient = {
  get(options: Options & { query: { sort: FavoriteSort; limit: number; cursor?: string } }): Result<FavoritePage>;
  states: {
    get(options: Options & { query: { threadId: string; postIds?: string } }): Result<FavoriteStates>;
  };
  target: {
    put(body: { threadId: string; postId?: string }, options: WriteOptions): Result<FavoriteId>;
  };
  (input: FavoriteId): {
    patch(body: { note: string | null } | { moveToFirst: true }, options: WriteOptions): Result<FavoriteId>;
    delete(body: undefined, options: WriteOptions): Result<Record<string, never>>;
  };
};

/** The mounted Content routes own this contract while the whole-Kernel declaration is pending. */
export function contentFavorites(client: KernelClient): ContentFavoritesClient {
  return (client as unknown as { contentFavorites: ContentFavoritesClient }).contentFavorites;
}
