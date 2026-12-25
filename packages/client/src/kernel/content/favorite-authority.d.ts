import { type CommandAuthorization } from '../command/command.ts';
import type { ResourceReader } from '../resource/reader.ts';
import type { Actor } from '../request/access.ts';
import type { ContentReadDependencies } from './reads.ts';
export declare const FAVORITE_GROUP = "content_favorites";
export declare const FAVORITE_LIST = "content_favorite:list";
export declare const FAVORITE_MANAGE = "content_favorite:manage";
export declare const FAVORITE_COMMAND = "content.favorite.change";
export declare const FAVORITE_CHANGED_EVENT = "com.rezics.content.favorite.changed.v1";
export type FavoriteDependencies = ContentReadDependencies & {
    readonly routeKey: Uint8Array;
    readonly readResources: ResourceReader;
    readonly favoriteCollectionId: (accountId: string) => string;
};
export declare function favoriteOwner(actor: Actor): {
    actor: import("../request/access.ts").AccountActor;
    id: string;
    route: number;
    partition: number;
};
export type FavoriteOwner = ReturnType<typeof favoriteOwner>;
export declare function authorizeFavoriteList(deps: FavoriteDependencies, owner: FavoriteOwner, deadline: number): Promise<void>;
export declare function authorizeFavoriteChange(deps: FavoriteDependencies, owner: FavoriteOwner, deadline: number, validateTarget?: () => Promise<void>): CommandAuthorization;
export declare function favoriteReceipt(deps: FavoriteDependencies, owner: FavoriteOwner, key: string, input: unknown): {
    kind: string;
    key: string;
    digest: NonSharedBuffer;
};
