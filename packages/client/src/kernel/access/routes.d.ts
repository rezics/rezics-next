import { type EditorPreferences, type EditorPreferencePatch } from '@rezics/editor/preferences';
import type { Pool } from 'pg';
import type { TSchema } from 'typebox';
import { type createApp } from '../http/route-metadata.ts';
import { type Notifications } from './notification-kinds.ts';
import { type Access, type AccessRealmRoleReader } from './check.ts';
import { type AccountProfileEditing, type EditableAccountProfile } from './account-edit-profile.ts';
import { type PublicIdentity, type PublicHandleIdentity, type PublicAccountProfile } from './account-data.ts';
import { type GrantReadPage } from './grant-read.ts';
import type { ViewerActionResources } from './viewer-actions.ts';
import { type OrganizationSpeakersPage } from './organization-speakers.ts';
import { type AccountRealmsPage } from './account-realms.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { type AgentVerificationRequest, type PendingVerificationPage } from './agent-verification.ts';
export declare function accessRoutes(app: ReturnType<typeof createApp>, dependencies: {
    pool: Pool;
    access: () => Access;
    clock: () => Date;
    tokens: KeyRing;
    realmRoleReader?: AccessRealmRoleReader;
    grantResources?: () => ViewerActionResources;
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
        accounts: {
            ":accountId": {
                "publishing-grants": {
                    get: {
                        body: unknown;
                        params: {
                            accountId: string;
                        };
                        query: {
                            after?: string;
                            limit?: string | number;
                        };
                        headers: unknown;
                        response: {
                            200: {
                                grants: {
                                    recipient: {
                                        kind: "account";
                                        id: string;
                                    } | {
                                        kind: "organization";
                                        id: string;
                                        role: "member" | "owner";
                                    };
                                    placeId: string;
                                    threadId?: string;
                                    actions: ("post:create" | "thread:create")[];
                                    expiresAt: string;
                                    accountId: string;
                                    grantId: string;
                                    createdAt: string;
                                    status: "active" | "expired" | "pending" | "revoked";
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
                            410: Response | {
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
        accounts: {
            ":accountId": {
                "publishing-grants": {
                    ":grantId": {
                        get: {
                            body: unknown;
                            params: {
                                accountId: string;
                                grantId: string;
                            };
                            query: unknown;
                            headers: unknown;
                            response: {
                                200: {
                                    grant: {
                                        recipient: {
                                            kind: "account";
                                            id: string;
                                        } | {
                                            kind: "organization";
                                            id: string;
                                            role: "member" | "owner";
                                        };
                                        placeId: string;
                                        threadId?: string;
                                        actions: ("post:create" | "thread:create")[];
                                        expiresAt: string;
                                        accountId: string;
                                        grantId: string;
                                        createdAt: string;
                                        status: "active" | "expired" | "pending" | "revoked";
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
                                410: Response | {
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
        accounts: {
            ":accountId": {
                "publishing-grants": {
                    post: {
                        body: {
                            recipient: {
                                kind: "account";
                                id: string;
                            } | {
                                kind: "organization";
                                id: string;
                                role: "member" | "owner";
                            };
                            placeId: string;
                            threadId?: string;
                            actions: ("post:create" | "thread:create")[];
                            expiresAt: string;
                            expectedOperatorId?: string;
                            pairing?: string;
                        };
                        params: {
                            accountId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            201: {
                                grant: {
                                    recipient: {
                                        kind: "account";
                                        id: string;
                                    } | {
                                        kind: "organization";
                                        id: string;
                                        role: "member" | "owner";
                                    };
                                    placeId: string;
                                    threadId?: string;
                                    actions: ("post:create" | "thread:create")[];
                                    expiresAt: string;
                                    accountId: string;
                                    grantId: string;
                                    createdAt: string;
                                    status: "active" | "expired" | "pending" | "revoked";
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
                            410: Response | {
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
        accounts: {
            ":accountId": {
                "publishing-grants": {
                    ":grantId": {
                        claim: {
                            post: {
                                body: {
                                    pairing: string;
                                };
                                params: {
                                    accountId: string;
                                    grantId: string;
                                };
                                query: unknown;
                                headers: {
                                    "idempotency-key": string;
                                };
                                response: {
                                    200: {
                                        grant: {
                                            recipient: {
                                                kind: "account";
                                                id: string;
                                            } | {
                                                kind: "organization";
                                                id: string;
                                                role: "member" | "owner";
                                            };
                                            placeId: string;
                                            threadId?: string;
                                            actions: ("post:create" | "thread:create")[];
                                            expiresAt: string;
                                            accountId: string;
                                            grantId: string;
                                            createdAt: string;
                                            status: "active" | "expired" | "pending" | "revoked";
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
                                    410: Response | {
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
        accounts: {
            ":accountId": {
                "publishing-grants": {
                    ":grantId": {
                        delete: {
                            body: unknown;
                            params: {
                                accountId: string;
                                grantId: string;
                            };
                            query: unknown;
                            headers: {
                                "idempotency-key": string;
                            };
                            response: {
                                200: {
                                    revoked: true;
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
                                410: Response | {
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
        grants: {
            get: {
                body: unknown;
                params: {};
                query: {
                    resourceId: string;
                    cursor?: string;
                };
                headers: unknown;
                response: {
                    200: GrantReadPage;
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
        accounts: {
            ":accountId": {
                profile: {
                    get: {
                        body: unknown;
                        params: {
                            accountId: string;
                        };
                        query: unknown;
                        headers: unknown;
                        response: {
                            200: {
                                profile: EditableAccountProfile;
                                editing: AccountProfileEditing;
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
    };
} & {
    v1: {
        accounts: {
            ":accountId": {
                patch: {
                    body: {
                        displayName?: string | null;
                        biography?: string | null;
                        avatar?: string | null;
                        links?: {
                            label: string;
                            url: string;
                        }[];
                        publicViews?: {
                            posts?: boolean;
                            reviews?: boolean;
                            collections?: boolean;
                            realms?: boolean;
                        };
                        speakersListed?: boolean;
                    };
                    params: {
                        accountId: string;
                    };
                    query: unknown;
                    headers: {
                        "idempotency-key": string;
                    };
                    response: {
                        200: {
                            accountId: string;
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
    };
} & {
    v1: {
        accounts: {
            ":accountId": {
                $requestVerification: {
                    post: {
                        body: {
                            subject: string;
                            statement: string;
                            links: {
                                label: string;
                                url: string;
                            }[];
                        };
                        params: {
                            accountId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            201: {
                                verificationRequest: AgentVerificationRequest;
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
                                type: unknown;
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
        accounts: {
            ":accountId": {
                verification: {
                    get: {
                        body: unknown;
                        params: {
                            accountId: string;
                        };
                        query: unknown;
                        headers: unknown;
                        response: {
                            200: {
                                verificationRequest: AgentVerificationRequest | null;
                                viewerActions: {
                                    action: string;
                                    operations: string[];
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
    };
} & {
    v1: {
        accounts: {
            ":accountId": {
                $withdrawVerification: {
                    post: {
                        body: object;
                        params: {
                            accountId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                verificationRequest: AgentVerificationRequest;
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
                                type: unknown;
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
        "verification-requests": {
            get: {
                body: unknown;
                params: {};
                query: {
                    state: "pending";
                    cursor?: string;
                    limit?: string | number;
                };
                headers: unknown;
                response: {
                    200: PendingVerificationPage;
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
        "verification-requests": {
            ":requestId": {
                $approve: {
                    post: {
                        body: {
                            reason?: string;
                        };
                        params: {
                            requestId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                verificationRequest: AgentVerificationRequest;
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
                                type: unknown;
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
        "verification-requests": {
            ":requestId": {
                $reject: {
                    post: {
                        body: {
                            reason?: string;
                        };
                        params: {
                            requestId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                verificationRequest: AgentVerificationRequest;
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
                                type: unknown;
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
        accounts: {
            ":accountId": {
                $revokeVerification: {
                    post: {
                        body: {
                            reason?: string;
                        };
                        params: {
                            accountId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                reversal: {
                                    accountId: string;
                                    catalogueSubjectId: string;
                                    verificationReceiptId: string;
                                    receiptId: string;
                                    requestedBy: string;
                                    kind: "released" | "revoked";
                                    reason: string | null;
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
        accounts: {
            ":accountId": {
                $releaseVerification: {
                    post: {
                        body: unknown;
                        params: {
                            accountId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                reversal: {
                                    accountId: string;
                                    catalogueSubjectId: string;
                                    verificationReceiptId: string;
                                    receiptId: string;
                                    requestedBy: string;
                                    kind: "released" | "revoked";
                                    reason: string | null;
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
        accounts: {
            ":accountId": {
                preferences: {
                    get: {
                        body: unknown;
                        params: {
                            accountId: string;
                        };
                        query: unknown;
                        headers: unknown;
                        response: {
                            200: {
                                spoilerLevel: 0 | 1 | 2;
                                suitability: "blur" | "show";
                                shelf: {
                                    recordAudiences?: {
                                        state?: "private" | "public";
                                        like?: "private" | "public";
                                        rating?: "private" | "public";
                                        follow?: "private" | "public";
                                        collection?: "private" | "public";
                                    };
                                    layouts?: Record<string, "grid" | "list" | "table">;
                                    sorts?: {
                                        [x: string]: {
                                            field: "added" | "finished" | "last_activity" | "progress" | "rating" | "release_date" | "title";
                                            direction: "asc" | "desc";
                                        } | undefined;
                                        [x: number]: {
                                            field: "added" | "finished" | "last_activity" | "progress" | "rating" | "release_date" | "title";
                                            direction: "asc" | "desc";
                                        };
                                    };
                                    gridSize?: "large" | "medium" | "small";
                                    tableColumns?: ("added" | "cover" | "creator" | "finished" | "last_activity" | "progress" | "rating" | "started" | "status" | "title" | "type")[];
                                };
                                editor: EditorPreferences | EditorPreferencePatch;
                                sidebar: {
                                    sections: {
                                        id: string;
                                        title?: string;
                                        visible: boolean;
                                        collapsed: boolean;
                                        limit: number;
                                        items: string[];
                                    }[];
                                    favorites: string[];
                                    hidden: string[];
                                    directories: {
                                        zone?: string;
                                        realm?: string;
                                    };
                                    feeds?: {
                                        id: string;
                                        title: string;
                                        sources: ("authors" | "books" | "channels" | "collections" | "games" | "realms" | "studios" | "subjects")[];
                                        events: ("collections" | "discussions" | "posts" | "releases" | "replies" | "updates")[];
                                        collectionId?: string;
                                        collectionSources?: ("authors" | "books" | "channels" | "games" | "studios" | "subjects")[];
                                        pinned: boolean;
                                    }[];
                                    feedMixes?: {
                                        id: string;
                                        title: string;
                                        pinned?: boolean;
                                        stream: "following" | "home";
                                    }[];
                                    interests?: {
                                        property: "schema:genre" | "schema:keywords";
                                        scheme: string;
                                        concept: string;
                                        label: string;
                                    }[];
                                    topicFeeds?: {
                                        id: string;
                                        title: string;
                                        pinned: boolean;
                                        terms: {
                                            property: "schema:genre" | "schema:keywords";
                                            scheme: string;
                                            concept: string;
                                            label: string;
                                        }[];
                                        zone?: {
                                            id: string;
                                            route: string;
                                            node: string;
                                            group?: string;
                                        };
                                    }[];
                                    feedTabs?: string[];
                                    feedTuning?: {
                                        id: string;
                                        more: string[];
                                        less: string[];
                                        keep: string[];
                                        pause?: {
                                            phrases: string[];
                                            until: number;
                                        };
                                        variety: boolean;
                                        learning: "off" | "private" | "shared";
                                    }[];
                                } | null;
                                notifications: Notifications;
                                version: number;
                                page: {
                                    version: number;
                                    kinds: {
                                        kind: string;
                                        optional: boolean;
                                        default: boolean;
                                        enabled: boolean;
                                    }[];
                                    actions: {
                                        name: "edit" | "reset";
                                        expectedVersion: number;
                                    }[];
                                };
                                viewerState: "current";
                                allowedActions: {
                                    read: {
                                        allowed: true;
                                    } | {
                                        allowed: false;
                                        reason: "not_authorized";
                                    };
                                    update: {
                                        allowed: true;
                                    } | {
                                        allowed: false;
                                        reason: "not_authorized";
                                    };
                                };
                                reading: {
                                    supported: {
                                        spoilerLevels: (0 | 1 | 2)[];
                                        suitability: ("blur" | "show")[];
                                    };
                                    effective: {
                                        spoilerLevel: 0 | 1 | 2;
                                        suitability: "blur" | "show";
                                    };
                                    defaults: {
                                        spoilerLevel: 0;
                                        suitability: "blur";
                                    };
                                };
                                shelfAdvice: {
                                    supported: {
                                        layouts: ("grid" | "list" | "table")[];
                                        tabs: ("all" | "completed" | "dropped" | "in_progress" | "paused" | "planned")[];
                                        sortFields: ("added" | "finished" | "last_activity" | "progress" | "rating" | "release_date" | "title")[];
                                        sortDirections: ("asc" | "desc")[];
                                        gridSizes: ("large" | "medium" | "small")[];
                                        tableColumns: ("added" | "cover" | "creator" | "finished" | "last_activity" | "progress" | "rating" | "started" | "status" | "title" | "type")[];
                                    };
                                    limits: {
                                        maxLayouts: 32;
                                        scopeMaxLength: 256;
                                        scopePattern: "^(?:all|[A-Za-z][A-Za-z0-9+.-]*:\\S+)$";
                                    };
                                    effective: {
                                        recordAudiences?: {
                                            state?: "private" | "public";
                                            like?: "private" | "public";
                                            rating?: "private" | "public";
                                            follow?: "private" | "public";
                                            collection?: "private" | "public";
                                        };
                                        layouts?: Record<string, "grid" | "list" | "table">;
                                        sorts?: {
                                            [x: string]: {
                                                field: "added" | "finished" | "last_activity" | "progress" | "rating" | "release_date" | "title";
                                                direction: "asc" | "desc";
                                            } | undefined;
                                            [x: number]: {
                                                field: "added" | "finished" | "last_activity" | "progress" | "rating" | "release_date" | "title";
                                                direction: "asc" | "desc";
                                            };
                                        };
                                        gridSize?: "large" | "medium" | "small";
                                        tableColumns?: ("added" | "cover" | "creator" | "finished" | "last_activity" | "progress" | "rating" | "started" | "status" | "title" | "type")[];
                                    };
                                    defaults: object;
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
        };
    };
} & {
    v1: {
        accounts: {
            ":accountId": {
                preferences: {
                    patch: {
                        body: {
                            expectedVersion: number;
                            spoilerLevel?: 0 | 1 | 2;
                            suitability?: "blur" | "show";
                            shelf?: {
                                recordAudiences?: {
                                    state?: "private" | "public";
                                    like?: "private" | "public";
                                    rating?: "private" | "public";
                                    follow?: "private" | "public";
                                    collection?: "private" | "public";
                                };
                                layouts?: Record<string, "grid" | "list" | "table" | null> | null;
                                sorts?: {
                                    [x: string]: {
                                        field?: "added" | "finished" | "last_activity" | "progress" | "rating" | "release_date" | "title" | null;
                                        direction?: "asc" | "desc" | null;
                                    } | null | undefined;
                                    [x: number]: {
                                        field?: "added" | "finished" | "last_activity" | "progress" | "rating" | "release_date" | "title" | null;
                                        direction?: "asc" | "desc" | null;
                                    } | null;
                                } | null;
                                gridSize?: "large" | "medium" | "small" | null;
                                tableColumns?: ("added" | "cover" | "creator" | "finished" | "last_activity" | "progress" | "rating" | "started" | "status" | "title" | "type")[] | null;
                            } | null;
                            editor?: EditorPreferences | EditorPreferencePatch | null;
                            sidebar?: {
                                sections: {
                                    id: string;
                                    title?: string;
                                    visible: boolean;
                                    collapsed: boolean;
                                    limit: number;
                                    items: string[];
                                }[];
                                favorites: string[];
                                hidden: string[];
                                directories: {
                                    zone?: string;
                                    realm?: string;
                                };
                                feeds?: {
                                    id: string;
                                    title: string;
                                    sources: ("authors" | "books" | "channels" | "collections" | "games" | "realms" | "studios" | "subjects")[];
                                    events: ("collections" | "discussions" | "posts" | "releases" | "replies" | "updates")[];
                                    collectionId?: string;
                                    collectionSources?: ("authors" | "books" | "channels" | "games" | "studios" | "subjects")[];
                                    pinned: boolean;
                                }[];
                                feedMixes?: {
                                    id: string;
                                    title: string;
                                    pinned?: boolean;
                                    stream: "following" | "home";
                                }[];
                                interests?: {
                                    property: "schema:genre" | "schema:keywords";
                                    scheme: string;
                                    concept: string;
                                    label: string;
                                }[];
                                topicFeeds?: {
                                    id: string;
                                    title: string;
                                    pinned: boolean;
                                    terms: {
                                        property: "schema:genre" | "schema:keywords";
                                        scheme: string;
                                        concept: string;
                                        label: string;
                                    }[];
                                    zone?: {
                                        id: string;
                                        route: string;
                                        node: string;
                                        group?: string;
                                    };
                                }[];
                                feedTabs?: string[];
                                feedTuning?: {
                                    id: string;
                                    more: string[];
                                    less: string[];
                                    keep: string[];
                                    pause?: {
                                        phrases: string[];
                                        until: number;
                                    };
                                    variety: boolean;
                                    learning: "off" | "private" | "shared";
                                }[];
                            } | null;
                            notifications?: Partial<Record<"geo_subscription" | "mention" | "publication_activity" | "reply" | "thread_watch", boolean | null>> | null;
                        };
                        params: {
                            accountId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                spoilerLevel: 0 | 1 | 2;
                                suitability: "blur" | "show";
                                shelf: {
                                    recordAudiences?: {
                                        state?: "private" | "public";
                                        like?: "private" | "public";
                                        rating?: "private" | "public";
                                        follow?: "private" | "public";
                                        collection?: "private" | "public";
                                    };
                                    layouts?: Record<string, "grid" | "list" | "table">;
                                    sorts?: {
                                        [x: string]: {
                                            field: "added" | "finished" | "last_activity" | "progress" | "rating" | "release_date" | "title";
                                            direction: "asc" | "desc";
                                        } | undefined;
                                        [x: number]: {
                                            field: "added" | "finished" | "last_activity" | "progress" | "rating" | "release_date" | "title";
                                            direction: "asc" | "desc";
                                        };
                                    };
                                    gridSize?: "large" | "medium" | "small";
                                    tableColumns?: ("added" | "cover" | "creator" | "finished" | "last_activity" | "progress" | "rating" | "started" | "status" | "title" | "type")[];
                                };
                                editor: EditorPreferences | EditorPreferencePatch;
                                sidebar: {
                                    sections: {
                                        id: string;
                                        title?: string;
                                        visible: boolean;
                                        collapsed: boolean;
                                        limit: number;
                                        items: string[];
                                    }[];
                                    favorites: string[];
                                    hidden: string[];
                                    directories: {
                                        zone?: string;
                                        realm?: string;
                                    };
                                    feeds?: {
                                        id: string;
                                        title: string;
                                        sources: ("authors" | "books" | "channels" | "collections" | "games" | "realms" | "studios" | "subjects")[];
                                        events: ("collections" | "discussions" | "posts" | "releases" | "replies" | "updates")[];
                                        collectionId?: string;
                                        collectionSources?: ("authors" | "books" | "channels" | "games" | "studios" | "subjects")[];
                                        pinned: boolean;
                                    }[];
                                    feedMixes?: {
                                        id: string;
                                        title: string;
                                        pinned?: boolean;
                                        stream: "following" | "home";
                                    }[];
                                    interests?: {
                                        property: "schema:genre" | "schema:keywords";
                                        scheme: string;
                                        concept: string;
                                        label: string;
                                    }[];
                                    topicFeeds?: {
                                        id: string;
                                        title: string;
                                        pinned: boolean;
                                        terms: {
                                            property: "schema:genre" | "schema:keywords";
                                            scheme: string;
                                            concept: string;
                                            label: string;
                                        }[];
                                        zone?: {
                                            id: string;
                                            route: string;
                                            node: string;
                                            group?: string;
                                        };
                                    }[];
                                    feedTabs?: string[];
                                    feedTuning?: {
                                        id: string;
                                        more: string[];
                                        less: string[];
                                        keep: string[];
                                        pause?: {
                                            phrases: string[];
                                            until: number;
                                        };
                                        variety: boolean;
                                        learning: "off" | "private" | "shared";
                                    }[];
                                } | null;
                                notifications: Notifications;
                                version: number;
                                page: {
                                    version: number;
                                    kinds: {
                                        kind: string;
                                        optional: boolean;
                                        default: boolean;
                                        enabled: boolean;
                                    }[];
                                    actions: {
                                        name: "edit" | "reset";
                                        expectedVersion: number;
                                    }[];
                                };
                                viewerState: "current";
                                allowedActions: {
                                    read: {
                                        allowed: true;
                                    } | {
                                        allowed: false;
                                        reason: "not_authorized";
                                    };
                                    update: {
                                        allowed: true;
                                    } | {
                                        allowed: false;
                                        reason: "not_authorized";
                                    };
                                };
                                reading: {
                                    supported: {
                                        spoilerLevels: (0 | 1 | 2)[];
                                        suitability: ("blur" | "show")[];
                                    };
                                    effective: {
                                        spoilerLevel: 0 | 1 | 2;
                                        suitability: "blur" | "show";
                                    };
                                    defaults: {
                                        spoilerLevel: 0;
                                        suitability: "blur";
                                    };
                                };
                                shelfAdvice: {
                                    supported: {
                                        layouts: ("grid" | "list" | "table")[];
                                        tabs: ("all" | "completed" | "dropped" | "in_progress" | "paused" | "planned")[];
                                        sortFields: ("added" | "finished" | "last_activity" | "progress" | "rating" | "release_date" | "title")[];
                                        sortDirections: ("asc" | "desc")[];
                                        gridSizes: ("large" | "medium" | "small")[];
                                        tableColumns: ("added" | "cover" | "creator" | "finished" | "last_activity" | "progress" | "rating" | "started" | "status" | "title" | "type")[];
                                    };
                                    limits: {
                                        maxLayouts: 32;
                                        scopeMaxLength: 256;
                                        scopePattern: "^(?:all|[A-Za-z][A-Za-z0-9+.-]*:\\S+)$";
                                    };
                                    effective: {
                                        recordAudiences?: {
                                            state?: "private" | "public";
                                            like?: "private" | "public";
                                            rating?: "private" | "public";
                                            follow?: "private" | "public";
                                            collection?: "private" | "public";
                                        };
                                        layouts?: Record<string, "grid" | "list" | "table">;
                                        sorts?: {
                                            [x: string]: {
                                                field: "added" | "finished" | "last_activity" | "progress" | "rating" | "release_date" | "title";
                                                direction: "asc" | "desc";
                                            } | undefined;
                                            [x: number]: {
                                                field: "added" | "finished" | "last_activity" | "progress" | "rating" | "release_date" | "title";
                                                direction: "asc" | "desc";
                                            };
                                        };
                                        gridSize?: "large" | "medium" | "small";
                                        tableColumns?: ("added" | "cover" | "creator" | "finished" | "last_activity" | "progress" | "rating" | "started" | "status" | "title" | "type")[];
                                    };
                                    defaults: object;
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
                                readonly page: {
                                    version: number;
                                    kinds: {
                                        kind: string;
                                        optional: boolean;
                                        default: boolean;
                                        enabled: boolean;
                                    }[];
                                    actions: {
                                        name: "edit" | "reset";
                                        expectedVersion: number;
                                    }[];
                                };
                            };
                            410: Response | {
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
        "agent-pages": {
            get: {
                body: unknown;
                params: {};
                query: {
                    cursor?: string;
                    limit?: string | number;
                };
                headers: unknown;
                response: {
                    200: {
                        agentPages: {
                            handle: string;
                            kind: "actor" | "organization";
                            lastModified: string;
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
        accounts: {
            get: {
                body: unknown;
                params: {};
                query: {
                    ids: string;
                } | {
                    handle: string;
                } | {
                    agent: string;
                };
                headers: unknown;
                response: {
                    200: {
                        accounts: (PublicIdentity | PublicHandleIdentity | PublicAccountProfile)[];
                        next: null;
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
        me: {
            managedAccounts: {
                get: {
                    body: unknown;
                    params: {};
                    query: {
                        organizationsCursor?: string;
                        operatorsCursor?: string;
                    };
                    headers: unknown;
                    response: {
                        200: {
                            account: {
                                id: string;
                                kind: "actor" | "organization";
                                handle: string | null;
                                displayName: string | null;
                            };
                            viewer: {
                                state: "current";
                                account: {
                                    id: string;
                                    kind: "actor" | "organization";
                                    handle: string | null;
                                    displayName: string | null;
                                };
                            };
                            organizations: {
                                state: "preparing" | "ready";
                                items: {
                                    account: {
                                        id: string;
                                        kind: "actor" | "organization";
                                        handle: string | null;
                                        displayName: string | null;
                                    };
                                    role: "member" | "owner";
                                    navigation: {
                                        state: "admitted";
                                    } | {
                                        state: "unavailable";
                                    } | {
                                        state: "concealed";
                                    };
                                }[];
                                next: string | null;
                            };
                            responsibilities: {
                                items: {
                                    reservationId: string;
                                    accountId: string;
                                    account: {
                                        id: string;
                                        kind: "actor" | "organization";
                                        handle: string | null;
                                        displayName: string | null;
                                    } | null;
                                    state: "current" | "reconciling";
                                    navigation: {
                                        state: "admitted";
                                    } | {
                                        state: "unavailable";
                                    } | {
                                        state: "concealed";
                                    };
                                }[];
                                next: string | null;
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
    };
} & {
    v1: {
        accounts: {
            ":accountId": {
                management: {
                    get: {
                        body: unknown;
                        params: {
                            accountId: string;
                        };
                        query: {
                            membersCursor?: string;
                            operatorsCursor?: string;
                        };
                        headers: unknown;
                        response: {
                            200: {
                                account: {
                                    id: string;
                                    kind: "actor" | "organization";
                                    handle: string | null;
                                    displayName: string | null;
                                };
                                self: boolean;
                                authActions?: {
                                    state: "ready";
                                    operations: {
                                        operationId: "auth.account.rename" | "auth.operator.transfer" | "auth.organization.apps" | "auth.organization.delete" | "auth.organization.membership";
                                        action: string;
                                        resource: {
                                            route: number;
                                            id: string;
                                        };
                                    }[];
                                } | {
                                    state: "unavailable";
                                };
                                role: "member" | "owner" | null;
                                operator: {
                                    id: string;
                                    kind: "actor" | "organization";
                                    handle: string | null;
                                    displayName: string | null;
                                } | null;
                                relation: {
                                    operatorAccountId: string;
                                    reservationId: string;
                                    version: string;
                                } | null;
                                members: {
                                    state: "denied" | "ready";
                                    items: {
                                        accountId: string;
                                        account: {
                                            id: string;
                                            kind: "actor" | "organization";
                                            handle: string | null;
                                            displayName: string | null;
                                        } | null;
                                        role: "member" | "owner";
                                    }[];
                                    next: string | null;
                                };
                                responsibilities: {
                                    items: {
                                        reservationId: string;
                                        accountId: string;
                                        account: {
                                            id: string;
                                            kind: "actor" | "organization";
                                            handle: string | null;
                                            displayName: string | null;
                                        } | null;
                                        state: "current" | "reconciling";
                                        navigation: {
                                            state: "admitted";
                                        } | {
                                            state: "unavailable";
                                        } | {
                                            state: "concealed";
                                        };
                                    }[];
                                    next: string | null;
                                } | null;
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
        };
    };
} & {
    v1: {
        accounts: {
            ":accountId": {
                realms: {
                    get: {
                        body: unknown;
                        params: {
                            accountId: string;
                        };
                        query: {
                            cursor?: string;
                            limit?: string | number;
                        };
                        headers: unknown;
                        response: {
                            200: AccountRealmsPage;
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
        accounts: {
            ":accountId": {
                speakers: {
                    get: {
                        body: unknown;
                        params: {
                            accountId: string;
                        };
                        query: {
                            cursor?: string;
                            limit?: string | number;
                        };
                        headers: unknown;
                        response: {
                            200: OrganizationSpeakersPage;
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
    };
} & {
    v1: {
        accounts: {
            ":accountId": {
                lifecycleReview: {
                    post: {
                        body: {
                            operatorPageKey?: string;
                            original?: {
                                operationId: "account.reinstate" | "account.suspend";
                                key: string;
                                reason?: string;
                            };
                        };
                        params: {
                            accountId: string;
                        };
                        query: unknown;
                        headers: unknown;
                        response: {
                            200: Readonly<{
                                account: {
                                    id: string;
                                    kind: 'actor' | 'organization';
                                    displayName: string | null;
                                    handle: string | null;
                                };
                                current: {
                                    state: 'pending' | 'active' | 'suspended' | 'deleted';
                                    minimumAuthnEpoch: string;
                                    fenced: boolean;
                                };
                                actions: import("./lifecycle-review-contract.ts").LifecycleAdvertisement[];
                                original?: import("./lifecycle-review-contract.ts").LifecycleOriginalResult;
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
        accounts: {
            ":accountId": {
                $suspend: {
                    post: {
                        body: {
                            reason?: string;
                        };
                        params: {
                            accountId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                suspension: {
                                    accountId: string;
                                    state: "suspended";
                                    minimumAuthnEpoch: string;
                                    receiptId: string;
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
        };
    };
} & {
    v1: {
        accounts: {
            ":accountId": {
                $reinstate: {
                    post: {
                        body: {
                            reason?: string;
                        };
                        params: {
                            accountId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                reinstatement: {
                                    accountId: string;
                                    state: "active";
                                    minimumAuthnEpoch: string;
                                    receiptId: string;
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
        accounts: {
            ":accountId": {
                $setRateTier: {
                    post: {
                        body: {
                            key: string;
                            tier: "ordinary" | "service" | "trusted";
                        };
                        params: {
                            accountId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                        };
                        response: {
                            200: {
                                rateTier: {
                                    accountId: string;
                                    tier: "ordinary" | "service" | "trusted";
                                    receiptId: string;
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
        grants: {
            post: {
                body: {
                    resource: {
                        route: number;
                        id: string;
                    };
                    subject: {
                        kind: "active_accounts";
                    } | {
                        kind: "account";
                        id: string;
                    } | {
                        kind: "organization";
                        id: string;
                        role: "member" | "owner";
                    };
                    actions: string[];
                    valid: string;
                };
                params: {};
                query: unknown;
                headers: {
                    "idempotency-key": string;
                };
                response: {
                    201: {
                        grant: {
                            resource: {
                                route: number;
                                id: string;
                            };
                            subject: {
                                kind: "active_accounts";
                            } | {
                                kind: "account";
                                id: string;
                            } | {
                                kind: "organization";
                                id: string;
                                role: "member" | "owner";
                            };
                            actions: string[];
                            valid: string;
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
        grants: {
            $change: {
                post: {
                    body: {
                        resource: {
                            route: number;
                            id: string;
                        };
                        subject: {
                            kind: "active_accounts";
                        } | {
                            kind: "account";
                            id: string;
                        } | {
                            kind: "organization";
                            id: string;
                            role: "member" | "owner";
                        };
                        actions: string[];
                        valid: string;
                        previous: {
                            actions: string[];
                            valid: string;
                        };
                    };
                    params: {};
                    query: unknown;
                    headers: {
                        "idempotency-key": string;
                    };
                    response: {
                        200: {
                            grant: {
                                resource: {
                                    route: number;
                                    id: string;
                                };
                                subject: {
                                    kind: "active_accounts";
                                } | {
                                    kind: "account";
                                    id: string;
                                } | {
                                    kind: "organization";
                                    id: string;
                                    role: "member" | "owner";
                                };
                                actions: string[];
                                valid: string;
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
    };
} & {
    v1: {
        grants: {
            $revoke: {
                post: {
                    body: {
                        resource: {
                            route: number;
                            id: string;
                        };
                        subject: {
                            kind: "active_accounts";
                        } | {
                            kind: "account";
                            id: string;
                        } | {
                            kind: "organization";
                            id: string;
                            role: "member" | "owner";
                        };
                        actions: string[];
                        valid: string;
                    };
                    params: {};
                    query: unknown;
                    headers: {
                        "idempotency-key": string;
                    };
                    response: {
                        200: {
                            grant: {
                                resource: {
                                    route: number;
                                    id: string;
                                };
                                subject: {
                                    kind: "active_accounts";
                                } | {
                                    kind: "account";
                                    id: string;
                                } | {
                                    kind: "organization";
                                    id: string;
                                    role: "member" | "owner";
                                };
                                actions: string[];
                                valid: string;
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
    };
} & {
    v1: {
        roleGrants: {
            post: {
                body: {
                    resource: {
                        route: number;
                        id: string;
                    };
                    subject: {
                        kind: "active_accounts";
                    } | {
                        kind: "account";
                        id: string;
                    } | {
                        kind: "organization";
                        id: string;
                        role: "member" | "owner";
                    };
                    role: string;
                    valid: string;
                };
                params: {};
                query: unknown;
                headers: {
                    "idempotency-key": string;
                };
                response: {
                    201: {
                        grant: {
                            resource: {
                                route: number;
                                id: string;
                            };
                            subject: {
                                kind: "active_accounts";
                            } | {
                                kind: "account";
                                id: string;
                            } | {
                                kind: "organization";
                                id: string;
                                role: "member" | "owner";
                            };
                            role: string;
                            valid: string;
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
        roleGrants: {
            $transferRealmOwner: {
                post: {
                    body: {
                        resource: {
                            route: number;
                            id: string;
                        };
                        fromAccountId: string;
                        toAccountId: string;
                        previousValid: string;
                    };
                    params: {};
                    query: unknown;
                    headers: {
                        "idempotency-key": string;
                    };
                    response: {
                        200: {
                            roleGrant: {
                                resource: {
                                    route: number;
                                    id: string;
                                };
                                subject: {
                                    kind: "active_accounts";
                                } | {
                                    kind: "account";
                                    id: string;
                                } | {
                                    kind: "organization";
                                    id: string;
                                    role: "member" | "owner";
                                };
                                role: string;
                                valid: string;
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
    };
} & {
    v1: {
        roleGrants: {
            $change: {
                post: {
                    body: {
                        resource: {
                            route: number;
                            id: string;
                        };
                        subject: {
                            kind: "active_accounts";
                        } | {
                            kind: "account";
                            id: string;
                        } | {
                            kind: "organization";
                            id: string;
                            role: "member" | "owner";
                        };
                        role: string;
                        valid: string;
                        previous: {
                            role: string;
                            valid: string;
                        };
                    };
                    params: {};
                    query: unknown;
                    headers: {
                        "idempotency-key": string;
                    };
                    response: {
                        200: {
                            grant: {
                                resource: {
                                    route: number;
                                    id: string;
                                };
                                subject: {
                                    kind: "active_accounts";
                                } | {
                                    kind: "account";
                                    id: string;
                                } | {
                                    kind: "organization";
                                    id: string;
                                    role: "member" | "owner";
                                };
                                role: string;
                                valid: string;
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
        readonly actor: import("./check.ts").AccountActor | {
            kind: 'anonymous';
        };
        readonly session: {
            readonly components: import("../tokens/session.ts").SessionComponent[];
            record(component: import("../tokens/session.ts").SessionComponent): void;
        };
        readonly authorize: (resource: import("./check.ts").Resource, permit?: import("../http/admission.ts").AdmissionYield) => Promise<import("./check.ts").AccessCheck>;
        readonly authorizeCommand: (resource: import("./check.ts").Resource, denied: () => Error) => Promise<import("./check.ts").AccessCommandAuthorization>;
    };
    schema: {};
    schemas: {};
    response: {};
    error: [];
}, "post", "/v1/roleGrants/$revoke", import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
    headers: import("typebox").TObject<{
        "idempotency-key": import("typebox").TString;
    }>;
    body: {
        '~standard': {
            version: 1;
            vendor: string;
            types: {
                input: {
                    resource: {
                        route: number;
                        id: string;
                    };
                    subject: {
                        kind: "active_accounts";
                    } | {
                        kind: "account";
                        id: string;
                    } | {
                        kind: "organization";
                        id: string;
                        role: "member" | "owner";
                    };
                    role: string;
                    valid: string;
                };
                output: {
                    resource: {
                        route: number;
                        id: string;
                    };
                    subject: {
                        kind: "active_accounts";
                    } | {
                        kind: "account";
                        id: string;
                    } | {
                        kind: "organization";
                        id: string;
                        role: "member" | "owner";
                    };
                    role: string;
                    valid: string;
                };
            } | undefined;
            validate(value: unknown): {
                value: {
                    resource: {
                        route: number;
                        id: string;
                    };
                    subject: {
                        kind: "active_accounts";
                    } | {
                        kind: "account";
                        id: string;
                    } | {
                        kind: "organization";
                        id: string;
                        role: "member" | "owner";
                    };
                    role: string;
                    valid: string;
                };
                issues?: never;
            } | {
                value?: never;
                issues: {
                    message: string;
                }[];
            };
            jsonSchema: {
                input: () => TSchema;
                output: () => TSchema;
            };
        };
    };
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
            grant: import("typebox").TObject<{
                resource: import("typebox").TObject<{
                    route: import("typebox").TInteger;
                    id: import("typebox").TString;
                }>;
                subject: import("typebox").TUnion<[import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"active_accounts">;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"account">;
                    id: import("typebox").TString;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"organization">;
                    id: import("typebox").TString;
                    role: import("typebox").TUnion<[import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"member">]>;
                }>]>;
                role: import("typebox").TString;
                valid: import("typebox").TString;
            }>;
        }> & {
            headers: {
                readonly "rezics-session-token": import("typebox").TString;
            };
        };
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
    };
    detail: {
        operationId: string;
        'x-exposure': string;
        'x-action': string;
        'x-rate-limit': Readonly<{
            family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
            units: 1 | 'commands';
        }>;
        security: {
            bearerAuth: never[];
        }[];
    };
}, {}, "/v1/roleGrants/$revoke">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>, {}, ({ body, headers, actor, admission, job, session }: {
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
            grant: {
                resource: {
                    route: number;
                    id: string;
                };
                subject: {
                    kind: "active_accounts";
                } | {
                    kind: "account";
                    id: string;
                } | {
                    kind: "organization";
                    id: string;
                    role: "member" | "owner";
                };
                role: string;
                valid: string;
            };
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
            grant: {
                resource: {
                    route: number;
                    id: string;
                };
                subject: {
                    kind: "active_accounts";
                } | {
                    kind: "account";
                    id: string;
                } | {
                    kind: "organization";
                    id: string;
                    role: "member" | "owner";
                };
                role: string;
                valid: string;
            };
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
                        resource: {
                            route: number;
                            id: string;
                        };
                        subject: {
                            kind: "active_accounts";
                        } | {
                            kind: "account";
                            id: string;
                        } | {
                            kind: "organization";
                            id: string;
                            role: "member" | "owner";
                        };
                        role: string;
                        valid: string;
                    };
                    output: {
                        resource: {
                            route: number;
                            id: string;
                        };
                        subject: {
                            kind: "active_accounts";
                        } | {
                            kind: "account";
                            id: string;
                        } | {
                            kind: "organization";
                            id: string;
                            role: "member" | "owner";
                        };
                        role: string;
                        valid: string;
                    };
                } | undefined;
                validate(value: unknown): {
                    value: {
                        resource: {
                            route: number;
                            id: string;
                        };
                        subject: {
                            kind: "active_accounts";
                        } | {
                            kind: "account";
                            id: string;
                        } | {
                            kind: "organization";
                            id: string;
                            role: "member" | "owner";
                        };
                        role: string;
                        valid: string;
                    };
                    issues?: never;
                } | {
                    value?: never;
                    issues: {
                        message: string;
                    }[];
                };
                jsonSchema: {
                    input: () => TSchema;
                    output: () => TSchema;
                };
            };
        };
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
                grant: import("typebox").TObject<{
                    resource: import("typebox").TObject<{
                        route: import("typebox").TInteger;
                        id: import("typebox").TString;
                    }>;
                    subject: import("typebox").TUnion<[import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"active_accounts">;
                    }>, import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"account">;
                        id: import("typebox").TString;
                    }>, import("typebox").TObject<{
                        kind: import("typebox").TLiteral<"organization">;
                        id: import("typebox").TString;
                        role: import("typebox").TUnion<[import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"member">]>;
                    }>]>;
                    role: import("typebox").TString;
                    valid: import("typebox").TString;
                }>;
            }> & {
                headers: {
                    readonly "rezics-session-token": import("typebox").TString;
                };
            };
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
        };
        detail: {
            operationId: string;
            'x-exposure': string;
            'x-action': string;
            'x-rate-limit': Readonly<{
                family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
                units: 1 | 'commands';
            }>;
            security: {
                bearerAuth: never[];
            }[];
        };
    }, {}, "/v1/roleGrants/$revoke">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>>, NoInfer<import("elysia").DefaultSingleton & {
        derive: {
            readonly admission: import("../http/admission.ts").Admission;
            readonly runWritePreflight: (request: Request) => Promise<void>;
            readonly job: {
                deadline: number;
                signal: AbortSignal;
                admitBy?: number;
            };
            readonly actor: import("./check.ts").AccountActor | {
                kind: 'anonymous';
            };
            readonly session: {
                readonly components: import("../tokens/session.ts").SessionComponent[];
                record(component: import("../tokens/session.ts").SessionComponent): void;
            };
            readonly authorize: (resource: import("./check.ts").Resource, permit?: import("../http/admission.ts").AdmissionYield) => Promise<import("./check.ts").AccessCheck>;
            readonly authorizeCommand: (resource: import("./check.ts").Resource, denied: () => Error) => Promise<import("./check.ts").AccessCommandAuthorization>;
        };
    }>>) => import("elysia/types").MaybePromise<void>;
    readonly path: string;
    route?: string;
    rid?: string;
    request: Request;
    store: {};
    body: {
        resource: {
            route: number;
            id: string;
        };
        subject: {
            kind: "active_accounts";
        } | {
            kind: "account";
            id: string;
        } | {
            kind: "organization";
            id: string;
            role: "member" | "owner";
        };
        role: string;
        valid: string;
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
    readonly actor: import("./check.ts").AccountActor | {
        kind: 'anonymous';
    };
    readonly session: {
        readonly components: import("../tokens/session.ts").SessionComponent[];
        record(component: import("../tokens/session.ts").SessionComponent): void;
    };
    readonly authorize: (resource: import("./check.ts").Resource, permit?: import("../http/admission.ts").AdmissionYield) => Promise<import("./check.ts").AccessCheck>;
    readonly authorizeCommand: (resource: import("./check.ts").Resource, denied: () => Error) => Promise<import("./check.ts").AccessCommandAuthorization>;
}) => Promise<{
    grant: {
        resource: {
            route: number;
            id: string;
        };
        subject: {
            kind: "active_accounts";
        } | {
            kind: "account";
            id: string;
        } | {
            kind: "organization";
            id: string;
            role: "member" | "owner";
        };
        role: string;
        valid: string;
    };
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
                    resource: {
                        route: number;
                        id: string;
                    };
                    subject: {
                        kind: "active_accounts";
                    } | {
                        kind: "account";
                        id: string;
                    } | {
                        kind: "organization";
                        id: string;
                        role: "member" | "owner";
                    };
                    role: string;
                    valid: string;
                };
                output: {
                    resource: {
                        route: number;
                        id: string;
                    };
                    subject: {
                        kind: "active_accounts";
                    } | {
                        kind: "account";
                        id: string;
                    } | {
                        kind: "organization";
                        id: string;
                        role: "member" | "owner";
                    };
                    role: string;
                    valid: string;
                };
            } | undefined;
            validate(value: unknown): {
                value: {
                    resource: {
                        route: number;
                        id: string;
                    };
                    subject: {
                        kind: "active_accounts";
                    } | {
                        kind: "account";
                        id: string;
                    } | {
                        kind: "organization";
                        id: string;
                        role: "member" | "owner";
                    };
                    role: string;
                    valid: string;
                };
                issues?: never;
            } | {
                value?: never;
                issues: {
                    message: string;
                }[];
            };
            jsonSchema: {
                input: () => TSchema;
                output: () => TSchema;
            };
        };
    };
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
            grant: import("typebox").TObject<{
                resource: import("typebox").TObject<{
                    route: import("typebox").TInteger;
                    id: import("typebox").TString;
                }>;
                subject: import("typebox").TUnion<[import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"active_accounts">;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"account">;
                    id: import("typebox").TString;
                }>, import("typebox").TObject<{
                    kind: import("typebox").TLiteral<"organization">;
                    id: import("typebox").TString;
                    role: import("typebox").TUnion<[import("typebox").TLiteral<"owner">, import("typebox").TLiteral<"member">]>;
                }>]>;
                role: import("typebox").TString;
                valid: import("typebox").TString;
            }>;
        }> & {
            headers: {
                readonly "rezics-session-token": import("typebox").TString;
            };
        };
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
    };
    detail: {
        operationId: string;
        'x-exposure': string;
        'x-action': string;
        'x-rate-limit': Readonly<{
            family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
            units: 1 | 'commands';
        }>;
        security: {
            bearerAuth: never[];
        }[];
    };
}>;
