import type { RatingCapabilities } from './contract/capabilities.ts';
import type { Pool } from 'pg';
import { type Access, type Actor } from './dependencies.ts';
import type { CommandAuthorization, CommandOutcome } from '../command/command.ts';
import { type createApp } from '../http/route-metadata.ts';
import type { KernelClock } from '../clock.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { type SourceFigures } from './source-figures.ts';
import { type SourceProvider } from './source-provider.ts';
export declare const SOURCE_STATISTIC_WRITE_ACTION = "source_statistic:write";
export type SourceStatistic = {
    source: SourceProvider;
    sourceAlias?: string;
    sourceRecordId: string;
    scale: {
        min: number;
        max: number;
    };
    mean: number;
    figures?: SourceFigures;
    count: number;
    asOf: string;
    licence: string;
    attribution: string;
    observation?: {
        kind: 'unversioned';
        digest: string;
    };
};
type Input = Omit<SourceStatistic, 'source' | 'observation'> & {
    expectedObservation?: string | null;
};
type ClearInput = Readonly<{
    sourceAlias?: string;
    sourceRecordId: string;
    count: 0;
    asOf: string;
    expectedObservation?: string | null;
}>;
type Dependencies = {
    pool: Pool;
    access: () => Access;
    routeKey: Uint8Array;
    tokens: KeyRing;
    capabilities?: RatingCapabilities;
    clock?: KernelClock;
};
type CommandDependencies = {
    pool: Pool;
    routeKey: Uint8Array;
    capabilities?: RatingCapabilities;
    clock?: KernelClock;
};
type WriteInput = {
    actor: Actor;
    subjectId: string;
    source: string;
    value: Input;
    idempotencyKey: string;
    authorization: CommandAuthorization;
    deadline: number;
    subjectAvailable?: boolean;
};
type ClearInputCommand = {
    actor: Actor;
    subjectId: string;
    source: string;
    value: ClearInput;
    idempotencyKey: string;
    authorization: CommandAuthorization;
    deadline: number;
    subjectAvailable?: boolean;
};
type ExpectedFenceRevision = Readonly<{
    source: string;
    external_id: string;
    securityRevision: string | null;
}>;
type WriteCommandOutcome = CommandOutcome<SourceStatistic> & Readonly<{
    preparedFenceRevision: string | null;
}>;
export declare class SourceStatisticInvalidError extends Error {
    readonly field: string;
    constructor(field: string);
}
export declare class SourceStatisticNotFoundError extends Error {
    constructor();
}
/** Stores source scores by subject and source. The authorization is always on Global Context. */
export declare function createSourceStatisticCommands(config: CommandDependencies): {
    write: (input: WriteInput) => Promise<SourceStatistic>;
    writeCommand: (input: WriteInput) => Promise<WriteCommandOutcome>;
    clear: (input: ClearInputCommand) => Promise<CommandOutcome<{
        removed: boolean;
    }>>;
    read: (subjectId: string, deadline?: number, expectedFence?: ExpectedFenceRevision) => Promise<SourceStatistic[]>;
};
/** Source statistics have their own read/write routes and never enter native vote storage. */
/** HTTP registrations are data; composition inspects these before mounting handlers. */
export declare function sourceStatisticRouteDeclarations(): {
    route1: {
        method: 'GET';
        path: '/v1/subjects/:id/source-statistics';
        options: {
            params: import("typebox").TObject<{
                id: import("typebox").TString;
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
                200: import("typebox").TArray<import("typebox").TObject<{
                    source: import("typebox").TUnion<[import("typebox").TLiteral<"vndb">, import("typebox").TLiteral<"bangumi">]>;
                    observation: import("typebox").TOptional<import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"unversioned">;
                        digest: import("typebox").TString;
                    }>>;
                    sourceAlias: import("typebox").TOptional<import("typebox").TString>;
                    sourceRecordId: import("typebox").TString;
                    figures: import("typebox").TOptional<import("typebox").TObject<{
                        schemaVersion: import("typebox").TLiteral<1>;
                        distribution: import("typebox").TOptional<import("typebox").TObject<{
                            unit: import("typebox").TLiteral<"ratings">;
                            completeness: import("typebox").TUnion<[import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">]>;
                            bins: import("typebox").TArray<import("typebox").TObject<{
                                score: import("typebox").TInteger;
                                count: import("typebox").TInteger;
                            }>>;
                        }>>;
                        rank: import("typebox").TOptional<import("typebox").TObject<{
                            unit: import("typebox").TLiteral<"subjects">;
                            position: import("typebox").TInteger;
                            population: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                    }>>;
                    scale: import("typebox").TObject<{
                        min: import("typebox").TInteger;
                        max: import("typebox").TInteger;
                    }>;
                    mean: import("typebox").TNumber;
                    count: import("typebox").TInteger;
                    asOf: import("typebox").TString;
                    licence: import("typebox").TString;
                    attribution: import("typebox").TString;
                }>>;
            };
            detail: {
                operationId: string;
                'x-action': string;
                'x-exposure': string;
                security: ({
                    bearerAuth: never[];
                } | {
                    bearerAuth?: never;
                })[];
            };
        };
    };
    route2: {
        method: 'PUT';
        path: '/v1/subjects/:id/source-statistics/:source';
        options: {
            params: import("typebox").TObject<{
                id: import("typebox").TString;
                source: import("typebox").TUnion<[import("typebox").TLiteral<"vndb">, import("typebox").TLiteral<"bangumi">]>;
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
                            expectedObservation?: string | null;
                            sourceAlias?: string;
                            sourceRecordId: string;
                            figures?: {
                                schemaVersion: 1;
                                distribution?: {
                                    unit: "ratings";
                                    completeness: "complete" | "partial";
                                    bins: {
                                        score: number;
                                        count: number;
                                    }[];
                                };
                                rank?: {
                                    unit: "subjects";
                                    position: number;
                                    population?: number;
                                };
                            };
                            scale: {
                                min: number;
                                max: number;
                            };
                            mean: number;
                            count: number;
                            asOf: string;
                            licence: string;
                            attribution: string;
                        };
                        output: {
                            expectedObservation?: string | null;
                            sourceAlias?: string;
                            sourceRecordId: string;
                            figures?: {
                                schemaVersion: 1;
                                distribution?: {
                                    unit: "ratings";
                                    completeness: "complete" | "partial";
                                    bins: {
                                        score: number;
                                        count: number;
                                    }[];
                                };
                                rank?: {
                                    unit: "subjects";
                                    position: number;
                                    population?: number;
                                };
                            };
                            scale: {
                                min: number;
                                max: number;
                            };
                            mean: number;
                            count: number;
                            asOf: string;
                            licence: string;
                            attribution: string;
                        };
                    } | undefined;
                    validate(value: unknown): {
                        value: {
                            expectedObservation?: string | null;
                            sourceAlias?: string;
                            sourceRecordId: string;
                            figures?: {
                                schemaVersion: 1;
                                distribution?: {
                                    unit: "ratings";
                                    completeness: "complete" | "partial";
                                    bins: {
                                        score: number;
                                        count: number;
                                    }[];
                                };
                                rank?: {
                                    unit: "subjects";
                                    position: number;
                                    population?: number;
                                };
                            };
                            scale: {
                                min: number;
                                max: number;
                            };
                            mean: number;
                            count: number;
                            asOf: string;
                            licence: string;
                            attribution: string;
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
                            expectedObservation: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>>;
                            sourceAlias: import("typebox").TOptional<import("typebox").TString>;
                            sourceRecordId: import("typebox").TString;
                            figures: import("typebox").TOptional<import("typebox").TObject<{
                                schemaVersion: import("typebox").TLiteral<1>;
                                distribution: import("typebox").TOptional<import("typebox").TObject<{
                                    unit: import("typebox").TLiteral<"ratings">;
                                    completeness: import("typebox").TUnion<[import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">]>;
                                    bins: import("typebox").TArray<import("typebox").TObject<{
                                        score: import("typebox").TInteger;
                                        count: import("typebox").TInteger;
                                    }>>;
                                }>>;
                                rank: import("typebox").TOptional<import("typebox").TObject<{
                                    unit: import("typebox").TLiteral<"subjects">;
                                    position: import("typebox").TInteger;
                                    population: import("typebox").TOptional<import("typebox").TInteger>;
                                }>>;
                            }>>;
                            scale: import("typebox").TObject<{
                                min: import("typebox").TInteger;
                                max: import("typebox").TInteger;
                            }>;
                            mean: import("typebox").TNumber;
                            count: import("typebox").TInteger;
                            asOf: import("typebox").TString;
                            licence: import("typebox").TString;
                            attribution: import("typebox").TString;
                        }>;
                        output: () => import("typebox").TObject<{
                            expectedObservation: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>>;
                            sourceAlias: import("typebox").TOptional<import("typebox").TString>;
                            sourceRecordId: import("typebox").TString;
                            figures: import("typebox").TOptional<import("typebox").TObject<{
                                schemaVersion: import("typebox").TLiteral<1>;
                                distribution: import("typebox").TOptional<import("typebox").TObject<{
                                    unit: import("typebox").TLiteral<"ratings">;
                                    completeness: import("typebox").TUnion<[import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">]>;
                                    bins: import("typebox").TArray<import("typebox").TObject<{
                                        score: import("typebox").TInteger;
                                        count: import("typebox").TInteger;
                                    }>>;
                                }>>;
                                rank: import("typebox").TOptional<import("typebox").TObject<{
                                    unit: import("typebox").TLiteral<"subjects">;
                                    position: import("typebox").TInteger;
                                    population: import("typebox").TOptional<import("typebox").TInteger>;
                                }>>;
                            }>>;
                            scale: import("typebox").TObject<{
                                min: import("typebox").TInteger;
                                max: import("typebox").TInteger;
                            }>;
                            mean: import("typebox").TNumber;
                            count: import("typebox").TInteger;
                            asOf: import("typebox").TString;
                            licence: import("typebox").TString;
                            attribution: import("typebox").TString;
                        }>;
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
                    source: import("typebox").TUnion<[import("typebox").TLiteral<"vndb">, import("typebox").TLiteral<"bangumi">]>;
                    observation: import("typebox").TOptional<import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"unversioned">;
                        digest: import("typebox").TString;
                    }>>;
                    sourceAlias: import("typebox").TOptional<import("typebox").TString>;
                    sourceRecordId: import("typebox").TString;
                    figures: import("typebox").TOptional<import("typebox").TObject<{
                        schemaVersion: import("typebox").TLiteral<1>;
                        distribution: import("typebox").TOptional<import("typebox").TObject<{
                            unit: import("typebox").TLiteral<"ratings">;
                            completeness: import("typebox").TUnion<[import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">]>;
                            bins: import("typebox").TArray<import("typebox").TObject<{
                                score: import("typebox").TInteger;
                                count: import("typebox").TInteger;
                            }>>;
                        }>>;
                        rank: import("typebox").TOptional<import("typebox").TObject<{
                            unit: import("typebox").TLiteral<"subjects">;
                            position: import("typebox").TInteger;
                            population: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                    }>>;
                    scale: import("typebox").TObject<{
                        min: import("typebox").TInteger;
                        max: import("typebox").TInteger;
                    }>;
                    mean: import("typebox").TNumber;
                    count: import("typebox").TInteger;
                    asOf: import("typebox").TString;
                    licence: import("typebox").TString;
                    attribution: import("typebox").TString;
                }> & {
                    headers: {
                        readonly "rezics-session-token": import("typebox").TOptional<import("typebox").TString>;
                    };
                };
            };
            detail: {
                operationId: string;
                'x-action': string;
                'x-exposure': string;
                security: {
                    bearerAuth: never[];
                }[];
                'x-rate-limit'?: Readonly<{
                    family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
                    units: 1 | 'commands';
                }>;
            };
        };
    };
    route3: {
        method: 'POST';
        path: "/v1/subjects/:id/source-statistics/:source/$clear";
        options: {
            params: import("typebox").TObject<{
                id: import("typebox").TString;
                source: import("typebox").TUnion<[import("typebox").TLiteral<"vndb">, import("typebox").TLiteral<"bangumi">]>;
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
                            expectedObservation?: string | null;
                            sourceAlias?: string;
                            sourceRecordId: string;
                            count: 0;
                            asOf: string;
                        };
                        output: {
                            expectedObservation?: string | null;
                            sourceAlias?: string;
                            sourceRecordId: string;
                            count: 0;
                            asOf: string;
                        };
                    } | undefined;
                    validate(value: unknown): {
                        value: {
                            expectedObservation?: string | null;
                            sourceAlias?: string;
                            sourceRecordId: string;
                            count: 0;
                            asOf: string;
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
                            expectedObservation: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>>;
                            sourceAlias: import("typebox").TOptional<import("typebox").TString>;
                            sourceRecordId: import("typebox").TString;
                            count: import("typebox").TLiteral<0>;
                            asOf: import("typebox").TString;
                        }>;
                        output: () => import("typebox").TObject<{
                            expectedObservation: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>>;
                            sourceAlias: import("typebox").TOptional<import("typebox").TString>;
                            sourceRecordId: import("typebox").TString;
                            count: import("typebox").TLiteral<0>;
                            asOf: import("typebox").TString;
                        }>;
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
                204: import("typebox").TVoid & {
                    headers: {
                        readonly "rezics-session-token": import("typebox").TString;
                    };
                };
            };
            detail: {
                operationId: string;
                'x-action': string;
                'x-exposure': string;
                security: {
                    bearerAuth: never[];
                }[];
                'x-rate-limit'?: Readonly<{
                    family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
                    units: 1 | 'commands';
                }>;
            };
        };
    };
    route4: {
        method: 'GET';
        path: '/v1/subjects/:id/source-statistics/:source/observations';
        options: {
            params: import("typebox").TObject<{
                id: import("typebox").TString;
                source: import("typebox").TUnion<[import("typebox").TLiteral<"vndb">, import("typebox").TLiteral<"bangumi">]>;
            }>;
            query: import("typebox").TObject<{
                digest: import("typebox").TOptional<import("typebox").TString>;
                cursor: import("typebox").TOptional<import("typebox").TString>;
                history: import("typebox").TOptional<import("typebox").TLiteral<"true">>;
            }>;
            response: {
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
                200: import("typebox").TObject<{
                    source: import("typebox").TUnion<[import("typebox").TLiteral<"vndb">, import("typebox").TLiteral<"bangumi">]>;
                    head: import("typebox").TObject<{
                        digest: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                        state: import("typebox").TUnion<[import("typebox").TLiteral<"empty">, import("typebox").TLiteral<"published">, import("typebox").TLiteral<"cleared">]>;
                        observation: import("typebox").TUnion<[import("typebox").TObject<{
                            digest: import("typebox").TString;
                            payloadVersion: import("typebox").TLiteral<1>;
                            sourceAlias: import("typebox").TString;
                            sourceRecordId: import("typebox").TString;
                            asOf: import("typebox").TString;
                            nativeOrder: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                            legacy: import("typebox").TBoolean;
                            provenance: import("typebox").TObject<{
                                kind: import("typebox").TLiteral<"unversioned">;
                                digest: import("typebox").TString;
                            }>;
                            payload: import("typebox").TUnion<[import("typebox").TObject<{
                                sourceAlias: import("typebox").TString;
                                sourceRecordId: import("typebox").TString;
                                scale: import("typebox").TObject<{
                                    min: import("typebox").TInteger;
                                    max: import("typebox").TInteger;
                                }>;
                                mean: import("typebox").TNumber;
                                figures: import("typebox").TOptional<import("typebox").TObject<{
                                    schemaVersion: import("typebox").TLiteral<1>;
                                    distribution: import("typebox").TOptional<import("typebox").TObject<{
                                        unit: import("typebox").TLiteral<"ratings">;
                                        completeness: import("typebox").TUnion<[import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">]>;
                                        bins: import("typebox").TArray<import("typebox").TObject<{
                                            score: import("typebox").TInteger;
                                            count: import("typebox").TInteger;
                                        }>>;
                                    }>>;
                                    rank: import("typebox").TOptional<import("typebox").TObject<{
                                        unit: import("typebox").TLiteral<"subjects">;
                                        position: import("typebox").TInteger;
                                        population: import("typebox").TOptional<import("typebox").TInteger>;
                                    }>>;
                                }>>;
                                count: import("typebox").TInteger;
                                asOf: import("typebox").TString;
                                licence: import("typebox").TString;
                                attribution: import("typebox").TString;
                            }>, import("typebox").TObject<{
                                sourceAlias: import("typebox").TString;
                                sourceRecordId: import("typebox").TString;
                                count: import("typebox").TLiteral<0>;
                                asOf: import("typebox").TString;
                            }>]>;
                        }>, import("typebox").TNull]>;
                    }>;
                    resolution: import("typebox").TObject<{
                        put: import("typebox").TObject<{
                            expectedObservation: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                        }>;
                        clear: import("typebox").TObject<{
                            expectedObservation: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                        }>;
                    }>;
                    selectedObservation: import("typebox").TOptional<import("typebox").TObject<{
                        digest: import("typebox").TString;
                        payloadVersion: import("typebox").TLiteral<1>;
                        sourceAlias: import("typebox").TString;
                        sourceRecordId: import("typebox").TString;
                        asOf: import("typebox").TString;
                        nativeOrder: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                        legacy: import("typebox").TBoolean;
                        provenance: import("typebox").TObject<{
                            kind: import("typebox").TLiteral<"unversioned">;
                            digest: import("typebox").TString;
                        }>;
                        payload: import("typebox").TUnion<[import("typebox").TObject<{
                            sourceAlias: import("typebox").TString;
                            sourceRecordId: import("typebox").TString;
                            scale: import("typebox").TObject<{
                                min: import("typebox").TInteger;
                                max: import("typebox").TInteger;
                            }>;
                            mean: import("typebox").TNumber;
                            figures: import("typebox").TOptional<import("typebox").TObject<{
                                schemaVersion: import("typebox").TLiteral<1>;
                                distribution: import("typebox").TOptional<import("typebox").TObject<{
                                    unit: import("typebox").TLiteral<"ratings">;
                                    completeness: import("typebox").TUnion<[import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">]>;
                                    bins: import("typebox").TArray<import("typebox").TObject<{
                                        score: import("typebox").TInteger;
                                        count: import("typebox").TInteger;
                                    }>>;
                                }>>;
                                rank: import("typebox").TOptional<import("typebox").TObject<{
                                    unit: import("typebox").TLiteral<"subjects">;
                                    position: import("typebox").TInteger;
                                    population: import("typebox").TOptional<import("typebox").TInteger>;
                                }>>;
                            }>>;
                            count: import("typebox").TInteger;
                            asOf: import("typebox").TString;
                            licence: import("typebox").TString;
                            attribution: import("typebox").TString;
                        }>, import("typebox").TObject<{
                            sourceAlias: import("typebox").TString;
                            sourceRecordId: import("typebox").TString;
                            count: import("typebox").TLiteral<0>;
                            asOf: import("typebox").TString;
                        }>]>;
                    }>>;
                    history: import("typebox").TOptional<import("typebox").TObject<{
                        items: import("typebox").TArray<import("typebox").TObject<{
                            digest: import("typebox").TString;
                            payloadVersion: import("typebox").TLiteral<1>;
                            sourceAlias: import("typebox").TString;
                            sourceRecordId: import("typebox").TString;
                            asOf: import("typebox").TString;
                            nativeOrder: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                            legacy: import("typebox").TBoolean;
                            provenance: import("typebox").TObject<{
                                kind: import("typebox").TLiteral<"unversioned">;
                                digest: import("typebox").TString;
                            }>;
                            payload: import("typebox").TUnion<[import("typebox").TObject<{
                                sourceAlias: import("typebox").TString;
                                sourceRecordId: import("typebox").TString;
                                scale: import("typebox").TObject<{
                                    min: import("typebox").TInteger;
                                    max: import("typebox").TInteger;
                                }>;
                                mean: import("typebox").TNumber;
                                figures: import("typebox").TOptional<import("typebox").TObject<{
                                    schemaVersion: import("typebox").TLiteral<1>;
                                    distribution: import("typebox").TOptional<import("typebox").TObject<{
                                        unit: import("typebox").TLiteral<"ratings">;
                                        completeness: import("typebox").TUnion<[import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">]>;
                                        bins: import("typebox").TArray<import("typebox").TObject<{
                                            score: import("typebox").TInteger;
                                            count: import("typebox").TInteger;
                                        }>>;
                                    }>>;
                                    rank: import("typebox").TOptional<import("typebox").TObject<{
                                        unit: import("typebox").TLiteral<"subjects">;
                                        position: import("typebox").TInteger;
                                        population: import("typebox").TOptional<import("typebox").TInteger>;
                                    }>>;
                                }>>;
                                count: import("typebox").TInteger;
                                asOf: import("typebox").TString;
                                licence: import("typebox").TString;
                                attribution: import("typebox").TString;
                            }>, import("typebox").TObject<{
                                sourceAlias: import("typebox").TString;
                                sourceRecordId: import("typebox").TString;
                                count: import("typebox").TLiteral<0>;
                                asOf: import("typebox").TString;
                            }>]>;
                        }>>;
                        nextCursor: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    }>>;
                }>;
            };
            detail: {
                operationId: string;
                'x-action': string;
                'x-exposure': string;
                security: {
                    bearerAuth: never[];
                }[];
                'x-rate-limit'?: Readonly<{
                    family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
                    units: 1 | 'commands';
                }>;
            };
        };
    };
};
export declare function sourceStatisticRoutes(app: ReturnType<typeof createApp>, dependencies: Dependencies, declarations?: {
    route1: {
        method: 'GET';
        path: '/v1/subjects/:id/source-statistics';
        options: {
            params: import("typebox").TObject<{
                id: import("typebox").TString;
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
                200: import("typebox").TArray<import("typebox").TObject<{
                    source: import("typebox").TUnion<[import("typebox").TLiteral<"vndb">, import("typebox").TLiteral<"bangumi">]>;
                    observation: import("typebox").TOptional<import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"unversioned">;
                        digest: import("typebox").TString;
                    }>>;
                    sourceAlias: import("typebox").TOptional<import("typebox").TString>;
                    sourceRecordId: import("typebox").TString;
                    figures: import("typebox").TOptional<import("typebox").TObject<{
                        schemaVersion: import("typebox").TLiteral<1>;
                        distribution: import("typebox").TOptional<import("typebox").TObject<{
                            unit: import("typebox").TLiteral<"ratings">;
                            completeness: import("typebox").TUnion<[import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">]>;
                            bins: import("typebox").TArray<import("typebox").TObject<{
                                score: import("typebox").TInteger;
                                count: import("typebox").TInteger;
                            }>>;
                        }>>;
                        rank: import("typebox").TOptional<import("typebox").TObject<{
                            unit: import("typebox").TLiteral<"subjects">;
                            position: import("typebox").TInteger;
                            population: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                    }>>;
                    scale: import("typebox").TObject<{
                        min: import("typebox").TInteger;
                        max: import("typebox").TInteger;
                    }>;
                    mean: import("typebox").TNumber;
                    count: import("typebox").TInteger;
                    asOf: import("typebox").TString;
                    licence: import("typebox").TString;
                    attribution: import("typebox").TString;
                }>>;
            };
            detail: {
                operationId: string;
                'x-action': string;
                'x-exposure': string;
                security: ({
                    bearerAuth: never[];
                } | {
                    bearerAuth?: never;
                })[];
            };
        };
    };
    route2: {
        method: 'PUT';
        path: '/v1/subjects/:id/source-statistics/:source';
        options: {
            params: import("typebox").TObject<{
                id: import("typebox").TString;
                source: import("typebox").TUnion<[import("typebox").TLiteral<"vndb">, import("typebox").TLiteral<"bangumi">]>;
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
                            expectedObservation?: string | null;
                            sourceAlias?: string;
                            sourceRecordId: string;
                            figures?: {
                                schemaVersion: 1;
                                distribution?: {
                                    unit: "ratings";
                                    completeness: "complete" | "partial";
                                    bins: {
                                        score: number;
                                        count: number;
                                    }[];
                                };
                                rank?: {
                                    unit: "subjects";
                                    position: number;
                                    population?: number;
                                };
                            };
                            scale: {
                                min: number;
                                max: number;
                            };
                            mean: number;
                            count: number;
                            asOf: string;
                            licence: string;
                            attribution: string;
                        };
                        output: {
                            expectedObservation?: string | null;
                            sourceAlias?: string;
                            sourceRecordId: string;
                            figures?: {
                                schemaVersion: 1;
                                distribution?: {
                                    unit: "ratings";
                                    completeness: "complete" | "partial";
                                    bins: {
                                        score: number;
                                        count: number;
                                    }[];
                                };
                                rank?: {
                                    unit: "subjects";
                                    position: number;
                                    population?: number;
                                };
                            };
                            scale: {
                                min: number;
                                max: number;
                            };
                            mean: number;
                            count: number;
                            asOf: string;
                            licence: string;
                            attribution: string;
                        };
                    } | undefined;
                    validate(value: unknown): {
                        value: {
                            expectedObservation?: string | null;
                            sourceAlias?: string;
                            sourceRecordId: string;
                            figures?: {
                                schemaVersion: 1;
                                distribution?: {
                                    unit: "ratings";
                                    completeness: "complete" | "partial";
                                    bins: {
                                        score: number;
                                        count: number;
                                    }[];
                                };
                                rank?: {
                                    unit: "subjects";
                                    position: number;
                                    population?: number;
                                };
                            };
                            scale: {
                                min: number;
                                max: number;
                            };
                            mean: number;
                            count: number;
                            asOf: string;
                            licence: string;
                            attribution: string;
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
                            expectedObservation: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>>;
                            sourceAlias: import("typebox").TOptional<import("typebox").TString>;
                            sourceRecordId: import("typebox").TString;
                            figures: import("typebox").TOptional<import("typebox").TObject<{
                                schemaVersion: import("typebox").TLiteral<1>;
                                distribution: import("typebox").TOptional<import("typebox").TObject<{
                                    unit: import("typebox").TLiteral<"ratings">;
                                    completeness: import("typebox").TUnion<[import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">]>;
                                    bins: import("typebox").TArray<import("typebox").TObject<{
                                        score: import("typebox").TInteger;
                                        count: import("typebox").TInteger;
                                    }>>;
                                }>>;
                                rank: import("typebox").TOptional<import("typebox").TObject<{
                                    unit: import("typebox").TLiteral<"subjects">;
                                    position: import("typebox").TInteger;
                                    population: import("typebox").TOptional<import("typebox").TInteger>;
                                }>>;
                            }>>;
                            scale: import("typebox").TObject<{
                                min: import("typebox").TInteger;
                                max: import("typebox").TInteger;
                            }>;
                            mean: import("typebox").TNumber;
                            count: import("typebox").TInteger;
                            asOf: import("typebox").TString;
                            licence: import("typebox").TString;
                            attribution: import("typebox").TString;
                        }>;
                        output: () => import("typebox").TObject<{
                            expectedObservation: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>>;
                            sourceAlias: import("typebox").TOptional<import("typebox").TString>;
                            sourceRecordId: import("typebox").TString;
                            figures: import("typebox").TOptional<import("typebox").TObject<{
                                schemaVersion: import("typebox").TLiteral<1>;
                                distribution: import("typebox").TOptional<import("typebox").TObject<{
                                    unit: import("typebox").TLiteral<"ratings">;
                                    completeness: import("typebox").TUnion<[import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">]>;
                                    bins: import("typebox").TArray<import("typebox").TObject<{
                                        score: import("typebox").TInteger;
                                        count: import("typebox").TInteger;
                                    }>>;
                                }>>;
                                rank: import("typebox").TOptional<import("typebox").TObject<{
                                    unit: import("typebox").TLiteral<"subjects">;
                                    position: import("typebox").TInteger;
                                    population: import("typebox").TOptional<import("typebox").TInteger>;
                                }>>;
                            }>>;
                            scale: import("typebox").TObject<{
                                min: import("typebox").TInteger;
                                max: import("typebox").TInteger;
                            }>;
                            mean: import("typebox").TNumber;
                            count: import("typebox").TInteger;
                            asOf: import("typebox").TString;
                            licence: import("typebox").TString;
                            attribution: import("typebox").TString;
                        }>;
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
                    source: import("typebox").TUnion<[import("typebox").TLiteral<"vndb">, import("typebox").TLiteral<"bangumi">]>;
                    observation: import("typebox").TOptional<import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"unversioned">;
                        digest: import("typebox").TString;
                    }>>;
                    sourceAlias: import("typebox").TOptional<import("typebox").TString>;
                    sourceRecordId: import("typebox").TString;
                    figures: import("typebox").TOptional<import("typebox").TObject<{
                        schemaVersion: import("typebox").TLiteral<1>;
                        distribution: import("typebox").TOptional<import("typebox").TObject<{
                            unit: import("typebox").TLiteral<"ratings">;
                            completeness: import("typebox").TUnion<[import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">]>;
                            bins: import("typebox").TArray<import("typebox").TObject<{
                                score: import("typebox").TInteger;
                                count: import("typebox").TInteger;
                            }>>;
                        }>>;
                        rank: import("typebox").TOptional<import("typebox").TObject<{
                            unit: import("typebox").TLiteral<"subjects">;
                            position: import("typebox").TInteger;
                            population: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                    }>>;
                    scale: import("typebox").TObject<{
                        min: import("typebox").TInteger;
                        max: import("typebox").TInteger;
                    }>;
                    mean: import("typebox").TNumber;
                    count: import("typebox").TInteger;
                    asOf: import("typebox").TString;
                    licence: import("typebox").TString;
                    attribution: import("typebox").TString;
                }> & {
                    headers: {
                        readonly "rezics-session-token": import("typebox").TOptional<import("typebox").TString>;
                    };
                };
            };
            detail: {
                operationId: string;
                'x-action': string;
                'x-exposure': string;
                security: {
                    bearerAuth: never[];
                }[];
                'x-rate-limit'?: Readonly<{
                    family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
                    units: 1 | 'commands';
                }>;
            };
        };
    };
    route3: {
        method: 'POST';
        path: "/v1/subjects/:id/source-statistics/:source/$clear";
        options: {
            params: import("typebox").TObject<{
                id: import("typebox").TString;
                source: import("typebox").TUnion<[import("typebox").TLiteral<"vndb">, import("typebox").TLiteral<"bangumi">]>;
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
                            expectedObservation?: string | null;
                            sourceAlias?: string;
                            sourceRecordId: string;
                            count: 0;
                            asOf: string;
                        };
                        output: {
                            expectedObservation?: string | null;
                            sourceAlias?: string;
                            sourceRecordId: string;
                            count: 0;
                            asOf: string;
                        };
                    } | undefined;
                    validate(value: unknown): {
                        value: {
                            expectedObservation?: string | null;
                            sourceAlias?: string;
                            sourceRecordId: string;
                            count: 0;
                            asOf: string;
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
                            expectedObservation: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>>;
                            sourceAlias: import("typebox").TOptional<import("typebox").TString>;
                            sourceRecordId: import("typebox").TString;
                            count: import("typebox").TLiteral<0>;
                            asOf: import("typebox").TString;
                        }>;
                        output: () => import("typebox").TObject<{
                            expectedObservation: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>>;
                            sourceAlias: import("typebox").TOptional<import("typebox").TString>;
                            sourceRecordId: import("typebox").TString;
                            count: import("typebox").TLiteral<0>;
                            asOf: import("typebox").TString;
                        }>;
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
                204: import("typebox").TVoid & {
                    headers: {
                        readonly "rezics-session-token": import("typebox").TString;
                    };
                };
            };
            detail: {
                operationId: string;
                'x-action': string;
                'x-exposure': string;
                security: {
                    bearerAuth: never[];
                }[];
                'x-rate-limit'?: Readonly<{
                    family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
                    units: 1 | 'commands';
                }>;
            };
        };
    };
    route4: {
        method: 'GET';
        path: '/v1/subjects/:id/source-statistics/:source/observations';
        options: {
            params: import("typebox").TObject<{
                id: import("typebox").TString;
                source: import("typebox").TUnion<[import("typebox").TLiteral<"vndb">, import("typebox").TLiteral<"bangumi">]>;
            }>;
            query: import("typebox").TObject<{
                digest: import("typebox").TOptional<import("typebox").TString>;
                cursor: import("typebox").TOptional<import("typebox").TString>;
                history: import("typebox").TOptional<import("typebox").TLiteral<"true">>;
            }>;
            response: {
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
                200: import("typebox").TObject<{
                    source: import("typebox").TUnion<[import("typebox").TLiteral<"vndb">, import("typebox").TLiteral<"bangumi">]>;
                    head: import("typebox").TObject<{
                        digest: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                        state: import("typebox").TUnion<[import("typebox").TLiteral<"empty">, import("typebox").TLiteral<"published">, import("typebox").TLiteral<"cleared">]>;
                        observation: import("typebox").TUnion<[import("typebox").TObject<{
                            digest: import("typebox").TString;
                            payloadVersion: import("typebox").TLiteral<1>;
                            sourceAlias: import("typebox").TString;
                            sourceRecordId: import("typebox").TString;
                            asOf: import("typebox").TString;
                            nativeOrder: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                            legacy: import("typebox").TBoolean;
                            provenance: import("typebox").TObject<{
                                kind: import("typebox").TLiteral<"unversioned">;
                                digest: import("typebox").TString;
                            }>;
                            payload: import("typebox").TUnion<[import("typebox").TObject<{
                                sourceAlias: import("typebox").TString;
                                sourceRecordId: import("typebox").TString;
                                scale: import("typebox").TObject<{
                                    min: import("typebox").TInteger;
                                    max: import("typebox").TInteger;
                                }>;
                                mean: import("typebox").TNumber;
                                figures: import("typebox").TOptional<import("typebox").TObject<{
                                    schemaVersion: import("typebox").TLiteral<1>;
                                    distribution: import("typebox").TOptional<import("typebox").TObject<{
                                        unit: import("typebox").TLiteral<"ratings">;
                                        completeness: import("typebox").TUnion<[import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">]>;
                                        bins: import("typebox").TArray<import("typebox").TObject<{
                                            score: import("typebox").TInteger;
                                            count: import("typebox").TInteger;
                                        }>>;
                                    }>>;
                                    rank: import("typebox").TOptional<import("typebox").TObject<{
                                        unit: import("typebox").TLiteral<"subjects">;
                                        position: import("typebox").TInteger;
                                        population: import("typebox").TOptional<import("typebox").TInteger>;
                                    }>>;
                                }>>;
                                count: import("typebox").TInteger;
                                asOf: import("typebox").TString;
                                licence: import("typebox").TString;
                                attribution: import("typebox").TString;
                            }>, import("typebox").TObject<{
                                sourceAlias: import("typebox").TString;
                                sourceRecordId: import("typebox").TString;
                                count: import("typebox").TLiteral<0>;
                                asOf: import("typebox").TString;
                            }>]>;
                        }>, import("typebox").TNull]>;
                    }>;
                    resolution: import("typebox").TObject<{
                        put: import("typebox").TObject<{
                            expectedObservation: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                        }>;
                        clear: import("typebox").TObject<{
                            expectedObservation: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                        }>;
                    }>;
                    selectedObservation: import("typebox").TOptional<import("typebox").TObject<{
                        digest: import("typebox").TString;
                        payloadVersion: import("typebox").TLiteral<1>;
                        sourceAlias: import("typebox").TString;
                        sourceRecordId: import("typebox").TString;
                        asOf: import("typebox").TString;
                        nativeOrder: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                        legacy: import("typebox").TBoolean;
                        provenance: import("typebox").TObject<{
                            kind: import("typebox").TLiteral<"unversioned">;
                            digest: import("typebox").TString;
                        }>;
                        payload: import("typebox").TUnion<[import("typebox").TObject<{
                            sourceAlias: import("typebox").TString;
                            sourceRecordId: import("typebox").TString;
                            scale: import("typebox").TObject<{
                                min: import("typebox").TInteger;
                                max: import("typebox").TInteger;
                            }>;
                            mean: import("typebox").TNumber;
                            figures: import("typebox").TOptional<import("typebox").TObject<{
                                schemaVersion: import("typebox").TLiteral<1>;
                                distribution: import("typebox").TOptional<import("typebox").TObject<{
                                    unit: import("typebox").TLiteral<"ratings">;
                                    completeness: import("typebox").TUnion<[import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">]>;
                                    bins: import("typebox").TArray<import("typebox").TObject<{
                                        score: import("typebox").TInteger;
                                        count: import("typebox").TInteger;
                                    }>>;
                                }>>;
                                rank: import("typebox").TOptional<import("typebox").TObject<{
                                    unit: import("typebox").TLiteral<"subjects">;
                                    position: import("typebox").TInteger;
                                    population: import("typebox").TOptional<import("typebox").TInteger>;
                                }>>;
                            }>>;
                            count: import("typebox").TInteger;
                            asOf: import("typebox").TString;
                            licence: import("typebox").TString;
                            attribution: import("typebox").TString;
                        }>, import("typebox").TObject<{
                            sourceAlias: import("typebox").TString;
                            sourceRecordId: import("typebox").TString;
                            count: import("typebox").TLiteral<0>;
                            asOf: import("typebox").TString;
                        }>]>;
                    }>>;
                    history: import("typebox").TOptional<import("typebox").TObject<{
                        items: import("typebox").TArray<import("typebox").TObject<{
                            digest: import("typebox").TString;
                            payloadVersion: import("typebox").TLiteral<1>;
                            sourceAlias: import("typebox").TString;
                            sourceRecordId: import("typebox").TString;
                            asOf: import("typebox").TString;
                            nativeOrder: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                            legacy: import("typebox").TBoolean;
                            provenance: import("typebox").TObject<{
                                kind: import("typebox").TLiteral<"unversioned">;
                                digest: import("typebox").TString;
                            }>;
                            payload: import("typebox").TUnion<[import("typebox").TObject<{
                                sourceAlias: import("typebox").TString;
                                sourceRecordId: import("typebox").TString;
                                scale: import("typebox").TObject<{
                                    min: import("typebox").TInteger;
                                    max: import("typebox").TInteger;
                                }>;
                                mean: import("typebox").TNumber;
                                figures: import("typebox").TOptional<import("typebox").TObject<{
                                    schemaVersion: import("typebox").TLiteral<1>;
                                    distribution: import("typebox").TOptional<import("typebox").TObject<{
                                        unit: import("typebox").TLiteral<"ratings">;
                                        completeness: import("typebox").TUnion<[import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">]>;
                                        bins: import("typebox").TArray<import("typebox").TObject<{
                                            score: import("typebox").TInteger;
                                            count: import("typebox").TInteger;
                                        }>>;
                                    }>>;
                                    rank: import("typebox").TOptional<import("typebox").TObject<{
                                        unit: import("typebox").TLiteral<"subjects">;
                                        position: import("typebox").TInteger;
                                        population: import("typebox").TOptional<import("typebox").TInteger>;
                                    }>>;
                                }>>;
                                count: import("typebox").TInteger;
                                asOf: import("typebox").TString;
                                licence: import("typebox").TString;
                                attribution: import("typebox").TString;
                            }>, import("typebox").TObject<{
                                sourceAlias: import("typebox").TString;
                                sourceRecordId: import("typebox").TString;
                                count: import("typebox").TLiteral<0>;
                                asOf: import("typebox").TString;
                            }>]>;
                        }>>;
                        nextCursor: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    }>>;
                }>;
            };
            detail: {
                operationId: string;
                'x-action': string;
                'x-exposure': string;
                security: {
                    bearerAuth: never[];
                }[];
                'x-rate-limit'?: Readonly<{
                    family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
                    units: 1 | 'commands';
                }>;
            };
        };
    };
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
} & {
    v1: {
        subjects: {
            ":id": {
                "source-statistics": {
                    get: {
                        body: unknown;
                        params: {
                            id: string;
                        };
                        query: unknown;
                        headers: unknown;
                        response: {
                            200: {
                                source: "bangumi" | "vndb";
                                observation?: {
                                    kind: "unversioned";
                                    digest: string;
                                };
                                sourceAlias?: string;
                                sourceRecordId: string;
                                figures?: {
                                    schemaVersion: 1;
                                    distribution?: {
                                        unit: "ratings";
                                        completeness: "complete" | "partial";
                                        bins: {
                                            score: number;
                                            count: number;
                                        }[];
                                    };
                                    rank?: {
                                        unit: "subjects";
                                        position: number;
                                        population?: number;
                                    };
                                };
                                scale: {
                                    min: number;
                                    max: number;
                                };
                                mean: number;
                                count: number;
                                asOf: string;
                                licence: string;
                                attribution: string;
                            }[];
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
        subjects: {
            ":id": {
                "source-statistics": {
                    ":source": {
                        put: {
                            body: {
                                expectedObservation?: string | null;
                                sourceAlias?: string;
                                sourceRecordId: string;
                                figures?: {
                                    schemaVersion: 1;
                                    distribution?: {
                                        unit: "ratings";
                                        completeness: "complete" | "partial";
                                        bins: {
                                            score: number;
                                            count: number;
                                        }[];
                                    };
                                    rank?: {
                                        unit: "subjects";
                                        position: number;
                                        population?: number;
                                    };
                                };
                                scale: {
                                    min: number;
                                    max: number;
                                };
                                mean: number;
                                count: number;
                                asOf: string;
                                licence: string;
                                attribution: string;
                            };
                            params: {
                                id: string;
                                source: "bangumi" | "vndb";
                            };
                            query: unknown;
                            headers: {
                                "idempotency-key": string;
                            };
                            response: {
                                200: {
                                    source: "bangumi" | "vndb";
                                    observation?: {
                                        kind: "unversioned";
                                        digest: string;
                                    };
                                    sourceAlias?: string;
                                    sourceRecordId: string;
                                    figures?: {
                                        schemaVersion: 1;
                                        distribution?: {
                                            unit: "ratings";
                                            completeness: "complete" | "partial";
                                            bins: {
                                                score: number;
                                                count: number;
                                            }[];
                                        };
                                        rank?: {
                                            unit: "subjects";
                                            position: number;
                                            population?: number;
                                        };
                                    };
                                    scale: {
                                        min: number;
                                        max: number;
                                    };
                                    mean: number;
                                    count: number;
                                    asOf: string;
                                    licence: string;
                                    attribution: string;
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
        subjects: {
            ":id": {
                "source-statistics": {
                    ":source": {
                        $clear: {
                            post: {
                                body: {
                                    expectedObservation?: string | null;
                                    sourceAlias?: string;
                                    sourceRecordId: string;
                                    count: 0;
                                    asOf: string;
                                };
                                params: {
                                    id: string;
                                    source: "bangumi" | "vndb";
                                };
                                query: unknown;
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
}, "get", "/v1/subjects/:id/source-statistics/:source/observations", import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
    params: import("typebox").TObject<{
        id: import("typebox").TString;
        source: import("typebox").TUnion<[import("typebox").TLiteral<"vndb">, import("typebox").TLiteral<"bangumi">]>;
    }>;
    query: import("typebox").TObject<{
        digest: import("typebox").TOptional<import("typebox").TString>;
        cursor: import("typebox").TOptional<import("typebox").TString>;
        history: import("typebox").TOptional<import("typebox").TLiteral<"true">>;
    }>;
    response: {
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
        200: import("typebox").TObject<{
            source: import("typebox").TUnion<[import("typebox").TLiteral<"vndb">, import("typebox").TLiteral<"bangumi">]>;
            head: import("typebox").TObject<{
                digest: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                state: import("typebox").TUnion<[import("typebox").TLiteral<"empty">, import("typebox").TLiteral<"published">, import("typebox").TLiteral<"cleared">]>;
                observation: import("typebox").TUnion<[import("typebox").TObject<{
                    digest: import("typebox").TString;
                    payloadVersion: import("typebox").TLiteral<1>;
                    sourceAlias: import("typebox").TString;
                    sourceRecordId: import("typebox").TString;
                    asOf: import("typebox").TString;
                    nativeOrder: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    legacy: import("typebox").TBoolean;
                    provenance: import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"unversioned">;
                        digest: import("typebox").TString;
                    }>;
                    payload: import("typebox").TUnion<[import("typebox").TObject<{
                        sourceAlias: import("typebox").TString;
                        sourceRecordId: import("typebox").TString;
                        scale: import("typebox").TObject<{
                            min: import("typebox").TInteger;
                            max: import("typebox").TInteger;
                        }>;
                        mean: import("typebox").TNumber;
                        figures: import("typebox").TOptional<import("typebox").TObject<{
                            schemaVersion: import("typebox").TLiteral<1>;
                            distribution: import("typebox").TOptional<import("typebox").TObject<{
                                unit: import("typebox").TLiteral<"ratings">;
                                completeness: import("typebox").TUnion<[import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">]>;
                                bins: import("typebox").TArray<import("typebox").TObject<{
                                    score: import("typebox").TInteger;
                                    count: import("typebox").TInteger;
                                }>>;
                            }>>;
                            rank: import("typebox").TOptional<import("typebox").TObject<{
                                unit: import("typebox").TLiteral<"subjects">;
                                position: import("typebox").TInteger;
                                population: import("typebox").TOptional<import("typebox").TInteger>;
                            }>>;
                        }>>;
                        count: import("typebox").TInteger;
                        asOf: import("typebox").TString;
                        licence: import("typebox").TString;
                        attribution: import("typebox").TString;
                    }>, import("typebox").TObject<{
                        sourceAlias: import("typebox").TString;
                        sourceRecordId: import("typebox").TString;
                        count: import("typebox").TLiteral<0>;
                        asOf: import("typebox").TString;
                    }>]>;
                }>, import("typebox").TNull]>;
            }>;
            resolution: import("typebox").TObject<{
                put: import("typebox").TObject<{
                    expectedObservation: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                }>;
                clear: import("typebox").TObject<{
                    expectedObservation: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                }>;
            }>;
            selectedObservation: import("typebox").TOptional<import("typebox").TObject<{
                digest: import("typebox").TString;
                payloadVersion: import("typebox").TLiteral<1>;
                sourceAlias: import("typebox").TString;
                sourceRecordId: import("typebox").TString;
                asOf: import("typebox").TString;
                nativeOrder: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                legacy: import("typebox").TBoolean;
                provenance: import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"unversioned">;
                    digest: import("typebox").TString;
                }>;
                payload: import("typebox").TUnion<[import("typebox").TObject<{
                    sourceAlias: import("typebox").TString;
                    sourceRecordId: import("typebox").TString;
                    scale: import("typebox").TObject<{
                        min: import("typebox").TInteger;
                        max: import("typebox").TInteger;
                    }>;
                    mean: import("typebox").TNumber;
                    figures: import("typebox").TOptional<import("typebox").TObject<{
                        schemaVersion: import("typebox").TLiteral<1>;
                        distribution: import("typebox").TOptional<import("typebox").TObject<{
                            unit: import("typebox").TLiteral<"ratings">;
                            completeness: import("typebox").TUnion<[import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">]>;
                            bins: import("typebox").TArray<import("typebox").TObject<{
                                score: import("typebox").TInteger;
                                count: import("typebox").TInteger;
                            }>>;
                        }>>;
                        rank: import("typebox").TOptional<import("typebox").TObject<{
                            unit: import("typebox").TLiteral<"subjects">;
                            position: import("typebox").TInteger;
                            population: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                    }>>;
                    count: import("typebox").TInteger;
                    asOf: import("typebox").TString;
                    licence: import("typebox").TString;
                    attribution: import("typebox").TString;
                }>, import("typebox").TObject<{
                    sourceAlias: import("typebox").TString;
                    sourceRecordId: import("typebox").TString;
                    count: import("typebox").TLiteral<0>;
                    asOf: import("typebox").TString;
                }>]>;
            }>>;
            history: import("typebox").TOptional<import("typebox").TObject<{
                items: import("typebox").TArray<import("typebox").TObject<{
                    digest: import("typebox").TString;
                    payloadVersion: import("typebox").TLiteral<1>;
                    sourceAlias: import("typebox").TString;
                    sourceRecordId: import("typebox").TString;
                    asOf: import("typebox").TString;
                    nativeOrder: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    legacy: import("typebox").TBoolean;
                    provenance: import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"unversioned">;
                        digest: import("typebox").TString;
                    }>;
                    payload: import("typebox").TUnion<[import("typebox").TObject<{
                        sourceAlias: import("typebox").TString;
                        sourceRecordId: import("typebox").TString;
                        scale: import("typebox").TObject<{
                            min: import("typebox").TInteger;
                            max: import("typebox").TInteger;
                        }>;
                        mean: import("typebox").TNumber;
                        figures: import("typebox").TOptional<import("typebox").TObject<{
                            schemaVersion: import("typebox").TLiteral<1>;
                            distribution: import("typebox").TOptional<import("typebox").TObject<{
                                unit: import("typebox").TLiteral<"ratings">;
                                completeness: import("typebox").TUnion<[import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">]>;
                                bins: import("typebox").TArray<import("typebox").TObject<{
                                    score: import("typebox").TInteger;
                                    count: import("typebox").TInteger;
                                }>>;
                            }>>;
                            rank: import("typebox").TOptional<import("typebox").TObject<{
                                unit: import("typebox").TLiteral<"subjects">;
                                position: import("typebox").TInteger;
                                population: import("typebox").TOptional<import("typebox").TInteger>;
                            }>>;
                        }>>;
                        count: import("typebox").TInteger;
                        asOf: import("typebox").TString;
                        licence: import("typebox").TString;
                        attribution: import("typebox").TString;
                    }>, import("typebox").TObject<{
                        sourceAlias: import("typebox").TString;
                        sourceRecordId: import("typebox").TString;
                        count: import("typebox").TLiteral<0>;
                        asOf: import("typebox").TString;
                    }>]>;
                }>>;
                nextCursor: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            }>>;
        }>;
    };
    detail: {
        operationId: string;
        'x-action': string;
        'x-exposure': string;
        security: {
            bearerAuth: never[];
        }[];
        'x-rate-limit'?: Readonly<{
            family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
            units: 1 | 'commands';
        }>;
    };
}, {}, "/v1/subjects/:id/source-statistics/:source/observations">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>, {}, ({ actor, params, query, authorize, admission, job }: {
    server: import("elysia").Server | null;
    redirect: import("elysia").redirect;
    set: {
        headers: import("elysia").HTTPHeaders;
        status?: number | keyof import("elysia").StatusMap;
        cookie?: Record<string, import("elysia").BaseCookie>;
        redirect?: never;
    };
    status: import("elysia").SelectiveStatus<{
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
        200: {
            source: "bangumi" | "vndb";
            head: {
                digest: string | null;
                state: "cleared" | "empty" | "published";
                observation: {
                    digest: string;
                    payloadVersion: 1;
                    sourceAlias: string;
                    sourceRecordId: string;
                    asOf: string;
                    nativeOrder: string | null;
                    legacy: boolean;
                    provenance: {
                        kind: "unversioned";
                        digest: string;
                    };
                    payload: {
                        sourceAlias: string;
                        sourceRecordId: string;
                        scale: {
                            min: number;
                            max: number;
                        };
                        mean: number;
                        figures?: {
                            schemaVersion: 1;
                            distribution?: {
                                unit: "ratings";
                                completeness: "complete" | "partial";
                                bins: {
                                    score: number;
                                    count: number;
                                }[];
                            };
                            rank?: {
                                unit: "subjects";
                                position: number;
                                population?: number;
                            };
                        };
                        count: number;
                        asOf: string;
                        licence: string;
                        attribution: string;
                    } | {
                        sourceAlias: string;
                        sourceRecordId: string;
                        count: 0;
                        asOf: string;
                    };
                } | null;
            };
            resolution: {
                put: {
                    expectedObservation: string | null;
                };
                clear: {
                    expectedObservation: string | null;
                };
            };
            selectedObservation?: {
                digest: string;
                payloadVersion: 1;
                sourceAlias: string;
                sourceRecordId: string;
                asOf: string;
                nativeOrder: string | null;
                legacy: boolean;
                provenance: {
                    kind: "unversioned";
                    digest: string;
                };
                payload: {
                    sourceAlias: string;
                    sourceRecordId: string;
                    scale: {
                        min: number;
                        max: number;
                    };
                    mean: number;
                    figures?: {
                        schemaVersion: 1;
                        distribution?: {
                            unit: "ratings";
                            completeness: "complete" | "partial";
                            bins: {
                                score: number;
                                count: number;
                            }[];
                        };
                        rank?: {
                            unit: "subjects";
                            position: number;
                            population?: number;
                        };
                    };
                    count: number;
                    asOf: string;
                    licence: string;
                    attribution: string;
                } | {
                    sourceAlias: string;
                    sourceRecordId: string;
                    count: 0;
                    asOf: string;
                };
            };
            history?: {
                items: {
                    digest: string;
                    payloadVersion: 1;
                    sourceAlias: string;
                    sourceRecordId: string;
                    asOf: string;
                    nativeOrder: string | null;
                    legacy: boolean;
                    provenance: {
                        kind: "unversioned";
                        digest: string;
                    };
                    payload: {
                        sourceAlias: string;
                        sourceRecordId: string;
                        scale: {
                            min: number;
                            max: number;
                        };
                        mean: number;
                        figures?: {
                            schemaVersion: 1;
                            distribution?: {
                                unit: "ratings";
                                completeness: "complete" | "partial";
                                bins: {
                                    score: number;
                                    count: number;
                                }[];
                            };
                            rank?: {
                                unit: "subjects";
                                position: number;
                                population?: number;
                            };
                        };
                        count: number;
                        asOf: string;
                        licence: string;
                        attribution: string;
                    } | {
                        sourceAlias: string;
                        sourceRecordId: string;
                        count: 0;
                        asOf: string;
                    };
                }[];
                nextCursor: string | null;
            };
        };
    }>;
    problem: import("elysia").SelectiveProblem<{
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
        200: {
            source: "bangumi" | "vndb";
            head: {
                digest: string | null;
                state: "cleared" | "empty" | "published";
                observation: {
                    digest: string;
                    payloadVersion: 1;
                    sourceAlias: string;
                    sourceRecordId: string;
                    asOf: string;
                    nativeOrder: string | null;
                    legacy: boolean;
                    provenance: {
                        kind: "unversioned";
                        digest: string;
                    };
                    payload: {
                        sourceAlias: string;
                        sourceRecordId: string;
                        scale: {
                            min: number;
                            max: number;
                        };
                        mean: number;
                        figures?: {
                            schemaVersion: 1;
                            distribution?: {
                                unit: "ratings";
                                completeness: "complete" | "partial";
                                bins: {
                                    score: number;
                                    count: number;
                                }[];
                            };
                            rank?: {
                                unit: "subjects";
                                position: number;
                                population?: number;
                            };
                        };
                        count: number;
                        asOf: string;
                        licence: string;
                        attribution: string;
                    } | {
                        sourceAlias: string;
                        sourceRecordId: string;
                        count: 0;
                        asOf: string;
                    };
                } | null;
            };
            resolution: {
                put: {
                    expectedObservation: string | null;
                };
                clear: {
                    expectedObservation: string | null;
                };
            };
            selectedObservation?: {
                digest: string;
                payloadVersion: 1;
                sourceAlias: string;
                sourceRecordId: string;
                asOf: string;
                nativeOrder: string | null;
                legacy: boolean;
                provenance: {
                    kind: "unversioned";
                    digest: string;
                };
                payload: {
                    sourceAlias: string;
                    sourceRecordId: string;
                    scale: {
                        min: number;
                        max: number;
                    };
                    mean: number;
                    figures?: {
                        schemaVersion: 1;
                        distribution?: {
                            unit: "ratings";
                            completeness: "complete" | "partial";
                            bins: {
                                score: number;
                                count: number;
                            }[];
                        };
                        rank?: {
                            unit: "subjects";
                            position: number;
                            population?: number;
                        };
                    };
                    count: number;
                    asOf: string;
                    licence: string;
                    attribution: string;
                } | {
                    sourceAlias: string;
                    sourceRecordId: string;
                    count: 0;
                    asOf: string;
                };
            };
            history?: {
                items: {
                    digest: string;
                    payloadVersion: 1;
                    sourceAlias: string;
                    sourceRecordId: string;
                    asOf: string;
                    nativeOrder: string | null;
                    legacy: boolean;
                    provenance: {
                        kind: "unversioned";
                        digest: string;
                    };
                    payload: {
                        sourceAlias: string;
                        sourceRecordId: string;
                        scale: {
                            min: number;
                            max: number;
                        };
                        mean: number;
                        figures?: {
                            schemaVersion: 1;
                            distribution?: {
                                unit: "ratings";
                                completeness: "complete" | "partial";
                                bins: {
                                    score: number;
                                    count: number;
                                }[];
                            };
                            rank?: {
                                unit: "subjects";
                                position: number;
                                population?: number;
                            };
                        };
                        count: number;
                        asOf: string;
                        licence: string;
                        attribution: string;
                    } | {
                        sourceAlias: string;
                        sourceRecordId: string;
                        count: 0;
                        asOf: string;
                    };
                }[];
                nextCursor: string | null;
            };
        };
    }>;
    defer: (fn: import("elysia/types").AfterResponseHandler<NoInfer<import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
        params: import("typebox").TObject<{
            id: import("typebox").TString;
            source: import("typebox").TUnion<[import("typebox").TLiteral<"vndb">, import("typebox").TLiteral<"bangumi">]>;
        }>;
        query: import("typebox").TObject<{
            digest: import("typebox").TOptional<import("typebox").TString>;
            cursor: import("typebox").TOptional<import("typebox").TString>;
            history: import("typebox").TOptional<import("typebox").TLiteral<"true">>;
        }>;
        response: {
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
            200: import("typebox").TObject<{
                source: import("typebox").TUnion<[import("typebox").TLiteral<"vndb">, import("typebox").TLiteral<"bangumi">]>;
                head: import("typebox").TObject<{
                    digest: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    state: import("typebox").TUnion<[import("typebox").TLiteral<"empty">, import("typebox").TLiteral<"published">, import("typebox").TLiteral<"cleared">]>;
                    observation: import("typebox").TUnion<[import("typebox").TObject<{
                        digest: import("typebox").TString;
                        payloadVersion: import("typebox").TLiteral<1>;
                        sourceAlias: import("typebox").TString;
                        sourceRecordId: import("typebox").TString;
                        asOf: import("typebox").TString;
                        nativeOrder: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                        legacy: import("typebox").TBoolean;
                        provenance: import("typebox").TObject<{
                            kind: import("typebox").TLiteral<"unversioned">;
                            digest: import("typebox").TString;
                        }>;
                        payload: import("typebox").TUnion<[import("typebox").TObject<{
                            sourceAlias: import("typebox").TString;
                            sourceRecordId: import("typebox").TString;
                            scale: import("typebox").TObject<{
                                min: import("typebox").TInteger;
                                max: import("typebox").TInteger;
                            }>;
                            mean: import("typebox").TNumber;
                            figures: import("typebox").TOptional<import("typebox").TObject<{
                                schemaVersion: import("typebox").TLiteral<1>;
                                distribution: import("typebox").TOptional<import("typebox").TObject<{
                                    unit: import("typebox").TLiteral<"ratings">;
                                    completeness: import("typebox").TUnion<[import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">]>;
                                    bins: import("typebox").TArray<import("typebox").TObject<{
                                        score: import("typebox").TInteger;
                                        count: import("typebox").TInteger;
                                    }>>;
                                }>>;
                                rank: import("typebox").TOptional<import("typebox").TObject<{
                                    unit: import("typebox").TLiteral<"subjects">;
                                    position: import("typebox").TInteger;
                                    population: import("typebox").TOptional<import("typebox").TInteger>;
                                }>>;
                            }>>;
                            count: import("typebox").TInteger;
                            asOf: import("typebox").TString;
                            licence: import("typebox").TString;
                            attribution: import("typebox").TString;
                        }>, import("typebox").TObject<{
                            sourceAlias: import("typebox").TString;
                            sourceRecordId: import("typebox").TString;
                            count: import("typebox").TLiteral<0>;
                            asOf: import("typebox").TString;
                        }>]>;
                    }>, import("typebox").TNull]>;
                }>;
                resolution: import("typebox").TObject<{
                    put: import("typebox").TObject<{
                        expectedObservation: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    }>;
                    clear: import("typebox").TObject<{
                        expectedObservation: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    }>;
                }>;
                selectedObservation: import("typebox").TOptional<import("typebox").TObject<{
                    digest: import("typebox").TString;
                    payloadVersion: import("typebox").TLiteral<1>;
                    sourceAlias: import("typebox").TString;
                    sourceRecordId: import("typebox").TString;
                    asOf: import("typebox").TString;
                    nativeOrder: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    legacy: import("typebox").TBoolean;
                    provenance: import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"unversioned">;
                        digest: import("typebox").TString;
                    }>;
                    payload: import("typebox").TUnion<[import("typebox").TObject<{
                        sourceAlias: import("typebox").TString;
                        sourceRecordId: import("typebox").TString;
                        scale: import("typebox").TObject<{
                            min: import("typebox").TInteger;
                            max: import("typebox").TInteger;
                        }>;
                        mean: import("typebox").TNumber;
                        figures: import("typebox").TOptional<import("typebox").TObject<{
                            schemaVersion: import("typebox").TLiteral<1>;
                            distribution: import("typebox").TOptional<import("typebox").TObject<{
                                unit: import("typebox").TLiteral<"ratings">;
                                completeness: import("typebox").TUnion<[import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">]>;
                                bins: import("typebox").TArray<import("typebox").TObject<{
                                    score: import("typebox").TInteger;
                                    count: import("typebox").TInteger;
                                }>>;
                            }>>;
                            rank: import("typebox").TOptional<import("typebox").TObject<{
                                unit: import("typebox").TLiteral<"subjects">;
                                position: import("typebox").TInteger;
                                population: import("typebox").TOptional<import("typebox").TInteger>;
                            }>>;
                        }>>;
                        count: import("typebox").TInteger;
                        asOf: import("typebox").TString;
                        licence: import("typebox").TString;
                        attribution: import("typebox").TString;
                    }>, import("typebox").TObject<{
                        sourceAlias: import("typebox").TString;
                        sourceRecordId: import("typebox").TString;
                        count: import("typebox").TLiteral<0>;
                        asOf: import("typebox").TString;
                    }>]>;
                }>>;
                history: import("typebox").TOptional<import("typebox").TObject<{
                    items: import("typebox").TArray<import("typebox").TObject<{
                        digest: import("typebox").TString;
                        payloadVersion: import("typebox").TLiteral<1>;
                        sourceAlias: import("typebox").TString;
                        sourceRecordId: import("typebox").TString;
                        asOf: import("typebox").TString;
                        nativeOrder: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                        legacy: import("typebox").TBoolean;
                        provenance: import("typebox").TObject<{
                            kind: import("typebox").TLiteral<"unversioned">;
                            digest: import("typebox").TString;
                        }>;
                        payload: import("typebox").TUnion<[import("typebox").TObject<{
                            sourceAlias: import("typebox").TString;
                            sourceRecordId: import("typebox").TString;
                            scale: import("typebox").TObject<{
                                min: import("typebox").TInteger;
                                max: import("typebox").TInteger;
                            }>;
                            mean: import("typebox").TNumber;
                            figures: import("typebox").TOptional<import("typebox").TObject<{
                                schemaVersion: import("typebox").TLiteral<1>;
                                distribution: import("typebox").TOptional<import("typebox").TObject<{
                                    unit: import("typebox").TLiteral<"ratings">;
                                    completeness: import("typebox").TUnion<[import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">]>;
                                    bins: import("typebox").TArray<import("typebox").TObject<{
                                        score: import("typebox").TInteger;
                                        count: import("typebox").TInteger;
                                    }>>;
                                }>>;
                                rank: import("typebox").TOptional<import("typebox").TObject<{
                                    unit: import("typebox").TLiteral<"subjects">;
                                    position: import("typebox").TInteger;
                                    population: import("typebox").TOptional<import("typebox").TInteger>;
                                }>>;
                            }>>;
                            count: import("typebox").TInteger;
                            asOf: import("typebox").TString;
                            licence: import("typebox").TString;
                            attribution: import("typebox").TString;
                        }>, import("typebox").TObject<{
                            sourceAlias: import("typebox").TString;
                            sourceRecordId: import("typebox").TString;
                            count: import("typebox").TLiteral<0>;
                            asOf: import("typebox").TString;
                        }>]>;
                    }>>;
                    nextCursor: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                }>>;
            }>;
        };
        detail: {
            operationId: string;
            'x-action': string;
            'x-exposure': string;
            security: {
                bearerAuth: never[];
            }[];
            'x-rate-limit'?: Readonly<{
                family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
                units: 1 | 'commands';
            }>;
        };
    }, {}, "/v1/subjects/:id/source-statistics/:source/observations">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>>, NoInfer<import("elysia").DefaultSingleton & {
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
        digest?: string;
        cursor?: string;
        history?: "true";
    };
    params: {
        id: string;
        source: "bangumi" | "vndb";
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
}) => Promise<{
    source: "bangumi" | "vndb";
    head: {
        digest: string | null;
        state: "cleared" | "empty" | "published";
        observation: {
            digest: string;
            payloadVersion: 1;
            sourceAlias: string;
            sourceRecordId: string;
            asOf: string;
            nativeOrder: string | null;
            legacy: boolean;
            provenance: {
                kind: "unversioned";
                digest: string;
            };
            payload: {
                sourceAlias: string;
                sourceRecordId: string;
                scale: {
                    min: number;
                    max: number;
                };
                mean: number;
                figures?: {
                    schemaVersion: 1;
                    distribution?: {
                        unit: "ratings";
                        completeness: "complete" | "partial";
                        bins: {
                            score: number;
                            count: number;
                        }[];
                    };
                    rank?: {
                        unit: "subjects";
                        position: number;
                        population?: number;
                    };
                };
                count: number;
                asOf: string;
                licence: string;
                attribution: string;
            } | {
                sourceAlias: string;
                sourceRecordId: string;
                count: 0;
                asOf: string;
            };
        } | null;
    };
    resolution: {
        put: {
            expectedObservation: string | null;
        };
        clear: {
            expectedObservation: string | null;
        };
    };
    selectedObservation?: {
        digest: string;
        payloadVersion: 1;
        sourceAlias: string;
        sourceRecordId: string;
        asOf: string;
        nativeOrder: string | null;
        legacy: boolean;
        provenance: {
            kind: "unversioned";
            digest: string;
        };
        payload: {
            sourceAlias: string;
            sourceRecordId: string;
            scale: {
                min: number;
                max: number;
            };
            mean: number;
            figures?: {
                schemaVersion: 1;
                distribution?: {
                    unit: "ratings";
                    completeness: "complete" | "partial";
                    bins: {
                        score: number;
                        count: number;
                    }[];
                };
                rank?: {
                    unit: "subjects";
                    position: number;
                    population?: number;
                };
            };
            count: number;
            asOf: string;
            licence: string;
            attribution: string;
        } | {
            sourceAlias: string;
            sourceRecordId: string;
            count: 0;
            asOf: string;
        };
    };
    history?: {
        items: {
            digest: string;
            payloadVersion: 1;
            sourceAlias: string;
            sourceRecordId: string;
            asOf: string;
            nativeOrder: string | null;
            legacy: boolean;
            provenance: {
                kind: "unversioned";
                digest: string;
            };
            payload: {
                sourceAlias: string;
                sourceRecordId: string;
                scale: {
                    min: number;
                    max: number;
                };
                mean: number;
                figures?: {
                    schemaVersion: 1;
                    distribution?: {
                        unit: "ratings";
                        completeness: "complete" | "partial";
                        bins: {
                            score: number;
                            count: number;
                        }[];
                    };
                    rank?: {
                        unit: "subjects";
                        position: number;
                        population?: number;
                    };
                };
                count: number;
                asOf: string;
                licence: string;
                attribution: string;
            } | {
                sourceAlias: string;
                sourceRecordId: string;
                count: 0;
                asOf: string;
            };
        }[];
        nextCursor: string | null;
    };
}>, {
    params: import("typebox").TObject<{
        id: import("typebox").TString;
        source: import("typebox").TUnion<[import("typebox").TLiteral<"vndb">, import("typebox").TLiteral<"bangumi">]>;
    }>;
    query: import("typebox").TObject<{
        digest: import("typebox").TOptional<import("typebox").TString>;
        cursor: import("typebox").TOptional<import("typebox").TString>;
        history: import("typebox").TOptional<import("typebox").TLiteral<"true">>;
    }>;
    response: {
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
        200: import("typebox").TObject<{
            source: import("typebox").TUnion<[import("typebox").TLiteral<"vndb">, import("typebox").TLiteral<"bangumi">]>;
            head: import("typebox").TObject<{
                digest: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                state: import("typebox").TUnion<[import("typebox").TLiteral<"empty">, import("typebox").TLiteral<"published">, import("typebox").TLiteral<"cleared">]>;
                observation: import("typebox").TUnion<[import("typebox").TObject<{
                    digest: import("typebox").TString;
                    payloadVersion: import("typebox").TLiteral<1>;
                    sourceAlias: import("typebox").TString;
                    sourceRecordId: import("typebox").TString;
                    asOf: import("typebox").TString;
                    nativeOrder: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    legacy: import("typebox").TBoolean;
                    provenance: import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"unversioned">;
                        digest: import("typebox").TString;
                    }>;
                    payload: import("typebox").TUnion<[import("typebox").TObject<{
                        sourceAlias: import("typebox").TString;
                        sourceRecordId: import("typebox").TString;
                        scale: import("typebox").TObject<{
                            min: import("typebox").TInteger;
                            max: import("typebox").TInteger;
                        }>;
                        mean: import("typebox").TNumber;
                        figures: import("typebox").TOptional<import("typebox").TObject<{
                            schemaVersion: import("typebox").TLiteral<1>;
                            distribution: import("typebox").TOptional<import("typebox").TObject<{
                                unit: import("typebox").TLiteral<"ratings">;
                                completeness: import("typebox").TUnion<[import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">]>;
                                bins: import("typebox").TArray<import("typebox").TObject<{
                                    score: import("typebox").TInteger;
                                    count: import("typebox").TInteger;
                                }>>;
                            }>>;
                            rank: import("typebox").TOptional<import("typebox").TObject<{
                                unit: import("typebox").TLiteral<"subjects">;
                                position: import("typebox").TInteger;
                                population: import("typebox").TOptional<import("typebox").TInteger>;
                            }>>;
                        }>>;
                        count: import("typebox").TInteger;
                        asOf: import("typebox").TString;
                        licence: import("typebox").TString;
                        attribution: import("typebox").TString;
                    }>, import("typebox").TObject<{
                        sourceAlias: import("typebox").TString;
                        sourceRecordId: import("typebox").TString;
                        count: import("typebox").TLiteral<0>;
                        asOf: import("typebox").TString;
                    }>]>;
                }>, import("typebox").TNull]>;
            }>;
            resolution: import("typebox").TObject<{
                put: import("typebox").TObject<{
                    expectedObservation: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                }>;
                clear: import("typebox").TObject<{
                    expectedObservation: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                }>;
            }>;
            selectedObservation: import("typebox").TOptional<import("typebox").TObject<{
                digest: import("typebox").TString;
                payloadVersion: import("typebox").TLiteral<1>;
                sourceAlias: import("typebox").TString;
                sourceRecordId: import("typebox").TString;
                asOf: import("typebox").TString;
                nativeOrder: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                legacy: import("typebox").TBoolean;
                provenance: import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"unversioned">;
                    digest: import("typebox").TString;
                }>;
                payload: import("typebox").TUnion<[import("typebox").TObject<{
                    sourceAlias: import("typebox").TString;
                    sourceRecordId: import("typebox").TString;
                    scale: import("typebox").TObject<{
                        min: import("typebox").TInteger;
                        max: import("typebox").TInteger;
                    }>;
                    mean: import("typebox").TNumber;
                    figures: import("typebox").TOptional<import("typebox").TObject<{
                        schemaVersion: import("typebox").TLiteral<1>;
                        distribution: import("typebox").TOptional<import("typebox").TObject<{
                            unit: import("typebox").TLiteral<"ratings">;
                            completeness: import("typebox").TUnion<[import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">]>;
                            bins: import("typebox").TArray<import("typebox").TObject<{
                                score: import("typebox").TInteger;
                                count: import("typebox").TInteger;
                            }>>;
                        }>>;
                        rank: import("typebox").TOptional<import("typebox").TObject<{
                            unit: import("typebox").TLiteral<"subjects">;
                            position: import("typebox").TInteger;
                            population: import("typebox").TOptional<import("typebox").TInteger>;
                        }>>;
                    }>>;
                    count: import("typebox").TInteger;
                    asOf: import("typebox").TString;
                    licence: import("typebox").TString;
                    attribution: import("typebox").TString;
                }>, import("typebox").TObject<{
                    sourceAlias: import("typebox").TString;
                    sourceRecordId: import("typebox").TString;
                    count: import("typebox").TLiteral<0>;
                    asOf: import("typebox").TString;
                }>]>;
            }>>;
            history: import("typebox").TOptional<import("typebox").TObject<{
                items: import("typebox").TArray<import("typebox").TObject<{
                    digest: import("typebox").TString;
                    payloadVersion: import("typebox").TLiteral<1>;
                    sourceAlias: import("typebox").TString;
                    sourceRecordId: import("typebox").TString;
                    asOf: import("typebox").TString;
                    nativeOrder: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    legacy: import("typebox").TBoolean;
                    provenance: import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"unversioned">;
                        digest: import("typebox").TString;
                    }>;
                    payload: import("typebox").TUnion<[import("typebox").TObject<{
                        sourceAlias: import("typebox").TString;
                        sourceRecordId: import("typebox").TString;
                        scale: import("typebox").TObject<{
                            min: import("typebox").TInteger;
                            max: import("typebox").TInteger;
                        }>;
                        mean: import("typebox").TNumber;
                        figures: import("typebox").TOptional<import("typebox").TObject<{
                            schemaVersion: import("typebox").TLiteral<1>;
                            distribution: import("typebox").TOptional<import("typebox").TObject<{
                                unit: import("typebox").TLiteral<"ratings">;
                                completeness: import("typebox").TUnion<[import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">]>;
                                bins: import("typebox").TArray<import("typebox").TObject<{
                                    score: import("typebox").TInteger;
                                    count: import("typebox").TInteger;
                                }>>;
                            }>>;
                            rank: import("typebox").TOptional<import("typebox").TObject<{
                                unit: import("typebox").TLiteral<"subjects">;
                                position: import("typebox").TInteger;
                                population: import("typebox").TOptional<import("typebox").TInteger>;
                            }>>;
                        }>>;
                        count: import("typebox").TInteger;
                        asOf: import("typebox").TString;
                        licence: import("typebox").TString;
                        attribution: import("typebox").TString;
                    }>, import("typebox").TObject<{
                        sourceAlias: import("typebox").TString;
                        sourceRecordId: import("typebox").TString;
                        count: import("typebox").TLiteral<0>;
                        asOf: import("typebox").TString;
                    }>]>;
                }>>;
                nextCursor: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            }>>;
        }>;
    };
    detail: {
        operationId: string;
        'x-action': string;
        'x-exposure': string;
        security: {
            bearerAuth: never[];
        }[];
        'x-rate-limit'?: Readonly<{
            family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
            units: 1 | 'commands';
        }>;
    };
}>;
export {};
