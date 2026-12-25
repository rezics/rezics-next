import type { CollectionMembership } from '@rezics/operations/resource';
import type { Actor } from '../request/access.ts';
/** Personal membership is resolved by its owner, including the account fence and current source checks. */
export type FavoriteCollectionReader = (actor: Actor, options: {
    limit?: number;
    cursor?: string;
}, deadline: number) => Promise<{
    collectionId: string;
    entries: readonly CollectionMembership[];
    nextCursor: string | null;
}>;
export declare function isFavoriteCollection(actor: Actor, id: string): boolean;
export declare function readFavoriteCollection(read: FavoriteCollectionReader | undefined, actor: Actor, id: string, options: {
    limit?: number;
    cursor?: string;
    sort?: unknown;
    filter?: unknown;
}, deadline: number): Promise<{
    collection: {
        id: string;
        curatorAccountId: string;
        membershipKind: 'curated';
        builtinKind: 'favorites';
        builtin: {
            kind: 'favorites';
        };
        title: null;
        description: null;
        visibility: 'private';
        revision: 0;
        presentationKind: null;
        presentationKindSource: 'mixed';
        cover: null;
        coverSource: 'none';
        memberCount: null;
        orderEpoch: 0;
    };
    members: {
        id: string;
        target: Readonly<{
            family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
            id: string;
        }> | null;
        subjectId: string | null;
        note: string | null;
        addedAt: string;
        resource?: import("@rezics/operations/resource").ResourceSummary | null;
    }[];
    next: string | null;
}>;
