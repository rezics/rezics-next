import { type CommerceMoneyPolicy } from './money.ts';
import { type SaleDependencies } from './benefit.ts';
import { type SubjectSummary } from '../semantic/summaries.ts';
import type { Pool } from 'pg';
import { type createApp } from '../http/route-metadata.ts';
import { type Access } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { type StripePort } from './model.ts';
import type { CommerceWork } from './work-contract.ts';
export type CommerceDependencies = {
    stripe: StripePort;
    successUrl: string;
    cancelUrl: string;
    webhookSecrets: readonly string[];
    work: CommerceWork;
};
type Dependencies = {
    pool: Pool;
    routeKey: Uint8Array;
    tokens: KeyRing;
    access: () => Access;
    readConsent?: SaleDependencies['readConsent'];
    clock: () => Date;
    commerce?: CommerceDependencies;
    moneyPolicy?: CommerceMoneyPolicy;
};
/** Mounted even for contract generation; provider operations require explicit dependencies. */
export declare function commerceRoutes(app: ReturnType<typeof createApp>, deps: Dependencies): import("elysia/types").AddRoute<"", "local", import("elysia").DefaultSingleton, {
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
                offers: {
                    get: {
                        body: unknown;
                        params: {
                            id: string;
                        };
                        query: {
                            cursor?: string;
                            limit?: number;
                        };
                        headers: unknown;
                        response: {
                            200: {
                                offers: {
                                    moneyUnit: {
                                        system: "stripe-api";
                                        exponent: 0 | 2;
                                        factsVersion: "stripe-money-v1";
                                    } | null;
                                    taxBehavior: "exclusive" | null;
                                    id: string;
                                    targetSubjectId: string;
                                    title: string;
                                    currency: string;
                                    unitAmountMinor: number;
                                    revision: number;
                                    contentEdition: {
                                        benefit: {
                                            kind: "content-edition";
                                            resourceType: "content.edition";
                                            resource: {
                                                route: number;
                                                id: string;
                                            };
                                            version: {
                                                revisionId: string;
                                                sha256: string;
                                            };
                                            action: "edition:read";
                                        };
                                        creatorAccountId: string;
                                        targetSubjectId: string;
                                        source: {
                                            licence: string;
                                        };
                                        saleTermsReference: string;
                                        delivery: "fixed-content-edition";
                                        acquisition: "one-time-account-bound";
                                        quantity: 1;
                                    } | null;
                                    contentPost: {
                                        benefit: {
                                            kind: "content-post";
                                            resourceType: "content.post";
                                            resource: {
                                                route: number;
                                                id: string;
                                            };
                                            action: "post:read";
                                        };
                                        creatorAccountId: string;
                                        targetSubjectId: string;
                                        saleTermsReference: "content-post-revisions-v1";
                                        delivery: "eligible-post-revisions";
                                        acquisition: "one-time-account-bound";
                                        quantity: 1;
                                    } | null;
                                }[];
                                next: string | null;
                                projectionState: "preparing" | "ready";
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
    };
} & {
    v1: {
        commerceMoney: {
            get: {
                body: unknown;
                params: {};
                query: unknown;
                headers: unknown;
                response: {
                    200: {
                        factsVersion: "stripe-money-v1";
                        taxBehavior: "exclusive";
                        configuredSaleCurrencies: {
                            currency: "eur" | "usd";
                            unit: {
                                system: "stripe-api";
                                exponent: 0 | 2;
                                factsVersion: "stripe-money-v1";
                            };
                            minAmountMinor: number;
                            maxAmountMinor: number;
                            chargeMultiple: number;
                        }[];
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
        commerceSales: {
            get: {
                body: unknown;
                params: {};
                query: {
                    cursor?: string;
                    limit?: number;
                };
                headers: unknown;
                response: {
                    200: {
                        sales: {
                            moneyUnit: {
                                system: "stripe-api";
                                exponent: 0 | 2;
                                factsVersion: "stripe-money-v1";
                            } | null;
                            taxBehavior: "exclusive" | null;
                            orderId: string;
                            offerId: string;
                            title: string;
                            targetSubjectId: string;
                            currency: string;
                            unitAmountMinor: number;
                            settlement: "failed" | "paid" | "pending" | "unknown";
                            createdAt: string;
                        }[];
                        next: string | null;
                        projectionState: "preparing" | "ready";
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
} & {
    v1: {
        offers: {
            get: {
                body: unknown;
                params: {};
                query: {
                    cursor?: string;
                    limit?: number;
                };
                headers: unknown;
                response: {
                    200: {
                        offers: {
                            moneyUnit: {
                                system: "stripe-api";
                                exponent: 0 | 2;
                                factsVersion: "stripe-money-v1";
                            } | null;
                            taxBehavior: "exclusive" | null;
                            id: string;
                            targetSubjectId: string;
                            title: string;
                            currency: string;
                            unitAmountMinor: number;
                            taxCode: string;
                            royaltyBasisPoints: number;
                            state: "active" | "delisted";
                            revision: number;
                            contentEdition: {
                                benefit: {
                                    kind: "content-edition";
                                    resourceType: "content.edition";
                                    resource: {
                                        route: number;
                                        id: string;
                                    };
                                    version: {
                                        revisionId: string;
                                        sha256: string;
                                    };
                                    action: "edition:read";
                                };
                                creatorAccountId: string;
                                targetSubjectId: string;
                                source: {
                                    licence: string;
                                };
                                saleTermsReference: string;
                                delivery: "fixed-content-edition";
                                acquisition: "one-time-account-bound";
                                quantity: 1;
                            } | null;
                            contentPost: {
                                benefit: {
                                    kind: "content-post";
                                    resourceType: "content.post";
                                    resource: {
                                        route: number;
                                        id: string;
                                    };
                                    action: "post:read";
                                };
                                creatorAccountId: string;
                                targetSubjectId: string;
                                saleTermsReference: "content-post-revisions-v1";
                                delivery: "eligible-post-revisions";
                                acquisition: "one-time-account-bound";
                                quantity: 1;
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
} & {
    v1: {
        offers: {
            ":offerId": {
                get: {
                    body: unknown;
                    params: {
                        offerId: string;
                    };
                    query: {
                        languages?: string;
                    };
                    headers: unknown;
                    response: {
                        200: {
                            offer: {
                                moneyUnit: {
                                    system: "stripe-api";
                                    exponent: 0 | 2;
                                    factsVersion: "stripe-money-v1";
                                } | null;
                                taxBehavior: "exclusive" | null;
                                contentEdition: {
                                    benefit: {
                                        kind: "content-edition";
                                        resourceType: "content.edition";
                                        resource: {
                                            route: number;
                                            id: string;
                                        };
                                        version: {
                                            revisionId: string;
                                            sha256: string;
                                        };
                                        action: "edition:read";
                                    };
                                    creatorAccountId: string;
                                    targetSubjectId: string;
                                    source: {
                                        licence: string;
                                    };
                                    saleTermsReference: string;
                                    delivery: "fixed-content-edition";
                                    acquisition: "one-time-account-bound";
                                    quantity: 1;
                                } | null;
                                contentPost: {
                                    benefit: {
                                        kind: "content-post";
                                        resourceType: "content.post";
                                        resource: {
                                            route: number;
                                            id: string;
                                        };
                                        action: "post:read";
                                    };
                                    creatorAccountId: string;
                                    targetSubjectId: string;
                                    saleTermsReference: "content-post-revisions-v1";
                                    delivery: "eligible-post-revisions";
                                    acquisition: "one-time-account-bound";
                                    quantity: 1;
                                } | null;
                                id: string;
                                revision: number;
                                targetSubjectId: string;
                                subject: {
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
                                title: string;
                                currency: string;
                                unitAmountMinor: number;
                                state: "active" | "delisted";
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
} & {
    v1: {
        offers: {
            post: {
                body: {
                    postId: string;
                    targetSubjectId?: string;
                    title: string;
                    currency: string;
                    unitAmountMinor: number;
                    taxCode: string;
                } | {
                    contentEditionId: string;
                    title: string;
                    currency: string;
                    unitAmountMinor: number;
                    taxCode: string;
                } | {
                    targetSubjectId: string;
                    title: string;
                    currency: string;
                    unitAmountMinor: number;
                    taxCode: string;
                };
                params: {};
                query: unknown;
                headers: {
                    "idempotency-key": string;
                };
                response: {
                    200: {
                        offer: {
                            id: string;
                            targetSubjectId: string;
                            title: string;
                            currency: string;
                            unitAmountMinor: number;
                            state: "active" | "delisted";
                            summary: SubjectSummary | null;
                            moneyUnit: Readonly<{
                                system: "stripe-api";
                                exponent: 0 | 2;
                                factsVersion: "stripe-money-v1";
                            }> | null;
                            taxBehavior: "exclusive" | null;
                            contentEdition: {
                                source: {
                                    licence: string;
                                };
                                benefit: import("./model.ts").ContentEditionBenefit;
                                creatorAccountId: string;
                                targetSubjectId: string;
                                saleTermsReference: string;
                                delivery: 'fixed-content-edition';
                                acquisition: 'one-time-account-bound';
                                quantity: 1;
                            } | null;
                            contentPost: {
                                benefit: import("./model.ts").ContentPostBenefit;
                                creatorAccountId: string;
                                targetSubjectId: string;
                                saleTermsReference: 'content-post-revisions-v1';
                                delivery: 'eligible-post-revisions';
                                acquisition: 'one-time-account-bound';
                                quantity: 1;
                            } | null;
                        };
                    };
                    201: {
                        offer: {
                            moneyUnit: {
                                system: "stripe-api";
                                exponent: 0 | 2;
                                factsVersion: "stripe-money-v1";
                            } | null;
                            taxBehavior: "exclusive" | null;
                            contentEdition: {
                                benefit: {
                                    kind: "content-edition";
                                    resourceType: "content.edition";
                                    resource: {
                                        route: number;
                                        id: string;
                                    };
                                    version: {
                                        revisionId: string;
                                        sha256: string;
                                    };
                                    action: "edition:read";
                                };
                                creatorAccountId: string;
                                targetSubjectId: string;
                                source: {
                                    licence: string;
                                };
                                saleTermsReference: string;
                                delivery: "fixed-content-edition";
                                acquisition: "one-time-account-bound";
                                quantity: 1;
                            } | null;
                            contentPost: {
                                benefit: {
                                    kind: "content-post";
                                    resourceType: "content.post";
                                    resource: {
                                        route: number;
                                        id: string;
                                    };
                                    action: "post:read";
                                };
                                creatorAccountId: string;
                                targetSubjectId: string;
                                saleTermsReference: "content-post-revisions-v1";
                                delivery: "eligible-post-revisions";
                                acquisition: "one-time-account-bound";
                                quantity: 1;
                            } | null;
                            id: string;
                            targetSubjectId: string;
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
                            title: string;
                            currency: string;
                            unitAmountMinor: number;
                            state: "active" | "delisted";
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
        offers: {
            ":offerId": {
                patch: {
                    body: {
                        unitAmountMinor: number;
                        expectedRevision: number;
                    };
                    params: {
                        offerId: string;
                    };
                    query: unknown;
                    headers: {
                        "idempotency-key": string;
                    };
                    response: {
                        200: {
                            offer: {
                                moneyUnit: {
                                    system: "stripe-api";
                                    exponent: 0 | 2;
                                    factsVersion: "stripe-money-v1";
                                } | null;
                                taxBehavior: "exclusive" | null;
                                contentEdition: {
                                    benefit: {
                                        kind: "content-edition";
                                        resourceType: "content.edition";
                                        resource: {
                                            route: number;
                                            id: string;
                                        };
                                        version: {
                                            revisionId: string;
                                            sha256: string;
                                        };
                                        action: "edition:read";
                                    };
                                    creatorAccountId: string;
                                    targetSubjectId: string;
                                    source: {
                                        licence: string;
                                    };
                                    saleTermsReference: string;
                                    delivery: "fixed-content-edition";
                                    acquisition: "one-time-account-bound";
                                    quantity: 1;
                                } | null;
                                contentPost: {
                                    benefit: {
                                        kind: "content-post";
                                        resourceType: "content.post";
                                        resource: {
                                            route: number;
                                            id: string;
                                        };
                                        action: "post:read";
                                    };
                                    creatorAccountId: string;
                                    targetSubjectId: string;
                                    saleTermsReference: "content-post-revisions-v1";
                                    delivery: "eligible-post-revisions";
                                    acquisition: "one-time-account-bound";
                                    quantity: 1;
                                } | null;
                                id: string;
                                targetSubjectId: string;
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
                                title: string;
                                currency: string;
                                unitAmountMinor: number;
                                state: "active" | "delisted";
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
        offers: {
            ":offerId": {
                $delist: {
                    post: {
                        body: {
                            expectedRevision: number;
                        };
                        params: {
                            offerId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                offer: {
                                    moneyUnit: {
                                        system: "stripe-api";
                                        exponent: 0 | 2;
                                        factsVersion: "stripe-money-v1";
                                    } | null;
                                    taxBehavior: "exclusive" | null;
                                    contentEdition: {
                                        benefit: {
                                            kind: "content-edition";
                                            resourceType: "content.edition";
                                            resource: {
                                                route: number;
                                                id: string;
                                            };
                                            version: {
                                                revisionId: string;
                                                sha256: string;
                                            };
                                            action: "edition:read";
                                        };
                                        creatorAccountId: string;
                                        targetSubjectId: string;
                                        source: {
                                            licence: string;
                                        };
                                        saleTermsReference: string;
                                        delivery: "fixed-content-edition";
                                        acquisition: "one-time-account-bound";
                                        quantity: 1;
                                    } | null;
                                    contentPost: {
                                        benefit: {
                                            kind: "content-post";
                                            resourceType: "content.post";
                                            resource: {
                                                route: number;
                                                id: string;
                                            };
                                            action: "post:read";
                                        };
                                        creatorAccountId: string;
                                        targetSubjectId: string;
                                        saleTermsReference: "content-post-revisions-v1";
                                        delivery: "eligible-post-revisions";
                                        acquisition: "one-time-account-bound";
                                        quantity: 1;
                                    } | null;
                                    id: string;
                                    targetSubjectId: string;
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
                                    title: string;
                                    currency: string;
                                    unitAmountMinor: number;
                                    state: "active" | "delisted";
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
        orders: {
            post: {
                body: {
                    offerId: string;
                    expectedOfferRevision: number;
                };
                params: {};
                query: unknown;
                headers: {
                    "idempotency-key": string;
                };
                response: {
                    200: {
                        order: {
                            id: string;
                            offerId: string;
                            settlement: import("./model.ts").Settlement;
                            checkoutUrl: string | null;
                            checkoutExpiresAt: string | null;
                            entitlementId: string | null;
                            moneyUnit: Readonly<{
                                system: "stripe-api";
                                exponent: 0 | 2;
                                factsVersion: "stripe-money-v1";
                            }> | null;
                            taxBehavior: "exclusive" | null;
                            contentEdition: {
                                source: {
                                    licence: string;
                                };
                                benefit: import("./model.ts").ContentEditionBenefit;
                                creatorAccountId: string;
                                targetSubjectId: string;
                                saleTermsReference: string;
                                delivery: 'fixed-content-edition';
                                acquisition: 'one-time-account-bound';
                                quantity: 1;
                            } | null;
                            contentPost: {
                                benefit: import("./model.ts").ContentPostBenefit;
                                creatorAccountId: string;
                                targetSubjectId: string;
                                saleTermsReference: 'content-post-revisions-v1';
                                delivery: 'eligible-post-revisions';
                                acquisition: 'one-time-account-bound';
                                quantity: 1;
                            } | null;
                            createdAt: string;
                        };
                    };
                    201: {
                        order: {
                            moneyUnit: {
                                system: "stripe-api";
                                exponent: 0 | 2;
                                factsVersion: "stripe-money-v1";
                            } | null;
                            taxBehavior: "exclusive" | null;
                            contentEdition: {
                                benefit: {
                                    kind: "content-edition";
                                    resourceType: "content.edition";
                                    resource: {
                                        route: number;
                                        id: string;
                                    };
                                    version: {
                                        revisionId: string;
                                        sha256: string;
                                    };
                                    action: "edition:read";
                                };
                                creatorAccountId: string;
                                targetSubjectId: string;
                                source: {
                                    licence: string;
                                };
                                saleTermsReference: string;
                                delivery: "fixed-content-edition";
                                acquisition: "one-time-account-bound";
                                quantity: 1;
                            } | null;
                            contentPost: {
                                benefit: {
                                    kind: "content-post";
                                    resourceType: "content.post";
                                    resource: {
                                        route: number;
                                        id: string;
                                    };
                                    action: "post:read";
                                };
                                creatorAccountId: string;
                                targetSubjectId: string;
                                saleTermsReference: "content-post-revisions-v1";
                                delivery: "eligible-post-revisions";
                                acquisition: "one-time-account-bound";
                                quantity: 1;
                            } | null;
                            id: string;
                            offerId: string;
                            settlement: "failed" | "paid" | "pending" | "unknown";
                            checkoutUrl: string | null;
                            checkoutExpiresAt: string | null;
                            entitlementId: string | null;
                            createdAt: string;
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
                    409: Response | {
                        type: unknown;
                        title: unknown;
                        status: number;
                        retryable: unknown;
                        request_id: string;
                        detail: unknown;
                        errors: unknown;
                        code: "acquisition_pending";
                        effect_status: "not_applied";
                        orderId?: string;
                    } | {
                        type: unknown;
                        title: unknown;
                        status: number;
                        retryable: unknown;
                        request_id: string;
                        detail: unknown;
                        errors: unknown;
                        code: "benefit_already_owned";
                        effect_status: "not_applied";
                        orderId?: string;
                        entitlementId?: string;
                    } | {
                        type: unknown;
                        title: unknown;
                        status: number;
                        retryable: unknown;
                        effect_status: "applied" | "not_applicable" | "not_applied" | "unknown";
                        request_id: string;
                        detail: unknown;
                        errors: unknown;
                        code: "offer_revision_conflict" | "offer_unavailable";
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
        orders: {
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
                        orders: {
                            moneyUnit: {
                                system: "stripe-api";
                                exponent: 0 | 2;
                                factsVersion: "stripe-money-v1";
                            } | null;
                            taxBehavior: "exclusive" | null;
                            contentEdition: {
                                benefit: {
                                    kind: "content-edition";
                                    resourceType: "content.edition";
                                    resource: {
                                        route: number;
                                        id: string;
                                    };
                                    version: {
                                        revisionId: string;
                                        sha256: string;
                                    };
                                    action: "edition:read";
                                };
                                creatorAccountId: string;
                                targetSubjectId: string;
                                source: {
                                    licence: string;
                                };
                                saleTermsReference: string;
                                delivery: "fixed-content-edition";
                                acquisition: "one-time-account-bound";
                                quantity: 1;
                            } | null;
                            contentPost: {
                                benefit: {
                                    kind: "content-post";
                                    resourceType: "content.post";
                                    resource: {
                                        route: number;
                                        id: string;
                                    };
                                    action: "post:read";
                                };
                                creatorAccountId: string;
                                targetSubjectId: string;
                                saleTermsReference: "content-post-revisions-v1";
                                delivery: "eligible-post-revisions";
                                acquisition: "one-time-account-bound";
                                quantity: 1;
                            } | null;
                            id: string;
                            offerId: string;
                            settlement: "failed" | "paid" | "pending" | "unknown";
                            checkoutUrl: string | null;
                            checkoutExpiresAt: string | null;
                            entitlementId: string | null;
                            createdAt: string;
                            title: string;
                            targetSubjectId: string;
                            offerRevision: number;
                            currency: string;
                            unitAmountMinor: number;
                            taxCode: string;
                            amountTaxMinor: number | null;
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
} & {
    v1: {
        orders: {
            ":orderId": {
                get: {
                    body: unknown;
                    params: {
                        orderId: string;
                    };
                    query: {
                        languages?: string;
                    };
                    headers: unknown;
                    response: {
                        200: {
                            order: {
                                moneyUnit: {
                                    system: "stripe-api";
                                    exponent: 0 | 2;
                                    factsVersion: "stripe-money-v1";
                                } | null;
                                taxBehavior: "exclusive" | null;
                                contentEdition: {
                                    benefit: {
                                        kind: "content-edition";
                                        resourceType: "content.edition";
                                        resource: {
                                            route: number;
                                            id: string;
                                        };
                                        version: {
                                            revisionId: string;
                                            sha256: string;
                                        };
                                        action: "edition:read";
                                    };
                                    creatorAccountId: string;
                                    targetSubjectId: string;
                                    source: {
                                        licence: string;
                                    };
                                    saleTermsReference: string;
                                    delivery: "fixed-content-edition";
                                    acquisition: "one-time-account-bound";
                                    quantity: 1;
                                } | null;
                                contentPost: {
                                    benefit: {
                                        kind: "content-post";
                                        resourceType: "content.post";
                                        resource: {
                                            route: number;
                                            id: string;
                                        };
                                        action: "post:read";
                                    };
                                    creatorAccountId: string;
                                    targetSubjectId: string;
                                    saleTermsReference: "content-post-revisions-v1";
                                    delivery: "eligible-post-revisions";
                                    acquisition: "one-time-account-bound";
                                    quantity: 1;
                                } | null;
                                id: string;
                                offerId: string;
                                title: string;
                                currency: string;
                                unitAmountMinor: number;
                                taxCode: string;
                                amountTaxMinor: number | null;
                                recordedCharge: {
                                    currency: string;
                                    moneyUnit: {
                                        system: "stripe-api";
                                        exponent: 0 | 2;
                                        factsVersion: "stripe-money-v1";
                                    };
                                    amountTotalMinor: number;
                                    amountTaxMinor: number | null;
                                } | null;
                                recordedPresentment: {
                                    currency: string;
                                    moneyUnit: {
                                        system: "stripe-api";
                                        exponent: 0 | 2;
                                        factsVersion: "stripe-money-v1";
                                    };
                                    amountTotalMinor: number;
                                } | null;
                                targetSubjectId: string;
                                subject: {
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
                                settlement: "failed" | "paid" | "pending" | "unknown";
                                checkoutUrl: string | null;
                                checkoutExpiresAt: string | null;
                                entitlementId: string | null;
                                createdAt: string;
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
        orders: {
            ":orderId": {
                $reconcile: {
                    post: {
                        body: object;
                        params: {
                            orderId: string;
                        };
                        query: unknown;
                        headers: {
                            authorization?: string;
                            "idempotency-key": string;
                        };
                        response: {
                            200: Readonly<{
                                orderId: string;
                                reconciliation: 'queued';
                            }>;
                            202: {
                                orderId: string;
                                reconciliation: "queued";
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
        entitlements: {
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
                        entitlements: {
                            contentEdition: {
                                benefit: {
                                    kind: "content-edition";
                                    resourceType: "content.edition";
                                    resource: {
                                        route: number;
                                        id: string;
                                    };
                                    version: {
                                        revisionId: string;
                                        sha256: string;
                                    };
                                    action: "edition:read";
                                };
                                creatorAccountId: string;
                                targetSubjectId: string;
                                source: {
                                    licence: string;
                                };
                                saleTermsReference: string;
                                delivery: "fixed-content-edition";
                                acquisition: "one-time-account-bound";
                                quantity: 1;
                            } | null;
                            contentPost: {
                                benefit: {
                                    kind: "content-post";
                                    resourceType: "content.post";
                                    resource: {
                                        route: number;
                                        id: string;
                                    };
                                    action: "post:read";
                                };
                                creatorAccountId: string;
                                targetSubjectId: string;
                                saleTermsReference: "content-post-revisions-v1";
                                delivery: "eligible-post-revisions";
                                acquisition: "one-time-account-bound";
                                quantity: 1;
                            } | null;
                            id: string;
                            offerId: string;
                            orderId: string;
                            targetSubjectId: string;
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
                            grantedAt: string;
                            revokedAt: string | null;
                            revokeReason: "dispute" | "refund" | null;
                            active: boolean;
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
}, "get", "/v1/entitlements/:entitlementId", import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
    params: import("typebox").TObject<{
        entitlementId: import("typebox").TString;
    }>;
    response: {
        200: import("typebox").TObject<{
            entitlement: import("typebox").TObject<{
                contentEdition: import("typebox").TUnion<[import("typebox").TNull, import("typebox").TObject<{
                    benefit: import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"content-edition">;
                        resourceType: import("typebox").TLiteral<"content.edition">;
                        resource: import("typebox").TObject<{
                            route: import("typebox").TInteger;
                            id: import("typebox").TString;
                        }>;
                        version: import("typebox").TObject<{
                            revisionId: import("typebox").TString;
                            sha256: import("typebox").TString;
                        }>;
                        action: import("typebox").TLiteral<"edition:read">;
                    }>;
                    creatorAccountId: import("typebox").TString;
                    targetSubjectId: import("typebox").TString;
                    source: import("typebox").TObject<{
                        licence: import("typebox").TString;
                    }>;
                    saleTermsReference: import("typebox").TString;
                    delivery: import("typebox").TLiteral<"fixed-content-edition">;
                    acquisition: import("typebox").TLiteral<"one-time-account-bound">;
                    quantity: import("typebox").TLiteral<1>;
                }>]>;
                contentPost: import("typebox").TUnion<[import("typebox").TNull, import("typebox").TObject<{
                    benefit: import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"content-post">;
                        resourceType: import("typebox").TLiteral<"content.post">;
                        resource: import("typebox").TObject<{
                            route: import("typebox").TInteger;
                            id: import("typebox").TString;
                        }>;
                        action: import("typebox").TLiteral<"post:read">;
                    }>;
                    creatorAccountId: import("typebox").TString;
                    targetSubjectId: import("typebox").TString;
                    saleTermsReference: import("typebox").TLiteral<"content-post-revisions-v1">;
                    delivery: import("typebox").TLiteral<"eligible-post-revisions">;
                    acquisition: import("typebox").TLiteral<"one-time-account-bound">;
                    quantity: import("typebox").TLiteral<1>;
                }>]>;
                id: import("typebox").TString;
                offerId: import("typebox").TString;
                orderId: import("typebox").TString;
                targetSubjectId: import("typebox").TString;
                summary: import("typebox").TUnion<[import("typebox").TObject<{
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
                }>, import("typebox").TNull]>;
                grantedAt: import("typebox").TString;
                revokedAt: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                revokeReason: import("typebox").TUnion<[import("typebox").TLiteral<"refund">, import("typebox").TLiteral<"dispute">, import("typebox").TNull]>;
                active: import("typebox").TBoolean;
            }>;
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
        'x-exposure': "gate:purchases" | "gate:selling";
        'x-action': string;
        security: {}[];
        'x-authority-anchor': string;
        'x-authority-resource-types': string[];
    };
}, {}, "/v1/entitlements/:entitlementId">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>, {}, ({ params, actor, authorize, admission, job, session, set }: {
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
            entitlement: {
                contentEdition: {
                    benefit: {
                        kind: "content-edition";
                        resourceType: "content.edition";
                        resource: {
                            route: number;
                            id: string;
                        };
                        version: {
                            revisionId: string;
                            sha256: string;
                        };
                        action: "edition:read";
                    };
                    creatorAccountId: string;
                    targetSubjectId: string;
                    source: {
                        licence: string;
                    };
                    saleTermsReference: string;
                    delivery: "fixed-content-edition";
                    acquisition: "one-time-account-bound";
                    quantity: 1;
                } | null;
                contentPost: {
                    benefit: {
                        kind: "content-post";
                        resourceType: "content.post";
                        resource: {
                            route: number;
                            id: string;
                        };
                        action: "post:read";
                    };
                    creatorAccountId: string;
                    targetSubjectId: string;
                    saleTermsReference: "content-post-revisions-v1";
                    delivery: "eligible-post-revisions";
                    acquisition: "one-time-account-bound";
                    quantity: 1;
                } | null;
                id: string;
                offerId: string;
                orderId: string;
                targetSubjectId: string;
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
                grantedAt: string;
                revokedAt: string | null;
                revokeReason: "dispute" | "refund" | null;
                active: boolean;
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
            entitlement: {
                contentEdition: {
                    benefit: {
                        kind: "content-edition";
                        resourceType: "content.edition";
                        resource: {
                            route: number;
                            id: string;
                        };
                        version: {
                            revisionId: string;
                            sha256: string;
                        };
                        action: "edition:read";
                    };
                    creatorAccountId: string;
                    targetSubjectId: string;
                    source: {
                        licence: string;
                    };
                    saleTermsReference: string;
                    delivery: "fixed-content-edition";
                    acquisition: "one-time-account-bound";
                    quantity: 1;
                } | null;
                contentPost: {
                    benefit: {
                        kind: "content-post";
                        resourceType: "content.post";
                        resource: {
                            route: number;
                            id: string;
                        };
                        action: "post:read";
                    };
                    creatorAccountId: string;
                    targetSubjectId: string;
                    saleTermsReference: "content-post-revisions-v1";
                    delivery: "eligible-post-revisions";
                    acquisition: "one-time-account-bound";
                    quantity: 1;
                } | null;
                id: string;
                offerId: string;
                orderId: string;
                targetSubjectId: string;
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
                grantedAt: string;
                revokedAt: string | null;
                revokeReason: "dispute" | "refund" | null;
                active: boolean;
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
        params: import("typebox").TObject<{
            entitlementId: import("typebox").TString;
        }>;
        response: {
            200: import("typebox").TObject<{
                entitlement: import("typebox").TObject<{
                    contentEdition: import("typebox").TUnion<[import("typebox").TNull, import("typebox").TObject<{
                        benefit: import("typebox").TObject<{
                            kind: import("typebox").TLiteral<"content-edition">;
                            resourceType: import("typebox").TLiteral<"content.edition">;
                            resource: import("typebox").TObject<{
                                route: import("typebox").TInteger;
                                id: import("typebox").TString;
                            }>;
                            version: import("typebox").TObject<{
                                revisionId: import("typebox").TString;
                                sha256: import("typebox").TString;
                            }>;
                            action: import("typebox").TLiteral<"edition:read">;
                        }>;
                        creatorAccountId: import("typebox").TString;
                        targetSubjectId: import("typebox").TString;
                        source: import("typebox").TObject<{
                            licence: import("typebox").TString;
                        }>;
                        saleTermsReference: import("typebox").TString;
                        delivery: import("typebox").TLiteral<"fixed-content-edition">;
                        acquisition: import("typebox").TLiteral<"one-time-account-bound">;
                        quantity: import("typebox").TLiteral<1>;
                    }>]>;
                    contentPost: import("typebox").TUnion<[import("typebox").TNull, import("typebox").TObject<{
                        benefit: import("typebox").TObject<{
                            kind: import("typebox").TLiteral<"content-post">;
                            resourceType: import("typebox").TLiteral<"content.post">;
                            resource: import("typebox").TObject<{
                                route: import("typebox").TInteger;
                                id: import("typebox").TString;
                            }>;
                            action: import("typebox").TLiteral<"post:read">;
                        }>;
                        creatorAccountId: import("typebox").TString;
                        targetSubjectId: import("typebox").TString;
                        saleTermsReference: import("typebox").TLiteral<"content-post-revisions-v1">;
                        delivery: import("typebox").TLiteral<"eligible-post-revisions">;
                        acquisition: import("typebox").TLiteral<"one-time-account-bound">;
                        quantity: import("typebox").TLiteral<1>;
                    }>]>;
                    id: import("typebox").TString;
                    offerId: import("typebox").TString;
                    orderId: import("typebox").TString;
                    targetSubjectId: import("typebox").TString;
                    summary: import("typebox").TUnion<[import("typebox").TObject<{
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
                    }>, import("typebox").TNull]>;
                    grantedAt: import("typebox").TString;
                    revokedAt: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                    revokeReason: import("typebox").TUnion<[import("typebox").TLiteral<"refund">, import("typebox").TLiteral<"dispute">, import("typebox").TNull]>;
                    active: import("typebox").TBoolean;
                }>;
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
            'x-exposure': "gate:purchases" | "gate:selling";
            'x-action': string;
            security: {}[];
            'x-authority-anchor': string;
            'x-authority-resource-types': string[];
        };
    }, {}, "/v1/entitlements/:entitlementId">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>>, NoInfer<import("elysia").DefaultSingleton & {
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
        entitlementId: string;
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
    entitlement: {
        id: string;
        offerId: string;
        orderId: string;
        targetSubjectId: string;
        grantedAt: string;
        revokedAt: string | null;
        revokeReason: import("./model.ts").RevokeReason | null;
        active: boolean;
        contentEdition: {
            source: {
                licence: string;
            };
            benefit: import("./model.ts").ContentEditionBenefit;
            creatorAccountId: string;
            targetSubjectId: string;
            saleTermsReference: string;
            delivery: 'fixed-content-edition';
            acquisition: 'one-time-account-bound';
            quantity: 1;
        } | null;
        contentPost: {
            benefit: import("./model.ts").ContentPostBenefit;
            creatorAccountId: string;
            targetSubjectId: string;
            saleTermsReference: 'content-post-revisions-v1';
            delivery: 'eligible-post-revisions';
            acquisition: 'one-time-account-bound';
            quantity: 1;
        } | null;
        summary: SubjectSummary | null;
    };
}>, {
    params: import("typebox").TObject<{
        entitlementId: import("typebox").TString;
    }>;
    response: {
        200: import("typebox").TObject<{
            entitlement: import("typebox").TObject<{
                contentEdition: import("typebox").TUnion<[import("typebox").TNull, import("typebox").TObject<{
                    benefit: import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"content-edition">;
                        resourceType: import("typebox").TLiteral<"content.edition">;
                        resource: import("typebox").TObject<{
                            route: import("typebox").TInteger;
                            id: import("typebox").TString;
                        }>;
                        version: import("typebox").TObject<{
                            revisionId: import("typebox").TString;
                            sha256: import("typebox").TString;
                        }>;
                        action: import("typebox").TLiteral<"edition:read">;
                    }>;
                    creatorAccountId: import("typebox").TString;
                    targetSubjectId: import("typebox").TString;
                    source: import("typebox").TObject<{
                        licence: import("typebox").TString;
                    }>;
                    saleTermsReference: import("typebox").TString;
                    delivery: import("typebox").TLiteral<"fixed-content-edition">;
                    acquisition: import("typebox").TLiteral<"one-time-account-bound">;
                    quantity: import("typebox").TLiteral<1>;
                }>]>;
                contentPost: import("typebox").TUnion<[import("typebox").TNull, import("typebox").TObject<{
                    benefit: import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"content-post">;
                        resourceType: import("typebox").TLiteral<"content.post">;
                        resource: import("typebox").TObject<{
                            route: import("typebox").TInteger;
                            id: import("typebox").TString;
                        }>;
                        action: import("typebox").TLiteral<"post:read">;
                    }>;
                    creatorAccountId: import("typebox").TString;
                    targetSubjectId: import("typebox").TString;
                    saleTermsReference: import("typebox").TLiteral<"content-post-revisions-v1">;
                    delivery: import("typebox").TLiteral<"eligible-post-revisions">;
                    acquisition: import("typebox").TLiteral<"one-time-account-bound">;
                    quantity: import("typebox").TLiteral<1>;
                }>]>;
                id: import("typebox").TString;
                offerId: import("typebox").TString;
                orderId: import("typebox").TString;
                targetSubjectId: import("typebox").TString;
                summary: import("typebox").TUnion<[import("typebox").TObject<{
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
                }>, import("typebox").TNull]>;
                grantedAt: import("typebox").TString;
                revokedAt: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                revokeReason: import("typebox").TUnion<[import("typebox").TLiteral<"refund">, import("typebox").TLiteral<"dispute">, import("typebox").TNull]>;
                active: import("typebox").TBoolean;
            }>;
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
        'x-exposure': "gate:purchases" | "gate:selling";
        'x-action': string;
        security: {}[];
        'x-authority-anchor': string;
        'x-authority-resource-types': string[];
    };
}> & import("elysia/types").AddRoute<"", "local", import("elysia").DefaultSingleton, {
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
}, "post", "/v1/webhooks/stripe", import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
    parse: "none";
    detail: {
        hide: true;
        'x-exposure': string;
        'x-rate-limit': Readonly<{
            family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
            units: 1 | 'commands';
        }>;
    };
    response: {
        200: import("typebox").TObject<{
            received: import("typebox").TLiteral<true>;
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
}, {}, "/v1/webhooks/stripe">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>, {}, ({ request }: {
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
            received: true;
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
            received: true;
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
        parse: "none";
        detail: {
            hide: true;
            'x-exposure': string;
            'x-rate-limit': Readonly<{
                family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
                units: 1 | 'commands';
            }>;
        };
        response: {
            200: import("typebox").TObject<{
                received: import("typebox").TLiteral<true>;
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
    }, {}, "/v1/webhooks/stripe">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>>, NoInfer<import("elysia").DefaultSingleton & {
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
    received: true;
}>, {
    parse: "none";
    detail: {
        hide: true;
        'x-exposure': string;
        'x-rate-limit': Readonly<{
            family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
            units: 1 | 'commands';
        }>;
    };
    response: {
        200: import("typebox").TObject<{
            received: import("typebox").TLiteral<true>;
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
}>;
export {};
