import type { ShelfTitleSource } from './shelf-title-source.ts';
import type { TSchema } from 'typebox';
import { type createApp } from '../http/route-metadata.ts';
import type { Pool } from 'pg';
import { type KernelClock } from '../clock.ts';
import type { Access, AccountActor, Actor } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { type LoanHttpWorkOwner } from './loan-operation-bounds.ts';
import type { FollowingRealmProjection } from './following-realm-contract.ts';
import type { ShelfTypeDigest } from './shelf-type-keys.ts';
import { type ShelfReads } from './shelf-contract.ts';
export type { PersonalEntry, PersonalEntryAnnotationWrite, PersonalEntryFieldChange, PersonalEntryGuard, PersonalEntryObservation, PersonalEntryPrivacy, PersonalEntryPrivacyValue, PersonalEntrySourceAdmission, PersonalEntrySourceCorrection, PersonalEntryTimestamp, PersonalEntryTimestampInput, PersonalEntryTimestampValue, } from './entry-personal-model.ts';
type Dependencies = {
    routeKey: Uint8Array;
    pool: Pool;
    tokens: KeyRing;
    access: () => Access;
    clock?: KernelClock;
    shelves?: () => ShelfReads;
    loanHttpWork?: LoanHttpWorkOwner;
    shelfTypeDigest?: ShelfTypeDigest;
    titleSource?: ShelfTitleSource;
    typeSourceObserved?: import('./type-preparation-contract.ts').TypePreparationSourceObserved;
    followTargets?: readonly import('./contract/index.ts').NativeFollowTargetAdapter[];
    followingRealmTargets?: (actor: Actor, ids: readonly string[], deadline: number) => Promise<ReadonlyMap<string, FollowingRealmProjection>>;
};
/** Private account-owned library transport. Domain commands retain authorization and receipts. */
export declare function personalLibraryRoutes(app: ReturnType<typeof createApp>, dependencies: Dependencies): import("elysia/types").AddRoute<"", "local", import("elysia").DefaultSingleton, {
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
        libraryEntryAnnotationCorrections: {
            post: {
                body: {
                    items: {
                        subjectId: string;
                        incarnationId: string;
                        currentRevision: number;
                        note: {
                            op: "preserve";
                        } | {
                            op: "clear";
                        } | {
                            op: "set";
                            value: string;
                        };
                        priority: {
                            op: "preserve";
                        } | {
                            op: "clear";
                        } | {
                            op: "set";
                            value: number;
                        };
                    }[];
                };
                params: {};
                query: unknown;
                headers: unknown;
                response: {
                    200: {
                        review: {
                            reviewId: string;
                            epoch: string;
                            state: 'open' | 'confirmed' | 'cancelled' | 'expired';
                            createdAt: string;
                            expiresAt: string;
                            total: number;
                            page: number;
                            pageCount: number;
                            nextPage: number | null;
                            items: Readonly<{
                                selected: Readonly<{
                                    subjectId: string;
                                    incarnationId: string;
                                    currentRevision: number;
                                }>;
                                eligibility: 'ready' | 'stale' | 'unavailable';
                                current: import("./entry-annotation-correction.ts").EntryAnnotationCorrectionCurrent | null;
                                operation: Readonly<{
                                    note: import("./entry-annotation-correction.ts").EntryAnnotationOperation<string>;
                                    priority: import("./entry-annotation-correction.ts").EntryAnnotationOperation<number>;
                                }> | null;
                                outcome: 'accepted' | 'unchanged' | 'stale' | 'unavailable' | 'not-started';
                            }>[];
                        };
                    };
                    201: {
                        review: {
                            reviewId: string;
                            epoch: string;
                            state: "cancelled" | "confirmed" | "expired" | "open";
                            createdAt: string;
                            expiresAt: string;
                            total: number;
                            page: number;
                            pageCount: number;
                            nextPage: number | null;
                            items: readonly {
                                selected: {
                                    subjectId: string;
                                    incarnationId: string;
                                    currentRevision: number;
                                };
                                eligibility: "ready" | "stale" | "unavailable";
                                current: {
                                    annotationRevision: number;
                                    note: string | null;
                                    priority: number | null;
                                } | null;
                                operation: {
                                    note: {
                                        op: "preserve";
                                    } | {
                                        op: "clear";
                                    } | {
                                        op: "set";
                                        value: string;
                                    };
                                    priority: {
                                        op: "preserve";
                                    } | {
                                        op: "clear";
                                    } | {
                                        op: "set";
                                        value: number;
                                    };
                                } | null;
                                outcome: "accepted" | "not-started" | "stale" | "unavailable" | "unchanged";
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
        libraryEntryAnnotationCorrections: {
            ":reviewId": {
                get: {
                    body: unknown;
                    params: {
                        reviewId: string;
                    };
                    query: {
                        page?: number;
                    };
                    headers: unknown;
                    response: {
                        200: {
                            review: {
                                reviewId: string;
                                epoch: string;
                                state: "cancelled" | "confirmed" | "expired" | "open";
                                createdAt: string;
                                expiresAt: string;
                                total: number;
                                page: number;
                                pageCount: number;
                                nextPage: number | null;
                                items: readonly {
                                    selected: {
                                        subjectId: string;
                                        incarnationId: string;
                                        currentRevision: number;
                                    };
                                    eligibility: "ready" | "stale" | "unavailable";
                                    current: {
                                        annotationRevision: number;
                                        note: string | null;
                                        priority: number | null;
                                    } | null;
                                    operation: {
                                        note: {
                                            op: "preserve";
                                        } | {
                                            op: "clear";
                                        } | {
                                            op: "set";
                                            value: string;
                                        };
                                        priority: {
                                            op: "preserve";
                                        } | {
                                            op: "clear";
                                        } | {
                                            op: "set";
                                            value: number;
                                        };
                                    } | null;
                                    outcome: "accepted" | "not-started" | "stale" | "unavailable" | "unchanged";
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
        libraryEntryAnnotationCorrections: {
            ":reviewId": {
                confirm: {
                    post: {
                        body: {
                            epoch: string;
                            position: number;
                        };
                        params: {
                            reviewId: string;
                        };
                        query: unknown;
                        headers: unknown;
                        response: {
                            200: {
                                review: {
                                    reviewId: string;
                                    epoch: string;
                                    state: "cancelled" | "confirmed" | "expired" | "open";
                                    createdAt: string;
                                    expiresAt: string;
                                    total: number;
                                    page: number;
                                    pageCount: number;
                                    nextPage: number | null;
                                    items: readonly {
                                        selected: {
                                            subjectId: string;
                                            incarnationId: string;
                                            currentRevision: number;
                                        };
                                        eligibility: "ready" | "stale" | "unavailable";
                                        current: {
                                            annotationRevision: number;
                                            note: string | null;
                                            priority: number | null;
                                        } | null;
                                        operation: {
                                            note: {
                                                op: "preserve";
                                            } | {
                                                op: "clear";
                                            } | {
                                                op: "set";
                                                value: string;
                                            };
                                            priority: {
                                                op: "preserve";
                                            } | {
                                                op: "clear";
                                            } | {
                                                op: "set";
                                                value: number;
                                            };
                                        } | null;
                                        outcome: "accepted" | "not-started" | "stale" | "unavailable" | "unchanged";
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
        libraryEntryAnnotationCorrections: {
            ":reviewId": {
                cancel: {
                    post: {
                        body: {
                            epoch: string;
                        };
                        params: {
                            reviewId: string;
                        };
                        query: unknown;
                        headers: unknown;
                        response: {
                            200: {
                                reviewId: string;
                                epoch: string;
                                state: "cancelled" | "confirmed" | "expired" | "open";
                                expiresAt: string;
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
        libraryShelfTitlePreparation: {
            post: {
                body: unknown;
                params: {};
                query: unknown;
                headers: {
                    "idempotency-key": string;
                };
                response: {
                    200: {
                        installation: "installed" | "pending";
                        prepared: number;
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
        libraryShelfScorePreparation: {
            post: {
                body: unknown;
                params: {};
                query: unknown;
                headers: {
                    "idempotency-key": string;
                };
                response: {
                    200: {
                        installation: "installed" | "pending";
                        prepared: number;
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
        libraryRecords: {
            get: {
                body: unknown;
                params: {};
                query: {
                    scope?: "everything" | "tracked";
                    state?: string;
                    profileId?: string;
                    cursor?: string;
                    audience?: "private" | "public";
                };
                headers: unknown;
                response: {
                    200: {
                        records: {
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
                            subjectId: string;
                            state: string | null;
                            audience: "private" | "public";
                            revision?: number;
                            incarnationId?: string | null;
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
} & {
    v1: {
        workAudience: {
            get: {
                body: unknown;
                params: {};
                query: {
                    subjectId: string;
                    role?: "active" | "planned";
                    following?: "true";
                    cursor?: string;
                };
                headers: unknown;
                response: {
                    200: {
                        subjectId: string;
                        groups: {
                            role: "active" | "planned";
                            count: number;
                            records: {
                                accountId: string;
                                handle: string;
                                displayName: string | null;
                                avatar: {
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
                                    credit: null;
                                } | null;
                                targetId: string | null;
                                following: boolean | null;
                                state: string;
                                label: {
                                    value: string;
                                    language: string;
                                };
                            }[];
                            next: string | null;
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
} & {
    v1: {
        followedLibraryRecords: {
            get: {
                body: unknown;
                params: {};
                query: {
                    subjectId: string;
                };
                headers: unknown;
                response: {
                    200: {
                        subjectId: string;
                        records: {
                            accountId: string;
                            handle: string;
                            displayName: string | null;
                            state: string;
                            label: {
                                value: string;
                                language: string;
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
                libraryRecords: {
                    get: {
                        body: unknown;
                        params: {
                            accountId: string;
                        };
                        query: {
                            scope?: "everything" | "tracked";
                            state?: string;
                            profileId?: string;
                            cursor?: string;
                        };
                        headers: unknown;
                        response: {
                            200: {
                                records: {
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
                                    subjectId: string;
                                    state: string;
                                    audience: "public";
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
} & {
    v1: {
        libraryEntries: {
            get: {
                body: unknown;
                params: {};
                query: {
                    view?: "BASIC" | "FULL";
                    limit?: number;
                    cursor?: string;
                    page?: number;
                    titlePrefix?: string;
                    direction?: "asc" | "desc";
                    type?: string;
                    state?: string;
                    orderBy?: "createdAt" | "finishedAt" | "lastActivity" | "personalScore" | "priority" | "title";
                };
                headers: unknown;
                response: {
                    200: {
                        libraryEntries: ({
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
                            subjectId: string;
                            incarnationId?: string | null;
                            state: string;
                            audience: "private" | "public";
                            revision: number;
                            createdAt: string;
                            updatedAt: string;
                            lastActivityAt: string;
                            finishedAt: string | null;
                            titleCoverage?: "labelled" | "missing";
                            personalScore?: number | null;
                            priority?: number | null;
                            activeProgressSession: {
                                id: string;
                                subjectId: string;
                                versionSubjectId: string | null;
                                mode: "completed_units" | "cursor_position" | "scalar_amount";
                                unit: string;
                                total: string | null;
                                amount: string | null;
                                locator: string | null;
                                position: string | null;
                                completedUnitCount: number;
                                state: "abandoned" | "active" | "completed";
                                revision: number;
                                startedAt: string;
                                completedAt: string | null;
                                presentation: Readonly<{
                                    meaning: 'known' | 'unknown' | 'unavailable';
                                    unitLabel?: string;
                                    unitLabelLanguage?: string;
                                    unitCountForms?: Readonly<{
                                        other: string;
                                        zero?: string;
                                        one?: string;
                                        two?: string;
                                        few?: string;
                                        many?: string;
                                    }>;
                                    dimension?: string;
                                    structure: 'unverified';
                                    recording: import("./contract/continue.ts").ContinueProgressRecording;
                                }>;
                            } | null;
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
                            subjectId: string;
                            incarnationId?: string | null;
                            state: string;
                            audience: "private" | "public";
                            revision: number;
                            createdAt: string;
                            updatedAt: string;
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
                        navigation?: {
                            page: number;
                            pages: number;
                            through: number;
                            sparse: boolean;
                        };
                        scoreQuestion?: {
                            id: string;
                            meaning: string | null;
                            revision: number;
                            grain: string;
                            minimumUnits: number;
                            maximumUnits: number;
                            stepUnits: number;
                            lifecycleState: string;
                            lifecycleRevision: number;
                        };
                        next: string | null;
                        viewerFacts?: {
                            state: "current";
                            question: {
                                id: string;
                                revision: number;
                                grain: string;
                                scale: {
                                    min: number;
                                    max: number;
                                    displayStep: number;
                                };
                                meaning: string;
                            } | null;
                            rows: {
                                rowKey: string;
                                subjectId: string;
                                entry: {
                                    state: "present";
                                    incarnationId: string | null;
                                    entryState: string | null;
                                    audience: "private" | "public";
                                    revision: number;
                                    bookCompleted?: true;
                                } | {
                                    state: "absent";
                                } | {
                                    state: "unavailable";
                                    reason: "scope";
                                };
                                vote: {
                                    state: "present";
                                    questionId: string;
                                    questionRevision: number;
                                    units: number;
                                    audience: "private" | "public";
                                    revision: number;
                                } | {
                                    state: "absent";
                                    questionId: string;
                                    questionRevision: number;
                                } | {
                                    state: "unavailable";
                                    reason: "question" | "scope";
                                };
                            }[];
                        } | {
                            state: "unavailable";
                            reason: "currentness" | "identity" | "response_limit";
                            retryable: boolean;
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
        libraryShelfSummary: {
            get: {
                body: unknown;
                params: {};
                query: {
                    type?: string;
                };
                headers: unknown;
                response: {
                    200: {
                        tabs: {
                            all: {
                                total: number;
                                shown: number;
                            };
                            in_progress: {
                                total: number;
                                shown: number;
                            };
                            planned: {
                                total: number;
                                shown: number;
                            };
                            completed: {
                                total: number;
                                shown: number;
                            };
                            paused: {
                                total: number;
                                shown: number;
                            };
                            dropped: {
                                total: number;
                                shown: number;
                            };
                            collections: {
                                total: number;
                                shown: number;
                            };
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
        libraryShelfTypes: {
            get: {
                body: unknown;
                params: {};
                query: {
                    limit?: number;
                    cursor?: string;
                };
                headers: unknown;
                response: {
                    200: {
                        types: {
                            type: string;
                            count: number;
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
} & {
    v1: {
        libraryEntries: {
            ":subjectId": {
                get: {
                    body: unknown;
                    params: {
                        subjectId: string;
                    };
                    query: {
                        view?: "BASIC" | "FULL";
                    };
                    headers: unknown;
                    response: {
                        200: {
                            libraryEntry: {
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
                                subjectId: string;
                                incarnationId?: string | null;
                                state: string;
                                audience: "private" | "public";
                                revision: number;
                                createdAt: string;
                                updatedAt: string;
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
        libraryEntries: {
            ":subjectId": {
                "state-history": {
                    get: {
                        body: unknown;
                        params: {
                            subjectId: string;
                        };
                        query: {
                            cursor?: string;
                            limit?: number;
                        };
                        headers: unknown;
                        response: {
                            200: {
                                incarnationId: string | null;
                                currentRevision: number;
                                changes: {
                                    revision: number;
                                    priorRevision: number | null;
                                    beforeState: string | null;
                                    beforeProfilePin: {
                                        provenance: "profile";
                                        releaseDigest: string;
                                        acceptingType: string;
                                        profileId: string;
                                    } | null;
                                    afterState: string;
                                    afterProfilePin: {
                                        provenance: "profile";
                                        releaseDigest: string;
                                        acceptingType: string;
                                        profileId: string;
                                    };
                                    commandId: string;
                                    commandKind: "library.entry.put" | "library.entry.state.restore";
                                    changedAt: string;
                                }[];
                                coverage: "complete" | "partial" | "unknown";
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
        libraryEntries: {
            ":subjectId": {
                "state-history": {
                    ":changeRevision": {
                        get: {
                            body: unknown;
                            params: {
                                subjectId: string;
                                changeRevision: number;
                            };
                            query: unknown;
                            headers: unknown;
                            response: {
                                200: {
                                    change: {
                                        revision: number;
                                        priorRevision: number | null;
                                        beforeState: string | null;
                                        beforeProfilePin: {
                                            provenance: "profile";
                                            releaseDigest: string;
                                            acceptingType: string;
                                            profileId: string;
                                        } | null;
                                        afterState: string;
                                        afterProfilePin: {
                                            provenance: "profile";
                                            releaseDigest: string;
                                            acceptingType: string;
                                            profileId: string;
                                        };
                                        commandId: string;
                                        commandKind: "library.entry.put" | "library.entry.state.restore";
                                        changedAt: string;
                                    };
                                    current: {
                                        incarnationId: string | null;
                                        revision: number;
                                        state: string;
                                    };
                                    availability: "available" | "no_prior_state" | "state_unavailable";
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
        libraryEntries: {
            ":subjectId": {
                "state-history": {
                    ":changeRevision": {
                        $restore: {
                            post: {
                                body: {
                                    incarnationId: string;
                                    currentRevision: number;
                                };
                                params: {
                                    subjectId: string;
                                    changeRevision: number;
                                };
                                query: unknown;
                                headers: {
                                    "idempotency-key": string;
                                };
                                response: {
                                    200: {
                                        libraryEntry: {
                                            subjectId: string;
                                            incarnationId?: string | null;
                                            state: string;
                                            audience: "private" | "public";
                                            revision: number;
                                            createdAt: string;
                                            updatedAt: string;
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
        libraryEntries: {
            ":subjectId": {
                applications: {
                    get: {
                        body: unknown;
                        params: {
                            subjectId: string;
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
} & {
    v1: {
        libraryEntries: {
            ":subjectId": {
                applications: {
                    ":appliedSubjectId": {
                        put: {
                            body: {
                                present: boolean;
                            };
                            params: {
                                subjectId: string;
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
} & {
    v1: {
        libraryEntries: {
            ":subjectId": {
                personal: {
                    get: {
                        body: unknown;
                        params: {
                            subjectId: string;
                        };
                        query: unknown;
                        headers: unknown;
                        response: {
                            200: {
                                personalEntry: {
                                    subjectId: string;
                                    annotationRevision: number;
                                    note: string | null;
                                    priority: number | null;
                                    annotationUpdatedAt: string | null;
                                    sourceObservations: {
                                        provider: string;
                                        recordId: string;
                                        revision: number;
                                        privacy: {
                                            status: "absent";
                                        } | {
                                            status: "unknown";
                                            sourceValue?: string;
                                        } | {
                                            status: "cleared";
                                        } | {
                                            status: "known";
                                            meaning: "private" | "source_visible";
                                        };
                                        sourceCreated: {
                                            status: "absent";
                                        } | {
                                            status: "unknown";
                                            sourceValue?: string;
                                        } | {
                                            status: "cleared";
                                        } | {
                                            status: "known";
                                            value: string;
                                            precision: "day" | "fraction" | "minute" | "month" | "second" | "year";
                                            zone: "offset" | "unknown" | "utc";
                                        };
                                        sourceUpdated: {
                                            status: "absent";
                                        } | {
                                            status: "unknown";
                                            sourceValue?: string;
                                        } | {
                                            status: "cleared";
                                        } | {
                                            status: "known";
                                            value: string;
                                            precision: "day" | "fraction" | "minute" | "month" | "second" | "year";
                                            zone: "offset" | "unknown" | "utc";
                                        };
                                        recordedAt: string;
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
        libraryEntries: {
            ":subjectId": {
                annotations: {
                    put: {
                        body: {
                            revision: number;
                            note: {
                                op: "unchanged";
                            } | {
                                op: "clear";
                            } | {
                                op: "set";
                                value: unknown;
                            };
                            priority: {
                                op: "unchanged";
                            } | {
                                op: "clear";
                            } | {
                                op: "set";
                                value: unknown;
                            };
                            entryGuard?: {
                                incarnationId: string;
                                currentRevision: number;
                            };
                        };
                        params: {
                            subjectId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                personalEntry: {
                                    subjectId: string;
                                    annotationRevision: number;
                                    note: string | null;
                                    priority: number | null;
                                    annotationUpdatedAt: string | null;
                                    sourceObservations: {
                                        provider: string;
                                        recordId: string;
                                        revision: number;
                                        privacy: {
                                            status: "absent";
                                        } | {
                                            status: "unknown";
                                            sourceValue?: string;
                                        } | {
                                            status: "cleared";
                                        } | {
                                            status: "known";
                                            meaning: "private" | "source_visible";
                                        };
                                        sourceCreated: {
                                            status: "absent";
                                        } | {
                                            status: "unknown";
                                            sourceValue?: string;
                                        } | {
                                            status: "cleared";
                                        } | {
                                            status: "known";
                                            value: string;
                                            precision: "day" | "fraction" | "minute" | "month" | "second" | "year";
                                            zone: "offset" | "unknown" | "utc";
                                        };
                                        sourceUpdated: {
                                            status: "absent";
                                        } | {
                                            status: "unknown";
                                            sourceValue?: string;
                                        } | {
                                            status: "cleared";
                                        } | {
                                            status: "known";
                                            value: string;
                                            precision: "day" | "fraction" | "minute" | "month" | "second" | "year";
                                            zone: "offset" | "unknown" | "utc";
                                        };
                                        recordedAt: string;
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
        libraryEntries: {
            ":subjectId": {
                sourceObservations: {
                    post: {
                        body: {
                            provider: string;
                            recordId: string;
                            confirmReviewed: true;
                            privacy: {
                                status: "absent";
                            } | {
                                status: "unknown";
                                sourceValue?: string;
                            } | {
                                status: "known";
                                meaning: "private" | "source_visible";
                            };
                            sourceCreated: {
                                status: "absent";
                            } | {
                                status: "unknown";
                                sourceValue?: string;
                            } | {
                                status: "known";
                                value: string;
                            };
                            sourceUpdated: {
                                status: "absent";
                            } | {
                                status: "unknown";
                                sourceValue?: string;
                            } | {
                                status: "known";
                                value: string;
                            };
                        };
                        params: {
                            subjectId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                sourceObservation: {
                                    provider: string;
                                    recordId: string;
                                    revision: number;
                                    privacy: import("./entry-personal-model.ts").PrivacyFact;
                                    sourceCreated: import("./entry-personal-model.ts").TimestampFact;
                                    sourceUpdated: import("./entry-personal-model.ts").TimestampFact;
                                    recordedAt: string;
                                };
                            };
                            201: {
                                sourceObservation: {
                                    provider: string;
                                    recordId: string;
                                    revision: number;
                                    privacy: {
                                        status: "absent";
                                    } | {
                                        status: "unknown";
                                        sourceValue?: string;
                                    } | {
                                        status: "cleared";
                                    } | {
                                        status: "known";
                                        meaning: "private" | "source_visible";
                                    };
                                    sourceCreated: {
                                        status: "absent";
                                    } | {
                                        status: "unknown";
                                        sourceValue?: string;
                                    } | {
                                        status: "cleared";
                                    } | {
                                        status: "known";
                                        value: string;
                                        precision: "day" | "fraction" | "minute" | "month" | "second" | "year";
                                        zone: "offset" | "unknown" | "utc";
                                    };
                                    sourceUpdated: {
                                        status: "absent";
                                    } | {
                                        status: "unknown";
                                        sourceValue?: string;
                                    } | {
                                        status: "cleared";
                                    } | {
                                        status: "known";
                                        value: string;
                                        precision: "day" | "fraction" | "minute" | "month" | "second" | "year";
                                        zone: "offset" | "unknown" | "utc";
                                    };
                                    recordedAt: string;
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
        libraryEntries: {
            ":subjectId": {
                sourceObservations: {
                    patch: {
                        body: {
                            provider: string;
                            recordId: string;
                            revision: number;
                            confirmReviewed: true;
                            privacy: {
                                op: "unchanged";
                            } | {
                                op: "clear";
                            } | {
                                op: "set";
                                value: unknown;
                            };
                            sourceCreated: {
                                op: "unchanged";
                            } | {
                                op: "clear";
                            } | {
                                op: "set";
                                value: unknown;
                            };
                            sourceUpdated: {
                                op: "unchanged";
                            } | {
                                op: "clear";
                            } | {
                                op: "set";
                                value: unknown;
                            };
                        };
                        params: {
                            subjectId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                sourceObservation: {
                                    provider: string;
                                    recordId: string;
                                    revision: number;
                                    privacy: {
                                        status: "absent";
                                    } | {
                                        status: "unknown";
                                        sourceValue?: string;
                                    } | {
                                        status: "cleared";
                                    } | {
                                        status: "known";
                                        meaning: "private" | "source_visible";
                                    };
                                    sourceCreated: {
                                        status: "absent";
                                    } | {
                                        status: "unknown";
                                        sourceValue?: string;
                                    } | {
                                        status: "cleared";
                                    } | {
                                        status: "known";
                                        value: string;
                                        precision: "day" | "fraction" | "minute" | "month" | "second" | "year";
                                        zone: "offset" | "unknown" | "utc";
                                    };
                                    sourceUpdated: {
                                        status: "absent";
                                    } | {
                                        status: "unknown";
                                        sourceValue?: string;
                                    } | {
                                        status: "cleared";
                                    } | {
                                        status: "known";
                                        value: string;
                                        precision: "day" | "fraction" | "minute" | "month" | "second" | "year";
                                        zone: "offset" | "unknown" | "utc";
                                    };
                                    recordedAt: string;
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
        libraryEntries: {
            ":subjectId": {
                put: {
                    body: {
                        state: string;
                        audience?: "private" | "public";
                        revision?: number;
                        incarnationId?: string;
                    };
                    params: {
                        subjectId: string;
                    };
                    query: unknown;
                    headers: {
                        "idempotency-key": string;
                    };
                    response: {
                        200: {
                            libraryEntry: {
                                subjectId: string;
                                incarnationId?: string | null;
                                state: string;
                                audience: "private" | "public";
                                revision: number;
                                createdAt: string;
                                updatedAt: string;
                            };
                        };
                        201: {
                            libraryEntry: {
                                subjectId: string;
                                incarnationId?: string | null;
                                state: string;
                                audience: "private" | "public";
                                revision: number;
                                createdAt: string;
                                updatedAt: string;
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
        libraryEntries: {
            ":subjectId": {
                delete: {
                    body: unknown;
                    params: {
                        subjectId: string;
                    };
                    query: {
                        revision?: number;
                        incarnationId?: string;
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
        libraryEntries: {
            ":subjectId": {
                $restore: {
                    post: {
                        body: {
                            deletionId: string;
                            revision: number;
                        };
                        params: {
                            subjectId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                libraryEntry: {
                                    subjectId: string;
                                    incarnationId?: string | null;
                                    state: string;
                                    audience: "private" | "public";
                                    revision: number;
                                    createdAt: string;
                                    updatedAt: string;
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
        copies: {
            post: {
                body: {
                    platformId?: string | null;
                    externalItemId?: string | null;
                    platformAccount?: string | null;
                    location?: string | null;
                    source?: string | null;
                    acquiredOn?: string | null;
                    disposedOn?: string | null;
                    note?: string | null;
                    mediaCondition?: "fair" | "good" | "mint" | "near_mint" | "poor" | "unknown" | "very_good" | "very_good_plus" | null;
                    packagingCondition?: "fair" | "good" | "mint" | "near_mint" | "poor" | "unknown" | "very_good" | "very_good_plus" | null;
                    subjectId: string;
                    kind: string;
                    status: string;
                };
                params: {};
                query: unknown;
                headers: {
                    "idempotency-key": string;
                };
                response: {
                    200: {
                        copy: {
                            id: string;
                            subjectId: string;
                            kind: string;
                            platformId?: string;
                            externalItemId?: string | null;
                            platformAccount?: string | null;
                            status: string;
                            revision: number;
                            location: string | null;
                            source: string | null;
                            acquiredOn: string | null;
                            disposedOn: string | null;
                            note: string | null;
                        };
                    };
                    201: {
                        copy: {
                            platformId?: string | null;
                            externalItemId?: string | null;
                            platformAccount?: string | null;
                            id: string;
                            subjectId: string;
                            kind: string;
                            status: string;
                            revision: number;
                            location: string | null;
                            source: string | null;
                            acquiredOn: string | null;
                            disposedOn: string | null;
                            note: string | null;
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
        copies: {
            get: {
                body: unknown;
                params: {};
                query: {
                    view?: "BASIC" | "FULL";
                    cursor?: string;
                    limit?: number;
                    subjectId?: string;
                    kind?: string;
                    status?: string;
                    platformId?: string;
                    location?: string;
                    locationState?: "unassigned";
                };
                headers: unknown;
                response: {
                    200: {
                        copies: {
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
                            platformId?: string | null;
                            externalItemId?: string | null;
                            platformAccount?: string | null;
                            id: string;
                            subjectId: string;
                            kind: string;
                            status: string;
                            revision: number;
                            location: string | null;
                            source: string | null;
                            acquiredOn: string | null;
                            disposedOn: string | null;
                            note: string | null;
                            platformLabel?: string;
                            context?: {
                                state: "available";
                                work: {
                                    id: string;
                                    labels: Record<string, string>;
                                }[];
                                facts: Record<string, ({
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
                                state: "unsupported";
                                facts: Record<string, ({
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
                                state: "scope";
                            } | {
                                state: "withheld";
                            } | {
                                state: "missing";
                            } | {
                                state: "unavailable";
                            };
                        }[];
                        next: string | null;
                        filterOptions: {
                            kinds: {
                                state: "available" | "unavailable";
                                choices: {
                                    id: string;
                                    label: string;
                                    labelLanguage?: string;
                                    meaning: "available" | "unavailable" | "unsupported";
                                }[];
                            };
                            statuses: {
                                state: "available" | "unavailable";
                                choices: {
                                    id: string;
                                    label: string;
                                    labelLanguage?: string;
                                    meaning: "available" | "unavailable" | "unsupported";
                                }[];
                            };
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
        copies: {
            ":copyId": {
                get: {
                    body: unknown;
                    params: {
                        copyId: string;
                    };
                    query: {
                        view?: "BASIC" | "FULL";
                        presentation?: "FULL";
                    };
                    headers: unknown;
                    response: {
                        200: {
                            copy: {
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
                                platformId?: string | null;
                                externalItemId?: string | null;
                                platformAccount?: string | null;
                                id: string;
                                subjectId: string;
                                kind: string;
                                status: string;
                                revision: number;
                                location: string | null;
                                source: string | null;
                                acquiredOn: string | null;
                                disposedOn: string | null;
                                note: string | null;
                                presentation?: {
                                    meaning: "known" | "unavailable" | "unknown";
                                    kindLabel?: string;
                                    kindLabelLanguage?: string;
                                    statusLabel?: string;
                                    statusLabelLanguage?: string;
                                    statusEditing: {
                                        state: "supported";
                                        statuses: {
                                            id: string;
                                            label: string;
                                            labelLanguage: string;
                                        }[];
                                    } | {
                                        state: "unavailable" | "unsupported";
                                    };
                                    mediaCondition: {
                                        state: "not_recorded";
                                    } | {
                                        state: "unavailable";
                                    } | {
                                        state: "cleared";
                                    } | {
                                        state: "recorded";
                                        id: "fair" | "good" | "mint" | "near_mint" | "poor" | "unknown" | "very_good" | "very_good_plus";
                                        label: string;
                                    };
                                    packagingCondition: {
                                        state: "not_recorded";
                                    } | {
                                        state: "unavailable";
                                    } | {
                                        state: "cleared";
                                    } | {
                                        state: "recorded";
                                        id: "fair" | "good" | "mint" | "near_mint" | "poor" | "unknown" | "very_good" | "very_good_plus";
                                        label: string;
                                    };
                                    conditionEditing: {
                                        state: "supported";
                                        currentness: "current";
                                        choices: {
                                            id: "fair" | "good" | "mint" | "near_mint" | "poor" | "unknown" | "very_good" | "very_good_plus";
                                            label: string;
                                            description: string;
                                        }[];
                                    } | {
                                        state: "unavailable";
                                        currentness: "current" | "retired" | "unavailable";
                                        reason: "current_source_unavailable" | "retired" | "unrecognized_vocabulary" | "unsupported";
                                    };
                                };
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
        copies: {
            ":copyId": {
                patch: {
                    body: {
                        platformId?: string | null;
                        externalItemId?: string | null;
                        platformAccount?: string | null;
                        status?: string;
                        location?: string | null;
                        source?: string | null;
                        acquiredOn?: string | null;
                        disposedOn?: string | null;
                        note?: string | null;
                        mediaCondition?: "fair" | "good" | "mint" | "near_mint" | "poor" | "unknown" | "very_good" | "very_good_plus" | null;
                        packagingCondition?: "fair" | "good" | "mint" | "near_mint" | "poor" | "unknown" | "very_good" | "very_good_plus" | null;
                        revision?: number;
                    };
                    params: {
                        copyId: string;
                    };
                    query: unknown;
                    headers: {
                        "idempotency-key": string;
                    };
                    response: {
                        200: {
                            copy: {
                                platformId?: string | null;
                                externalItemId?: string | null;
                                platformAccount?: string | null;
                                id: string;
                                subjectId: string;
                                kind: string;
                                status: string;
                                revision: number;
                                location: string | null;
                                source: string | null;
                                acquiredOn: string | null;
                                disposedOn: string | null;
                                note: string | null;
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
        copies: {
            ":copyId": {
                delete: {
                    body: unknown;
                    params: {
                        copyId: string;
                    };
                    query: {
                        revision?: number;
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
        copies: {
            ":copyId": {
                $restore: {
                    post: {
                        body: {
                            deletionId: string;
                            revision: number;
                        };
                        params: {
                            copyId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                copy: {
                                    platformId?: string | null;
                                    externalItemId?: string | null;
                                    platformAccount?: string | null;
                                    id: string;
                                    subjectId: string;
                                    kind: string;
                                    status: string;
                                    revision: number;
                                    location: string | null;
                                    source: string | null;
                                    acquiredOn: string | null;
                                    disposedOn: string | null;
                                    note: string | null;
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
        "copy-loans": {
            get: {
                body: unknown;
                params: {};
                query: {
                    filter?: "history" | "open";
                    copyIds?: string;
                    direction?: "borrowed" | "lent";
                    dueThrough?: string;
                    cursor?: string;
                    limit?: number;
                };
                headers: unknown;
                response: {
                    200: {
                        filter: "history" | "open";
                        boundary: {
                            calendar: "gregorian";
                            zone: "UTC";
                            today: string;
                        };
                        generation: number;
                        items: {
                            loan: {
                                id: string;
                                copyId: string;
                                direction: "borrowed" | "lent";
                                counterparty: {
                                    kind: "name";
                                    name: string;
                                } | {
                                    kind: "person";
                                    state: "available";
                                    personId: string;
                                    displayName: string;
                                } | {
                                    kind: "person";
                                    state: "concealed";
                                };
                                startedOn: string;
                                dueOn: string | null;
                                returnedOn: string | null;
                                voidedOn?: string;
                                revision: number;
                                state: "due" | "overdue" | "returned" | "undated" | "voided";
                                viewer: {
                                    state: "owner";
                                };
                                actions: {
                                    extend: {
                                        allowed: boolean;
                                        reason: "copy_unavailable" | "returned" | "voided" | null;
                                    };
                                    return: {
                                        allowed: boolean;
                                        reason: "copy_unavailable" | "returned" | "voided" | null;
                                    };
                                    void?: {
                                        allowed: boolean;
                                        reason: "copy_unavailable" | "returned" | "voided" | null;
                                    };
                                };
                            };
                            copy: {
                                state: "available" | "deleted" | "missing";
                                id: string;
                                revision: number | null;
                                kind: string | null;
                                status: string | null;
                                context: {
                                    state: "available";
                                    work: {
                                        id: string;
                                        labels: Record<string, string>;
                                    }[];
                                    facts: Record<string, ({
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
                                    state: "unsupported";
                                    facts: Record<string, ({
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
                                    state: "scope";
                                } | {
                                    state: "withheld";
                                } | {
                                    state: "missing";
                                } | {
                                    state: "unavailable";
                                };
                                holding?: {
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
                                    location: string | null;
                                    note: string | null;
                                };
                            };
                        }[];
                        nextCursor: string | null;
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
        "copy-loans": {
            post: {
                body: {
                    copyId: string;
                    copyRevision: number;
                    direction: "borrowed" | "lent";
                    counterparty: {
                        kind: "name";
                        name: string;
                    } | {
                        kind: "person";
                        personId: string;
                    };
                    startedOn: string;
                    dueOn?: string | null;
                };
                params: {};
                query: unknown;
                headers: {
                    "idempotency-key": string;
                };
                response: {
                    200: {
                        loan: {
                            id: string;
                            copyId: string;
                            direction: "borrowed" | "lent";
                            counterparty: {
                                kind: "name";
                                name: string;
                            } | {
                                kind: "person";
                                state: "available";
                                personId: string;
                                displayName: string;
                            } | {
                                kind: "person";
                                state: "concealed";
                            };
                            startedOn: string;
                            dueOn: string | null;
                            returnedOn: string | null;
                            voidedOn?: string;
                            revision: number;
                            state: "due" | "overdue" | "returned" | "undated" | "voided";
                            viewer: {
                                state: "owner";
                            };
                            actions: {
                                extend: {
                                    allowed: boolean;
                                    reason: "copy_unavailable" | "returned" | "voided" | null;
                                };
                                return: {
                                    allowed: boolean;
                                    reason: "copy_unavailable" | "returned" | "voided" | null;
                                };
                                void?: {
                                    allowed: boolean;
                                    reason: "copy_unavailable" | "returned" | "voided" | null;
                                };
                            };
                        };
                        boundary: Readonly<{
                            calendar: 'gregorian';
                            zone: 'UTC';
                            today: string;
                        }>;
                    };
                    201: {
                        loan: {
                            id: string;
                            copyId: string;
                            direction: "borrowed" | "lent";
                            counterparty: {
                                kind: "name";
                                name: string;
                            } | {
                                kind: "person";
                                state: "available";
                                personId: string;
                                displayName: string;
                            } | {
                                kind: "person";
                                state: "concealed";
                            };
                            startedOn: string;
                            dueOn: string | null;
                            returnedOn: string | null;
                            voidedOn?: string;
                            revision: number;
                            state: "due" | "overdue" | "returned" | "undated" | "voided";
                            viewer: {
                                state: "owner";
                            };
                            actions: {
                                extend: {
                                    allowed: boolean;
                                    reason: "copy_unavailable" | "returned" | "voided" | null;
                                };
                                return: {
                                    allowed: boolean;
                                    reason: "copy_unavailable" | "returned" | "voided" | null;
                                };
                                void?: {
                                    allowed: boolean;
                                    reason: "copy_unavailable" | "returned" | "voided" | null;
                                };
                            };
                        };
                        boundary: {
                            calendar: "gregorian";
                            zone: "UTC";
                            today: string;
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
        "copy-loans": {
            ":loanId": {
                get: {
                    body: unknown;
                    params: {
                        loanId: string;
                    };
                    query: object;
                    headers: unknown;
                    response: {
                        200: {
                            item: {
                                loan: {
                                    id: string;
                                    copyId: string;
                                    direction: "borrowed" | "lent";
                                    counterparty: {
                                        kind: "name";
                                        name: string;
                                    } | {
                                        kind: "person";
                                        state: "available";
                                        personId: string;
                                        displayName: string;
                                    } | {
                                        kind: "person";
                                        state: "concealed";
                                    };
                                    startedOn: string;
                                    dueOn: string | null;
                                    returnedOn: string | null;
                                    voidedOn?: string;
                                    revision: number;
                                    state: "due" | "overdue" | "returned" | "undated" | "voided";
                                    viewer: {
                                        state: "owner";
                                    };
                                    actions: {
                                        extend: {
                                            allowed: boolean;
                                            reason: "copy_unavailable" | "returned" | "voided" | null;
                                        };
                                        return: {
                                            allowed: boolean;
                                            reason: "copy_unavailable" | "returned" | "voided" | null;
                                        };
                                        void?: {
                                            allowed: boolean;
                                            reason: "copy_unavailable" | "returned" | "voided" | null;
                                        };
                                    };
                                };
                                copy: {
                                    state: "available" | "deleted" | "missing";
                                    id: string;
                                    revision: number | null;
                                    kind: string | null;
                                    status: string | null;
                                    context: {
                                        state: "available";
                                        work: {
                                            id: string;
                                            labels: Record<string, string>;
                                        }[];
                                        facts: Record<string, ({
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
                                        state: "unsupported";
                                        facts: Record<string, ({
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
                                        state: "scope";
                                    } | {
                                        state: "withheld";
                                    } | {
                                        state: "missing";
                                    } | {
                                        state: "unavailable";
                                    };
                                    holding?: {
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
                                        location: string | null;
                                        note: string | null;
                                    };
                                };
                            };
                            boundary: {
                                calendar: "gregorian";
                                zone: "UTC";
                                today: string;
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
} & {
    v1: {
        "copy-loans": {
            ":loanId": {
                patch: {
                    body: {
                        revision: number;
                        dueOn: string;
                    };
                    params: {
                        loanId: string;
                    };
                    query: unknown;
                    headers: {
                        "idempotency-key": string;
                    };
                    response: {
                        200: {
                            loan: {
                                id: string;
                                copyId: string;
                                direction: "borrowed" | "lent";
                                counterparty: {
                                    kind: "name";
                                    name: string;
                                } | {
                                    kind: "person";
                                    state: "available";
                                    personId: string;
                                    displayName: string;
                                } | {
                                    kind: "person";
                                    state: "concealed";
                                };
                                startedOn: string;
                                dueOn: string | null;
                                returnedOn: string | null;
                                voidedOn?: string;
                                revision: number;
                                state: "due" | "overdue" | "returned" | "undated" | "voided";
                                viewer: {
                                    state: "owner";
                                };
                                actions: {
                                    extend: {
                                        allowed: boolean;
                                        reason: "copy_unavailable" | "returned" | "voided" | null;
                                    };
                                    return: {
                                        allowed: boolean;
                                        reason: "copy_unavailable" | "returned" | "voided" | null;
                                    };
                                    void?: {
                                        allowed: boolean;
                                        reason: "copy_unavailable" | "returned" | "voided" | null;
                                    };
                                };
                            };
                            boundary: {
                                calendar: "gregorian";
                                zone: "UTC";
                                today: string;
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
        "copy-loans": {
            ":loanId": {
                return: {
                    post: {
                        body: {
                            revision: number;
                            returnedOn: string;
                        };
                        params: {
                            loanId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                loan: {
                                    id: string;
                                    copyId: string;
                                    direction: "borrowed" | "lent";
                                    counterparty: {
                                        kind: "name";
                                        name: string;
                                    } | {
                                        kind: "person";
                                        state: "available";
                                        personId: string;
                                        displayName: string;
                                    } | {
                                        kind: "person";
                                        state: "concealed";
                                    };
                                    startedOn: string;
                                    dueOn: string | null;
                                    returnedOn: string | null;
                                    voidedOn?: string;
                                    revision: number;
                                    state: "due" | "overdue" | "returned" | "undated" | "voided";
                                    viewer: {
                                        state: "owner";
                                    };
                                    actions: {
                                        extend: {
                                            allowed: boolean;
                                            reason: "copy_unavailable" | "returned" | "voided" | null;
                                        };
                                        return: {
                                            allowed: boolean;
                                            reason: "copy_unavailable" | "returned" | "voided" | null;
                                        };
                                        void?: {
                                            allowed: boolean;
                                            reason: "copy_unavailable" | "returned" | "voided" | null;
                                        };
                                    };
                                };
                                boundary: {
                                    calendar: "gregorian";
                                    zone: "UTC";
                                    today: string;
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
        "copy-loans": {
            ":loanId": {
                void: {
                    post: {
                        body: {
                            revision: number;
                        };
                        params: {
                            loanId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                loan: {
                                    id: string;
                                    copyId: string;
                                    direction: "borrowed" | "lent";
                                    counterparty: {
                                        kind: "name";
                                        name: string;
                                    } | {
                                        kind: "person";
                                        state: "available";
                                        personId: string;
                                        displayName: string;
                                    } | {
                                        kind: "person";
                                        state: "concealed";
                                    };
                                    startedOn: string;
                                    dueOn: string | null;
                                    returnedOn: string | null;
                                    voidedOn?: string;
                                    revision: number;
                                    state: "due" | "overdue" | "returned" | "undated" | "voided";
                                    viewer: {
                                        state: "owner";
                                    };
                                    actions: {
                                        extend: {
                                            allowed: boolean;
                                            reason: "copy_unavailable" | "returned" | "voided" | null;
                                        };
                                        return: {
                                            allowed: boolean;
                                            reason: "copy_unavailable" | "returned" | "voided" | null;
                                        };
                                        void?: {
                                            allowed: boolean;
                                            reason: "copy_unavailable" | "returned" | "voided" | null;
                                        };
                                    };
                                };
                                boundary: {
                                    calendar: "gregorian";
                                    zone: "UTC";
                                    today: string;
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
        followCounts: {
            outgoing: {
                get: {
                    body: unknown;
                    params: {};
                    query: object;
                    headers: unknown;
                    response: {
                        200: {
                            followingCount: number;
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
        followCounts: {
            ":targetType": {
                ":targetId": {
                    get: {
                        body: unknown;
                        params: {
                            targetType: "collection" | "realm" | "subject";
                            targetId: string;
                        };
                        query: object;
                        headers: unknown;
                        response: {
                            200: {
                                targetType: "collection" | "realm" | "subject";
                                targetId: string;
                                followerCount: number;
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
        followRecords: {
            get: {
                body: unknown;
                params: {};
                query: {
                    audience?: "private" | "public";
                    cursor?: string;
                };
                headers: unknown;
                response: {
                    200: {
                        entries: {
                            id?: string;
                            transactionId?: string;
                            audience?: "private" | "public";
                            target: {
                                resourceKind: string;
                                resourceId: string;
                                title: string | null;
                                category?: "characters" | "concepts" | "works";
                                realmId?: string;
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
        publicFollowRecords: {
            get: {
                body: unknown;
                params: {};
                query: {
                    accountId: string;
                    cursor?: string;
                };
                headers: unknown;
                response: {
                    200: {
                        entries: {
                            id?: string;
                            transactionId?: string;
                            audience?: "private" | "public";
                            target: {
                                resourceKind: string;
                                resourceId: string;
                                title: string | null;
                                category?: "characters" | "concepts" | "works";
                                realmId?: string;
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
        follows: {
            ":targetId": {
                patch: {
                    body: {
                        audience: "private" | "public";
                        transactionId: string;
                    };
                    params: {
                        targetId: string;
                    };
                    query: unknown;
                    headers: {
                        "idempotency-key": string;
                    };
                    response: {
                        200: object;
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
        follows: {
            ":targetId": {
                put: {
                    body: null | undefined;
                    params: {
                        targetId: string;
                    };
                    query: {
                        audience?: "private" | "public";
                    };
                    headers: {
                        "idempotency-key": string;
                    };
                    response: {
                        200: {
                            follow: {
                                targetId: string;
                                targetType: "collection" | "realm" | "realm_category" | "subject" | "zone";
                                state: "following" | "unfollowed";
                                reason: "explicit" | "library" | "membership";
                                updatedAt: string;
                                ownerId: string;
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
        follows: {
            ":targetId": {
                delete: {
                    body: unknown;
                    params: {
                        targetId: string;
                    };
                    query: unknown;
                    headers: {
                        "idempotency-key": string;
                    };
                    response: {
                        200: {
                            follow: {
                                targetId: string;
                                targetType: "collection" | "realm" | "realm_category" | "subject" | "zone";
                                state: "following" | "unfollowed";
                                reason: "explicit" | "library" | "membership";
                                updatedAt: string;
                                ownerId: string;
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
        follows: {
            ":targetId": {
                get: {
                    body: unknown;
                    params: {
                        targetId: string;
                    };
                    query: {
                        view?: "BASIC" | "FULL";
                    };
                    headers: unknown;
                    response: {
                        200: {
                            follow: {
                                target?: {
                                    id: string;
                                    kind: "actor" | "organization";
                                    displayName: string | null;
                                } | {
                                    displayName: "Deleted account" | "Deleted organization";
                                } | {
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
                                targetId: string;
                                targetType: "collection" | "realm" | "realm_category" | "subject" | "zone";
                                state: "following" | "unfollowed";
                                reason: "explicit" | "library" | "membership";
                                updatedAt: string;
                                ownerId: string;
                                accountHandle?: string;
                                destination?: {
                                    kind: "realm";
                                    realmId: string;
                                    address: string | null;
                                } | {
                                    kind: "zone";
                                    zoneId: string;
                                } | {
                                    kind: "realm_category";
                                    realmId: string;
                                    category: "characters" | "concepts" | "works";
                                } | {
                                    kind: "unavailable";
                                };
                                actions?: {
                                    status: "available";
                                    resourceType: "community.realm";
                                    resourceId: string;
                                    viewerActions: {
                                        action: string;
                                        operations: string[];
                                    }[];
                                } | {
                                    status: "unavailable";
                                };
                                audience?: "private" | "public";
                                transactionId?: string;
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
}, import("elysia").DefaultEphemeral, {
    derive: {
        readonly admission: import("../http/admission.ts").Admission;
        readonly runWritePreflight: (request: Request) => Promise<void>;
        readonly job: {
            deadline: number;
            signal: AbortSignal;
            admitBy?: number;
        };
        readonly actor: AccountActor | {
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
}, "get", "/v1/follows", import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
    query: import("typebox").TObject<{
        view: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TLiteral<"BASIC">, import("typebox").TLiteral<"FULL">]>>;
        cursor: import("typebox").TOptional<import("typebox").TString>;
        limit: import("typebox").TOptional<import("typebox").TInteger>;
        targetType: import("typebox").TOptional<import("typebox").TEnum<["collection", "realm", "realm_category", "subject", "zone"]>>;
        accountKind: import("typebox").TOptional<import("typebox").TEnum<["actor", "organization"]>>;
    }>;
    response: {
        400: import("typebox").TObject<{
            type: TSchema;
            title: TSchema;
            status: import("typebox").TLiteral<number>;
            code: TSchema;
            retryable: TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        401: import("typebox").TObject<{
            type: TSchema;
            title: TSchema;
            status: import("typebox").TLiteral<number>;
            code: TSchema;
            retryable: TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        403: import("typebox").TObject<{
            type: TSchema;
            title: TSchema;
            status: import("typebox").TLiteral<number>;
            code: TSchema;
            retryable: TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        404: import("typebox").TObject<{
            type: TSchema;
            title: TSchema;
            status: import("typebox").TLiteral<number>;
            code: TSchema;
            retryable: TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        409: import("typebox").TObject<{
            type: TSchema;
            title: TSchema;
            status: import("typebox").TLiteral<number>;
            code: TSchema;
            retryable: TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        422: import("typebox").TObject<{
            type: TSchema;
            title: TSchema;
            status: import("typebox").TLiteral<number>;
            code: TSchema;
            retryable: TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        503: import("typebox").TObject<{
            type: TSchema;
            title: TSchema;
            status: import("typebox").TLiteral<number>;
            code: TSchema;
            retryable: TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        200: import("typebox").TObject<{
            follows: import("typebox").TArray<import("typebox").TObject<{
                targetId: import("typebox").TString;
                targetType: import("typebox").TUnion<[import("typebox").TLiteral<"subject">, import("typebox").TLiteral<"collection">, import("typebox").TLiteral<"realm">, import("typebox").TLiteral<"zone">, import("typebox").TLiteral<"realm_category">]>;
                state: import("typebox").TUnion<[import("typebox").TLiteral<"following">, import("typebox").TLiteral<"unfollowed">]>;
                reason: import("typebox").TUnion<[import("typebox").TLiteral<"explicit">, import("typebox").TLiteral<"library">, import("typebox").TLiteral<"membership">]>;
                updatedAt: import("typebox").TString;
                ownerId: import("typebox").TString;
            } & {
                target: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TObject<{
                    id: import("typebox").TString;
                    type: import("typebox").TString;
                    types: import("typebox").TArray<import("typebox").TString>;
                    label: import("typebox").TUnion<[import("typebox").TObject<{
                        value: import("typebox").TString;
                        language: import("typebox").TString;
                    }>, import("typebox").TNull]>;
                    creativeWork: import("typebox").TBoolean;
                    cover: import("typebox").TUnion<[import("typebox").TObject<{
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
                    }>, import("typebox").TNull]>;
                }>, import("typebox").TObject<{
                    id: import("typebox").TString;
                    type: import("typebox").TString;
                    label: import("typebox").TString;
                }>, import("typebox").TNull]>, import("typebox").TUnion<[import("typebox").TObject<{
                    id: import("typebox").TString;
                    kind: import("typebox").TUnion<[import("typebox").TLiteral<"actor">, import("typebox").TLiteral<"organization">]>;
                    displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                }>, import("typebox").TObject<{
                    displayName: import("typebox").TUnion<[import("typebox").TLiteral<"Deleted account">, import("typebox").TLiteral<"Deleted organization">]>;
                }>, import("typebox").TNull]>]>>;
                accountHandle: import("typebox").TOptional<import("typebox").TString>;
                destination: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"realm">;
                    realmId: import("typebox").TString;
                    address: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"zone">;
                    zoneId: import("typebox").TString;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"realm_category">;
                    realmId: import("typebox").TString;
                    category: import("typebox").TUnion<[import("typebox").TLiteral<"characters">, import("typebox").TLiteral<"works">, import("typebox").TLiteral<"concepts">]>;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"unavailable">;
                }>]>>;
                actions: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
                    status: import("typebox").TLiteral<"available">;
                    resourceType: import("typebox").TLiteral<"community.realm">;
                    resourceId: import("typebox").TString;
                    viewerActions: import("typebox").TArray<import("typebox").TObject<{
                        action: import("typebox").TString;
                        operations: import("typebox").TArray<import("typebox").TString>;
                    }>>;
                }>, import("typebox").TObject<{
                    status: import("typebox").TLiteral<"unavailable">;
                }>]>>;
            }>>;
            next: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
        }>;
    };
    detail: {
        operationId: string;
        'x-action': string;
        'x-exposure': string;
        security: {
            bearerAuth: never[];
        }[];
        'x-authority-anchor'?: string;
        'x-authority-resource-types'?: string[];
        'x-rate-limit'?: Readonly<{
            family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
            units: 1 | 'commands';
        }>;
    };
}, {}, "/v1/follows">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>, {}, ({ actor, query, admission, job, set }: {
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
            follows: {
                target?: {
                    id: string;
                    kind: "actor" | "organization";
                    displayName: string | null;
                } | {
                    displayName: "Deleted account" | "Deleted organization";
                } | {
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
                targetId: string;
                targetType: "collection" | "realm" | "realm_category" | "subject" | "zone";
                state: "following" | "unfollowed";
                reason: "explicit" | "library" | "membership";
                updatedAt: string;
                ownerId: string;
                accountHandle?: string;
                destination?: {
                    kind: "realm";
                    realmId: string;
                    address: string | null;
                } | {
                    kind: "zone";
                    zoneId: string;
                } | {
                    kind: "realm_category";
                    realmId: string;
                    category: "characters" | "concepts" | "works";
                } | {
                    kind: "unavailable";
                };
                actions?: {
                    status: "available";
                    resourceType: "community.realm";
                    resourceId: string;
                    viewerActions: {
                        action: string;
                        operations: string[];
                    }[];
                } | {
                    status: "unavailable";
                };
            }[];
            next: string | null;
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
            follows: {
                target?: {
                    id: string;
                    kind: "actor" | "organization";
                    displayName: string | null;
                } | {
                    displayName: "Deleted account" | "Deleted organization";
                } | {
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
                targetId: string;
                targetType: "collection" | "realm" | "realm_category" | "subject" | "zone";
                state: "following" | "unfollowed";
                reason: "explicit" | "library" | "membership";
                updatedAt: string;
                ownerId: string;
                accountHandle?: string;
                destination?: {
                    kind: "realm";
                    realmId: string;
                    address: string | null;
                } | {
                    kind: "zone";
                    zoneId: string;
                } | {
                    kind: "realm_category";
                    realmId: string;
                    category: "characters" | "concepts" | "works";
                } | {
                    kind: "unavailable";
                };
                actions?: {
                    status: "available";
                    resourceType: "community.realm";
                    resourceId: string;
                    viewerActions: {
                        action: string;
                        operations: string[];
                    }[];
                } | {
                    status: "unavailable";
                };
            }[];
            next: string | null;
        };
    }>;
    defer: (fn: import("elysia/types").AfterResponseHandler<NoInfer<import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
        query: import("typebox").TObject<{
            view: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TLiteral<"BASIC">, import("typebox").TLiteral<"FULL">]>>;
            cursor: import("typebox").TOptional<import("typebox").TString>;
            limit: import("typebox").TOptional<import("typebox").TInteger>;
            targetType: import("typebox").TOptional<import("typebox").TEnum<["collection", "realm", "realm_category", "subject", "zone"]>>;
            accountKind: import("typebox").TOptional<import("typebox").TEnum<["actor", "organization"]>>;
        }>;
        response: {
            400: import("typebox").TObject<{
                type: TSchema;
                title: TSchema;
                status: import("typebox").TLiteral<number>;
                code: TSchema;
                retryable: TSchema;
                effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
                request_id: import("typebox").TString;
                detail?: import("typebox").TOptional<import("typebox").TString>;
                errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                    pointer: import("typebox").TString;
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
                }>>>;
            }>;
            401: import("typebox").TObject<{
                type: TSchema;
                title: TSchema;
                status: import("typebox").TLiteral<number>;
                code: TSchema;
                retryable: TSchema;
                effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
                request_id: import("typebox").TString;
                detail?: import("typebox").TOptional<import("typebox").TString>;
                errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                    pointer: import("typebox").TString;
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
                }>>>;
            }>;
            403: import("typebox").TObject<{
                type: TSchema;
                title: TSchema;
                status: import("typebox").TLiteral<number>;
                code: TSchema;
                retryable: TSchema;
                effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
                request_id: import("typebox").TString;
                detail?: import("typebox").TOptional<import("typebox").TString>;
                errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                    pointer: import("typebox").TString;
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
                }>>>;
            }>;
            404: import("typebox").TObject<{
                type: TSchema;
                title: TSchema;
                status: import("typebox").TLiteral<number>;
                code: TSchema;
                retryable: TSchema;
                effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
                request_id: import("typebox").TString;
                detail?: import("typebox").TOptional<import("typebox").TString>;
                errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                    pointer: import("typebox").TString;
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
                }>>>;
            }>;
            409: import("typebox").TObject<{
                type: TSchema;
                title: TSchema;
                status: import("typebox").TLiteral<number>;
                code: TSchema;
                retryable: TSchema;
                effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
                request_id: import("typebox").TString;
                detail?: import("typebox").TOptional<import("typebox").TString>;
                errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                    pointer: import("typebox").TString;
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
                }>>>;
            }>;
            422: import("typebox").TObject<{
                type: TSchema;
                title: TSchema;
                status: import("typebox").TLiteral<number>;
                code: TSchema;
                retryable: TSchema;
                effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
                request_id: import("typebox").TString;
                detail?: import("typebox").TOptional<import("typebox").TString>;
                errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                    pointer: import("typebox").TString;
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
                }>>>;
            }>;
            503: import("typebox").TObject<{
                type: TSchema;
                title: TSchema;
                status: import("typebox").TLiteral<number>;
                code: TSchema;
                retryable: TSchema;
                effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
                request_id: import("typebox").TString;
                detail?: import("typebox").TOptional<import("typebox").TString>;
                errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                    pointer: import("typebox").TString;
                    code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
                }>>>;
            }>;
            200: import("typebox").TObject<{
                follows: import("typebox").TArray<import("typebox").TObject<{
                    targetId: import("typebox").TString;
                    targetType: import("typebox").TUnion<[import("typebox").TLiteral<"subject">, import("typebox").TLiteral<"collection">, import("typebox").TLiteral<"realm">, import("typebox").TLiteral<"zone">, import("typebox").TLiteral<"realm_category">]>;
                    state: import("typebox").TUnion<[import("typebox").TLiteral<"following">, import("typebox").TLiteral<"unfollowed">]>;
                    reason: import("typebox").TUnion<[import("typebox").TLiteral<"explicit">, import("typebox").TLiteral<"library">, import("typebox").TLiteral<"membership">]>;
                    updatedAt: import("typebox").TString;
                    ownerId: import("typebox").TString;
                } & {
                    target: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TObject<{
                        id: import("typebox").TString;
                        type: import("typebox").TString;
                        types: import("typebox").TArray<import("typebox").TString>;
                        label: import("typebox").TUnion<[import("typebox").TObject<{
                            value: import("typebox").TString;
                            language: import("typebox").TString;
                        }>, import("typebox").TNull]>;
                        creativeWork: import("typebox").TBoolean;
                        cover: import("typebox").TUnion<[import("typebox").TObject<{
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
                        }>, import("typebox").TNull]>;
                    }>, import("typebox").TObject<{
                        id: import("typebox").TString;
                        type: import("typebox").TString;
                        label: import("typebox").TString;
                    }>, import("typebox").TNull]>, import("typebox").TUnion<[import("typebox").TObject<{
                        id: import("typebox").TString;
                        kind: import("typebox").TUnion<[import("typebox").TLiteral<"actor">, import("typebox").TLiteral<"organization">]>;
                        displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    }>, import("typebox").TObject<{
                        displayName: import("typebox").TUnion<[import("typebox").TLiteral<"Deleted account">, import("typebox").TLiteral<"Deleted organization">]>;
                    }>, import("typebox").TNull]>]>>;
                    accountHandle: import("typebox").TOptional<import("typebox").TString>;
                    destination: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"realm">;
                        realmId: import("typebox").TString;
                        address: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    }>, import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"zone">;
                        zoneId: import("typebox").TString;
                    }>, import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"realm_category">;
                        realmId: import("typebox").TString;
                        category: import("typebox").TUnion<[import("typebox").TLiteral<"characters">, import("typebox").TLiteral<"works">, import("typebox").TLiteral<"concepts">]>;
                    }>, import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"unavailable">;
                    }>]>>;
                    actions: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
                        status: import("typebox").TLiteral<"available">;
                        resourceType: import("typebox").TLiteral<"community.realm">;
                        resourceId: import("typebox").TString;
                        viewerActions: import("typebox").TArray<import("typebox").TObject<{
                            action: import("typebox").TString;
                            operations: import("typebox").TArray<import("typebox").TString>;
                        }>>;
                    }>, import("typebox").TObject<{
                        status: import("typebox").TLiteral<"unavailable">;
                    }>]>>;
                }>>;
                next: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            }>;
        };
        detail: {
            operationId: string;
            'x-action': string;
            'x-exposure': string;
            security: {
                bearerAuth: never[];
            }[];
            'x-authority-anchor'?: string;
            'x-authority-resource-types'?: string[];
            'x-rate-limit'?: Readonly<{
                family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
                units: 1 | 'commands';
            }>;
        };
    }, {}, "/v1/follows">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>>, NoInfer<import("elysia").DefaultSingleton & {
        derive: {
            readonly admission: import("../http/admission.ts").Admission;
            readonly runWritePreflight: (request: Request) => Promise<void>;
            readonly job: {
                deadline: number;
                signal: AbortSignal;
                admitBy?: number;
            };
            readonly actor: AccountActor | {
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
        targetType?: "collection" | "realm" | "realm_category" | "subject" | "zone";
        accountKind?: "actor" | "organization";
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
    readonly actor: AccountActor | {
        kind: 'anonymous';
    };
    readonly session: {
        readonly components: import("../tokens/session.ts").SessionComponent[];
        record(component: import("../tokens/session.ts").SessionComponent): void;
    };
    readonly authorize: (resource: import("../request/access.ts").Resource, permit?: import("../http/admission.ts").AdmissionYield) => Promise<import("../request/access.ts").AccessCheck>;
    readonly authorizeCommand: (resource: import("../request/access.ts").Resource, denied: () => Error) => Promise<import("../request/access.ts").AccessCommandAuthorization>;
}) => Promise<{
    next: string | null;
    follows: ({
        targetId: string;
        targetType: "collection" | "realm" | "realm_category" | "subject" | "zone";
        state: import("./follow-model.ts").FollowState;
        reason: import("./follow-model.ts").FollowReason;
        updatedAt: string;
        ownerId: string;
    } & object & {
        target?: import("./contract/presentation.ts").LibraryTargetSummary | import("../semantic/summaries.ts").SubjectSummary | null;
    } & {
        destination?: import("./contract/follow-targets.ts").FollowDestination;
        actions?: import("./following-realm-contract.ts").FollowingRealmActions;
    })[];
}>, {
    query: import("typebox").TObject<{
        view: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TLiteral<"BASIC">, import("typebox").TLiteral<"FULL">]>>;
        cursor: import("typebox").TOptional<import("typebox").TString>;
        limit: import("typebox").TOptional<import("typebox").TInteger>;
        targetType: import("typebox").TOptional<import("typebox").TEnum<["collection", "realm", "realm_category", "subject", "zone"]>>;
        accountKind: import("typebox").TOptional<import("typebox").TEnum<["actor", "organization"]>>;
    }>;
    response: {
        400: import("typebox").TObject<{
            type: TSchema;
            title: TSchema;
            status: import("typebox").TLiteral<number>;
            code: TSchema;
            retryable: TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        401: import("typebox").TObject<{
            type: TSchema;
            title: TSchema;
            status: import("typebox").TLiteral<number>;
            code: TSchema;
            retryable: TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        403: import("typebox").TObject<{
            type: TSchema;
            title: TSchema;
            status: import("typebox").TLiteral<number>;
            code: TSchema;
            retryable: TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        404: import("typebox").TObject<{
            type: TSchema;
            title: TSchema;
            status: import("typebox").TLiteral<number>;
            code: TSchema;
            retryable: TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        409: import("typebox").TObject<{
            type: TSchema;
            title: TSchema;
            status: import("typebox").TLiteral<number>;
            code: TSchema;
            retryable: TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        422: import("typebox").TObject<{
            type: TSchema;
            title: TSchema;
            status: import("typebox").TLiteral<number>;
            code: TSchema;
            retryable: TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        503: import("typebox").TObject<{
            type: TSchema;
            title: TSchema;
            status: import("typebox").TLiteral<number>;
            code: TSchema;
            retryable: TSchema;
            effect_status: import("typebox").TLiteral<"not_applied"> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">]> | import("typebox").TUnion<[import("typebox").TLiteral<"not_applicable">, import("typebox").TLiteral<"not_applied">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unknown">]>;
            request_id: import("typebox").TString;
            detail?: import("typebox").TOptional<import("typebox").TString>;
            errors?: import("typebox").TOptional<import("typebox").TArray<import("typebox").TObject<{
                pointer: import("typebox").TString;
                code: import("typebox").TUnion<import("typebox").TLiteral<import("../http/problem-error.ts").FieldErrorCode>[]>;
            }>>>;
        }>;
        200: import("typebox").TObject<{
            follows: import("typebox").TArray<import("typebox").TObject<{
                targetId: import("typebox").TString;
                targetType: import("typebox").TUnion<[import("typebox").TLiteral<"subject">, import("typebox").TLiteral<"collection">, import("typebox").TLiteral<"realm">, import("typebox").TLiteral<"zone">, import("typebox").TLiteral<"realm_category">]>;
                state: import("typebox").TUnion<[import("typebox").TLiteral<"following">, import("typebox").TLiteral<"unfollowed">]>;
                reason: import("typebox").TUnion<[import("typebox").TLiteral<"explicit">, import("typebox").TLiteral<"library">, import("typebox").TLiteral<"membership">]>;
                updatedAt: import("typebox").TString;
                ownerId: import("typebox").TString;
            } & {
                target: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TObject<{
                    id: import("typebox").TString;
                    type: import("typebox").TString;
                    types: import("typebox").TArray<import("typebox").TString>;
                    label: import("typebox").TUnion<[import("typebox").TObject<{
                        value: import("typebox").TString;
                        language: import("typebox").TString;
                    }>, import("typebox").TNull]>;
                    creativeWork: import("typebox").TBoolean;
                    cover: import("typebox").TUnion<[import("typebox").TObject<{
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
                    }>, import("typebox").TNull]>;
                }>, import("typebox").TObject<{
                    id: import("typebox").TString;
                    type: import("typebox").TString;
                    label: import("typebox").TString;
                }>, import("typebox").TNull]>, import("typebox").TUnion<[import("typebox").TObject<{
                    id: import("typebox").TString;
                    kind: import("typebox").TUnion<[import("typebox").TLiteral<"actor">, import("typebox").TLiteral<"organization">]>;
                    displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                }>, import("typebox").TObject<{
                    displayName: import("typebox").TUnion<[import("typebox").TLiteral<"Deleted account">, import("typebox").TLiteral<"Deleted organization">]>;
                }>, import("typebox").TNull]>]>>;
                accountHandle: import("typebox").TOptional<import("typebox").TString>;
                destination: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"realm">;
                    realmId: import("typebox").TString;
                    address: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"zone">;
                    zoneId: import("typebox").TString;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"realm_category">;
                    realmId: import("typebox").TString;
                    category: import("typebox").TUnion<[import("typebox").TLiteral<"characters">, import("typebox").TLiteral<"works">, import("typebox").TLiteral<"concepts">]>;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"unavailable">;
                }>]>>;
                actions: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TObject<{
                    status: import("typebox").TLiteral<"available">;
                    resourceType: import("typebox").TLiteral<"community.realm">;
                    resourceId: import("typebox").TString;
                    viewerActions: import("typebox").TArray<import("typebox").TObject<{
                        action: import("typebox").TString;
                        operations: import("typebox").TArray<import("typebox").TString>;
                    }>>;
                }>, import("typebox").TObject<{
                    status: import("typebox").TLiteral<"unavailable">;
                }>]>>;
            }>>;
            next: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
        }>;
    };
    detail: {
        operationId: string;
        'x-action': string;
        'x-exposure': string;
        security: {
            bearerAuth: never[];
        }[];
        'x-authority-anchor'?: string;
        'x-authority-resource-types'?: string[];
        'x-rate-limit'?: Readonly<{
            family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
            units: 1 | 'commands';
        }>;
    };
}>;
