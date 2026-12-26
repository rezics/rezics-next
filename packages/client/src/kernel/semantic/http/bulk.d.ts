import type { Pool } from 'pg';
import type { OpenAPIV3 } from 'openapi-types';
import { type createApp } from '../../http/route-metadata.ts';
import { type Access } from '../../request/access.ts';
export { BULK_WRITE_ROUTE, PROBLEM_TYPE_BASE, bulkWriteAction, bulkWriteCommandProblem, bulkWriteDiagnostics, bulkWriteUnavailableSchema, logBulkWriteUnavailable, logPendingFenceFailure, } from './batch.ts';
export type { BulkWriteAction, BulkWriteProblemBody, BulkWriteTransactionPhase } from './batch.ts';
export declare function bulkRoutes(app: ReturnType<typeof createApp>, { pool, routeKey, access, clock }: {
    pool: Pool;
    routeKey: Uint8Array;
    access: () => Access;
    clock: () => Date;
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
}, "post", "/v1/subjects/$batchWrite", import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
    body: import("typebox").TObject<{
        commands: import("typebox").TArray<import("typebox").TUnsafe<{
            key: string;
            source: {
                source: string;
                external_id: string;
                record_revision: string;
                digest: string;
                converter_revision: string;
                field_group: "cover" | "facts" | "summary";
            };
            op: "create";
            subject: {
                type: string;
                labels: Record<string, string>;
                descriptions?: Record<string, string>;
                aliases?: Record<string, string[]>;
            };
        } | {
            key: string;
            source: {
                source: string;
                external_id: string;
                record_revision: string;
                digest: string;
                converter_revision: string;
                field_group: "cover" | "facts" | "summary";
            };
            op: "propose";
            subject: string;
            statement: {
                property: {
                    id: string;
                };
                value: {
                    type: "value";
                    content: unknown;
                } | {
                    type: "somevalue";
                } | {
                    type: "novalue";
                };
                qualifiers?: ({
                    property: {
                        id: string;
                    };
                    value: {
                        type: "value";
                        content: unknown;
                    };
                } | {
                    property: {
                        id: string;
                    };
                    value: {
                        type: "somevalue";
                    } | {
                        type: "novalue";
                    };
                })[];
                references: {
                    parts: ({
                        property: {
                            id: string;
                        };
                        value: {
                            type: "value";
                            content: unknown;
                        };
                    } | {
                        property: {
                            id: string;
                        };
                        value: {
                            type: "somevalue";
                        } | {
                            type: "novalue";
                        };
                    })[];
                }[];
                rank?: "normal" | "preferred";
            };
            rights?: {
                license: string;
                obligations: ("cc:Attribution" | "cc:Notice" | "cc:ShareAlike" | "cc:SourceCode")[];
                attribution: string;
            };
        } | {
            key: string;
            source: {
                source: string;
                external_id: string;
                record_revision: string;
                digest: string;
                converter_revision: string;
                field_group: "cover" | "facts" | "summary";
            };
            op: "retract";
            subject: string;
            candidate: string;
            references: {
                parts: ({
                    property: {
                        id: string;
                    };
                    value: {
                        type: "value";
                        content: unknown;
                    };
                } | {
                    property: {
                        id: string;
                    };
                    value: {
                        type: "somevalue";
                    } | {
                        type: "novalue";
                    };
                })[];
            }[];
        }>>;
    }>;
    response: {
        200: import("typebox").TObject<{
            results: import("typebox").TArray<import("typebox").TUnion<[import("typebox").TObject<{
                key: import("typebox").TString;
                status: import("typebox").TUnion<[import("typebox").TLiteral<200>, import("typebox").TLiteral<201>]>;
                value: import("typebox").TUnion<[import("typebox").TObject<{
                    id: import("typebox").TString;
                    revision: import("typebox").TInteger;
                }>, import("typebox").TObject<{
                    candidate: import("typebox").TString;
                    revision: import("typebox").TInteger;
                }>, import("typebox").TObject<{
                    revision: import("typebox").TInteger;
                }>]>;
            }>, import("typebox").TObject<{
                status: import("typebox").TInteger;
                problem: import("typebox").TObject<{
                    type: import("typebox").TString;
                    title: import("typebox").TString;
                    status: import("typebox").TInteger;
                    retryable: import("typebox").TBoolean;
                    detail: import("typebox").TOptional<import("typebox").TString>;
                    errors: import("typebox").TOptional<import("typebox").TArray<import("typebox").TUnknown>>;
                }>;
                key: import("typebox").TString;
            }>]>>;
        }> & {
            headers: {
                readonly "rezics-session-token": import("typebox").TString;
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
        'x-rate-limit': Readonly<{
            family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
            units: 1 | 'commands';
        }>;
        security: {
            bearerAuth: never[];
        }[];
        requestBody: {
            required: true;
            content: {
                'application/json': {
                    schema: OpenAPIV3.SchemaObject;
                };
            };
        };
    };
}, {}, "/v1/subjects/$batchWrite">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>, {}, ({ body, actor, authorize, admission, job, session }: {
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
            results: ({
                key: string;
                status: 200 | 201;
                value: {
                    id: string;
                    revision: number;
                } | {
                    candidate: string;
                    revision: number;
                } | {
                    revision: number;
                };
            } | {
                status: number;
                problem: {
                    type: string;
                    title: string;
                    status: number;
                    retryable: boolean;
                    detail?: string;
                    errors?: unknown[];
                };
                key: string;
            })[];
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
            results: ({
                key: string;
                status: 200 | 201;
                value: {
                    id: string;
                    revision: number;
                } | {
                    candidate: string;
                    revision: number;
                } | {
                    revision: number;
                };
            } | {
                status: number;
                problem: {
                    type: string;
                    title: string;
                    status: number;
                    retryable: boolean;
                    detail?: string;
                    errors?: unknown[];
                };
                key: string;
            })[];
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
        body: import("typebox").TObject<{
            commands: import("typebox").TArray<import("typebox").TUnsafe<{
                key: string;
                source: {
                    source: string;
                    external_id: string;
                    record_revision: string;
                    digest: string;
                    converter_revision: string;
                    field_group: "cover" | "facts" | "summary";
                };
                op: "create";
                subject: {
                    type: string;
                    labels: Record<string, string>;
                    descriptions?: Record<string, string>;
                    aliases?: Record<string, string[]>;
                };
            } | {
                key: string;
                source: {
                    source: string;
                    external_id: string;
                    record_revision: string;
                    digest: string;
                    converter_revision: string;
                    field_group: "cover" | "facts" | "summary";
                };
                op: "propose";
                subject: string;
                statement: {
                    property: {
                        id: string;
                    };
                    value: {
                        type: "value";
                        content: unknown;
                    } | {
                        type: "somevalue";
                    } | {
                        type: "novalue";
                    };
                    qualifiers?: ({
                        property: {
                            id: string;
                        };
                        value: {
                            type: "value";
                            content: unknown;
                        };
                    } | {
                        property: {
                            id: string;
                        };
                        value: {
                            type: "somevalue";
                        } | {
                            type: "novalue";
                        };
                    })[];
                    references: {
                        parts: ({
                            property: {
                                id: string;
                            };
                            value: {
                                type: "value";
                                content: unknown;
                            };
                        } | {
                            property: {
                                id: string;
                            };
                            value: {
                                type: "somevalue";
                            } | {
                                type: "novalue";
                            };
                        })[];
                    }[];
                    rank?: "normal" | "preferred";
                };
                rights?: {
                    license: string;
                    obligations: ("cc:Attribution" | "cc:Notice" | "cc:ShareAlike" | "cc:SourceCode")[];
                    attribution: string;
                };
            } | {
                key: string;
                source: {
                    source: string;
                    external_id: string;
                    record_revision: string;
                    digest: string;
                    converter_revision: string;
                    field_group: "cover" | "facts" | "summary";
                };
                op: "retract";
                subject: string;
                candidate: string;
                references: {
                    parts: ({
                        property: {
                            id: string;
                        };
                        value: {
                            type: "value";
                            content: unknown;
                        };
                    } | {
                        property: {
                            id: string;
                        };
                        value: {
                            type: "somevalue";
                        } | {
                            type: "novalue";
                        };
                    })[];
                }[];
            }>>;
        }>;
        response: {
            200: import("typebox").TObject<{
                results: import("typebox").TArray<import("typebox").TUnion<[import("typebox").TObject<{
                    key: import("typebox").TString;
                    status: import("typebox").TUnion<[import("typebox").TLiteral<200>, import("typebox").TLiteral<201>]>;
                    value: import("typebox").TUnion<[import("typebox").TObject<{
                        id: import("typebox").TString;
                        revision: import("typebox").TInteger;
                    }>, import("typebox").TObject<{
                        candidate: import("typebox").TString;
                        revision: import("typebox").TInteger;
                    }>, import("typebox").TObject<{
                        revision: import("typebox").TInteger;
                    }>]>;
                }>, import("typebox").TObject<{
                    status: import("typebox").TInteger;
                    problem: import("typebox").TObject<{
                        type: import("typebox").TString;
                        title: import("typebox").TString;
                        status: import("typebox").TInteger;
                        retryable: import("typebox").TBoolean;
                        detail: import("typebox").TOptional<import("typebox").TString>;
                        errors: import("typebox").TOptional<import("typebox").TArray<import("typebox").TUnknown>>;
                    }>;
                    key: import("typebox").TString;
                }>]>>;
            }> & {
                headers: {
                    readonly "rezics-session-token": import("typebox").TString;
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
            'x-rate-limit': Readonly<{
                family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
                units: 1 | 'commands';
            }>;
            security: {
                bearerAuth: never[];
            }[];
            requestBody: {
                required: true;
                content: {
                    'application/json': {
                        schema: OpenAPIV3.SchemaObject;
                    };
                };
            };
        };
    }, {}, "/v1/subjects/$batchWrite">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>>, NoInfer<import("elysia").DefaultSingleton & {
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
        commands: ({
            key: string;
            source: {
                source: string;
                external_id: string;
                record_revision: string;
                digest: string;
                converter_revision: string;
                field_group: "cover" | "facts" | "summary";
            };
            op: "create";
            subject: {
                type: string;
                labels: Record<string, string>;
                descriptions?: Record<string, string>;
                aliases?: Record<string, string[]>;
            };
        } | {
            key: string;
            source: {
                source: string;
                external_id: string;
                record_revision: string;
                digest: string;
                converter_revision: string;
                field_group: "cover" | "facts" | "summary";
            };
            op: "propose";
            subject: string;
            statement: {
                property: {
                    id: string;
                };
                value: {
                    type: "value";
                    content: unknown;
                } | {
                    type: "somevalue";
                } | {
                    type: "novalue";
                };
                qualifiers?: ({
                    property: {
                        id: string;
                    };
                    value: {
                        type: "value";
                        content: unknown;
                    };
                } | {
                    property: {
                        id: string;
                    };
                    value: {
                        type: "somevalue";
                    } | {
                        type: "novalue";
                    };
                })[];
                references: {
                    parts: ({
                        property: {
                            id: string;
                        };
                        value: {
                            type: "value";
                            content: unknown;
                        };
                    } | {
                        property: {
                            id: string;
                        };
                        value: {
                            type: "somevalue";
                        } | {
                            type: "novalue";
                        };
                    })[];
                }[];
                rank?: "normal" | "preferred";
            };
            rights?: {
                license: string;
                obligations: ("cc:Attribution" | "cc:Notice" | "cc:ShareAlike" | "cc:SourceCode")[];
                attribution: string;
            };
        } | {
            key: string;
            source: {
                source: string;
                external_id: string;
                record_revision: string;
                digest: string;
                converter_revision: string;
                field_group: "cover" | "facts" | "summary";
            };
            op: "retract";
            subject: string;
            candidate: string;
            references: {
                parts: ({
                    property: {
                        id: string;
                    };
                    value: {
                        type: "value";
                        content: unknown;
                    };
                } | {
                    property: {
                        id: string;
                    };
                    value: {
                        type: "somevalue";
                    } | {
                        type: "novalue";
                    };
                })[];
            }[];
        })[];
    };
    query: Record<string, string | undefined>;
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
}) => Promise<{
    results: ({
        key: string;
        status: 200 | 201;
        value: {
            id: string;
            revision: number;
        } | {
            candidate: string;
            revision: number;
        } | {
            revision: number;
        };
    } | {
        key: string;
        status: number;
        problem: {
            type: string;
            title: string;
            status: number;
            retryable: boolean;
            detail?: string;
            errors?: unknown[];
        };
    })[];
}>, {
    body: import("typebox").TObject<{
        commands: import("typebox").TArray<import("typebox").TUnsafe<{
            key: string;
            source: {
                source: string;
                external_id: string;
                record_revision: string;
                digest: string;
                converter_revision: string;
                field_group: "cover" | "facts" | "summary";
            };
            op: "create";
            subject: {
                type: string;
                labels: Record<string, string>;
                descriptions?: Record<string, string>;
                aliases?: Record<string, string[]>;
            };
        } | {
            key: string;
            source: {
                source: string;
                external_id: string;
                record_revision: string;
                digest: string;
                converter_revision: string;
                field_group: "cover" | "facts" | "summary";
            };
            op: "propose";
            subject: string;
            statement: {
                property: {
                    id: string;
                };
                value: {
                    type: "value";
                    content: unknown;
                } | {
                    type: "somevalue";
                } | {
                    type: "novalue";
                };
                qualifiers?: ({
                    property: {
                        id: string;
                    };
                    value: {
                        type: "value";
                        content: unknown;
                    };
                } | {
                    property: {
                        id: string;
                    };
                    value: {
                        type: "somevalue";
                    } | {
                        type: "novalue";
                    };
                })[];
                references: {
                    parts: ({
                        property: {
                            id: string;
                        };
                        value: {
                            type: "value";
                            content: unknown;
                        };
                    } | {
                        property: {
                            id: string;
                        };
                        value: {
                            type: "somevalue";
                        } | {
                            type: "novalue";
                        };
                    })[];
                }[];
                rank?: "normal" | "preferred";
            };
            rights?: {
                license: string;
                obligations: ("cc:Attribution" | "cc:Notice" | "cc:ShareAlike" | "cc:SourceCode")[];
                attribution: string;
            };
        } | {
            key: string;
            source: {
                source: string;
                external_id: string;
                record_revision: string;
                digest: string;
                converter_revision: string;
                field_group: "cover" | "facts" | "summary";
            };
            op: "retract";
            subject: string;
            candidate: string;
            references: {
                parts: ({
                    property: {
                        id: string;
                    };
                    value: {
                        type: "value";
                        content: unknown;
                    };
                } | {
                    property: {
                        id: string;
                    };
                    value: {
                        type: "somevalue";
                    } | {
                        type: "novalue";
                    };
                })[];
            }[];
        }>>;
    }>;
    response: {
        200: import("typebox").TObject<{
            results: import("typebox").TArray<import("typebox").TUnion<[import("typebox").TObject<{
                key: import("typebox").TString;
                status: import("typebox").TUnion<[import("typebox").TLiteral<200>, import("typebox").TLiteral<201>]>;
                value: import("typebox").TUnion<[import("typebox").TObject<{
                    id: import("typebox").TString;
                    revision: import("typebox").TInteger;
                }>, import("typebox").TObject<{
                    candidate: import("typebox").TString;
                    revision: import("typebox").TInteger;
                }>, import("typebox").TObject<{
                    revision: import("typebox").TInteger;
                }>]>;
            }>, import("typebox").TObject<{
                status: import("typebox").TInteger;
                problem: import("typebox").TObject<{
                    type: import("typebox").TString;
                    title: import("typebox").TString;
                    status: import("typebox").TInteger;
                    retryable: import("typebox").TBoolean;
                    detail: import("typebox").TOptional<import("typebox").TString>;
                    errors: import("typebox").TOptional<import("typebox").TArray<import("typebox").TUnknown>>;
                }>;
                key: import("typebox").TString;
            }>]>>;
        }> & {
            headers: {
                readonly "rezics-session-token": import("typebox").TString;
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
        'x-rate-limit': Readonly<{
            family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
            units: 1 | 'commands';
        }>;
        security: {
            bearerAuth: never[];
        }[];
        requestBody: {
            required: true;
            content: {
                'application/json': {
                    schema: OpenAPIV3.SchemaObject;
                };
            };
        };
    };
}>;
