import { type createApp } from '../http/route-metadata.ts';
import type { Access } from '../request/access.ts';
import type { Pool } from 'pg';
type Dependencies = Readonly<{
    pool: Pool;
    access: Access;
    routeKey: Uint8Array;
    clock: () => Date;
}>;
export declare function sourceFenceRoutes(app: ReturnType<typeof createApp>, dependencies: Dependencies): import("elysia/types").AddRoute<"", "local", import("elysia").DefaultSingleton, {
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
}, "get", "/v1/sourceFences/$check", import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
    query: {
        '~standard': {
            version: 1;
            vendor: string;
            types: {
                input: {
                    source: string;
                    externalId: string;
                    fieldGroup: "cover" | "facts" | "summary";
                };
                output: {
                    source: string;
                    externalId: string;
                    fieldGroup: "cover" | "facts" | "summary";
                };
            } | undefined;
            validate(value: unknown): {
                value: {
                    source: string;
                    externalId: string;
                    fieldGroup: "cover" | "facts" | "summary";
                };
                issues?: never;
            } | {
                value?: never;
                issues: {
                    message: string;
                }[];
            };
            jsonSchema: {
                input: () => import("typebox").TObject<{
                    source: import("typebox").TString;
                    externalId: import("typebox").TString;
                    fieldGroup: import("typebox").TUnion<[import("typebox").TLiteral<"facts">, import("typebox").TLiteral<"summary">, import("typebox").TLiteral<"cover">]>;
                }>;
                output: () => import("typebox").TObject<{
                    source: import("typebox").TString;
                    externalId: import("typebox").TString;
                    fieldGroup: import("typebox").TUnion<[import("typebox").TLiteral<"facts">, import("typebox").TLiteral<"summary">, import("typebox").TLiteral<"cover">]>;
                }>;
            };
        };
    };
    response: {
        200: {
            '~standard': {
                version: 1;
                vendor: string;
                types: {
                    input: {
                        fenced: boolean;
                        securityRevision: string | null;
                    };
                    output: {
                        fenced: boolean;
                        securityRevision: string | null;
                    };
                } | undefined;
                validate(value: unknown): {
                    value: {
                        fenced: boolean;
                        securityRevision: string | null;
                    };
                    issues?: never;
                } | {
                    value?: never;
                    issues: {
                        message: string;
                    }[];
                };
                jsonSchema: {
                    input: () => import("typebox").TObject<{
                        fenced: import("typebox").TBoolean;
                        securityRevision: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    }>;
                    output: () => import("typebox").TObject<{
                        fenced: import("typebox").TBoolean;
                        securityRevision: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    }>;
                };
            };
        } & {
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
        500: import("typebox").TObject<{
            type: import("typebox").TSchema;
            title: import("typebox").TSchema;
            status: import("typebox").TLiteral<number>;
            code: import("typebox").TSchema;
            retryable: import("typebox").TSchema;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
            effect_status: import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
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
    };
    detail: {
        operationId: string;
        'x-exposure': string;
        'x-action': string;
        security: {
            bearerAuth: never[];
        }[];
    };
    mapResponse: unknown;
}, {}, "/v1/sourceFences/$check">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>, {}, ({ actor, query, request, admission, job, session }: {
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
            fenced: boolean;
            securityRevision: string | null;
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
        500: {
            type: unknown;
            title: unknown;
            status: number;
            code: unknown;
            retryable: unknown;
            request_id: string;
            detail: unknown;
            errors: unknown;
            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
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
            fenced: boolean;
            securityRevision: string | null;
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
        500: {
            type: unknown;
            title: unknown;
            status: number;
            code: unknown;
            retryable: unknown;
            request_id: string;
            detail: unknown;
            errors: unknown;
            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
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
        query: {
            '~standard': {
                version: 1;
                vendor: string;
                types: {
                    input: {
                        source: string;
                        externalId: string;
                        fieldGroup: "cover" | "facts" | "summary";
                    };
                    output: {
                        source: string;
                        externalId: string;
                        fieldGroup: "cover" | "facts" | "summary";
                    };
                } | undefined;
                validate(value: unknown): {
                    value: {
                        source: string;
                        externalId: string;
                        fieldGroup: "cover" | "facts" | "summary";
                    };
                    issues?: never;
                } | {
                    value?: never;
                    issues: {
                        message: string;
                    }[];
                };
                jsonSchema: {
                    input: () => import("typebox").TObject<{
                        source: import("typebox").TString;
                        externalId: import("typebox").TString;
                        fieldGroup: import("typebox").TUnion<[import("typebox").TLiteral<"facts">, import("typebox").TLiteral<"summary">, import("typebox").TLiteral<"cover">]>;
                    }>;
                    output: () => import("typebox").TObject<{
                        source: import("typebox").TString;
                        externalId: import("typebox").TString;
                        fieldGroup: import("typebox").TUnion<[import("typebox").TLiteral<"facts">, import("typebox").TLiteral<"summary">, import("typebox").TLiteral<"cover">]>;
                    }>;
                };
            };
        };
        response: {
            200: {
                '~standard': {
                    version: 1;
                    vendor: string;
                    types: {
                        input: {
                            fenced: boolean;
                            securityRevision: string | null;
                        };
                        output: {
                            fenced: boolean;
                            securityRevision: string | null;
                        };
                    } | undefined;
                    validate(value: unknown): {
                        value: {
                            fenced: boolean;
                            securityRevision: string | null;
                        };
                        issues?: never;
                    } | {
                        value?: never;
                        issues: {
                            message: string;
                        }[];
                    };
                    jsonSchema: {
                        input: () => import("typebox").TObject<{
                            fenced: import("typebox").TBoolean;
                            securityRevision: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                        }>;
                        output: () => import("typebox").TObject<{
                            fenced: import("typebox").TBoolean;
                            securityRevision: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                        }>;
                    };
                };
            } & {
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
            500: import("typebox").TObject<{
                type: import("typebox").TSchema;
                title: import("typebox").TSchema;
                status: import("typebox").TLiteral<number>;
                code: import("typebox").TSchema;
                retryable: import("typebox").TSchema;
                request_id: import("typebox").TString;
                detail?: import("typebox").TOptional<import("typebox").TString>;
                errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                    pointer: import("typebox").TString;
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
                }>>>;
                effect_status: import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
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
        };
        detail: {
            operationId: string;
            'x-exposure': string;
            'x-action': string;
            security: {
                bearerAuth: never[];
            }[];
        };
        mapResponse: unknown;
    }, {}, "/v1/sourceFences/$check">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>>, NoInfer<import("elysia").DefaultSingleton & {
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
        source: string;
        externalId: string;
        fieldGroup: "cover" | "facts" | "summary";
    };
    params: {};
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
}) => Promise<{
    fenced: boolean;
    securityRevision: string | null;
}>, {
    query: {
        '~standard': {
            version: 1;
            vendor: string;
            types: {
                input: {
                    source: string;
                    externalId: string;
                    fieldGroup: "cover" | "facts" | "summary";
                };
                output: {
                    source: string;
                    externalId: string;
                    fieldGroup: "cover" | "facts" | "summary";
                };
            } | undefined;
            validate(value: unknown): {
                value: {
                    source: string;
                    externalId: string;
                    fieldGroup: "cover" | "facts" | "summary";
                };
                issues?: never;
            } | {
                value?: never;
                issues: {
                    message: string;
                }[];
            };
            jsonSchema: {
                input: () => import("typebox").TObject<{
                    source: import("typebox").TString;
                    externalId: import("typebox").TString;
                    fieldGroup: import("typebox").TUnion<[import("typebox").TLiteral<"facts">, import("typebox").TLiteral<"summary">, import("typebox").TLiteral<"cover">]>;
                }>;
                output: () => import("typebox").TObject<{
                    source: import("typebox").TString;
                    externalId: import("typebox").TString;
                    fieldGroup: import("typebox").TUnion<[import("typebox").TLiteral<"facts">, import("typebox").TLiteral<"summary">, import("typebox").TLiteral<"cover">]>;
                }>;
            };
        };
    };
    response: {
        200: {
            '~standard': {
                version: 1;
                vendor: string;
                types: {
                    input: {
                        fenced: boolean;
                        securityRevision: string | null;
                    };
                    output: {
                        fenced: boolean;
                        securityRevision: string | null;
                    };
                } | undefined;
                validate(value: unknown): {
                    value: {
                        fenced: boolean;
                        securityRevision: string | null;
                    };
                    issues?: never;
                } | {
                    value?: never;
                    issues: {
                        message: string;
                    }[];
                };
                jsonSchema: {
                    input: () => import("typebox").TObject<{
                        fenced: import("typebox").TBoolean;
                        securityRevision: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    }>;
                    output: () => import("typebox").TObject<{
                        fenced: import("typebox").TBoolean;
                        securityRevision: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    }>;
                };
            };
        } & {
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
        500: import("typebox").TObject<{
            type: import("typebox").TSchema;
            title: import("typebox").TSchema;
            status: import("typebox").TLiteral<number>;
            code: import("typebox").TSchema;
            retryable: import("typebox").TSchema;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
            effect_status: import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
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
    };
    detail: {
        operationId: string;
        'x-exposure': string;
        'x-action': string;
        security: {
            bearerAuth: never[];
        }[];
    };
    mapResponse({ set }: {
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
                fenced: boolean;
                securityRevision: string | null;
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
            500: {
                type: unknown;
                title: unknown;
                status: number;
                code: unknown;
                retryable: unknown;
                request_id: string;
                detail: unknown;
                errors: unknown;
                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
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
                fenced: boolean;
                securityRevision: string | null;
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
            500: {
                type: unknown;
                title: unknown;
                status: number;
                code: unknown;
                retryable: unknown;
                request_id: string;
                detail: unknown;
                errors: unknown;
                effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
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
        defer: (fn: import("elysia/types").AfterResponseHandler<import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
            query: {
                '~standard': {
                    version: 1;
                    vendor: string;
                    types: {
                        input: {
                            source: string;
                            externalId: string;
                            fieldGroup: "cover" | "facts" | "summary";
                        };
                        output: {
                            source: string;
                            externalId: string;
                            fieldGroup: "cover" | "facts" | "summary";
                        };
                    } | undefined;
                    validate(value: unknown): {
                        value: {
                            source: string;
                            externalId: string;
                            fieldGroup: "cover" | "facts" | "summary";
                        };
                        issues?: never;
                    } | {
                        value?: never;
                        issues: {
                            message: string;
                        }[];
                    };
                    jsonSchema: {
                        input: () => import("typebox").TObject<{
                            source: import("typebox").TString;
                            externalId: import("typebox").TString;
                            fieldGroup: import("typebox").TUnion<[import("typebox").TLiteral<"facts">, import("typebox").TLiteral<"summary">, import("typebox").TLiteral<"cover">]>;
                        }>;
                        output: () => import("typebox").TObject<{
                            source: import("typebox").TString;
                            externalId: import("typebox").TString;
                            fieldGroup: import("typebox").TUnion<[import("typebox").TLiteral<"facts">, import("typebox").TLiteral<"summary">, import("typebox").TLiteral<"cover">]>;
                        }>;
                    };
                };
            };
            response: {
                200: {
                    '~standard': {
                        version: 1;
                        vendor: string;
                        types: {
                            input: {
                                fenced: boolean;
                                securityRevision: string | null;
                            };
                            output: {
                                fenced: boolean;
                                securityRevision: string | null;
                            };
                        } | undefined;
                        validate(value: unknown): {
                            value: {
                                fenced: boolean;
                                securityRevision: string | null;
                            };
                            issues?: never;
                        } | {
                            value?: never;
                            issues: {
                                message: string;
                            }[];
                        };
                        jsonSchema: {
                            input: () => import("typebox").TObject<{
                                fenced: import("typebox").TBoolean;
                                securityRevision: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                            }>;
                            output: () => import("typebox").TObject<{
                                fenced: import("typebox").TBoolean;
                                securityRevision: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                            }>;
                        };
                    };
                } & {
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
                500: import("typebox").TObject<{
                    type: import("typebox").TSchema;
                    title: import("typebox").TSchema;
                    status: import("typebox").TLiteral<number>;
                    code: import("typebox").TSchema;
                    retryable: import("typebox").TSchema;
                    request_id: import("typebox").TString;
                    detail?: import("typebox").TOptional<import("typebox").TString>;
                    errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                        pointer: import("typebox").TString;
                        code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
                    }>>>;
                    effect_status: import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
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
            };
            detail: {
                operationId: string;
                'x-exposure': string;
                'x-action': string;
                security: {
                    bearerAuth: never[];
                }[];
            };
            mapResponse: unknown;
        }, {}, "/v1/sourceFences/$check">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>, import("elysia").DefaultSingleton & {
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
        } & {
            derive: unknown;
        }>) => import("elysia/types").MaybePromise<void>;
        readonly path: string;
        route?: string;
        rid?: string;
        request: Request;
        store: {};
        body: unknown;
        query: {
            source: string;
            externalId: string;
            fieldGroup: "cover" | "facts" | "summary";
        };
        params: {};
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
    } & {
        responseValue: {
            type: unknown;
            title: unknown;
            status: number;
            code: unknown;
            retryable: unknown;
            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
            request_id: string;
            detail: unknown;
            errors: unknown;
        } | {
            type: unknown;
            title: unknown;
            status: number;
            code: unknown;
            retryable: unknown;
            request_id: string;
            detail: unknown;
            errors: unknown;
            effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
        } | {
            fenced: boolean;
            securityRevision: string | null;
        };
    }): void;
}>;
export {};
