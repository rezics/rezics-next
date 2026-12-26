import type { Pool } from 'pg';
import { type Admission } from '../../http/admission.ts';
import { requiresNativeAdmission } from '../../http/request.ts';
import type { Access } from '../../request/access.ts';
import type { KeyRing } from '../../tokens/seal.ts';
import type { SessionComponent } from '../../tokens/session.ts';
import type { subjectRoutes } from './subjects.ts';
type Dependencies = {
    pool: Pool;
    routeKey: Uint8Array;
    access: () => Access;
    tokens: KeyRing;
    clock: () => Date;
};
export declare function chapterDiscoveryRoutes(app: ReturnType<typeof subjectRoutes>, dependencies: Dependencies): import("elysia/types").AddRoute<"", "local", import("elysia").DefaultSingleton, {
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
            post: {
                body: {
                    type: string;
                    labels: Record<string, any>;
                    descriptions?: Record<string, any>;
                    aliases?: Record<string, any>;
                    statements?: Record<string, any>;
                };
                params: {};
                query: unknown;
                headers: {
                    "idempotency-key": string;
                };
                response: {
                    200: {
                        subject: import("../item.ts").Item;
                    };
                    201: {
                        subject: {
                            id: string;
                            type: string;
                            revision: number;
                            release: string;
                            context: string;
                            resolution: Record<string, any>;
                            relationCounts: Record<string, number>;
                            labels: Record<string, string>;
                            descriptions: Record<string, string>;
                            aliases: Record<string, string[]>;
                            statements: Record<string, {
                                id: string;
                                rank: "deprecated" | "normal" | "preferred";
                                property: {
                                    id: string;
                                    data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                };
                                value: {
                                    type: "value";
                                    content: any;
                                } | {
                                    type: "somevalue";
                                } | {
                                    type: "novalue";
                                };
                                qualifiers: {
                                    property: {
                                        id: string;
                                        data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                    };
                                    value: {
                                        type: "value";
                                        content: any;
                                    } | {
                                        type: "somevalue";
                                    } | {
                                        type: "novalue";
                                    };
                                }[];
                                references: {
                                    parts: {
                                        property: {
                                            id: string;
                                            data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                        };
                                        value: {
                                            type: "value";
                                            content: any;
                                        } | {
                                            type: "somevalue";
                                        } | {
                                            type: "novalue";
                                        };
                                    }[];
                                    hash: string;
                                }[];
                                rezics: {
                                    release: string;
                                    revision: number;
                                };
                            }[]>;
                            sourceRecords: {
                                name: string;
                                url: string;
                                licence?: {
                                    id: string;
                                    url?: string;
                                };
                                attribution?: string;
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
        subjects: {
            ":id": {
                terms: {
                    patch: {
                        body: {
                            labels?: Record<string, string | null>;
                            descriptions?: Record<string, string | null>;
                            aliases?: Record<string, string[] | null>;
                        };
                        params: {
                            id: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                            'if-match': string;
                        };
                        response: {
                            200: {
                                subject: string;
                                revision: number;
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
            $merge: {
                post: {
                    body: {
                        subjects: string[];
                        expectedIdentity?: {
                            endpoints: [{
                                subject: string;
                                revision: number;
                                securityRevision: string;
                                source: "bangumi" | "bangumi_cross_media" | "vndb" | "vndb_cross_media";
                                externalId: string;
                                claimTransactionId: string;
                                property: "wdt:P3180" | "wdt:P6298";
                                value: string;
                            }, {
                                subject: string;
                                revision: number;
                                securityRevision: string;
                                source: "bangumi" | "bangumi_cross_media" | "vndb" | "vndb_cross_media";
                                externalId: string;
                                claimTransactionId: string;
                                property: "wdt:P3180" | "wdt:P6298";
                                value: string;
                            }];
                        };
                    };
                    params: {};
                    query: unknown;
                    headers: {
                        "idempotency-key": string;
                    };
                    response: {
                        200: {
                            operation: {
                                id: string;
                            };
                        };
                        202: {
                            operation: {
                                id: string;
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
        subjectIdentityOperations: {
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
                            operation: {
                                id: string;
                                done: false;
                            } | {
                                id: string;
                                done: true;
                                result: {
                                    survivor: string;
                                    redirected: string;
                                    revision: number;
                                };
                            };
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
        subjects: {
            previews: {
                get: {
                    body: unknown;
                    params: {};
                    query: {
                        ids: string;
                        artworkStatement?: string;
                    };
                    headers: unknown;
                    response: {
                        200: {
                            previews: {
                                original: string;
                                summary: {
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
                                };
                                typeLabel: string;
                                artwork: {
                                    role: "avatar" | "background" | "banner" | "cover" | "gallery" | "icon" | "logo";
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
                                    };
                                    zoom?: number;
                                }[];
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
        subjects: {
            isbn: {
                get: {
                    body: unknown;
                    params: {};
                    query: {
                        isbn: string;
                    };
                    headers: unknown;
                    response: {
                        200: {
                            complete: boolean;
                            editions: {
                                id: string;
                                label: string;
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
        subjects: {
            ":id": {
                get: {
                    body: unknown;
                    params: {
                        id: string;
                    };
                    query: {
                        context?: string;
                        language?: string;
                        includeViewerActions?: boolean;
                        includeDocuments?: boolean;
                        selectedSynopsis?: string;
                        reviewIdentitySource?: "bangumi" | "bangumi_cross_media" | "vndb" | "vndb_cross_media";
                        reviewIdentityExternalId?: string;
                    };
                    headers: unknown;
                    response: {
                        200: {
                            subject: {
                                id: string;
                                type: string;
                                revision: number;
                                release: string;
                                context: string;
                                resolution: Record<string, any>;
                                relationCounts: Record<string, number>;
                                labels: Record<string, string>;
                                descriptions: Record<string, string>;
                                aliases: Record<string, string[]>;
                                statements: Record<string, {
                                    id: string;
                                    rank: "deprecated" | "normal" | "preferred";
                                    property: {
                                        id: string;
                                        data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                    };
                                    value: {
                                        type: "value";
                                        content: any;
                                    } | {
                                        type: "somevalue";
                                    } | {
                                        type: "novalue";
                                    };
                                    qualifiers: {
                                        property: {
                                            id: string;
                                            data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                        };
                                        value: {
                                            type: "value";
                                            content: any;
                                        } | {
                                            type: "somevalue";
                                        } | {
                                            type: "novalue";
                                        };
                                    }[];
                                    references: {
                                        parts: {
                                            property: {
                                                id: string;
                                                data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                            };
                                            value: {
                                                type: "value";
                                                content: any;
                                            } | {
                                                type: "somevalue";
                                            } | {
                                                type: "novalue";
                                            };
                                        }[];
                                        hash: string;
                                    }[];
                                    rezics: {
                                        release: string;
                                        revision: number;
                                    };
                                }[]>;
                                sourceRecords: {
                                    name: string;
                                    url: string;
                                    licence?: {
                                        id: string;
                                        url?: string;
                                    };
                                    attribution?: string;
                                }[];
                            };
                            selectedSynopsis?: {
                                kind: "matched";
                                fact: {
                                    id: string;
                                    rank: "deprecated" | "normal" | "preferred";
                                    property: {
                                        id: string;
                                        data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                    };
                                    value: {
                                        type: "value";
                                        content: any;
                                    } | {
                                        type: "somevalue";
                                    } | {
                                        type: "novalue";
                                    };
                                    qualifiers: {
                                        property: {
                                            id: string;
                                            data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                        };
                                        value: {
                                            type: "value";
                                            content: any;
                                        } | {
                                            type: "somevalue";
                                        } | {
                                            type: "novalue";
                                        };
                                    }[];
                                    references: {
                                        parts: {
                                            property: {
                                                id: string;
                                                data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                            };
                                            value: {
                                                type: "value";
                                                content: any;
                                            } | {
                                                type: "somevalue";
                                            } | {
                                                type: "novalue";
                                            };
                                        }[];
                                        hash: string;
                                    }[];
                                };
                                context: string;
                                release: string;
                            } | {
                                kind: "changed";
                            } | {
                                kind: "missing";
                            } | {
                                kind: "unsupported";
                            } | {
                                kind: "unavailable";
                            };
                            reviewedIdentity?: {
                                subject: string;
                                revision: number;
                                securityRevision: string;
                                source: "bangumi" | "bangumi_cross_media" | "vndb" | "vndb_cross_media";
                                externalId: string;
                                claimTransactionId: string;
                                property: "wdt:P3180" | "wdt:P6298";
                                value: string;
                            } | null;
                            account: {
                                id: string;
                            } | null;
                            summary: {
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
                            } | null;
                            related: Record<string, {
                                labels: Record<string, string>;
                                redirect?: string;
                                type?: string;
                                types?: string[];
                                cover?: {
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
                            }>;
                            documents?: Record<string, import("../../content/document-public.ts").PublicDocumentView>;
                            viewerActions?: {
                                state: "available";
                                actions: {
                                    action: string;
                                    operations: string[];
                                }[];
                            } | {
                                state: "unavailable";
                            };
                        };
                        308: {
                            redirect: {
                                from: string;
                                to: string;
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
        subjects: {
            ":id": {
                $hide: {
                    post: {
                        body: {
                            reason: string;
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
                                subject: string;
                                visibility: "hidden" | "taken_down" | "visible";
                                security_revision: number;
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
        subjects: {
            ":id": {
                $takedown: {
                    post: {
                        body: {
                            notice: {
                                complaint: string;
                                received_at: string;
                                scope?: string;
                            };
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
                                subject: string;
                                visibility: "hidden" | "taken_down" | "visible";
                                security_revision: number;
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
        subjects: {
            ":id": {
                $restore: {
                    post: {
                        body: {
                            reason: string;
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
                                subject: string;
                                visibility: "hidden" | "taken_down" | "visible";
                                security_revision: number;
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
        subjects: {
            ":id": {
                candidates: {
                    post: {
                        body: {
                            statement: any;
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
                                candidate: string;
                                revision: number;
                            };
                            201: {
                                candidate: string;
                                revision: number;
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
} & {
    v1: {
        subjects: {
            ":id": {
                candidates: {
                    ":candidate": {
                        lifecycle: {
                            get: {
                                body: unknown;
                                params: {
                                    id: string;
                                    candidate: string;
                                };
                                query: {
                                    property: string;
                                };
                                headers: unknown;
                                response: {
                                    200: {
                                        subject: string;
                                        candidate: string;
                                        property: string;
                                        viewer: "account" | "anonymous";
                                        state: "available" | "deleted";
                                        selected: boolean;
                                        actions: {
                                            state: "available";
                                            operations: ("delete" | "restore")[];
                                        } | {
                                            state: "unavailable";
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
        subjects: {
            ":id": {
                candidates: {
                    ":candidate": {
                        delete: {
                            body: object | null | undefined;
                            params: {
                                id: string;
                                candidate: string;
                            };
                            query: unknown;
                            headers: {
                                "idempotency-key": string;
                            };
                            response: {
                                200: {
                                    subject: string;
                                    candidate: string;
                                    deleted: boolean;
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
                candidates: {
                    ":candidate": {
                        $restoreDeleted: {
                            post: {
                                body: object;
                                params: {
                                    id: string;
                                    candidate: string;
                                };
                                query: unknown;
                                headers: {
                                    "idempotency-key": string;
                                };
                                response: {
                                    200: {
                                        subject: string;
                                        candidate: string;
                                        deleted: boolean;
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
        subjects: {
            ":id": {
                candidates: {
                    ":candidate": {
                        $accept: {
                            post: {
                                body: {
                                    context: string;
                                    expected_head: number | null;
                                };
                                params: {
                                    id: string;
                                    candidate: string;
                                };
                                query: unknown;
                                headers: {
                                    "idempotency-key": string;
                                };
                                response: {
                                    200: {
                                        acceptance: {
                                            context: string;
                                            candidate: string;
                                            decision: "accept" | "reject";
                                            head: number;
                                        };
                                        revision: number;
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
        subjects: {
            ":id": {
                candidates: {
                    ":candidate": {
                        $reject: {
                            post: {
                                body: {
                                    context: string;
                                    expected_head: number | null;
                                };
                                params: {
                                    id: string;
                                    candidate: string;
                                };
                                query: unknown;
                                headers: {
                                    "idempotency-key": string;
                                };
                                response: {
                                    200: {
                                        acceptance: {
                                            context: string;
                                            candidate: string;
                                            decision: "accept" | "reject";
                                            head: number;
                                        };
                                        revision: number;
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
        subjects: {
            ":id": {
                candidates: {
                    ":candidate": {
                        $hide: {
                            post: {
                                body: {
                                    reason: string;
                                };
                                params: {
                                    id: string;
                                    candidate: string;
                                };
                                query: unknown;
                                headers: {
                                    "idempotency-key": string;
                                };
                                response: {
                                    200: {
                                        subject: string;
                                        candidate: string;
                                        visibility: "hidden" | "taken_down" | "visible";
                                        security_revision: number;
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
        subjects: {
            ":id": {
                candidates: {
                    ":candidate": {
                        $takedown: {
                            post: {
                                body: {
                                    notice: {
                                        complaint: string;
                                        received_at: string;
                                        scope?: string;
                                    };
                                };
                                params: {
                                    id: string;
                                    candidate: string;
                                };
                                query: unknown;
                                headers: {
                                    "idempotency-key": string;
                                };
                                response: {
                                    200: {
                                        subject: string;
                                        candidate: string;
                                        visibility: "hidden" | "taken_down" | "visible";
                                        security_revision: number;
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
        subjects: {
            ":id": {
                candidates: {
                    ":candidate": {
                        $restore: {
                            post: {
                                body: {
                                    reason: string;
                                };
                                params: {
                                    id: string;
                                    candidate: string;
                                };
                                query: unknown;
                                headers: {
                                    "idempotency-key": string;
                                };
                                response: {
                                    200: {
                                        subject: string;
                                        candidate: string;
                                        visibility: "hidden" | "taken_down" | "visible";
                                        security_revision: number;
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
        subjects: {
            ":id": {
                $adopt: {
                    post: {
                        body: {
                            context: string;
                            property: string;
                            target?: string;
                            sameAs?: string;
                            key?: string;
                            mode: "inherit" | "replace" | "suppress";
                            selection: {
                                candidate: string;
                                rank: "deprecated" | "normal" | "preferred";
                            }[];
                            expected_head: number | null;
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
                                adoption: {
                                    context: string;
                                    property: string;
                                    mode: "inherit" | "replace" | "suppress";
                                    selection: {
                                        candidate: string;
                                        rank: "deprecated" | "normal" | "preferred";
                                    }[];
                                    head: number;
                                };
                                revision: number;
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
        subjects: {
            ":id": {
                candidates: {
                    get: {
                        body: unknown;
                        params: {
                            id: string;
                        };
                        query: {
                            limit?: string | number;
                            cursor?: string;
                            property: string;
                            context?: string;
                            target?: string;
                            sameAs?: string;
                            key?: string;
                        };
                        headers: unknown;
                        response: {
                            200: {
                                candidates: ({
                                    id: string;
                                    deleted: true;
                                } | {
                                    id: string;
                                    source: {
                                        source: string;
                                        external_id: string;
                                        record_revision: string;
                                        digest: string;
                                        converter_revision: string;
                                        field_group: "cover" | "facts" | "summary";
                                    } | {
                                        kind: "agent";
                                        subject: string;
                                    } | null;
                                    retracted: number | null;
                                    retraction: {
                                        source: {
                                            source: string;
                                            external_id: string;
                                            record_revision: string;
                                            digest: string;
                                            converter_revision: string;
                                            field_group: "cover" | "facts" | "summary";
                                        } | {
                                            kind: "agent";
                                            subject: string;
                                        };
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
                                    } | null;
                                    consentIdentity?: {
                                        subject: {
                                            id: string;
                                            labels: Record<string, string>;
                                        } | null;
                                        target: {
                                            id: string;
                                            labels: Record<string, string>;
                                            redirect?: string;
                                        } | null;
                                    };
                                    statement: {
                                        id: string;
                                        rank: "deprecated" | "normal" | "preferred";
                                        property: {
                                            id: string;
                                            data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                        };
                                        value: {
                                            type: "value";
                                            content: any;
                                        } | {
                                            type: "somevalue";
                                        } | {
                                            type: "novalue";
                                        };
                                        qualifiers: {
                                            property: {
                                                id: string;
                                                data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                            };
                                            value: {
                                                type: "value";
                                                content: any;
                                            } | {
                                                type: "somevalue";
                                            } | {
                                                type: "novalue";
                                            };
                                        }[];
                                        references: {
                                            parts: {
                                                property: {
                                                    id: string;
                                                    data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                };
                                                value: {
                                                    type: "value";
                                                    content: any;
                                                } | {
                                                    type: "somevalue";
                                                } | {
                                                    type: "novalue";
                                                };
                                            }[];
                                            hash: string;
                                        }[];
                                        rezics: {
                                            release: string;
                                            revision: number;
                                        };
                                    };
                                    release: string;
                                    revision: number;
                                    decision: "abstained" | "accepted" | "rejected" | null;
                                    head: number | null;
                                    rank: "deprecated" | "normal" | "preferred" | null;
                                })[];
                                adoption: {
                                    mode: "inherit" | "replace" | "suppress";
                                    head: number;
                                } | null;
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
                revisions: {
                    ":revision": {
                        get: {
                            body: unknown;
                            params: {
                                id: string;
                                revision: number;
                            };
                            query: unknown;
                            headers: unknown;
                            response: {
                                200: {
                                    subject: string;
                                    revision: {
                                        revision: number;
                                        kind: string;
                                        release: string;
                                    };
                                    change: {
                                        kind: "record";
                                    } | {
                                        kind: "terms";
                                        fields: {
                                            field: "aliases" | "descriptions" | "labels";
                                            languages: string[];
                                        }[];
                                    } | {
                                        candidate: string;
                                        property: string;
                                        context: string;
                                        reading: {
                                            decision: {
                                                head: number;
                                                verdict: "abstain" | "accept" | "reject";
                                                revision: number;
                                            } | null;
                                            selected: boolean;
                                            rank: "deprecated" | "normal" | "preferred" | null;
                                        };
                                        kind: "candidate";
                                    } | {
                                        candidate: string;
                                        property: string;
                                        context: string;
                                        reading: {
                                            decision: {
                                                head: number;
                                                verdict: "abstain" | "accept" | "reject";
                                                revision: number;
                                            } | null;
                                            selected: boolean;
                                            rank: "deprecated" | "normal" | "preferred" | null;
                                        };
                                        kind: "decision";
                                        head: number;
                                        verdict: "abstain" | "accept" | "reject";
                                    } | {
                                        kind: "adoption";
                                        property: string;
                                        context: string;
                                        head: number;
                                        mode: "inherit" | "replace" | "suppress";
                                        selection: {
                                            candidate: string;
                                            rank: "deprecated" | "normal" | "preferred";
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
                revisions: {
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
                                revisions: {
                                    revision: number;
                                    kind: string;
                                    release: string;
                                    source: {
                                        source: string;
                                        external_id: string;
                                        record_revision: string;
                                        digest: string;
                                        converter_revision: string;
                                        field_group: "cover" | "facts" | "summary";
                                    } | {
                                        kind: "agent";
                                        subject: string;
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
            graph: {
                get: {
                    body: unknown;
                    params: {};
                    query: unknown;
                    headers: unknown;
                    response: {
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
                    };
                    error: never;
                };
            };
        };
    };
} & {
    v1: {
        subjects: {
            ":id": {
                graph: {
                    get: {
                        body: unknown;
                        params: {
                            id: string;
                        };
                        query: {
                            property: string[];
                            direction: "both" | "in" | "out";
                            depth: string | number;
                            limit?: string | number;
                        };
                        headers: unknown;
                        response: {
                            200: {
                                nodes: {
                                    id: string;
                                    type: string;
                                    label: string;
                                    summary: {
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
                                    };
                                }[];
                                edges: {
                                    from: string;
                                    property: string;
                                    to: string;
                                    statement: string;
                                }[];
                                truncated: {
                                    node: string;
                                    property: string;
                                    direction: "in" | "out";
                                    count?: number;
                                    cursor: string;
                                }[];
                            };
                            308: {
                                redirect: {
                                    from: string;
                                    to: string;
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
                counts: {
                    get: {
                        body: unknown;
                        params: {
                            id: string;
                        };
                        query: unknown;
                        headers: unknown;
                        response: {
                            200: import("../counts.ts").SubjectRelationCountResponse;
                            308: {
                                redirect: {
                                    from: string;
                                    to: string;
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
                links: {
                    get: {
                        body: unknown;
                        params: {
                            id: string;
                        };
                        query: {
                            limit?: string | number;
                            cursor?: string;
                            position?: string;
                            positionSubject?: string;
                            positionStatement?: string;
                            context?: string;
                            property?: string;
                            filter?: string;
                            qualifier?: string;
                            type?: string;
                            language?: string;
                        };
                        headers: unknown;
                        response: {
                            200: {
                                links: {
                                    subject: string;
                                    property: string;
                                    statement: string;
                                    assertion?: {
                                        id: string;
                                        rank: "deprecated" | "normal" | "preferred";
                                        property: {
                                            id: string;
                                            data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                        };
                                        value: {
                                            type: "value";
                                            content: any;
                                        } | {
                                            type: "somevalue";
                                        } | {
                                            type: "novalue";
                                        };
                                        qualifiers: {
                                            property: {
                                                id: string;
                                                data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                            };
                                            value: {
                                                type: "value";
                                                content: any;
                                            } | {
                                                type: "somevalue";
                                            } | {
                                                type: "novalue";
                                            };
                                        }[];
                                        references: {
                                            parts: {
                                                property: {
                                                    id: string;
                                                    data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                };
                                                value: {
                                                    type: "value";
                                                    content: any;
                                                } | {
                                                    type: "somevalue";
                                                } | {
                                                    type: "novalue";
                                                };
                                            }[];
                                            hash: string;
                                        }[];
                                        rezics: {
                                            release: string;
                                            revision: number;
                                        };
                                    };
                                    creditSlot?: {
                                        property: string;
                                        target: string;
                                        key?: string;
                                    };
                                    related?: Record<string, {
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
                                        redirect?: string;
                                    }>;
                                    type: string;
                                    label: string;
                                    date?: string;
                                    summary: {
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
                                    };
                                }[];
                                workReleaseCards?: {
                                    state: "unavailable";
                                } | {
                                    state: "available";
                                    cards: {
                                        subject: string;
                                        type: string;
                                        summary: {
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
                                        };
                                        membership: {
                                            id: string;
                                            rank: "deprecated" | "normal" | "preferred";
                                            property: {
                                                id: string;
                                                data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                            };
                                            value: {
                                                type: "value";
                                                content: any;
                                            } | {
                                                type: "somevalue";
                                            } | {
                                                type: "novalue";
                                            };
                                            qualifiers: {
                                                property: {
                                                    id: string;
                                                    data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                };
                                                value: {
                                                    type: "value";
                                                    content: any;
                                                } | {
                                                    type: "somevalue";
                                                } | {
                                                    type: "novalue";
                                                };
                                            }[];
                                            references: {
                                                parts: {
                                                    property: {
                                                        id: string;
                                                        data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                    };
                                                    value: {
                                                        type: "value";
                                                        content: any;
                                                    } | {
                                                        type: "somevalue";
                                                    } | {
                                                        type: "novalue";
                                                    };
                                                }[];
                                                hash: string;
                                            }[];
                                            rezics: {
                                                release: string;
                                                revision: number;
                                            };
                                        };
                                        related: Record<string, {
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
                                        }>;
                                        fields: {
                                            'schema:gamePlatform': {
                                                state: "unsupported";
                                            } | {
                                                state: "withheld";
                                            } | {
                                                state: "missing";
                                            } | {
                                                state: "unavailable";
                                            } | {
                                                state: "available";
                                                statements: {
                                                    id: string;
                                                    rank: "deprecated" | "normal" | "preferred";
                                                    property: {
                                                        id: string;
                                                        data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                    };
                                                    value: {
                                                        type: "value";
                                                        content: any;
                                                    } | {
                                                        type: "somevalue";
                                                    } | {
                                                        type: "novalue";
                                                    };
                                                    qualifiers: {
                                                        property: {
                                                            id: string;
                                                            data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                        };
                                                        value: {
                                                            type: "value";
                                                            content: any;
                                                        } | {
                                                            type: "somevalue";
                                                        } | {
                                                            type: "novalue";
                                                        };
                                                    }[];
                                                    references: {
                                                        parts: {
                                                            property: {
                                                                id: string;
                                                                data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                            };
                                                            value: {
                                                                type: "value";
                                                                content: any;
                                                            } | {
                                                                type: "somevalue";
                                                            } | {
                                                                type: "novalue";
                                                            };
                                                        }[];
                                                        hash: string;
                                                    }[];
                                                    rezics: {
                                                        release: string;
                                                        revision: number;
                                                    };
                                                }[];
                                                related: Record<string, {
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
                                                }>;
                                            };
                                            'wdt:P437': {
                                                state: "unsupported";
                                            } | {
                                                state: "withheld";
                                            } | {
                                                state: "missing";
                                            } | {
                                                state: "unavailable";
                                            } | {
                                                state: "available";
                                                statements: {
                                                    id: string;
                                                    rank: "deprecated" | "normal" | "preferred";
                                                    property: {
                                                        id: string;
                                                        data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                    };
                                                    value: {
                                                        type: "value";
                                                        content: any;
                                                    } | {
                                                        type: "somevalue";
                                                    } | {
                                                        type: "novalue";
                                                    };
                                                    qualifiers: {
                                                        property: {
                                                            id: string;
                                                            data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                        };
                                                        value: {
                                                            type: "value";
                                                            content: any;
                                                        } | {
                                                            type: "somevalue";
                                                        } | {
                                                            type: "novalue";
                                                        };
                                                    }[];
                                                    references: {
                                                        parts: {
                                                            property: {
                                                                id: string;
                                                                data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                            };
                                                            value: {
                                                                type: "value";
                                                                content: any;
                                                            } | {
                                                                type: "somevalue";
                                                            } | {
                                                                type: "novalue";
                                                            };
                                                        }[];
                                                        hash: string;
                                                    }[];
                                                    rezics: {
                                                        release: string;
                                                        revision: number;
                                                    };
                                                }[];
                                                related: Record<string, {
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
                                                }>;
                                            };
                                            'schema:inLanguage': {
                                                state: "unsupported";
                                            } | {
                                                state: "withheld";
                                            } | {
                                                state: "missing";
                                            } | {
                                                state: "unavailable";
                                            } | {
                                                state: "available";
                                                statements: {
                                                    id: string;
                                                    rank: "deprecated" | "normal" | "preferred";
                                                    property: {
                                                        id: string;
                                                        data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                    };
                                                    value: {
                                                        type: "value";
                                                        content: any;
                                                    } | {
                                                        type: "somevalue";
                                                    } | {
                                                        type: "novalue";
                                                    };
                                                    qualifiers: {
                                                        property: {
                                                            id: string;
                                                            data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                        };
                                                        value: {
                                                            type: "value";
                                                            content: any;
                                                        } | {
                                                            type: "somevalue";
                                                        } | {
                                                            type: "novalue";
                                                        };
                                                    }[];
                                                    references: {
                                                        parts: {
                                                            property: {
                                                                id: string;
                                                                data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                            };
                                                            value: {
                                                                type: "value";
                                                                content: any;
                                                            } | {
                                                                type: "somevalue";
                                                            } | {
                                                                type: "novalue";
                                                            };
                                                        }[];
                                                        hash: string;
                                                    }[];
                                                    rezics: {
                                                        release: string;
                                                        revision: number;
                                                    };
                                                }[];
                                                related: Record<string, {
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
                                                }>;
                                            };
                                            'schema:datePublished': {
                                                state: "unsupported";
                                            } | {
                                                state: "withheld";
                                            } | {
                                                state: "missing";
                                            } | {
                                                state: "unavailable";
                                            } | {
                                                state: "available";
                                                statements: {
                                                    id: string;
                                                    rank: "deprecated" | "normal" | "preferred";
                                                    property: {
                                                        id: string;
                                                        data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                    };
                                                    value: {
                                                        type: "value";
                                                        content: any;
                                                    } | {
                                                        type: "somevalue";
                                                    } | {
                                                        type: "novalue";
                                                    };
                                                    qualifiers: {
                                                        property: {
                                                            id: string;
                                                            data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                        };
                                                        value: {
                                                            type: "value";
                                                            content: any;
                                                        } | {
                                                            type: "somevalue";
                                                        } | {
                                                            type: "novalue";
                                                        };
                                                    }[];
                                                    references: {
                                                        parts: {
                                                            property: {
                                                                id: string;
                                                                data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                            };
                                                            value: {
                                                                type: "value";
                                                                content: any;
                                                            } | {
                                                                type: "somevalue";
                                                            } | {
                                                                type: "novalue";
                                                            };
                                                        }[];
                                                        hash: string;
                                                    }[];
                                                    rezics: {
                                                        release: string;
                                                        revision: number;
                                                    };
                                                }[];
                                                related: Record<string, {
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
                                                }>;
                                            };
                                            'schema:creativeWorkStatus': {
                                                state: "unsupported";
                                            } | {
                                                state: "withheld";
                                            } | {
                                                state: "missing";
                                            } | {
                                                state: "unavailable";
                                            } | {
                                                state: "available";
                                                statements: {
                                                    id: string;
                                                    rank: "deprecated" | "normal" | "preferred";
                                                    property: {
                                                        id: string;
                                                        data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                    };
                                                    value: {
                                                        type: "value";
                                                        content: any;
                                                    } | {
                                                        type: "somevalue";
                                                    } | {
                                                        type: "novalue";
                                                    };
                                                    qualifiers: {
                                                        property: {
                                                            id: string;
                                                            data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                        };
                                                        value: {
                                                            type: "value";
                                                            content: any;
                                                        } | {
                                                            type: "somevalue";
                                                        } | {
                                                            type: "novalue";
                                                        };
                                                    }[];
                                                    references: {
                                                        parts: {
                                                            property: {
                                                                id: string;
                                                                data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                            };
                                                            value: {
                                                                type: "value";
                                                                content: any;
                                                            } | {
                                                                type: "somevalue";
                                                            } | {
                                                                type: "novalue";
                                                            };
                                                        }[];
                                                        hash: string;
                                                    }[];
                                                    rezics: {
                                                        release: string;
                                                        revision: number;
                                                    };
                                                }[];
                                                related: Record<string, {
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
                                                }>;
                                            };
                                            'wdt:P5804': {
                                                state: "unsupported";
                                            } | {
                                                state: "withheld";
                                            } | {
                                                state: "missing";
                                            } | {
                                                state: "unavailable";
                                            } | {
                                                state: "available";
                                                statements: {
                                                    id: string;
                                                    rank: "deprecated" | "normal" | "preferred";
                                                    property: {
                                                        id: string;
                                                        data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                    };
                                                    value: {
                                                        type: "value";
                                                        content: any;
                                                    } | {
                                                        type: "somevalue";
                                                    } | {
                                                        type: "novalue";
                                                    };
                                                    qualifiers: {
                                                        property: {
                                                            id: string;
                                                            data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                        };
                                                        value: {
                                                            type: "value";
                                                            content: any;
                                                        } | {
                                                            type: "somevalue";
                                                        } | {
                                                            type: "novalue";
                                                        };
                                                    }[];
                                                    references: {
                                                        parts: {
                                                            property: {
                                                                id: string;
                                                                data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                            };
                                                            value: {
                                                                type: "value";
                                                                content: any;
                                                            } | {
                                                                type: "somevalue";
                                                            } | {
                                                                type: "novalue";
                                                            };
                                                        }[];
                                                        hash: string;
                                                    }[];
                                                    rezics: {
                                                        release: string;
                                                        revision: number;
                                                    };
                                                }[];
                                                related: Record<string, {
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
                                                }>;
                                            };
                                            'rezics:releaseStatus': {
                                                state: "unsupported";
                                            } | {
                                                state: "withheld";
                                            } | {
                                                state: "missing";
                                            } | {
                                                state: "unavailable";
                                            } | {
                                                state: "available";
                                                statements: {
                                                    id: string;
                                                    rank: "deprecated" | "normal" | "preferred";
                                                    property: {
                                                        id: string;
                                                        data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                    };
                                                    value: {
                                                        type: "value";
                                                        content: any;
                                                    } | {
                                                        type: "somevalue";
                                                    } | {
                                                        type: "novalue";
                                                    };
                                                    qualifiers: {
                                                        property: {
                                                            id: string;
                                                            data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                        };
                                                        value: {
                                                            type: "value";
                                                            content: any;
                                                        } | {
                                                            type: "somevalue";
                                                        } | {
                                                            type: "novalue";
                                                        };
                                                    }[];
                                                    references: {
                                                        parts: {
                                                            property: {
                                                                id: string;
                                                                data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                            };
                                                            value: {
                                                                type: "value";
                                                                content: any;
                                                            } | {
                                                                type: "somevalue";
                                                            } | {
                                                                type: "novalue";
                                                            };
                                                        }[];
                                                        hash: string;
                                                    }[];
                                                    rezics: {
                                                        release: string;
                                                        revision: number;
                                                    };
                                                }[];
                                                related: Record<string, {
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
                                                }>;
                                            };
                                            'schema:contentRating': {
                                                state: "unsupported";
                                            } | {
                                                state: "withheld";
                                            } | {
                                                state: "missing";
                                            } | {
                                                state: "unavailable";
                                            } | {
                                                state: "available";
                                                statements: {
                                                    id: string;
                                                    rank: "deprecated" | "normal" | "preferred";
                                                    property: {
                                                        id: string;
                                                        data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                    };
                                                    value: {
                                                        type: "value";
                                                        content: any;
                                                    } | {
                                                        type: "somevalue";
                                                    } | {
                                                        type: "novalue";
                                                    };
                                                    qualifiers: {
                                                        property: {
                                                            id: string;
                                                            data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                        };
                                                        value: {
                                                            type: "value";
                                                            content: any;
                                                        } | {
                                                            type: "somevalue";
                                                        } | {
                                                            type: "novalue";
                                                        };
                                                    }[];
                                                    references: {
                                                        parts: {
                                                            property: {
                                                                id: string;
                                                                data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                            };
                                                            value: {
                                                                type: "value";
                                                                content: any;
                                                            } | {
                                                                type: "somevalue";
                                                            } | {
                                                                type: "novalue";
                                                            };
                                                        }[];
                                                        hash: string;
                                                    }[];
                                                    rezics: {
                                                        release: string;
                                                        revision: number;
                                                    };
                                                }[];
                                                related: Record<string, {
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
                                                }>;
                                            };
                                            'schema:publisher': {
                                                state: "unsupported";
                                            } | {
                                                state: "withheld";
                                            } | {
                                                state: "missing";
                                            } | {
                                                state: "unavailable";
                                            } | {
                                                state: "available";
                                                statements: {
                                                    id: string;
                                                    rank: "deprecated" | "normal" | "preferred";
                                                    property: {
                                                        id: string;
                                                        data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                    };
                                                    value: {
                                                        type: "value";
                                                        content: any;
                                                    } | {
                                                        type: "somevalue";
                                                    } | {
                                                        type: "novalue";
                                                    };
                                                    qualifiers: {
                                                        property: {
                                                            id: string;
                                                            data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                        };
                                                        value: {
                                                            type: "value";
                                                            content: any;
                                                        } | {
                                                            type: "somevalue";
                                                        } | {
                                                            type: "novalue";
                                                        };
                                                    }[];
                                                    references: {
                                                        parts: {
                                                            property: {
                                                                id: string;
                                                                data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                            };
                                                            value: {
                                                                type: "value";
                                                                content: any;
                                                            } | {
                                                                type: "somevalue";
                                                            } | {
                                                                type: "novalue";
                                                            };
                                                        }[];
                                                        hash: string;
                                                    }[];
                                                    rezics: {
                                                        release: string;
                                                        revision: number;
                                                    };
                                                }[];
                                                related: Record<string, {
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
                                                }>;
                                            };
                                            'schema:producer': {
                                                state: "unsupported";
                                            } | {
                                                state: "withheld";
                                            } | {
                                                state: "missing";
                                            } | {
                                                state: "unavailable";
                                            } | {
                                                state: "available";
                                                statements: {
                                                    id: string;
                                                    rank: "deprecated" | "normal" | "preferred";
                                                    property: {
                                                        id: string;
                                                        data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                    };
                                                    value: {
                                                        type: "value";
                                                        content: any;
                                                    } | {
                                                        type: "somevalue";
                                                    } | {
                                                        type: "novalue";
                                                    };
                                                    qualifiers: {
                                                        property: {
                                                            id: string;
                                                            data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                        };
                                                        value: {
                                                            type: "value";
                                                            content: any;
                                                        } | {
                                                            type: "somevalue";
                                                        } | {
                                                            type: "novalue";
                                                        };
                                                    }[];
                                                    references: {
                                                        parts: {
                                                            property: {
                                                                id: string;
                                                                data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                            };
                                                            value: {
                                                                type: "value";
                                                                content: any;
                                                            } | {
                                                                type: "somevalue";
                                                            } | {
                                                                type: "novalue";
                                                            };
                                                        }[];
                                                        hash: string;
                                                    }[];
                                                    rezics: {
                                                        release: string;
                                                        revision: number;
                                                    };
                                                }[];
                                                related: Record<string, {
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
                                                }>;
                                            };
                                            'wdt:P178': {
                                                state: "unsupported";
                                            } | {
                                                state: "withheld";
                                            } | {
                                                state: "missing";
                                            } | {
                                                state: "unavailable";
                                            } | {
                                                state: "available";
                                                statements: {
                                                    id: string;
                                                    rank: "deprecated" | "normal" | "preferred";
                                                    property: {
                                                        id: string;
                                                        data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                    };
                                                    value: {
                                                        type: "value";
                                                        content: any;
                                                    } | {
                                                        type: "somevalue";
                                                    } | {
                                                        type: "novalue";
                                                    };
                                                    qualifiers: {
                                                        property: {
                                                            id: string;
                                                            data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                        };
                                                        value: {
                                                            type: "value";
                                                            content: any;
                                                        } | {
                                                            type: "somevalue";
                                                        } | {
                                                            type: "novalue";
                                                        };
                                                    }[];
                                                    references: {
                                                        parts: {
                                                            property: {
                                                                id: string;
                                                                data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                            };
                                                            value: {
                                                                type: "value";
                                                                content: any;
                                                            } | {
                                                                type: "somevalue";
                                                            } | {
                                                                type: "novalue";
                                                            };
                                                        }[];
                                                        hash: string;
                                                    }[];
                                                    rezics: {
                                                        release: string;
                                                        revision: number;
                                                    };
                                                }[];
                                                related: Record<string, {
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
                                                }>;
                                            };
                                            'wdt:P162': {
                                                state: "unsupported";
                                            } | {
                                                state: "withheld";
                                            } | {
                                                state: "missing";
                                            } | {
                                                state: "unavailable";
                                            } | {
                                                state: "available";
                                                statements: {
                                                    id: string;
                                                    rank: "deprecated" | "normal" | "preferred";
                                                    property: {
                                                        id: string;
                                                        data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                    };
                                                    value: {
                                                        type: "value";
                                                        content: any;
                                                    } | {
                                                        type: "somevalue";
                                                    } | {
                                                        type: "novalue";
                                                    };
                                                    qualifiers: {
                                                        property: {
                                                            id: string;
                                                            data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                        };
                                                        value: {
                                                            type: "value";
                                                            content: any;
                                                        } | {
                                                            type: "somevalue";
                                                        } | {
                                                            type: "novalue";
                                                        };
                                                    }[];
                                                    references: {
                                                        parts: {
                                                            property: {
                                                                id: string;
                                                                data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                            };
                                                            value: {
                                                                type: "value";
                                                                content: any;
                                                            } | {
                                                                type: "somevalue";
                                                            } | {
                                                                type: "novalue";
                                                            };
                                                        }[];
                                                        hash: string;
                                                    }[];
                                                    rezics: {
                                                        release: string;
                                                        revision: number;
                                                    };
                                                }[];
                                                related: Record<string, {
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
                                                }>;
                                            };
                                            'wdt:P2899': {
                                                state: "unsupported";
                                            } | {
                                                state: "withheld";
                                            } | {
                                                state: "missing";
                                            } | {
                                                state: "unavailable";
                                            } | {
                                                state: "available";
                                                statements: {
                                                    id: string;
                                                    rank: "deprecated" | "normal" | "preferred";
                                                    property: {
                                                        id: string;
                                                        data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                    };
                                                    value: {
                                                        type: "value";
                                                        content: any;
                                                    } | {
                                                        type: "somevalue";
                                                    } | {
                                                        type: "novalue";
                                                    };
                                                    qualifiers: {
                                                        property: {
                                                            id: string;
                                                            data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                        };
                                                        value: {
                                                            type: "value";
                                                            content: any;
                                                        } | {
                                                            type: "somevalue";
                                                        } | {
                                                            type: "novalue";
                                                        };
                                                    }[];
                                                    references: {
                                                        parts: {
                                                            property: {
                                                                id: string;
                                                                data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                            };
                                                            value: {
                                                                type: "value";
                                                                content: any;
                                                            } | {
                                                                type: "somevalue";
                                                            } | {
                                                                type: "novalue";
                                                            };
                                                        }[];
                                                        hash: string;
                                                    }[];
                                                    rezics: {
                                                        release: string;
                                                        revision: number;
                                                    };
                                                }[];
                                                related: Record<string, {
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
                                                }>;
                                            };
                                        };
                                    }[];
                                };
                                count?: {
                                    value: number;
                                    exact: boolean;
                                };
                                freshness: {
                                    consistency: "eventual";
                                    target_seconds: 10;
                                    caught_up: boolean;
                                };
                                partial?: boolean;
                                next: string | null;
                            };
                            308: {
                                redirect: {
                                    from: string;
                                    to: string;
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
                relations: {
                    get: {
                        body: unknown;
                        params: {
                            id: string;
                        };
                        query: {
                            cursor?: string;
                            position?: string;
                            positionSubject?: string;
                            positionStatement?: string;
                            direction?: "before";
                            limit?: string | number;
                            property: string;
                            filter?: string;
                            type?: string;
                            context?: string;
                            language?: string;
                        };
                        headers: unknown;
                        response: {
                            200: {
                                relations: {
                                    statement: {
                                        id: string;
                                        rank: "deprecated" | "normal" | "preferred";
                                        property: {
                                            id: string;
                                            data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                        };
                                        value: {
                                            type: "value";
                                            content: any;
                                        } | {
                                            type: "somevalue";
                                        } | {
                                            type: "novalue";
                                        };
                                        qualifiers: {
                                            property: {
                                                id: string;
                                                data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                            };
                                            value: {
                                                type: "value";
                                                content: any;
                                            } | {
                                                type: "somevalue";
                                            } | {
                                                type: "novalue";
                                            };
                                        }[];
                                        references: {
                                            parts: {
                                                property: {
                                                    id: string;
                                                    data_type: "document" | "external-id" | "media" | "monolingualtext" | "quantity" | "string" | "time" | "url" | "wikibase-item";
                                                };
                                                value: {
                                                    type: "value";
                                                    content: any;
                                                } | {
                                                    type: "somevalue";
                                                } | {
                                                    type: "novalue";
                                                };
                                            }[];
                                            hash: string;
                                        }[];
                                        rezics: {
                                            release: string;
                                            revision: number;
                                        };
                                    };
                                    related?: Record<string, {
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
                                        redirect?: string;
                                    }>;
                                    target: string | null;
                                    external: string | null;
                                    type?: string;
                                    label?: string;
                                    date?: string;
                                    summary: {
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
                                    } | null;
                                }[];
                                count?: {
                                    value: number;
                                    exact: boolean;
                                };
                                freshness: {
                                    consistency: "eventual";
                                    target_seconds: 10;
                                    caught_up: boolean;
                                };
                                next: string | null;
                            };
                            308: {
                                redirect: {
                                    from: string;
                                    to: string;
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
        statements: {
            ":id": {
                consent: {
                    get: {
                        body: unknown;
                        params: {
                            id: string;
                        };
                        query: {
                            subject: string;
                            property: string;
                            target?: string;
                            sameAs?: string;
                            key?: string;
                        };
                        headers: unknown;
                        response: {
                            200: {
                                state: "available" | "refused" | "terminal" | "unavailable";
                                disclosed?: boolean;
                                operations?: ("statement.disclose" | "statement.retract")[];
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
        statements: {
            ":id": {
                disclose: {
                    post: {
                        body: unknown;
                        params: {
                            id: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                candidate: string;
                                disclosed: true;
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
        statements: {
            ":id": {
                retract: {
                    post: {
                        body: unknown;
                        params: {
                            id: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                candidate: string;
                                retracted: true;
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
        subjects: {
            ":id": {
                reactions: {
                    get: {
                        body: unknown;
                        params: {
                            id: string;
                        };
                        query: unknown;
                        headers: unknown;
                        response: {
                            200: {
                                counts: {
                                    kind: "downvote" | "insightful" | "laugh" | "like" | "love" | "sad" | "upvote";
                                    count: number;
                                }[];
                                watermark: {
                                    epoch: number;
                                    position: string;
                                } | null;
                            };
                            308: {
                                redirect: {
                                    from: string;
                                    to: string;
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
        'x-private-response': boolean;
        security: ({
            bearerAuth: never[];
        } | {
            bearerAuth?: never;
        })[];
    };
}>;
export {};
