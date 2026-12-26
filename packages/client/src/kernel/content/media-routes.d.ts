import type { OwnMediaDependencies } from './own-media.ts';
import { type createApp } from '../http/route-metadata.ts';
import { type MediaDependencies } from './media.ts';
export type Dependencies = MediaDependencies & OwnMediaDependencies & {
    routeKey: Uint8Array;
};
export declare function mediaRoutes(app: ReturnType<typeof createApp>, dependencies: Dependencies): import("elysia/types").AddRoute<"", "local", import("elysia").DefaultSingleton, {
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
        zones: {
            ":id": {
                media: {
                    post: {
                        body: {
                            mediaType: "image/avif" | "image/gif" | "image/jpeg" | "image/png" | "image/webp";
                            byteCount: number;
                            sha256?: string;
                            purpose: "zone-avatar" | "zone-header-artwork";
                        };
                        params: {
                            id: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            201: {
                                media: {
                                    id: string;
                                    state: "available" | "erased" | "rejected" | "reserved" | "uploaded";
                                    byteCount: number;
                                    mediaType: string;
                                    sha256: string | null;
                                    containerId: string;
                                    uploaderId: string;
                                    key: string;
                                    reservationRequestId: string;
                                } | {
                                    id: string;
                                    state: "available" | "erased" | "rejected" | "reserved" | "uploaded";
                                    byteCount: number;
                                    mediaType: string;
                                    sha256: string | null;
                                    containerId: string;
                                    uploaderId: string;
                                    key: string;
                                    reservationRequestId: string;
                                    purpose: "avatar" | "knowledge-image" | "manuscript-image" | "realm-banner" | "realm-icon" | "zone-avatar" | "zone-header-artwork";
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
        };
    };
} & {
    v1: {
        media: {
            get: {
                body: unknown;
                params: {};
                query: {
                    cursor?: string;
                };
                headers: unknown;
                response: {
                    200: {
                        availability: "available";
                        entries: {
                            id: string;
                            purpose: "avatar" | "cover" | "knowledge-image" | "manuscript-image" | "post-image" | "realm-banner" | "realm-icon" | "zone-avatar" | "zone-header-artwork";
                            state: "available" | "erased" | "rejected" | "reserved" | "uploaded";
                            declaredMediaType: string | null;
                            actualMediaType: string | null;
                            declaredByteCount: number | null;
                            actualByteCount: number | null;
                            createdAt: string;
                            claimedAt: string | null;
                            collectionPending: boolean;
                            takenDown: boolean;
                            container: {
                                id: string;
                                kind: "account" | "post" | "realm" | "thread";
                            } | null;
                            actions: {
                                read: {
                                    operationId: "media.authorize_download";
                                    variants: string[];
                                    recheckAtUse: true;
                                } | null;
                                remove: {
                                    operationId: string;
                                } | null;
                                resume: {
                                    operationId: "media.read_reservation";
                                    mode: "processing" | "same-reservation";
                                    requiresOriginalFile: true;
                                } | null;
                                retry: {
                                    operationId: "media.create";
                                    guidance: "choose-new-file";
                                } | null;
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
} & {
    v1: {
        media: {
            presentations: {
                post: {
                    body: {
                        knowledge?: {
                            representation: "authoring";
                            documentId: string;
                            revisionId: string;
                            sourceSha256: string;
                        } | {
                            representation: "public";
                            documentId: string;
                            revisionId: string;
                            sourceSha256: string;
                            publicationId: string;
                        };
                        manuscript?: {
                            catalogueId: string;
                            documentId: string;
                            revisionId: string;
                            sha256: string;
                        } | {
                            catalogueId: string;
                            documentId: string;
                            revisionId: string;
                            sha256: string;
                            publicationId: string;
                            occurrenceId: string;
                            language?: string;
                        };
                        ids: string[];
                    };
                    params: {};
                    query: unknown;
                    headers: unknown;
                    response: {
                        200: Readonly<{
                            images: readonly import("./media-presentation.ts").DocumentImagePresentation[];
                        }>;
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
    };
} & {
    v1: {
        media: {
            post: {
                body: {
                    mediaType: "image/avif" | "image/gif" | "image/jpeg" | "image/png" | "image/webp";
                    byteCount: number;
                    sha256?: string;
                    containerId: string;
                    purpose: "avatar" | "knowledge-image" | "manuscript-image" | "post-image";
                } | {
                    mediaType: "image/avif" | "image/gif" | "image/jpeg" | "image/png" | "image/webp";
                    byteCount: number;
                    sha256?: string;
                    newThread: {
                        placeId: string;
                        subjectId?: string;
                        idempotencyKey: string;
                    };
                    purpose: "post-image";
                };
                params: {};
                query: unknown;
                headers: {
                    "idempotency-key": string;
                };
                response: {
                    201: {
                        media: {
                            id: string;
                            state: "available" | "erased" | "rejected" | "reserved" | "uploaded";
                            byteCount: number;
                            mediaType: string;
                            sha256: string | null;
                            containerId: string;
                            uploaderId: string;
                            key: string;
                            reservationRequestId: string;
                        } | {
                            id: string;
                            state: "available" | "erased" | "rejected" | "reserved" | "uploaded";
                            byteCount: number;
                            mediaType: string;
                            sha256: string | null;
                            containerId: string;
                            uploaderId: string;
                            key: string;
                            reservationRequestId: string;
                            purpose: "avatar" | "knowledge-image" | "manuscript-image" | "realm-banner" | "realm-icon" | "zone-avatar" | "zone-header-artwork";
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
} & {
    v1: {
        realms: {
            ":realmId": {
                media: {
                    post: {
                        body: {
                            mediaType: "image/avif" | "image/gif" | "image/jpeg" | "image/png" | "image/webp";
                            byteCount: number;
                            sha256?: string;
                            purpose: "realm-banner" | "realm-icon";
                        };
                        params: {
                            realmId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            201: {
                                media: {
                                    id: string;
                                    state: "available" | "erased" | "rejected" | "reserved" | "uploaded";
                                    byteCount: number;
                                    mediaType: string;
                                    sha256: string | null;
                                    containerId: string;
                                    uploaderId: string;
                                    key: string;
                                    reservationRequestId: string;
                                } | {
                                    id: string;
                                    state: "available" | "erased" | "rejected" | "reserved" | "uploaded";
                                    byteCount: number;
                                    mediaType: string;
                                    sha256: string | null;
                                    containerId: string;
                                    uploaderId: string;
                                    key: string;
                                    reservationRequestId: string;
                                    purpose: "avatar" | "knowledge-image" | "manuscript-image" | "realm-banner" | "realm-icon" | "zone-avatar" | "zone-header-artwork";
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
        };
    };
} & {
    v1: {
        media: {
            "avatar-upload-advice": {
                get: {
                    body: unknown;
                    params: {};
                    query: object;
                    headers: unknown;
                    response: {
                        200: {
                            viewerState: "signed_in";
                            viewer: {
                                accountId: string;
                            };
                            target: {
                                containerId: string;
                                purpose: "avatar";
                            };
                            constraints: {
                                mediaTypes: ["image/avif", "image/gif", "image/jpeg", "image/png", "image/webp"];
                                maxByteCount: 20971520;
                            };
                            allowedActions: [] | ["upload"];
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
    };
} & {
    v1: {
        media: {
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
                            media: {
                                id: string;
                                state: "available" | "erased" | "rejected" | "reserved" | "uploaded";
                                byteCount: number;
                                mediaType: string;
                                sha256: string | null;
                                containerId: string;
                                uploaderId: string;
                                key: string;
                                reservationRequestId: string;
                            } | {
                                id: string;
                                state: "available" | "erased" | "rejected" | "reserved" | "uploaded";
                                byteCount: number;
                                mediaType: string;
                                sha256: string | null;
                                containerId: string;
                                uploaderId: string;
                                key: string;
                                reservationRequestId: string;
                                purpose: "avatar" | "knowledge-image" | "manuscript-image" | "realm-banner" | "realm-icon" | "zone-avatar" | "zone-header-artwork";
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
    };
} & {
    v1: {
        media: {
            ":id": {
                $complete: {
                    post: {
                        body: {
                            containerId: string;
                            reservationRequestId: string;
                            byteCount: number;
                            sha256: string;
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
                                media: {
                                    id: string;
                                    state: "uploaded";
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
        };
    };
} & {
    v1: {
        media: {
            ":id": {
                delete: {
                    body: unknown;
                    params: {
                        id: string;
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
}, "get", "/v1/media/:id/$authorizeDownload", import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
    params: import("typebox").TObject<{
        id: import("typebox").TString;
    }>;
    query: {
        '~standard': {
            version: 1;
            vendor: string;
            types: {
                input: {
                    variant: string;
                    knowledgeRepresentation?: "authoring" | "public";
                    knowledgeDocumentId?: string;
                    knowledgeRevisionId?: string;
                    knowledgeSourceSha256?: string;
                    knowledgePublicationId?: string;
                    manuscriptCatalogueId?: string;
                    manuscriptDocumentId?: string;
                    manuscriptRevisionId?: string;
                    manuscriptSha256?: string;
                    manuscriptPublicationId?: string;
                    manuscriptOccurrenceId?: string;
                    manuscriptLanguage?: string;
                };
                output: {
                    variant: string;
                    knowledgeRepresentation?: "authoring" | "public";
                    knowledgeDocumentId?: string;
                    knowledgeRevisionId?: string;
                    knowledgeSourceSha256?: string;
                    knowledgePublicationId?: string;
                    manuscriptCatalogueId?: string;
                    manuscriptDocumentId?: string;
                    manuscriptRevisionId?: string;
                    manuscriptSha256?: string;
                    manuscriptPublicationId?: string;
                    manuscriptOccurrenceId?: string;
                    manuscriptLanguage?: string;
                };
            } | undefined;
            validate(value: unknown): {
                value: {
                    variant: string;
                    knowledgeRepresentation?: "authoring" | "public";
                    knowledgeDocumentId?: string;
                    knowledgeRevisionId?: string;
                    knowledgeSourceSha256?: string;
                    knowledgePublicationId?: string;
                    manuscriptCatalogueId?: string;
                    manuscriptDocumentId?: string;
                    manuscriptRevisionId?: string;
                    manuscriptSha256?: string;
                    manuscriptPublicationId?: string;
                    manuscriptOccurrenceId?: string;
                    manuscriptLanguage?: string;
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
                    variant: import("typebox").TString;
                    knowledgeRepresentation: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TLiteral<"authoring">, import("typebox").TLiteral<"public">]>>;
                    knowledgeDocumentId: import("typebox").TOptional<import("typebox").TString>;
                    knowledgeRevisionId: import("typebox").TOptional<import("typebox").TString>;
                    knowledgeSourceSha256: import("typebox").TOptional<import("typebox").TString>;
                    knowledgePublicationId: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptCatalogueId: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptDocumentId: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptRevisionId: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptSha256: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptPublicationId: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptOccurrenceId: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptLanguage: import("typebox").TOptional<import("typebox").TString>;
                }>;
                output: () => import("typebox").TObject<{
                    variant: import("typebox").TString;
                    knowledgeRepresentation: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TLiteral<"authoring">, import("typebox").TLiteral<"public">]>>;
                    knowledgeDocumentId: import("typebox").TOptional<import("typebox").TString>;
                    knowledgeRevisionId: import("typebox").TOptional<import("typebox").TString>;
                    knowledgeSourceSha256: import("typebox").TOptional<import("typebox").TString>;
                    knowledgePublicationId: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptCatalogueId: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptDocumentId: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptRevisionId: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptSha256: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptPublicationId: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptOccurrenceId: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptLanguage: import("typebox").TOptional<import("typebox").TString>;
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
        200: {
            '~standard': {
                version: 1;
                vendor: string;
                types: {
                    input: {
                        allowed: true;
                        key: string;
                        sha256: string;
                        mediaType: string;
                        byteCount: number;
                        publicCache: false;
                        cacheControl: "private, no-cache" | "private, no-store";
                    };
                    output: {
                        allowed: true;
                        key: string;
                        sha256: string;
                        mediaType: string;
                        byteCount: number;
                        publicCache: false;
                        cacheControl: "private, no-cache" | "private, no-store";
                    };
                } | undefined;
                validate(value: unknown): {
                    value: {
                        allowed: true;
                        key: string;
                        sha256: string;
                        mediaType: string;
                        byteCount: number;
                        publicCache: false;
                        cacheControl: "private, no-cache" | "private, no-store";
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
                        allowed: import("typebox").TLiteral<true>;
                        key: import("typebox").TString;
                        sha256: import("typebox").TString;
                        mediaType: import("typebox").TString;
                        byteCount: import("typebox").TInteger;
                        publicCache: import("typebox").TLiteral<false>;
                        cacheControl: import("typebox").TUnion<[import("typebox").TLiteral<"private, no-cache">, import("typebox").TLiteral<"private, no-store">]>;
                    }>;
                    output: () => import("typebox").TObject<{
                        allowed: import("typebox").TLiteral<true>;
                        key: import("typebox").TString;
                        sha256: import("typebox").TString;
                        mediaType: import("typebox").TString;
                        byteCount: import("typebox").TInteger;
                        publicCache: import("typebox").TLiteral<false>;
                        cacheControl: import("typebox").TUnion<[import("typebox").TLiteral<"private, no-cache">, import("typebox").TLiteral<"private, no-store">]>;
                    }>;
                };
            };
        } & {
            headers: {
                "rezics-session-token": import("typebox").TString;
            };
        };
    };
    detail: {
        operationId: string;
        'x-exposure': string;
        'x-action': string;
        security: {}[];
    };
}, {}, "/v1/media/:id/$authorizeDownload">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>, {}, ({ params: { id }, query, actor, admission, job, set }: {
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
            allowed: true;
            key: string;
            sha256: string;
            mediaType: string;
            byteCount: number;
            publicCache: false;
            cacheControl: "private, no-cache" | "private, no-store";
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
            allowed: true;
            key: string;
            sha256: string;
            mediaType: string;
            byteCount: number;
            publicCache: false;
            cacheControl: "private, no-cache" | "private, no-store";
        };
    }>;
    defer: (fn: import("elysia/types").AfterResponseHandler<NoInfer<import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
        params: import("typebox").TObject<{
            id: import("typebox").TString;
        }>;
        query: {
            '~standard': {
                version: 1;
                vendor: string;
                types: {
                    input: {
                        variant: string;
                        knowledgeRepresentation?: "authoring" | "public";
                        knowledgeDocumentId?: string;
                        knowledgeRevisionId?: string;
                        knowledgeSourceSha256?: string;
                        knowledgePublicationId?: string;
                        manuscriptCatalogueId?: string;
                        manuscriptDocumentId?: string;
                        manuscriptRevisionId?: string;
                        manuscriptSha256?: string;
                        manuscriptPublicationId?: string;
                        manuscriptOccurrenceId?: string;
                        manuscriptLanguage?: string;
                    };
                    output: {
                        variant: string;
                        knowledgeRepresentation?: "authoring" | "public";
                        knowledgeDocumentId?: string;
                        knowledgeRevisionId?: string;
                        knowledgeSourceSha256?: string;
                        knowledgePublicationId?: string;
                        manuscriptCatalogueId?: string;
                        manuscriptDocumentId?: string;
                        manuscriptRevisionId?: string;
                        manuscriptSha256?: string;
                        manuscriptPublicationId?: string;
                        manuscriptOccurrenceId?: string;
                        manuscriptLanguage?: string;
                    };
                } | undefined;
                validate(value: unknown): {
                    value: {
                        variant: string;
                        knowledgeRepresentation?: "authoring" | "public";
                        knowledgeDocumentId?: string;
                        knowledgeRevisionId?: string;
                        knowledgeSourceSha256?: string;
                        knowledgePublicationId?: string;
                        manuscriptCatalogueId?: string;
                        manuscriptDocumentId?: string;
                        manuscriptRevisionId?: string;
                        manuscriptSha256?: string;
                        manuscriptPublicationId?: string;
                        manuscriptOccurrenceId?: string;
                        manuscriptLanguage?: string;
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
                        variant: import("typebox").TString;
                        knowledgeRepresentation: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TLiteral<"authoring">, import("typebox").TLiteral<"public">]>>;
                        knowledgeDocumentId: import("typebox").TOptional<import("typebox").TString>;
                        knowledgeRevisionId: import("typebox").TOptional<import("typebox").TString>;
                        knowledgeSourceSha256: import("typebox").TOptional<import("typebox").TString>;
                        knowledgePublicationId: import("typebox").TOptional<import("typebox").TString>;
                        manuscriptCatalogueId: import("typebox").TOptional<import("typebox").TString>;
                        manuscriptDocumentId: import("typebox").TOptional<import("typebox").TString>;
                        manuscriptRevisionId: import("typebox").TOptional<import("typebox").TString>;
                        manuscriptSha256: import("typebox").TOptional<import("typebox").TString>;
                        manuscriptPublicationId: import("typebox").TOptional<import("typebox").TString>;
                        manuscriptOccurrenceId: import("typebox").TOptional<import("typebox").TString>;
                        manuscriptLanguage: import("typebox").TOptional<import("typebox").TString>;
                    }>;
                    output: () => import("typebox").TObject<{
                        variant: import("typebox").TString;
                        knowledgeRepresentation: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TLiteral<"authoring">, import("typebox").TLiteral<"public">]>>;
                        knowledgeDocumentId: import("typebox").TOptional<import("typebox").TString>;
                        knowledgeRevisionId: import("typebox").TOptional<import("typebox").TString>;
                        knowledgeSourceSha256: import("typebox").TOptional<import("typebox").TString>;
                        knowledgePublicationId: import("typebox").TOptional<import("typebox").TString>;
                        manuscriptCatalogueId: import("typebox").TOptional<import("typebox").TString>;
                        manuscriptDocumentId: import("typebox").TOptional<import("typebox").TString>;
                        manuscriptRevisionId: import("typebox").TOptional<import("typebox").TString>;
                        manuscriptSha256: import("typebox").TOptional<import("typebox").TString>;
                        manuscriptPublicationId: import("typebox").TOptional<import("typebox").TString>;
                        manuscriptOccurrenceId: import("typebox").TOptional<import("typebox").TString>;
                        manuscriptLanguage: import("typebox").TOptional<import("typebox").TString>;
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
            200: {
                '~standard': {
                    version: 1;
                    vendor: string;
                    types: {
                        input: {
                            allowed: true;
                            key: string;
                            sha256: string;
                            mediaType: string;
                            byteCount: number;
                            publicCache: false;
                            cacheControl: "private, no-cache" | "private, no-store";
                        };
                        output: {
                            allowed: true;
                            key: string;
                            sha256: string;
                            mediaType: string;
                            byteCount: number;
                            publicCache: false;
                            cacheControl: "private, no-cache" | "private, no-store";
                        };
                    } | undefined;
                    validate(value: unknown): {
                        value: {
                            allowed: true;
                            key: string;
                            sha256: string;
                            mediaType: string;
                            byteCount: number;
                            publicCache: false;
                            cacheControl: "private, no-cache" | "private, no-store";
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
                            allowed: import("typebox").TLiteral<true>;
                            key: import("typebox").TString;
                            sha256: import("typebox").TString;
                            mediaType: import("typebox").TString;
                            byteCount: import("typebox").TInteger;
                            publicCache: import("typebox").TLiteral<false>;
                            cacheControl: import("typebox").TUnion<[import("typebox").TLiteral<"private, no-cache">, import("typebox").TLiteral<"private, no-store">]>;
                        }>;
                        output: () => import("typebox").TObject<{
                            allowed: import("typebox").TLiteral<true>;
                            key: import("typebox").TString;
                            sha256: import("typebox").TString;
                            mediaType: import("typebox").TString;
                            byteCount: import("typebox").TInteger;
                            publicCache: import("typebox").TLiteral<false>;
                            cacheControl: import("typebox").TUnion<[import("typebox").TLiteral<"private, no-cache">, import("typebox").TLiteral<"private, no-store">]>;
                        }>;
                    };
                };
            } & {
                headers: {
                    "rezics-session-token": import("typebox").TString;
                };
            };
        };
        detail: {
            operationId: string;
            'x-exposure': string;
            'x-action': string;
            security: {}[];
        };
    }, {}, "/v1/media/:id/$authorizeDownload">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>>, NoInfer<import("elysia").DefaultSingleton & {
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
        variant: string;
        knowledgeRepresentation?: "authoring" | "public";
        knowledgeDocumentId?: string;
        knowledgeRevisionId?: string;
        knowledgeSourceSha256?: string;
        knowledgePublicationId?: string;
        manuscriptCatalogueId?: string;
        manuscriptDocumentId?: string;
        manuscriptRevisionId?: string;
        manuscriptSha256?: string;
        manuscriptPublicationId?: string;
        manuscriptOccurrenceId?: string;
        manuscriptLanguage?: string;
    };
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
}) => Promise<Readonly<{
    allowed: true;
    key: string;
    sha256: string;
    mediaType: string;
    byteCount: number;
    publicCache: false;
    cacheControl: 'private, no-cache' | 'private, no-store';
}>>, {
    params: import("typebox").TObject<{
        id: import("typebox").TString;
    }>;
    query: {
        '~standard': {
            version: 1;
            vendor: string;
            types: {
                input: {
                    variant: string;
                    knowledgeRepresentation?: "authoring" | "public";
                    knowledgeDocumentId?: string;
                    knowledgeRevisionId?: string;
                    knowledgeSourceSha256?: string;
                    knowledgePublicationId?: string;
                    manuscriptCatalogueId?: string;
                    manuscriptDocumentId?: string;
                    manuscriptRevisionId?: string;
                    manuscriptSha256?: string;
                    manuscriptPublicationId?: string;
                    manuscriptOccurrenceId?: string;
                    manuscriptLanguage?: string;
                };
                output: {
                    variant: string;
                    knowledgeRepresentation?: "authoring" | "public";
                    knowledgeDocumentId?: string;
                    knowledgeRevisionId?: string;
                    knowledgeSourceSha256?: string;
                    knowledgePublicationId?: string;
                    manuscriptCatalogueId?: string;
                    manuscriptDocumentId?: string;
                    manuscriptRevisionId?: string;
                    manuscriptSha256?: string;
                    manuscriptPublicationId?: string;
                    manuscriptOccurrenceId?: string;
                    manuscriptLanguage?: string;
                };
            } | undefined;
            validate(value: unknown): {
                value: {
                    variant: string;
                    knowledgeRepresentation?: "authoring" | "public";
                    knowledgeDocumentId?: string;
                    knowledgeRevisionId?: string;
                    knowledgeSourceSha256?: string;
                    knowledgePublicationId?: string;
                    manuscriptCatalogueId?: string;
                    manuscriptDocumentId?: string;
                    manuscriptRevisionId?: string;
                    manuscriptSha256?: string;
                    manuscriptPublicationId?: string;
                    manuscriptOccurrenceId?: string;
                    manuscriptLanguage?: string;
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
                    variant: import("typebox").TString;
                    knowledgeRepresentation: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TLiteral<"authoring">, import("typebox").TLiteral<"public">]>>;
                    knowledgeDocumentId: import("typebox").TOptional<import("typebox").TString>;
                    knowledgeRevisionId: import("typebox").TOptional<import("typebox").TString>;
                    knowledgeSourceSha256: import("typebox").TOptional<import("typebox").TString>;
                    knowledgePublicationId: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptCatalogueId: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptDocumentId: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptRevisionId: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptSha256: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptPublicationId: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptOccurrenceId: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptLanguage: import("typebox").TOptional<import("typebox").TString>;
                }>;
                output: () => import("typebox").TObject<{
                    variant: import("typebox").TString;
                    knowledgeRepresentation: import("typebox").TOptional<import("typebox").TUnion<[import("typebox").TLiteral<"authoring">, import("typebox").TLiteral<"public">]>>;
                    knowledgeDocumentId: import("typebox").TOptional<import("typebox").TString>;
                    knowledgeRevisionId: import("typebox").TOptional<import("typebox").TString>;
                    knowledgeSourceSha256: import("typebox").TOptional<import("typebox").TString>;
                    knowledgePublicationId: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptCatalogueId: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptDocumentId: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptRevisionId: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptSha256: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptPublicationId: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptOccurrenceId: import("typebox").TOptional<import("typebox").TString>;
                    manuscriptLanguage: import("typebox").TOptional<import("typebox").TString>;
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
        200: {
            '~standard': {
                version: 1;
                vendor: string;
                types: {
                    input: {
                        allowed: true;
                        key: string;
                        sha256: string;
                        mediaType: string;
                        byteCount: number;
                        publicCache: false;
                        cacheControl: "private, no-cache" | "private, no-store";
                    };
                    output: {
                        allowed: true;
                        key: string;
                        sha256: string;
                        mediaType: string;
                        byteCount: number;
                        publicCache: false;
                        cacheControl: "private, no-cache" | "private, no-store";
                    };
                } | undefined;
                validate(value: unknown): {
                    value: {
                        allowed: true;
                        key: string;
                        sha256: string;
                        mediaType: string;
                        byteCount: number;
                        publicCache: false;
                        cacheControl: "private, no-cache" | "private, no-store";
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
                        allowed: import("typebox").TLiteral<true>;
                        key: import("typebox").TString;
                        sha256: import("typebox").TString;
                        mediaType: import("typebox").TString;
                        byteCount: import("typebox").TInteger;
                        publicCache: import("typebox").TLiteral<false>;
                        cacheControl: import("typebox").TUnion<[import("typebox").TLiteral<"private, no-cache">, import("typebox").TLiteral<"private, no-store">]>;
                    }>;
                    output: () => import("typebox").TObject<{
                        allowed: import("typebox").TLiteral<true>;
                        key: import("typebox").TString;
                        sha256: import("typebox").TString;
                        mediaType: import("typebox").TString;
                        byteCount: import("typebox").TInteger;
                        publicCache: import("typebox").TLiteral<false>;
                        cacheControl: import("typebox").TUnion<[import("typebox").TLiteral<"private, no-cache">, import("typebox").TLiteral<"private, no-store">]>;
                    }>;
                };
            };
        } & {
            headers: {
                "rezics-session-token": import("typebox").TString;
            };
        };
    };
    detail: {
        operationId: string;
        'x-exposure': string;
        'x-action': string;
        security: {}[];
    };
}>;
