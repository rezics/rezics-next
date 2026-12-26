import type { createApp } from '../../http/route-metadata.ts';
import type { KnowledgeDependencies } from '../knowledge-model.ts';
export declare function benchmarkRoutes(app: ReturnType<typeof createApp>, deps: KnowledgeDependencies): import("elysia/types").AddRoute<"", "local", import("elysia").DefaultSingleton, {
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
        benchmarks: {
            get: {
                body: unknown;
                params: {};
                query: {
                    subjectId?: string;
                    releaseId?: string;
                    id?: string;
                    cursor?: string;
                };
                headers: unknown;
                response: {
                    200: {
                        items: {
                            subjectId: string;
                            title: string;
                            version: string;
                            category: string;
                            visibility: "private" | "public";
                            mode: "arena" | "exact" | "judgment" | "reported" | "rubric";
                            outputType: "code" | "image" | "text" | "video";
                            instruction?: string;
                            rubric?: string;
                            judge?: {
                                releaseId: string;
                                provider: string;
                            };
                            metric?: string;
                            lowerIsBetter?: boolean;
                            id: string;
                            publisher: string;
                            owned: boolean;
                            createdAt: string;
                            taskCount: number;
                        }[];
                        nextCursor: string | null;
                        providers: {
                            releaseId: string;
                            provider: string;
                            outputType: "code" | "image" | "text" | "video";
                        }[];
                        detail?: {
                            subjectId: string;
                            title: string;
                            version: string;
                            category: string;
                            visibility: "private" | "public";
                            mode: "arena" | "exact" | "judgment" | "reported" | "rubric";
                            outputType: "code" | "image" | "text" | "video";
                            instruction?: string;
                            rubric?: string;
                            judge?: {
                                releaseId: string;
                                provider: string;
                            };
                            metric?: string;
                            lowerIsBetter?: boolean;
                            id: string;
                            publisher: string;
                            owned: boolean;
                            createdAt: string;
                            taskCount: number;
                            tasks: {
                                input: string;
                                workId?: string;
                                revision?: string;
                                digest: string;
                                ratings?: number[];
                                myRating?: number;
                            }[];
                            rankings: {
                                releaseId: string;
                                provider: string;
                                origin: "declared" | "external" | "platform";
                                settings?: {
                                    temperature?: number;
                                    maxTokens?: number;
                                };
                                samples: number;
                                tasks: number;
                                score: number | null;
                                costUsd: number | null;
                                durationMs: number | null;
                                tokensPerSecond: number | null;
                            }[];
                            runs: {
                                releaseId: string;
                                provider: string;
                                durationMs?: number;
                                costUsd?: number;
                                inputTokens?: number;
                                outputTokens?: number;
                                settings?: {
                                    temperature?: number;
                                    maxTokens?: number;
                                };
                                output: string;
                                origin: "declared" | "external" | "platform";
                                source?: string;
                                id: string;
                                task: number;
                                createdAt: string;
                                owned: boolean;
                                score?: number;
                                prediction?: number[];
                                judge?: {
                                    releaseId: string;
                                    provider: string;
                                    durationMs?: number;
                                    costUsd?: number;
                                    inputTokens?: number;
                                    outputTokens?: number;
                                    settings?: {
                                        temperature?: number;
                                        maxTokens?: number;
                                    };
                                    output: string;
                                    score: number;
                                };
                            }[];
                            battles: {
                                id: string;
                                task: number;
                                createdAt: string;
                                owned: boolean;
                                left: string;
                                right: string;
                                reveal?: {
                                    left: {
                                        releaseId: string;
                                        provider: string;
                                        durationMs?: number;
                                        costUsd?: number;
                                        inputTokens?: number;
                                        outputTokens?: number;
                                        settings?: {
                                            temperature?: number;
                                            maxTokens?: number;
                                        };
                                        output: string;
                                        origin: "declared" | "external" | "platform";
                                        source?: string;
                                    };
                                    right: {
                                        releaseId: string;
                                        provider: string;
                                        durationMs?: number;
                                        costUsd?: number;
                                        inputTokens?: number;
                                        outputTokens?: number;
                                        settings?: {
                                            temperature?: number;
                                            maxTokens?: number;
                                        };
                                        output: string;
                                        origin: "declared" | "external" | "platform";
                                        source?: string;
                                    };
                                    choice?: "left" | "neither" | "right" | "tie";
                                    votes: {
                                        left: number;
                                        right: number;
                                        tie: number;
                                        neither: number;
                                    };
                                };
                            }[];
                            jobs: {
                                id: string;
                                task: number;
                                state: "failed" | "pending";
                            }[];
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
                    412: Response | {
                        type: unknown;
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
                    500: Response | {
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
}, "post", "/v1/accounts/:accountId/benchmarks", import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
    params: import("typebox").TObject<{
        accountId: import("typebox").TString;
    }>;
    headers: import("typebox").TObject<{
        "idempotency-key": import("typebox").TString;
    }>;
    body: {
        '~standard': {
            version: 1;
            vendor: string;
            types: {
                input: {
                    subjectId: string;
                    title: string;
                    version: string;
                    category: string;
                    visibility: "private" | "public";
                    mode: "arena" | "exact" | "judgment" | "reported" | "rubric";
                    outputType: "code" | "image" | "text" | "video";
                    instruction?: string;
                    rubric?: string;
                    judge?: {
                        releaseId: string;
                        provider: string;
                    };
                    metric?: string;
                    lowerIsBetter?: boolean;
                    kind: "publish";
                    permissionConfirmed: true;
                    tasks: {
                        input: string;
                        workId?: string;
                        revision?: string;
                        expected?: string;
                    }[];
                } | {
                    kind: "withdraw";
                    id: string;
                } | {
                    id: string;
                    task: number;
                    kind: "submit";
                    answer: {
                        releaseId: string;
                        provider: string;
                        durationMs?: number;
                        costUsd?: number;
                        inputTokens?: number;
                        outputTokens?: number;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                        output: string;
                        source?: string;
                    };
                    score?: number;
                } | {
                    id: string;
                    task: number;
                    kind: "match";
                } | {
                    id: string;
                    task: number;
                    kind: "run";
                    target: {
                        releaseId: string;
                        provider: string;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                    };
                    opponent?: {
                        releaseId: string;
                        provider: string;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                    };
                } | {
                    id: string;
                    task: number;
                    kind: "pair";
                    left: {
                        releaseId: string;
                        provider: string;
                        durationMs?: number;
                        costUsd?: number;
                        inputTokens?: number;
                        outputTokens?: number;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                        output: string;
                        source?: string;
                    };
                    right: {
                        releaseId: string;
                        provider: string;
                        durationMs?: number;
                        costUsd?: number;
                        inputTokens?: number;
                        outputTokens?: number;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                        output: string;
                        source?: string;
                    };
                } | {
                    id: string;
                    task: number;
                    kind: "rate";
                    rating: number;
                } | {
                    kind: "vote";
                    id: string;
                    battleId: string;
                    choice: "left" | "neither" | "right" | "tie";
                } | {
                    kind: "retract";
                    id: string;
                    entryId: string;
                };
                output: {
                    subjectId: string;
                    title: string;
                    version: string;
                    category: string;
                    visibility: "private" | "public";
                    mode: "arena" | "exact" | "judgment" | "reported" | "rubric";
                    outputType: "code" | "image" | "text" | "video";
                    instruction?: string;
                    rubric?: string;
                    judge?: {
                        releaseId: string;
                        provider: string;
                    };
                    metric?: string;
                    lowerIsBetter?: boolean;
                    kind: "publish";
                    permissionConfirmed: true;
                    tasks: {
                        input: string;
                        workId?: string;
                        revision?: string;
                        expected?: string;
                    }[];
                } | {
                    kind: "withdraw";
                    id: string;
                } | {
                    id: string;
                    task: number;
                    kind: "submit";
                    answer: {
                        releaseId: string;
                        provider: string;
                        durationMs?: number;
                        costUsd?: number;
                        inputTokens?: number;
                        outputTokens?: number;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                        output: string;
                        source?: string;
                    };
                    score?: number;
                } | {
                    id: string;
                    task: number;
                    kind: "match";
                } | {
                    id: string;
                    task: number;
                    kind: "run";
                    target: {
                        releaseId: string;
                        provider: string;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                    };
                    opponent?: {
                        releaseId: string;
                        provider: string;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                    };
                } | {
                    id: string;
                    task: number;
                    kind: "pair";
                    left: {
                        releaseId: string;
                        provider: string;
                        durationMs?: number;
                        costUsd?: number;
                        inputTokens?: number;
                        outputTokens?: number;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                        output: string;
                        source?: string;
                    };
                    right: {
                        releaseId: string;
                        provider: string;
                        durationMs?: number;
                        costUsd?: number;
                        inputTokens?: number;
                        outputTokens?: number;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                        output: string;
                        source?: string;
                    };
                } | {
                    id: string;
                    task: number;
                    kind: "rate";
                    rating: number;
                } | {
                    kind: "vote";
                    id: string;
                    battleId: string;
                    choice: "left" | "neither" | "right" | "tie";
                } | {
                    kind: "retract";
                    id: string;
                    entryId: string;
                };
            } | undefined;
            validate(value: unknown): {
                value: {
                    subjectId: string;
                    title: string;
                    version: string;
                    category: string;
                    visibility: "private" | "public";
                    mode: "arena" | "exact" | "judgment" | "reported" | "rubric";
                    outputType: "code" | "image" | "text" | "video";
                    instruction?: string;
                    rubric?: string;
                    judge?: {
                        releaseId: string;
                        provider: string;
                    };
                    metric?: string;
                    lowerIsBetter?: boolean;
                    kind: "publish";
                    permissionConfirmed: true;
                    tasks: {
                        input: string;
                        workId?: string;
                        revision?: string;
                        expected?: string;
                    }[];
                } | {
                    kind: "withdraw";
                    id: string;
                } | {
                    id: string;
                    task: number;
                    kind: "submit";
                    answer: {
                        releaseId: string;
                        provider: string;
                        durationMs?: number;
                        costUsd?: number;
                        inputTokens?: number;
                        outputTokens?: number;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                        output: string;
                        source?: string;
                    };
                    score?: number;
                } | {
                    id: string;
                    task: number;
                    kind: "match";
                } | {
                    id: string;
                    task: number;
                    kind: "run";
                    target: {
                        releaseId: string;
                        provider: string;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                    };
                    opponent?: {
                        releaseId: string;
                        provider: string;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                    };
                } | {
                    id: string;
                    task: number;
                    kind: "pair";
                    left: {
                        releaseId: string;
                        provider: string;
                        durationMs?: number;
                        costUsd?: number;
                        inputTokens?: number;
                        outputTokens?: number;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                        output: string;
                        source?: string;
                    };
                    right: {
                        releaseId: string;
                        provider: string;
                        durationMs?: number;
                        costUsd?: number;
                        inputTokens?: number;
                        outputTokens?: number;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                        output: string;
                        source?: string;
                    };
                } | {
                    id: string;
                    task: number;
                    kind: "rate";
                    rating: number;
                } | {
                    kind: "vote";
                    id: string;
                    battleId: string;
                    choice: "left" | "neither" | "right" | "tie";
                } | {
                    kind: "retract";
                    id: string;
                    entryId: string;
                };
                issues?: never;
            } | {
                value?: never;
                issues: {
                    message: string;
                }[];
            };
            jsonSchema: {
                input: () => import("typebox").TUnion<[import("typebox").TObject<{
                    subjectId: import("typebox").TString;
                    title: import("typebox").TString;
                    version: import("typebox").TString;
                    category: import("typebox").TString;
                    visibility: import("typebox").TUnion<[import("typebox").TLiteral<"public">, import("typebox").TLiteral<"private">]>;
                    mode: import("typebox").TUnion<[import("typebox").TLiteral<"judgment">, import("typebox").TLiteral<"exact">, import("typebox").TLiteral<"rubric">, import("typebox").TLiteral<"arena">, import("typebox").TLiteral<"reported">]>;
                    outputType: import("typebox").TUnion<[import("typebox").TLiteral<"text">, import("typebox").TLiteral<"code">, import("typebox").TLiteral<"image">, import("typebox").TLiteral<"video">]>;
                    instruction: import("typebox").TOptional<import("typebox").TString>;
                    rubric: import("typebox").TOptional<import("typebox").TString>;
                    judge: import("typebox").TOptional<import("typebox").TObject<{
                        releaseId: import("typebox").TString;
                        provider: import("typebox").TString;
                    }>>;
                    metric: import("typebox").TOptional<import("typebox").TString>;
                    lowerIsBetter: import("typebox").TOptional<import("typebox").TBoolean>;
                    kind: import("typebox").TLiteral<"publish">;
                    permissionConfirmed: import("typebox").TLiteral<true>;
                    tasks: import("typebox").TArray<import("typebox").TObject<{
                        input: import("typebox").TString;
                        workId: import("typebox").TOptional<import("typebox").TString>;
                        revision: import("typebox").TOptional<import("typebox").TString>;
                        expected: import("typebox").TOptional<import("typebox").TString>;
                    }>>;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"withdraw">;
                    id: import("typebox").TString;
                }>, import("typebox").TObject<{
                    id: import("typebox").TString;
                    task: import("typebox").TInteger;
                    kind: import("typebox").TLiteral<"submit">;
                    answer: import("typebox").TObject<{
                        releaseId: import("typebox").TString;
                        provider: import("typebox").TString;
                        durationMs: import("typebox").TOptional<import("typebox").TInteger>;
                        costUsd: import("typebox").TOptional<import("typebox").TNumber>;
                        inputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        outputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        settings: import("typebox").TOptional<import("typebox").TObject<{
                            temperature: import("typebox").TOptional<import("typebox").TNumber>;
                            maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                        output: import("typebox").TString;
                        source: import("typebox").TOptional<import("typebox").TString>;
                    }>;
                    score: import("typebox").TOptional<import("typebox").TNumber>;
                }>, import("typebox").TObject<{
                    id: import("typebox").TString;
                    task: import("typebox").TInteger;
                    kind: import("typebox").TLiteral<"match">;
                }>, import("typebox").TObject<{
                    id: import("typebox").TString;
                    task: import("typebox").TInteger;
                    kind: import("typebox").TLiteral<"run">;
                    target: import("typebox").TObject<{
                        releaseId: import("typebox").TString;
                        provider: import("typebox").TString;
                        settings: import("typebox").TOptional<import("typebox").TObject<{
                            temperature: import("typebox").TOptional<import("typebox").TNumber>;
                            maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                    }>;
                    opponent: import("typebox").TOptional<import("typebox").TObject<{
                        releaseId: import("typebox").TString;
                        provider: import("typebox").TString;
                        settings: import("typebox").TOptional<import("typebox").TObject<{
                            temperature: import("typebox").TOptional<import("typebox").TNumber>;
                            maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                    }>>;
                }>, import("typebox").TObject<{
                    id: import("typebox").TString;
                    task: import("typebox").TInteger;
                    kind: import("typebox").TLiteral<"pair">;
                    left: import("typebox").TObject<{
                        releaseId: import("typebox").TString;
                        provider: import("typebox").TString;
                        durationMs: import("typebox").TOptional<import("typebox").TInteger>;
                        costUsd: import("typebox").TOptional<import("typebox").TNumber>;
                        inputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        outputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        settings: import("typebox").TOptional<import("typebox").TObject<{
                            temperature: import("typebox").TOptional<import("typebox").TNumber>;
                            maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                        output: import("typebox").TString;
                        source: import("typebox").TOptional<import("typebox").TString>;
                    }>;
                    right: import("typebox").TObject<{
                        releaseId: import("typebox").TString;
                        provider: import("typebox").TString;
                        durationMs: import("typebox").TOptional<import("typebox").TInteger>;
                        costUsd: import("typebox").TOptional<import("typebox").TNumber>;
                        inputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        outputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        settings: import("typebox").TOptional<import("typebox").TObject<{
                            temperature: import("typebox").TOptional<import("typebox").TNumber>;
                            maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                        output: import("typebox").TString;
                        source: import("typebox").TOptional<import("typebox").TString>;
                    }>;
                }>, import("typebox").TObject<{
                    id: import("typebox").TString;
                    task: import("typebox").TInteger;
                    kind: import("typebox").TLiteral<"rate">;
                    rating: import("typebox").TInteger;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"vote">;
                    id: import("typebox").TString;
                    battleId: import("typebox").TString;
                    choice: import("typebox").TUnion<[import("typebox").TLiteral<"left">, import("typebox").TLiteral<"right">, import("typebox").TLiteral<"tie">, import("typebox").TLiteral<"neither">]>;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"retract">;
                    id: import("typebox").TString;
                    entryId: import("typebox").TString;
                }>]>;
                output: () => import("typebox").TUnion<[import("typebox").TObject<{
                    subjectId: import("typebox").TString;
                    title: import("typebox").TString;
                    version: import("typebox").TString;
                    category: import("typebox").TString;
                    visibility: import("typebox").TUnion<[import("typebox").TLiteral<"public">, import("typebox").TLiteral<"private">]>;
                    mode: import("typebox").TUnion<[import("typebox").TLiteral<"judgment">, import("typebox").TLiteral<"exact">, import("typebox").TLiteral<"rubric">, import("typebox").TLiteral<"arena">, import("typebox").TLiteral<"reported">]>;
                    outputType: import("typebox").TUnion<[import("typebox").TLiteral<"text">, import("typebox").TLiteral<"code">, import("typebox").TLiteral<"image">, import("typebox").TLiteral<"video">]>;
                    instruction: import("typebox").TOptional<import("typebox").TString>;
                    rubric: import("typebox").TOptional<import("typebox").TString>;
                    judge: import("typebox").TOptional<import("typebox").TObject<{
                        releaseId: import("typebox").TString;
                        provider: import("typebox").TString;
                    }>>;
                    metric: import("typebox").TOptional<import("typebox").TString>;
                    lowerIsBetter: import("typebox").TOptional<import("typebox").TBoolean>;
                    kind: import("typebox").TLiteral<"publish">;
                    permissionConfirmed: import("typebox").TLiteral<true>;
                    tasks: import("typebox").TArray<import("typebox").TObject<{
                        input: import("typebox").TString;
                        workId: import("typebox").TOptional<import("typebox").TString>;
                        revision: import("typebox").TOptional<import("typebox").TString>;
                        expected: import("typebox").TOptional<import("typebox").TString>;
                    }>>;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"withdraw">;
                    id: import("typebox").TString;
                }>, import("typebox").TObject<{
                    id: import("typebox").TString;
                    task: import("typebox").TInteger;
                    kind: import("typebox").TLiteral<"submit">;
                    answer: import("typebox").TObject<{
                        releaseId: import("typebox").TString;
                        provider: import("typebox").TString;
                        durationMs: import("typebox").TOptional<import("typebox").TInteger>;
                        costUsd: import("typebox").TOptional<import("typebox").TNumber>;
                        inputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        outputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        settings: import("typebox").TOptional<import("typebox").TObject<{
                            temperature: import("typebox").TOptional<import("typebox").TNumber>;
                            maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                        output: import("typebox").TString;
                        source: import("typebox").TOptional<import("typebox").TString>;
                    }>;
                    score: import("typebox").TOptional<import("typebox").TNumber>;
                }>, import("typebox").TObject<{
                    id: import("typebox").TString;
                    task: import("typebox").TInteger;
                    kind: import("typebox").TLiteral<"match">;
                }>, import("typebox").TObject<{
                    id: import("typebox").TString;
                    task: import("typebox").TInteger;
                    kind: import("typebox").TLiteral<"run">;
                    target: import("typebox").TObject<{
                        releaseId: import("typebox").TString;
                        provider: import("typebox").TString;
                        settings: import("typebox").TOptional<import("typebox").TObject<{
                            temperature: import("typebox").TOptional<import("typebox").TNumber>;
                            maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                    }>;
                    opponent: import("typebox").TOptional<import("typebox").TObject<{
                        releaseId: import("typebox").TString;
                        provider: import("typebox").TString;
                        settings: import("typebox").TOptional<import("typebox").TObject<{
                            temperature: import("typebox").TOptional<import("typebox").TNumber>;
                            maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                    }>>;
                }>, import("typebox").TObject<{
                    id: import("typebox").TString;
                    task: import("typebox").TInteger;
                    kind: import("typebox").TLiteral<"pair">;
                    left: import("typebox").TObject<{
                        releaseId: import("typebox").TString;
                        provider: import("typebox").TString;
                        durationMs: import("typebox").TOptional<import("typebox").TInteger>;
                        costUsd: import("typebox").TOptional<import("typebox").TNumber>;
                        inputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        outputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        settings: import("typebox").TOptional<import("typebox").TObject<{
                            temperature: import("typebox").TOptional<import("typebox").TNumber>;
                            maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                        output: import("typebox").TString;
                        source: import("typebox").TOptional<import("typebox").TString>;
                    }>;
                    right: import("typebox").TObject<{
                        releaseId: import("typebox").TString;
                        provider: import("typebox").TString;
                        durationMs: import("typebox").TOptional<import("typebox").TInteger>;
                        costUsd: import("typebox").TOptional<import("typebox").TNumber>;
                        inputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        outputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        settings: import("typebox").TOptional<import("typebox").TObject<{
                            temperature: import("typebox").TOptional<import("typebox").TNumber>;
                            maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                        output: import("typebox").TString;
                        source: import("typebox").TOptional<import("typebox").TString>;
                    }>;
                }>, import("typebox").TObject<{
                    id: import("typebox").TString;
                    task: import("typebox").TInteger;
                    kind: import("typebox").TLiteral<"rate">;
                    rating: import("typebox").TInteger;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"vote">;
                    id: import("typebox").TString;
                    battleId: import("typebox").TString;
                    choice: import("typebox").TUnion<[import("typebox").TLiteral<"left">, import("typebox").TLiteral<"right">, import("typebox").TLiteral<"tie">, import("typebox").TLiteral<"neither">]>;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"retract">;
                    id: import("typebox").TString;
                    entryId: import("typebox").TString;
                }>]>;
            };
        };
    };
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
        412: import("typebox").TObject<{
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
        413: import("typebox").TObject<{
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        200: {
            '~standard': {
                version: 1;
                vendor: string;
                types: {
                    input: {
                        id: string;
                    };
                    output: {
                        id: string;
                    };
                } | undefined;
                validate(value: unknown): {
                    value: {
                        id: string;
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
                        id: import("typebox").TString;
                    }>;
                    output: () => import("typebox").TObject<{
                        id: import("typebox").TString;
                    }>;
                };
            };
        } & {
            headers: {
                "rezics-session-token": import("typebox").TString;
                'cache-control': import("typebox").TString;
            };
        };
    };
    detail: {
        operationId: string;
        'x-private-response': boolean;
        'x-exposure': string;
        'x-action': string;
        'x-authority-resource-types': string[];
        'x-account-authority': string;
        security: {
            bearerAuth: never[];
        }[];
        'x-rate-limit': Readonly<{
            family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
            units: 1 | 'commands';
        }>;
        'x-body-limit': number;
    };
}, {}, "/v1/accounts/:accountId/benchmarks">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>, {}, ({ actor, params, body, job, request, admission, session, set }: {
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
        412: {
            type: unknown;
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
        413: {
            type: unknown;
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
        200: {
            id: string;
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
        412: {
            type: unknown;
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
        413: {
            type: unknown;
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
        200: {
            id: string;
        };
    }>;
    defer: (fn: import("elysia/types").AfterResponseHandler<NoInfer<import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
        params: import("typebox").TObject<{
            accountId: import("typebox").TString;
        }>;
        headers: import("typebox").TObject<{
            "idempotency-key": import("typebox").TString;
        }>;
        body: {
            '~standard': {
                version: 1;
                vendor: string;
                types: {
                    input: {
                        subjectId: string;
                        title: string;
                        version: string;
                        category: string;
                        visibility: "private" | "public";
                        mode: "arena" | "exact" | "judgment" | "reported" | "rubric";
                        outputType: "code" | "image" | "text" | "video";
                        instruction?: string;
                        rubric?: string;
                        judge?: {
                            releaseId: string;
                            provider: string;
                        };
                        metric?: string;
                        lowerIsBetter?: boolean;
                        kind: "publish";
                        permissionConfirmed: true;
                        tasks: {
                            input: string;
                            workId?: string;
                            revision?: string;
                            expected?: string;
                        }[];
                    } | {
                        kind: "withdraw";
                        id: string;
                    } | {
                        id: string;
                        task: number;
                        kind: "submit";
                        answer: {
                            releaseId: string;
                            provider: string;
                            durationMs?: number;
                            costUsd?: number;
                            inputTokens?: number;
                            outputTokens?: number;
                            settings?: {
                                temperature?: number;
                                maxTokens?: number;
                            };
                            output: string;
                            source?: string;
                        };
                        score?: number;
                    } | {
                        id: string;
                        task: number;
                        kind: "match";
                    } | {
                        id: string;
                        task: number;
                        kind: "run";
                        target: {
                            releaseId: string;
                            provider: string;
                            settings?: {
                                temperature?: number;
                                maxTokens?: number;
                            };
                        };
                        opponent?: {
                            releaseId: string;
                            provider: string;
                            settings?: {
                                temperature?: number;
                                maxTokens?: number;
                            };
                        };
                    } | {
                        id: string;
                        task: number;
                        kind: "pair";
                        left: {
                            releaseId: string;
                            provider: string;
                            durationMs?: number;
                            costUsd?: number;
                            inputTokens?: number;
                            outputTokens?: number;
                            settings?: {
                                temperature?: number;
                                maxTokens?: number;
                            };
                            output: string;
                            source?: string;
                        };
                        right: {
                            releaseId: string;
                            provider: string;
                            durationMs?: number;
                            costUsd?: number;
                            inputTokens?: number;
                            outputTokens?: number;
                            settings?: {
                                temperature?: number;
                                maxTokens?: number;
                            };
                            output: string;
                            source?: string;
                        };
                    } | {
                        id: string;
                        task: number;
                        kind: "rate";
                        rating: number;
                    } | {
                        kind: "vote";
                        id: string;
                        battleId: string;
                        choice: "left" | "neither" | "right" | "tie";
                    } | {
                        kind: "retract";
                        id: string;
                        entryId: string;
                    };
                    output: {
                        subjectId: string;
                        title: string;
                        version: string;
                        category: string;
                        visibility: "private" | "public";
                        mode: "arena" | "exact" | "judgment" | "reported" | "rubric";
                        outputType: "code" | "image" | "text" | "video";
                        instruction?: string;
                        rubric?: string;
                        judge?: {
                            releaseId: string;
                            provider: string;
                        };
                        metric?: string;
                        lowerIsBetter?: boolean;
                        kind: "publish";
                        permissionConfirmed: true;
                        tasks: {
                            input: string;
                            workId?: string;
                            revision?: string;
                            expected?: string;
                        }[];
                    } | {
                        kind: "withdraw";
                        id: string;
                    } | {
                        id: string;
                        task: number;
                        kind: "submit";
                        answer: {
                            releaseId: string;
                            provider: string;
                            durationMs?: number;
                            costUsd?: number;
                            inputTokens?: number;
                            outputTokens?: number;
                            settings?: {
                                temperature?: number;
                                maxTokens?: number;
                            };
                            output: string;
                            source?: string;
                        };
                        score?: number;
                    } | {
                        id: string;
                        task: number;
                        kind: "match";
                    } | {
                        id: string;
                        task: number;
                        kind: "run";
                        target: {
                            releaseId: string;
                            provider: string;
                            settings?: {
                                temperature?: number;
                                maxTokens?: number;
                            };
                        };
                        opponent?: {
                            releaseId: string;
                            provider: string;
                            settings?: {
                                temperature?: number;
                                maxTokens?: number;
                            };
                        };
                    } | {
                        id: string;
                        task: number;
                        kind: "pair";
                        left: {
                            releaseId: string;
                            provider: string;
                            durationMs?: number;
                            costUsd?: number;
                            inputTokens?: number;
                            outputTokens?: number;
                            settings?: {
                                temperature?: number;
                                maxTokens?: number;
                            };
                            output: string;
                            source?: string;
                        };
                        right: {
                            releaseId: string;
                            provider: string;
                            durationMs?: number;
                            costUsd?: number;
                            inputTokens?: number;
                            outputTokens?: number;
                            settings?: {
                                temperature?: number;
                                maxTokens?: number;
                            };
                            output: string;
                            source?: string;
                        };
                    } | {
                        id: string;
                        task: number;
                        kind: "rate";
                        rating: number;
                    } | {
                        kind: "vote";
                        id: string;
                        battleId: string;
                        choice: "left" | "neither" | "right" | "tie";
                    } | {
                        kind: "retract";
                        id: string;
                        entryId: string;
                    };
                } | undefined;
                validate(value: unknown): {
                    value: {
                        subjectId: string;
                        title: string;
                        version: string;
                        category: string;
                        visibility: "private" | "public";
                        mode: "arena" | "exact" | "judgment" | "reported" | "rubric";
                        outputType: "code" | "image" | "text" | "video";
                        instruction?: string;
                        rubric?: string;
                        judge?: {
                            releaseId: string;
                            provider: string;
                        };
                        metric?: string;
                        lowerIsBetter?: boolean;
                        kind: "publish";
                        permissionConfirmed: true;
                        tasks: {
                            input: string;
                            workId?: string;
                            revision?: string;
                            expected?: string;
                        }[];
                    } | {
                        kind: "withdraw";
                        id: string;
                    } | {
                        id: string;
                        task: number;
                        kind: "submit";
                        answer: {
                            releaseId: string;
                            provider: string;
                            durationMs?: number;
                            costUsd?: number;
                            inputTokens?: number;
                            outputTokens?: number;
                            settings?: {
                                temperature?: number;
                                maxTokens?: number;
                            };
                            output: string;
                            source?: string;
                        };
                        score?: number;
                    } | {
                        id: string;
                        task: number;
                        kind: "match";
                    } | {
                        id: string;
                        task: number;
                        kind: "run";
                        target: {
                            releaseId: string;
                            provider: string;
                            settings?: {
                                temperature?: number;
                                maxTokens?: number;
                            };
                        };
                        opponent?: {
                            releaseId: string;
                            provider: string;
                            settings?: {
                                temperature?: number;
                                maxTokens?: number;
                            };
                        };
                    } | {
                        id: string;
                        task: number;
                        kind: "pair";
                        left: {
                            releaseId: string;
                            provider: string;
                            durationMs?: number;
                            costUsd?: number;
                            inputTokens?: number;
                            outputTokens?: number;
                            settings?: {
                                temperature?: number;
                                maxTokens?: number;
                            };
                            output: string;
                            source?: string;
                        };
                        right: {
                            releaseId: string;
                            provider: string;
                            durationMs?: number;
                            costUsd?: number;
                            inputTokens?: number;
                            outputTokens?: number;
                            settings?: {
                                temperature?: number;
                                maxTokens?: number;
                            };
                            output: string;
                            source?: string;
                        };
                    } | {
                        id: string;
                        task: number;
                        kind: "rate";
                        rating: number;
                    } | {
                        kind: "vote";
                        id: string;
                        battleId: string;
                        choice: "left" | "neither" | "right" | "tie";
                    } | {
                        kind: "retract";
                        id: string;
                        entryId: string;
                    };
                    issues?: never;
                } | {
                    value?: never;
                    issues: {
                        message: string;
                    }[];
                };
                jsonSchema: {
                    input: () => import("typebox").TUnion<[import("typebox").TObject<{
                        subjectId: import("typebox").TString;
                        title: import("typebox").TString;
                        version: import("typebox").TString;
                        category: import("typebox").TString;
                        visibility: import("typebox").TUnion<[import("typebox").TLiteral<"public">, import("typebox").TLiteral<"private">]>;
                        mode: import("typebox").TUnion<[import("typebox").TLiteral<"judgment">, import("typebox").TLiteral<"exact">, import("typebox").TLiteral<"rubric">, import("typebox").TLiteral<"arena">, import("typebox").TLiteral<"reported">]>;
                        outputType: import("typebox").TUnion<[import("typebox").TLiteral<"text">, import("typebox").TLiteral<"code">, import("typebox").TLiteral<"image">, import("typebox").TLiteral<"video">]>;
                        instruction: import("typebox").TOptional<import("typebox").TString>;
                        rubric: import("typebox").TOptional<import("typebox").TString>;
                        judge: import("typebox").TOptional<import("typebox").TObject<{
                            releaseId: import("typebox").TString;
                            provider: import("typebox").TString;
                        }>>;
                        metric: import("typebox").TOptional<import("typebox").TString>;
                        lowerIsBetter: import("typebox").TOptional<import("typebox").TBoolean>;
                        kind: import("typebox").TLiteral<"publish">;
                        permissionConfirmed: import("typebox").TLiteral<true>;
                        tasks: import("typebox").TArray<import("typebox").TObject<{
                            input: import("typebox").TString;
                            workId: import("typebox").TOptional<import("typebox").TString>;
                            revision: import("typebox").TOptional<import("typebox").TString>;
                            expected: import("typebox").TOptional<import("typebox").TString>;
                        }>>;
                    }>, import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"withdraw">;
                        id: import("typebox").TString;
                    }>, import("typebox").TObject<{
                        id: import("typebox").TString;
                        task: import("typebox").TInteger;
                        kind: import("typebox").TLiteral<"submit">;
                        answer: import("typebox").TObject<{
                            releaseId: import("typebox").TString;
                            provider: import("typebox").TString;
                            durationMs: import("typebox").TOptional<import("typebox").TInteger>;
                            costUsd: import("typebox").TOptional<import("typebox").TNumber>;
                            inputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                            outputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                            settings: import("typebox").TOptional<import("typebox").TObject<{
                                temperature: import("typebox").TOptional<import("typebox").TNumber>;
                                maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                            }>>;
                            output: import("typebox").TString;
                            source: import("typebox").TOptional<import("typebox").TString>;
                        }>;
                        score: import("typebox").TOptional<import("typebox").TNumber>;
                    }>, import("typebox").TObject<{
                        id: import("typebox").TString;
                        task: import("typebox").TInteger;
                        kind: import("typebox").TLiteral<"match">;
                    }>, import("typebox").TObject<{
                        id: import("typebox").TString;
                        task: import("typebox").TInteger;
                        kind: import("typebox").TLiteral<"run">;
                        target: import("typebox").TObject<{
                            releaseId: import("typebox").TString;
                            provider: import("typebox").TString;
                            settings: import("typebox").TOptional<import("typebox").TObject<{
                                temperature: import("typebox").TOptional<import("typebox").TNumber>;
                                maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                            }>>;
                        }>;
                        opponent: import("typebox").TOptional<import("typebox").TObject<{
                            releaseId: import("typebox").TString;
                            provider: import("typebox").TString;
                            settings: import("typebox").TOptional<import("typebox").TObject<{
                                temperature: import("typebox").TOptional<import("typebox").TNumber>;
                                maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                            }>>;
                        }>>;
                    }>, import("typebox").TObject<{
                        id: import("typebox").TString;
                        task: import("typebox").TInteger;
                        kind: import("typebox").TLiteral<"pair">;
                        left: import("typebox").TObject<{
                            releaseId: import("typebox").TString;
                            provider: import("typebox").TString;
                            durationMs: import("typebox").TOptional<import("typebox").TInteger>;
                            costUsd: import("typebox").TOptional<import("typebox").TNumber>;
                            inputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                            outputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                            settings: import("typebox").TOptional<import("typebox").TObject<{
                                temperature: import("typebox").TOptional<import("typebox").TNumber>;
                                maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                            }>>;
                            output: import("typebox").TString;
                            source: import("typebox").TOptional<import("typebox").TString>;
                        }>;
                        right: import("typebox").TObject<{
                            releaseId: import("typebox").TString;
                            provider: import("typebox").TString;
                            durationMs: import("typebox").TOptional<import("typebox").TInteger>;
                            costUsd: import("typebox").TOptional<import("typebox").TNumber>;
                            inputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                            outputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                            settings: import("typebox").TOptional<import("typebox").TObject<{
                                temperature: import("typebox").TOptional<import("typebox").TNumber>;
                                maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                            }>>;
                            output: import("typebox").TString;
                            source: import("typebox").TOptional<import("typebox").TString>;
                        }>;
                    }>, import("typebox").TObject<{
                        id: import("typebox").TString;
                        task: import("typebox").TInteger;
                        kind: import("typebox").TLiteral<"rate">;
                        rating: import("typebox").TInteger;
                    }>, import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"vote">;
                        id: import("typebox").TString;
                        battleId: import("typebox").TString;
                        choice: import("typebox").TUnion<[import("typebox").TLiteral<"left">, import("typebox").TLiteral<"right">, import("typebox").TLiteral<"tie">, import("typebox").TLiteral<"neither">]>;
                    }>, import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"retract">;
                        id: import("typebox").TString;
                        entryId: import("typebox").TString;
                    }>]>;
                    output: () => import("typebox").TUnion<[import("typebox").TObject<{
                        subjectId: import("typebox").TString;
                        title: import("typebox").TString;
                        version: import("typebox").TString;
                        category: import("typebox").TString;
                        visibility: import("typebox").TUnion<[import("typebox").TLiteral<"public">, import("typebox").TLiteral<"private">]>;
                        mode: import("typebox").TUnion<[import("typebox").TLiteral<"judgment">, import("typebox").TLiteral<"exact">, import("typebox").TLiteral<"rubric">, import("typebox").TLiteral<"arena">, import("typebox").TLiteral<"reported">]>;
                        outputType: import("typebox").TUnion<[import("typebox").TLiteral<"text">, import("typebox").TLiteral<"code">, import("typebox").TLiteral<"image">, import("typebox").TLiteral<"video">]>;
                        instruction: import("typebox").TOptional<import("typebox").TString>;
                        rubric: import("typebox").TOptional<import("typebox").TString>;
                        judge: import("typebox").TOptional<import("typebox").TObject<{
                            releaseId: import("typebox").TString;
                            provider: import("typebox").TString;
                        }>>;
                        metric: import("typebox").TOptional<import("typebox").TString>;
                        lowerIsBetter: import("typebox").TOptional<import("typebox").TBoolean>;
                        kind: import("typebox").TLiteral<"publish">;
                        permissionConfirmed: import("typebox").TLiteral<true>;
                        tasks: import("typebox").TArray<import("typebox").TObject<{
                            input: import("typebox").TString;
                            workId: import("typebox").TOptional<import("typebox").TString>;
                            revision: import("typebox").TOptional<import("typebox").TString>;
                            expected: import("typebox").TOptional<import("typebox").TString>;
                        }>>;
                    }>, import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"withdraw">;
                        id: import("typebox").TString;
                    }>, import("typebox").TObject<{
                        id: import("typebox").TString;
                        task: import("typebox").TInteger;
                        kind: import("typebox").TLiteral<"submit">;
                        answer: import("typebox").TObject<{
                            releaseId: import("typebox").TString;
                            provider: import("typebox").TString;
                            durationMs: import("typebox").TOptional<import("typebox").TInteger>;
                            costUsd: import("typebox").TOptional<import("typebox").TNumber>;
                            inputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                            outputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                            settings: import("typebox").TOptional<import("typebox").TObject<{
                                temperature: import("typebox").TOptional<import("typebox").TNumber>;
                                maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                            }>>;
                            output: import("typebox").TString;
                            source: import("typebox").TOptional<import("typebox").TString>;
                        }>;
                        score: import("typebox").TOptional<import("typebox").TNumber>;
                    }>, import("typebox").TObject<{
                        id: import("typebox").TString;
                        task: import("typebox").TInteger;
                        kind: import("typebox").TLiteral<"match">;
                    }>, import("typebox").TObject<{
                        id: import("typebox").TString;
                        task: import("typebox").TInteger;
                        kind: import("typebox").TLiteral<"run">;
                        target: import("typebox").TObject<{
                            releaseId: import("typebox").TString;
                            provider: import("typebox").TString;
                            settings: import("typebox").TOptional<import("typebox").TObject<{
                                temperature: import("typebox").TOptional<import("typebox").TNumber>;
                                maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                            }>>;
                        }>;
                        opponent: import("typebox").TOptional<import("typebox").TObject<{
                            releaseId: import("typebox").TString;
                            provider: import("typebox").TString;
                            settings: import("typebox").TOptional<import("typebox").TObject<{
                                temperature: import("typebox").TOptional<import("typebox").TNumber>;
                                maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                            }>>;
                        }>>;
                    }>, import("typebox").TObject<{
                        id: import("typebox").TString;
                        task: import("typebox").TInteger;
                        kind: import("typebox").TLiteral<"pair">;
                        left: import("typebox").TObject<{
                            releaseId: import("typebox").TString;
                            provider: import("typebox").TString;
                            durationMs: import("typebox").TOptional<import("typebox").TInteger>;
                            costUsd: import("typebox").TOptional<import("typebox").TNumber>;
                            inputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                            outputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                            settings: import("typebox").TOptional<import("typebox").TObject<{
                                temperature: import("typebox").TOptional<import("typebox").TNumber>;
                                maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                            }>>;
                            output: import("typebox").TString;
                            source: import("typebox").TOptional<import("typebox").TString>;
                        }>;
                        right: import("typebox").TObject<{
                            releaseId: import("typebox").TString;
                            provider: import("typebox").TString;
                            durationMs: import("typebox").TOptional<import("typebox").TInteger>;
                            costUsd: import("typebox").TOptional<import("typebox").TNumber>;
                            inputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                            outputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                            settings: import("typebox").TOptional<import("typebox").TObject<{
                                temperature: import("typebox").TOptional<import("typebox").TNumber>;
                                maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                            }>>;
                            output: import("typebox").TString;
                            source: import("typebox").TOptional<import("typebox").TString>;
                        }>;
                    }>, import("typebox").TObject<{
                        id: import("typebox").TString;
                        task: import("typebox").TInteger;
                        kind: import("typebox").TLiteral<"rate">;
                        rating: import("typebox").TInteger;
                    }>, import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"vote">;
                        id: import("typebox").TString;
                        battleId: import("typebox").TString;
                        choice: import("typebox").TUnion<[import("typebox").TLiteral<"left">, import("typebox").TLiteral<"right">, import("typebox").TLiteral<"tie">, import("typebox").TLiteral<"neither">]>;
                    }>, import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"retract">;
                        id: import("typebox").TString;
                        entryId: import("typebox").TString;
                    }>]>;
                };
            };
        };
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
            412: import("typebox").TObject<{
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
            413: import("typebox").TObject<{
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
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
                }>>>;
            }>;
            200: {
                '~standard': {
                    version: 1;
                    vendor: string;
                    types: {
                        input: {
                            id: string;
                        };
                        output: {
                            id: string;
                        };
                    } | undefined;
                    validate(value: unknown): {
                        value: {
                            id: string;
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
                            id: import("typebox").TString;
                        }>;
                        output: () => import("typebox").TObject<{
                            id: import("typebox").TString;
                        }>;
                    };
                };
            } & {
                headers: {
                    "rezics-session-token": import("typebox").TString;
                    'cache-control': import("typebox").TString;
                };
            };
        };
        detail: {
            operationId: string;
            'x-private-response': boolean;
            'x-exposure': string;
            'x-action': string;
            'x-authority-resource-types': string[];
            'x-account-authority': string;
            security: {
                bearerAuth: never[];
            }[];
            'x-rate-limit': Readonly<{
                family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
                units: 1 | 'commands';
            }>;
            'x-body-limit': number;
        };
    }, {}, "/v1/accounts/:accountId/benchmarks">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>>, NoInfer<import("elysia").DefaultSingleton & {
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
        subjectId: string;
        title: string;
        version: string;
        category: string;
        visibility: "private" | "public";
        mode: "arena" | "exact" | "judgment" | "reported" | "rubric";
        outputType: "code" | "image" | "text" | "video";
        instruction?: string;
        rubric?: string;
        judge?: {
            releaseId: string;
            provider: string;
        };
        metric?: string;
        lowerIsBetter?: boolean;
        kind: "publish";
        permissionConfirmed: true;
        tasks: {
            input: string;
            workId?: string;
            revision?: string;
            expected?: string;
        }[];
    } | {
        kind: "withdraw";
        id: string;
    } | {
        id: string;
        task: number;
        kind: "submit";
        answer: {
            releaseId: string;
            provider: string;
            durationMs?: number;
            costUsd?: number;
            inputTokens?: number;
            outputTokens?: number;
            settings?: {
                temperature?: number;
                maxTokens?: number;
            };
            output: string;
            source?: string;
        };
        score?: number;
    } | {
        id: string;
        task: number;
        kind: "match";
    } | {
        id: string;
        task: number;
        kind: "run";
        target: {
            releaseId: string;
            provider: string;
            settings?: {
                temperature?: number;
                maxTokens?: number;
            };
        };
        opponent?: {
            releaseId: string;
            provider: string;
            settings?: {
                temperature?: number;
                maxTokens?: number;
            };
        };
    } | {
        id: string;
        task: number;
        kind: "pair";
        left: {
            releaseId: string;
            provider: string;
            durationMs?: number;
            costUsd?: number;
            inputTokens?: number;
            outputTokens?: number;
            settings?: {
                temperature?: number;
                maxTokens?: number;
            };
            output: string;
            source?: string;
        };
        right: {
            releaseId: string;
            provider: string;
            durationMs?: number;
            costUsd?: number;
            inputTokens?: number;
            outputTokens?: number;
            settings?: {
                temperature?: number;
                maxTokens?: number;
            };
            output: string;
            source?: string;
        };
    } | {
        id: string;
        task: number;
        kind: "rate";
        rating: number;
    } | {
        kind: "vote";
        id: string;
        battleId: string;
        choice: "left" | "neither" | "right" | "tie";
    } | {
        kind: "retract";
        id: string;
        entryId: string;
    };
    query: Record<string, string | undefined>;
    params: {
        accountId: string;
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
    id: string;
}>, {
    params: import("typebox").TObject<{
        accountId: import("typebox").TString;
    }>;
    headers: import("typebox").TObject<{
        "idempotency-key": import("typebox").TString;
    }>;
    body: {
        '~standard': {
            version: 1;
            vendor: string;
            types: {
                input: {
                    subjectId: string;
                    title: string;
                    version: string;
                    category: string;
                    visibility: "private" | "public";
                    mode: "arena" | "exact" | "judgment" | "reported" | "rubric";
                    outputType: "code" | "image" | "text" | "video";
                    instruction?: string;
                    rubric?: string;
                    judge?: {
                        releaseId: string;
                        provider: string;
                    };
                    metric?: string;
                    lowerIsBetter?: boolean;
                    kind: "publish";
                    permissionConfirmed: true;
                    tasks: {
                        input: string;
                        workId?: string;
                        revision?: string;
                        expected?: string;
                    }[];
                } | {
                    kind: "withdraw";
                    id: string;
                } | {
                    id: string;
                    task: number;
                    kind: "submit";
                    answer: {
                        releaseId: string;
                        provider: string;
                        durationMs?: number;
                        costUsd?: number;
                        inputTokens?: number;
                        outputTokens?: number;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                        output: string;
                        source?: string;
                    };
                    score?: number;
                } | {
                    id: string;
                    task: number;
                    kind: "match";
                } | {
                    id: string;
                    task: number;
                    kind: "run";
                    target: {
                        releaseId: string;
                        provider: string;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                    };
                    opponent?: {
                        releaseId: string;
                        provider: string;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                    };
                } | {
                    id: string;
                    task: number;
                    kind: "pair";
                    left: {
                        releaseId: string;
                        provider: string;
                        durationMs?: number;
                        costUsd?: number;
                        inputTokens?: number;
                        outputTokens?: number;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                        output: string;
                        source?: string;
                    };
                    right: {
                        releaseId: string;
                        provider: string;
                        durationMs?: number;
                        costUsd?: number;
                        inputTokens?: number;
                        outputTokens?: number;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                        output: string;
                        source?: string;
                    };
                } | {
                    id: string;
                    task: number;
                    kind: "rate";
                    rating: number;
                } | {
                    kind: "vote";
                    id: string;
                    battleId: string;
                    choice: "left" | "neither" | "right" | "tie";
                } | {
                    kind: "retract";
                    id: string;
                    entryId: string;
                };
                output: {
                    subjectId: string;
                    title: string;
                    version: string;
                    category: string;
                    visibility: "private" | "public";
                    mode: "arena" | "exact" | "judgment" | "reported" | "rubric";
                    outputType: "code" | "image" | "text" | "video";
                    instruction?: string;
                    rubric?: string;
                    judge?: {
                        releaseId: string;
                        provider: string;
                    };
                    metric?: string;
                    lowerIsBetter?: boolean;
                    kind: "publish";
                    permissionConfirmed: true;
                    tasks: {
                        input: string;
                        workId?: string;
                        revision?: string;
                        expected?: string;
                    }[];
                } | {
                    kind: "withdraw";
                    id: string;
                } | {
                    id: string;
                    task: number;
                    kind: "submit";
                    answer: {
                        releaseId: string;
                        provider: string;
                        durationMs?: number;
                        costUsd?: number;
                        inputTokens?: number;
                        outputTokens?: number;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                        output: string;
                        source?: string;
                    };
                    score?: number;
                } | {
                    id: string;
                    task: number;
                    kind: "match";
                } | {
                    id: string;
                    task: number;
                    kind: "run";
                    target: {
                        releaseId: string;
                        provider: string;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                    };
                    opponent?: {
                        releaseId: string;
                        provider: string;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                    };
                } | {
                    id: string;
                    task: number;
                    kind: "pair";
                    left: {
                        releaseId: string;
                        provider: string;
                        durationMs?: number;
                        costUsd?: number;
                        inputTokens?: number;
                        outputTokens?: number;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                        output: string;
                        source?: string;
                    };
                    right: {
                        releaseId: string;
                        provider: string;
                        durationMs?: number;
                        costUsd?: number;
                        inputTokens?: number;
                        outputTokens?: number;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                        output: string;
                        source?: string;
                    };
                } | {
                    id: string;
                    task: number;
                    kind: "rate";
                    rating: number;
                } | {
                    kind: "vote";
                    id: string;
                    battleId: string;
                    choice: "left" | "neither" | "right" | "tie";
                } | {
                    kind: "retract";
                    id: string;
                    entryId: string;
                };
            } | undefined;
            validate(value: unknown): {
                value: {
                    subjectId: string;
                    title: string;
                    version: string;
                    category: string;
                    visibility: "private" | "public";
                    mode: "arena" | "exact" | "judgment" | "reported" | "rubric";
                    outputType: "code" | "image" | "text" | "video";
                    instruction?: string;
                    rubric?: string;
                    judge?: {
                        releaseId: string;
                        provider: string;
                    };
                    metric?: string;
                    lowerIsBetter?: boolean;
                    kind: "publish";
                    permissionConfirmed: true;
                    tasks: {
                        input: string;
                        workId?: string;
                        revision?: string;
                        expected?: string;
                    }[];
                } | {
                    kind: "withdraw";
                    id: string;
                } | {
                    id: string;
                    task: number;
                    kind: "submit";
                    answer: {
                        releaseId: string;
                        provider: string;
                        durationMs?: number;
                        costUsd?: number;
                        inputTokens?: number;
                        outputTokens?: number;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                        output: string;
                        source?: string;
                    };
                    score?: number;
                } | {
                    id: string;
                    task: number;
                    kind: "match";
                } | {
                    id: string;
                    task: number;
                    kind: "run";
                    target: {
                        releaseId: string;
                        provider: string;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                    };
                    opponent?: {
                        releaseId: string;
                        provider: string;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                    };
                } | {
                    id: string;
                    task: number;
                    kind: "pair";
                    left: {
                        releaseId: string;
                        provider: string;
                        durationMs?: number;
                        costUsd?: number;
                        inputTokens?: number;
                        outputTokens?: number;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                        output: string;
                        source?: string;
                    };
                    right: {
                        releaseId: string;
                        provider: string;
                        durationMs?: number;
                        costUsd?: number;
                        inputTokens?: number;
                        outputTokens?: number;
                        settings?: {
                            temperature?: number;
                            maxTokens?: number;
                        };
                        output: string;
                        source?: string;
                    };
                } | {
                    id: string;
                    task: number;
                    kind: "rate";
                    rating: number;
                } | {
                    kind: "vote";
                    id: string;
                    battleId: string;
                    choice: "left" | "neither" | "right" | "tie";
                } | {
                    kind: "retract";
                    id: string;
                    entryId: string;
                };
                issues?: never;
            } | {
                value?: never;
                issues: {
                    message: string;
                }[];
            };
            jsonSchema: {
                input: () => import("typebox").TUnion<[import("typebox").TObject<{
                    subjectId: import("typebox").TString;
                    title: import("typebox").TString;
                    version: import("typebox").TString;
                    category: import("typebox").TString;
                    visibility: import("typebox").TUnion<[import("typebox").TLiteral<"public">, import("typebox").TLiteral<"private">]>;
                    mode: import("typebox").TUnion<[import("typebox").TLiteral<"judgment">, import("typebox").TLiteral<"exact">, import("typebox").TLiteral<"rubric">, import("typebox").TLiteral<"arena">, import("typebox").TLiteral<"reported">]>;
                    outputType: import("typebox").TUnion<[import("typebox").TLiteral<"text">, import("typebox").TLiteral<"code">, import("typebox").TLiteral<"image">, import("typebox").TLiteral<"video">]>;
                    instruction: import("typebox").TOptional<import("typebox").TString>;
                    rubric: import("typebox").TOptional<import("typebox").TString>;
                    judge: import("typebox").TOptional<import("typebox").TObject<{
                        releaseId: import("typebox").TString;
                        provider: import("typebox").TString;
                    }>>;
                    metric: import("typebox").TOptional<import("typebox").TString>;
                    lowerIsBetter: import("typebox").TOptional<import("typebox").TBoolean>;
                    kind: import("typebox").TLiteral<"publish">;
                    permissionConfirmed: import("typebox").TLiteral<true>;
                    tasks: import("typebox").TArray<import("typebox").TObject<{
                        input: import("typebox").TString;
                        workId: import("typebox").TOptional<import("typebox").TString>;
                        revision: import("typebox").TOptional<import("typebox").TString>;
                        expected: import("typebox").TOptional<import("typebox").TString>;
                    }>>;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"withdraw">;
                    id: import("typebox").TString;
                }>, import("typebox").TObject<{
                    id: import("typebox").TString;
                    task: import("typebox").TInteger;
                    kind: import("typebox").TLiteral<"submit">;
                    answer: import("typebox").TObject<{
                        releaseId: import("typebox").TString;
                        provider: import("typebox").TString;
                        durationMs: import("typebox").TOptional<import("typebox").TInteger>;
                        costUsd: import("typebox").TOptional<import("typebox").TNumber>;
                        inputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        outputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        settings: import("typebox").TOptional<import("typebox").TObject<{
                            temperature: import("typebox").TOptional<import("typebox").TNumber>;
                            maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                        output: import("typebox").TString;
                        source: import("typebox").TOptional<import("typebox").TString>;
                    }>;
                    score: import("typebox").TOptional<import("typebox").TNumber>;
                }>, import("typebox").TObject<{
                    id: import("typebox").TString;
                    task: import("typebox").TInteger;
                    kind: import("typebox").TLiteral<"match">;
                }>, import("typebox").TObject<{
                    id: import("typebox").TString;
                    task: import("typebox").TInteger;
                    kind: import("typebox").TLiteral<"run">;
                    target: import("typebox").TObject<{
                        releaseId: import("typebox").TString;
                        provider: import("typebox").TString;
                        settings: import("typebox").TOptional<import("typebox").TObject<{
                            temperature: import("typebox").TOptional<import("typebox").TNumber>;
                            maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                    }>;
                    opponent: import("typebox").TOptional<import("typebox").TObject<{
                        releaseId: import("typebox").TString;
                        provider: import("typebox").TString;
                        settings: import("typebox").TOptional<import("typebox").TObject<{
                            temperature: import("typebox").TOptional<import("typebox").TNumber>;
                            maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                    }>>;
                }>, import("typebox").TObject<{
                    id: import("typebox").TString;
                    task: import("typebox").TInteger;
                    kind: import("typebox").TLiteral<"pair">;
                    left: import("typebox").TObject<{
                        releaseId: import("typebox").TString;
                        provider: import("typebox").TString;
                        durationMs: import("typebox").TOptional<import("typebox").TInteger>;
                        costUsd: import("typebox").TOptional<import("typebox").TNumber>;
                        inputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        outputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        settings: import("typebox").TOptional<import("typebox").TObject<{
                            temperature: import("typebox").TOptional<import("typebox").TNumber>;
                            maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                        output: import("typebox").TString;
                        source: import("typebox").TOptional<import("typebox").TString>;
                    }>;
                    right: import("typebox").TObject<{
                        releaseId: import("typebox").TString;
                        provider: import("typebox").TString;
                        durationMs: import("typebox").TOptional<import("typebox").TInteger>;
                        costUsd: import("typebox").TOptional<import("typebox").TNumber>;
                        inputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        outputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        settings: import("typebox").TOptional<import("typebox").TObject<{
                            temperature: import("typebox").TOptional<import("typebox").TNumber>;
                            maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                        output: import("typebox").TString;
                        source: import("typebox").TOptional<import("typebox").TString>;
                    }>;
                }>, import("typebox").TObject<{
                    id: import("typebox").TString;
                    task: import("typebox").TInteger;
                    kind: import("typebox").TLiteral<"rate">;
                    rating: import("typebox").TInteger;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"vote">;
                    id: import("typebox").TString;
                    battleId: import("typebox").TString;
                    choice: import("typebox").TUnion<[import("typebox").TLiteral<"left">, import("typebox").TLiteral<"right">, import("typebox").TLiteral<"tie">, import("typebox").TLiteral<"neither">]>;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"retract">;
                    id: import("typebox").TString;
                    entryId: import("typebox").TString;
                }>]>;
                output: () => import("typebox").TUnion<[import("typebox").TObject<{
                    subjectId: import("typebox").TString;
                    title: import("typebox").TString;
                    version: import("typebox").TString;
                    category: import("typebox").TString;
                    visibility: import("typebox").TUnion<[import("typebox").TLiteral<"public">, import("typebox").TLiteral<"private">]>;
                    mode: import("typebox").TUnion<[import("typebox").TLiteral<"judgment">, import("typebox").TLiteral<"exact">, import("typebox").TLiteral<"rubric">, import("typebox").TLiteral<"arena">, import("typebox").TLiteral<"reported">]>;
                    outputType: import("typebox").TUnion<[import("typebox").TLiteral<"text">, import("typebox").TLiteral<"code">, import("typebox").TLiteral<"image">, import("typebox").TLiteral<"video">]>;
                    instruction: import("typebox").TOptional<import("typebox").TString>;
                    rubric: import("typebox").TOptional<import("typebox").TString>;
                    judge: import("typebox").TOptional<import("typebox").TObject<{
                        releaseId: import("typebox").TString;
                        provider: import("typebox").TString;
                    }>>;
                    metric: import("typebox").TOptional<import("typebox").TString>;
                    lowerIsBetter: import("typebox").TOptional<import("typebox").TBoolean>;
                    kind: import("typebox").TLiteral<"publish">;
                    permissionConfirmed: import("typebox").TLiteral<true>;
                    tasks: import("typebox").TArray<import("typebox").TObject<{
                        input: import("typebox").TString;
                        workId: import("typebox").TOptional<import("typebox").TString>;
                        revision: import("typebox").TOptional<import("typebox").TString>;
                        expected: import("typebox").TOptional<import("typebox").TString>;
                    }>>;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"withdraw">;
                    id: import("typebox").TString;
                }>, import("typebox").TObject<{
                    id: import("typebox").TString;
                    task: import("typebox").TInteger;
                    kind: import("typebox").TLiteral<"submit">;
                    answer: import("typebox").TObject<{
                        releaseId: import("typebox").TString;
                        provider: import("typebox").TString;
                        durationMs: import("typebox").TOptional<import("typebox").TInteger>;
                        costUsd: import("typebox").TOptional<import("typebox").TNumber>;
                        inputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        outputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        settings: import("typebox").TOptional<import("typebox").TObject<{
                            temperature: import("typebox").TOptional<import("typebox").TNumber>;
                            maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                        output: import("typebox").TString;
                        source: import("typebox").TOptional<import("typebox").TString>;
                    }>;
                    score: import("typebox").TOptional<import("typebox").TNumber>;
                }>, import("typebox").TObject<{
                    id: import("typebox").TString;
                    task: import("typebox").TInteger;
                    kind: import("typebox").TLiteral<"match">;
                }>, import("typebox").TObject<{
                    id: import("typebox").TString;
                    task: import("typebox").TInteger;
                    kind: import("typebox").TLiteral<"run">;
                    target: import("typebox").TObject<{
                        releaseId: import("typebox").TString;
                        provider: import("typebox").TString;
                        settings: import("typebox").TOptional<import("typebox").TObject<{
                            temperature: import("typebox").TOptional<import("typebox").TNumber>;
                            maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                    }>;
                    opponent: import("typebox").TOptional<import("typebox").TObject<{
                        releaseId: import("typebox").TString;
                        provider: import("typebox").TString;
                        settings: import("typebox").TOptional<import("typebox").TObject<{
                            temperature: import("typebox").TOptional<import("typebox").TNumber>;
                            maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                    }>>;
                }>, import("typebox").TObject<{
                    id: import("typebox").TString;
                    task: import("typebox").TInteger;
                    kind: import("typebox").TLiteral<"pair">;
                    left: import("typebox").TObject<{
                        releaseId: import("typebox").TString;
                        provider: import("typebox").TString;
                        durationMs: import("typebox").TOptional<import("typebox").TInteger>;
                        costUsd: import("typebox").TOptional<import("typebox").TNumber>;
                        inputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        outputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        settings: import("typebox").TOptional<import("typebox").TObject<{
                            temperature: import("typebox").TOptional<import("typebox").TNumber>;
                            maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                        output: import("typebox").TString;
                        source: import("typebox").TOptional<import("typebox").TString>;
                    }>;
                    right: import("typebox").TObject<{
                        releaseId: import("typebox").TString;
                        provider: import("typebox").TString;
                        durationMs: import("typebox").TOptional<import("typebox").TInteger>;
                        costUsd: import("typebox").TOptional<import("typebox").TNumber>;
                        inputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        outputTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        settings: import("typebox").TOptional<import("typebox").TObject<{
                            temperature: import("typebox").TOptional<import("typebox").TNumber>;
                            maxTokens: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                        output: import("typebox").TString;
                        source: import("typebox").TOptional<import("typebox").TString>;
                    }>;
                }>, import("typebox").TObject<{
                    id: import("typebox").TString;
                    task: import("typebox").TInteger;
                    kind: import("typebox").TLiteral<"rate">;
                    rating: import("typebox").TInteger;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"vote">;
                    id: import("typebox").TString;
                    battleId: import("typebox").TString;
                    choice: import("typebox").TUnion<[import("typebox").TLiteral<"left">, import("typebox").TLiteral<"right">, import("typebox").TLiteral<"tie">, import("typebox").TLiteral<"neither">]>;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"retract">;
                    id: import("typebox").TString;
                    entryId: import("typebox").TString;
                }>]>;
            };
        };
    };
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
        412: import("typebox").TObject<{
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
        413: import("typebox").TObject<{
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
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
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        200: {
            '~standard': {
                version: 1;
                vendor: string;
                types: {
                    input: {
                        id: string;
                    };
                    output: {
                        id: string;
                    };
                } | undefined;
                validate(value: unknown): {
                    value: {
                        id: string;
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
                        id: import("typebox").TString;
                    }>;
                    output: () => import("typebox").TObject<{
                        id: import("typebox").TString;
                    }>;
                };
            };
        } & {
            headers: {
                "rezics-session-token": import("typebox").TString;
                'cache-control': import("typebox").TString;
            };
        };
    };
    detail: {
        operationId: string;
        'x-private-response': boolean;
        'x-exposure': string;
        'x-action': string;
        'x-authority-resource-types': string[];
        'x-account-authority': string;
        security: {
            bearerAuth: never[];
        }[];
        'x-rate-limit': Readonly<{
            family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
            units: 1 | 'commands';
        }>;
        'x-body-limit': number;
    };
}>;
