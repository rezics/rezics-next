import { type CollectionMembership, type CollectionTarget, type ResourceSummary } from '@rezics/operations/resource';
import type { Actor } from '../request/access.ts';
import { type CommandOutcome } from '../command/command.ts';
import { type RecordAudience, type RecordSelection } from '../tokens/record-window.ts';
import { type FavoriteDependencies } from './favorite-authority.ts';
import favorites from './favorite-page.sql.d.ts';
export declare const FAVORITES_PATH = "/v1/contentFavorites";
export declare const FAVORITE_PAGE_LIMIT = 20;
export declare const FAVORITE_POST_STATE_LIMIT = 40;
export declare const FAVORITE_NOTE_LIMIT = 1000;
export type FavoriteSort = 'manual' | 'newest' | 'oldest';
export type FavoriteEntry = CollectionMembership & {
    resource: ResourceSummary | null;
    updatedAt: string;
    audience: RecordAudience;
};
type FavoriteUpdate = {
    audience: RecordAudience;
    note?: never;
    expectedNote?: never;
    moveToFirst?: never;
} | {
    note: string | null;
    expectedNote: string | null;
    moveToFirst?: true;
} | {
    moveToFirst: true;
    note?: never;
    expectedNote?: never;
};
type FavoriteAnchor = Readonly<{
    at: string;
    id: string;
}>;
export declare function favoritePageQuery(sort: FavoriteSort, after: FavoriteAnchor | null, limit: number): typeof favorites;
export declare function listPublicFavoriteRecords(deps: FavoriteDependencies, actor: Actor, query: RecordSelection, deadline: number, publicAccount: string): Promise<{
    entries: {
        target: ResourceSummary;
    }[];
    next: string | null;
}>;
export declare function listFavoriteRecords(deps: FavoriteDependencies, actor: Actor, query: RecordSelection, deadline: number): Promise<{
    entries: {
        id: string;
        audience: RecordAudience;
        savedAt: string;
        target: ResourceSummary | null;
    }[];
    next: string | null;
}>;
export declare function listFavorites(deps: FavoriteDependencies, actor: Actor, input: {
    sort?: FavoriteSort;
    limit?: number;
    cursor?: string;
}, deadline: number): Promise<{
    collectionId: string;
    entries: FavoriteEntry[];
    nextCursor: string | null;
}>;
export declare function readFavoriteStates(deps: FavoriteDependencies, actor: Actor, input: CollectionTarget & {
    postIds?: string;
}, deadline: number): Promise<{
    available: boolean;
    favorite: {
        id: string;
        audience: RecordAudience;
    } | null;
    posts: {
        postId: string;
        favoriteId: string;
        audience: RecordAudience;
    }[];
}>;
type FavoriteWriteContext = {
    idempotencyKey: string;
    deadline: number;
};
type FavoriteChange = {
    kind: 'save';
    target: CollectionTarget;
} | {
    kind: 'update';
    id: string;
    changes: FavoriteUpdate;
} | {
    kind: 'remove';
    id: string;
    removeNote?: true;
};
export declare function changeFavorite(deps: FavoriteDependencies, actor: Actor, input: Exclude<FavoriteChange, {
    kind: 'remove';
}>, context: FavoriteWriteContext): Promise<CommandOutcome<{
    id: string;
}>>;
export declare function changeFavorite(deps: FavoriteDependencies, actor: Actor, input: Extract<FavoriteChange, {
    kind: 'remove';
}>, context: FavoriteWriteContext): Promise<CommandOutcome<Record<string, never>>>;
export {};
