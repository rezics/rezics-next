import type { Pool } from 'pg';
import { type Admission } from '../../http/admission.ts';
import { requiresNativeAdmission } from '../../http/request.ts';
import type { Access } from '../../request/access.ts';
import type { KeyRing } from '../../tokens/seal.ts';
import type { SessionComponent } from '../../tokens/session.ts';
import { type createApp } from '../../http/route-metadata.ts';
type Dependencies = {
    pool: Pool;
    routeKey: Uint8Array;
    access: () => Access;
    tokens: KeyRing;
    clock: () => Date;
};
export declare function chapterDiscoveryRoutes(app: ReturnType<typeof createApp>, dependencies: Dependencies): import("elysia/types").AddRoute<"", "local", import("elysia").DefaultSingleton, {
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
        subjects: {
            ":id": {
                chapters: {
                    $search: {
                        post: {
                            body: {
                                context: string;
                                scope: {
                                    kind: "catalogue";
                                } | {
                                    kind: "volumes";
                                } | {
                                    kind: "hosted";
                                    catalogueId: string;
                                    revisionId: string;
                                    sourceRevisionId: string;
                                };
                                languages: string[];
                                spoilerThreshold: 0 | 1 | 2;
                                placementKinds?: string[];
                                characters?: {
                                    match: "all" | "any";
                                    ids: string[];
                                };
                                filter?: {
                                    statement: {
                                        property: "schema:keywords";
                                        in: string[];
                                    };
                                } | {
                                    and: {
                                        statement: {
                                            property: "schema:keywords";
                                            in: string[];
                                        };
                                    }[];
                                } | {
                                    or: {
                                        statement: {
                                            property: "schema:keywords";
                                            in: string[];
                                        };
                                    }[];
                                };
                                text?: string;
                                limit?: number;
                                cursor?: string;
                            };
                            params: {
                                id: string;
                            };
                            query: unknown;
                            headers: unknown;
                            response: {
                                200: {
                                    items: {
                                        placement: {
                                            holder: string;
                                            statement: string;
                                            position?: string;
                                        };
                                        chapter: {
                                            id: string;
                                            label: {
                                                value: string;
                                                language: string;
                                            };
                                        };
                                        volume?: {
                                            id: string;
                                            label: {
                                                value: string;
                                                language: string;
                                            };
                                            statement: string;
                                            position?: string;
                                        };
                                        hostedHref?: string;
                                        matched: {
                                            placementKind?: string;
                                            characters: string[];
                                            tags: string[];
                                        };
                                    }[];
                                    labels: {
                                        id: string;
                                        label: {
                                            value: string;
                                            language: string;
                                        };
                                    }[];
                                    next: string | null;
                                    basis: "recordedFacts";
                                };
                                202: {
                                    preparing: true;
                                    next: string;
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
}, import("elysia").DefaultEphemeral, {
    derive: {
        readonly admission: Admission;
        readonly runWritePreflight: (request: globalThis.Request) => Promise<void>;
        readonly job: {
            deadline: number;
            signal: AbortSignal;
            admitBy?: number;
        };
        readonly actor: import("../../request/access.ts").AccountActor | {
            kind: 'anonymous';
        };
        readonly session: {
            readonly components: SessionComponent[];
            record(component: SessionComponent): void;
        };
        readonly authorize: (resource: import("../../request/access.ts").Resource, permit?: import("../../http/admission.ts").AdmissionYield) => Promise<import("../../request/access.ts").AccessCheck>;
        readonly authorizeCommand: (resource: import("../../request/access.ts").Resource, denied: () => Error) => Promise<import("../../request/access.ts").AccessCommandAuthorization>;
    };
    schema: {};
    schemas: {};
    response: {};
    error: [];
}, "post", "/v1/subjects/:id/chapters/$facets", import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
    params: import("typebox").TObject<{
        id: import("typebox").TString;
    }>;
    body: import("typebox").TObject<{
        context: import("typebox").TString;
        scope: import("typebox").TUnion<[import("typebox").TObject<{
            kind: import("typebox").TLiteral<"catalogue">;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"volumes">;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"hosted">;
            catalogueId: import("typebox").TString;
            revisionId: import("typebox").TString;
            sourceRevisionId: import("typebox").TString;
        }>]>;
        languages: import("typebox").TArray<import("typebox").TString>;
        spoilerThreshold: import("typebox").TUnion<[import("typebox").TLiteral<0>, import("typebox").TLiteral<1>, import("typebox").TLiteral<2>]>;
        placementKinds: import("typebox").TOptional<import("typebox").TArray<import("typebox").TString>>;
        characters: import("typebox").TOptional<import("typebox").TObject<{
            match: import("typebox").TUnion<[import("typebox").TLiteral<"any">, import("typebox").TLiteral<"all">]>;
            ids: import("typebox").TArray<import("typebox").TString>;
        }>>;
        filter: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
            statement: import("typebox").TObject<{
                property: import("typebox").TLiteral<"schema:keywords">;
                in: import("typebox").TArray<import("typebox").TString>;
            }>;
        }>, import("typebox").TObject<{
            and: import("typebox").TArray<import("typebox").TObject<{
                statement: import("typebox").TObject<{
                    property: import("typebox").TLiteral<"schema:keywords">;
                    in: import("typebox").TArray<import("typebox").TString>;
                }>;
            }>>;
        }>, import("typebox").TObject<{
            or: import("typebox").TArray<import("typebox").TObject<{
                statement: import("typebox").TObject<{
                    property: import("typebox").TLiteral<"schema:keywords">;
                    in: import("typebox").TArray<import("typebox").TString>;
                }>;
            }>>;
        }>]>>;
        text: import("typebox").TOptional<import("typebox").TString>;
        facets: import("typebox").TArray<import("typebox").TObject<{
            property: import("typebox").TUnion<[import("typebox").TLiteral<"rezics:chapterKind">, import("typebox").TLiteral<"schema:character">, import("typebox").TLiteral<"schema:keywords">]>;
            size: import("typebox").TOptional<import("typebox").TInteger>;
            cursor: import("typebox").TOptional<import("typebox").TString>;
            text: import("typebox").TOptional<import("typebox").TString>;
        }>>;
    }>;
    response: {
        202: import("typebox").TObject<{
            preparing: import("typebox").TLiteral<true>;
            next: import("typebox").TString;
        }>;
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
        200: import("typebox").TObject<{
            facets: import("typebox").TArray<import("typebox").TObject<{
                property: import("typebox").TUnion<[import("typebox").TLiteral<"rezics:chapterKind">, import("typebox").TLiteral<"schema:character">, import("typebox").TLiteral<"schema:keywords">]>;
                items: import("typebox").TArray<import("typebox").TObject<{
                    id: import("typebox").TString;
                    label: import("typebox").TObject<{
                        value: import("typebox").TString;
                        language: import("typebox").TString;
                    }>;
                }>>;
                next: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            }>>;
        }>;
    };
    detail: {
        operationId: string;
        [requiresNativeAdmission]: boolean;
        'x-exposure': string;
        'x-action': string;
        'x-read-only': boolean;
        'x-private-response': boolean;
        security: ({
            bearerAuth: never[];
        } | {
            bearerAuth?: never;
        })[];
    };
}, {}, "/v1/subjects/:id/chapters/$facets">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>, {}, (context: {
    server: import("elysia").Server | null;
    redirect: import("elysia").redirect;
    set: {
        headers: import("elysia").HTTPHeaders;
        status?: number | keyof import("elysia").StatusMap;
        cookie?: Record<string, import("elysia").BaseCookie>;
        redirect?: never;
    };
    status: import("elysia").SelectiveStatus<{
        202: {
            preparing: true;
            next: string;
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
            facets: {
                property: "rezics:chapterKind" | "schema:character" | "schema:keywords";
                items: {
                    id: string;
                    label: {
                        value: string;
                        language: string;
                    };
                }[];
                next: string | null;
            }[];
        };
    }>;
    problem: import("elysia").SelectiveProblem<{
        202: {
            preparing: true;
            next: string;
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
            facets: {
                property: "rezics:chapterKind" | "schema:character" | "schema:keywords";
                items: {
                    id: string;
                    label: {
                        value: string;
                        language: string;
                    };
                }[];
                next: string | null;
            }[];
        };
    }>;
    defer: (fn: import("elysia/types").AfterResponseHandler<NoInfer<import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
        params: import("typebox").TObject<{
            id: import("typebox").TString;
        }>;
        body: import("typebox").TObject<{
            context: import("typebox").TString;
            scope: import("typebox").TUnion<[import("typebox").TObject<{
                kind: import("typebox").TLiteral<"catalogue">;
            }>, import("typebox").TObject<{
                kind: import("typebox").TLiteral<"volumes">;
            }>, import("typebox").TObject<{
                kind: import("typebox").TLiteral<"hosted">;
                catalogueId: import("typebox").TString;
                revisionId: import("typebox").TString;
                sourceRevisionId: import("typebox").TString;
            }>]>;
            languages: import("typebox").TArray<import("typebox").TString>;
            spoilerThreshold: import("typebox").TUnion<[import("typebox").TLiteral<0>, import("typebox").TLiteral<1>, import("typebox").TLiteral<2>]>;
            placementKinds: import("typebox").TOptional<import("typebox").TArray<import("typebox").TString>>;
            characters: import("typebox").TOptional<import("typebox").TObject<{
                match: import("typebox").TUnion<[import("typebox").TLiteral<"any">, import("typebox").TLiteral<"all">]>;
                ids: import("typebox").TArray<import("typebox").TString>;
            }>>;
            filter: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
                statement: import("typebox").TObject<{
                    property: import("typebox").TLiteral<"schema:keywords">;
                    in: import("typebox").TArray<import("typebox").TString>;
                }>;
            }>, import("typebox").TObject<{
                and: import("typebox").TArray<import("typebox").TObject<{
                    statement: import("typebox").TObject<{
                        property: import("typebox").TLiteral<"schema:keywords">;
                        in: import("typebox").TArray<import("typebox").TString>;
                    }>;
                }>>;
            }>, import("typebox").TObject<{
                or: import("typebox").TArray<import("typebox").TObject<{
                    statement: import("typebox").TObject<{
                        property: import("typebox").TLiteral<"schema:keywords">;
                        in: import("typebox").TArray<import("typebox").TString>;
                    }>;
                }>>;
            }>]>>;
            text: import("typebox").TOptional<import("typebox").TString>;
            facets: import("typebox").TArray<import("typebox").TObject<{
                property: import("typebox").TUnion<[import("typebox").TLiteral<"rezics:chapterKind">, import("typebox").TLiteral<"schema:character">, import("typebox").TLiteral<"schema:keywords">]>;
                size: import("typebox").TOptional<import("typebox").TInteger>;
                cursor: import("typebox").TOptional<import("typebox").TString>;
                text: import("typebox").TOptional<import("typebox").TString>;
            }>>;
        }>;
        response: {
            202: import("typebox").TObject<{
                preparing: import("typebox").TLiteral<true>;
                next: import("typebox").TString;
            }>;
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
            200: import("typebox").TObject<{
                facets: import("typebox").TArray<import("typebox").TObject<{
                    property: import("typebox").TUnion<[import("typebox").TLiteral<"rezics:chapterKind">, import("typebox").TLiteral<"schema:character">, import("typebox").TLiteral<"schema:keywords">]>;
                    items: import("typebox").TArray<import("typebox").TObject<{
                        id: import("typebox").TString;
                        label: import("typebox").TObject<{
                            value: import("typebox").TString;
                            language: import("typebox").TString;
                        }>;
                    }>>;
                    next: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                }>>;
            }>;
        };
        detail: {
            operationId: string;
            [requiresNativeAdmission]: boolean;
            'x-exposure': string;
            'x-action': string;
            'x-read-only': boolean;
            'x-private-response': boolean;
            security: ({
                bearerAuth: never[];
            } | {
                bearerAuth?: never;
            })[];
        };
    }, {}, "/v1/subjects/:id/chapters/$facets">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>>, NoInfer<import("elysia").DefaultSingleton & {
        derive: {
            readonly admission: Admission;
            readonly runWritePreflight: (request: globalThis.Request) => Promise<void>;
            readonly job: {
                deadline: number;
                signal: AbortSignal;
                admitBy?: number;
            };
            readonly actor: import("../../request/access.ts").AccountActor | {
                kind: 'anonymous';
            };
            readonly session: {
                readonly components: SessionComponent[];
                record(component: SessionComponent): void;
            };
            readonly authorize: (resource: import("../../request/access.ts").Resource, permit?: import("../../http/admission.ts").AdmissionYield) => Promise<import("../../request/access.ts").AccessCheck>;
            readonly authorizeCommand: (resource: import("../../request/access.ts").Resource, denied: () => Error) => Promise<import("../../request/access.ts").AccessCommandAuthorization>;
        };
    }>>) => import("elysia/types").MaybePromise<void>;
    readonly path: string;
    route?: string;
    rid?: string;
    request: globalThis.Request;
    store: {};
    body: {
        context: string;
        scope: {
            kind: "catalogue";
        } | {
            kind: "volumes";
        } | {
            kind: "hosted";
            catalogueId: string;
            revisionId: string;
            sourceRevisionId: string;
        };
        languages: string[];
        spoilerThreshold: 0 | 1 | 2;
        placementKinds?: string[];
        characters?: {
            match: "all" | "any";
            ids: string[];
        };
        filter?: {
            statement: {
                property: "schema:keywords";
                in: string[];
            };
        } | {
            and: {
                statement: {
                    property: "schema:keywords";
                    in: string[];
                };
            }[];
        } | {
            or: {
                statement: {
                    property: "schema:keywords";
                    in: string[];
                };
            }[];
        };
        text?: string;
        facets: {
            property: "rezics:chapterKind" | "schema:character" | "schema:keywords";
            size?: number;
            cursor?: string;
            text?: string;
        }[];
    };
    query: Record<string, string | undefined>;
    params: {
        id: string;
    };
    headers: Record<string, string | undefined>;
    cookie: Record<string, import("elysia").Cookie<unknown>>;
    readonly admission: Admission;
    readonly runWritePreflight: (request: globalThis.Request) => Promise<void>;
    readonly job: {
        deadline: number;
        signal: AbortSignal;
        admitBy?: number;
    };
    readonly actor: import("../../request/access.ts").AccountActor | {
        kind: 'anonymous';
    };
    readonly session: {
        readonly components: SessionComponent[];
        record(component: SessionComponent): void;
    };
    readonly authorize: (resource: import("../../request/access.ts").Resource, permit?: import("../../http/admission.ts").AdmissionYield) => Promise<import("../../request/access.ts").AccessCheck>;
    readonly authorizeCommand: (resource: import("../../request/access.ts").Resource, denied: () => Error) => Promise<import("../../request/access.ts").AccessCommandAuthorization>;
}) => Promise<{
    facets: {
        property: "rezics:chapterKind" | "schema:character" | "schema:keywords";
        items: {
            id: string;
            label: {
                value: string;
                language: string;
            };
        }[];
        next: string | null;
    }[];
} | {
    preparing: true;
    next: string;
}>, {
    params: import("typebox").TObject<{
        id: import("typebox").TString;
    }>;
    body: import("typebox").TObject<{
        context: import("typebox").TString;
        scope: import("typebox").TUnion<[import("typebox").TObject<{
            kind: import("typebox").TLiteral<"catalogue">;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"volumes">;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"hosted">;
            catalogueId: import("typebox").TString;
            revisionId: import("typebox").TString;
            sourceRevisionId: import("typebox").TString;
        }>]>;
        languages: import("typebox").TArray<import("typebox").TString>;
        spoilerThreshold: import("typebox").TUnion<[import("typebox").TLiteral<0>, import("typebox").TLiteral<1>, import("typebox").TLiteral<2>]>;
        placementKinds: import("typebox").TOptional<import("typebox").TArray<import("typebox").TString>>;
        characters: import("typebox").TOptional<import("typebox").TObject<{
            match: import("typebox").TUnion<[import("typebox").TLiteral<"any">, import("typebox").TLiteral<"all">]>;
            ids: import("typebox").TArray<import("typebox").TString>;
        }>>;
        filter: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
            statement: import("typebox").TObject<{
                property: import("typebox").TLiteral<"schema:keywords">;
                in: import("typebox").TArray<import("typebox").TString>;
            }>;
        }>, import("typebox").TObject<{
            and: import("typebox").TArray<import("typebox").TObject<{
                statement: import("typebox").TObject<{
                    property: import("typebox").TLiteral<"schema:keywords">;
                    in: import("typebox").TArray<import("typebox").TString>;
                }>;
            }>>;
        }>, import("typebox").TObject<{
            or: import("typebox").TArray<import("typebox").TObject<{
                statement: import("typebox").TObject<{
                    property: import("typebox").TLiteral<"schema:keywords">;
                    in: import("typebox").TArray<import("typebox").TString>;
                }>;
            }>>;
        }>]>>;
        text: import("typebox").TOptional<import("typebox").TString>;
        facets: import("typebox").TArray<import("typebox").TObject<{
            property: import("typebox").TUnion<[import("typebox").TLiteral<"rezics:chapterKind">, import("typebox").TLiteral<"schema:character">, import("typebox").TLiteral<"schema:keywords">]>;
            size: import("typebox").TOptional<import("typebox").TInteger>;
            cursor: import("typebox").TOptional<import("typebox").TString>;
            text: import("typebox").TOptional<import("typebox").TString>;
        }>>;
    }>;
    response: {
        202: import("typebox").TObject<{
            preparing: import("typebox").TLiteral<true>;
            next: import("typebox").TString;
        }>;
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
        200: import("typebox").TObject<{
            facets: import("typebox").TArray<import("typebox").TObject<{
                property: import("typebox").TUnion<[import("typebox").TLiteral<"rezics:chapterKind">, import("typebox").TLiteral<"schema:character">, import("typebox").TLiteral<"schema:keywords">]>;
                items: import("typebox").TArray<import("typebox").TObject<{
                    id: import("typebox").TString;
                    label: import("typebox").TObject<{
                        value: import("typebox").TString;
                        language: import("typebox").TString;
                    }>;
                }>>;
                next: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            }>>;
        }>;
    };
    detail: {
        operationId: string;
        [requiresNativeAdmission]: boolean;
        'x-exposure': string;
        'x-action': string;
        'x-read-only': boolean;
        'x-private-response': boolean;
        security: ({
            bearerAuth: never[];
        } | {
            bearerAuth?: never;
        })[];
    };
}>;
export {};
