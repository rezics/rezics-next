import type { ResourceReader } from '../resource/reader.ts';
import type { Pool } from 'pg';
import type { TSchema } from 'typebox';
import { type createApp } from '../http/route-metadata.ts';
import type { Access } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { KernelClock } from '../clock.ts';
export declare function libraryArchiveCollectionRecoveryRoutes(app: ReturnType<typeof createApp>, deps: {
    readResources?: ResourceReader;
    pool: Pool;
    access: () => Access;
    tokens: KeyRing;
    routeKey: Uint8Array;
    clock: KernelClock;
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
        libraryArchiveCollectionRecoveries: {
            post: {
                body: {
                    archiveBase64: string;
                };
                params: {};
                query: unknown;
                headers: {
                    "idempotency-key": string;
                };
                response: {
                    200: {
                        uploadId: string;
                        state: "applying" | "cancelled" | "complete" | "expired" | "partial" | "preview" | "reviewed";
                        createdAt: string | null;
                        expiresAt: string;
                        manifest: {
                            format: "https://rezics.com/formats/library-export";
                            version: 1;
                            exportId: string;
                            capturedAt: string;
                            expiresAt: string;
                            privacy: "private";
                            completeness: "supported-native-facts";
                            sections: ("anilistEvidence" | "anilistUploads" | "annotations" | "assignments" | "bangumiEvidence" | "bangumiUploads" | "collectionPins" | "collections" | "entries" | "history" | "holdings" | "hostedReading" | "journals" | "labels" | "malEvidence" | "malImports" | "occurrences" | "provenance" | "sessions" | "units" | "vndbEvidence" | "vndbUploads")[];
                            omissions: {
                                trash: string;
                                providerIdentifiers: string;
                                personalImportEvidence: string;
                                commerce: string;
                                publication: string;
                                reimport: string;
                            };
                            fullExport: false;
                            rows: number;
                            recordBytes: number;
                            coverage: "private-library-owner-facts-v1";
                            sectionTotals: {
                                [x: string]: {
                                    rows: number;
                                    recordBytes: number;
                                };
                                [x: number]: {
                                    rows: number;
                                    recordBytes: number;
                                };
                            };
                        } | null;
                        coverage: {
                            section: "anilistEvidence" | "anilistUploads" | "annotations" | "assignments" | "bangumiEvidence" | "bangumiUploads" | "collectionPins" | "collections" | "entries" | "history" | "holdings" | "hostedReading" | "journals" | "labels" | "malEvidence" | "malImports" | "occurrences" | "provenance" | "sessions" | "units" | "vndbEvidence" | "vndbUploads";
                            capture: "empty" | "present";
                            treatment: "requires-explicit-mapping" | "retained-unsupported";
                            rows: number;
                            reason: string;
                        }[];
                        sourceRecordCount: number;
                        selectedCollectionId: string | null;
                        selectedOccurrences: number;
                        cancelRequested: boolean;
                        collectionId: string | null;
                        confirmation: {
                            reviewId: string;
                            digest: string;
                        } | null;
                        fullRestoration: false;
                        presentation: {
                            state: "adopted" | "mixed" | "unattempted" | "unsupported_or_stale";
                            kind: string | null;
                            source: "alternative" | "archived" | "mixed" | null;
                            releaseDigest: string | null;
                            reason: string | null;
                        };
                        pin: {
                            state: "applied" | "none" | "pending" | "unsupported";
                            reason: string | null;
                        };
                        sectionReasons: Record<string, string>;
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
        libraryArchiveCollectionRecoveries: {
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
                            uploadId: string;
                            state: "applying" | "cancelled" | "complete" | "expired" | "partial" | "preview" | "reviewed";
                            createdAt: string | null;
                            expiresAt: string;
                            manifest: {
                                format: "https://rezics.com/formats/library-export";
                                version: 1;
                                exportId: string;
                                capturedAt: string;
                                expiresAt: string;
                                privacy: "private";
                                completeness: "supported-native-facts";
                                sections: ("anilistEvidence" | "anilistUploads" | "annotations" | "assignments" | "bangumiEvidence" | "bangumiUploads" | "collectionPins" | "collections" | "entries" | "history" | "holdings" | "hostedReading" | "journals" | "labels" | "malEvidence" | "malImports" | "occurrences" | "provenance" | "sessions" | "units" | "vndbEvidence" | "vndbUploads")[];
                                omissions: {
                                    trash: string;
                                    providerIdentifiers: string;
                                    personalImportEvidence: string;
                                    commerce: string;
                                    publication: string;
                                    reimport: string;
                                };
                                fullExport: false;
                                rows: number;
                                recordBytes: number;
                                coverage: "private-library-owner-facts-v1";
                                sectionTotals: {
                                    [x: string]: {
                                        rows: number;
                                        recordBytes: number;
                                    };
                                    [x: number]: {
                                        rows: number;
                                        recordBytes: number;
                                    };
                                };
                            } | null;
                            coverage: {
                                section: "anilistEvidence" | "anilistUploads" | "annotations" | "assignments" | "bangumiEvidence" | "bangumiUploads" | "collectionPins" | "collections" | "entries" | "history" | "holdings" | "hostedReading" | "journals" | "labels" | "malEvidence" | "malImports" | "occurrences" | "provenance" | "sessions" | "units" | "vndbEvidence" | "vndbUploads";
                                capture: "empty" | "present";
                                treatment: "requires-explicit-mapping" | "retained-unsupported";
                                rows: number;
                                reason: string;
                            }[];
                            sourceRecordCount: number;
                            selectedCollectionId: string | null;
                            selectedOccurrences: number;
                            cancelRequested: boolean;
                            collectionId: string | null;
                            confirmation: {
                                reviewId: string;
                                digest: string;
                            } | null;
                            fullRestoration: false;
                            presentation: {
                                state: "adopted" | "mixed" | "unattempted" | "unsupported_or_stale";
                                kind: string | null;
                                source: "alternative" | "archived" | "mixed" | null;
                                releaseDigest: string | null;
                                reason: string | null;
                            };
                            pin: {
                                state: "applied" | "none" | "pending" | "unsupported";
                                reason: string | null;
                            };
                            sectionReasons: Record<string, string>;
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
        libraryArchiveCollectionRecoveries: {
            ":id": {
                collections: {
                    get: {
                        body: unknown;
                        params: {
                            id: string;
                        };
                        query: {
                            limit?: string | number;
                            cursor?: string;
                        };
                        headers: unknown;
                        response: {
                            200: {
                                uploadId: string;
                                state: "applying" | "cancelled" | "complete" | "expired" | "partial" | "preview" | "reviewed";
                                createdAt: string | null;
                                expiresAt: string;
                                manifest: {
                                    format: "https://rezics.com/formats/library-export";
                                    version: 1;
                                    exportId: string;
                                    capturedAt: string;
                                    expiresAt: string;
                                    privacy: "private";
                                    completeness: "supported-native-facts";
                                    sections: ("anilistEvidence" | "anilistUploads" | "annotations" | "assignments" | "bangumiEvidence" | "bangumiUploads" | "collectionPins" | "collections" | "entries" | "history" | "holdings" | "hostedReading" | "journals" | "labels" | "malEvidence" | "malImports" | "occurrences" | "provenance" | "sessions" | "units" | "vndbEvidence" | "vndbUploads")[];
                                    omissions: {
                                        trash: string;
                                        providerIdentifiers: string;
                                        personalImportEvidence: string;
                                        commerce: string;
                                        publication: string;
                                        reimport: string;
                                    };
                                    fullExport: false;
                                    rows: number;
                                    recordBytes: number;
                                    coverage: "private-library-owner-facts-v1";
                                    sectionTotals: {
                                        [x: string]: {
                                            rows: number;
                                            recordBytes: number;
                                        };
                                        [x: number]: {
                                            rows: number;
                                            recordBytes: number;
                                        };
                                    };
                                } | null;
                                coverage: {
                                    section: "anilistEvidence" | "anilistUploads" | "annotations" | "assignments" | "bangumiEvidence" | "bangumiUploads" | "collectionPins" | "collections" | "entries" | "history" | "holdings" | "hostedReading" | "journals" | "labels" | "malEvidence" | "malImports" | "occurrences" | "provenance" | "sessions" | "units" | "vndbEvidence" | "vndbUploads";
                                    capture: "empty" | "present";
                                    treatment: "requires-explicit-mapping" | "retained-unsupported";
                                    rows: number;
                                    reason: string;
                                }[];
                                sourceRecordCount: number;
                                selectedCollectionId: string | null;
                                selectedOccurrences: number;
                                cancelRequested: boolean;
                                collectionId: string | null;
                                confirmation: {
                                    reviewId: string;
                                    digest: string;
                                } | null;
                                fullRestoration: false;
                                presentation: {
                                    state: "adopted" | "mixed" | "unattempted" | "unsupported_or_stale";
                                    kind: string | null;
                                    source: "alternative" | "archived" | "mixed" | null;
                                    releaseDigest: string | null;
                                    reason: string | null;
                                };
                                pin: {
                                    state: "applied" | "none" | "pending" | "unsupported";
                                    reason: string | null;
                                };
                                sectionReasons: Record<string, string>;
                                next: string | null;
                                collections: {
                                    id: string;
                                    title: string | null;
                                    description: string | null;
                                    metadataValid: boolean;
                                    visibility: string | null;
                                    membershipKind: string | null;
                                    builtinKind: string | null;
                                    presentationKind: string | null;
                                    memberCount: number;
                                    orderedCount: number;
                                    eligible: boolean;
                                    membershipComplete: boolean;
                                    orderComplete: boolean;
                                    visibilityDisposition: string;
                                    unsupported: string | null;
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
} & {
    v1: {
        libraryArchiveCollectionRecoveries: {
            ":id": {
                collections: {
                    ":collectionId": {
                        occurrences: {
                            get: {
                                body: unknown;
                                params: {
                                    id: string;
                                    collectionId: string;
                                };
                                query: {
                                    limit?: string | number;
                                    cursor?: string;
                                };
                                headers: unknown;
                                response: {
                                    200: {
                                        uploadId: string;
                                        state: "applying" | "cancelled" | "complete" | "expired" | "partial" | "preview" | "reviewed";
                                        createdAt: string | null;
                                        expiresAt: string;
                                        manifest: {
                                            format: "https://rezics.com/formats/library-export";
                                            version: 1;
                                            exportId: string;
                                            capturedAt: string;
                                            expiresAt: string;
                                            privacy: "private";
                                            completeness: "supported-native-facts";
                                            sections: ("anilistEvidence" | "anilistUploads" | "annotations" | "assignments" | "bangumiEvidence" | "bangumiUploads" | "collectionPins" | "collections" | "entries" | "history" | "holdings" | "hostedReading" | "journals" | "labels" | "malEvidence" | "malImports" | "occurrences" | "provenance" | "sessions" | "units" | "vndbEvidence" | "vndbUploads")[];
                                            omissions: {
                                                trash: string;
                                                providerIdentifiers: string;
                                                personalImportEvidence: string;
                                                commerce: string;
                                                publication: string;
                                                reimport: string;
                                            };
                                            fullExport: false;
                                            rows: number;
                                            recordBytes: number;
                                            coverage: "private-library-owner-facts-v1";
                                            sectionTotals: {
                                                [x: string]: {
                                                    rows: number;
                                                    recordBytes: number;
                                                };
                                                [x: number]: {
                                                    rows: number;
                                                    recordBytes: number;
                                                };
                                            };
                                        } | null;
                                        coverage: {
                                            section: "anilistEvidence" | "anilistUploads" | "annotations" | "assignments" | "bangumiEvidence" | "bangumiUploads" | "collectionPins" | "collections" | "entries" | "history" | "holdings" | "hostedReading" | "journals" | "labels" | "malEvidence" | "malImports" | "occurrences" | "provenance" | "sessions" | "units" | "vndbEvidence" | "vndbUploads";
                                            capture: "empty" | "present";
                                            treatment: "requires-explicit-mapping" | "retained-unsupported";
                                            rows: number;
                                            reason: string;
                                        }[];
                                        sourceRecordCount: number;
                                        selectedCollectionId: string | null;
                                        selectedOccurrences: number;
                                        cancelRequested: boolean;
                                        collectionId: string | null;
                                        confirmation: {
                                            reviewId: string;
                                            digest: string;
                                        } | null;
                                        fullRestoration: false;
                                        presentation: {
                                            state: "adopted" | "mixed" | "unattempted" | "unsupported_or_stale";
                                            kind: string | null;
                                            source: "alternative" | "archived" | "mixed" | null;
                                            releaseDigest: string | null;
                                            reason: string | null;
                                        };
                                        pin: {
                                            state: "applied" | "none" | "pending" | "unsupported";
                                            reason: string | null;
                                        };
                                        sectionReasons: Record<string, string>;
                                        next: string | null;
                                        collection: {
                                            id: string;
                                            title: string | null;
                                            description: string | null;
                                            metadataValid: boolean;
                                            visibility: string | null;
                                            membershipKind: string | null;
                                            builtinKind: string | null;
                                            presentationKind: string | null;
                                            memberCount: number;
                                            orderedCount: number;
                                            eligible: boolean;
                                            membershipComplete: boolean;
                                            orderComplete: boolean;
                                            visibilityDisposition: string;
                                            unsupported: string | null;
                                            presentationDisposition: string;
                                            presentationAdmissible: boolean;
                                            presentationReleaseDigest: string | null;
                                        } | null;
                                        occurrences: {
                                            sourceOccurrenceId: string;
                                            sourceTarget: {
                                                family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                                id: string;
                                            };
                                            sourceSubjectId: string | null;
                                            note: string | null;
                                            notePresent: boolean;
                                            noteValid: boolean;
                                            noteState: "cleared" | "empty" | "invalid" | "missing" | "value";
                                            orderKey: string;
                                            orderPresent: boolean;
                                            orderState: "supported" | "unsupported";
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
        libraryArchiveCollectionRecoveries: {
            ":id": {
                review: {
                    post: {
                        body: {
                            collectionId: string;
                            presentationKind?: string | null;
                            selectedOccurrenceIds: string[];
                            mappings: {
                                sourceSubjectId: string;
                                targetSubjectId: string | null;
                            }[];
                        };
                        params: {
                            id: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                uploadId: string;
                                state: "applying" | "cancelled" | "complete" | "expired" | "partial" | "preview" | "reviewed";
                                createdAt: string | null;
                                expiresAt: string;
                                manifest: {
                                    format: "https://rezics.com/formats/library-export";
                                    version: 1;
                                    exportId: string;
                                    capturedAt: string;
                                    expiresAt: string;
                                    privacy: "private";
                                    completeness: "supported-native-facts";
                                    sections: ("anilistEvidence" | "anilistUploads" | "annotations" | "assignments" | "bangumiEvidence" | "bangumiUploads" | "collectionPins" | "collections" | "entries" | "history" | "holdings" | "hostedReading" | "journals" | "labels" | "malEvidence" | "malImports" | "occurrences" | "provenance" | "sessions" | "units" | "vndbEvidence" | "vndbUploads")[];
                                    omissions: {
                                        trash: string;
                                        providerIdentifiers: string;
                                        personalImportEvidence: string;
                                        commerce: string;
                                        publication: string;
                                        reimport: string;
                                    };
                                    fullExport: false;
                                    rows: number;
                                    recordBytes: number;
                                    coverage: "private-library-owner-facts-v1";
                                    sectionTotals: {
                                        [x: string]: {
                                            rows: number;
                                            recordBytes: number;
                                        };
                                        [x: number]: {
                                            rows: number;
                                            recordBytes: number;
                                        };
                                    };
                                } | null;
                                coverage: {
                                    section: "anilistEvidence" | "anilistUploads" | "annotations" | "assignments" | "bangumiEvidence" | "bangumiUploads" | "collectionPins" | "collections" | "entries" | "history" | "holdings" | "hostedReading" | "journals" | "labels" | "malEvidence" | "malImports" | "occurrences" | "provenance" | "sessions" | "units" | "vndbEvidence" | "vndbUploads";
                                    capture: "empty" | "present";
                                    treatment: "requires-explicit-mapping" | "retained-unsupported";
                                    rows: number;
                                    reason: string;
                                }[];
                                sourceRecordCount: number;
                                selectedCollectionId: string | null;
                                selectedOccurrences: number;
                                cancelRequested: boolean;
                                collectionId: string | null;
                                confirmation: {
                                    reviewId: string;
                                    digest: string;
                                } | null;
                                fullRestoration: false;
                                presentation: {
                                    state: "adopted" | "mixed" | "unattempted" | "unsupported_or_stale";
                                    kind: string | null;
                                    source: "alternative" | "archived" | "mixed" | null;
                                    releaseDigest: string | null;
                                    reason: string | null;
                                };
                                sectionReasons: Record<string, string>;
                                review: {
                                    reviewId: string;
                                    digest: string;
                                    epoch: number;
                                    presentation: {
                                        kind: string | null;
                                        releaseDigest: string | null;
                                        source: "alternative" | "archived" | "mixed";
                                    };
                                    completeOrder: boolean;
                                    completeMembership: boolean;
                                    selectedOccurrences: number;
                                    unavailableOccurrenceIds: string[];
                                    mappings: {
                                        sourceSubjectId: string;
                                        targetSubjectId: string | null;
                                        currentSubjectId: string | null;
                                        state: "canonical-changed" | "mapped" | "unresolved";
                                    }[];
                                } | null;
                                mappings: {
                                    sourceSubjectId: string;
                                    targetSubjectId: string | null;
                                    currentSubjectId: string | null;
                                    state: "canonical-changed" | "mapped" | "unresolved";
                                }[];
                                completeOrder: boolean;
                                completeMembership: boolean;
                                pin: {
                                    state: "applied" | "none" | "pending" | "unsupported";
                                    reason: string | null;
                                    reviewedRevision: string | null;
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
        libraryArchiveCollectionRecoveries: {
            ":id": {
                apply: {
                    post: {
                        body: {
                            reviewId: string;
                            digest: string;
                        };
                        params: {
                            id: string;
                        };
                        query: unknown;
                        headers: unknown;
                        response: {
                            200: {
                                uploadId: string;
                                state: "applying" | "cancelled" | "complete" | "expired" | "partial" | "preview" | "reviewed";
                                createdAt: string | null;
                                expiresAt: string;
                                manifest: {
                                    format: "https://rezics.com/formats/library-export";
                                    version: 1;
                                    exportId: string;
                                    capturedAt: string;
                                    expiresAt: string;
                                    privacy: "private";
                                    completeness: "supported-native-facts";
                                    sections: ("anilistEvidence" | "anilistUploads" | "annotations" | "assignments" | "bangumiEvidence" | "bangumiUploads" | "collectionPins" | "collections" | "entries" | "history" | "holdings" | "hostedReading" | "journals" | "labels" | "malEvidence" | "malImports" | "occurrences" | "provenance" | "sessions" | "units" | "vndbEvidence" | "vndbUploads")[];
                                    omissions: {
                                        trash: string;
                                        providerIdentifiers: string;
                                        personalImportEvidence: string;
                                        commerce: string;
                                        publication: string;
                                        reimport: string;
                                    };
                                    fullExport: false;
                                    rows: number;
                                    recordBytes: number;
                                    coverage: "private-library-owner-facts-v1";
                                    sectionTotals: {
                                        [x: string]: {
                                            rows: number;
                                            recordBytes: number;
                                        };
                                        [x: number]: {
                                            rows: number;
                                            recordBytes: number;
                                        };
                                    };
                                } | null;
                                coverage: {
                                    section: "anilistEvidence" | "anilistUploads" | "annotations" | "assignments" | "bangumiEvidence" | "bangumiUploads" | "collectionPins" | "collections" | "entries" | "history" | "holdings" | "hostedReading" | "journals" | "labels" | "malEvidence" | "malImports" | "occurrences" | "provenance" | "sessions" | "units" | "vndbEvidence" | "vndbUploads";
                                    capture: "empty" | "present";
                                    treatment: "requires-explicit-mapping" | "retained-unsupported";
                                    rows: number;
                                    reason: string;
                                }[];
                                sourceRecordCount: number;
                                selectedCollectionId: string | null;
                                selectedOccurrences: number;
                                cancelRequested: boolean;
                                collectionId: string | null;
                                confirmation: {
                                    reviewId: string;
                                    digest: string;
                                } | null;
                                fullRestoration: false;
                                presentation: {
                                    state: "adopted" | "mixed" | "unattempted" | "unsupported_or_stale";
                                    kind: string | null;
                                    source: "alternative" | "archived" | "mixed" | null;
                                    releaseDigest: string | null;
                                    reason: string | null;
                                };
                                pin: {
                                    state: "applied" | "none" | "pending" | "unsupported";
                                    reason: string | null;
                                };
                                sectionReasons: Record<string, string>;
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
        libraryArchiveCollectionRecoveries: {
            ":id": {
                outcomes: {
                    get: {
                        body: unknown;
                        params: {
                            id: string;
                        };
                        query: {
                            limit?: string | number;
                            cursor?: string;
                        };
                        headers: unknown;
                        response: {
                            200: {
                                uploadId: string;
                                state: "applying" | "cancelled" | "complete" | "expired" | "partial" | "preview" | "reviewed";
                                createdAt: string | null;
                                expiresAt: string;
                                manifest: {
                                    format: "https://rezics.com/formats/library-export";
                                    version: 1;
                                    exportId: string;
                                    capturedAt: string;
                                    expiresAt: string;
                                    privacy: "private";
                                    completeness: "supported-native-facts";
                                    sections: ("anilistEvidence" | "anilistUploads" | "annotations" | "assignments" | "bangumiEvidence" | "bangumiUploads" | "collectionPins" | "collections" | "entries" | "history" | "holdings" | "hostedReading" | "journals" | "labels" | "malEvidence" | "malImports" | "occurrences" | "provenance" | "sessions" | "units" | "vndbEvidence" | "vndbUploads")[];
                                    omissions: {
                                        trash: string;
                                        providerIdentifiers: string;
                                        personalImportEvidence: string;
                                        commerce: string;
                                        publication: string;
                                        reimport: string;
                                    };
                                    fullExport: false;
                                    rows: number;
                                    recordBytes: number;
                                    coverage: "private-library-owner-facts-v1";
                                    sectionTotals: {
                                        [x: string]: {
                                            rows: number;
                                            recordBytes: number;
                                        };
                                        [x: number]: {
                                            rows: number;
                                            recordBytes: number;
                                        };
                                    };
                                } | null;
                                coverage: {
                                    section: "anilistEvidence" | "anilistUploads" | "annotations" | "assignments" | "bangumiEvidence" | "bangumiUploads" | "collectionPins" | "collections" | "entries" | "history" | "holdings" | "hostedReading" | "journals" | "labels" | "malEvidence" | "malImports" | "occurrences" | "provenance" | "sessions" | "units" | "vndbEvidence" | "vndbUploads";
                                    capture: "empty" | "present";
                                    treatment: "requires-explicit-mapping" | "retained-unsupported";
                                    rows: number;
                                    reason: string;
                                }[];
                                sourceRecordCount: number;
                                selectedCollectionId: string | null;
                                selectedOccurrences: number;
                                cancelRequested: boolean;
                                collectionId: string | null;
                                confirmation: {
                                    reviewId: string;
                                    digest: string;
                                } | null;
                                fullRestoration: false;
                                presentation: {
                                    state: "adopted" | "mixed" | "unattempted" | "unsupported_or_stale";
                                    kind: string | null;
                                    source: "alternative" | "archived" | "mixed" | null;
                                    releaseDigest: string | null;
                                    reason: string | null;
                                };
                                pin: {
                                    state: "applied" | "none" | "pending" | "unsupported";
                                    reason: string | null;
                                };
                                sectionReasons: Record<string, string>;
                                next: string | null;
                                collection: {
                                    id: string;
                                    visibility: "private";
                                } | null;
                                outcomes: {
                                    sourceOccurrenceId: string;
                                    sourceTarget: {
                                        family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                        id: string;
                                    };
                                    sourceSubjectId: string | null;
                                    target: {
                                        family: "collection" | "conversation" | "post" | "realm" | "subject" | "thread" | "zone";
                                        id: string;
                                    } | null;
                                    targetSubjectId: string | null;
                                    nativeMemberId: string | null;
                                    note: string | null;
                                    notePresent: boolean;
                                    noteValid: boolean;
                                    sourceNoteState: "cleared" | "empty" | "invalid" | "missing" | "value";
                                    orderKey: string;
                                    orderPresent: boolean;
                                    addState: "applied" | "failed" | "pending" | "unresolved" | "unsupported";
                                    noteState: "applied" | "failed" | "pending" | "unsupported";
                                    orderState: "applied" | "failed" | "pending" | "unsupported";
                                    outcomeReason: string | null;
                                    outcome: "applied" | "failed" | "partial" | "pending" | "unresolved" | "unsupported";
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
}, "delete", "/v1/libraryArchiveCollectionRecoveries/:id", import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
    params: import("typebox").TObject<{
        id: import("typebox").TString;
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
            uploadId: import("typebox").TString;
            state: import("typebox").TUnion<[import("typebox").TLiteral<"preview">, import("typebox").TLiteral<"reviewed">, import("typebox").TLiteral<"applying">, import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">, import("typebox").TLiteral<"cancelled">, import("typebox").TLiteral<"expired">]>;
            createdAt: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            expiresAt: import("typebox").TString;
            manifest: import("typebox").TUnion<[import("typebox").TObject<{
                format: import("typebox").TLiteral<"https://rezics.com/formats/library-export">;
                version: import("typebox").TLiteral<1>;
                exportId: import("typebox").TString;
                capturedAt: import("typebox").TString;
                expiresAt: import("typebox").TString;
                privacy: import("typebox").TLiteral<"private">;
                completeness: import("typebox").TLiteral<"supported-native-facts">;
                sections: import("typebox").TArray<import("typebox").TUnion<[import("typebox").TLiteral<"entries">, import("typebox").TLiteral<"labels">, import("typebox").TLiteral<"assignments">, import("typebox").TLiteral<"sessions">, import("typebox").TLiteral<"holdings">, import("typebox").TLiteral<"collections">, import("typebox").TLiteral<"collectionPins">, import("typebox").TLiteral<"bangumiUploads">, import("typebox").TLiteral<"bangumiEvidence">, import("typebox").TLiteral<"malImports">, import("typebox").TLiteral<"units">, import("typebox").TLiteral<"history">, import("typebox").TLiteral<"occurrences">, import("typebox").TLiteral<"malEvidence">, import("typebox").TLiteral<"annotations">, import("typebox").TLiteral<"provenance">, import("typebox").TLiteral<"journals">, import("typebox").TLiteral<"vndbUploads">, import("typebox").TLiteral<"vndbEvidence">, import("typebox").TLiteral<"anilistUploads">, import("typebox").TLiteral<"anilistEvidence">, import("typebox").TLiteral<"hostedReading">]>>;
                omissions: import("typebox").TObject<{
                    trash: import("typebox").TString;
                    providerIdentifiers: import("typebox").TString;
                    personalImportEvidence: import("typebox").TString;
                    commerce: import("typebox").TString;
                    publication: import("typebox").TString;
                    reimport: import("typebox").TString;
                }>;
                fullExport: import("typebox").TLiteral<false>;
                rows: import("typebox").TInteger;
                recordBytes: import("typebox").TInteger;
                coverage: import("typebox").TLiteral<"private-library-owner-facts-v1">;
                sectionTotals: import("typebox").TObject<{
                    [k: string]: import("typebox").TObject<{
                        rows: import("typebox").TInteger;
                        recordBytes: import("typebox").TInteger;
                    }>;
                }>;
            }>, import("typebox").TNull]>;
            coverage: import("typebox").TArray<import("typebox").TObject<{
                section: import("typebox").TUnion<[import("typebox").TLiteral<"entries">, import("typebox").TLiteral<"labels">, import("typebox").TLiteral<"assignments">, import("typebox").TLiteral<"sessions">, import("typebox").TLiteral<"holdings">, import("typebox").TLiteral<"collections">, import("typebox").TLiteral<"collectionPins">, import("typebox").TLiteral<"bangumiUploads">, import("typebox").TLiteral<"bangumiEvidence">, import("typebox").TLiteral<"malImports">, import("typebox").TLiteral<"units">, import("typebox").TLiteral<"history">, import("typebox").TLiteral<"occurrences">, import("typebox").TLiteral<"malEvidence">, import("typebox").TLiteral<"annotations">, import("typebox").TLiteral<"provenance">, import("typebox").TLiteral<"journals">, import("typebox").TLiteral<"vndbUploads">, import("typebox").TLiteral<"vndbEvidence">, import("typebox").TLiteral<"anilistUploads">, import("typebox").TLiteral<"anilistEvidence">, import("typebox").TLiteral<"hostedReading">]>;
                capture: import("typebox").TUnion<[import("typebox").TLiteral<"present">, import("typebox").TLiteral<"empty">]>;
                treatment: import("typebox").TUnion<[import("typebox").TLiteral<"requires-explicit-mapping">, import("typebox").TLiteral<"retained-unsupported">]>;
                rows: import("typebox").TInteger;
                reason: import("typebox").TString;
            }>>;
            sourceRecordCount: import("typebox").TInteger;
            selectedCollectionId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            selectedOccurrences: import("typebox").TInteger;
            cancelRequested: import("typebox").TBoolean;
            collectionId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            confirmation: import("typebox").TUnion<[import("typebox").TObject<{
                reviewId: import("typebox").TString;
                digest: import("typebox").TString;
            }>, import("typebox").TNull]>;
            fullRestoration: import("typebox").TLiteral<false>;
            presentation: import("typebox").TObject<{
                state: import("typebox").TUnion<[import("typebox").TLiteral<"mixed">, import("typebox").TLiteral<"adopted">, import("typebox").TLiteral<"unsupported_or_stale">, import("typebox").TLiteral<"unattempted">]>;
                kind: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                source: import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TLiteral<"mixed">, import("typebox").TLiteral<"archived">, import("typebox").TLiteral<"alternative">]>, import("typebox").TNull]>;
                releaseDigest: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                reason: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            }>;
            pin: import("typebox").TObject<{
                state: import("typebox").TUnion<[import("typebox").TLiteral<"none">, import("typebox").TLiteral<"pending">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unsupported">]>;
                reason: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            }>;
            sectionReasons: import("typebox").TRecord<"^.*$", import("typebox").TString>;
        }>;
    };
    detail: {
        operationId: string;
        'x-action': string;
        'x-exposure': string;
        'x-authority-anchor': string;
        'x-authority-resource-types': string[];
        security: ({
            bearerAuth: never[];
        } | {
            bearerAuth?: never;
        })[];
        'x-body-limit'?: number;
        'x-rate-limit'?: Readonly<{
            family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
            units: 1 | 'commands';
        }>;
    };
}, {}, "/v1/libraryArchiveCollectionRecoveries/:id">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>, {}, ({ request, actor, params: path, admission, job, set }: {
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
            uploadId: string;
            state: "applying" | "cancelled" | "complete" | "expired" | "partial" | "preview" | "reviewed";
            createdAt: string | null;
            expiresAt: string;
            manifest: {
                format: "https://rezics.com/formats/library-export";
                version: 1;
                exportId: string;
                capturedAt: string;
                expiresAt: string;
                privacy: "private";
                completeness: "supported-native-facts";
                sections: ("anilistEvidence" | "anilistUploads" | "annotations" | "assignments" | "bangumiEvidence" | "bangumiUploads" | "collectionPins" | "collections" | "entries" | "history" | "holdings" | "hostedReading" | "journals" | "labels" | "malEvidence" | "malImports" | "occurrences" | "provenance" | "sessions" | "units" | "vndbEvidence" | "vndbUploads")[];
                omissions: {
                    trash: string;
                    providerIdentifiers: string;
                    personalImportEvidence: string;
                    commerce: string;
                    publication: string;
                    reimport: string;
                };
                fullExport: false;
                rows: number;
                recordBytes: number;
                coverage: "private-library-owner-facts-v1";
                sectionTotals: {
                    [x: string]: {
                        rows: number;
                        recordBytes: number;
                    };
                    [x: number]: {
                        rows: number;
                        recordBytes: number;
                    };
                };
            } | null;
            coverage: {
                section: "anilistEvidence" | "anilistUploads" | "annotations" | "assignments" | "bangumiEvidence" | "bangumiUploads" | "collectionPins" | "collections" | "entries" | "history" | "holdings" | "hostedReading" | "journals" | "labels" | "malEvidence" | "malImports" | "occurrences" | "provenance" | "sessions" | "units" | "vndbEvidence" | "vndbUploads";
                capture: "empty" | "present";
                treatment: "requires-explicit-mapping" | "retained-unsupported";
                rows: number;
                reason: string;
            }[];
            sourceRecordCount: number;
            selectedCollectionId: string | null;
            selectedOccurrences: number;
            cancelRequested: boolean;
            collectionId: string | null;
            confirmation: {
                reviewId: string;
                digest: string;
            } | null;
            fullRestoration: false;
            presentation: {
                state: "adopted" | "mixed" | "unattempted" | "unsupported_or_stale";
                kind: string | null;
                source: "alternative" | "archived" | "mixed" | null;
                releaseDigest: string | null;
                reason: string | null;
            };
            pin: {
                state: "applied" | "none" | "pending" | "unsupported";
                reason: string | null;
            };
            sectionReasons: Record<string, string>;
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
            uploadId: string;
            state: "applying" | "cancelled" | "complete" | "expired" | "partial" | "preview" | "reviewed";
            createdAt: string | null;
            expiresAt: string;
            manifest: {
                format: "https://rezics.com/formats/library-export";
                version: 1;
                exportId: string;
                capturedAt: string;
                expiresAt: string;
                privacy: "private";
                completeness: "supported-native-facts";
                sections: ("anilistEvidence" | "anilistUploads" | "annotations" | "assignments" | "bangumiEvidence" | "bangumiUploads" | "collectionPins" | "collections" | "entries" | "history" | "holdings" | "hostedReading" | "journals" | "labels" | "malEvidence" | "malImports" | "occurrences" | "provenance" | "sessions" | "units" | "vndbEvidence" | "vndbUploads")[];
                omissions: {
                    trash: string;
                    providerIdentifiers: string;
                    personalImportEvidence: string;
                    commerce: string;
                    publication: string;
                    reimport: string;
                };
                fullExport: false;
                rows: number;
                recordBytes: number;
                coverage: "private-library-owner-facts-v1";
                sectionTotals: {
                    [x: string]: {
                        rows: number;
                        recordBytes: number;
                    };
                    [x: number]: {
                        rows: number;
                        recordBytes: number;
                    };
                };
            } | null;
            coverage: {
                section: "anilistEvidence" | "anilistUploads" | "annotations" | "assignments" | "bangumiEvidence" | "bangumiUploads" | "collectionPins" | "collections" | "entries" | "history" | "holdings" | "hostedReading" | "journals" | "labels" | "malEvidence" | "malImports" | "occurrences" | "provenance" | "sessions" | "units" | "vndbEvidence" | "vndbUploads";
                capture: "empty" | "present";
                treatment: "requires-explicit-mapping" | "retained-unsupported";
                rows: number;
                reason: string;
            }[];
            sourceRecordCount: number;
            selectedCollectionId: string | null;
            selectedOccurrences: number;
            cancelRequested: boolean;
            collectionId: string | null;
            confirmation: {
                reviewId: string;
                digest: string;
            } | null;
            fullRestoration: false;
            presentation: {
                state: "adopted" | "mixed" | "unattempted" | "unsupported_or_stale";
                kind: string | null;
                source: "alternative" | "archived" | "mixed" | null;
                releaseDigest: string | null;
                reason: string | null;
            };
            pin: {
                state: "applied" | "none" | "pending" | "unsupported";
                reason: string | null;
            };
            sectionReasons: Record<string, string>;
        };
    }>;
    defer: (fn: import("elysia/types").AfterResponseHandler<NoInfer<import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
        params: import("typebox").TObject<{
            id: import("typebox").TString;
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
                uploadId: import("typebox").TString;
                state: import("typebox").TUnion<[import("typebox").TLiteral<"preview">, import("typebox").TLiteral<"reviewed">, import("typebox").TLiteral<"applying">, import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">, import("typebox").TLiteral<"cancelled">, import("typebox").TLiteral<"expired">]>;
                createdAt: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                expiresAt: import("typebox").TString;
                manifest: import("typebox").TUnion<[import("typebox").TObject<{
                    format: import("typebox").TLiteral<"https://rezics.com/formats/library-export">;
                    version: import("typebox").TLiteral<1>;
                    exportId: import("typebox").TString;
                    capturedAt: import("typebox").TString;
                    expiresAt: import("typebox").TString;
                    privacy: import("typebox").TLiteral<"private">;
                    completeness: import("typebox").TLiteral<"supported-native-facts">;
                    sections: import("typebox").TArray<import("typebox").TUnion<[import("typebox").TLiteral<"entries">, import("typebox").TLiteral<"labels">, import("typebox").TLiteral<"assignments">, import("typebox").TLiteral<"sessions">, import("typebox").TLiteral<"holdings">, import("typebox").TLiteral<"collections">, import("typebox").TLiteral<"collectionPins">, import("typebox").TLiteral<"bangumiUploads">, import("typebox").TLiteral<"bangumiEvidence">, import("typebox").TLiteral<"malImports">, import("typebox").TLiteral<"units">, import("typebox").TLiteral<"history">, import("typebox").TLiteral<"occurrences">, import("typebox").TLiteral<"malEvidence">, import("typebox").TLiteral<"annotations">, import("typebox").TLiteral<"provenance">, import("typebox").TLiteral<"journals">, import("typebox").TLiteral<"vndbUploads">, import("typebox").TLiteral<"vndbEvidence">, import("typebox").TLiteral<"anilistUploads">, import("typebox").TLiteral<"anilistEvidence">, import("typebox").TLiteral<"hostedReading">]>>;
                    omissions: import("typebox").TObject<{
                        trash: import("typebox").TString;
                        providerIdentifiers: import("typebox").TString;
                        personalImportEvidence: import("typebox").TString;
                        commerce: import("typebox").TString;
                        publication: import("typebox").TString;
                        reimport: import("typebox").TString;
                    }>;
                    fullExport: import("typebox").TLiteral<false>;
                    rows: import("typebox").TInteger;
                    recordBytes: import("typebox").TInteger;
                    coverage: import("typebox").TLiteral<"private-library-owner-facts-v1">;
                    sectionTotals: import("typebox").TObject<{
                        [k: string]: import("typebox").TObject<{
                            rows: import("typebox").TInteger;
                            recordBytes: import("typebox").TInteger;
                        }>;
                    }>;
                }>, import("typebox").TNull]>;
                coverage: import("typebox").TArray<import("typebox").TObject<{
                    section: import("typebox").TUnion<[import("typebox").TLiteral<"entries">, import("typebox").TLiteral<"labels">, import("typebox").TLiteral<"assignments">, import("typebox").TLiteral<"sessions">, import("typebox").TLiteral<"holdings">, import("typebox").TLiteral<"collections">, import("typebox").TLiteral<"collectionPins">, import("typebox").TLiteral<"bangumiUploads">, import("typebox").TLiteral<"bangumiEvidence">, import("typebox").TLiteral<"malImports">, import("typebox").TLiteral<"units">, import("typebox").TLiteral<"history">, import("typebox").TLiteral<"occurrences">, import("typebox").TLiteral<"malEvidence">, import("typebox").TLiteral<"annotations">, import("typebox").TLiteral<"provenance">, import("typebox").TLiteral<"journals">, import("typebox").TLiteral<"vndbUploads">, import("typebox").TLiteral<"vndbEvidence">, import("typebox").TLiteral<"anilistUploads">, import("typebox").TLiteral<"anilistEvidence">, import("typebox").TLiteral<"hostedReading">]>;
                    capture: import("typebox").TUnion<[import("typebox").TLiteral<"present">, import("typebox").TLiteral<"empty">]>;
                    treatment: import("typebox").TUnion<[import("typebox").TLiteral<"requires-explicit-mapping">, import("typebox").TLiteral<"retained-unsupported">]>;
                    rows: import("typebox").TInteger;
                    reason: import("typebox").TString;
                }>>;
                sourceRecordCount: import("typebox").TInteger;
                selectedCollectionId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                selectedOccurrences: import("typebox").TInteger;
                cancelRequested: import("typebox").TBoolean;
                collectionId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                confirmation: import("typebox").TUnion<[import("typebox").TObject<{
                    reviewId: import("typebox").TString;
                    digest: import("typebox").TString;
                }>, import("typebox").TNull]>;
                fullRestoration: import("typebox").TLiteral<false>;
                presentation: import("typebox").TObject<{
                    state: import("typebox").TUnion<[import("typebox").TLiteral<"mixed">, import("typebox").TLiteral<"adopted">, import("typebox").TLiteral<"unsupported_or_stale">, import("typebox").TLiteral<"unattempted">]>;
                    kind: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    source: import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TLiteral<"mixed">, import("typebox").TLiteral<"archived">, import("typebox").TLiteral<"alternative">]>, import("typebox").TNull]>;
                    releaseDigest: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    reason: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                }>;
                pin: import("typebox").TObject<{
                    state: import("typebox").TUnion<[import("typebox").TLiteral<"none">, import("typebox").TLiteral<"pending">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unsupported">]>;
                    reason: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                }>;
                sectionReasons: import("typebox").TRecord<"^.*$", import("typebox").TString>;
            }>;
        };
        detail: {
            operationId: string;
            'x-action': string;
            'x-exposure': string;
            'x-authority-anchor': string;
            'x-authority-resource-types': string[];
            security: ({
                bearerAuth: never[];
            } | {
                bearerAuth?: never;
            })[];
            'x-body-limit'?: number;
            'x-rate-limit'?: Readonly<{
                family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
                units: 1 | 'commands';
            }>;
        };
    }, {}, "/v1/libraryArchiveCollectionRecoveries/:id">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>>, NoInfer<import("elysia").DefaultSingleton & {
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
}) => Promise<{
    uploadId: string;
    state: "applying" | "cancelled" | "complete" | "expired" | "partial" | "preview" | "reviewed";
    createdAt: string | null;
    expiresAt: string;
    manifest: {
        format: "https://rezics.com/formats/library-export";
        version: 1;
        exportId: string;
        capturedAt: string;
        expiresAt: string;
        privacy: "private";
        completeness: "supported-native-facts";
        sections: ("anilistEvidence" | "anilistUploads" | "annotations" | "assignments" | "bangumiEvidence" | "bangumiUploads" | "collectionPins" | "collections" | "entries" | "history" | "holdings" | "hostedReading" | "journals" | "labels" | "malEvidence" | "malImports" | "occurrences" | "provenance" | "sessions" | "units" | "vndbEvidence" | "vndbUploads")[];
        omissions: {
            trash: string;
            providerIdentifiers: string;
            personalImportEvidence: string;
            commerce: string;
            publication: string;
            reimport: string;
        };
        fullExport: false;
        rows: number;
        recordBytes: number;
        coverage: "private-library-owner-facts-v1";
        sectionTotals: {
            [x: string]: {
                rows: number;
                recordBytes: number;
            };
            [x: number]: {
                rows: number;
                recordBytes: number;
            };
        };
    } | null;
    coverage: {
        section: "anilistEvidence" | "anilistUploads" | "annotations" | "assignments" | "bangumiEvidence" | "bangumiUploads" | "collectionPins" | "collections" | "entries" | "history" | "holdings" | "hostedReading" | "journals" | "labels" | "malEvidence" | "malImports" | "occurrences" | "provenance" | "sessions" | "units" | "vndbEvidence" | "vndbUploads";
        capture: "empty" | "present";
        treatment: "requires-explicit-mapping" | "retained-unsupported";
        rows: number;
        reason: string;
    }[];
    sourceRecordCount: number;
    selectedCollectionId: string | null;
    selectedOccurrences: number;
    cancelRequested: boolean;
    collectionId: string | null;
    confirmation: {
        reviewId: string;
        digest: string;
    } | null;
    fullRestoration: false;
    presentation: {
        state: "adopted" | "mixed" | "unattempted" | "unsupported_or_stale";
        kind: string | null;
        source: "alternative" | "archived" | "mixed" | null;
        releaseDigest: string | null;
        reason: string | null;
    };
    pin: {
        state: "applied" | "none" | "pending" | "unsupported";
        reason: string | null;
    };
    sectionReasons: Record<string, string>;
}>, {
    params: import("typebox").TObject<{
        id: import("typebox").TString;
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
            uploadId: import("typebox").TString;
            state: import("typebox").TUnion<[import("typebox").TLiteral<"preview">, import("typebox").TLiteral<"reviewed">, import("typebox").TLiteral<"applying">, import("typebox").TLiteral<"complete">, import("typebox").TLiteral<"partial">, import("typebox").TLiteral<"cancelled">, import("typebox").TLiteral<"expired">]>;
            createdAt: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            expiresAt: import("typebox").TString;
            manifest: import("typebox").TUnion<[import("typebox").TObject<{
                format: import("typebox").TLiteral<"https://rezics.com/formats/library-export">;
                version: import("typebox").TLiteral<1>;
                exportId: import("typebox").TString;
                capturedAt: import("typebox").TString;
                expiresAt: import("typebox").TString;
                privacy: import("typebox").TLiteral<"private">;
                completeness: import("typebox").TLiteral<"supported-native-facts">;
                sections: import("typebox").TArray<import("typebox").TUnion<[import("typebox").TLiteral<"entries">, import("typebox").TLiteral<"labels">, import("typebox").TLiteral<"assignments">, import("typebox").TLiteral<"sessions">, import("typebox").TLiteral<"holdings">, import("typebox").TLiteral<"collections">, import("typebox").TLiteral<"collectionPins">, import("typebox").TLiteral<"bangumiUploads">, import("typebox").TLiteral<"bangumiEvidence">, import("typebox").TLiteral<"malImports">, import("typebox").TLiteral<"units">, import("typebox").TLiteral<"history">, import("typebox").TLiteral<"occurrences">, import("typebox").TLiteral<"malEvidence">, import("typebox").TLiteral<"annotations">, import("typebox").TLiteral<"provenance">, import("typebox").TLiteral<"journals">, import("typebox").TLiteral<"vndbUploads">, import("typebox").TLiteral<"vndbEvidence">, import("typebox").TLiteral<"anilistUploads">, import("typebox").TLiteral<"anilistEvidence">, import("typebox").TLiteral<"hostedReading">]>>;
                omissions: import("typebox").TObject<{
                    trash: import("typebox").TString;
                    providerIdentifiers: import("typebox").TString;
                    personalImportEvidence: import("typebox").TString;
                    commerce: import("typebox").TString;
                    publication: import("typebox").TString;
                    reimport: import("typebox").TString;
                }>;
                fullExport: import("typebox").TLiteral<false>;
                rows: import("typebox").TInteger;
                recordBytes: import("typebox").TInteger;
                coverage: import("typebox").TLiteral<"private-library-owner-facts-v1">;
                sectionTotals: import("typebox").TObject<{
                    [k: string]: import("typebox").TObject<{
                        rows: import("typebox").TInteger;
                        recordBytes: import("typebox").TInteger;
                    }>;
                }>;
            }>, import("typebox").TNull]>;
            coverage: import("typebox").TArray<import("typebox").TObject<{
                section: import("typebox").TUnion<[import("typebox").TLiteral<"entries">, import("typebox").TLiteral<"labels">, import("typebox").TLiteral<"assignments">, import("typebox").TLiteral<"sessions">, import("typebox").TLiteral<"holdings">, import("typebox").TLiteral<"collections">, import("typebox").TLiteral<"collectionPins">, import("typebox").TLiteral<"bangumiUploads">, import("typebox").TLiteral<"bangumiEvidence">, import("typebox").TLiteral<"malImports">, import("typebox").TLiteral<"units">, import("typebox").TLiteral<"history">, import("typebox").TLiteral<"occurrences">, import("typebox").TLiteral<"malEvidence">, import("typebox").TLiteral<"annotations">, import("typebox").TLiteral<"provenance">, import("typebox").TLiteral<"journals">, import("typebox").TLiteral<"vndbUploads">, import("typebox").TLiteral<"vndbEvidence">, import("typebox").TLiteral<"anilistUploads">, import("typebox").TLiteral<"anilistEvidence">, import("typebox").TLiteral<"hostedReading">]>;
                capture: import("typebox").TUnion<[import("typebox").TLiteral<"present">, import("typebox").TLiteral<"empty">]>;
                treatment: import("typebox").TUnion<[import("typebox").TLiteral<"requires-explicit-mapping">, import("typebox").TLiteral<"retained-unsupported">]>;
                rows: import("typebox").TInteger;
                reason: import("typebox").TString;
            }>>;
            sourceRecordCount: import("typebox").TInteger;
            selectedCollectionId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            selectedOccurrences: import("typebox").TInteger;
            cancelRequested: import("typebox").TBoolean;
            collectionId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            confirmation: import("typebox").TUnion<[import("typebox").TObject<{
                reviewId: import("typebox").TString;
                digest: import("typebox").TString;
            }>, import("typebox").TNull]>;
            fullRestoration: import("typebox").TLiteral<false>;
            presentation: import("typebox").TObject<{
                state: import("typebox").TUnion<[import("typebox").TLiteral<"mixed">, import("typebox").TLiteral<"adopted">, import("typebox").TLiteral<"unsupported_or_stale">, import("typebox").TLiteral<"unattempted">]>;
                kind: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                source: import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TLiteral<"mixed">, import("typebox").TLiteral<"archived">, import("typebox").TLiteral<"alternative">]>, import("typebox").TNull]>;
                releaseDigest: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                reason: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            }>;
            pin: import("typebox").TObject<{
                state: import("typebox").TUnion<[import("typebox").TLiteral<"none">, import("typebox").TLiteral<"pending">, import("typebox").TLiteral<"applied">, import("typebox").TLiteral<"unsupported">]>;
                reason: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            }>;
            sectionReasons: import("typebox").TRecord<"^.*$", import("typebox").TString>;
        }>;
    };
    detail: {
        operationId: string;
        'x-action': string;
        'x-exposure': string;
        'x-authority-anchor': string;
        'x-authority-resource-types': string[];
        security: ({
            bearerAuth: never[];
        } | {
            bearerAuth?: never;
        })[];
        'x-body-limit'?: number;
        'x-rate-limit'?: Readonly<{
            family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
            units: 1 | 'commands';
        }>;
    };
}>;
