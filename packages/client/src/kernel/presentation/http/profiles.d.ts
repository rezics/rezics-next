import type { PresentationProfile } from '@rezics/composition';
import type { Pool } from 'pg';
import { type createApp } from '../../http/route-metadata.ts';
import { type Access, type AccessFactory } from '../../request/access.ts';
import type { KeyRing } from '../../tokens/seal.ts';
import { pageRoutes } from './pages.ts';
export declare function profileRoutes(app: ReturnType<typeof createApp>, { pool, access, tokens, routeKey, clock, deadlineNow, bookSearch, }: {
    pool: Pool;
    access?: Access | AccessFactory;
    tokens: KeyRing;
    routeKey: Uint8Array;
    clock: () => Date;
    deadlineNow: () => number;
    bookSearch?: Parameters<typeof pageRoutes>[1]['bookSearch'];
}): import("elysia/types").AddRoute<"", "local", import("elysia").DefaultSingleton, {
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
}, import("elysia").DefaultEphemeral, {
    derive: {
        readonly admission: import("../../http/admission.ts").Admission;
        readonly runWritePreflight: (request: Request) => Promise<void>;
        readonly job: {
            deadline: number;
            signal: AbortSignal;
            admitBy?: number;
        };
        readonly actor: import("../../request/access.ts").AccountActor | {
            kind: 'anonymous';
        };
        readonly session: {
            readonly components: import("../../tokens/session.ts").SessionComponent[];
            record(component: import("../../tokens/session.ts").SessionComponent): void;
        };
        readonly authorize: (resource: import("../../request/access.ts").Resource, permit?: import("../../http/admission.ts").AdmissionYield) => Promise<import("../../request/access.ts").AccessCheck>;
        readonly authorizeCommand: (resource: import("../../request/access.ts").Resource, denied: () => Error) => Promise<import("../../request/access.ts").AccessCommandAuthorization>;
    };
    schema: {};
    schemas: {};
    response: {};
    error: [];
}, "post", "/v1/pages/$previewDraft", import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
    body: import("typebox").TUnsafe<{
        target: {
            subject: string;
            realm?: string;
            board?: string;
            view?: "appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works";
            sort?: "newest" | "oldest";
            reviewQuery?: {
                q?: string;
                reviewTagId?: string;
                ratingQuestionId?: string;
                stars?: never;
            };
        } | {
            route: string;
        } | {
            account: string;
            view?: "appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works";
        };
        languages?: string[];
        continuation?: {
            node: string;
            cursor: string;
        };
        stream?: string;
        profile: PresentationProfile;
    }>;
    query: import("typebox").TObject<{
        target: import("typebox").TOptional<import("typebox").TString>;
    }>;
    response: {
        200: import("typebox").TObject<{
            subject: import("typebox").TOptional<import("typebox").TString>;
            account: import("typebox").TOptional<import("typebox").TString>;
            context: import("typebox").TOptional<import("typebox").TObject<{
                id: import("typebox").TString;
                population: import("typebox").TUnion<[import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"global">;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"realm">;
                    id: import("typebox").TString;
                    title: import("typebox").TString;
                }>]>;
            }>>;
            continuation: import("typebox").TOptional<import("typebox").TObject<{
                node: import("typebox").TString;
                cursor: import("typebox").TString;
            }>>;
            streams: import("typebox").TOptional<import("typebox").TObject<{
                selected: import("typebox").TOptional<import("typebox").TString>;
                entries: import("typebox").TArray<import("typebox").TObject<{
                    node: import("typebox").TString;
                    property: import("typebox").TString;
                    direction: import("typebox").TUnion<[import("typebox").TLiteral<"forward">, import("typebox").TLiteral<"inverse">]>;
                }>>;
            }>>;
            profile: import("typebox").TString;
            template: import("typebox").TObject<{
                scope: import("typebox").TUnion<[import("typebox").TLiteral<"route">, import("typebox").TLiteral<"type">, import("typebox").TLiteral<"base">, import("typebox").TLiteral<"generic">]>;
                key: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            }>;
            document: import("typebox").TAny;
            views: import("typebox").TOptional<import("typebox").TArray<import("typebox").TString>>;
            catalogue: import("typebox").TOptional<import("typebox").TObject<{
                state: import("typebox").TUnion<[import("typebox").TLiteral<"released">, import("typebox").TLiteral<"unsupported">, import("typebox").TLiteral<"unavailable">]>;
                type: import("typebox").TString;
                digest: import("typebox").TOptional<import("typebox").TString>;
                definitions: import("typebox").TOptional<import("typebox").TObject<{
                    types: import("typebox").TRecord<"^.*$", import("typebox").TAny>;
                    properties: import("typebox").TRecord<"^.*$", import("typebox").TAny>;
                }>>;
                directions: import("typebox").TOptional<import("typebox").TArray<import("typebox").TUnion<[import("typebox").TObject<{
                    state: import("typebox").TLiteral<"admitted">;
                    property: import("typebox").TString;
                    direction: import("typebox").TUnion<[import("typebox").TLiteral<"forward">, import("typebox").TLiteral<"inverse">]>;
                    inverse: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    sourceTypes: import("typebox").TArray<import("typebox").TString>;
                    targetTypes: import("typebox").TArray<import("typebox").TString>;
                    viaQualifier: import("typebox").TOptional<import("typebox").TString>;
                    release: import("typebox").TString;
                    qualifiers: import("typebox").TArray<import("typebox").TObject<{
                        id: import("typebox").TString;
                        datatype: import("typebox").TString;
                        labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                    }>>;
                }>, import("typebox").TObject<{
                    state: import("typebox").TUnion<[import("typebox").TLiteral<"unsupported">, import("typebox").TLiteral<"unavailable">]>;
                    property: import("typebox").TString;
                    direction: import("typebox").TUnion<[import("typebox").TLiteral<"forward">, import("typebox").TLiteral<"inverse">]>;
                    release: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    reason: import("typebox").TUnion<[import("typebox").TLiteral<"missing-release-pin">, import("typebox").TLiteral<"stale-release">, import("typebox").TLiteral<"missing-property">, import("typebox").TLiteral<"missing-inverse">, import("typebox").TLiteral<"ambiguous-inverse">, import("typebox").TLiteral<"inapplicable-type">, import("typebox").TLiteral<"stale-descriptor">]>;
                }>]>>>;
            }>>;
            viewer: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
                state: import("typebox").TUnion<[import("typebox").TLiteral<"anonymous">, import("typebox").TLiteral<"account">]>;
                account: import("typebox").TOptional<import("typebox").TString>;
                context: import("typebox").TString;
                actions: import("typebox").TObject<{
                    statementPropose: import("typebox").TUnion<[import("typebox").TLiteral<"allowed">, import("typebox").TLiteral<"denied">, import("typebox").TLiteral<"unavailable">]>;
                }>;
            }>, import("typebox").TObject<{
                kind: import("typebox").TUnion<[import("typebox").TLiteral<"anonymous">, import("typebox").TLiteral<"account">]>;
                account: import("typebox").TOptional<import("typebox").TString>;
            }>]>>;
            reads: import("typebox").TRecord<"^.*$", import("typebox").TObject<{
                status: import("typebox").TInteger;
                body: import("typebox").TAny;
                headers: import("typebox").TOptional<import("typebox").TRecord<"^.*$", import("typebox").TString>>;
            }>>;
            meanings: import("typebox").TOptional<import("typebox").TRecord<"^.*$", import("typebox").TObject<{
                text: import("typebox").TString;
                lang: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            }>>>;
            unavailable: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                id: import("typebox").TString;
                admitted: import("typebox").TLiteral<false>;
            }>>>;
            actions: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TArray<import("typebox").TObject<{
                action: import("typebox").TString;
                operationId: import("typebox").TString;
                state: import("typebox").TUnion<[import("typebox").TLiteral<"allowed">, import("typebox").TLiteral<"denied">, import("typebox").TLiteral<"unavailable">, import("typebox").TLiteral<"unsupported">, import("typebox").TLiteral<"absent">, import("typebox").TLiteral<"withheld">]>;
            }>>, import("typebox").TObject<{
                status: import("typebox").TLiteral<"ready">;
                viewerActions: import("typebox").TArray<import("typebox").TObject<{
                    action: import("typebox").TString;
                    operations: import("typebox").TArray<import("typebox").TString>;
                }>>;
            }>, import("typebox").TObject<{
                status: import("typebox").TLiteral<"withheld">;
            }>, import("typebox").TObject<{
                status: import("typebox").TLiteral<"unavailable">;
            }>, import("typebox").TObject<{
                status: import("typebox").TLiteral<"denied">;
            }>]>>;
        } & {
            draft: import("typebox").TObject<{
                digest: import("typebox").TString;
                target: import("typebox").TUnion<[import("typebox").TObject<{
                    subject: import("typebox").TString;
                    realm: import("typebox").TOptional<import("typebox").TString>;
                    board: import("typebox").TOptional<import("typebox").TString>;
                    view: import("typebox").TOptional<import("typebox").TUnsafe<"appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works">>;
                    sort: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TLiteral<"newest">, import("typebox").TLiteral<"oldest">]>>;
                    reviewQuery: import("typebox").TOptional<import("typebox").TObject<{
                        q: import("typebox").TOptional<import("typebox").TString>;
                        reviewTagId: import("typebox").TOptional<import("typebox").TString>;
                        ratingQuestionId: import("typebox").TOptional<import("typebox").TString>;
                        stars: import("typebox").TOptional<import("typebox").TUnion<import("typebox").TLiteral<1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10>[]>>;
                    }>>;
                }>, import("typebox").TObject<{
                    route: import("typebox").TString;
                }>, import("typebox").TObject<{
                    account: import("typebox").TString;
                    view: import("typebox").TOptional<import("typebox").TUnsafe<"appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works">>;
                }>]>;
                advice: import("typebox").TLiteral<"allowed">;
            }>;
        }> & {
            headers: {
                readonly 'cache-control': import("typebox").TString;
            };
        };
        202: import("typebox").TObject<{
            preparing: import("typebox").TLiteral<true>;
        }> & {
            headers: {
                readonly 'retry-after': import("typebox").TString;
            };
        };
        308: import("typebox").TObject<{
            redirect: import("typebox").TObject<{
                from: import("typebox").TString;
                to: import("typebox").TString;
            }>;
        }> & {
            headers: {
                readonly location: import("typebox").TString;
            };
        };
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
    };
    detail: {
        operationId: string;
        summary: string;
        requestBody: {
            required: true;
            content: {
                'application/json': {
                    schema: import("openapi-types").OpenAPIV3.SchemaObject;
                };
            };
        };
        'x-read-only': boolean;
        'x-exposure': string;
        'x-action': string;
        security: ({
            bearerAuth: never[];
        } | {
            bearerAuth?: never;
        })[];
    };
}, {}, "/v1/pages/$previewDraft">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>, {}, ({ body: envelope, request: callerRequest, authorize, admission, job, actor: caller, session: requestSession, set, }: {
    server: import("elysia").Server | null;
    redirect: import("elysia").redirect;
    set: {
        headers: import("elysia").HTTPHeaders;
        status?: number | keyof import("elysia").StatusMap;
        cookie?: Record<string, import("elysia").BaseCookie>;
        redirect?: never;
    };
    status: import("elysia").SelectiveStatus<{
        200: {
            subject?: string;
            account?: string;
            context?: {
                id: string;
                population: {
                    kind: "global";
                } | {
                    kind: "realm";
                    id: string;
                    title: string;
                };
            };
            continuation?: {
                node: string;
                cursor: string;
            };
            streams?: {
                selected?: string;
                entries: {
                    node: string;
                    property: string;
                    direction: "forward" | "inverse";
                }[];
            };
            profile: string;
            template: {
                scope: "base" | "generic" | "route" | "type";
                key: string | null;
            };
            document: any;
            views?: string[];
            catalogue?: {
                state: "released" | "unavailable" | "unsupported";
                type: string;
                digest?: string;
                definitions?: {
                    types: Record<string, any>;
                    properties: Record<string, any>;
                };
                directions?: ({
                    state: "admitted";
                    property: string;
                    direction: "forward" | "inverse";
                    inverse: string | null;
                    sourceTypes: string[];
                    targetTypes: string[];
                    viaQualifier?: string;
                    release: string;
                    qualifiers: {
                        id: string;
                        datatype: string;
                        labels: Record<string, string>;
                    }[];
                } | {
                    state: "unavailable" | "unsupported";
                    property: string;
                    direction: "forward" | "inverse";
                    release: string | null;
                    reason: "ambiguous-inverse" | "inapplicable-type" | "missing-inverse" | "missing-property" | "missing-release-pin" | "stale-descriptor" | "stale-release";
                })[];
            };
            viewer?: {
                state: "account" | "anonymous";
                account?: string;
                context: string;
                actions: {
                    statementPropose: "allowed" | "denied" | "unavailable";
                };
            } | {
                kind: "account" | "anonymous";
                account?: string;
            };
            reads: Record<string, {
                status: number;
                body: any;
                headers?: Record<string, string>;
            }>;
            meanings?: Record<string, {
                text: string;
                lang: string | null;
            }>;
            unavailable?: {
                id: string;
                admitted: false;
            }[];
            actions?: {
                action: string;
                operationId: string;
                state: "absent" | "allowed" | "denied" | "unavailable" | "unsupported" | "withheld";
            }[] | {
                status: "ready";
                viewerActions: {
                    action: string;
                    operations: string[];
                }[];
            } | {
                status: "withheld";
            } | {
                status: "unavailable";
            } | {
                status: "denied";
            };
            draft: {
                digest: string;
                target: {
                    subject: string;
                    realm?: string;
                    board?: string;
                    view?: "appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works";
                    sort?: "newest" | "oldest";
                    reviewQuery?: {
                        q?: string;
                        reviewTagId?: string;
                        ratingQuestionId?: string;
                        stars?: never;
                    };
                } | {
                    route: string;
                } | {
                    account: string;
                    view?: "appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works";
                };
                advice: "allowed";
            };
        };
        202: {
            preparing: true;
        };
        308: {
            redirect: {
                from: string;
                to: string;
            };
        };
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
    }>;
    problem: import("elysia").SelectiveProblem<{
        200: {
            subject?: string;
            account?: string;
            context?: {
                id: string;
                population: {
                    kind: "global";
                } | {
                    kind: "realm";
                    id: string;
                    title: string;
                };
            };
            continuation?: {
                node: string;
                cursor: string;
            };
            streams?: {
                selected?: string;
                entries: {
                    node: string;
                    property: string;
                    direction: "forward" | "inverse";
                }[];
            };
            profile: string;
            template: {
                scope: "base" | "generic" | "route" | "type";
                key: string | null;
            };
            document: any;
            views?: string[];
            catalogue?: {
                state: "released" | "unavailable" | "unsupported";
                type: string;
                digest?: string;
                definitions?: {
                    types: Record<string, any>;
                    properties: Record<string, any>;
                };
                directions?: ({
                    state: "admitted";
                    property: string;
                    direction: "forward" | "inverse";
                    inverse: string | null;
                    sourceTypes: string[];
                    targetTypes: string[];
                    viaQualifier?: string;
                    release: string;
                    qualifiers: {
                        id: string;
                        datatype: string;
                        labels: Record<string, string>;
                    }[];
                } | {
                    state: "unavailable" | "unsupported";
                    property: string;
                    direction: "forward" | "inverse";
                    release: string | null;
                    reason: "ambiguous-inverse" | "inapplicable-type" | "missing-inverse" | "missing-property" | "missing-release-pin" | "stale-descriptor" | "stale-release";
                })[];
            };
            viewer?: {
                state: "account" | "anonymous";
                account?: string;
                context: string;
                actions: {
                    statementPropose: "allowed" | "denied" | "unavailable";
                };
            } | {
                kind: "account" | "anonymous";
                account?: string;
            };
            reads: Record<string, {
                status: number;
                body: any;
                headers?: Record<string, string>;
            }>;
            meanings?: Record<string, {
                text: string;
                lang: string | null;
            }>;
            unavailable?: {
                id: string;
                admitted: false;
            }[];
            actions?: {
                action: string;
                operationId: string;
                state: "absent" | "allowed" | "denied" | "unavailable" | "unsupported" | "withheld";
            }[] | {
                status: "ready";
                viewerActions: {
                    action: string;
                    operations: string[];
                }[];
            } | {
                status: "withheld";
            } | {
                status: "unavailable";
            } | {
                status: "denied";
            };
            draft: {
                digest: string;
                target: {
                    subject: string;
                    realm?: string;
                    board?: string;
                    view?: "appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works";
                    sort?: "newest" | "oldest";
                    reviewQuery?: {
                        q?: string;
                        reviewTagId?: string;
                        ratingQuestionId?: string;
                        stars?: never;
                    };
                } | {
                    route: string;
                } | {
                    account: string;
                    view?: "appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works";
                };
                advice: "allowed";
            };
        };
        202: {
            preparing: true;
        };
        308: {
            redirect: {
                from: string;
                to: string;
            };
        };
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
    }>;
    defer: (fn: import("elysia/types").AfterResponseHandler<NoInfer<import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
        body: import("typebox").TUnsafe<{
            target: {
                subject: string;
                realm?: string;
                board?: string;
                view?: "appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works";
                sort?: "newest" | "oldest";
                reviewQuery?: {
                    q?: string;
                    reviewTagId?: string;
                    ratingQuestionId?: string;
                    stars?: never;
                };
            } | {
                route: string;
            } | {
                account: string;
                view?: "appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works";
            };
            languages?: string[];
            continuation?: {
                node: string;
                cursor: string;
            };
            stream?: string;
            profile: PresentationProfile;
        }>;
        query: import("typebox").TObject<{
            target: import("typebox").TOptional<import("typebox").TString>;
        }>;
        response: {
            200: import("typebox").TObject<{
                subject: import("typebox").TOptional<import("typebox").TString>;
                account: import("typebox").TOptional<import("typebox").TString>;
                context: import("typebox").TOptional<import("typebox").TObject<{
                    id: import("typebox").TString;
                    population: import("typebox").TUnion<[import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"global">;
                    }>, import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"realm">;
                        id: import("typebox").TString;
                        title: import("typebox").TString;
                    }>]>;
                }>>;
                continuation: import("typebox").TOptional<import("typebox").TObject<{
                    node: import("typebox").TString;
                    cursor: import("typebox").TString;
                }>>;
                streams: import("typebox").TOptional<import("typebox").TObject<{
                    selected: import("typebox").TOptional<import("typebox").TString>;
                    entries: import("typebox").TArray<import("typebox").TObject<{
                        node: import("typebox").TString;
                        property: import("typebox").TString;
                        direction: import("typebox").TUnion<[import("typebox").TLiteral<"forward">, import("typebox").TLiteral<"inverse">]>;
                    }>>;
                }>>;
                profile: import("typebox").TString;
                template: import("typebox").TObject<{
                    scope: import("typebox").TUnion<[import("typebox").TLiteral<"route">, import("typebox").TLiteral<"type">, import("typebox").TLiteral<"base">, import("typebox").TLiteral<"generic">]>;
                    key: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                }>;
                document: import("typebox").TAny;
                views: import("typebox").TOptional<import("typebox").TArray<import("typebox").TString>>;
                catalogue: import("typebox").TOptional<import("typebox").TObject<{
                    state: import("typebox").TUnion<[import("typebox").TLiteral<"released">, import("typebox").TLiteral<"unsupported">, import("typebox").TLiteral<"unavailable">]>;
                    type: import("typebox").TString;
                    digest: import("typebox").TOptional<import("typebox").TString>;
                    definitions: import("typebox").TOptional<import("typebox").TObject<{
                        types: import("typebox").TRecord<"^.*$", import("typebox").TAny>;
                        properties: import("typebox").TRecord<"^.*$", import("typebox").TAny>;
                    }>>;
                    directions: import("typebox").TOptional<import("typebox").TArray<import("typebox").TUnion<[import("typebox").TObject<{
                        state: import("typebox").TLiteral<"admitted">;
                        property: import("typebox").TString;
                        direction: import("typebox").TUnion<[import("typebox").TLiteral<"forward">, import("typebox").TLiteral<"inverse">]>;
                        inverse: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                        sourceTypes: import("typebox").TArray<import("typebox").TString>;
                        targetTypes: import("typebox").TArray<import("typebox").TString>;
                        viaQualifier: import("typebox").TOptional<import("typebox").TString>;
                        release: import("typebox").TString;
                        qualifiers: import("typebox").TArray<import("typebox").TObject<{
                            id: import("typebox").TString;
                            datatype: import("typebox").TString;
                            labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                        }>>;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TUnion<[import("typebox").TLiteral<"unsupported">, import("typebox").TLiteral<"unavailable">]>;
                        property: import("typebox").TString;
                        direction: import("typebox").TUnion<[import("typebox").TLiteral<"forward">, import("typebox").TLiteral<"inverse">]>;
                        release: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                        reason: import("typebox").TUnion<[import("typebox").TLiteral<"missing-release-pin">, import("typebox").TLiteral<"stale-release">, import("typebox").TLiteral<"missing-property">, import("typebox").TLiteral<"missing-inverse">, import("typebox").TLiteral<"ambiguous-inverse">, import("typebox").TLiteral<"inapplicable-type">, import("typebox").TLiteral<"stale-descriptor">]>;
                    }>]>>>;
                }>>;
                viewer: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
                    state: import("typebox").TUnion<[import("typebox").TLiteral<"anonymous">, import("typebox").TLiteral<"account">]>;
                    account: import("typebox").TOptional<import("typebox").TString>;
                    context: import("typebox").TString;
                    actions: import("typebox").TObject<{
                        statementPropose: import("typebox").TUnion<[import("typebox").TLiteral<"allowed">, import("typebox").TLiteral<"denied">, import("typebox").TLiteral<"unavailable">]>;
                    }>;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TUnion<[import("typebox").TLiteral<"anonymous">, import("typebox").TLiteral<"account">]>;
                    account: import("typebox").TOptional<import("typebox").TString>;
                }>]>>;
                reads: import("typebox").TRecord<"^.*$", import("typebox").TObject<{
                    status: import("typebox").TInteger;
                    body: import("typebox").TAny;
                    headers: import("typebox").TOptional<import("typebox").TRecord<"^.*$", import("typebox").TString>>;
                }>>;
                meanings: import("typebox").TOptional<import("typebox").TRecord<"^.*$", import("typebox").TObject<{
                    text: import("typebox").TString;
                    lang: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                }>>>;
                unavailable: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                    id: import("typebox").TString;
                    admitted: import("typebox").TLiteral<false>;
                }>>>;
                actions: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TArray<import("typebox").TObject<{
                    action: import("typebox").TString;
                    operationId: import("typebox").TString;
                    state: import("typebox").TUnion<[import("typebox").TLiteral<"allowed">, import("typebox").TLiteral<"denied">, import("typebox").TLiteral<"unavailable">, import("typebox").TLiteral<"unsupported">, import("typebox").TLiteral<"absent">, import("typebox").TLiteral<"withheld">]>;
                }>>, import("typebox").TObject<{
                    status: import("typebox").TLiteral<"ready">;
                    viewerActions: import("typebox").TArray<import("typebox").TObject<{
                        action: import("typebox").TString;
                        operations: import("typebox").TArray<import("typebox").TString>;
                    }>>;
                }>, import("typebox").TObject<{
                    status: import("typebox").TLiteral<"withheld">;
                }>, import("typebox").TObject<{
                    status: import("typebox").TLiteral<"unavailable">;
                }>, import("typebox").TObject<{
                    status: import("typebox").TLiteral<"denied">;
                }>]>>;
            } & {
                draft: import("typebox").TObject<{
                    digest: import("typebox").TString;
                    target: import("typebox").TUnion<[import("typebox").TObject<{
                        subject: import("typebox").TString;
                        realm: import("typebox").TOptional<import("typebox").TString>;
                        board: import("typebox").TOptional<import("typebox").TString>;
                        view: import("typebox").TOptional<import("typebox").TUnsafe<"appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works">>;
                        sort: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TLiteral<"newest">, import("typebox").TLiteral<"oldest">]>>;
                        reviewQuery: import("typebox").TOptional<import("typebox").TObject<{
                            q: import("typebox").TOptional<import("typebox").TString>;
                            reviewTagId: import("typebox").TOptional<import("typebox").TString>;
                            ratingQuestionId: import("typebox").TOptional<import("typebox").TString>;
                            stars: import("typebox").TOptional<import("typebox").TUnion<import("typebox").TLiteral<1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10>[]>>;
                        }>>;
                    }>, import("typebox").TObject<{
                        route: import("typebox").TString;
                    }>, import("typebox").TObject<{
                        account: import("typebox").TString;
                        view: import("typebox").TOptional<import("typebox").TUnsafe<"appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works">>;
                    }>]>;
                    advice: import("typebox").TLiteral<"allowed">;
                }>;
            }> & {
                headers: {
                    readonly 'cache-control': import("typebox").TString;
                };
            };
            202: import("typebox").TObject<{
                preparing: import("typebox").TLiteral<true>;
            }> & {
                headers: {
                    readonly 'retry-after': import("typebox").TString;
                };
            };
            308: import("typebox").TObject<{
                redirect: import("typebox").TObject<{
                    from: import("typebox").TString;
                    to: import("typebox").TString;
                }>;
            }> & {
                headers: {
                    readonly location: import("typebox").TString;
                };
            };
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
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
                }>>>;
            }>;
        };
        detail: {
            operationId: string;
            summary: string;
            requestBody: {
                required: true;
                content: {
                    'application/json': {
                        schema: import("openapi-types").OpenAPIV3.SchemaObject;
                    };
                };
            };
            'x-read-only': boolean;
            'x-exposure': string;
            'x-action': string;
            security: ({
                bearerAuth: never[];
            } | {
                bearerAuth?: never;
            })[];
        };
    }, {}, "/v1/pages/$previewDraft">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>>, NoInfer<import("elysia").DefaultSingleton & {
        derive: {
            readonly admission: import("../../http/admission.ts").Admission;
            readonly runWritePreflight: (request: Request) => Promise<void>;
            readonly job: {
                deadline: number;
                signal: AbortSignal;
                admitBy?: number;
            };
            readonly actor: import("../../request/access.ts").AccountActor | {
                kind: 'anonymous';
            };
            readonly session: {
                readonly components: import("../../tokens/session.ts").SessionComponent[];
                record(component: import("../../tokens/session.ts").SessionComponent): void;
            };
            readonly authorize: (resource: import("../../request/access.ts").Resource, permit?: import("../../http/admission.ts").AdmissionYield) => Promise<import("../../request/access.ts").AccessCheck>;
            readonly authorizeCommand: (resource: import("../../request/access.ts").Resource, denied: () => Error) => Promise<import("../../request/access.ts").AccessCommandAuthorization>;
        };
    }>>) => import("elysia/types").MaybePromise<void>;
    readonly path: string;
    route?: string;
    rid?: string;
    request: Request;
    store: {};
    body: {
        target: {
            subject: string;
            realm?: string;
            board?: string;
            view?: "appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works";
            sort?: "newest" | "oldest";
            reviewQuery?: {
                q?: string;
                reviewTagId?: string;
                ratingQuestionId?: string;
                stars?: never;
            };
        } | {
            route: string;
        } | {
            account: string;
            view?: "appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works";
        };
        languages?: string[];
        continuation?: {
            node: string;
            cursor: string;
        };
        stream?: string;
        profile: PresentationProfile;
    };
    query: {
        target?: string;
    };
    params: {};
    headers: Record<string, string | undefined>;
    cookie: Record<string, import("elysia").Cookie<unknown>>;
    readonly admission: import("../../http/admission.ts").Admission;
    readonly runWritePreflight: (request: Request) => Promise<void>;
    readonly job: {
        deadline: number;
        signal: AbortSignal;
        admitBy?: number;
    };
    readonly actor: import("../../request/access.ts").AccountActor | {
        kind: 'anonymous';
    };
    readonly session: {
        readonly components: import("../../tokens/session.ts").SessionComponent[];
        record(component: import("../../tokens/session.ts").SessionComponent): void;
    };
    readonly authorize: (resource: import("../../request/access.ts").Resource, permit?: import("../../http/admission.ts").AdmissionYield) => Promise<import("../../request/access.ts").AccessCheck>;
    readonly authorizeCommand: (resource: import("../../request/access.ts").Resource, denied: () => Error) => Promise<import("../../request/access.ts").AccessCommandAuthorization>;
}) => Promise<Response>, {
    body: import("typebox").TUnsafe<{
        target: {
            subject: string;
            realm?: string;
            board?: string;
            view?: "appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works";
            sort?: "newest" | "oldest";
            reviewQuery?: {
                q?: string;
                reviewTagId?: string;
                ratingQuestionId?: string;
                stars?: never;
            };
        } | {
            route: string;
        } | {
            account: string;
            view?: "appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works";
        };
        languages?: string[];
        continuation?: {
            node: string;
            cursor: string;
        };
        stream?: string;
        profile: PresentationProfile;
    }>;
    query: import("typebox").TObject<{
        target: import("typebox").TOptional<import("typebox").TString>;
    }>;
    response: {
        200: import("typebox").TObject<{
            subject: import("typebox").TOptional<import("typebox").TString>;
            account: import("typebox").TOptional<import("typebox").TString>;
            context: import("typebox").TOptional<import("typebox").TObject<{
                id: import("typebox").TString;
                population: import("typebox").TUnion<[import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"global">;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"realm">;
                    id: import("typebox").TString;
                    title: import("typebox").TString;
                }>]>;
            }>>;
            continuation: import("typebox").TOptional<import("typebox").TObject<{
                node: import("typebox").TString;
                cursor: import("typebox").TString;
            }>>;
            streams: import("typebox").TOptional<import("typebox").TObject<{
                selected: import("typebox").TOptional<import("typebox").TString>;
                entries: import("typebox").TArray<import("typebox").TObject<{
                    node: import("typebox").TString;
                    property: import("typebox").TString;
                    direction: import("typebox").TUnion<[import("typebox").TLiteral<"forward">, import("typebox").TLiteral<"inverse">]>;
                }>>;
            }>>;
            profile: import("typebox").TString;
            template: import("typebox").TObject<{
                scope: import("typebox").TUnion<[import("typebox").TLiteral<"route">, import("typebox").TLiteral<"type">, import("typebox").TLiteral<"base">, import("typebox").TLiteral<"generic">]>;
                key: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            }>;
            document: import("typebox").TAny;
            views: import("typebox").TOptional<import("typebox").TArray<import("typebox").TString>>;
            catalogue: import("typebox").TOptional<import("typebox").TObject<{
                state: import("typebox").TUnion<[import("typebox").TLiteral<"released">, import("typebox").TLiteral<"unsupported">, import("typebox").TLiteral<"unavailable">]>;
                type: import("typebox").TString;
                digest: import("typebox").TOptional<import("typebox").TString>;
                definitions: import("typebox").TOptional<import("typebox").TObject<{
                    types: import("typebox").TRecord<"^.*$", import("typebox").TAny>;
                    properties: import("typebox").TRecord<"^.*$", import("typebox").TAny>;
                }>>;
                directions: import("typebox").TOptional<import("typebox").TArray<import("typebox").TUnion<[import("typebox").TObject<{
                    state: import("typebox").TLiteral<"admitted">;
                    property: import("typebox").TString;
                    direction: import("typebox").TUnion<[import("typebox").TLiteral<"forward">, import("typebox").TLiteral<"inverse">]>;
                    inverse: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    sourceTypes: import("typebox").TArray<import("typebox").TString>;
                    targetTypes: import("typebox").TArray<import("typebox").TString>;
                    viaQualifier: import("typebox").TOptional<import("typebox").TString>;
                    release: import("typebox").TString;
                    qualifiers: import("typebox").TArray<import("typebox").TObject<{
                        id: import("typebox").TString;
                        datatype: import("typebox").TString;
                        labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                    }>>;
                }>, import("typebox").TObject<{
                    state: import("typebox").TUnion<[import("typebox").TLiteral<"unsupported">, import("typebox").TLiteral<"unavailable">]>;
                    property: import("typebox").TString;
                    direction: import("typebox").TUnion<[import("typebox").TLiteral<"forward">, import("typebox").TLiteral<"inverse">]>;
                    release: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    reason: import("typebox").TUnion<[import("typebox").TLiteral<"missing-release-pin">, import("typebox").TLiteral<"stale-release">, import("typebox").TLiteral<"missing-property">, import("typebox").TLiteral<"missing-inverse">, import("typebox").TLiteral<"ambiguous-inverse">, import("typebox").TLiteral<"inapplicable-type">, import("typebox").TLiteral<"stale-descriptor">]>;
                }>]>>>;
            }>>;
            viewer: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
                state: import("typebox").TUnion<[import("typebox").TLiteral<"anonymous">, import("typebox").TLiteral<"account">]>;
                account: import("typebox").TOptional<import("typebox").TString>;
                context: import("typebox").TString;
                actions: import("typebox").TObject<{
                    statementPropose: import("typebox").TUnion<[import("typebox").TLiteral<"allowed">, import("typebox").TLiteral<"denied">, import("typebox").TLiteral<"unavailable">]>;
                }>;
            }>, import("typebox").TObject<{
                kind: import("typebox").TUnion<[import("typebox").TLiteral<"anonymous">, import("typebox").TLiteral<"account">]>;
                account: import("typebox").TOptional<import("typebox").TString>;
            }>]>>;
            reads: import("typebox").TRecord<"^.*$", import("typebox").TObject<{
                status: import("typebox").TInteger;
                body: import("typebox").TAny;
                headers: import("typebox").TOptional<import("typebox").TRecord<"^.*$", import("typebox").TString>>;
            }>>;
            meanings: import("typebox").TOptional<import("typebox").TRecord<"^.*$", import("typebox").TObject<{
                text: import("typebox").TString;
                lang: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            }>>>;
            unavailable: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                id: import("typebox").TString;
                admitted: import("typebox").TLiteral<false>;
            }>>>;
            actions: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TArray<import("typebox").TObject<{
                action: import("typebox").TString;
                operationId: import("typebox").TString;
                state: import("typebox").TUnion<[import("typebox").TLiteral<"allowed">, import("typebox").TLiteral<"denied">, import("typebox").TLiteral<"unavailable">, import("typebox").TLiteral<"unsupported">, import("typebox").TLiteral<"absent">, import("typebox").TLiteral<"withheld">]>;
            }>>, import("typebox").TObject<{
                status: import("typebox").TLiteral<"ready">;
                viewerActions: import("typebox").TArray<import("typebox").TObject<{
                    action: import("typebox").TString;
                    operations: import("typebox").TArray<import("typebox").TString>;
                }>>;
            }>, import("typebox").TObject<{
                status: import("typebox").TLiteral<"withheld">;
            }>, import("typebox").TObject<{
                status: import("typebox").TLiteral<"unavailable">;
            }>, import("typebox").TObject<{
                status: import("typebox").TLiteral<"denied">;
            }>]>>;
        } & {
            draft: import("typebox").TObject<{
                digest: import("typebox").TString;
                target: import("typebox").TUnion<[import("typebox").TObject<{
                    subject: import("typebox").TString;
                    realm: import("typebox").TOptional<import("typebox").TString>;
                    board: import("typebox").TOptional<import("typebox").TString>;
                    view: import("typebox").TOptional<import("typebox").TUnsafe<"appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works">>;
                    sort: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TLiteral<"newest">, import("typebox").TLiteral<"oldest">]>>;
                    reviewQuery: import("typebox").TOptional<import("typebox").TObject<{
                        q: import("typebox").TOptional<import("typebox").TString>;
                        reviewTagId: import("typebox").TOptional<import("typebox").TString>;
                        ratingQuestionId: import("typebox").TOptional<import("typebox").TString>;
                        stars: import("typebox").TOptional<import("typebox").TUnion<import("typebox").TLiteral<1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10>[]>>;
                    }>>;
                }>, import("typebox").TObject<{
                    route: import("typebox").TString;
                }>, import("typebox").TObject<{
                    account: import("typebox").TString;
                    view: import("typebox").TOptional<import("typebox").TUnsafe<"appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works">>;
                }>]>;
                advice: import("typebox").TLiteral<"allowed">;
            }>;
        }> & {
            headers: {
                readonly 'cache-control': import("typebox").TString;
            };
        };
        202: import("typebox").TObject<{
            preparing: import("typebox").TLiteral<true>;
        }> & {
            headers: {
                readonly 'retry-after': import("typebox").TString;
            };
        };
        308: import("typebox").TObject<{
            redirect: import("typebox").TObject<{
                from: import("typebox").TString;
                to: import("typebox").TString;
            }>;
        }> & {
            headers: {
                readonly location: import("typebox").TString;
            };
        };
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
    };
    detail: {
        operationId: string;
        summary: string;
        requestBody: {
            required: true;
            content: {
                'application/json': {
                    schema: import("openapi-types").OpenAPIV3.SchemaObject;
                };
            };
        };
        'x-read-only': boolean;
        'x-exposure': string;
        'x-action': string;
        security: ({
            bearerAuth: never[];
        } | {
            bearerAuth?: never;
        })[];
    };
}> & import("elysia/types").AddRoute<"", "local", import("elysia").DefaultSingleton, {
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
}, import("elysia").DefaultEphemeral, {
    derive: {
        readonly admission: import("../../http/admission.ts").Admission;
        readonly runWritePreflight: (request: Request) => Promise<void>;
        readonly job: {
            deadline: number;
            signal: AbortSignal;
            admitBy?: number;
        };
        readonly actor: import("../../request/access.ts").AccountActor | {
            kind: 'anonymous';
        };
        readonly session: {
            readonly components: import("../../tokens/session.ts").SessionComponent[];
            record(component: import("../../tokens/session.ts").SessionComponent): void;
        };
        readonly authorize: (resource: import("../../request/access.ts").Resource, permit?: import("../../http/admission.ts").AdmissionYield) => Promise<import("../../request/access.ts").AccessCheck>;
        readonly authorizeCommand: (resource: import("../../request/access.ts").Resource, denied: () => Error) => Promise<import("../../request/access.ts").AccessCommandAuthorization>;
    };
    schema: {};
    schemas: {};
    response: {};
    error: [];
}, "post", "/v1/pages/$read", import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
    body: import("typebox").TUnsafe<{
        target: {
            subject: string;
            realm?: string;
            board?: string;
            view?: "appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works";
            sort?: "newest" | "oldest";
            reviewQuery?: {
                q?: string;
                reviewTagId?: string;
                ratingQuestionId?: string;
                stars?: never;
            };
        } | {
            route: string;
        } | {
            account: string;
            view?: "appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works";
        };
        languages?: string[];
        continuation?: {
            node: string;
            cursor: string;
        };
        stream?: string;
        overviewAddress?: {
            locale: string;
            slug: string;
            unlabelled: string;
        };
    }>;
    query: import("typebox").TObject<{
        target: import("typebox").TOptional<import("typebox").TString>;
    }>;
    response: {
        200: import("typebox").TUnion<[import("typebox").TObject<{
            subject: import("typebox").TOptional<import("typebox").TString>;
            account: import("typebox").TOptional<import("typebox").TString>;
            context: import("typebox").TOptional<import("typebox").TObject<{
                id: import("typebox").TString;
                population: import("typebox").TUnion<[import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"global">;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"realm">;
                    id: import("typebox").TString;
                    title: import("typebox").TString;
                }>]>;
            }>>;
            continuation: import("typebox").TOptional<import("typebox").TObject<{
                node: import("typebox").TString;
                cursor: import("typebox").TString;
            }>>;
            streams: import("typebox").TOptional<import("typebox").TObject<{
                selected: import("typebox").TOptional<import("typebox").TString>;
                entries: import("typebox").TArray<import("typebox").TObject<{
                    node: import("typebox").TString;
                    property: import("typebox").TString;
                    direction: import("typebox").TUnion<[import("typebox").TLiteral<"forward">, import("typebox").TLiteral<"inverse">]>;
                }>>;
            }>>;
            profile: import("typebox").TString;
            template: import("typebox").TObject<{
                scope: import("typebox").TUnion<[import("typebox").TLiteral<"route">, import("typebox").TLiteral<"type">, import("typebox").TLiteral<"base">, import("typebox").TLiteral<"generic">]>;
                key: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            }>;
            document: import("typebox").TAny;
            views: import("typebox").TOptional<import("typebox").TArray<import("typebox").TString>>;
            catalogue: import("typebox").TOptional<import("typebox").TObject<{
                state: import("typebox").TUnion<[import("typebox").TLiteral<"released">, import("typebox").TLiteral<"unsupported">, import("typebox").TLiteral<"unavailable">]>;
                type: import("typebox").TString;
                digest: import("typebox").TOptional<import("typebox").TString>;
                definitions: import("typebox").TOptional<import("typebox").TObject<{
                    types: import("typebox").TRecord<"^.*$", import("typebox").TAny>;
                    properties: import("typebox").TRecord<"^.*$", import("typebox").TAny>;
                }>>;
                directions: import("typebox").TOptional<import("typebox").TArray<import("typebox").TUnion<[import("typebox").TObject<{
                    state: import("typebox").TLiteral<"admitted">;
                    property: import("typebox").TString;
                    direction: import("typebox").TUnion<[import("typebox").TLiteral<"forward">, import("typebox").TLiteral<"inverse">]>;
                    inverse: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    sourceTypes: import("typebox").TArray<import("typebox").TString>;
                    targetTypes: import("typebox").TArray<import("typebox").TString>;
                    viaQualifier: import("typebox").TOptional<import("typebox").TString>;
                    release: import("typebox").TString;
                    qualifiers: import("typebox").TArray<import("typebox").TObject<{
                        id: import("typebox").TString;
                        datatype: import("typebox").TString;
                        labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                    }>>;
                }>, import("typebox").TObject<{
                    state: import("typebox").TUnion<[import("typebox").TLiteral<"unsupported">, import("typebox").TLiteral<"unavailable">]>;
                    property: import("typebox").TString;
                    direction: import("typebox").TUnion<[import("typebox").TLiteral<"forward">, import("typebox").TLiteral<"inverse">]>;
                    release: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    reason: import("typebox").TUnion<[import("typebox").TLiteral<"missing-release-pin">, import("typebox").TLiteral<"stale-release">, import("typebox").TLiteral<"missing-property">, import("typebox").TLiteral<"missing-inverse">, import("typebox").TLiteral<"ambiguous-inverse">, import("typebox").TLiteral<"inapplicable-type">, import("typebox").TLiteral<"stale-descriptor">]>;
                }>]>>>;
            }>>;
            viewer: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
                state: import("typebox").TUnion<[import("typebox").TLiteral<"anonymous">, import("typebox").TLiteral<"account">]>;
                account: import("typebox").TOptional<import("typebox").TString>;
                context: import("typebox").TString;
                actions: import("typebox").TObject<{
                    statementPropose: import("typebox").TUnion<[import("typebox").TLiteral<"allowed">, import("typebox").TLiteral<"denied">, import("typebox").TLiteral<"unavailable">]>;
                }>;
            }>, import("typebox").TObject<{
                kind: import("typebox").TUnion<[import("typebox").TLiteral<"anonymous">, import("typebox").TLiteral<"account">]>;
                account: import("typebox").TOptional<import("typebox").TString>;
            }>]>>;
            reads: import("typebox").TRecord<"^.*$", import("typebox").TObject<{
                status: import("typebox").TInteger;
                body: import("typebox").TAny;
                headers: import("typebox").TOptional<import("typebox").TRecord<"^.*$", import("typebox").TString>>;
            }>>;
            meanings: import("typebox").TOptional<import("typebox").TRecord<"^.*$", import("typebox").TObject<{
                text: import("typebox").TString;
                lang: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            }>>>;
            unavailable: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                id: import("typebox").TString;
                admitted: import("typebox").TLiteral<false>;
            }>>>;
            actions: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TArray<import("typebox").TObject<{
                action: import("typebox").TString;
                operationId: import("typebox").TString;
                state: import("typebox").TUnion<[import("typebox").TLiteral<"allowed">, import("typebox").TLiteral<"denied">, import("typebox").TLiteral<"unavailable">, import("typebox").TLiteral<"unsupported">, import("typebox").TLiteral<"absent">, import("typebox").TLiteral<"withheld">]>;
            }>>, import("typebox").TObject<{
                status: import("typebox").TLiteral<"ready">;
                viewerActions: import("typebox").TArray<import("typebox").TObject<{
                    action: import("typebox").TString;
                    operations: import("typebox").TArray<import("typebox").TString>;
                }>>;
            }>, import("typebox").TObject<{
                status: import("typebox").TLiteral<"withheld">;
            }>, import("typebox").TObject<{
                status: import("typebox").TLiteral<"unavailable">;
            }>, import("typebox").TObject<{
                status: import("typebox").TLiteral<"denied">;
            }>]>>;
        } & {
            overviewAddress: import("typebox").TOptional<import("typebox").TObject<{
                id: import("typebox").TString;
                labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                originalLanguage: import("typebox").TOptional<import("typebox").TString>;
            }>>;
            overviewTypeFrame: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
                typeId: import("typebox").TString;
                label: import("typebox").TString;
                language: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                coverRatio: import("typebox").TOptional<import("typebox").TString>;
                schemaOrgType: import("typebox").TOptional<import("typebox").TString>;
            }>, import("typebox").TNull]>>;
        }>, import("typebox").TObject<{
            overviewAddress: import("typebox").TObject<{
                id: import("typebox").TString;
                labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                originalLanguage: import("typebox").TOptional<import("typebox").TString>;
            }>;
        }>]> & {
            headers: {
                readonly 'cache-control': import("typebox").TString;
            };
        };
        202: import("typebox").TObject<{
            preparing: import("typebox").TLiteral<true>;
        }> & {
            headers: {
                readonly 'retry-after': import("typebox").TString;
            };
        };
        308: import("typebox").TObject<{
            redirect: import("typebox").TObject<{
                from: import("typebox").TString;
                to: import("typebox").TString;
            }>;
        }> & {
            headers: {
                readonly location: import("typebox").TString;
            };
        };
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
    };
    detail: {
        operationId: string;
        summary: string;
        requestBody: {
            required: true;
            content: {
                'application/json': {
                    schema: import("openapi-types").OpenAPIV3.SchemaObject;
                };
            };
        };
        'x-read-only': boolean;
        'x-exposure': string;
        'x-action': string;
        security: ({
            bearerAuth: never[];
        } | {
            bearerAuth?: never;
        })[];
    };
}, {}, "/v1/pages/$read">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>, {}, ({ body: envelope, request: callerRequest, authorize, admission, job, actor: caller, session: requestSession, set, }: {
    server: import("elysia").Server | null;
    redirect: import("elysia").redirect;
    set: {
        headers: import("elysia").HTTPHeaders;
        status?: number | keyof import("elysia").StatusMap;
        cookie?: Record<string, import("elysia").BaseCookie>;
        redirect?: never;
    };
    status: import("elysia").SelectiveStatus<{
        200: {
            overviewAddress: {
                id: string;
                labels: Record<string, string>;
                originalLanguage?: string;
            };
        } | {
            subject?: string;
            account?: string;
            context?: {
                id: string;
                population: {
                    kind: "global";
                } | {
                    kind: "realm";
                    id: string;
                    title: string;
                };
            };
            continuation?: {
                node: string;
                cursor: string;
            };
            streams?: {
                selected?: string;
                entries: {
                    node: string;
                    property: string;
                    direction: "forward" | "inverse";
                }[];
            };
            profile: string;
            template: {
                scope: "base" | "generic" | "route" | "type";
                key: string | null;
            };
            document: any;
            views?: string[];
            catalogue?: {
                state: "released" | "unavailable" | "unsupported";
                type: string;
                digest?: string;
                definitions?: {
                    types: Record<string, any>;
                    properties: Record<string, any>;
                };
                directions?: ({
                    state: "admitted";
                    property: string;
                    direction: "forward" | "inverse";
                    inverse: string | null;
                    sourceTypes: string[];
                    targetTypes: string[];
                    viaQualifier?: string;
                    release: string;
                    qualifiers: {
                        id: string;
                        datatype: string;
                        labels: Record<string, string>;
                    }[];
                } | {
                    state: "unavailable" | "unsupported";
                    property: string;
                    direction: "forward" | "inverse";
                    release: string | null;
                    reason: "ambiguous-inverse" | "inapplicable-type" | "missing-inverse" | "missing-property" | "missing-release-pin" | "stale-descriptor" | "stale-release";
                })[];
            };
            viewer?: {
                state: "account" | "anonymous";
                account?: string;
                context: string;
                actions: {
                    statementPropose: "allowed" | "denied" | "unavailable";
                };
            } | {
                kind: "account" | "anonymous";
                account?: string;
            };
            reads: Record<string, {
                status: number;
                body: any;
                headers?: Record<string, string>;
            }>;
            meanings?: Record<string, {
                text: string;
                lang: string | null;
            }>;
            unavailable?: {
                id: string;
                admitted: false;
            }[];
            actions?: {
                action: string;
                operationId: string;
                state: "absent" | "allowed" | "denied" | "unavailable" | "unsupported" | "withheld";
            }[] | {
                status: "ready";
                viewerActions: {
                    action: string;
                    operations: string[];
                }[];
            } | {
                status: "withheld";
            } | {
                status: "unavailable";
            } | {
                status: "denied";
            };
            overviewAddress?: {
                id: string;
                labels: Record<string, string>;
                originalLanguage?: string;
            };
            overviewTypeFrame?: {
                typeId: string;
                label: string;
                language: string | null;
                coverRatio?: string;
                schemaOrgType?: string;
            } | null;
        };
        202: {
            preparing: true;
        };
        308: {
            redirect: {
                from: string;
                to: string;
            };
        };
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
    }>;
    problem: import("elysia").SelectiveProblem<{
        200: {
            overviewAddress: {
                id: string;
                labels: Record<string, string>;
                originalLanguage?: string;
            };
        } | {
            subject?: string;
            account?: string;
            context?: {
                id: string;
                population: {
                    kind: "global";
                } | {
                    kind: "realm";
                    id: string;
                    title: string;
                };
            };
            continuation?: {
                node: string;
                cursor: string;
            };
            streams?: {
                selected?: string;
                entries: {
                    node: string;
                    property: string;
                    direction: "forward" | "inverse";
                }[];
            };
            profile: string;
            template: {
                scope: "base" | "generic" | "route" | "type";
                key: string | null;
            };
            document: any;
            views?: string[];
            catalogue?: {
                state: "released" | "unavailable" | "unsupported";
                type: string;
                digest?: string;
                definitions?: {
                    types: Record<string, any>;
                    properties: Record<string, any>;
                };
                directions?: ({
                    state: "admitted";
                    property: string;
                    direction: "forward" | "inverse";
                    inverse: string | null;
                    sourceTypes: string[];
                    targetTypes: string[];
                    viaQualifier?: string;
                    release: string;
                    qualifiers: {
                        id: string;
                        datatype: string;
                        labels: Record<string, string>;
                    }[];
                } | {
                    state: "unavailable" | "unsupported";
                    property: string;
                    direction: "forward" | "inverse";
                    release: string | null;
                    reason: "ambiguous-inverse" | "inapplicable-type" | "missing-inverse" | "missing-property" | "missing-release-pin" | "stale-descriptor" | "stale-release";
                })[];
            };
            viewer?: {
                state: "account" | "anonymous";
                account?: string;
                context: string;
                actions: {
                    statementPropose: "allowed" | "denied" | "unavailable";
                };
            } | {
                kind: "account" | "anonymous";
                account?: string;
            };
            reads: Record<string, {
                status: number;
                body: any;
                headers?: Record<string, string>;
            }>;
            meanings?: Record<string, {
                text: string;
                lang: string | null;
            }>;
            unavailable?: {
                id: string;
                admitted: false;
            }[];
            actions?: {
                action: string;
                operationId: string;
                state: "absent" | "allowed" | "denied" | "unavailable" | "unsupported" | "withheld";
            }[] | {
                status: "ready";
                viewerActions: {
                    action: string;
                    operations: string[];
                }[];
            } | {
                status: "withheld";
            } | {
                status: "unavailable";
            } | {
                status: "denied";
            };
            overviewAddress?: {
                id: string;
                labels: Record<string, string>;
                originalLanguage?: string;
            };
            overviewTypeFrame?: {
                typeId: string;
                label: string;
                language: string | null;
                coverRatio?: string;
                schemaOrgType?: string;
            } | null;
        };
        202: {
            preparing: true;
        };
        308: {
            redirect: {
                from: string;
                to: string;
            };
        };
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
    }>;
    defer: (fn: import("elysia/types").AfterResponseHandler<NoInfer<import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
        body: import("typebox").TUnsafe<{
            target: {
                subject: string;
                realm?: string;
                board?: string;
                view?: "appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works";
                sort?: "newest" | "oldest";
                reviewQuery?: {
                    q?: string;
                    reviewTagId?: string;
                    ratingQuestionId?: string;
                    stars?: never;
                };
            } | {
                route: string;
            } | {
                account: string;
                view?: "appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works";
            };
            languages?: string[];
            continuation?: {
                node: string;
                cursor: string;
            };
            stream?: string;
            overviewAddress?: {
                locale: string;
                slug: string;
                unlabelled: string;
            };
        }>;
        query: import("typebox").TObject<{
            target: import("typebox").TOptional<import("typebox").TString>;
        }>;
        response: {
            200: import("typebox").TUnion<[import("typebox").TObject<{
                subject: import("typebox").TOptional<import("typebox").TString>;
                account: import("typebox").TOptional<import("typebox").TString>;
                context: import("typebox").TOptional<import("typebox").TObject<{
                    id: import("typebox").TString;
                    population: import("typebox").TUnion<[import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"global">;
                    }>, import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"realm">;
                        id: import("typebox").TString;
                        title: import("typebox").TString;
                    }>]>;
                }>>;
                continuation: import("typebox").TOptional<import("typebox").TObject<{
                    node: import("typebox").TString;
                    cursor: import("typebox").TString;
                }>>;
                streams: import("typebox").TOptional<import("typebox").TObject<{
                    selected: import("typebox").TOptional<import("typebox").TString>;
                    entries: import("typebox").TArray<import("typebox").TObject<{
                        node: import("typebox").TString;
                        property: import("typebox").TString;
                        direction: import("typebox").TUnion<[import("typebox").TLiteral<"forward">, import("typebox").TLiteral<"inverse">]>;
                    }>>;
                }>>;
                profile: import("typebox").TString;
                template: import("typebox").TObject<{
                    scope: import("typebox").TUnion<[import("typebox").TLiteral<"route">, import("typebox").TLiteral<"type">, import("typebox").TLiteral<"base">, import("typebox").TLiteral<"generic">]>;
                    key: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                }>;
                document: import("typebox").TAny;
                views: import("typebox").TOptional<import("typebox").TArray<import("typebox").TString>>;
                catalogue: import("typebox").TOptional<import("typebox").TObject<{
                    state: import("typebox").TUnion<[import("typebox").TLiteral<"released">, import("typebox").TLiteral<"unsupported">, import("typebox").TLiteral<"unavailable">]>;
                    type: import("typebox").TString;
                    digest: import("typebox").TOptional<import("typebox").TString>;
                    definitions: import("typebox").TOptional<import("typebox").TObject<{
                        types: import("typebox").TRecord<"^.*$", import("typebox").TAny>;
                        properties: import("typebox").TRecord<"^.*$", import("typebox").TAny>;
                    }>>;
                    directions: import("typebox").TOptional<import("typebox").TArray<import("typebox").TUnion<[import("typebox").TObject<{
                        state: import("typebox").TLiteral<"admitted">;
                        property: import("typebox").TString;
                        direction: import("typebox").TUnion<[import("typebox").TLiteral<"forward">, import("typebox").TLiteral<"inverse">]>;
                        inverse: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                        sourceTypes: import("typebox").TArray<import("typebox").TString>;
                        targetTypes: import("typebox").TArray<import("typebox").TString>;
                        viaQualifier: import("typebox").TOptional<import("typebox").TString>;
                        release: import("typebox").TString;
                        qualifiers: import("typebox").TArray<import("typebox").TObject<{
                            id: import("typebox").TString;
                            datatype: import("typebox").TString;
                            labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                        }>>;
                    }>, import("typebox").TObject<{
                        state: import("typebox").TUnion<[import("typebox").TLiteral<"unsupported">, import("typebox").TLiteral<"unavailable">]>;
                        property: import("typebox").TString;
                        direction: import("typebox").TUnion<[import("typebox").TLiteral<"forward">, import("typebox").TLiteral<"inverse">]>;
                        release: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                        reason: import("typebox").TUnion<[import("typebox").TLiteral<"missing-release-pin">, import("typebox").TLiteral<"stale-release">, import("typebox").TLiteral<"missing-property">, import("typebox").TLiteral<"missing-inverse">, import("typebox").TLiteral<"ambiguous-inverse">, import("typebox").TLiteral<"inapplicable-type">, import("typebox").TLiteral<"stale-descriptor">]>;
                    }>]>>>;
                }>>;
                viewer: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
                    state: import("typebox").TUnion<[import("typebox").TLiteral<"anonymous">, import("typebox").TLiteral<"account">]>;
                    account: import("typebox").TOptional<import("typebox").TString>;
                    context: import("typebox").TString;
                    actions: import("typebox").TObject<{
                        statementPropose: import("typebox").TUnion<[import("typebox").TLiteral<"allowed">, import("typebox").TLiteral<"denied">, import("typebox").TLiteral<"unavailable">]>;
                    }>;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TUnion<[import("typebox").TLiteral<"anonymous">, import("typebox").TLiteral<"account">]>;
                    account: import("typebox").TOptional<import("typebox").TString>;
                }>]>>;
                reads: import("typebox").TRecord<"^.*$", import("typebox").TObject<{
                    status: import("typebox").TInteger;
                    body: import("typebox").TAny;
                    headers: import("typebox").TOptional<import("typebox").TRecord<"^.*$", import("typebox").TString>>;
                }>>;
                meanings: import("typebox").TOptional<import("typebox").TRecord<"^.*$", import("typebox").TObject<{
                    text: import("typebox").TString;
                    lang: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                }>>>;
                unavailable: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                    id: import("typebox").TString;
                    admitted: import("typebox").TLiteral<false>;
                }>>>;
                actions: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TArray<import("typebox").TObject<{
                    action: import("typebox").TString;
                    operationId: import("typebox").TString;
                    state: import("typebox").TUnion<[import("typebox").TLiteral<"allowed">, import("typebox").TLiteral<"denied">, import("typebox").TLiteral<"unavailable">, import("typebox").TLiteral<"unsupported">, import("typebox").TLiteral<"absent">, import("typebox").TLiteral<"withheld">]>;
                }>>, import("typebox").TObject<{
                    status: import("typebox").TLiteral<"ready">;
                    viewerActions: import("typebox").TArray<import("typebox").TObject<{
                        action: import("typebox").TString;
                        operations: import("typebox").TArray<import("typebox").TString>;
                    }>>;
                }>, import("typebox").TObject<{
                    status: import("typebox").TLiteral<"withheld">;
                }>, import("typebox").TObject<{
                    status: import("typebox").TLiteral<"unavailable">;
                }>, import("typebox").TObject<{
                    status: import("typebox").TLiteral<"denied">;
                }>]>>;
            } & {
                overviewAddress: import("typebox").TOptional<import("typebox").TObject<{
                    id: import("typebox").TString;
                    labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                    originalLanguage: import("typebox").TOptional<import("typebox").TString>;
                }>>;
                overviewTypeFrame: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
                    typeId: import("typebox").TString;
                    label: import("typebox").TString;
                    language: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    coverRatio: import("typebox").TOptional<import("typebox").TString>;
                    schemaOrgType: import("typebox").TOptional<import("typebox").TString>;
                }>, import("typebox").TNull]>>;
            }>, import("typebox").TObject<{
                overviewAddress: import("typebox").TObject<{
                    id: import("typebox").TString;
                    labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                    originalLanguage: import("typebox").TOptional<import("typebox").TString>;
                }>;
            }>]> & {
                headers: {
                    readonly 'cache-control': import("typebox").TString;
                };
            };
            202: import("typebox").TObject<{
                preparing: import("typebox").TLiteral<true>;
            }> & {
                headers: {
                    readonly 'retry-after': import("typebox").TString;
                };
            };
            308: import("typebox").TObject<{
                redirect: import("typebox").TObject<{
                    from: import("typebox").TString;
                    to: import("typebox").TString;
                }>;
            }> & {
                headers: {
                    readonly location: import("typebox").TString;
                };
            };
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
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
                }>>>;
            }>;
        };
        detail: {
            operationId: string;
            summary: string;
            requestBody: {
                required: true;
                content: {
                    'application/json': {
                        schema: import("openapi-types").OpenAPIV3.SchemaObject;
                    };
                };
            };
            'x-read-only': boolean;
            'x-exposure': string;
            'x-action': string;
            security: ({
                bearerAuth: never[];
            } | {
                bearerAuth?: never;
            })[];
        };
    }, {}, "/v1/pages/$read">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>>, NoInfer<import("elysia").DefaultSingleton & {
        derive: {
            readonly admission: import("../../http/admission.ts").Admission;
            readonly runWritePreflight: (request: Request) => Promise<void>;
            readonly job: {
                deadline: number;
                signal: AbortSignal;
                admitBy?: number;
            };
            readonly actor: import("../../request/access.ts").AccountActor | {
                kind: 'anonymous';
            };
            readonly session: {
                readonly components: import("../../tokens/session.ts").SessionComponent[];
                record(component: import("../../tokens/session.ts").SessionComponent): void;
            };
            readonly authorize: (resource: import("../../request/access.ts").Resource, permit?: import("../../http/admission.ts").AdmissionYield) => Promise<import("../../request/access.ts").AccessCheck>;
            readonly authorizeCommand: (resource: import("../../request/access.ts").Resource, denied: () => Error) => Promise<import("../../request/access.ts").AccessCommandAuthorization>;
        };
    }>>) => import("elysia/types").MaybePromise<void>;
    readonly path: string;
    route?: string;
    rid?: string;
    request: Request;
    store: {};
    body: {
        target: {
            subject: string;
            realm?: string;
            board?: string;
            view?: "appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works";
            sort?: "newest" | "oldest";
            reviewQuery?: {
                q?: string;
                reviewTagId?: string;
                ratingQuestionId?: string;
                stars?: never;
            };
        } | {
            route: string;
        } | {
            account: string;
            view?: "appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works";
        };
        languages?: string[];
        continuation?: {
            node: string;
            cursor: string;
        };
        stream?: string;
        overviewAddress?: {
            locale: string;
            slug: string;
            unlabelled: string;
        };
    };
    query: {
        target?: string;
    };
    params: {};
    headers: Record<string, string | undefined>;
    cookie: Record<string, import("elysia").Cookie<unknown>>;
    readonly admission: import("../../http/admission.ts").Admission;
    readonly runWritePreflight: (request: Request) => Promise<void>;
    readonly job: {
        deadline: number;
        signal: AbortSignal;
        admitBy?: number;
    };
    readonly actor: import("../../request/access.ts").AccountActor | {
        kind: 'anonymous';
    };
    readonly session: {
        readonly components: import("../../tokens/session.ts").SessionComponent[];
        record(component: import("../../tokens/session.ts").SessionComponent): void;
    };
    readonly authorize: (resource: import("../../request/access.ts").Resource, permit?: import("../../http/admission.ts").AdmissionYield) => Promise<import("../../request/access.ts").AccessCheck>;
    readonly authorizeCommand: (resource: import("../../request/access.ts").Resource, denied: () => Error) => Promise<import("../../request/access.ts").AccessCommandAuthorization>;
}) => Promise<Response>, {
    body: import("typebox").TUnsafe<{
        target: {
            subject: string;
            realm?: string;
            board?: string;
            view?: "appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works";
            sort?: "newest" | "oldest";
            reviewQuery?: {
                q?: string;
                reviewTagId?: string;
                ratingQuestionId?: string;
                stars?: never;
            };
        } | {
            route: string;
        } | {
            account: string;
            view?: "appearances" | "characters" | "collections" | "contents" | "credits" | "details" | "discussion" | "editions" | "gallery" | "lists" | "overview" | "posts" | "relations" | "releases" | "requirements" | "reviews" | "works";
        };
        languages?: string[];
        continuation?: {
            node: string;
            cursor: string;
        };
        stream?: string;
        overviewAddress?: {
            locale: string;
            slug: string;
            unlabelled: string;
        };
    }>;
    query: import("typebox").TObject<{
        target: import("typebox").TOptional<import("typebox").TString>;
    }>;
    response: {
        200: import("typebox").TUnion<[import("typebox").TObject<{
            subject: import("typebox").TOptional<import("typebox").TString>;
            account: import("typebox").TOptional<import("typebox").TString>;
            context: import("typebox").TOptional<import("typebox").TObject<{
                id: import("typebox").TString;
                population: import("typebox").TUnion<[import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"global">;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"realm">;
                    id: import("typebox").TString;
                    title: import("typebox").TString;
                }>]>;
            }>>;
            continuation: import("typebox").TOptional<import("typebox").TObject<{
                node: import("typebox").TString;
                cursor: import("typebox").TString;
            }>>;
            streams: import("typebox").TOptional<import("typebox").TObject<{
                selected: import("typebox").TOptional<import("typebox").TString>;
                entries: import("typebox").TArray<import("typebox").TObject<{
                    node: import("typebox").TString;
                    property: import("typebox").TString;
                    direction: import("typebox").TUnion<[import("typebox").TLiteral<"forward">, import("typebox").TLiteral<"inverse">]>;
                }>>;
            }>>;
            profile: import("typebox").TString;
            template: import("typebox").TObject<{
                scope: import("typebox").TUnion<[import("typebox").TLiteral<"route">, import("typebox").TLiteral<"type">, import("typebox").TLiteral<"base">, import("typebox").TLiteral<"generic">]>;
                key: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            }>;
            document: import("typebox").TAny;
            views: import("typebox").TOptional<import("typebox").TArray<import("typebox").TString>>;
            catalogue: import("typebox").TOptional<import("typebox").TObject<{
                state: import("typebox").TUnion<[import("typebox").TLiteral<"released">, import("typebox").TLiteral<"unsupported">, import("typebox").TLiteral<"unavailable">]>;
                type: import("typebox").TString;
                digest: import("typebox").TOptional<import("typebox").TString>;
                definitions: import("typebox").TOptional<import("typebox").TObject<{
                    types: import("typebox").TRecord<"^.*$", import("typebox").TAny>;
                    properties: import("typebox").TRecord<"^.*$", import("typebox").TAny>;
                }>>;
                directions: import("typebox").TOptional<import("typebox").TArray<import("typebox").TUnion<[import("typebox").TObject<{
                    state: import("typebox").TLiteral<"admitted">;
                    property: import("typebox").TString;
                    direction: import("typebox").TUnion<[import("typebox").TLiteral<"forward">, import("typebox").TLiteral<"inverse">]>;
                    inverse: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    sourceTypes: import("typebox").TArray<import("typebox").TString>;
                    targetTypes: import("typebox").TArray<import("typebox").TString>;
                    viaQualifier: import("typebox").TOptional<import("typebox").TString>;
                    release: import("typebox").TString;
                    qualifiers: import("typebox").TArray<import("typebox").TObject<{
                        id: import("typebox").TString;
                        datatype: import("typebox").TString;
                        labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                    }>>;
                }>, import("typebox").TObject<{
                    state: import("typebox").TUnion<[import("typebox").TLiteral<"unsupported">, import("typebox").TLiteral<"unavailable">]>;
                    property: import("typebox").TString;
                    direction: import("typebox").TUnion<[import("typebox").TLiteral<"forward">, import("typebox").TLiteral<"inverse">]>;
                    release: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    reason: import("typebox").TUnion<[import("typebox").TLiteral<"missing-release-pin">, import("typebox").TLiteral<"stale-release">, import("typebox").TLiteral<"missing-property">, import("typebox").TLiteral<"missing-inverse">, import("typebox").TLiteral<"ambiguous-inverse">, import("typebox").TLiteral<"inapplicable-type">, import("typebox").TLiteral<"stale-descriptor">]>;
                }>]>>>;
            }>>;
            viewer: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
                state: import("typebox").TUnion<[import("typebox").TLiteral<"anonymous">, import("typebox").TLiteral<"account">]>;
                account: import("typebox").TOptional<import("typebox").TString>;
                context: import("typebox").TString;
                actions: import("typebox").TObject<{
                    statementPropose: import("typebox").TUnion<[import("typebox").TLiteral<"allowed">, import("typebox").TLiteral<"denied">, import("typebox").TLiteral<"unavailable">]>;
                }>;
            }>, import("typebox").TObject<{
                kind: import("typebox").TUnion<[import("typebox").TLiteral<"anonymous">, import("typebox").TLiteral<"account">]>;
                account: import("typebox").TOptional<import("typebox").TString>;
            }>]>>;
            reads: import("typebox").TRecord<"^.*$", import("typebox").TObject<{
                status: import("typebox").TInteger;
                body: import("typebox").TAny;
                headers: import("typebox").TOptional<import("typebox").TRecord<"^.*$", import("typebox").TString>>;
            }>>;
            meanings: import("typebox").TOptional<import("typebox").TRecord<"^.*$", import("typebox").TObject<{
                text: import("typebox").TString;
                lang: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            }>>>;
            unavailable: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                id: import("typebox").TString;
                admitted: import("typebox").TLiteral<false>;
            }>>>;
            actions: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TArray<import("typebox").TObject<{
                action: import("typebox").TString;
                operationId: import("typebox").TString;
                state: import("typebox").TUnion<[import("typebox").TLiteral<"allowed">, import("typebox").TLiteral<"denied">, import("typebox").TLiteral<"unavailable">, import("typebox").TLiteral<"unsupported">, import("typebox").TLiteral<"absent">, import("typebox").TLiteral<"withheld">]>;
            }>>, import("typebox").TObject<{
                status: import("typebox").TLiteral<"ready">;
                viewerActions: import("typebox").TArray<import("typebox").TObject<{
                    action: import("typebox").TString;
                    operations: import("typebox").TArray<import("typebox").TString>;
                }>>;
            }>, import("typebox").TObject<{
                status: import("typebox").TLiteral<"withheld">;
            }>, import("typebox").TObject<{
                status: import("typebox").TLiteral<"unavailable">;
            }>, import("typebox").TObject<{
                status: import("typebox").TLiteral<"denied">;
            }>]>>;
        } & {
            overviewAddress: import("typebox").TOptional<import("typebox").TObject<{
                id: import("typebox").TString;
                labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                originalLanguage: import("typebox").TOptional<import("typebox").TString>;
            }>>;
            overviewTypeFrame: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
                typeId: import("typebox").TString;
                label: import("typebox").TString;
                language: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                coverRatio: import("typebox").TOptional<import("typebox").TString>;
                schemaOrgType: import("typebox").TOptional<import("typebox").TString>;
            }>, import("typebox").TNull]>>;
        }>, import("typebox").TObject<{
            overviewAddress: import("typebox").TObject<{
                id: import("typebox").TString;
                labels: import("typebox").TRecord<"^.*$", import("typebox").TString>;
                originalLanguage: import("typebox").TOptional<import("typebox").TString>;
            }>;
        }>]> & {
            headers: {
                readonly 'cache-control': import("typebox").TString;
            };
        };
        202: import("typebox").TObject<{
            preparing: import("typebox").TLiteral<true>;
        }> & {
            headers: {
                readonly 'retry-after': import("typebox").TString;
            };
        };
        308: import("typebox").TObject<{
            redirect: import("typebox").TObject<{
                from: import("typebox").TString;
                to: import("typebox").TString;
            }>;
        }> & {
            headers: {
                readonly location: import("typebox").TString;
            };
        };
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
    };
    detail: {
        operationId: string;
        summary: string;
        requestBody: {
            required: true;
            content: {
                'application/json': {
                    schema: import("openapi-types").OpenAPIV3.SchemaObject;
                };
            };
        };
        'x-read-only': boolean;
        'x-exposure': string;
        'x-action': string;
        security: ({
            bearerAuth: never[];
        } | {
            bearerAuth?: never;
        })[];
    };
}> & import("elysia/types").AddRoute<"", "local", import("elysia").DefaultSingleton, {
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
        presentation: {
            profiles: {
                post: {
                    body: {
                        profile: any;
                    };
                    params: {};
                    query: unknown;
                    headers: {
                        "idempotency-key": string;
                    };
                    response: {
                        200: {
                            digest: string;
                        };
                        201: {
                            digest: string;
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
        presentation: {
            profiles: {
                ":digest": {
                    get: {
                        body: unknown;
                        params: {
                            digest: string;
                        };
                        query: unknown;
                        headers: unknown;
                        response: {
                            200: {
                                digest: string;
                                profile: Record<string, any>;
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
                            422: Response | {
                                type: 'validation';
                                code: 'validation';
                                title: 'Validation Error';
                                status: 422;
                                detail?: string;
                                on: string;
                                found?: unknown;
                                property?: string;
                                expected?: unknown;
                                errors?: {
                                    message?: string;
                                    [key: string]: unknown;
                                }[];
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
        presentation: {
            active: {
                get: {
                    body: unknown;
                    params: {};
                    query: unknown;
                    headers: unknown;
                    response: {
                        200: {
                            digest: string;
                            head: number;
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
        presentation: {
            curation: {
                get: {
                    body: unknown;
                    params: {};
                    query: unknown;
                    headers: unknown;
                    response: {
                        200: {
                            state: "missing";
                        } | {
                            state: "active";
                            viewer: "account" | "anonymous";
                            digest: string;
                            head: number;
                            profile: Record<string, any>;
                            advice: {
                                publish: "allowed" | "denied" | "unavailable";
                                activate: "allowed" | "denied" | "unavailable";
                            };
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
}, import("elysia").DefaultEphemeral, {
    derive: {
        readonly admission: import("../../http/admission.ts").Admission;
        readonly runWritePreflight: (request: Request) => Promise<void>;
        readonly job: {
            deadline: number;
            signal: AbortSignal;
            admitBy?: number;
        };
        readonly actor: import("../../request/access.ts").AccountActor | {
            kind: 'anonymous';
        };
        readonly session: {
            readonly components: import("../../tokens/session.ts").SessionComponent[];
            record(component: import("../../tokens/session.ts").SessionComponent): void;
        };
        readonly authorize: (resource: import("../../request/access.ts").Resource, permit?: import("../../http/admission.ts").AdmissionYield) => Promise<import("../../request/access.ts").AccessCheck>;
        readonly authorizeCommand: (resource: import("../../request/access.ts").Resource, denied: () => Error) => Promise<import("../../request/access.ts").AccessCommandAuthorization>;
    };
    schema: {};
    schemas: {};
    response: {};
    error: [];
}, "post", "/v1/presentation/profiles/:digest/$activate", import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
    params: import("typebox").TObject<{
        digest: import("typebox").TString;
    }>;
    headers: import("typebox").TObject<{
        "idempotency-key": import("typebox").TString;
    }>;
    body: import("typebox").TObject<{
        expected_head: import("typebox").TUnion<[import("typebox").TInteger, import("typebox").TNull]>;
    }>;
    response: {
        200: import("typebox").TObject<{
            digest: import("typebox").TString;
            head: import("typebox").TInteger;
        }> & {
            headers: {
                "rezics-session-token": import("typebox").TString;
            };
        };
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
    };
    detail: {
        operationId: string;
        'x-exposure': string;
        'x-action': string;
        'x-authority-resource-types': string[];
        'x-authority-resource-id': string;
        'x-rate-limit': Readonly<{
            family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
            units: 1 | 'commands';
        }>;
        security: {
            bearerAuth: never[];
        }[];
    };
}, {}, "/v1/presentation/profiles/:digest/$activate">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>, {}, ({ params, body, headers, actor, authorizeCommand, admission, job, session }: {
    server: import("elysia").Server | null;
    redirect: import("elysia").redirect;
    set: {
        headers: import("elysia").HTTPHeaders;
        status?: number | keyof import("elysia").StatusMap;
        cookie?: Record<string, import("elysia").BaseCookie>;
        redirect?: never;
    };
    status: import("elysia").SelectiveStatus<{
        200: {
            digest: string;
            head: number;
        };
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
    }>;
    problem: import("elysia").SelectiveProblem<{
        200: {
            digest: string;
            head: number;
        };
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
    }>;
    defer: (fn: import("elysia/types").AfterResponseHandler<NoInfer<import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
        params: import("typebox").TObject<{
            digest: import("typebox").TString;
        }>;
        headers: import("typebox").TObject<{
            "idempotency-key": import("typebox").TString;
        }>;
        body: import("typebox").TObject<{
            expected_head: import("typebox").TUnion<[import("typebox").TInteger, import("typebox").TNull]>;
        }>;
        response: {
            200: import("typebox").TObject<{
                digest: import("typebox").TString;
                head: import("typebox").TInteger;
            }> & {
                headers: {
                    "rezics-session-token": import("typebox").TString;
                };
            };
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
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
                }>>>;
            }>;
        };
        detail: {
            operationId: string;
            'x-exposure': string;
            'x-action': string;
            'x-authority-resource-types': string[];
            'x-authority-resource-id': string;
            'x-rate-limit': Readonly<{
                family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
                units: 1 | 'commands';
            }>;
            security: {
                bearerAuth: never[];
            }[];
        };
    }, {}, "/v1/presentation/profiles/:digest/$activate">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>>, NoInfer<import("elysia").DefaultSingleton & {
        derive: {
            readonly admission: import("../../http/admission.ts").Admission;
            readonly runWritePreflight: (request: Request) => Promise<void>;
            readonly job: {
                deadline: number;
                signal: AbortSignal;
                admitBy?: number;
            };
            readonly actor: import("../../request/access.ts").AccountActor | {
                kind: 'anonymous';
            };
            readonly session: {
                readonly components: import("../../tokens/session.ts").SessionComponent[];
                record(component: import("../../tokens/session.ts").SessionComponent): void;
            };
            readonly authorize: (resource: import("../../request/access.ts").Resource, permit?: import("../../http/admission.ts").AdmissionYield) => Promise<import("../../request/access.ts").AccessCheck>;
            readonly authorizeCommand: (resource: import("../../request/access.ts").Resource, denied: () => Error) => Promise<import("../../request/access.ts").AccessCommandAuthorization>;
        };
    }>>) => import("elysia/types").MaybePromise<void>;
    readonly path: string;
    route?: string;
    rid?: string;
    request: Request;
    store: {};
    body: {
        expected_head: number | null;
    };
    query: Record<string, string | undefined>;
    params: {
        digest: string;
    };
    headers: {
        "idempotency-key": string;
    };
    cookie: Record<string, import("elysia").Cookie<unknown>>;
    readonly admission: import("../../http/admission.ts").Admission;
    readonly runWritePreflight: (request: Request) => Promise<void>;
    readonly job: {
        deadline: number;
        signal: AbortSignal;
        admitBy?: number;
    };
    readonly actor: import("../../request/access.ts").AccountActor | {
        kind: 'anonymous';
    };
    readonly session: {
        readonly components: import("../../tokens/session.ts").SessionComponent[];
        record(component: import("../../tokens/session.ts").SessionComponent): void;
    };
    readonly authorize: (resource: import("../../request/access.ts").Resource, permit?: import("../../http/admission.ts").AdmissionYield) => Promise<import("../../request/access.ts").AccessCheck>;
    readonly authorizeCommand: (resource: import("../../request/access.ts").Resource, denied: () => Error) => Promise<import("../../request/access.ts").AccessCommandAuthorization>;
}) => Promise<{
    digest: string;
    head: number;
}>, {
    params: import("typebox").TObject<{
        digest: import("typebox").TString;
    }>;
    headers: import("typebox").TObject<{
        "idempotency-key": import("typebox").TString;
    }>;
    body: import("typebox").TObject<{
        expected_head: import("typebox").TUnion<[import("typebox").TInteger, import("typebox").TNull]>;
    }>;
    response: {
        200: import("typebox").TObject<{
            digest: import("typebox").TString;
            head: import("typebox").TInteger;
        }> & {
            headers: {
                "rezics-session-token": import("typebox").TString;
            };
        };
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
    };
    detail: {
        operationId: string;
        'x-exposure': string;
        'x-action': string;
        'x-authority-resource-types': string[];
        'x-authority-resource-id': string;
        'x-rate-limit': Readonly<{
            family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
            units: 1 | 'commands';
        }>;
        security: {
            bearerAuth: never[];
        }[];
    };
}>;
