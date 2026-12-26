import { type FavoriteCollectionReader } from './favorite-collection.ts';
export { strict } from './collection-schema-validation.ts';
import type { Pool } from 'pg';
import type { KernelClock } from '../clock.ts';
import { type createApp } from '../http/route-metadata.ts';
import type { Access } from '../request/access.ts';
import type { ResourceReader } from '../resource/reader.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { WorkClient } from '../work/client.ts';
import type { SearchService } from '../search/service-scope.ts';
import type { ViewerPersonalActionsPage, ViewerPersonalActionsReader } from './viewer-personal-actions.ts';
type Dependencies = {
    readFavorites?: FavoriteCollectionReader;
    readResources?: ResourceReader;
    pool: Pool;
    access: () => Access;
    tokens: KeyRing;
    clock: KernelClock;
    routeKey: Uint8Array;
    search?: SearchService;
    workClient?: () => Promise<WorkClient>;
    viewerPersonalActions?: ViewerPersonalActionsReader;
};
export declare function collectionSchema(): import("typebox").TObject<{
    id: import("typebox").TString;
    membershipKind: import("typebox").TLiteral<"curated">;
    curatorAccountId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    title: import("typebox").TString;
    description: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    visibility: import("typebox").TUnion<[import("typebox").TLiteral<"private">, import("typebox").TLiteral<"unlisted">, import("typebox").TLiteral<"public">]>;
    allowedVisibilityActions: import("typebox").TOptional<import("typebox").TArray<import("typebox").TUnion<[import("typebox").TLiteral<"private">, import("typebox").TLiteral<"unlisted">, import("typebox").TLiteral<"public">]>>>;
    presentationKind: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    presentationKindSource: import("typebox").TUnion<[import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"mixed">]>;
    cover: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TObject<{
        media: import("typebox").TString;
        width: import("typebox").TInteger;
        height: import("typebox").TInteger;
        placeholder: import("typebox").TObject<{
            thumbhash: import("typebox").TString;
            color: import("typebox").TString;
        }>;
        variants: import("typebox").TArray<import("typebox").TObject<{
            format: import("typebox").TUnion<[import("typebox").TLiteral<"avif">, import("typebox").TLiteral<"webp">]>;
            width: import("typebox").TInteger;
        }>>;
        focalPoint: import("typebox").TUnion<[import("typebox").TObject<{
            x: import("typebox").TNumber;
            y: import("typebox").TNumber;
        }>, import("typebox").TNull]>;
        credit: import("typebox").TObject<{
            rightsHolder: import("typebox").TString;
            via: import("typebox").TObject<{
                name: import("typebox").TString;
                url: import("typebox").TString;
            }>;
            license: import("typebox").TString;
            obligations: import("typebox").TArray<import("typebox").TString>;
        }>;
    }>, import("typebox").TNull]>, import("typebox").TNull]>>;
    coverSource: import("typebox").TUnion<[import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"member">, import("typebox").TLiteral<"none">, import("typebox").TLiteral<"pending">]>;
    coverMediaId: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>>;
    attribution: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
        id: import("typebox").TString;
        kind: import("typebox").TUnion<[import("typebox").TLiteral<"actor">, import("typebox").TLiteral<"organization">]>;
        displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    }>, import("typebox").TObject<{
        displayName: import("typebox").TUnion<[import("typebox").TLiteral<"Deleted account">, import("typebox").TLiteral<"Deleted organization">]>;
    }>, import("typebox").TNull]>>;
    generation: import("typebox").TOptional<import("typebox").TString>;
    subjectIds: import("typebox").TOptional<import("typebox").TArray<import("typebox").TString>>;
    revision: import("typebox").TInteger;
    memberCount: import("typebox").TUnion<[import("typebox").TInteger, import("typebox").TNull]>;
    orderEpoch: import("typebox").TInteger;
    createdAt: import("typebox").TString;
    updatedAt: import("typebox").TString;
}>;
export declare function collectionReadSchema(): import("typebox").TUnion<[import("typebox").TObject<{
    id: import("typebox").TString;
    membershipKind: import("typebox").TLiteral<"curated">;
    curatorAccountId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    title: import("typebox").TString;
    description: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    visibility: import("typebox").TUnion<[import("typebox").TLiteral<"private">, import("typebox").TLiteral<"unlisted">, import("typebox").TLiteral<"public">]>;
    allowedVisibilityActions: import("typebox").TOptional<import("typebox").TArray<import("typebox").TUnion<[import("typebox").TLiteral<"private">, import("typebox").TLiteral<"unlisted">, import("typebox").TLiteral<"public">]>>>;
    presentationKind: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    presentationKindSource: import("typebox").TUnion<[import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"mixed">]>;
    cover: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TObject<{
        media: import("typebox").TString;
        width: import("typebox").TInteger;
        height: import("typebox").TInteger;
        placeholder: import("typebox").TObject<{
            thumbhash: import("typebox").TString;
            color: import("typebox").TString;
        }>;
        variants: import("typebox").TArray<import("typebox").TObject<{
            format: import("typebox").TUnion<[import("typebox").TLiteral<"avif">, import("typebox").TLiteral<"webp">]>;
            width: import("typebox").TInteger;
        }>>;
        focalPoint: import("typebox").TUnion<[import("typebox").TObject<{
            x: import("typebox").TNumber;
            y: import("typebox").TNumber;
        }>, import("typebox").TNull]>;
        credit: import("typebox").TObject<{
            rightsHolder: import("typebox").TString;
            via: import("typebox").TObject<{
                name: import("typebox").TString;
                url: import("typebox").TString;
            }>;
            license: import("typebox").TString;
            obligations: import("typebox").TArray<import("typebox").TString>;
        }>;
    }>, import("typebox").TNull]>, import("typebox").TNull]>>;
    coverSource: import("typebox").TUnion<[import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"member">, import("typebox").TLiteral<"none">, import("typebox").TLiteral<"pending">]>;
    coverMediaId: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>>;
    attribution: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
        id: import("typebox").TString;
        kind: import("typebox").TUnion<[import("typebox").TLiteral<"actor">, import("typebox").TLiteral<"organization">]>;
        displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    }>, import("typebox").TObject<{
        displayName: import("typebox").TUnion<[import("typebox").TLiteral<"Deleted account">, import("typebox").TLiteral<"Deleted organization">]>;
    }>, import("typebox").TNull]>>;
    generation: import("typebox").TOptional<import("typebox").TString>;
    subjectIds: import("typebox").TOptional<import("typebox").TArray<import("typebox").TString>>;
    revision: import("typebox").TInteger;
    memberCount: import("typebox").TUnion<[import("typebox").TInteger, import("typebox").TNull]>;
    orderEpoch: import("typebox").TInteger;
    createdAt: import("typebox").TString;
    updatedAt: import("typebox").TString;
} & {
    curator: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
        id: import("typebox").TString;
        handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
        displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    }>, import("typebox").TNull]>>;
}>, import("typebox").TObject<{
    id: import("typebox").TString;
    curatorAccountId: import("typebox").TString;
    membershipKind: import("typebox").TLiteral<"dynamic">;
    builtinKind: import("typebox").TUnion<[import("typebox").TLiteral<"everything">, import("typebox").TLiteral<"state">, import("typebox").TLiteral<"liked">]>;
    builtin: import("typebox").TUnion<[import("typebox").TObject<{
        kind: import("typebox").TLiteral<"everything">;
    }>, import("typebox").TObject<{
        kind: import("typebox").TLiteral<"liked">;
    }>, import("typebox").TObject<{
        kind: import("typebox").TLiteral<"state">;
        profileId: import("typebox").TString;
        stateSetId: import("typebox").TString;
        stateId: import("typebox").TString;
    }>]>;
    builtinLabels: import("typebox").TOptional<import("typebox").TRecord<"^.*$", import("typebox").TString>>;
    title: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    description: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    visibility: import("typebox").TUnion<[import("typebox").TLiteral<"private">, import("typebox").TLiteral<"unlisted">, import("typebox").TLiteral<"public">]>;
    allowedVisibilityActions: import("typebox").TOptional<import("typebox").TArray<import("typebox").TUnion<[import("typebox").TLiteral<"private">, import("typebox").TLiteral<"unlisted">, import("typebox").TLiteral<"public">]>>>;
    revision: import("typebox").TInteger;
    presentationKind: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    presentationKindSource: import("typebox").TUnion<[import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"mixed">]>;
    cover: import("typebox").TNull;
    coverSource: import("typebox").TUnion<[import("typebox").TLiteral<"none">, import("typebox").TLiteral<"pending">]>;
} & {
    curator: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
        id: import("typebox").TString;
        handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
        displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    }>, import("typebox").TNull]>>;
}>]>;
export declare function savedDynamicCollectionSchema(): import("typebox").TObject<{
    id: import("typebox").TString;
    curatorAccountId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    title: import("typebox").TString;
    description: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    visibility: import("typebox").TUnion<[import("typebox").TLiteral<"private">, import("typebox").TLiteral<"unlisted">, import("typebox").TLiteral<"public">]>;
    allowedVisibilityActions: import("typebox").TOptional<import("typebox").TArray<import("typebox").TUnion<[import("typebox").TLiteral<"private">, import("typebox").TLiteral<"unlisted">, import("typebox").TLiteral<"public">]>>>;
    presentationKind: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    presentationKindSource: import("typebox").TUnion<[import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"mixed">]>;
    cover: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TObject<{
        media: import("typebox").TString;
        width: import("typebox").TInteger;
        height: import("typebox").TInteger;
        placeholder: import("typebox").TObject<{
            thumbhash: import("typebox").TString;
            color: import("typebox").TString;
        }>;
        variants: import("typebox").TArray<import("typebox").TObject<{
            format: import("typebox").TUnion<[import("typebox").TLiteral<"avif">, import("typebox").TLiteral<"webp">]>;
            width: import("typebox").TInteger;
        }>>;
        focalPoint: import("typebox").TUnion<[import("typebox").TObject<{
            x: import("typebox").TNumber;
            y: import("typebox").TNumber;
        }>, import("typebox").TNull]>;
        credit: import("typebox").TObject<{
            rightsHolder: import("typebox").TString;
            via: import("typebox").TObject<{
                name: import("typebox").TString;
                url: import("typebox").TString;
            }>;
            license: import("typebox").TString;
            obligations: import("typebox").TArray<import("typebox").TString>;
        }>;
    }>, import("typebox").TNull]>, import("typebox").TNull]>>;
    coverSource: import("typebox").TUnion<[import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"member">, import("typebox").TLiteral<"none">, import("typebox").TLiteral<"pending">]>;
    coverMediaId: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>>;
    attribution: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
        id: import("typebox").TString;
        kind: import("typebox").TUnion<[import("typebox").TLiteral<"actor">, import("typebox").TLiteral<"organization">]>;
        displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    }>, import("typebox").TObject<{
        displayName: import("typebox").TUnion<[import("typebox").TLiteral<"Deleted account">, import("typebox").TLiteral<"Deleted organization">]>;
    }>, import("typebox").TNull]>>;
    generation: import("typebox").TOptional<import("typebox").TString>;
    subjectIds: import("typebox").TOptional<import("typebox").TArray<import("typebox").TString>>;
    revision: import("typebox").TInteger;
    membershipKind: import("typebox").TLiteral<"dynamic">;
    builtinKind: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TLiteral<"everything">, import("typebox").TLiteral<"state">, import("typebox").TLiteral<"liked">]>>;
}>;
export declare const collectionPublicationSchema: import("typebox").TObject<{
    generation: import("typebox").TString;
    state: import("typebox").TLiteral<"complete">;
    itemCount: import("typebox").TInteger;
}>;
export declare const collectionPublicationRequestSchema: import("typebox").TObject<{
    revision: import("typebox").TInteger;
    subjectIds: import("typebox").TArray<import("typebox").TString>;
}>;
export declare function collectionResourceSchema(): import("typebox").TUnion<[import("typebox").TObject<{
    id: import("typebox").TString;
    membershipKind: import("typebox").TLiteral<"curated">;
    curatorAccountId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    title: import("typebox").TString;
    description: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    visibility: import("typebox").TUnion<[import("typebox").TLiteral<"private">, import("typebox").TLiteral<"unlisted">, import("typebox").TLiteral<"public">]>;
    allowedVisibilityActions: import("typebox").TOptional<import("typebox").TArray<import("typebox").TUnion<[import("typebox").TLiteral<"private">, import("typebox").TLiteral<"unlisted">, import("typebox").TLiteral<"public">]>>>;
    presentationKind: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    presentationKindSource: import("typebox").TUnion<[import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"mixed">]>;
    cover: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TObject<{
        media: import("typebox").TString;
        width: import("typebox").TInteger;
        height: import("typebox").TInteger;
        placeholder: import("typebox").TObject<{
            thumbhash: import("typebox").TString;
            color: import("typebox").TString;
        }>;
        variants: import("typebox").TArray<import("typebox").TObject<{
            format: import("typebox").TUnion<[import("typebox").TLiteral<"avif">, import("typebox").TLiteral<"webp">]>;
            width: import("typebox").TInteger;
        }>>;
        focalPoint: import("typebox").TUnion<[import("typebox").TObject<{
            x: import("typebox").TNumber;
            y: import("typebox").TNumber;
        }>, import("typebox").TNull]>;
        credit: import("typebox").TObject<{
            rightsHolder: import("typebox").TString;
            via: import("typebox").TObject<{
                name: import("typebox").TString;
                url: import("typebox").TString;
            }>;
            license: import("typebox").TString;
            obligations: import("typebox").TArray<import("typebox").TString>;
        }>;
    }>, import("typebox").TNull]>, import("typebox").TNull]>>;
    coverSource: import("typebox").TUnion<[import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"member">, import("typebox").TLiteral<"none">, import("typebox").TLiteral<"pending">]>;
    coverMediaId: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>>;
    attribution: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
        id: import("typebox").TString;
        kind: import("typebox").TUnion<[import("typebox").TLiteral<"actor">, import("typebox").TLiteral<"organization">]>;
        displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    }>, import("typebox").TObject<{
        displayName: import("typebox").TUnion<[import("typebox").TLiteral<"Deleted account">, import("typebox").TLiteral<"Deleted organization">]>;
    }>, import("typebox").TNull]>>;
    generation: import("typebox").TOptional<import("typebox").TString>;
    subjectIds: import("typebox").TOptional<import("typebox").TArray<import("typebox").TString>>;
    revision: import("typebox").TInteger;
    memberCount: import("typebox").TUnion<[import("typebox").TInteger, import("typebox").TNull]>;
    orderEpoch: import("typebox").TInteger;
    createdAt: import("typebox").TString;
    updatedAt: import("typebox").TString;
}>, import("typebox").TObject<{
    id: import("typebox").TString;
    curatorAccountId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    title: import("typebox").TString;
    description: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    visibility: import("typebox").TUnion<[import("typebox").TLiteral<"private">, import("typebox").TLiteral<"unlisted">, import("typebox").TLiteral<"public">]>;
    allowedVisibilityActions: import("typebox").TOptional<import("typebox").TArray<import("typebox").TUnion<[import("typebox").TLiteral<"private">, import("typebox").TLiteral<"unlisted">, import("typebox").TLiteral<"public">]>>>;
    presentationKind: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    presentationKindSource: import("typebox").TUnion<[import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"mixed">]>;
    cover: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TObject<{
        media: import("typebox").TString;
        width: import("typebox").TInteger;
        height: import("typebox").TInteger;
        placeholder: import("typebox").TObject<{
            thumbhash: import("typebox").TString;
            color: import("typebox").TString;
        }>;
        variants: import("typebox").TArray<import("typebox").TObject<{
            format: import("typebox").TUnion<[import("typebox").TLiteral<"avif">, import("typebox").TLiteral<"webp">]>;
            width: import("typebox").TInteger;
        }>>;
        focalPoint: import("typebox").TUnion<[import("typebox").TObject<{
            x: import("typebox").TNumber;
            y: import("typebox").TNumber;
        }>, import("typebox").TNull]>;
        credit: import("typebox").TObject<{
            rightsHolder: import("typebox").TString;
            via: import("typebox").TObject<{
                name: import("typebox").TString;
                url: import("typebox").TString;
            }>;
            license: import("typebox").TString;
            obligations: import("typebox").TArray<import("typebox").TString>;
        }>;
    }>, import("typebox").TNull]>, import("typebox").TNull]>>;
    coverSource: import("typebox").TUnion<[import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"member">, import("typebox").TLiteral<"none">, import("typebox").TLiteral<"pending">]>;
    coverMediaId: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>>;
    attribution: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
        id: import("typebox").TString;
        kind: import("typebox").TUnion<[import("typebox").TLiteral<"actor">, import("typebox").TLiteral<"organization">]>;
        displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    }>, import("typebox").TObject<{
        displayName: import("typebox").TUnion<[import("typebox").TLiteral<"Deleted account">, import("typebox").TLiteral<"Deleted organization">]>;
    }>, import("typebox").TNull]>>;
    generation: import("typebox").TOptional<import("typebox").TString>;
    subjectIds: import("typebox").TOptional<import("typebox").TArray<import("typebox").TString>>;
    revision: import("typebox").TInteger;
    membershipKind: import("typebox").TLiteral<"dynamic">;
    builtinKind: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TLiteral<"everything">, import("typebox").TLiteral<"state">, import("typebox").TLiteral<"liked">]>>;
}>, import("typebox").TObject<{
    id: import("typebox").TString;
    curatorAccountId: import("typebox").TString;
    membershipKind: import("typebox").TLiteral<"dynamic">;
    builtinKind: import("typebox").TUnion<[import("typebox").TLiteral<"everything">, import("typebox").TLiteral<"state">, import("typebox").TLiteral<"liked">]>;
    builtin: import("typebox").TUnion<[import("typebox").TObject<{
        kind: import("typebox").TLiteral<"everything">;
    }>, import("typebox").TObject<{
        kind: import("typebox").TLiteral<"liked">;
    }>, import("typebox").TObject<{
        kind: import("typebox").TLiteral<"state">;
        profileId: import("typebox").TString;
        stateSetId: import("typebox").TString;
        stateId: import("typebox").TString;
    }>]>;
    builtinLabels: import("typebox").TOptional<import("typebox").TRecord<"^.*$", import("typebox").TString>>;
    title: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    description: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    visibility: import("typebox").TUnion<[import("typebox").TLiteral<"private">, import("typebox").TLiteral<"unlisted">, import("typebox").TLiteral<"public">]>;
    allowedVisibilityActions: import("typebox").TOptional<import("typebox").TArray<import("typebox").TUnion<[import("typebox").TLiteral<"private">, import("typebox").TLiteral<"unlisted">, import("typebox").TLiteral<"public">]>>>;
    revision: import("typebox").TInteger;
    presentationKind: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    presentationKindSource: import("typebox").TUnion<[import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"mixed">]>;
    cover: import("typebox").TNull;
    coverSource: import("typebox").TUnion<[import("typebox").TLiteral<"none">, import("typebox").TLiteral<"pending">]>;
}>]>;
/** Transport only: the merged commands and reads own authorization, privacy and ordering. */
export declare function collectionRoutes(app: ReturnType<typeof createApp>, dependencies: Dependencies): import("elysia/types").AddRoute<"", "local", import("elysia").DefaultSingleton, {
    typebox: {};
    error: [{
        error: Error;
        response: {};
        passes: false;
        '~return': Response;
        '~catchAll': true;
    }];
}, {
    schema: {};
    schemas: {};
    macro: {};
    macroFn: {};
    parser: {};
    response: {};
}, {
    health: {
        get: {
            body: unknown;
            params: {};
            query: unknown;
            headers: unknown;
            response: {
                200: {
                    status: 'ok';
                };
            };
            error: never;
        };
    };
} & {
    v1: {
        libraryOperations: {
            post: {
                body: {
                    action: "set_status";
                    state: string;
                    selection: {
                        kind: "explicit";
                        targets: {
                            subjectId: string;
                        }[];
                    } | {
                        kind: "query";
                        sourceId: string;
                        filter?: string;
                        sort?: "id";
                    };
                } | {
                    action: "add_to_collection";
                    collectionId: string;
                    selection: {
                        kind: "explicit";
                        targets: {
                            subjectId: string;
                        }[];
                    } | {
                        kind: "query";
                        sourceId: string;
                        filter?: string;
                        sort?: "id";
                    };
                } | {
                    action: "remove_from_library";
                    selection: {
                        kind: "explicit";
                        targets: {
                            subjectId: string;
                        }[];
                    } | {
                        kind: "query";
                        sourceId: string;
                        filter?: string;
                        sort?: "id";
                    };
                } | {
                    action: "remove_from_collection";
                    collectionId: string;
                    selection: {
                        kind: "explicit";
                        targets: {
                            subjectId: string;
                        }[];
                    } | {
                        kind: "query";
                        sourceId: string;
                        filter?: string;
                        sort?: "id";
                    } | {
                        kind: "occurrences";
                        memberIds: string[];
                    };
                };
                params: {};
                query: unknown;
                headers: {
                    "idempotency-key": string;
                };
                response: {
                    200: {
                        operation: Readonly<{
                            id: string;
                            route: number;
                            action: import("./bulk-contract.ts").BulkAdmission['action'];
                            selectionKind: import("./bulk-contract.ts").BulkAdmission['selection']['kind'];
                            state: import("./entry-model.ts").EntryState | null;
                            collectionId: string | null;
                            selectionSource: import("./bulk-contract.ts").BulkSelectionSource | null;
                            phase: import("./bulk-contract.ts").BulkPhase;
                            selectionComplete: boolean;
                            occurrencesComplete: boolean;
                            cancelRequested: boolean;
                            counts: import("./bulk-contract.ts").BulkCounters;
                            summary: import("./bulk-contract.ts").BulkSummary | null;
                            admittedAt: string;
                            targetBoundAt: string | null;
                            expiresAt: string;
                            resultsExpireAt: string;
                            finishedAt: string | null;
                            reason: import("./bulk-contract.ts").BulkReason | null;
                        }>;
                        preparing?: never;
                    } | {
                        operation?: never;
                        preparing: true;
                    };
                    201: {
                        operation: {
                            id: string;
                            route: number;
                            action: "add_to_collection" | "remove_from_collection" | "remove_from_library" | "set_status";
                            selectionKind: "explicit" | "occurrences" | "query";
                            state: string | null;
                            collectionId: string | null;
                            selectionSource: {
                                id: string;
                                revision: number;
                                membershipKind: "curated" | "dynamic";
                                exposure: "private" | "public" | "unlisted";
                                sourceDigest: string;
                                filter: string | null;
                                sort: "id" | null;
                                scannedCandidates: number;
                                selectedSubjects: number;
                            } | null;
                            phase: "applying" | "cancelled" | "completed" | "completed_with_errors" | "discovering" | "expanding" | "expired" | "preview" | "queued" | "reconciling" | "stopped";
                            selectionComplete: boolean;
                            occurrencesComplete: boolean;
                            cancelRequested: boolean;
                            counts: {
                                scannedCandidates: number;
                                selectedSubjects: number;
                                scannedOccurrences: number;
                                capturedOccurrences: number;
                                targets: number;
                                pending: number;
                                reconciling: number;
                                applied: number;
                                no_effect: number;
                                conflict: number;
                                denied: number;
                                failed: number;
                                cancelled: number;
                            };
                            summary: {
                                changed: number;
                                unchanged: number;
                                failed: number;
                            } | null;
                            admittedAt: string;
                            targetBoundAt: string | null;
                            expiresAt: string;
                            resultsExpireAt: string;
                            finishedAt: string | null;
                            reason: "authority_lost" | "cancel_requested" | "collection_full" | "deadline" | "dependency_unavailable" | "evidence_missing" | "execution_expired" | "incarnation_mismatch" | "invalid_subject" | "missing_target" | "revision_mismatch" | "target_denied" | null;
                        };
                    };
                    202: {
                        preparing: true;
                    };
                    400: Response | {
                        type: unknown;
                        title: unknown;
                        status: number;
                        code: unknown;
                        retryable: unknown;
                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                        request_id: string;
                        detail: unknown;
                        errors: unknown;
                    };
                    403: Response | {
                        type: unknown;
                        title: unknown;
                        status: number;
                        code: unknown;
                        retryable: unknown;
                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                        request_id: string;
                        detail: unknown;
                        errors: unknown;
                    };
                    404: Response | {
                        type: unknown;
                        title: unknown;
                        status: number;
                        code: unknown;
                        retryable: unknown;
                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                        request_id: string;
                        detail: unknown;
                        errors: unknown;
                    };
                    409: Response | {
                        type: unknown;
                        title: unknown;
                        status: number;
                        code: unknown;
                        retryable: unknown;
                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                        request_id: string;
                        detail: unknown;
                        errors: unknown;
                    };
                    413: Response | {
                        type: unknown;
                        title: unknown;
                        status: number;
                        code: unknown;
                        retryable: unknown;
                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                        request_id: string;
                        detail: unknown;
                        errors: unknown;
                    };
                    422: Response | {
                        type: unknown;
                        title: unknown;
                        status: number;
                        code: unknown;
                        retryable: unknown;
                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                        request_id: string;
                        detail: unknown;
                        errors: unknown;
                    };
                    503: Response | {
                        type: unknown;
                        title: unknown;
                        status: number;
                        code: unknown;
                        retryable: unknown;
                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                        request_id: string;
                        detail: unknown;
                        errors: unknown;
                    };
                };
                error: never;
            };
        };
    };
} & {
    v1: {
        libraryOperations: {
            ":operationId": {
                get: {
                    body: unknown;
                    params: {
                        operationId: string;
                    };
                    query: unknown;
                    headers: unknown;
                    response: {
                        200: {
                            operation: {
                                id: string;
                                route: number;
                                action: "add_to_collection" | "remove_from_collection" | "remove_from_library" | "set_status";
                                selectionKind: "explicit" | "occurrences" | "query";
                                state: string | null;
                                collectionId: string | null;
                                selectionSource: {
                                    id: string;
                                    revision: number;
                                    membershipKind: "curated" | "dynamic";
                                    exposure: "private" | "public" | "unlisted";
                                    sourceDigest: string;
                                    filter: string | null;
                                    sort: "id" | null;
                                    scannedCandidates: number;
                                    selectedSubjects: number;
                                } | null;
                                phase: "applying" | "cancelled" | "completed" | "completed_with_errors" | "discovering" | "expanding" | "expired" | "preview" | "queued" | "reconciling" | "stopped";
                                selectionComplete: boolean;
                                occurrencesComplete: boolean;
                                cancelRequested: boolean;
                                counts: {
                                    scannedCandidates: number;
                                    selectedSubjects: number;
                                    scannedOccurrences: number;
                                    capturedOccurrences: number;
                                    targets: number;
                                    pending: number;
                                    reconciling: number;
                                    applied: number;
                                    no_effect: number;
                                    conflict: number;
                                    denied: number;
                                    failed: number;
                                    cancelled: number;
                                };
                                summary: {
                                    changed: number;
                                    unchanged: number;
                                    failed: number;
                                } | null;
                                admittedAt: string;
                                targetBoundAt: string | null;
                                expiresAt: string;
                                resultsExpireAt: string;
                                finishedAt: string | null;
                                reason: "authority_lost" | "cancel_requested" | "collection_full" | "deadline" | "dependency_unavailable" | "evidence_missing" | "execution_expired" | "incarnation_mismatch" | "invalid_subject" | "missing_target" | "revision_mismatch" | "target_denied" | null;
                            };
                        };
                        400: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        403: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        404: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        409: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        413: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        422: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        503: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                    };
                    error: never;
                };
            };
        };
    };
} & {
    v1: {
        libraryOperations: {
            ":operationId": {
                outcomes: {
                    get: {
                        body: unknown;
                        params: {
                            operationId: string;
                        };
                        query: {
                            limit?: number;
                            cursor?: string;
                            state?: "applied" | "cancelled" | "conflict" | "denied" | "failed" | "no_effect" | "pending" | "reconciling";
                        };
                        headers: unknown;
                        response: {
                            200: {
                                outcomes: {
                                    ordinal: string;
                                    subjectId: string | null;
                                    target: {
                                        family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                        id: string;
                                    };
                                    memberId: string | null;
                                    state: "applied" | "cancelled" | "conflict" | "denied" | "failed" | "no_effect" | "pending" | "reconciling";
                                    reason: "authority_lost" | "cancel_requested" | "collection_full" | "deadline" | "dependency_unavailable" | "evidence_missing" | "execution_expired" | "incarnation_mismatch" | "invalid_subject" | "missing_target" | "revision_mismatch" | "target_denied" | null;
                                    resultingMemberId: string | null;
                                    deletion: {
                                        deletionId: string;
                                        revision: number;
                                        restoreUntil: string;
                                    } | null;
                                    memberDeletion: {
                                        deletionId: string;
                                        revision: number;
                                        purgeAfter: string;
                                    } | null;
                                }[];
                                next: string | null;
                            };
                            400: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            403: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            404: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            409: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            413: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            422: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            503: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                        };
                        error: never;
                    };
                };
            };
        };
    };
} & {
    v1: {
        libraryOperations: {
            ":operationId": {
                $confirm: {
                    post: {
                        body: object;
                        params: {
                            operationId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                operation: {
                                    id: string;
                                    route: number;
                                    action: "add_to_collection" | "remove_from_collection" | "remove_from_library" | "set_status";
                                    selectionKind: "explicit" | "occurrences" | "query";
                                    state: string | null;
                                    collectionId: string | null;
                                    selectionSource: {
                                        id: string;
                                        revision: number;
                                        membershipKind: "curated" | "dynamic";
                                        exposure: "private" | "public" | "unlisted";
                                        sourceDigest: string;
                                        filter: string | null;
                                        sort: "id" | null;
                                        scannedCandidates: number;
                                        selectedSubjects: number;
                                    } | null;
                                    phase: "applying" | "cancelled" | "completed" | "completed_with_errors" | "discovering" | "expanding" | "expired" | "preview" | "queued" | "reconciling" | "stopped";
                                    selectionComplete: boolean;
                                    occurrencesComplete: boolean;
                                    cancelRequested: boolean;
                                    counts: {
                                        scannedCandidates: number;
                                        selectedSubjects: number;
                                        scannedOccurrences: number;
                                        capturedOccurrences: number;
                                        targets: number;
                                        pending: number;
                                        reconciling: number;
                                        applied: number;
                                        no_effect: number;
                                        conflict: number;
                                        denied: number;
                                        failed: number;
                                        cancelled: number;
                                    };
                                    summary: {
                                        changed: number;
                                        unchanged: number;
                                        failed: number;
                                    } | null;
                                    admittedAt: string;
                                    targetBoundAt: string | null;
                                    expiresAt: string;
                                    resultsExpireAt: string;
                                    finishedAt: string | null;
                                    reason: "authority_lost" | "cancel_requested" | "collection_full" | "deadline" | "dependency_unavailable" | "evidence_missing" | "execution_expired" | "incarnation_mismatch" | "invalid_subject" | "missing_target" | "revision_mismatch" | "target_denied" | null;
                                };
                            };
                            400: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            403: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            404: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            409: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            413: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            422: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            503: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                        };
                        error: never;
                    };
                };
            };
        };
    };
} & {
    v1: {
        libraryOperations: {
            ":operationId": {
                $cancel: {
                    post: {
                        body: object;
                        params: {
                            operationId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                operation: {
                                    id: string;
                                    route: number;
                                    action: "add_to_collection" | "remove_from_collection" | "remove_from_library" | "set_status";
                                    selectionKind: "explicit" | "occurrences" | "query";
                                    state: string | null;
                                    collectionId: string | null;
                                    selectionSource: {
                                        id: string;
                                        revision: number;
                                        membershipKind: "curated" | "dynamic";
                                        exposure: "private" | "public" | "unlisted";
                                        sourceDigest: string;
                                        filter: string | null;
                                        sort: "id" | null;
                                        scannedCandidates: number;
                                        selectedSubjects: number;
                                    } | null;
                                    phase: "applying" | "cancelled" | "completed" | "completed_with_errors" | "discovering" | "expanding" | "expired" | "preview" | "queued" | "reconciling" | "stopped";
                                    selectionComplete: boolean;
                                    occurrencesComplete: boolean;
                                    cancelRequested: boolean;
                                    counts: {
                                        scannedCandidates: number;
                                        selectedSubjects: number;
                                        scannedOccurrences: number;
                                        capturedOccurrences: number;
                                        targets: number;
                                        pending: number;
                                        reconciling: number;
                                        applied: number;
                                        no_effect: number;
                                        conflict: number;
                                        denied: number;
                                        failed: number;
                                        cancelled: number;
                                    };
                                    summary: {
                                        changed: number;
                                        unchanged: number;
                                        failed: number;
                                    } | null;
                                    admittedAt: string;
                                    targetBoundAt: string | null;
                                    expiresAt: string;
                                    resultsExpireAt: string;
                                    finishedAt: string | null;
                                    reason: "authority_lost" | "cancel_requested" | "collection_full" | "deadline" | "dependency_unavailable" | "evidence_missing" | "execution_expired" | "incarnation_mismatch" | "invalid_subject" | "missing_target" | "revision_mismatch" | "target_denied" | null;
                                };
                            };
                            400: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            403: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            404: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            409: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            413: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            422: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            503: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                        };
                        error: never;
                    };
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                $publish: {
                    post: {
                        body: {
                            revision: number;
                            visibility: "public" | "unlisted";
                        };
                        params: {
                            collectionId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                id: string;
                                collectionId: string;
                                visibility: "public" | "unlisted";
                                phase: "awaiting_activation" | "refused" | "staging";
                            } | {
                                id: string;
                                collectionId: string;
                                visibility: "public" | "unlisted";
                                phase: "complete";
                                publication: {
                                    generation: string;
                                };
                            };
                            202: {
                                id: string;
                                collectionId: string;
                                visibility: "public" | "unlisted";
                                phase: "awaiting_activation" | "refused" | "staging";
                            } | {
                                id: string;
                                collectionId: string;
                                visibility: "public" | "unlisted";
                                phase: "complete";
                                publication: {
                                    generation: string;
                                };
                            };
                            400: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            401: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            403: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            404: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            409: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            422: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            503: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                        };
                        error: never;
                    };
                };
            };
        };
    };
} & {
    v1: {
        collectionPublications: {
            ":id": {
                get: {
                    body: unknown;
                    params: {
                        id: string;
                    };
                    query: unknown;
                    headers: unknown;
                    response: {
                        200: {
                            id: string;
                            collectionId: string;
                            visibility: "public" | "unlisted";
                            phase: "awaiting_activation" | "refused" | "staging";
                        } | {
                            id: string;
                            collectionId: string;
                            visibility: "public" | "unlisted";
                            phase: "complete";
                            publication: {
                                generation: string;
                            };
                        };
                        400: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        401: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        403: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        404: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        409: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        422: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        503: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                    };
                    error: never;
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                $publishSelected: {
                    post: {
                        body: {
                            revision: number;
                            subjectIds: string[];
                        };
                        params: {
                            collectionId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                collection: {
                                    id: string;
                                    curatorAccountId: string | null;
                                    title: string;
                                    description: string | null;
                                    visibility: "private" | "public" | "unlisted";
                                    allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                                    presentationKind: string | null;
                                    presentationKindSource: "mixed" | "owner";
                                    cover?: {
                                        media: string;
                                        width: number;
                                        height: number;
                                        placeholder: {
                                            thumbhash: string;
                                            color: string;
                                        };
                                        variants: {
                                            format: "avif" | "webp";
                                            width: number;
                                        }[];
                                        focalPoint: {
                                            x: number;
                                            y: number;
                                        } | null;
                                        credit: {
                                            rightsHolder: string;
                                            via: {
                                                name: string;
                                                url: string;
                                            };
                                            license: string;
                                            obligations: string[];
                                        };
                                    } | null;
                                    coverSource: "member" | "none" | "owner" | "pending";
                                    coverMediaId?: string | null;
                                    attribution?: {
                                        id: string;
                                        kind: "actor" | "organization";
                                        displayName: string | null;
                                    } | {
                                        displayName: "Deleted account" | "Deleted organization";
                                    } | null;
                                    generation?: string;
                                    subjectIds?: string[];
                                    revision: number;
                                    membershipKind: "dynamic";
                                    builtinKind?: "everything" | "liked" | "state";
                                };
                                publication: {
                                    generation: string;
                                    state: "complete";
                                    itemCount: number;
                                };
                            };
                            400: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            401: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            403: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            404: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            409: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            422: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            503: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                        };
                        error: never;
                    };
                };
            };
        };
    };
} & {
    v1: {
        sitemap: {
            collections: {
                get: {
                    body: unknown;
                    params: {};
                    query: {
                        cursor?: string;
                        limit?: string | number;
                    };
                    headers: unknown;
                    response: {
                        200: {
                            items: {
                                id: string;
                                lastModified: string;
                            }[];
                            next: string | null;
                        };
                        400: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        401: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        403: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        404: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        409: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        422: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        503: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                    };
                    error: never;
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                "copy-preview": {
                    post: {
                        body: {
                            sourceRevision: number;
                            memberIds: string[];
                        };
                        params: {
                            collectionId: string;
                        };
                        query: unknown;
                        headers: unknown;
                        response: {
                            200: {
                                source: {
                                    id: string;
                                    revision: number;
                                    title: string;
                                };
                                members: {
                                    id: string;
                                    target: {
                                        family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                        id: string;
                                    };
                                    subjectId: string | null;
                                    resource?: {
                                        family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                        id: string;
                                        title: string | null;
                                        threadId?: string;
                                        post?: {
                                            authorId: string;
                                            createdAt: string;
                                            isReply: boolean;
                                        };
                                    } | null;
                                }[];
                                previewSha256: string;
                            };
                            400: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            401: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            403: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            404: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            409: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            422: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            503: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                        };
                        error: never;
                    };
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            post: {
                body: {
                    title: string;
                    description?: string | null;
                    visibility: "private" | "public" | "unlisted";
                    presentationKind?: string | null;
                    coverMediaId?: string | null;
                } | {
                    title: string;
                    description?: string | null;
                    visibility: "private";
                    copy: {
                        sourceRevision: number;
                        memberIds: string[];
                        sourceCollectionId: string;
                        previewSha256: string;
                    };
                } | {
                    title: string;
                    description?: string | null;
                    visibility: "private" | "public" | "unlisted";
                    presentationKind?: string | null;
                    coverMediaId?: string | null;
                    membershipKind: "dynamic";
                    rule: {
                        filter?: unknown;
                        geo?: unknown;
                        sort?: string;
                        source?: {
                            kind: "owner";
                        } | {
                            kind: "catalogue";
                        };
                    };
                };
                params: {};
                query: unknown;
                headers: {
                    "idempotency-key": string;
                };
                response: {
                    200: {
                        collection: {
                            presentationKind: string | null;
                            presentationKindSource: 'mixed' | 'owner';
                            cover: import("./contract/capabilities.ts").LibraryCoverSummary | null;
                            coverSource: 'owner' | 'member' | 'none' | 'pending';
                            id: string;
                            curatorAccountId: string | null;
                            title: string;
                            description: string | null;
                            visibility: import("./collection-model.ts").CollectionVisibility;
                            revision: number;
                            membershipKind: 'dynamic';
                            builtinKind?: "everything" | "liked" | "state";
                        } | {
                            presentationKind: string | null;
                            presentationKindSource: 'mixed' | 'owner';
                            cover: import("./contract/capabilities.ts").LibraryCoverSummary | null;
                            coverSource: 'owner' | 'member' | 'none' | 'pending';
                            id: string;
                            curatorAccountId: string | null;
                            title: string;
                            description: string | null;
                            visibility: import("./collection-model.ts").CollectionVisibility;
                            membershipKind: 'curated';
                            revision: number;
                            memberCount: number | null;
                            orderEpoch: number;
                            createdAt: string;
                            updatedAt: string;
                        } | {
                            presentationKind: string | null;
                            presentationKindSource: 'mixed' | 'owner';
                            cover: import("./contract/capabilities.ts").LibraryCoverSummary | null;
                            coverSource: 'owner' | 'member' | 'none' | 'pending';
                            id: string;
                            curatorAccountId: string | null;
                            title: string;
                            description: string | null;
                            visibility: import("./collection-model.ts").CollectionVisibility;
                            revision: number;
                            membershipKind: 'dynamic';
                            builtinKind?: "everything" | "liked" | "state";
                            coverMediaId: string | null;
                        } | {
                            presentationKind: string | null;
                            presentationKindSource: 'mixed' | 'owner';
                            cover: import("./contract/capabilities.ts").LibraryCoverSummary | null;
                            coverSource: 'owner' | 'member' | 'none' | 'pending';
                            id: string;
                            curatorAccountId: string | null;
                            title: string;
                            description: string | null;
                            visibility: import("./collection-model.ts").CollectionVisibility;
                            membershipKind: 'curated';
                            revision: number;
                            memberCount: number | null;
                            orderEpoch: number;
                            createdAt: string;
                            updatedAt: string;
                            coverMediaId: string | null;
                        };
                    };
                    201: {
                        collection: {
                            id: string;
                            membershipKind: "curated";
                            curatorAccountId: string | null;
                            title: string;
                            description: string | null;
                            visibility: "private" | "public" | "unlisted";
                            allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                            presentationKind: string | null;
                            presentationKindSource: "mixed" | "owner";
                            cover?: {
                                media: string;
                                width: number;
                                height: number;
                                placeholder: {
                                    thumbhash: string;
                                    color: string;
                                };
                                variants: {
                                    format: "avif" | "webp";
                                    width: number;
                                }[];
                                focalPoint: {
                                    x: number;
                                    y: number;
                                } | null;
                                credit: {
                                    rightsHolder: string;
                                    via: {
                                        name: string;
                                        url: string;
                                    };
                                    license: string;
                                    obligations: string[];
                                };
                            } | null;
                            coverSource: "member" | "none" | "owner" | "pending";
                            coverMediaId?: string | null;
                            attribution?: {
                                id: string;
                                kind: "actor" | "organization";
                                displayName: string | null;
                            } | {
                                displayName: "Deleted account" | "Deleted organization";
                            } | null;
                            generation?: string;
                            subjectIds?: string[];
                            revision: number;
                            memberCount: number | null;
                            orderEpoch: number;
                            createdAt: string;
                            updatedAt: string;
                        } | {
                            id: string;
                            curatorAccountId: string;
                            membershipKind: "dynamic";
                            builtinKind: "everything" | "liked" | "state";
                            builtin: {
                                kind: "everything";
                            } | {
                                kind: "liked";
                            } | {
                                kind: "state";
                                profileId: string;
                                stateSetId: string;
                                stateId: string;
                            };
                            builtinLabels?: Record<string, string>;
                            title: string | null;
                            description: string | null;
                            visibility: "private" | "public" | "unlisted";
                            allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                            revision: number;
                            presentationKind: string | null;
                            presentationKindSource: "mixed" | "owner";
                            cover: null;
                            coverSource: "none" | "pending";
                        } | {
                            id: string;
                            curatorAccountId: string | null;
                            title: string;
                            description: string | null;
                            visibility: "private" | "public" | "unlisted";
                            allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                            presentationKind: string | null;
                            presentationKindSource: "mixed" | "owner";
                            cover?: {
                                media: string;
                                width: number;
                                height: number;
                                placeholder: {
                                    thumbhash: string;
                                    color: string;
                                };
                                variants: {
                                    format: "avif" | "webp";
                                    width: number;
                                }[];
                                focalPoint: {
                                    x: number;
                                    y: number;
                                } | null;
                                credit: {
                                    rightsHolder: string;
                                    via: {
                                        name: string;
                                        url: string;
                                    };
                                    license: string;
                                    obligations: string[];
                                };
                            } | null;
                            coverSource: "member" | "none" | "owner" | "pending";
                            coverMediaId?: string | null;
                            attribution?: {
                                id: string;
                                kind: "actor" | "organization";
                                displayName: string | null;
                            } | {
                                displayName: "Deleted account" | "Deleted organization";
                            } | null;
                            generation?: string;
                            subjectIds?: string[];
                            revision: number;
                            membershipKind: "dynamic";
                            builtinKind?: "everything" | "liked" | "state";
                        };
                    };
                    400: Response | {
                        type: unknown;
                        title: unknown;
                        status: number;
                        code: unknown;
                        retryable: unknown;
                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                        request_id: string;
                        detail: unknown;
                        errors: unknown;
                    };
                    401: Response | {
                        type: unknown;
                        title: unknown;
                        status: number;
                        code: unknown;
                        retryable: unknown;
                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                        request_id: string;
                        detail: unknown;
                        errors: unknown;
                    };
                    403: Response | {
                        type: unknown;
                        title: unknown;
                        status: number;
                        code: unknown;
                        retryable: unknown;
                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                        request_id: string;
                        detail: unknown;
                        errors: unknown;
                    };
                    404: Response | {
                        type: unknown;
                        title: unknown;
                        status: number;
                        code: unknown;
                        retryable: unknown;
                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                        request_id: string;
                        detail: unknown;
                        errors: unknown;
                    };
                    409: Response | {
                        type: unknown;
                        title: unknown;
                        status: number;
                        code: unknown;
                        retryable: unknown;
                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                        request_id: string;
                        detail: unknown;
                        errors: unknown;
                    };
                    422: Response | {
                        type: unknown;
                        title: unknown;
                        status: number;
                        code: unknown;
                        retryable: unknown;
                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                        request_id: string;
                        detail: unknown;
                        errors: unknown;
                    };
                    503: Response | {
                        type: unknown;
                        title: unknown;
                        status: number;
                        code: unknown;
                        retryable: unknown;
                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                        request_id: string;
                        detail: unknown;
                        errors: unknown;
                    };
                };
                error: never;
            };
        };
    };
} & {
    v1: {
        collections: {
            get: {
                body: unknown;
                params: {};
                query: {
                    view?: "BASIC" | "FULL";
                    cursor?: string;
                    limit?: string | number;
                    curatorAccountId: string | null;
                    ownerManagement?: boolean;
                    title?: string;
                    destinationType?: string;
                    preview?: string | number;
                };
                headers: unknown;
                response: {
                    200: {
                        collections: ({
                            curator?: {
                                id: string;
                                handle: string | null;
                                displayName: string | null;
                            } | null;
                            id: string;
                            membershipKind: "curated";
                            curatorAccountId: string | null;
                            title: string;
                            description: string | null;
                            visibility: "private" | "public" | "unlisted";
                            allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                            presentationKind: string | null;
                            presentationKindSource: "mixed" | "owner";
                            cover?: {
                                media: string;
                                width: number;
                                height: number;
                                placeholder: {
                                    thumbhash: string;
                                    color: string;
                                };
                                variants: {
                                    format: "avif" | "webp";
                                    width: number;
                                }[];
                                focalPoint: {
                                    x: number;
                                    y: number;
                                } | null;
                                credit: {
                                    rightsHolder: string;
                                    via: {
                                        name: string;
                                        url: string;
                                    };
                                    license: string;
                                    obligations: string[];
                                };
                            } | null;
                            coverSource: "member" | "none" | "owner" | "pending";
                            coverMediaId?: string | null;
                            attribution?: {
                                id: string;
                                kind: "actor" | "organization";
                                displayName: string | null;
                            } | {
                                displayName: "Deleted account" | "Deleted organization";
                            } | null;
                            generation?: string;
                            subjectIds?: string[];
                            revision: number;
                            memberCount: number | null;
                            orderEpoch: number;
                            createdAt: string;
                            updatedAt: string;
                            previewMembers?: {
                                target: {
                                    family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                    id: string;
                                };
                                subjectId: string | null;
                                subject?: {
                                    id: string;
                                    type: string;
                                    types: string[];
                                    label: {
                                        value: string;
                                        language: string;
                                    } | null;
                                    creativeWork: boolean;
                                    cover: {
                                        media: string;
                                        width: number;
                                        height: number;
                                        placeholder: {
                                            thumbhash: string;
                                            color: string;
                                        };
                                        variants: {
                                            format: "avif" | "webp";
                                            width: number;
                                        }[];
                                        focalPoint: {
                                            x: number;
                                            y: number;
                                        } | null;
                                        credit: {
                                            rightsHolder: string;
                                            via: {
                                                name: string;
                                                url: string;
                                            };
                                            license: string;
                                            obligations: string[];
                                        };
                                    } | null;
                                };
                                resource?: {
                                    family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                    id: string;
                                    title: string | null;
                                    threadId?: string;
                                    post?: {
                                        authorId: string;
                                        createdAt: string;
                                        isReply: boolean;
                                    };
                                } | null;
                            }[];
                            previewStatus?: "pending" | "ready";
                        } | {
                            curator?: {
                                id: string;
                                handle: string | null;
                                displayName: string | null;
                            } | null;
                            id: string;
                            curatorAccountId: string;
                            membershipKind: "dynamic";
                            builtinKind: "everything" | "liked" | "state";
                            builtin: {
                                kind: "everything";
                            } | {
                                kind: "liked";
                            } | {
                                kind: "state";
                                profileId: string;
                                stateSetId: string;
                                stateId: string;
                            };
                            builtinLabels?: Record<string, string>;
                            title: string | null;
                            description: string | null;
                            visibility: "private" | "public" | "unlisted";
                            allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                            revision: number;
                            presentationKind: string | null;
                            presentationKindSource: "mixed" | "owner";
                            cover: null;
                            coverSource: "none" | "pending";
                            previewMembers?: {
                                target: {
                                    family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                    id: string;
                                };
                                subjectId: string | null;
                                subject?: {
                                    id: string;
                                    type: string;
                                    types: string[];
                                    label: {
                                        value: string;
                                        language: string;
                                    } | null;
                                    creativeWork: boolean;
                                    cover: {
                                        media: string;
                                        width: number;
                                        height: number;
                                        placeholder: {
                                            thumbhash: string;
                                            color: string;
                                        };
                                        variants: {
                                            format: "avif" | "webp";
                                            width: number;
                                        }[];
                                        focalPoint: {
                                            x: number;
                                            y: number;
                                        } | null;
                                        credit: {
                                            rightsHolder: string;
                                            via: {
                                                name: string;
                                                url: string;
                                            };
                                            license: string;
                                            obligations: string[];
                                        };
                                    } | null;
                                };
                                resource?: {
                                    family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                    id: string;
                                    title: string | null;
                                    threadId?: string;
                                    post?: {
                                        authorId: string;
                                        createdAt: string;
                                        isReply: boolean;
                                    };
                                } | null;
                            }[];
                            previewStatus?: "pending" | "ready";
                        } | {
                            curator?: {
                                id: string;
                                handle: string | null;
                                displayName: string | null;
                            } | null;
                            id: string;
                            curatorAccountId: string | null;
                            title: string;
                            description: string | null;
                            visibility: "private" | "public" | "unlisted";
                            allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                            presentationKind: string | null;
                            presentationKindSource: "mixed" | "owner";
                            cover?: {
                                media: string;
                                width: number;
                                height: number;
                                placeholder: {
                                    thumbhash: string;
                                    color: string;
                                };
                                variants: {
                                    format: "avif" | "webp";
                                    width: number;
                                }[];
                                focalPoint: {
                                    x: number;
                                    y: number;
                                } | null;
                                credit: {
                                    rightsHolder: string;
                                    via: {
                                        name: string;
                                        url: string;
                                    };
                                    license: string;
                                    obligations: string[];
                                };
                            } | null;
                            coverSource: "member" | "none" | "owner" | "pending";
                            coverMediaId?: string | null;
                            attribution?: {
                                id: string;
                                kind: "actor" | "organization";
                                displayName: string | null;
                            } | {
                                displayName: "Deleted account" | "Deleted organization";
                            } | null;
                            generation?: string;
                            subjectIds?: string[];
                            revision: number;
                            previewMembers?: {
                                target: {
                                    family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                    id: string;
                                };
                                subjectId: string | null;
                                subject?: {
                                    id: string;
                                    type: string;
                                    types: string[];
                                    label: {
                                        value: string;
                                        language: string;
                                    } | null;
                                    creativeWork: boolean;
                                    cover: {
                                        media: string;
                                        width: number;
                                        height: number;
                                        placeholder: {
                                            thumbhash: string;
                                            color: string;
                                        };
                                        variants: {
                                            format: "avif" | "webp";
                                            width: number;
                                        }[];
                                        focalPoint: {
                                            x: number;
                                            y: number;
                                        } | null;
                                        credit: {
                                            rightsHolder: string;
                                            via: {
                                                name: string;
                                                url: string;
                                            };
                                            license: string;
                                            obligations: string[];
                                        };
                                    } | null;
                                };
                                resource?: {
                                    family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                    id: string;
                                    title: string | null;
                                    threadId?: string;
                                    post?: {
                                        authorId: string;
                                        createdAt: string;
                                        isReply: boolean;
                                    };
                                } | null;
                            }[];
                            previewStatus?: "pending" | "ready";
                            membershipKind: "dynamic";
                            builtinKind?: "everything" | "liked" | "state";
                        })[];
                        next: string | null;
                        ownerManagement?: "owner";
                        ownerAccountId?: string;
                    };
                    400: Response | {
                        type: unknown;
                        title: unknown;
                        status: number;
                        code: unknown;
                        retryable: unknown;
                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                        request_id: string;
                        detail: unknown;
                        errors: unknown;
                    };
                    401: Response | {
                        type: unknown;
                        title: unknown;
                        status: number;
                        code: unknown;
                        retryable: unknown;
                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                        request_id: string;
                        detail: unknown;
                        errors: unknown;
                    };
                    403: Response | {
                        type: unknown;
                        title: unknown;
                        status: number;
                        code: unknown;
                        retryable: unknown;
                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                        request_id: string;
                        detail: unknown;
                        errors: unknown;
                    };
                    404: Response | {
                        type: unknown;
                        title: unknown;
                        status: number;
                        code: unknown;
                        retryable: unknown;
                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                        request_id: string;
                        detail: unknown;
                        errors: unknown;
                    };
                    409: Response | {
                        type: unknown;
                        title: unknown;
                        status: number;
                        code: unknown;
                        retryable: unknown;
                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                        request_id: string;
                        detail: unknown;
                        errors: unknown;
                    };
                    422: Response | {
                        type: unknown;
                        title: unknown;
                        status: number;
                        code: unknown;
                        retryable: unknown;
                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                        request_id: string;
                        detail: unknown;
                        errors: unknown;
                    };
                    503: Response | {
                        type: unknown;
                        title: unknown;
                        status: number;
                        code: unknown;
                        retryable: unknown;
                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                        request_id: string;
                        detail: unknown;
                        errors: unknown;
                    };
                };
                error: never;
            };
        };
    };
} & {
    v1: {
        accounts: {
            ":accountId": {
                collections: {
                    get: {
                        body: unknown;
                        params: {
                            accountId: string;
                        };
                        query: {
                            view?: "BASIC" | "FULL";
                            cursor?: string;
                            limit?: string | number;
                        };
                        headers: unknown;
                        response: {
                            200: {
                                collections: ({
                                    curator?: {
                                        id: string;
                                        handle: string | null;
                                        displayName: string | null;
                                    } | null;
                                    id: string;
                                    membershipKind: "curated";
                                    curatorAccountId: string | null;
                                    title: string;
                                    description: string | null;
                                    visibility: "private" | "public" | "unlisted";
                                    allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                                    presentationKind: string | null;
                                    presentationKindSource: "mixed" | "owner";
                                    cover?: {
                                        media: string;
                                        width: number;
                                        height: number;
                                        placeholder: {
                                            thumbhash: string;
                                            color: string;
                                        };
                                        variants: {
                                            format: "avif" | "webp";
                                            width: number;
                                        }[];
                                        focalPoint: {
                                            x: number;
                                            y: number;
                                        } | null;
                                        credit: {
                                            rightsHolder: string;
                                            via: {
                                                name: string;
                                                url: string;
                                            };
                                            license: string;
                                            obligations: string[];
                                        };
                                    } | null;
                                    coverSource: "member" | "none" | "owner" | "pending";
                                    coverMediaId?: string | null;
                                    attribution?: {
                                        id: string;
                                        kind: "actor" | "organization";
                                        displayName: string | null;
                                    } | {
                                        displayName: "Deleted account" | "Deleted organization";
                                    } | null;
                                    generation?: string;
                                    subjectIds?: string[];
                                    revision: number;
                                    memberCount: number | null;
                                    orderEpoch: number;
                                    createdAt: string;
                                    updatedAt: string;
                                } | {
                                    curator?: {
                                        id: string;
                                        handle: string | null;
                                        displayName: string | null;
                                    } | null;
                                    id: string;
                                    curatorAccountId: string;
                                    membershipKind: "dynamic";
                                    builtinKind: "everything" | "liked" | "state";
                                    builtin: {
                                        kind: "everything";
                                    } | {
                                        kind: "liked";
                                    } | {
                                        kind: "state";
                                        profileId: string;
                                        stateSetId: string;
                                        stateId: string;
                                    };
                                    builtinLabels?: Record<string, string>;
                                    title: string | null;
                                    description: string | null;
                                    visibility: "private" | "public" | "unlisted";
                                    allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                                    revision: number;
                                    presentationKind: string | null;
                                    presentationKindSource: "mixed" | "owner";
                                    cover: null;
                                    coverSource: "none" | "pending";
                                } | {
                                    curator?: {
                                        id: string;
                                        handle: string | null;
                                        displayName: string | null;
                                    } | null;
                                    id: string;
                                    curatorAccountId: string | null;
                                    title: string;
                                    description: string | null;
                                    visibility: "private" | "public" | "unlisted";
                                    allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                                    presentationKind: string | null;
                                    presentationKindSource: "mixed" | "owner";
                                    cover?: {
                                        media: string;
                                        width: number;
                                        height: number;
                                        placeholder: {
                                            thumbhash: string;
                                            color: string;
                                        };
                                        variants: {
                                            format: "avif" | "webp";
                                            width: number;
                                        }[];
                                        focalPoint: {
                                            x: number;
                                            y: number;
                                        } | null;
                                        credit: {
                                            rightsHolder: string;
                                            via: {
                                                name: string;
                                                url: string;
                                            };
                                            license: string;
                                            obligations: string[];
                                        };
                                    } | null;
                                    coverSource: "member" | "none" | "owner" | "pending";
                                    coverMediaId?: string | null;
                                    attribution?: {
                                        id: string;
                                        kind: "actor" | "organization";
                                        displayName: string | null;
                                    } | {
                                        displayName: "Deleted account" | "Deleted organization";
                                    } | null;
                                    generation?: string;
                                    subjectIds?: string[];
                                    revision: number;
                                    membershipKind: "dynamic";
                                    builtinKind?: "everything" | "liked" | "state";
                                })[];
                                next: string | null;
                            };
                            400: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            401: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            403: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            404: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            409: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            422: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            503: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                        };
                        error: never;
                    };
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                get: {
                    body: unknown;
                    params: {
                        collectionId: string;
                    };
                    query: {
                        view?: "BASIC" | "FULL";
                        ownerManagement?: boolean;
                    };
                    headers: unknown;
                    response: {
                        200: {
                            collection: {
                                id: string;
                                curatorAccountId: string;
                                membershipKind: "curated";
                                builtinKind: "favorites";
                                builtin: {
                                    kind: "favorites";
                                };
                                title: null;
                                description: null;
                                visibility: "private";
                                revision: 0;
                                presentationKind: null;
                                presentationKindSource: "mixed";
                                cover: null;
                                coverSource: "none";
                                memberCount: null;
                                orderEpoch: 0;
                            } | {
                                curator?: {
                                    id: string;
                                    handle: string | null;
                                    displayName: string | null;
                                } | null;
                                id: string;
                                membershipKind: "curated";
                                curatorAccountId: string | null;
                                title: string;
                                description: string | null;
                                visibility: "private" | "public" | "unlisted";
                                allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                                presentationKind: string | null;
                                presentationKindSource: "mixed" | "owner";
                                cover?: {
                                    media: string;
                                    width: number;
                                    height: number;
                                    placeholder: {
                                        thumbhash: string;
                                        color: string;
                                    };
                                    variants: {
                                        format: "avif" | "webp";
                                        width: number;
                                    }[];
                                    focalPoint: {
                                        x: number;
                                        y: number;
                                    } | null;
                                    credit: {
                                        rightsHolder: string;
                                        via: {
                                            name: string;
                                            url: string;
                                        };
                                        license: string;
                                        obligations: string[];
                                    };
                                } | null;
                                coverSource: "member" | "none" | "owner" | "pending";
                                coverMediaId?: string | null;
                                attribution?: {
                                    id: string;
                                    kind: "actor" | "organization";
                                    displayName: string | null;
                                } | {
                                    displayName: "Deleted account" | "Deleted organization";
                                } | null;
                                generation?: string;
                                subjectIds?: string[];
                                revision: number;
                                memberCount: number | null;
                                orderEpoch: number;
                                createdAt: string;
                                updatedAt: string;
                                copiedFrom?: {
                                    id: string;
                                    title: string;
                                };
                            } | {
                                curator?: {
                                    id: string;
                                    handle: string | null;
                                    displayName: string | null;
                                } | null;
                                id: string;
                                curatorAccountId: string;
                                membershipKind: "dynamic";
                                builtinKind: "everything" | "liked" | "state";
                                builtin: {
                                    kind: "everything";
                                } | {
                                    kind: "liked";
                                } | {
                                    kind: "state";
                                    profileId: string;
                                    stateSetId: string;
                                    stateId: string;
                                };
                                builtinLabels?: Record<string, string>;
                                title: string | null;
                                description: string | null;
                                visibility: "private" | "public" | "unlisted";
                                allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                                revision: number;
                                presentationKind: string | null;
                                presentationKindSource: "mixed" | "owner";
                                cover: null;
                                coverSource: "none" | "pending";
                            } | {
                                curator?: {
                                    id: string;
                                    handle: string | null;
                                    displayName: string | null;
                                } | null;
                                id: string;
                                curatorAccountId: string | null;
                                title: string;
                                description: string | null;
                                visibility: "private" | "public" | "unlisted";
                                allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                                presentationKind: string | null;
                                presentationKindSource: "mixed" | "owner";
                                cover?: {
                                    media: string;
                                    width: number;
                                    height: number;
                                    placeholder: {
                                        thumbhash: string;
                                        color: string;
                                    };
                                    variants: {
                                        format: "avif" | "webp";
                                        width: number;
                                    }[];
                                    focalPoint: {
                                        x: number;
                                        y: number;
                                    } | null;
                                    credit: {
                                        rightsHolder: string;
                                        via: {
                                            name: string;
                                            url: string;
                                        };
                                        license: string;
                                        obligations: string[];
                                    };
                                } | null;
                                coverSource: "member" | "none" | "owner" | "pending";
                                coverMediaId?: string | null;
                                attribution?: {
                                    id: string;
                                    kind: "actor" | "organization";
                                    displayName: string | null;
                                } | {
                                    displayName: "Deleted account" | "Deleted organization";
                                } | null;
                                generation?: string;
                                subjectIds?: string[];
                                revision: number;
                                membershipKind: "dynamic";
                                builtinKind?: "everything" | "liked" | "state";
                            };
                        };
                        400: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        401: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        403: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        404: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        409: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        422: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        503: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                    };
                    error: never;
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                "metadata-history": {
                    get: {
                        body: unknown;
                        params: {
                            collectionId: string;
                        };
                        query: {
                            cursor?: string;
                            limit?: string | number;
                        };
                        headers: unknown;
                        response: {
                            200: {
                                collectionId: string;
                                basis: {
                                    collectionRevision: number;
                                    curatorAccountId: string;
                                    viewerAccountId: string;
                                    authnEpoch: number;
                                    minimumAuthnEpoch: string;
                                };
                                coverage: {
                                    coverage: "complete" | "partial" | "unknown";
                                    knownFromRevision: number | null;
                                    prunedBeforeRevision: number | null;
                                };
                                items: {
                                    revision: number;
                                    recordedAt: string;
                                    changedFields: ("coverMediaId" | "description" | "presentationKind" | "title" | "visibility")[];
                                }[];
                                next: string | null;
                                actions: {
                                    review: true;
                                    reapply: false;
                                };
                            };
                            400: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            401: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            403: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            404: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            409: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            422: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            503: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                        };
                        error: never;
                    };
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                "metadata-history": {
                    ":revision": {
                        get: {
                            body: unknown;
                            params: {
                                collectionId: string;
                                revision: number;
                            };
                            query: unknown;
                            headers: unknown;
                            response: {
                                200: {
                                    collectionId: string;
                                    revision: number;
                                    recordedAt: string;
                                    changedFields: ("coverMediaId" | "description" | "presentationKind" | "title" | "visibility")[];
                                    before: {
                                        title: string;
                                        description: string | null;
                                        visibility: "private" | "public" | "unlisted";
                                        presentationKind: string | null;
                                        cover: {
                                            state: "none";
                                        } | {
                                            state: "unavailable";
                                        } | {
                                            state: "available";
                                            mediaId: string;
                                            summary: {
                                                media: string;
                                                width: number;
                                                height: number;
                                                placeholder: {
                                                    thumbhash: string;
                                                    color: string;
                                                };
                                                variants: {
                                                    format: "avif" | "webp";
                                                    width: number;
                                                }[];
                                                focalPoint: {
                                                    x: number;
                                                    y: number;
                                                } | null;
                                                credit: {
                                                    rightsHolder: string;
                                                    via: {
                                                        name: string;
                                                        url: string;
                                                    };
                                                    license: string;
                                                    obligations: string[];
                                                };
                                            } | null;
                                        };
                                    };
                                    after: {
                                        title: string;
                                        description: string | null;
                                        visibility: "private" | "public" | "unlisted";
                                        presentationKind: string | null;
                                        cover: {
                                            state: "none";
                                        } | {
                                            state: "unavailable";
                                        } | {
                                            state: "available";
                                            mediaId: string;
                                            summary: {
                                                media: string;
                                                width: number;
                                                height: number;
                                                placeholder: {
                                                    thumbhash: string;
                                                    color: string;
                                                };
                                                variants: {
                                                    format: "avif" | "webp";
                                                    width: number;
                                                }[];
                                                focalPoint: {
                                                    x: number;
                                                    y: number;
                                                } | null;
                                                credit: {
                                                    rightsHolder: string;
                                                    via: {
                                                        name: string;
                                                        url: string;
                                                    };
                                                    license: string;
                                                    obligations: string[];
                                                };
                                            } | null;
                                        };
                                    };
                                    basis: {
                                        collectionRevision: number;
                                        curatorAccountId: string;
                                        viewerAccountId: string;
                                        authnEpoch: number;
                                        minimumAuthnEpoch: string;
                                    };
                                    actions: {
                                        review: true;
                                        reapply: false;
                                    };
                                };
                                400: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                401: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                403: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                404: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                409: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                422: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                503: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                            };
                            error: never;
                        };
                    };
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                "structure-history": {
                    get: {
                        body: unknown;
                        params: {
                            collectionId: string;
                        };
                        query: {
                            limit?: string | number;
                            cursor?: string;
                        };
                        headers: unknown;
                        response: {
                            200: {
                                collectionId: string;
                                changes: {
                                    address: string;
                                    operation: "added" | "deleted" | "moved" | "note_changed" | "restored" | "transferred_in" | "transferred_out";
                                    recordedAt: string;
                                    occurrenceId: string;
                                    memberRevision: string;
                                    before: {
                                        presence: "deleted" | "live" | "not_in_collection";
                                        memberRevision: string;
                                        note: string | null;
                                        addedAt: string | null;
                                        deletedAt: string | null;
                                        placement: {
                                            state: "known";
                                            beforeMemberId: string | null;
                                            afterMemberId: string | null;
                                        } | {
                                            state: "unavailable";
                                        };
                                    } | null;
                                    after: {
                                        presence: "deleted" | "live" | "not_in_collection";
                                        memberRevision: string;
                                        note: string | null;
                                        addedAt: string | null;
                                        deletedAt: string | null;
                                        placement: {
                                            state: "known";
                                            beforeMemberId: string | null;
                                            afterMemberId: string | null;
                                        } | {
                                            state: "unavailable";
                                        };
                                    } | null;
                                    subjectContext: {
                                        state: "withheld";
                                    };
                                }[];
                                next: string | null;
                                coverage: {
                                    retainedChanges: number;
                                    firstRetainedChangeNo: string | null;
                                    latestRecordedChangeNo: string | null;
                                    hasPrunedGaps: boolean;
                                    historyBeforeTracking: "collection_created_after_installation" | "unknown_before_installation";
                                };
                                basis: {
                                    throughChangeNo: string;
                                    hadUnknownPrehistory: boolean;
                                    hadPrunedGaps: boolean;
                                };
                            };
                            400: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            401: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            403: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            404: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            409: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            422: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            503: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                        };
                        error: never;
                    };
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                "structure-history": {
                    compare: {
                        get: {
                            body: unknown;
                            params: {
                                collectionId: string;
                            };
                            query: {
                                addresses: string[];
                            };
                            headers: unknown;
                            response: {
                                200: {
                                    status: "ready" | "retired";
                                    changes: {
                                        address: string;
                                        operation: "added" | "deleted" | "moved" | "note_changed" | "restored" | "transferred_in" | "transferred_out";
                                        recordedAt: string;
                                        occurrenceId: string;
                                        memberRevision: string;
                                        before: {
                                            presence: "deleted" | "live" | "not_in_collection";
                                            memberRevision: string;
                                            note: string | null;
                                            addedAt: string | null;
                                            deletedAt: string | null;
                                            placement: {
                                                state: "known";
                                                beforeMemberId: string | null;
                                                afterMemberId: string | null;
                                            } | {
                                                state: "unavailable";
                                            };
                                        } | null;
                                        after: {
                                            presence: "deleted" | "live" | "not_in_collection";
                                            memberRevision: string;
                                            note: string | null;
                                            addedAt: string | null;
                                            deletedAt: string | null;
                                            placement: {
                                                state: "known";
                                                beforeMemberId: string | null;
                                                afterMemberId: string | null;
                                            } | {
                                                state: "unavailable";
                                            };
                                        } | null;
                                        subjectContext: {
                                            state: "withheld";
                                        };
                                    }[];
                                    coverage: {
                                        retainedChanges: number;
                                        firstRetainedChangeNo: string | null;
                                        latestRecordedChangeNo: string | null;
                                        hasPrunedGaps: boolean;
                                        historyBeforeTracking: "collection_created_after_installation" | "unknown_before_installation";
                                    };
                                    basis: {
                                        throughChangeNo: string;
                                        hadUnknownPrehistory: boolean;
                                        hadPrunedGaps: boolean;
                                    } | null;
                                };
                                400: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                401: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                403: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                404: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                409: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                422: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                503: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                            };
                            error: never;
                        };
                    };
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                rule: {
                    get: {
                        body: unknown;
                        params: {
                            collectionId: string;
                        };
                        query: unknown;
                        headers: unknown;
                        response: {
                            200: {
                                rule: {
                                    filter?: unknown;
                                    geo?: unknown;
                                    sort: "distance" | "id";
                                    source: {
                                        kind: "owner";
                                    } | {
                                        kind: "catalogue";
                                    };
                                    releaseDigest: string;
                                    revision: number;
                                    collectionRevision: number;
                                    sourceGeneration: string;
                                };
                            };
                            400: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            401: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            403: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            404: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            409: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            422: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            503: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                        };
                        error: never;
                    };
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                rule: {
                    put: {
                        body: {
                            filter?: unknown;
                            geo?: unknown;
                            sort?: string;
                            source?: {
                                kind: "owner";
                            } | {
                                kind: "catalogue";
                            };
                            revision: number;
                        };
                        params: {
                            collectionId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                collection: {
                                    id: string;
                                    membershipKind: "curated";
                                    curatorAccountId: string | null;
                                    title: string;
                                    description: string | null;
                                    visibility: "private" | "public" | "unlisted";
                                    allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                                    presentationKind: string | null;
                                    presentationKindSource: "mixed" | "owner";
                                    cover?: {
                                        media: string;
                                        width: number;
                                        height: number;
                                        placeholder: {
                                            thumbhash: string;
                                            color: string;
                                        };
                                        variants: {
                                            format: "avif" | "webp";
                                            width: number;
                                        }[];
                                        focalPoint: {
                                            x: number;
                                            y: number;
                                        } | null;
                                        credit: {
                                            rightsHolder: string;
                                            via: {
                                                name: string;
                                                url: string;
                                            };
                                            license: string;
                                            obligations: string[];
                                        };
                                    } | null;
                                    coverSource: "member" | "none" | "owner" | "pending";
                                    coverMediaId?: string | null;
                                    attribution?: {
                                        id: string;
                                        kind: "actor" | "organization";
                                        displayName: string | null;
                                    } | {
                                        displayName: "Deleted account" | "Deleted organization";
                                    } | null;
                                    generation?: string;
                                    subjectIds?: string[];
                                    revision: number;
                                    memberCount: number | null;
                                    orderEpoch: number;
                                    createdAt: string;
                                    updatedAt: string;
                                } | {
                                    id: string;
                                    curatorAccountId: string;
                                    membershipKind: "dynamic";
                                    builtinKind: "everything" | "liked" | "state";
                                    builtin: {
                                        kind: "everything";
                                    } | {
                                        kind: "liked";
                                    } | {
                                        kind: "state";
                                        profileId: string;
                                        stateSetId: string;
                                        stateId: string;
                                    };
                                    builtinLabels?: Record<string, string>;
                                    title: string | null;
                                    description: string | null;
                                    visibility: "private" | "public" | "unlisted";
                                    allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                                    revision: number;
                                    presentationKind: string | null;
                                    presentationKindSource: "mixed" | "owner";
                                    cover: null;
                                    coverSource: "none" | "pending";
                                } | {
                                    id: string;
                                    curatorAccountId: string | null;
                                    title: string;
                                    description: string | null;
                                    visibility: "private" | "public" | "unlisted";
                                    allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                                    presentationKind: string | null;
                                    presentationKindSource: "mixed" | "owner";
                                    cover?: {
                                        media: string;
                                        width: number;
                                        height: number;
                                        placeholder: {
                                            thumbhash: string;
                                            color: string;
                                        };
                                        variants: {
                                            format: "avif" | "webp";
                                            width: number;
                                        }[];
                                        focalPoint: {
                                            x: number;
                                            y: number;
                                        } | null;
                                        credit: {
                                            rightsHolder: string;
                                            via: {
                                                name: string;
                                                url: string;
                                            };
                                            license: string;
                                            obligations: string[];
                                        };
                                    } | null;
                                    coverSource: "member" | "none" | "owner" | "pending";
                                    coverMediaId?: string | null;
                                    attribution?: {
                                        id: string;
                                        kind: "actor" | "organization";
                                        displayName: string | null;
                                    } | {
                                        displayName: "Deleted account" | "Deleted organization";
                                    } | null;
                                    generation?: string;
                                    subjectIds?: string[];
                                    revision: number;
                                    membershipKind: "dynamic";
                                    builtinKind?: "everything" | "liked" | "state";
                                };
                            };
                            400: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            401: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            403: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            404: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            409: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            422: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            503: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                        };
                        error: never;
                    };
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                patch: {
                    body: {
                        revision: number;
                        title?: string;
                        description?: string | null;
                        visibility?: "private" | "public" | "unlisted";
                        presentationKind?: string | null;
                        coverMediaId?: string | null;
                    };
                    params: {
                        collectionId: string;
                    };
                    query: {
                        ownerManagement?: boolean;
                    };
                    headers: {
                        "idempotency-key": string;
                    };
                    response: {
                        200: {
                            collection: {
                                id: string;
                                membershipKind: "curated";
                                curatorAccountId: string | null;
                                title: string;
                                description: string | null;
                                visibility: "private" | "public" | "unlisted";
                                allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                                presentationKind: string | null;
                                presentationKindSource: "mixed" | "owner";
                                cover?: {
                                    media: string;
                                    width: number;
                                    height: number;
                                    placeholder: {
                                        thumbhash: string;
                                        color: string;
                                    };
                                    variants: {
                                        format: "avif" | "webp";
                                        width: number;
                                    }[];
                                    focalPoint: {
                                        x: number;
                                        y: number;
                                    } | null;
                                    credit: {
                                        rightsHolder: string;
                                        via: {
                                            name: string;
                                            url: string;
                                        };
                                        license: string;
                                        obligations: string[];
                                    };
                                } | null;
                                coverSource: "member" | "none" | "owner" | "pending";
                                coverMediaId?: string | null;
                                attribution?: {
                                    id: string;
                                    kind: "actor" | "organization";
                                    displayName: string | null;
                                } | {
                                    displayName: "Deleted account" | "Deleted organization";
                                } | null;
                                generation?: string;
                                subjectIds?: string[];
                                revision: number;
                                memberCount: number | null;
                                orderEpoch: number;
                                createdAt: string;
                                updatedAt: string;
                            } | {
                                id: string;
                                curatorAccountId: string;
                                membershipKind: "dynamic";
                                builtinKind: "everything" | "liked" | "state";
                                builtin: {
                                    kind: "everything";
                                } | {
                                    kind: "liked";
                                } | {
                                    kind: "state";
                                    profileId: string;
                                    stateSetId: string;
                                    stateId: string;
                                };
                                builtinLabels?: Record<string, string>;
                                title: string | null;
                                description: string | null;
                                visibility: "private" | "public" | "unlisted";
                                allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                                revision: number;
                                presentationKind: string | null;
                                presentationKindSource: "mixed" | "owner";
                                cover: null;
                                coverSource: "none" | "pending";
                            } | {
                                id: string;
                                curatorAccountId: string | null;
                                title: string;
                                description: string | null;
                                visibility: "private" | "public" | "unlisted";
                                allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                                presentationKind: string | null;
                                presentationKindSource: "mixed" | "owner";
                                cover?: {
                                    media: string;
                                    width: number;
                                    height: number;
                                    placeholder: {
                                        thumbhash: string;
                                        color: string;
                                    };
                                    variants: {
                                        format: "avif" | "webp";
                                        width: number;
                                    }[];
                                    focalPoint: {
                                        x: number;
                                        y: number;
                                    } | null;
                                    credit: {
                                        rightsHolder: string;
                                        via: {
                                            name: string;
                                            url: string;
                                        };
                                        license: string;
                                        obligations: string[];
                                    };
                                } | null;
                                coverSource: "member" | "none" | "owner" | "pending";
                                coverMediaId?: string | null;
                                attribution?: {
                                    id: string;
                                    kind: "actor" | "organization";
                                    displayName: string | null;
                                } | {
                                    displayName: "Deleted account" | "Deleted organization";
                                } | null;
                                generation?: string;
                                subjectIds?: string[];
                                revision: number;
                                membershipKind: "dynamic";
                                builtinKind?: "everything" | "liked" | "state";
                            };
                        };
                        400: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        401: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        403: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        404: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        409: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        422: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        503: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                    };
                    error: never;
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                delete: {
                    body: unknown;
                    params: {
                        collectionId: string;
                    };
                    query: {
                        revision: string | number;
                    };
                    headers: {
                        "idempotency-key": string;
                    };
                    response: {
                        204: void;
                        400: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        401: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        403: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        404: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        409: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        422: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                        503: Response | {
                            type: unknown;
                            title: unknown;
                            status: number;
                            code: unknown;
                            retryable: unknown;
                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                            request_id: string;
                            detail: unknown;
                            errors: unknown;
                        };
                    };
                    error: never;
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                $restore: {
                    post: {
                        body: {
                            deletionId: string;
                            revision: number;
                        };
                        params: {
                            collectionId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                collection: {
                                    id: string;
                                    membershipKind: "curated";
                                    curatorAccountId: string | null;
                                    title: string;
                                    description: string | null;
                                    visibility: "private" | "public" | "unlisted";
                                    allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                                    presentationKind: string | null;
                                    presentationKindSource: "mixed" | "owner";
                                    cover?: {
                                        media: string;
                                        width: number;
                                        height: number;
                                        placeholder: {
                                            thumbhash: string;
                                            color: string;
                                        };
                                        variants: {
                                            format: "avif" | "webp";
                                            width: number;
                                        }[];
                                        focalPoint: {
                                            x: number;
                                            y: number;
                                        } | null;
                                        credit: {
                                            rightsHolder: string;
                                            via: {
                                                name: string;
                                                url: string;
                                            };
                                            license: string;
                                            obligations: string[];
                                        };
                                    } | null;
                                    coverSource: "member" | "none" | "owner" | "pending";
                                    coverMediaId?: string | null;
                                    attribution?: {
                                        id: string;
                                        kind: "actor" | "organization";
                                        displayName: string | null;
                                    } | {
                                        displayName: "Deleted account" | "Deleted organization";
                                    } | null;
                                    generation?: string;
                                    subjectIds?: string[];
                                    revision: number;
                                    memberCount: number | null;
                                    orderEpoch: number;
                                    createdAt: string;
                                    updatedAt: string;
                                } | {
                                    id: string;
                                    curatorAccountId: string;
                                    membershipKind: "dynamic";
                                    builtinKind: "everything" | "liked" | "state";
                                    builtin: {
                                        kind: "everything";
                                    } | {
                                        kind: "liked";
                                    } | {
                                        kind: "state";
                                        profileId: string;
                                        stateSetId: string;
                                        stateId: string;
                                    };
                                    builtinLabels?: Record<string, string>;
                                    title: string | null;
                                    description: string | null;
                                    visibility: "private" | "public" | "unlisted";
                                    allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                                    revision: number;
                                    presentationKind: string | null;
                                    presentationKindSource: "mixed" | "owner";
                                    cover: null;
                                    coverSource: "none" | "pending";
                                } | {
                                    id: string;
                                    curatorAccountId: string | null;
                                    title: string;
                                    description: string | null;
                                    visibility: "private" | "public" | "unlisted";
                                    allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                                    presentationKind: string | null;
                                    presentationKindSource: "mixed" | "owner";
                                    cover?: {
                                        media: string;
                                        width: number;
                                        height: number;
                                        placeholder: {
                                            thumbhash: string;
                                            color: string;
                                        };
                                        variants: {
                                            format: "avif" | "webp";
                                            width: number;
                                        }[];
                                        focalPoint: {
                                            x: number;
                                            y: number;
                                        } | null;
                                        credit: {
                                            rightsHolder: string;
                                            via: {
                                                name: string;
                                                url: string;
                                            };
                                            license: string;
                                            obligations: string[];
                                        };
                                    } | null;
                                    coverSource: "member" | "none" | "owner" | "pending";
                                    coverMediaId?: string | null;
                                    attribution?: {
                                        id: string;
                                        kind: "actor" | "organization";
                                        displayName: string | null;
                                    } | {
                                        displayName: "Deleted account" | "Deleted organization";
                                    } | null;
                                    generation?: string;
                                    subjectIds?: string[];
                                    revision: number;
                                    membershipKind: "dynamic";
                                    builtinKind?: "everything" | "liked" | "state";
                                };
                            };
                            400: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            401: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            403: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            404: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            409: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            422: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            503: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                        };
                        error: never;
                    };
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                members: {
                    get: {
                        body: unknown;
                        params: {
                            collectionId: string;
                        };
                        query: {
                            view?: "BASIC" | "FULL";
                            cursor?: string;
                            limit?: string | number;
                            filter?: string;
                            sort?: string;
                        };
                        headers: unknown;
                        response: {
                            200: {
                                members: ({
                                    subject?: {
                                        id: string;
                                        type: string;
                                        types: string[];
                                        label: {
                                            value: string;
                                            language: string;
                                        } | null;
                                        creativeWork: boolean;
                                        cover: {
                                            media: string;
                                            width: number;
                                            height: number;
                                            placeholder: {
                                                thumbhash: string;
                                                color: string;
                                            };
                                            variants: {
                                                format: "avif" | "webp";
                                                width: number;
                                            }[];
                                            focalPoint: {
                                                x: number;
                                                y: number;
                                            } | null;
                                            credit: {
                                                rightsHolder: string;
                                                via: {
                                                    name: string;
                                                    url: string;
                                                };
                                                license: string;
                                                obligations: string[];
                                            };
                                        } | null;
                                    } | {
                                        id: string;
                                        type: string;
                                        label: string;
                                    } | null;
                                    kind: "dynamic";
                                    subjectId: string;
                                    facts?: Record<string, ({
                                        kind: "item";
                                        id: string;
                                        labels: Record<string, string>;
                                    } | {
                                        kind: "time";
                                        year: number;
                                        month?: number;
                                        day?: number;
                                    } | {
                                        kind: "quantity";
                                        amount: string;
                                        unit: string;
                                    } | {
                                        kind: "code";
                                        value: string;
                                    })[]>;
                                } | {
                                    subject?: {
                                        id: string;
                                        type: string;
                                        types: string[];
                                        label: {
                                            value: string;
                                            language: string;
                                        } | null;
                                        creativeWork: boolean;
                                        cover: {
                                            media: string;
                                            width: number;
                                            height: number;
                                            placeholder: {
                                                thumbhash: string;
                                                color: string;
                                            };
                                            variants: {
                                                format: "avif" | "webp";
                                                width: number;
                                            }[];
                                            focalPoint: {
                                                x: number;
                                                y: number;
                                            } | null;
                                            credit: {
                                                rightsHolder: string;
                                                via: {
                                                    name: string;
                                                    url: string;
                                                };
                                                license: string;
                                                obligations: string[];
                                            };
                                        } | null;
                                    } | {
                                        id: string;
                                        type: string;
                                        label: string;
                                    } | null;
                                    id: string;
                                    target: {
                                        family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                        id: string;
                                    } | null;
                                    subjectId: string | null;
                                    resource?: {
                                        family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                        id: string;
                                        title: string | null;
                                        threadId?: string;
                                        post?: {
                                            authorId: string;
                                            createdAt: string;
                                            isReply: boolean;
                                        };
                                    } | null;
                                    note: string | null;
                                    addedAt: string;
                                    facts?: Record<string, ({
                                        kind: "item";
                                        id: string;
                                        labels: Record<string, string>;
                                    } | {
                                        kind: "time";
                                        year: number;
                                        month?: number;
                                        day?: number;
                                    } | {
                                        kind: "quantity";
                                        amount: string;
                                        unit: string;
                                    } | {
                                        kind: "code";
                                        value: string;
                                    })[]>;
                                })[];
                                next: string | null;
                                viewerFacts?: ViewerPersonalActionsPage;
                            };
                            202: {
                                preparing: true;
                            };
                            400: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            401: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            403: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            404: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            409: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            422: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            503: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                        };
                        error: never;
                    };
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                members: {
                    post: {
                        body: {
                            target: {
                                family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                id: string;
                            };
                            expectedVisibility?: "private" | "public" | "unlisted";
                            note?: string | null;
                            after?: string | null;
                        };
                        params: {
                            collectionId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                member: {
                                    id: string;
                                    target: Readonly<{
                                        family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                        id: string;
                                    }>;
                                    subjectId: string | null;
                                    note: string | null;
                                    addedAt: string;
                                };
                            };
                            201: {
                                member: {
                                    id: string;
                                    target: {
                                        family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                        id: string;
                                    } | null;
                                    subjectId: string | null;
                                    resource?: {
                                        family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                        id: string;
                                        title: string | null;
                                        threadId?: string;
                                        post?: {
                                            authorId: string;
                                            createdAt: string;
                                            isReply: boolean;
                                        };
                                    } | null;
                                    note: string | null;
                                    addedAt: string;
                                };
                            };
                            400: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            401: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            403: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            404: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            409: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            422: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                            503: Response | {
                                type: unknown;
                                title: unknown;
                                status: number;
                                code: unknown;
                                retryable: unknown;
                                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                request_id: string;
                                detail: unknown;
                                errors: unknown;
                            };
                        };
                        error: never;
                    };
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                members: {
                    $batchRemove: {
                        post: {
                            body: {
                                revision: number;
                                memberIds: string[];
                            };
                            params: {
                                collectionId: string;
                            };
                            query: unknown;
                            headers: {
                                "idempotency-key": string;
                            };
                            response: {
                                200: {
                                    collection: {
                                        id: string;
                                        membershipKind: "curated";
                                        curatorAccountId: string | null;
                                        title: string;
                                        description: string | null;
                                        visibility: "private" | "public" | "unlisted";
                                        allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                                        presentationKind: string | null;
                                        presentationKindSource: "mixed" | "owner";
                                        cover?: {
                                            media: string;
                                            width: number;
                                            height: number;
                                            placeholder: {
                                                thumbhash: string;
                                                color: string;
                                            };
                                            variants: {
                                                format: "avif" | "webp";
                                                width: number;
                                            }[];
                                            focalPoint: {
                                                x: number;
                                                y: number;
                                            } | null;
                                            credit: {
                                                rightsHolder: string;
                                                via: {
                                                    name: string;
                                                    url: string;
                                                };
                                                license: string;
                                                obligations: string[];
                                            };
                                        } | null;
                                        coverSource: "member" | "none" | "owner" | "pending";
                                        coverMediaId?: string | null;
                                        attribution?: {
                                            id: string;
                                            kind: "actor" | "organization";
                                            displayName: string | null;
                                        } | {
                                            displayName: "Deleted account" | "Deleted organization";
                                        } | null;
                                        generation?: string;
                                        subjectIds?: string[];
                                        revision: number;
                                        memberCount: number | null;
                                        orderEpoch: number;
                                        createdAt: string;
                                        updatedAt: string;
                                    };
                                    removed: {
                                        memberId: string;
                                        deletionId: string;
                                        revision: number;
                                    }[];
                                };
                                400: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                401: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                403: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                404: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                409: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                422: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                503: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                            };
                            error: never;
                        };
                    };
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                members: {
                    $move: {
                        post: {
                            body: {
                                revision: number;
                                memberIds: string[];
                                destinationCollectionId: string;
                                destinationRevision: number;
                                after: string | null;
                            };
                            params: {
                                collectionId: string;
                            };
                            query: unknown;
                            headers: {
                                "idempotency-key": string;
                            };
                            response: {
                                200: {
                                    source: {
                                        id: string;
                                        membershipKind: "curated";
                                        curatorAccountId: string | null;
                                        title: string;
                                        description: string | null;
                                        visibility: "private" | "public" | "unlisted";
                                        allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                                        presentationKind: string | null;
                                        presentationKindSource: "mixed" | "owner";
                                        cover?: {
                                            media: string;
                                            width: number;
                                            height: number;
                                            placeholder: {
                                                thumbhash: string;
                                                color: string;
                                            };
                                            variants: {
                                                format: "avif" | "webp";
                                                width: number;
                                            }[];
                                            focalPoint: {
                                                x: number;
                                                y: number;
                                            } | null;
                                            credit: {
                                                rightsHolder: string;
                                                via: {
                                                    name: string;
                                                    url: string;
                                                };
                                                license: string;
                                                obligations: string[];
                                            };
                                        } | null;
                                        coverSource: "member" | "none" | "owner" | "pending";
                                        coverMediaId?: string | null;
                                        attribution?: {
                                            id: string;
                                            kind: "actor" | "organization";
                                            displayName: string | null;
                                        } | {
                                            displayName: "Deleted account" | "Deleted organization";
                                        } | null;
                                        generation?: string;
                                        subjectIds?: string[];
                                        revision: number;
                                        memberCount: number | null;
                                        orderEpoch: number;
                                        createdAt: string;
                                        updatedAt: string;
                                    };
                                    destination: {
                                        id: string;
                                        membershipKind: "curated";
                                        curatorAccountId: string | null;
                                        title: string;
                                        description: string | null;
                                        visibility: "private" | "public" | "unlisted";
                                        allowedVisibilityActions?: ("private" | "public" | "unlisted")[];
                                        presentationKind: string | null;
                                        presentationKindSource: "mixed" | "owner";
                                        cover?: {
                                            media: string;
                                            width: number;
                                            height: number;
                                            placeholder: {
                                                thumbhash: string;
                                                color: string;
                                            };
                                            variants: {
                                                format: "avif" | "webp";
                                                width: number;
                                            }[];
                                            focalPoint: {
                                                x: number;
                                                y: number;
                                            } | null;
                                            credit: {
                                                rightsHolder: string;
                                                via: {
                                                    name: string;
                                                    url: string;
                                                };
                                                license: string;
                                                obligations: string[];
                                            };
                                        } | null;
                                        coverSource: "member" | "none" | "owner" | "pending";
                                        coverMediaId?: string | null;
                                        attribution?: {
                                            id: string;
                                            kind: "actor" | "organization";
                                            displayName: string | null;
                                        } | {
                                            displayName: "Deleted account" | "Deleted organization";
                                        } | null;
                                        generation?: string;
                                        subjectIds?: string[];
                                        revision: number;
                                        memberCount: number | null;
                                        orderEpoch: number;
                                        createdAt: string;
                                        updatedAt: string;
                                    };
                                    members: {
                                        id: string;
                                        target: {
                                            family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                            id: string;
                                        } | null;
                                        subjectId: string | null;
                                        resource?: {
                                            family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                            id: string;
                                            title: string | null;
                                            threadId?: string;
                                            post?: {
                                                authorId: string;
                                                createdAt: string;
                                                isReply: boolean;
                                            };
                                        } | null;
                                        note: string | null;
                                        addedAt: string;
                                    }[];
                                };
                                400: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                401: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                403: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                404: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                409: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                422: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                503: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                            };
                            error: never;
                        };
                    };
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                members: {
                    ":memberId": {
                        get: {
                            body: unknown;
                            params: {
                                collectionId: string;
                                memberId: string;
                            };
                            query: unknown;
                            headers: unknown;
                            response: {
                                200: {
                                    collection: {
                                        id: string;
                                        title: string;
                                        revision: number;
                                    };
                                    member: {
                                        id: string;
                                        target: {
                                            family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                            id: string;
                                        } | null;
                                        subjectId: string | null;
                                        resource?: {
                                            family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                            id: string;
                                            title: string | null;
                                            threadId?: string;
                                            post?: {
                                                authorId: string;
                                                createdAt: string;
                                                isReply: boolean;
                                            };
                                        } | null;
                                        note: string | null;
                                        addedAt: string;
                                        subject?: {
                                            id: string;
                                            type: string;
                                            types: string[];
                                            label: {
                                                value: string;
                                                language: string;
                                            } | null;
                                            creativeWork: boolean;
                                            cover: {
                                                media: string;
                                                width: number;
                                                height: number;
                                                placeholder: {
                                                    thumbhash: string;
                                                    color: string;
                                                };
                                                variants: {
                                                    format: "avif" | "webp";
                                                    width: number;
                                                }[];
                                                focalPoint: {
                                                    x: number;
                                                    y: number;
                                                } | null;
                                                credit: {
                                                    rightsHolder: string;
                                                    via: {
                                                        name: string;
                                                        url: string;
                                                    };
                                                    license: string;
                                                    obligations: string[];
                                                };
                                            } | null;
                                        };
                                        facts?: Record<string, ({
                                            kind: "item";
                                            id: string;
                                            labels: Record<string, string>;
                                        } | {
                                            kind: "time";
                                            year: number;
                                            month?: number;
                                            day?: number;
                                        } | {
                                            kind: "quantity";
                                            amount: string;
                                            unit: string;
                                        } | {
                                            kind: "code";
                                            value: string;
                                        })[]>;
                                    };
                                };
                                400: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                401: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                403: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                404: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                409: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                422: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                503: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                            };
                            error: never;
                        };
                    };
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                members: {
                    ":memberId": {
                        context: {
                            get: {
                                body: unknown;
                                params: {
                                    collectionId: string;
                                    memberId: string;
                                };
                                query: unknown;
                                headers: unknown;
                                response: {
                                    200: {
                                        collection: {
                                            id: string;
                                            title: string;
                                            revision: number;
                                        };
                                        anchorMemberId: string;
                                        members: {
                                            id: string;
                                            target: {
                                                family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                                id: string;
                                            } | null;
                                            subjectId: string | null;
                                            resource?: {
                                                family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                                id: string;
                                                title: string | null;
                                                threadId?: string;
                                                post?: {
                                                    authorId: string;
                                                    createdAt: string;
                                                    isReply: boolean;
                                                };
                                            } | null;
                                            note: string | null;
                                            addedAt: string;
                                            subject?: {
                                                id: string;
                                                type: string;
                                                types: string[];
                                                label: {
                                                    value: string;
                                                    language: string;
                                                } | null;
                                                creativeWork: boolean;
                                                cover: {
                                                    media: string;
                                                    width: number;
                                                    height: number;
                                                    placeholder: {
                                                        thumbhash: string;
                                                        color: string;
                                                    };
                                                    variants: {
                                                        format: "avif" | "webp";
                                                        width: number;
                                                    }[];
                                                    focalPoint: {
                                                        x: number;
                                                        y: number;
                                                    } | null;
                                                    credit: {
                                                        rightsHolder: string;
                                                        via: {
                                                            name: string;
                                                            url: string;
                                                        };
                                                        license: string;
                                                        obligations: string[];
                                                    };
                                                } | null;
                                            };
                                            facts?: Record<string, ({
                                                kind: "item";
                                                id: string;
                                                labels: Record<string, string>;
                                            } | {
                                                kind: "time";
                                                year: number;
                                                month?: number;
                                                day?: number;
                                            } | {
                                                kind: "quantity";
                                                amount: string;
                                                unit: string;
                                            } | {
                                                kind: "code";
                                                value: string;
                                            })[]>;
                                        }[];
                                    };
                                    400: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    401: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    403: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    404: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    409: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    422: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    503: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                };
                                error: never;
                            };
                        };
                    };
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                members: {
                    ":memberId": {
                        applications: {
                            get: {
                                body: unknown;
                                params: {
                                    collectionId: string;
                                    memberId: string;
                                };
                                query: unknown;
                                headers: unknown;
                                response: {
                                    200: {
                                        appliedSubjectIds: string[];
                                    };
                                    400: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    401: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    403: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    404: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    409: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    422: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    503: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                };
                                error: never;
                            };
                        };
                    };
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                applications: {
                    ":appliedSubjectId": {
                        members: {
                            get: {
                                body: unknown;
                                params: {
                                    collectionId: string;
                                    appliedSubjectId: string;
                                };
                                query: {
                                    cursor?: string;
                                    limit?: string | number;
                                };
                                headers: unknown;
                                response: {
                                    200: {
                                        members: {
                                            id: string;
                                            target: {
                                                family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                                id: string;
                                            } | null;
                                            subjectId: string | null;
                                            resource?: {
                                                family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                                id: string;
                                                title: string | null;
                                                threadId?: string;
                                                post?: {
                                                    authorId: string;
                                                    createdAt: string;
                                                    isReply: boolean;
                                                };
                                            } | null;
                                            note: string | null;
                                            addedAt: string;
                                        }[];
                                        next: string | null;
                                    };
                                    400: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    401: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    403: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    404: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    409: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    422: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    503: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                };
                                error: never;
                            };
                        };
                    };
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                members: {
                    ":memberId": {
                        applications: {
                            ":appliedSubjectId": {
                                put: {
                                    body: unknown;
                                    params: {
                                        collectionId: string;
                                        memberId: string;
                                        appliedSubjectId: string;
                                    };
                                    query: unknown;
                                    headers: {
                                        "idempotency-key": string;
                                    };
                                    response: {
                                        200: {
                                            appliedSubjectId: string;
                                            present: boolean;
                                        };
                                        400: Response | {
                                            type: unknown;
                                            title: unknown;
                                            status: number;
                                            code: unknown;
                                            retryable: unknown;
                                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                            request_id: string;
                                            detail: unknown;
                                            errors: unknown;
                                        };
                                        401: Response | {
                                            type: unknown;
                                            title: unknown;
                                            status: number;
                                            code: unknown;
                                            retryable: unknown;
                                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                            request_id: string;
                                            detail: unknown;
                                            errors: unknown;
                                        };
                                        403: Response | {
                                            type: unknown;
                                            title: unknown;
                                            status: number;
                                            code: unknown;
                                            retryable: unknown;
                                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                            request_id: string;
                                            detail: unknown;
                                            errors: unknown;
                                        };
                                        404: Response | {
                                            type: unknown;
                                            title: unknown;
                                            status: number;
                                            code: unknown;
                                            retryable: unknown;
                                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                            request_id: string;
                                            detail: unknown;
                                            errors: unknown;
                                        };
                                        409: Response | {
                                            type: unknown;
                                            title: unknown;
                                            status: number;
                                            code: unknown;
                                            retryable: unknown;
                                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                            request_id: string;
                                            detail: unknown;
                                            errors: unknown;
                                        };
                                        422: Response | {
                                            type: unknown;
                                            title: unknown;
                                            status: number;
                                            code: unknown;
                                            retryable: unknown;
                                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                            request_id: string;
                                            detail: unknown;
                                            errors: unknown;
                                        };
                                        503: Response | {
                                            type: unknown;
                                            title: unknown;
                                            status: number;
                                            code: unknown;
                                            retryable: unknown;
                                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                            request_id: string;
                                            detail: unknown;
                                            errors: unknown;
                                        };
                                    };
                                    error: never;
                                };
                            };
                        };
                    };
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                members: {
                    ":memberId": {
                        applications: {
                            ":appliedSubjectId": {
                                delete: {
                                    body: unknown;
                                    params: {
                                        collectionId: string;
                                        memberId: string;
                                        appliedSubjectId: string;
                                    };
                                    query: unknown;
                                    headers: {
                                        "idempotency-key": string;
                                    };
                                    response: {
                                        200: {
                                            appliedSubjectId: string;
                                            present: boolean;
                                        };
                                        400: Response | {
                                            type: unknown;
                                            title: unknown;
                                            status: number;
                                            code: unknown;
                                            retryable: unknown;
                                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                            request_id: string;
                                            detail: unknown;
                                            errors: unknown;
                                        };
                                        401: Response | {
                                            type: unknown;
                                            title: unknown;
                                            status: number;
                                            code: unknown;
                                            retryable: unknown;
                                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                            request_id: string;
                                            detail: unknown;
                                            errors: unknown;
                                        };
                                        403: Response | {
                                            type: unknown;
                                            title: unknown;
                                            status: number;
                                            code: unknown;
                                            retryable: unknown;
                                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                            request_id: string;
                                            detail: unknown;
                                            errors: unknown;
                                        };
                                        404: Response | {
                                            type: unknown;
                                            title: unknown;
                                            status: number;
                                            code: unknown;
                                            retryable: unknown;
                                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                            request_id: string;
                                            detail: unknown;
                                            errors: unknown;
                                        };
                                        409: Response | {
                                            type: unknown;
                                            title: unknown;
                                            status: number;
                                            code: unknown;
                                            retryable: unknown;
                                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                            request_id: string;
                                            detail: unknown;
                                            errors: unknown;
                                        };
                                        422: Response | {
                                            type: unknown;
                                            title: unknown;
                                            status: number;
                                            code: unknown;
                                            retryable: unknown;
                                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                            request_id: string;
                                            detail: unknown;
                                            errors: unknown;
                                        };
                                        503: Response | {
                                            type: unknown;
                                            title: unknown;
                                            status: number;
                                            code: unknown;
                                            retryable: unknown;
                                            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                            request_id: string;
                                            detail: unknown;
                                            errors: unknown;
                                        };
                                    };
                                    error: never;
                                };
                            };
                        };
                    };
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                members: {
                    ":memberId": {
                        patch: {
                            body: {
                                note: string | null;
                            };
                            params: {
                                collectionId: string;
                                memberId: string;
                            };
                            query: unknown;
                            headers: {
                                "idempotency-key": string;
                            };
                            response: {
                                200: {
                                    member: {
                                        id: string;
                                        target: {
                                            family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                            id: string;
                                        } | null;
                                        subjectId: string | null;
                                        resource?: {
                                            family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                            id: string;
                                            title: string | null;
                                            threadId?: string;
                                            post?: {
                                                authorId: string;
                                                createdAt: string;
                                                isReply: boolean;
                                            };
                                        } | null;
                                        note: string | null;
                                        addedAt: string;
                                    };
                                };
                                400: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                401: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                403: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                404: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                409: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                422: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                503: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                            };
                            error: never;
                        };
                    };
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                members: {
                    ":memberId": {
                        delete: {
                            body: unknown;
                            params: {
                                collectionId: string;
                                memberId: string;
                            };
                            query: {
                                revision: number;
                            };
                            headers: {
                                "idempotency-key": string;
                            };
                            response: {
                                204: void;
                                400: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                401: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                403: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                404: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                409: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                422: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                                503: Response | {
                                    type: unknown;
                                    title: unknown;
                                    status: number;
                                    code: unknown;
                                    retryable: unknown;
                                    effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                    request_id: string;
                                    detail: unknown;
                                    errors: unknown;
                                };
                            };
                            error: never;
                        };
                    };
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                members: {
                    ":memberId": {
                        $restore: {
                            post: {
                                body: {
                                    deletionId: string;
                                    revision: number;
                                };
                                params: {
                                    collectionId: string;
                                    memberId: string;
                                };
                                query: unknown;
                                headers: {
                                    "idempotency-key": string;
                                };
                                response: {
                                    200: {
                                        member: {
                                            id: string;
                                            target: {
                                                family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                                id: string;
                                            } | null;
                                            subjectId: string | null;
                                            resource?: {
                                                family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                                id: string;
                                                title: string | null;
                                                threadId?: string;
                                                post?: {
                                                    authorId: string;
                                                    createdAt: string;
                                                    isReply: boolean;
                                                };
                                            } | null;
                                            note: string | null;
                                            addedAt: string;
                                        };
                                    };
                                    400: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    401: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    403: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    404: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    409: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    422: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    503: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                };
                                error: never;
                            };
                        };
                    };
                };
            };
        };
    };
} & {
    v1: {
        collections: {
            ":collectionId": {
                members: {
                    ":memberId": {
                        $move: {
                            post: {
                                body: {
                                    after?: string | null;
                                };
                                params: {
                                    collectionId: string;
                                    memberId: string;
                                };
                                query: unknown;
                                headers: {
                                    "idempotency-key": string;
                                };
                                response: {
                                    200: {
                                        member: {
                                            id: string;
                                            target: {
                                                family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                                id: string;
                                            } | null;
                                            subjectId: string | null;
                                            resource?: {
                                                family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                                id: string;
                                                title: string | null;
                                                threadId?: string;
                                                post?: {
                                                    authorId: string;
                                                    createdAt: string;
                                                    isReply: boolean;
                                                };
                                            } | null;
                                            note: string | null;
                                            addedAt: string;
                                        };
                                    };
                                    400: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    401: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    403: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    404: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    409: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    422: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                    503: Response | {
                                        type: unknown;
                                        title: unknown;
                                        status: number;
                                        code: unknown;
                                        retryable: unknown;
                                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                                        request_id: string;
                                        detail: unknown;
                                        errors: unknown;
                                    };
                                };
                                error: never;
                            };
                        };
                    };
                };
            };
        };
    };
}, import("elysia").DefaultEphemeral, {
    derive: {
        readonly admission: import("../http/admission.ts").Admission;
        readonly runWritePreflight: (request: Request) => Promise<void>;
        readonly job: {
            deadline: number;
            signal: AbortSignal;
            admitBy?: number;
        };
        readonly actor: import("../request/access.ts").AccountActor | {
            kind: 'anonymous';
        };
        readonly session: {
            readonly components: import("../tokens/session.ts").SessionComponent[];
            record(component: import("../tokens/session.ts").SessionComponent): void;
        };
        readonly authorize: (resource: import("../request/access.ts").Resource, permit?: import("../http/admission.ts").AdmissionYield) => Promise<import("../request/access.ts").AccessCheck>;
        readonly authorizeCommand: (resource: import("../request/access.ts").Resource, denied: () => Error) => Promise<import("../request/access.ts").AccessCommandAuthorization>;
    };
    schema: {};
    schemas: {};
    response: {};
    error: [];
}, "get", "/v1/subjects/:id/collections", import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
    params: import("typebox").TObject<{
        id: import("typebox").TString;
    }>;
    query: import("typebox").TObject<{
        view: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TLiteral<"BASIC">, import("typebox").TLiteral<"FULL">]>>;
        cursor: import("typebox").TOptional<import("typebox").TString>;
        limit: import("typebox").TOptional<Readonly<import("typebox").TUnion<[import("typebox").TNumber, import("typebox").TCodec<import("typebox").TRefine<import("typebox").TString>, number>]>>>;
    }>;
    response: {
        400: import("typebox").TObject<{
            type: import("typebox").TSchema;
            title: import("typebox").TSchema;
            status: import("typebox").TLiteral<number>;
            code: import("typebox").TSchema;
            retryable: import("typebox").TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        401: import("typebox").TObject<{
            type: import("typebox").TSchema;
            title: import("typebox").TSchema;
            status: import("typebox").TLiteral<number>;
            code: import("typebox").TSchema;
            retryable: import("typebox").TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        403: import("typebox").TObject<{
            type: import("typebox").TSchema;
            title: import("typebox").TSchema;
            status: import("typebox").TLiteral<number>;
            code: import("typebox").TSchema;
            retryable: import("typebox").TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        404: import("typebox").TObject<{
            type: import("typebox").TSchema;
            title: import("typebox").TSchema;
            status: import("typebox").TLiteral<number>;
            code: import("typebox").TSchema;
            retryable: import("typebox").TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        409: import("typebox").TObject<{
            type: import("typebox").TSchema;
            title: import("typebox").TSchema;
            status: import("typebox").TLiteral<number>;
            code: import("typebox").TSchema;
            retryable: import("typebox").TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        422: import("typebox").TObject<{
            type: import("typebox").TSchema;
            title: import("typebox").TSchema;
            status: import("typebox").TLiteral<number>;
            code: import("typebox").TSchema;
            retryable: import("typebox").TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        503: import("typebox").TObject<{
            type: import("typebox").TSchema;
            title: import("typebox").TSchema;
            status: import("typebox").TLiteral<number>;
            code: import("typebox").TSchema;
            retryable: import("typebox").TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        200: import("typebox").TObject<{
            count: import("typebox").TObject<{
                value: import("typebox").TInteger;
                exact: import("typebox").TLiteral<true>;
            }>;
            next: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            collections: import("typebox").TArray<import("typebox").TObject<{
                id: import("typebox").TString;
                curatorAccountId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                title: import("typebox").TString;
                multiplicity: import("typebox").TInteger;
            } & {
                curator: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
                    id: import("typebox").TString;
                    handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                }>, import("typebox").TNull]>>;
            }>>;
        }>;
    };
    detail: {
        operationId: string;
        'x-exposure': string;
        'x-action': string;
        'x-authority-resource-types': string[];
        security: ({
            bearerAuth: never[];
        } | {
            bearerAuth?: never;
        })[];
    } | {
        operationId: string;
        'x-exposure': string;
        'x-action': string;
        'x-resource-types': string[];
        security: ({
            bearerAuth: never[];
        } | {
            bearerAuth?: never;
        })[];
    };
}, {}, "/v1/subjects/:id/collections">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>, {}, ({ params, query, actor, admission, job }: {
    server: import("elysia").Server | null;
    redirect: import("elysia").redirect;
    set: {
        headers: import("elysia").HTTPHeaders;
        status?: number | keyof import("elysia").StatusMap;
        cookie?: Record<string, import("elysia").BaseCookie>;
        redirect?: never;
    };
    status: import("elysia").SelectiveStatus<{
        400: {
            type: unknown;
            title: unknown;
            status: number;
            code: unknown;
            retryable: unknown;
            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
            request_id: string;
            detail: unknown;
            errors: unknown;
        };
        401: {
            type: unknown;
            title: unknown;
            status: number;
            code: unknown;
            retryable: unknown;
            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
            request_id: string;
            detail: unknown;
            errors: unknown;
        };
        403: {
            type: unknown;
            title: unknown;
            status: number;
            code: unknown;
            retryable: unknown;
            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
            request_id: string;
            detail: unknown;
            errors: unknown;
        };
        404: {
            type: unknown;
            title: unknown;
            status: number;
            code: unknown;
            retryable: unknown;
            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
            request_id: string;
            detail: unknown;
            errors: unknown;
        };
        409: {
            type: unknown;
            title: unknown;
            status: number;
            code: unknown;
            retryable: unknown;
            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
            request_id: string;
            detail: unknown;
            errors: unknown;
        };
        422: {
            type: unknown;
            title: unknown;
            status: number;
            code: unknown;
            retryable: unknown;
            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
            request_id: string;
            detail: unknown;
            errors: unknown;
        };
        503: {
            type: unknown;
            title: unknown;
            status: number;
            code: unknown;
            retryable: unknown;
            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
            request_id: string;
            detail: unknown;
            errors: unknown;
        };
        200: {
            count: {
                value: number;
                exact: true;
            };
            next: string | null;
            collections: {
                curator?: {
                    id: string;
                    handle: string | null;
                    displayName: string | null;
                } | null;
                id: string;
                curatorAccountId: string | null;
                title: string;
                multiplicity: number;
            }[];
        };
    }>;
    problem: import("elysia").SelectiveProblem<{
        400: {
            type: unknown;
            title: unknown;
            status: number;
            code: unknown;
            retryable: unknown;
            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
            request_id: string;
            detail: unknown;
            errors: unknown;
        };
        401: {
            type: unknown;
            title: unknown;
            status: number;
            code: unknown;
            retryable: unknown;
            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
            request_id: string;
            detail: unknown;
            errors: unknown;
        };
        403: {
            type: unknown;
            title: unknown;
            status: number;
            code: unknown;
            retryable: unknown;
            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
            request_id: string;
            detail: unknown;
            errors: unknown;
        };
        404: {
            type: unknown;
            title: unknown;
            status: number;
            code: unknown;
            retryable: unknown;
            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
            request_id: string;
            detail: unknown;
            errors: unknown;
        };
        409: {
            type: unknown;
            title: unknown;
            status: number;
            code: unknown;
            retryable: unknown;
            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
            request_id: string;
            detail: unknown;
            errors: unknown;
        };
        422: {
            type: unknown;
            title: unknown;
            status: number;
            code: unknown;
            retryable: unknown;
            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
            request_id: string;
            detail: unknown;
            errors: unknown;
        };
        503: {
            type: unknown;
            title: unknown;
            status: number;
            code: unknown;
            retryable: unknown;
            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
            request_id: string;
            detail: unknown;
            errors: unknown;
        };
        200: {
            count: {
                value: number;
                exact: true;
            };
            next: string | null;
            collections: {
                curator?: {
                    id: string;
                    handle: string | null;
                    displayName: string | null;
                } | null;
                id: string;
                curatorAccountId: string | null;
                title: string;
                multiplicity: number;
            }[];
        };
    }>;
    defer: (fn: import("elysia/types").AfterResponseHandler<NoInfer<import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
        params: import("typebox").TObject<{
            id: import("typebox").TString;
        }>;
        query: import("typebox").TObject<{
            view: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TLiteral<"BASIC">, import("typebox").TLiteral<"FULL">]>>;
            cursor: import("typebox").TOptional<import("typebox").TString>;
            limit: import("typebox").TOptional<Readonly<import("typebox").TUnion<[import("typebox").TNumber, import("typebox").TCodec<import("typebox").TRefine<import("typebox").TString>, number>]>>>;
        }>;
        response: {
            400: import("typebox").TObject<{
                type: import("typebox").TSchema;
                title: import("typebox").TSchema;
                status: import("typebox").TLiteral<number>;
                code: import("typebox").TSchema;
                retryable: import("typebox").TSchema;
                effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
                request_id: import("typebox").TString;
                detail?: import("typebox").TOptional<import("typebox").TString>;
                errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                    pointer: import("typebox").TString;
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
                }>>>;
            }>;
            401: import("typebox").TObject<{
                type: import("typebox").TSchema;
                title: import("typebox").TSchema;
                status: import("typebox").TLiteral<number>;
                code: import("typebox").TSchema;
                retryable: import("typebox").TSchema;
                effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
                request_id: import("typebox").TString;
                detail?: import("typebox").TOptional<import("typebox").TString>;
                errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                    pointer: import("typebox").TString;
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
                }>>>;
            }>;
            403: import("typebox").TObject<{
                type: import("typebox").TSchema;
                title: import("typebox").TSchema;
                status: import("typebox").TLiteral<number>;
                code: import("typebox").TSchema;
                retryable: import("typebox").TSchema;
                effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
                request_id: import("typebox").TString;
                detail?: import("typebox").TOptional<import("typebox").TString>;
                errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                    pointer: import("typebox").TString;
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
                }>>>;
            }>;
            404: import("typebox").TObject<{
                type: import("typebox").TSchema;
                title: import("typebox").TSchema;
                status: import("typebox").TLiteral<number>;
                code: import("typebox").TSchema;
                retryable: import("typebox").TSchema;
                effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
                request_id: import("typebox").TString;
                detail?: import("typebox").TOptional<import("typebox").TString>;
                errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                    pointer: import("typebox").TString;
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
                }>>>;
            }>;
            409: import("typebox").TObject<{
                type: import("typebox").TSchema;
                title: import("typebox").TSchema;
                status: import("typebox").TLiteral<number>;
                code: import("typebox").TSchema;
                retryable: import("typebox").TSchema;
                effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
                request_id: import("typebox").TString;
                detail?: import("typebox").TOptional<import("typebox").TString>;
                errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                    pointer: import("typebox").TString;
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
                }>>>;
            }>;
            422: import("typebox").TObject<{
                type: import("typebox").TSchema;
                title: import("typebox").TSchema;
                status: import("typebox").TLiteral<number>;
                code: import("typebox").TSchema;
                retryable: import("typebox").TSchema;
                effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
                request_id: import("typebox").TString;
                detail?: import("typebox").TOptional<import("typebox").TString>;
                errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                    pointer: import("typebox").TString;
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
                }>>>;
            }>;
            503: import("typebox").TObject<{
                type: import("typebox").TSchema;
                title: import("typebox").TSchema;
                status: import("typebox").TLiteral<number>;
                code: import("typebox").TSchema;
                retryable: import("typebox").TSchema;
                effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
                request_id: import("typebox").TString;
                detail?: import("typebox").TOptional<import("typebox").TString>;
                errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                    pointer: import("typebox").TString;
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
                }>>>;
            }>;
            200: import("typebox").TObject<{
                count: import("typebox").TObject<{
                    value: import("typebox").TInteger;
                    exact: import("typebox").TLiteral<true>;
                }>;
                next: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                collections: import("typebox").TArray<import("typebox").TObject<{
                    id: import("typebox").TString;
                    curatorAccountId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    title: import("typebox").TString;
                    multiplicity: import("typebox").TInteger;
                } & {
                    curator: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
                        id: import("typebox").TString;
                        handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                        displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    }>, import("typebox").TNull]>>;
                }>>;
            }>;
        };
        detail: {
            operationId: string;
            'x-exposure': string;
            'x-action': string;
            'x-authority-resource-types': string[];
            security: ({
                bearerAuth: never[];
            } | {
                bearerAuth?: never;
            })[];
        } | {
            operationId: string;
            'x-exposure': string;
            'x-action': string;
            'x-resource-types': string[];
            security: ({
                bearerAuth: never[];
            } | {
                bearerAuth?: never;
            })[];
        };
    }, {}, "/v1/subjects/:id/collections">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>>, NoInfer<import("elysia").DefaultSingleton & {
        derive: {
            readonly admission: import("../http/admission.ts").Admission;
            readonly runWritePreflight: (request: Request) => Promise<void>;
            readonly job: {
                deadline: number;
                signal: AbortSignal;
                admitBy?: number;
            };
            readonly actor: import("../request/access.ts").AccountActor | {
                kind: 'anonymous';
            };
            readonly session: {
                readonly components: import("../tokens/session.ts").SessionComponent[];
                record(component: import("../tokens/session.ts").SessionComponent): void;
            };
            readonly authorize: (resource: import("../request/access.ts").Resource, permit?: import("../http/admission.ts").AdmissionYield) => Promise<import("../request/access.ts").AccessCheck>;
            readonly authorizeCommand: (resource: import("../request/access.ts").Resource, denied: () => Error) => Promise<import("../request/access.ts").AccessCommandAuthorization>;
        };
    }>>) => import("elysia/types").MaybePromise<void>;
    readonly path: string;
    route?: string;
    rid?: string;
    request: Request;
    store: {};
    body: unknown;
    query: {
        view?: "BASIC" | "FULL";
        cursor?: string;
        limit?: number;
    };
    params: {
        id: string;
    };
    headers: Record<string, string | undefined>;
    cookie: Record<string, import("elysia").Cookie<unknown>>;
    readonly admission: import("../http/admission.ts").Admission;
    readonly runWritePreflight: (request: Request) => Promise<void>;
    readonly job: {
        deadline: number;
        signal: AbortSignal;
        admitBy?: number;
    };
    readonly actor: import("../request/access.ts").AccountActor | {
        kind: 'anonymous';
    };
    readonly session: {
        readonly components: import("../tokens/session.ts").SessionComponent[];
        record(component: import("../tokens/session.ts").SessionComponent): void;
    };
    readonly authorize: (resource: import("../request/access.ts").Resource, permit?: import("../http/admission.ts").AdmissionYield) => Promise<import("../request/access.ts").AccessCheck>;
    readonly authorizeCommand: (resource: import("../request/access.ts").Resource, denied: () => Error) => Promise<import("../request/access.ts").AccessCommandAuthorization>;
}) => Promise<import("./collection-reads.ts").PublicCollectionPage>, {
    params: import("typebox").TObject<{
        id: import("typebox").TString;
    }>;
    query: import("typebox").TObject<{
        view: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TLiteral<"BASIC">, import("typebox").TLiteral<"FULL">]>>;
        cursor: import("typebox").TOptional<import("typebox").TString>;
        limit: import("typebox").TOptional<Readonly<import("typebox").TUnion<[import("typebox").TNumber, import("typebox").TCodec<import("typebox").TRefine<import("typebox").TString>, number>]>>>;
    }>;
    response: {
        400: import("typebox").TObject<{
            type: import("typebox").TSchema;
            title: import("typebox").TSchema;
            status: import("typebox").TLiteral<number>;
            code: import("typebox").TSchema;
            retryable: import("typebox").TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        401: import("typebox").TObject<{
            type: import("typebox").TSchema;
            title: import("typebox").TSchema;
            status: import("typebox").TLiteral<number>;
            code: import("typebox").TSchema;
            retryable: import("typebox").TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        403: import("typebox").TObject<{
            type: import("typebox").TSchema;
            title: import("typebox").TSchema;
            status: import("typebox").TLiteral<number>;
            code: import("typebox").TSchema;
            retryable: import("typebox").TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        404: import("typebox").TObject<{
            type: import("typebox").TSchema;
            title: import("typebox").TSchema;
            status: import("typebox").TLiteral<number>;
            code: import("typebox").TSchema;
            retryable: import("typebox").TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        409: import("typebox").TObject<{
            type: import("typebox").TSchema;
            title: import("typebox").TSchema;
            status: import("typebox").TLiteral<number>;
            code: import("typebox").TSchema;
            retryable: import("typebox").TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        422: import("typebox").TObject<{
            type: import("typebox").TSchema;
            title: import("typebox").TSchema;
            status: import("typebox").TLiteral<number>;
            code: import("typebox").TSchema;
            retryable: import("typebox").TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        503: import("typebox").TObject<{
            type: import("typebox").TSchema;
            title: import("typebox").TSchema;
            status: import("typebox").TLiteral<number>;
            code: import("typebox").TSchema;
            retryable: import("typebox").TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        200: import("typebox").TObject<{
            count: import("typebox").TObject<{
                value: import("typebox").TInteger;
                exact: import("typebox").TLiteral<true>;
            }>;
            next: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            collections: import("typebox").TArray<import("typebox").TObject<{
                id: import("typebox").TString;
                curatorAccountId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                title: import("typebox").TString;
                multiplicity: import("typebox").TInteger;
            } & {
                curator: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
                    id: import("typebox").TString;
                    handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                }>, import("typebox").TNull]>>;
            }>>;
        }>;
    };
    detail: {
        operationId: string;
        'x-exposure': string;
        'x-action': string;
        'x-authority-resource-types': string[];
        security: ({
            bearerAuth: never[];
        } | {
            bearerAuth?: never;
        })[];
    } | {
        operationId: string;
        'x-exposure': string;
        'x-action': string;
        'x-resource-types': string[];
        security: ({
            bearerAuth: never[];
        } | {
            bearerAuth?: never;
        })[];
    };
}>;
