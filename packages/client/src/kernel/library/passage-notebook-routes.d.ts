import { type createApp } from '../http/route-metadata.ts';
import type { HostedReadingRouteDependencies } from './hosted-reading-routes.ts';
export declare function passageNotebookRoutes(app: ReturnType<typeof createApp>, dependencies: Pick<HostedReadingRouteDependencies, 'pool' | 'access' | 'clock' | 'content'>): import("elysia/types").AddRoute<"", "local", import("elysia").DefaultSingleton, {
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
        libraryPassageNotebook: {
            get: {
                body: unknown;
                params: {};
                query: unknown;
                headers: unknown;
                response: {
                    200: {
                        format: "https://rezics.com/formats/passage-notebook";
                        version: 1;
                        sourceAccountId: string;
                        rows: {
                            sourceBookmarkId: string;
                            name: string;
                            address: {
                                catalogueId: string;
                                publicationRevisionId: string;
                                occurrenceId: string;
                                bodyLanguage?: string;
                                targetRevisionId: string;
                                targetSha256: string;
                                targetPostId: string;
                                documentPosition: {
                                    blockId: string;
                                    offset: 0;
                                };
                            } | {
                                catalogueId: string;
                                publicationRevisionId: string;
                                occurrenceId: string;
                                bodyLanguage?: string;
                                targetRevisionId: string;
                                targetSha256: string;
                                targetDocumentId: string;
                                documentPosition: {
                                    blockId: string;
                                    offset: 0;
                                };
                            };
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
        libraryPassageNotebook: {
            preview: {
                post: {
                    body: {
                        notebook: {
                            format: "https://rezics.com/formats/passage-notebook";
                            version: 1;
                            sourceAccountId: string;
                            rows: {
                                sourceBookmarkId: string;
                                name: string;
                                address: {
                                    catalogueId: string;
                                    publicationRevisionId: string;
                                    occurrenceId: string;
                                    bodyLanguage?: string;
                                    targetRevisionId: string;
                                    targetSha256: string;
                                    targetPostId: string;
                                    documentPosition: {
                                        blockId: string;
                                        offset: 0;
                                    };
                                } | {
                                    catalogueId: string;
                                    publicationRevisionId: string;
                                    occurrenceId: string;
                                    bodyLanguage?: string;
                                    targetRevisionId: string;
                                    targetSha256: string;
                                    targetDocumentId: string;
                                    documentPosition: {
                                        blockId: string;
                                        offset: 0;
                                    };
                                };
                            }[];
                        };
                        ordinals: number[];
                    };
                    params: {};
                    query: unknown;
                    headers: unknown;
                    response: {
                        200: {
                            rows: {
                                ordinal: number;
                                status: "already_imported" | "full" | "ready" | "unavailable";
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
}, "post", "/v1/libraryPassageNotebook/restore", import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
    headers: import("typebox").TObject<{
        "idempotency-key": import("typebox").TString;
    }>;
    body: {
        '~standard': {
            version: 1;
            vendor: string;
            types: {
                input: {
                    notebook: {
                        format: "https://rezics.com/formats/passage-notebook";
                        version: 1;
                        sourceAccountId: string;
                        rows: {
                            sourceBookmarkId: string;
                            name: string;
                            address: {
                                catalogueId: string;
                                publicationRevisionId: string;
                                occurrenceId: string;
                                bodyLanguage?: string;
                                targetRevisionId: string;
                                targetSha256: string;
                                targetPostId: string;
                                documentPosition: {
                                    blockId: string;
                                    offset: 0;
                                };
                            } | {
                                catalogueId: string;
                                publicationRevisionId: string;
                                occurrenceId: string;
                                bodyLanguage?: string;
                                targetRevisionId: string;
                                targetSha256: string;
                                targetDocumentId: string;
                                documentPosition: {
                                    blockId: string;
                                    offset: 0;
                                };
                            };
                        }[];
                    };
                    ordinals: number[];
                };
                output: {
                    notebook: {
                        format: "https://rezics.com/formats/passage-notebook";
                        version: 1;
                        sourceAccountId: string;
                        rows: {
                            sourceBookmarkId: string;
                            name: string;
                            address: {
                                catalogueId: string;
                                publicationRevisionId: string;
                                occurrenceId: string;
                                bodyLanguage?: string;
                                targetRevisionId: string;
                                targetSha256: string;
                                targetPostId: string;
                                documentPosition: {
                                    blockId: string;
                                    offset: 0;
                                };
                            } | {
                                catalogueId: string;
                                publicationRevisionId: string;
                                occurrenceId: string;
                                bodyLanguage?: string;
                                targetRevisionId: string;
                                targetSha256: string;
                                targetDocumentId: string;
                                documentPosition: {
                                    blockId: string;
                                    offset: 0;
                                };
                            };
                        }[];
                    };
                    ordinals: number[];
                };
            } | undefined;
            validate(value: unknown): {
                value: {
                    notebook: {
                        format: "https://rezics.com/formats/passage-notebook";
                        version: 1;
                        sourceAccountId: string;
                        rows: {
                            sourceBookmarkId: string;
                            name: string;
                            address: {
                                catalogueId: string;
                                publicationRevisionId: string;
                                occurrenceId: string;
                                bodyLanguage?: string;
                                targetRevisionId: string;
                                targetSha256: string;
                                targetPostId: string;
                                documentPosition: {
                                    blockId: string;
                                    offset: 0;
                                };
                            } | {
                                catalogueId: string;
                                publicationRevisionId: string;
                                occurrenceId: string;
                                bodyLanguage?: string;
                                targetRevisionId: string;
                                targetSha256: string;
                                targetDocumentId: string;
                                documentPosition: {
                                    blockId: string;
                                    offset: 0;
                                };
                            };
                        }[];
                    };
                    ordinals: number[];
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
                    notebook: import("typebox").TObject<{
                        format: import("typebox").TLiteral<"https://rezics.com/formats/passage-notebook">;
                        version: import("typebox").TLiteral<1>;
                        sourceAccountId: import("typebox").TString;
                        rows: import("typebox").TArray<import("typebox").TObject<{
                            sourceBookmarkId: import("typebox").TString;
                            name: import("typebox").TString;
                            address: import("typebox").TUnion<[import("typebox").TObject<{
                                catalogueId: import("typebox").TString;
                                publicationRevisionId: import("typebox").TString;
                                occurrenceId: import("typebox").TString;
                                bodyLanguage: import("typebox").TOptional<import("typebox").TString>;
                                targetRevisionId: import("typebox").TString;
                                targetSha256: import("typebox").TString;
                            } & {
                                documentPosition: import("typebox").TObject<{
                                    blockId: import("typebox").TString;
                                    offset: import("typebox").TLiteral<0>;
                                }>;
                            } & {
                                targetPostId: import("typebox").TString;
                            }>, import("typebox").TObject<{
                                catalogueId: import("typebox").TString;
                                publicationRevisionId: import("typebox").TString;
                                occurrenceId: import("typebox").TString;
                                bodyLanguage: import("typebox").TOptional<import("typebox").TString>;
                                targetRevisionId: import("typebox").TString;
                                targetSha256: import("typebox").TString;
                            } & {
                                documentPosition: import("typebox").TObject<{
                                    blockId: import("typebox").TString;
                                    offset: import("typebox").TLiteral<0>;
                                }>;
                            } & {
                                targetDocumentId: import("typebox").TString;
                            }>]>;
                        }>>;
                    }>;
                    ordinals: import("typebox").TArray<import("typebox").TInteger>;
                }>;
                output: () => import("typebox").TObject<{
                    notebook: import("typebox").TObject<{
                        format: import("typebox").TLiteral<"https://rezics.com/formats/passage-notebook">;
                        version: import("typebox").TLiteral<1>;
                        sourceAccountId: import("typebox").TString;
                        rows: import("typebox").TArray<import("typebox").TObject<{
                            sourceBookmarkId: import("typebox").TString;
                            name: import("typebox").TString;
                            address: import("typebox").TUnion<[import("typebox").TObject<{
                                catalogueId: import("typebox").TString;
                                publicationRevisionId: import("typebox").TString;
                                occurrenceId: import("typebox").TString;
                                bodyLanguage: import("typebox").TOptional<import("typebox").TString>;
                                targetRevisionId: import("typebox").TString;
                                targetSha256: import("typebox").TString;
                            } & {
                                documentPosition: import("typebox").TObject<{
                                    blockId: import("typebox").TString;
                                    offset: import("typebox").TLiteral<0>;
                                }>;
                            } & {
                                targetPostId: import("typebox").TString;
                            }>, import("typebox").TObject<{
                                catalogueId: import("typebox").TString;
                                publicationRevisionId: import("typebox").TString;
                                occurrenceId: import("typebox").TString;
                                bodyLanguage: import("typebox").TOptional<import("typebox").TString>;
                                targetRevisionId: import("typebox").TString;
                                targetSha256: import("typebox").TString;
                            } & {
                                documentPosition: import("typebox").TObject<{
                                    blockId: import("typebox").TString;
                                    offset: import("typebox").TLiteral<0>;
                                }>;
                            } & {
                                targetDocumentId: import("typebox").TString;
                            }>]>;
                        }>>;
                    }>;
                    ordinals: import("typebox").TArray<import("typebox").TInteger>;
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
            rows: import("typebox").TArray<import("typebox").TObject<{
                ordinal: import("typebox").TInteger;
                status: import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TLiteral<"ready">, import("typebox").TLiteral<"already_imported">, import("typebox").TLiteral<"unavailable">, import("typebox").TLiteral<"full">]>, import("typebox").TLiteral<"restored">]>;
            }>>;
        }>;
        410: import("typebox").TObject<{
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
            effect_status: import("typebox").TLiteral<"applied">;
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
    };
    detail: {
        operationId: string;
        'x-exposure': string;
        'x-action': "progress_session:list" | "progress_session:update";
        'x-authority-anchor': string;
        'x-authority-resource-types': string[];
        security: {
            bearerAuth: never[];
        }[];
        'x-body-limit'?: number;
        'x-rate-limit'?: Readonly<{
            family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
            units: 1 | 'commands';
        }>;
    };
}, {}, "/v1/libraryPassageNotebook/restore">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>, {}, ({ actor, admission, body, headers, job, session, set }: {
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
            rows: {
                ordinal: number;
                status: "already_imported" | "full" | "ready" | "restored" | "unavailable";
            }[];
        };
        410: {
            type: unknown;
            title: unknown;
            status: number;
            code: unknown;
            retryable: unknown;
            request_id: string;
            detail: unknown;
            errors: unknown;
            effect_status: "applied";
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
            rows: {
                ordinal: number;
                status: "already_imported" | "full" | "ready" | "restored" | "unavailable";
            }[];
        };
        410: {
            type: unknown;
            title: unknown;
            status: number;
            code: unknown;
            retryable: unknown;
            request_id: string;
            detail: unknown;
            errors: unknown;
            effect_status: "applied";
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
    }>;
    defer: (fn: import("elysia/types").AfterResponseHandler<NoInfer<import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
        headers: import("typebox").TObject<{
            "idempotency-key": import("typebox").TString;
        }>;
        body: {
            '~standard': {
                version: 1;
                vendor: string;
                types: {
                    input: {
                        notebook: {
                            format: "https://rezics.com/formats/passage-notebook";
                            version: 1;
                            sourceAccountId: string;
                            rows: {
                                sourceBookmarkId: string;
                                name: string;
                                address: {
                                    catalogueId: string;
                                    publicationRevisionId: string;
                                    occurrenceId: string;
                                    bodyLanguage?: string;
                                    targetRevisionId: string;
                                    targetSha256: string;
                                    targetPostId: string;
                                    documentPosition: {
                                        blockId: string;
                                        offset: 0;
                                    };
                                } | {
                                    catalogueId: string;
                                    publicationRevisionId: string;
                                    occurrenceId: string;
                                    bodyLanguage?: string;
                                    targetRevisionId: string;
                                    targetSha256: string;
                                    targetDocumentId: string;
                                    documentPosition: {
                                        blockId: string;
                                        offset: 0;
                                    };
                                };
                            }[];
                        };
                        ordinals: number[];
                    };
                    output: {
                        notebook: {
                            format: "https://rezics.com/formats/passage-notebook";
                            version: 1;
                            sourceAccountId: string;
                            rows: {
                                sourceBookmarkId: string;
                                name: string;
                                address: {
                                    catalogueId: string;
                                    publicationRevisionId: string;
                                    occurrenceId: string;
                                    bodyLanguage?: string;
                                    targetRevisionId: string;
                                    targetSha256: string;
                                    targetPostId: string;
                                    documentPosition: {
                                        blockId: string;
                                        offset: 0;
                                    };
                                } | {
                                    catalogueId: string;
                                    publicationRevisionId: string;
                                    occurrenceId: string;
                                    bodyLanguage?: string;
                                    targetRevisionId: string;
                                    targetSha256: string;
                                    targetDocumentId: string;
                                    documentPosition: {
                                        blockId: string;
                                        offset: 0;
                                    };
                                };
                            }[];
                        };
                        ordinals: number[];
                    };
                } | undefined;
                validate(value: unknown): {
                    value: {
                        notebook: {
                            format: "https://rezics.com/formats/passage-notebook";
                            version: 1;
                            sourceAccountId: string;
                            rows: {
                                sourceBookmarkId: string;
                                name: string;
                                address: {
                                    catalogueId: string;
                                    publicationRevisionId: string;
                                    occurrenceId: string;
                                    bodyLanguage?: string;
                                    targetRevisionId: string;
                                    targetSha256: string;
                                    targetPostId: string;
                                    documentPosition: {
                                        blockId: string;
                                        offset: 0;
                                    };
                                } | {
                                    catalogueId: string;
                                    publicationRevisionId: string;
                                    occurrenceId: string;
                                    bodyLanguage?: string;
                                    targetRevisionId: string;
                                    targetSha256: string;
                                    targetDocumentId: string;
                                    documentPosition: {
                                        blockId: string;
                                        offset: 0;
                                    };
                                };
                            }[];
                        };
                        ordinals: number[];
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
                        notebook: import("typebox").TObject<{
                            format: import("typebox").TLiteral<"https://rezics.com/formats/passage-notebook">;
                            version: import("typebox").TLiteral<1>;
                            sourceAccountId: import("typebox").TString;
                            rows: import("typebox").TArray<import("typebox").TObject<{
                                sourceBookmarkId: import("typebox").TString;
                                name: import("typebox").TString;
                                address: import("typebox").TUnion<[import("typebox").TObject<{
                                    catalogueId: import("typebox").TString;
                                    publicationRevisionId: import("typebox").TString;
                                    occurrenceId: import("typebox").TString;
                                    bodyLanguage: import("typebox").TOptional<import("typebox").TString>;
                                    targetRevisionId: import("typebox").TString;
                                    targetSha256: import("typebox").TString;
                                } & {
                                    documentPosition: import("typebox").TObject<{
                                        blockId: import("typebox").TString;
                                        offset: import("typebox").TLiteral<0>;
                                    }>;
                                } & {
                                    targetPostId: import("typebox").TString;
                                }>, import("typebox").TObject<{
                                    catalogueId: import("typebox").TString;
                                    publicationRevisionId: import("typebox").TString;
                                    occurrenceId: import("typebox").TString;
                                    bodyLanguage: import("typebox").TOptional<import("typebox").TString>;
                                    targetRevisionId: import("typebox").TString;
                                    targetSha256: import("typebox").TString;
                                } & {
                                    documentPosition: import("typebox").TObject<{
                                        blockId: import("typebox").TString;
                                        offset: import("typebox").TLiteral<0>;
                                    }>;
                                } & {
                                    targetDocumentId: import("typebox").TString;
                                }>]>;
                            }>>;
                        }>;
                        ordinals: import("typebox").TArray<import("typebox").TInteger>;
                    }>;
                    output: () => import("typebox").TObject<{
                        notebook: import("typebox").TObject<{
                            format: import("typebox").TLiteral<"https://rezics.com/formats/passage-notebook">;
                            version: import("typebox").TLiteral<1>;
                            sourceAccountId: import("typebox").TString;
                            rows: import("typebox").TArray<import("typebox").TObject<{
                                sourceBookmarkId: import("typebox").TString;
                                name: import("typebox").TString;
                                address: import("typebox").TUnion<[import("typebox").TObject<{
                                    catalogueId: import("typebox").TString;
                                    publicationRevisionId: import("typebox").TString;
                                    occurrenceId: import("typebox").TString;
                                    bodyLanguage: import("typebox").TOptional<import("typebox").TString>;
                                    targetRevisionId: import("typebox").TString;
                                    targetSha256: import("typebox").TString;
                                } & {
                                    documentPosition: import("typebox").TObject<{
                                        blockId: import("typebox").TString;
                                        offset: import("typebox").TLiteral<0>;
                                    }>;
                                } & {
                                    targetPostId: import("typebox").TString;
                                }>, import("typebox").TObject<{
                                    catalogueId: import("typebox").TString;
                                    publicationRevisionId: import("typebox").TString;
                                    occurrenceId: import("typebox").TString;
                                    bodyLanguage: import("typebox").TOptional<import("typebox").TString>;
                                    targetRevisionId: import("typebox").TString;
                                    targetSha256: import("typebox").TString;
                                } & {
                                    documentPosition: import("typebox").TObject<{
                                        blockId: import("typebox").TString;
                                        offset: import("typebox").TLiteral<0>;
                                    }>;
                                } & {
                                    targetDocumentId: import("typebox").TString;
                                }>]>;
                            }>>;
                        }>;
                        ordinals: import("typebox").TArray<import("typebox").TInteger>;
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
                rows: import("typebox").TArray<import("typebox").TObject<{
                    ordinal: import("typebox").TInteger;
                    status: import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TLiteral<"ready">, import("typebox").TLiteral<"already_imported">, import("typebox").TLiteral<"unavailable">, import("typebox").TLiteral<"full">]>, import("typebox").TLiteral<"restored">]>;
                }>>;
            }>;
            410: import("typebox").TObject<{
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
                effect_status: import("typebox").TLiteral<"applied">;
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
        };
        detail: {
            operationId: string;
            'x-exposure': string;
            'x-action': "progress_session:list" | "progress_session:update";
            'x-authority-anchor': string;
            'x-authority-resource-types': string[];
            security: {
                bearerAuth: never[];
            }[];
            'x-body-limit'?: number;
            'x-rate-limit'?: Readonly<{
                family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
                units: 1 | 'commands';
            }>;
        };
    }, {}, "/v1/libraryPassageNotebook/restore">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>>, NoInfer<import("elysia").DefaultSingleton & {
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
    body: {
        notebook: {
            format: "https://rezics.com/formats/passage-notebook";
            version: 1;
            sourceAccountId: string;
            rows: {
                sourceBookmarkId: string;
                name: string;
                address: {
                    catalogueId: string;
                    publicationRevisionId: string;
                    occurrenceId: string;
                    bodyLanguage?: string;
                    targetRevisionId: string;
                    targetSha256: string;
                    targetPostId: string;
                    documentPosition: {
                        blockId: string;
                        offset: 0;
                    };
                } | {
                    catalogueId: string;
                    publicationRevisionId: string;
                    occurrenceId: string;
                    bodyLanguage?: string;
                    targetRevisionId: string;
                    targetSha256: string;
                    targetDocumentId: string;
                    documentPosition: {
                        blockId: string;
                        offset: 0;
                    };
                };
            }[];
        };
        ordinals: number[];
    };
    query: Record<string, string | undefined>;
    params: {};
    headers: {
        "idempotency-key": string;
    };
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
    rows: {
        ordinal: number;
        status: "already_imported" | "full" | "restored" | "unavailable";
    }[];
}>, {
    headers: import("typebox").TObject<{
        "idempotency-key": import("typebox").TString;
    }>;
    body: {
        '~standard': {
            version: 1;
            vendor: string;
            types: {
                input: {
                    notebook: {
                        format: "https://rezics.com/formats/passage-notebook";
                        version: 1;
                        sourceAccountId: string;
                        rows: {
                            sourceBookmarkId: string;
                            name: string;
                            address: {
                                catalogueId: string;
                                publicationRevisionId: string;
                                occurrenceId: string;
                                bodyLanguage?: string;
                                targetRevisionId: string;
                                targetSha256: string;
                                targetPostId: string;
                                documentPosition: {
                                    blockId: string;
                                    offset: 0;
                                };
                            } | {
                                catalogueId: string;
                                publicationRevisionId: string;
                                occurrenceId: string;
                                bodyLanguage?: string;
                                targetRevisionId: string;
                                targetSha256: string;
                                targetDocumentId: string;
                                documentPosition: {
                                    blockId: string;
                                    offset: 0;
                                };
                            };
                        }[];
                    };
                    ordinals: number[];
                };
                output: {
                    notebook: {
                        format: "https://rezics.com/formats/passage-notebook";
                        version: 1;
                        sourceAccountId: string;
                        rows: {
                            sourceBookmarkId: string;
                            name: string;
                            address: {
                                catalogueId: string;
                                publicationRevisionId: string;
                                occurrenceId: string;
                                bodyLanguage?: string;
                                targetRevisionId: string;
                                targetSha256: string;
                                targetPostId: string;
                                documentPosition: {
                                    blockId: string;
                                    offset: 0;
                                };
                            } | {
                                catalogueId: string;
                                publicationRevisionId: string;
                                occurrenceId: string;
                                bodyLanguage?: string;
                                targetRevisionId: string;
                                targetSha256: string;
                                targetDocumentId: string;
                                documentPosition: {
                                    blockId: string;
                                    offset: 0;
                                };
                            };
                        }[];
                    };
                    ordinals: number[];
                };
            } | undefined;
            validate(value: unknown): {
                value: {
                    notebook: {
                        format: "https://rezics.com/formats/passage-notebook";
                        version: 1;
                        sourceAccountId: string;
                        rows: {
                            sourceBookmarkId: string;
                            name: string;
                            address: {
                                catalogueId: string;
                                publicationRevisionId: string;
                                occurrenceId: string;
                                bodyLanguage?: string;
                                targetRevisionId: string;
                                targetSha256: string;
                                targetPostId: string;
                                documentPosition: {
                                    blockId: string;
                                    offset: 0;
                                };
                            } | {
                                catalogueId: string;
                                publicationRevisionId: string;
                                occurrenceId: string;
                                bodyLanguage?: string;
                                targetRevisionId: string;
                                targetSha256: string;
                                targetDocumentId: string;
                                documentPosition: {
                                    blockId: string;
                                    offset: 0;
                                };
                            };
                        }[];
                    };
                    ordinals: number[];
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
                    notebook: import("typebox").TObject<{
                        format: import("typebox").TLiteral<"https://rezics.com/formats/passage-notebook">;
                        version: import("typebox").TLiteral<1>;
                        sourceAccountId: import("typebox").TString;
                        rows: import("typebox").TArray<import("typebox").TObject<{
                            sourceBookmarkId: import("typebox").TString;
                            name: import("typebox").TString;
                            address: import("typebox").TUnion<[import("typebox").TObject<{
                                catalogueId: import("typebox").TString;
                                publicationRevisionId: import("typebox").TString;
                                occurrenceId: import("typebox").TString;
                                bodyLanguage: import("typebox").TOptional<import("typebox").TString>;
                                targetRevisionId: import("typebox").TString;
                                targetSha256: import("typebox").TString;
                            } & {
                                documentPosition: import("typebox").TObject<{
                                    blockId: import("typebox").TString;
                                    offset: import("typebox").TLiteral<0>;
                                }>;
                            } & {
                                targetPostId: import("typebox").TString;
                            }>, import("typebox").TObject<{
                                catalogueId: import("typebox").TString;
                                publicationRevisionId: import("typebox").TString;
                                occurrenceId: import("typebox").TString;
                                bodyLanguage: import("typebox").TOptional<import("typebox").TString>;
                                targetRevisionId: import("typebox").TString;
                                targetSha256: import("typebox").TString;
                            } & {
                                documentPosition: import("typebox").TObject<{
                                    blockId: import("typebox").TString;
                                    offset: import("typebox").TLiteral<0>;
                                }>;
                            } & {
                                targetDocumentId: import("typebox").TString;
                            }>]>;
                        }>>;
                    }>;
                    ordinals: import("typebox").TArray<import("typebox").TInteger>;
                }>;
                output: () => import("typebox").TObject<{
                    notebook: import("typebox").TObject<{
                        format: import("typebox").TLiteral<"https://rezics.com/formats/passage-notebook">;
                        version: import("typebox").TLiteral<1>;
                        sourceAccountId: import("typebox").TString;
                        rows: import("typebox").TArray<import("typebox").TObject<{
                            sourceBookmarkId: import("typebox").TString;
                            name: import("typebox").TString;
                            address: import("typebox").TUnion<[import("typebox").TObject<{
                                catalogueId: import("typebox").TString;
                                publicationRevisionId: import("typebox").TString;
                                occurrenceId: import("typebox").TString;
                                bodyLanguage: import("typebox").TOptional<import("typebox").TString>;
                                targetRevisionId: import("typebox").TString;
                                targetSha256: import("typebox").TString;
                            } & {
                                documentPosition: import("typebox").TObject<{
                                    blockId: import("typebox").TString;
                                    offset: import("typebox").TLiteral<0>;
                                }>;
                            } & {
                                targetPostId: import("typebox").TString;
                            }>, import("typebox").TObject<{
                                catalogueId: import("typebox").TString;
                                publicationRevisionId: import("typebox").TString;
                                occurrenceId: import("typebox").TString;
                                bodyLanguage: import("typebox").TOptional<import("typebox").TString>;
                                targetRevisionId: import("typebox").TString;
                                targetSha256: import("typebox").TString;
                            } & {
                                documentPosition: import("typebox").TObject<{
                                    blockId: import("typebox").TString;
                                    offset: import("typebox").TLiteral<0>;
                                }>;
                            } & {
                                targetDocumentId: import("typebox").TString;
                            }>]>;
                        }>>;
                    }>;
                    ordinals: import("typebox").TArray<import("typebox").TInteger>;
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
            rows: import("typebox").TArray<import("typebox").TObject<{
                ordinal: import("typebox").TInteger;
                status: import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TLiteral<"ready">, import("typebox").TLiteral<"already_imported">, import("typebox").TLiteral<"unavailable">, import("typebox").TLiteral<"full">]>, import("typebox").TLiteral<"restored">]>;
            }>>;
        }>;
        410: import("typebox").TObject<{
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
            effect_status: import("typebox").TLiteral<"applied">;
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
    };
    detail: {
        operationId: string;
        'x-exposure': string;
        'x-action': "progress_session:list" | "progress_session:update";
        'x-authority-anchor': string;
        'x-authority-resource-types': string[];
        security: {
            bearerAuth: never[];
        }[];
        'x-body-limit'?: number;
        'x-rate-limit'?: Readonly<{
            family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
            units: 1 | 'commands';
        }>;
    };
}>;
