import type { Pool } from 'pg';
import type { createApp } from '../http/route-metadata.ts';
import { type FirstPostViewPorts } from './receipt-view.ts';
export declare const contributionProgressGate = "contribution_progress";
/** The composition supplies a private admission and owner reads only for an explicitly installed trial. */
export declare function contributionProgressRoutes(app: ReturnType<typeof createApp>, deps: {
    pool: Pool;
    trialView(deadline: number): FirstPostViewPorts | null;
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
}, "get", "/v1/contributionProgress", import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
    response: {
        200: import("typebox").TUnion<[import("typebox").TObject<{
            admission: import("typebox").TLiteral<"closed">;
        }>, import("typebox").TObject<{
            admission: import("typebox").TLiteral<"admitted">;
            progress: import("typebox").TObject<{
                track: import("typebox").TLiteral<"contribution">;
                version: import("typebox").TLiteral<1>;
                level: import("typebox").TUnion<[import("typebox").TLiteral<1>, import("typebox").TLiteral<2>]>;
                totalXp: import("typebox").TInteger;
                levelStartXp: import("typebox").TInteger;
                nextLevelXp: import("typebox").TUnion<[import("typebox").TInteger, import("typebox").TNull]>;
            }>;
            explanation: import("typebox").TUnion<[import("typebox").TObject<{
                kind: import("typebox").TUnion<[import("typebox").TLiteral<"approved_opening_post">, import("typebox").TLiteral<"source_correction">]>;
                deltaXp: import("typebox").TInteger;
            }>, import("typebox").TNull]>;
            achievement: import("typebox").TOptional<import("typebox").TObject<{
                name: import("typebox").TString;
                status: import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TLiteral<"pending">, import("typebox").TLiteral<"refused">]>, import("typebox").TLiteral<"complete">]>;
            }>>;
            testCredit: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
                status: import("typebox").TUnion<[import("typebox").TLiteral<"pending">, import("typebox").TLiteral<"refused">]>;
            }>, import("typebox").TObject<{
                status: import("typebox").TLiteral<"complete">;
                issued: import("typebox").TString;
                available: import("typebox").TOptional<import("typebox").TString>;
            }>]>>;
        }>]>;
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
        'x-authority-resource-types': string[];
        'x-account-authority': string;
        'x-private-response': boolean;
        'x-action': string;
        security: {
            bearerAuth: never[];
        }[];
    };
}, {}, "/v1/contributionProgress">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>, {}, ({ actor, admission, authorize, job, set }: {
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
            admission: "closed";
        } | {
            admission: "admitted";
            progress: {
                track: "contribution";
                version: 1;
                level: 1 | 2;
                totalXp: number;
                levelStartXp: number;
                nextLevelXp: number | null;
            };
            explanation: {
                kind: "approved_opening_post" | "source_correction";
                deltaXp: number;
            } | null;
            achievement?: {
                name: string;
                status: "complete" | "pending" | "refused";
            };
            testCredit?: {
                status: "pending" | "refused";
            } | {
                status: "complete";
                issued: string;
                available?: string;
            };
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
            admission: "closed";
        } | {
            admission: "admitted";
            progress: {
                track: "contribution";
                version: 1;
                level: 1 | 2;
                totalXp: number;
                levelStartXp: number;
                nextLevelXp: number | null;
            };
            explanation: {
                kind: "approved_opening_post" | "source_correction";
                deltaXp: number;
            } | null;
            achievement?: {
                name: string;
                status: "complete" | "pending" | "refused";
            };
            testCredit?: {
                status: "pending" | "refused";
            } | {
                status: "complete";
                issued: string;
                available?: string;
            };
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
        response: {
            200: import("typebox").TUnion<[import("typebox").TObject<{
                admission: import("typebox").TLiteral<"closed">;
            }>, import("typebox").TObject<{
                admission: import("typebox").TLiteral<"admitted">;
                progress: import("typebox").TObject<{
                    track: import("typebox").TLiteral<"contribution">;
                    version: import("typebox").TLiteral<1>;
                    level: import("typebox").TUnion<[import("typebox").TLiteral<1>, import("typebox").TLiteral<2>]>;
                    totalXp: import("typebox").TInteger;
                    levelStartXp: import("typebox").TInteger;
                    nextLevelXp: import("typebox").TUnion<[import("typebox").TInteger, import("typebox").TNull]>;
                }>;
                explanation: import("typebox").TUnion<[import("typebox").TObject<{
                    kind: import("typebox").TUnion<[import("typebox").TLiteral<"approved_opening_post">, import("typebox").TLiteral<"source_correction">]>;
                    deltaXp: import("typebox").TInteger;
                }>, import("typebox").TNull]>;
                achievement: import("typebox").TOptional<import("typebox").TObject<{
                    name: import("typebox").TString;
                    status: import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TLiteral<"pending">, import("typebox").TLiteral<"refused">]>, import("typebox").TLiteral<"complete">]>;
                }>>;
                testCredit: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
                    status: import("typebox").TUnion<[import("typebox").TLiteral<"pending">, import("typebox").TLiteral<"refused">]>;
                }>, import("typebox").TObject<{
                    status: import("typebox").TLiteral<"complete">;
                    issued: import("typebox").TString;
                    available: import("typebox").TOptional<import("typebox").TString>;
                }>]>>;
            }>]>;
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
            'x-authority-resource-types': string[];
            'x-account-authority': string;
            'x-private-response': boolean;
            'x-action': string;
            security: {
                bearerAuth: never[];
            }[];
        };
    }, {}, "/v1/contributionProgress">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>>, NoInfer<import("elysia").DefaultSingleton & {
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
    query: Record<string, string | undefined>;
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
    admission: 'closed';
} | {
    admission: 'admitted';
    progress: import("../progression/track.ts").ContributionProgress;
    explanation: {
        kind: 'approved_opening_post' | 'source_correction';
        deltaXp: number;
    } | null;
    achievement?: {
        name: string;
        status: 'pending' | 'refused' | 'complete';
    };
    testCredit?: {
        status: 'pending' | 'refused';
    } | {
        status: 'complete';
        issued: string;
        available?: string;
    };
}>, {
    response: {
        200: import("typebox").TUnion<[import("typebox").TObject<{
            admission: import("typebox").TLiteral<"closed">;
        }>, import("typebox").TObject<{
            admission: import("typebox").TLiteral<"admitted">;
            progress: import("typebox").TObject<{
                track: import("typebox").TLiteral<"contribution">;
                version: import("typebox").TLiteral<1>;
                level: import("typebox").TUnion<[import("typebox").TLiteral<1>, import("typebox").TLiteral<2>]>;
                totalXp: import("typebox").TInteger;
                levelStartXp: import("typebox").TInteger;
                nextLevelXp: import("typebox").TUnion<[import("typebox").TInteger, import("typebox").TNull]>;
            }>;
            explanation: import("typebox").TUnion<[import("typebox").TObject<{
                kind: import("typebox").TUnion<[import("typebox").TLiteral<"approved_opening_post">, import("typebox").TLiteral<"source_correction">]>;
                deltaXp: import("typebox").TInteger;
            }>, import("typebox").TNull]>;
            achievement: import("typebox").TOptional<import("typebox").TObject<{
                name: import("typebox").TString;
                status: import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TLiteral<"pending">, import("typebox").TLiteral<"refused">]>, import("typebox").TLiteral<"complete">]>;
            }>>;
            testCredit: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
                status: import("typebox").TUnion<[import("typebox").TLiteral<"pending">, import("typebox").TLiteral<"refused">]>;
            }>, import("typebox").TObject<{
                status: import("typebox").TLiteral<"complete">;
                issued: import("typebox").TString;
                available: import("typebox").TOptional<import("typebox").TString>;
            }>]>>;
        }>]>;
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
        'x-authority-resource-types': string[];
        'x-account-authority': string;
        'x-private-response': boolean;
        'x-action': string;
        security: {
            bearerAuth: never[];
        }[];
    };
}>;
