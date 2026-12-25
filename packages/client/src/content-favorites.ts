import type { KernelClient } from './index.ts';

export type FavoriteSort = 'manual' | 'newest' | 'oldest';
export type FavoritePageKey = {
  resourceKind: 'subject' | 'zone' | 'realm' | 'collection' | 'conversation';
  resourceId: string;
};
export type FavoriteEntry = SavedCopy & {
  note: string | null;
  createdAt: string;
  updatedAt: string;
  target:
    | {
        threadId: string;
        postId: string | null;
        title: string | null;
        post?: { authorId: string; createdAt: string; isReply: boolean };
      }
    | (FavoritePageKey & { title: string | null })
    | null;
};
type Destination = { collectionId?: string };
export type FavoritePage = Destination & { entries: FavoriteEntry[]; nextCursor: string | null };
type SavedCopy = { id: string; audience: 'private' | 'public' };
export type FavoriteStates = Destination & {
  copies?: {
    selected: SavedCopy | null;
    entries: (SavedCopy & {
      destination: { kind: 'favorites' } | { kind: 'collection'; id: string; title: string } | null;
    })[];
    next: string | null;
  };
  resource?: FavoritePageKey & { favoriteId: string | null };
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
  get(
    options: Options & { query: Destination & { sort: FavoriteSort; limit: number; cursor?: string } },
  ): Result<FavoritePage>;
  states: {
    get(
      options: Options & {
        query: Destination & { copies?: string } & ({ threadId: string; postIds?: string } | FavoritePageKey);
      },
    ): Result<FavoriteStates>;
  };
  target: {
    put(
      body: Destination & { audience?: 'public' | 'private' } & (
          | { threadId: string; postId?: string }
          | FavoritePageKey
        ),
      options: WriteOptions,
    ): Result<FavoriteId>;
  };
  (input: FavoriteId): {
    patch(
      body:
        | { audience: 'public' | 'private' }
        | { note: string | null; expectedNote: string | null; moveToFirst?: true }
        | { moveToFirst: true; note?: never; expectedNote?: never },
      options: WriteOptions,
    ): Result<FavoriteId>;
    delete(body: undefined, options: WriteOptions): Result<Record<string, never>>;
  };
};

/** Keep private favorite reads and conditional note edits on the mounted Content routes. */
export function contentFavorites(client: KernelClient): ContentFavoritesClient {
  return (client as unknown as { contentFavorites: ContentFavoritesClient }).contentFavorites;
}
