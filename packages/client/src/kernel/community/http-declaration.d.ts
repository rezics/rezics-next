import { communityRoutes, type CommunityRouteDependencies } from './routes.ts';
import type { CommunityAmbient } from './ambient.ts';
/**
 * Community's HTTP-side declaration: routes, viewer permissions and native container actions.
 * It sits apart from the worker declaration, so workers never load the route module. The routes
 * mount takes its request deadline clock from the same ambient as the worker and membership readers.
 */
export declare function createCommunityHttpDeclaration(ambient: CommunityAmbient): Readonly<{
    name: 'community';
    ambient: Readonly<{
        deadlineNow: import("./contract/vocabulary.ts").CommunityDeadlineNow;
    }>;
    actions: import("../request/access.ts").ActionCatalogue;
    viewerResources: readonly [readonly ["community.realm", Readonly<{
        readAction: string;
        prepare?(input: {
            pool: import("pg").Pool;
            access: import("../request/access.ts").Access;
            actor: import("../request/access.ts").Actor;
            ids: readonly string[];
            deadline: number;
        }): Promise<import("../access/viewer-actions.ts").ViewerActionResource>;
        actionAvailability?(client: import("../request/access.ts").AccessClient, ids: readonly string[], actor: import("../request/access.ts").Actor, time: import('../command/command.ts').AuthoritativeTime): Promise<Readonly<Record<string, Readonly<Record<string, boolean>>>>>;
        read(client: import("../request/access.ts").AccessClient, ids: readonly string[], at: string, time?: import("../command/command.ts").AuthoritativeTime, work?: import("../access/work.ts").AccessWorkAccounting): Promise<Readonly<Record<string, boolean>>>;
    }>]];
    routes(app: Parameters<typeof communityRoutes>[0], dependencies: Omit<CommunityRouteDependencies, keyof CommunityAmbient>): import("elysia/types").AddRoute<"", "local", import("elysia").DefaultSingleton, {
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
            realms: {
                ":realmId": {
                    lifecycle: {
                        get: {
                            body: unknown;
                            params: {
                                realmId: string;
                            };
                            query: unknown;
                            headers: unknown;
                            response: {
                                200: {
                                    container: {
                                        kind: "realm";
                                        id: string;
                                        state: "active" | "removed";
                                        headRevisionId: string;
                                        version: string;
                                        removedAt: string | null;
                                        reason: string | null;
                                        removerRole: "moderator" | "owner" | null;
                                        mayRemove: boolean;
                                        mayRestore: boolean;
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
            realms: {
                ":realmId": {
                    removal: {
                        post: {
                            body: {
                                expectedVersion: string;
                                reason: string;
                            };
                            params: {
                                realmId: string;
                            };
                            query: unknown;
                            headers: {
                                "idempotency-key": string;
                                'if-match': string;
                            };
                            response: {
                                200: {
                                    container: {
                                        kind: "realm";
                                        id: string;
                                        state: "active" | "removed";
                                        headRevisionId: string;
                                        version: string;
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
            realms: {
                ":realmId": {
                    restoration: {
                        post: {
                            body: {
                                expectedVersion: string;
                            };
                            params: {
                                realmId: string;
                            };
                            query: unknown;
                            headers: {
                                "idempotency-key": string;
                                'if-match': string;
                            };
                            response: {
                                200: {
                                    container: {
                                        kind: "realm";
                                        id: string;
                                        state: "active" | "removed";
                                        headRevisionId: string;
                                        version: string;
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
            realms: {
                discovery: {
                    get: {
                        body: unknown;
                        params: {};
                        query: {
                            sort: "all" | "popular" | "trending";
                            cursor?: string;
                            limit?: number;
                        };
                        headers: unknown;
                        response: {
                            200: {
                                realms: {
                                    realmId: string;
                                    address: string | null;
                                    name: string;
                                    description: string;
                                    avatar: {
                                        id: string;
                                        containerId: string;
                                        digest: string;
                                        width: number;
                                        height: number;
                                        variants: {
                                            format: "avif" | "webp";
                                            width: number;
                                            height: number;
                                        }[];
                                        placeholder: {
                                            thumbhash: string;
                                            color: string;
                                        } | null;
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
                                            obligations: ("cc:Attribution" | "cc:Notice" | "cc:ShareAlike" | "cc:SourceCode")[];
                                        } | null;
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
            sitemap: {
                realms: {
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
                                items: {
                                    id: string;
                                    lastModified: string;
                                    canonicalDestination: {
                                        kind: "realm";
                                        realmId: string;
                                        address: string | null;
                                    };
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
        };
    } & {
        v1: {
            me: {
                realms: {
                    get: {
                        body: unknown;
                        params: {};
                        query: {
                            cursor?: string;
                        };
                        headers: unknown;
                        response: {
                            200: {
                                items: {
                                    realmId: string;
                                    name: string;
                                    role: "member";
                                    current: {
                                        description: string;
                                        avatar: {
                                            state: "available";
                                            value: {
                                                id: string;
                                                containerId: string;
                                                digest: string;
                                                width: number;
                                                height: number;
                                                variants: {
                                                    format: "avif" | "webp";
                                                    width: number;
                                                    height: number;
                                                }[];
                                                placeholder: {
                                                    thumbhash: string;
                                                    color: string;
                                                } | null;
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
                                                    obligations: ("cc:Attribution" | "cc:Notice" | "cc:ShareAlike" | "cc:SourceCode")[];
                                                } | null;
                                            };
                                        } | {
                                            state: "none" | "unavailable";
                                            value: null;
                                        };
                                        banner: {
                                            state: "available";
                                            value: {
                                                id: string;
                                                containerId: string;
                                                digest: string;
                                                width: number;
                                                height: number;
                                                variants: {
                                                    format: "avif" | "webp";
                                                    width: number;
                                                    height: number;
                                                }[];
                                                placeholder: {
                                                    thumbhash: string;
                                                    color: string;
                                                } | null;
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
                                                    obligations: ("cc:Attribution" | "cc:Notice" | "cc:ShareAlike" | "cc:SourceCode")[];
                                                } | null;
                                            };
                                        } | {
                                            state: "none" | "unavailable";
                                            value: null;
                                        };
                                        destination: {
                                            kind: "realm";
                                            realmId: string;
                                        };
                                        viewer: {
                                            readability: "allowed";
                                            membership: {
                                                state: "member";
                                                since: string;
                                                reservationId: string;
                                                transactionId: string;
                                            };
                                            participation: "allowed" | "denied";
                                        };
                                        actions: {
                                            state: "current";
                                            enter: {
                                                state: "available";
                                                method: "DELETE" | "GET";
                                                path: string;
                                                body: null;
                                                expectedStatus: 200 | 202;
                                            } | {
                                                state: "prohibited";
                                                reason: "governance_read_only" | "not_authorized" | "not_member" | "signed_out";
                                            } | {
                                                state: "unavailable";
                                                reason: "last_explicit_holder";
                                            };
                                            manage: {
                                                state: "available";
                                                method: "DELETE" | "GET";
                                                path: string;
                                                body: null;
                                                expectedStatus: 200 | 202;
                                            } | {
                                                state: "prohibited";
                                                reason: "governance_read_only" | "not_authorized" | "not_member" | "signed_out";
                                            } | {
                                                state: "unavailable";
                                                reason: "last_explicit_holder";
                                            };
                                            leave: {
                                                state: "available";
                                                method: "DELETE" | "GET";
                                                path: string;
                                                body: null;
                                                expectedStatus: 200 | 202;
                                            } | {
                                                state: "prohibited";
                                                reason: "governance_read_only" | "not_authorized" | "not_member" | "signed_out";
                                            } | {
                                                state: "unavailable";
                                                reason: "last_explicit_holder";
                                            };
                                        };
                                    };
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
            realms: {
                ":realmId": {
                    address: {
                        put: {
                            body: {
                                address: string;
                            };
                            params: {
                                realmId: string;
                            };
                            query: unknown;
                            headers: {
                                "idempotency-key": string;
                                'if-match': string;
                            };
                            response: {
                                200: {
                                    realm: {
                                        realmId: string;
                                        address: string | null;
                                        state: "active";
                                        visibility: "protected" | "public";
                                        contextId: string | null;
                                        ownershipState: "orphaned" | "owned";
                                        orphanedAt: string | null;
                                        claimEligibleAt: string | null;
                                        governanceReadOnly: boolean;
                                        headRevisionId: string;
                                        createdAt: string;
                                        creator: string;
                                        predecessor: string | null;
                                        title: string;
                                        summary: string;
                                        revisionCreatedAt: string;
                                        author: string;
                                        votes: {
                                            upvote?: -1 | 1;
                                            downvote?: -1 | 1;
                                            like?: -1 | 1;
                                            love?: -1 | 1;
                                            laugh?: -1 | 1;
                                            insightful?: -1 | 1;
                                            sad?: -1 | 1;
                                        };
                                        presentation: {
                                            avatarMediaId: string | null;
                                            bannerMediaId: string | null;
                                            rules: {
                                                postId: string;
                                                revisionId: string;
                                            } | null;
                                        };
                                        appIds?: string[];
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
            realmAddresses: {
                ":address": {
                    get: {
                        body: unknown;
                        params: {
                            address: string;
                        };
                        query: unknown;
                        headers: unknown;
                        response: {
                            200: {
                                realmId: string;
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
            realms: {
                post: {
                    body: {
                        title: string;
                        summary?: string;
                        visibility: "protected" | "public";
                        contextId?: string;
                        votes?: {
                            upvote?: -1 | 1;
                            downvote?: -1 | 1;
                            like?: -1 | 1;
                            love?: -1 | 1;
                            laugh?: -1 | 1;
                            insightful?: -1 | 1;
                            sad?: -1 | 1;
                        };
                    };
                    params: {};
                    query: unknown;
                    headers: {
                        "idempotency-key": string;
                    };
                    response: {
                        200: {
                            realm: {
                                appIds?: string[];
                                realmId: string;
                                address: string | null;
                                state: 'active';
                                visibility: 'public' | 'protected';
                                contextId: string | null;
                                ownershipState: "orphaned" | "owned";
                                orphanedAt: string | null;
                                claimEligibleAt: string | null;
                                governanceReadOnly: boolean;
                                headRevisionId: string;
                                createdAt: string;
                                creator: string;
                                predecessor: string | null;
                                title: string;
                                summary: string;
                                revisionCreatedAt: string;
                                author: string;
                                votes: Readonly<Partial<Record<"downvote" | "insightful" | "laugh" | "like" | "love" | "sad" | "upvote", import("./realm-votes.ts").RealmVoteWeight>>>;
                                presentation: Readonly<{
                                    avatarMediaId: string | null;
                                    bannerMediaId: string | null;
                                    rules: Readonly<{
                                        postId: string;
                                        revisionId: string;
                                    }> | null;
                                }>;
                            };
                        };
                        201: {
                            realm: {
                                realmId: string;
                                address: string | null;
                                state: "active";
                                visibility: "protected" | "public";
                                contextId: string | null;
                                ownershipState: "orphaned" | "owned";
                                orphanedAt: string | null;
                                claimEligibleAt: string | null;
                                governanceReadOnly: boolean;
                                headRevisionId: string;
                                createdAt: string;
                                creator: string;
                                predecessor: string | null;
                                title: string;
                                summary: string;
                                revisionCreatedAt: string;
                                author: string;
                                votes: {
                                    upvote?: -1 | 1;
                                    downvote?: -1 | 1;
                                    like?: -1 | 1;
                                    love?: -1 | 1;
                                    laugh?: -1 | 1;
                                    insightful?: -1 | 1;
                                    sad?: -1 | 1;
                                };
                                presentation: {
                                    avatarMediaId: string | null;
                                    bannerMediaId: string | null;
                                    rules: {
                                        postId: string;
                                        revisionId: string;
                                    } | null;
                                };
                                appIds?: string[];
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
                    get: {
                        body: unknown;
                        params: {
                            realmId: string;
                        };
                        query: unknown;
                        headers: unknown;
                        response: {
                            200: {
                                realm: {
                                    realmId: string;
                                    address: string | null;
                                    state: "active";
                                    visibility: "protected" | "public";
                                    contextId: string | null;
                                    ownershipState: "orphaned" | "owned";
                                    orphanedAt: string | null;
                                    claimEligibleAt: string | null;
                                    governanceReadOnly: boolean;
                                    headRevisionId: string;
                                    createdAt: string;
                                    creator: string;
                                    predecessor: string | null;
                                    title: string;
                                    summary: string;
                                    revisionCreatedAt: string;
                                    author: string;
                                    votes: {
                                        upvote?: -1 | 1;
                                        downvote?: -1 | 1;
                                        like?: -1 | 1;
                                        love?: -1 | 1;
                                        laugh?: -1 | 1;
                                        insightful?: -1 | 1;
                                        sad?: -1 | 1;
                                    };
                                    presentation: {
                                        avatarMediaId: string | null;
                                        bannerMediaId: string | null;
                                        rules: {
                                            postId: string;
                                            revisionId: string;
                                        } | null;
                                    };
                                    appIds?: string[];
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
            realms: {
                ":realmId": {
                    home: {
                        get: {
                            body: unknown;
                            params: {
                                realmId: string;
                            };
                            query: {
                                languages?: string[];
                            };
                            headers: unknown;
                            response: {
                                200: {
                                    realm: {
                                        realmId: string;
                                        address: string | null;
                                        state: "active";
                                        visibility: "protected" | "public";
                                        contextId: string | null;
                                        ownershipState: "orphaned" | "owned";
                                        orphanedAt: string | null;
                                        claimEligibleAt: string | null;
                                        governanceReadOnly: boolean;
                                        headRevisionId: string;
                                        createdAt: string;
                                        creator: string;
                                        predecessor: string | null;
                                        title: string;
                                        summary: string;
                                        revisionCreatedAt: string;
                                        author: string;
                                        votes: {
                                            upvote?: -1 | 1;
                                            downvote?: -1 | 1;
                                            like?: -1 | 1;
                                            love?: -1 | 1;
                                            laugh?: -1 | 1;
                                            insightful?: -1 | 1;
                                            sad?: -1 | 1;
                                        };
                                        presentation: {
                                            avatarMediaId: string | null;
                                            bannerMediaId: string | null;
                                            rules: {
                                                postId: string;
                                                revisionId: string;
                                            } | null;
                                        };
                                        appIds?: string[];
                                    };
                                    presentation: {
                                        realmId: string;
                                        contextId: string | null;
                                        name: string;
                                        description: string;
                                        avatar: {
                                            state: "available";
                                            value: {
                                                id: string;
                                                containerId: string;
                                                digest: string;
                                                width: number;
                                                height: number;
                                                variants: {
                                                    format: "avif" | "webp";
                                                    width: number;
                                                    height: number;
                                                }[];
                                                placeholder: {
                                                    thumbhash: string;
                                                    color: string;
                                                } | null;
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
                                                    obligations: ("cc:Attribution" | "cc:Notice" | "cc:ShareAlike" | "cc:SourceCode")[];
                                                } | null;
                                            };
                                        } | {
                                            state: "none" | "unavailable";
                                            value: null;
                                        };
                                        banner: {
                                            state: "available";
                                            value: {
                                                id: string;
                                                containerId: string;
                                                digest: string;
                                                width: number;
                                                height: number;
                                                variants: {
                                                    format: "avif" | "webp";
                                                    width: number;
                                                    height: number;
                                                }[];
                                                placeholder: {
                                                    thumbhash: string;
                                                    color: string;
                                                } | null;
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
                                                    obligations: ("cc:Attribution" | "cc:Notice" | "cc:ShareAlike" | "cc:SourceCode")[];
                                                } | null;
                                            };
                                        } | {
                                            state: "none" | "unavailable";
                                            value: null;
                                        };
                                        members: {
                                            state: "current";
                                            count: number;
                                            version: string;
                                        } | {
                                            state: "unknown";
                                            count: null;
                                            version: null;
                                        };
                                        rules: {
                                            state: "available";
                                            value: {
                                                postId: string;
                                                revisionId: string;
                                                body: unknown;
                                                licence: string;
                                                sha256: string;
                                            };
                                        } | {
                                            state: "none" | "unavailable";
                                            value: null;
                                        };
                                        readingSchedule?: {
                                            id: string;
                                            date: string;
                                            reading: string;
                                            edition: {
                                                id: string;
                                                label: string | null;
                                            } | null;
                                        }[] | null;
                                    };
                                    discussions: {
                                        state: "current";
                                        pinRevision: string;
                                        threads: {
                                            pinned: boolean;
                                            actions: {
                                                reply: "allowed" | "denied" | "sign-in" | "unavailable";
                                                react: "allowed" | "denied" | "sign-in" | "unavailable";
                                                share: "available";
                                            };
                                            comments: {
                                                state: "current";
                                                cohort: "public" | "viewer";
                                                count: {
                                                    kind: "exact" | "lower-bound";
                                                    value: number;
                                                };
                                                lastActivityAt: string | null;
                                                source: {
                                                    epoch: number;
                                                    position: string;
                                                };
                                            } | {
                                                state: "unavailable";
                                            };
                                            interaction: {
                                                target: {
                                                    kind: "thread";
                                                    id: string;
                                                };
                                                counts: {
                                                    state: "as-of";
                                                    values: {
                                                        upvote?: number;
                                                        downvote?: number;
                                                        like?: number;
                                                        love?: number;
                                                        laugh?: number;
                                                        insightful?: number;
                                                        sad?: number;
                                                    };
                                                    source: {
                                                        epoch: number;
                                                        position: string;
                                                    };
                                                } | {
                                                    state: "unavailable";
                                                };
                                                viewer: {
                                                    state: "current";
                                                    reaction: "downvote" | "insightful" | "laugh" | "like" | "love" | "sad" | "upvote" | null;
                                                } | {
                                                    state: "not-applicable";
                                                };
                                            };
                                            target: {
                                                kind: "thread";
                                                id: string;
                                                boardId: string;
                                            };
                                            thread: Omit<Readonly<{
                                                id: import("../content/model.ts").ThreadId;
                                                route: import("../content/model.ts").Route;
                                                authorId: import("../content/model.ts").ContentId;
                                                publishedByDelegate?: true;
                                                kind: 'discussion' | 'review';
                                                question?: true;
                                                publishedAt?: string;
                                                title: string | null;
                                                licence: string;
                                                subjectIds: readonly import("../content/model.ts").ContentId[];
                                                boardId: import("../content/model.ts").BoardId;
                                                placeId: import("../content/model.ts").ContentId;
                                                visibility: import("../content/model.ts").Visibility;
                                                securityRevision: import("../content/model.ts").SecurityRevision;
                                                availability: import("../content/model.ts").Availability;
                                                createdAt: string;
                                                firstPost: import("../content/model.ts").PostEntry;
                                            }>, "firstPost"> & Readonly<{
                                                firstPost: import("../content/reads.ts").PostEntry;
                                            }> & {
                                                readonly viewerReaction?: ("downvote" | "insightful" | "laugh" | "like" | "love" | "sad" | "upvote") | null;
                                            } & {
                                                readonly reactions?: {
                                                    readonly downvote?: number;
                                                    readonly insightful?: number;
                                                    readonly laugh?: number;
                                                    readonly like?: number;
                                                    readonly love?: number;
                                                    readonly sad?: number;
                                                    readonly upvote?: number;
                                                };
                                            } & Readonly<{
                                                reviewContext?: import("../content/model.ts").FeedReviewContext;
                                            }>;
                                        }[];
                                        complete: boolean;
                                    } | {
                                        state: "unavailable";
                                    };
                                    publications: {
                                        items: {
                                            publication: {
                                                realmId: string;
                                                subjectId: string;
                                                publicationId: string;
                                                verdict: "adopt";
                                                subjectRevisionId: null;
                                                publishedAt: string;
                                            };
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
                                        next: string | null;
                                        category?: {
                                            id: string;
                                            key: "characters" | "concepts" | "works";
                                        };
                                    };
                                    viewer: {
                                        readability: "allowed";
                                        membership: {
                                            state: "member";
                                            since: string;
                                            reservationId: string;
                                            transactionId: string;
                                        } | {
                                            state: "none";
                                            since: null;
                                            reservationId: null;
                                            transactionId: null;
                                        };
                                        participation: "allowed" | "denied";
                                    } | {
                                        state: "anonymous";
                                    };
                                    actions: {
                                        state: "current";
                                        enter: {
                                            state: "available";
                                            method: "DELETE" | "GET";
                                            path: string;
                                            body: null;
                                            expectedStatus: 200 | 202;
                                        } | {
                                            state: "prohibited";
                                            reason: "governance_read_only" | "not_authorized" | "not_member" | "signed_out";
                                        } | {
                                            state: "unavailable";
                                            reason: "last_explicit_holder";
                                        };
                                        manage: {
                                            state: "available";
                                            method: "DELETE" | "GET";
                                            path: string;
                                            body: null;
                                            expectedStatus: 200 | 202;
                                        } | {
                                            state: "prohibited";
                                            reason: "governance_read_only" | "not_authorized" | "not_member" | "signed_out";
                                        } | {
                                            state: "unavailable";
                                            reason: "last_explicit_holder";
                                        };
                                        leave: {
                                            state: "available";
                                            method: "DELETE" | "GET";
                                            path: string;
                                            body: null;
                                            expectedStatus: 200 | 202;
                                        } | {
                                            state: "prohibited";
                                            reason: "governance_read_only" | "not_authorized" | "not_member" | "signed_out";
                                        } | {
                                            state: "unavailable";
                                            reason: "last_explicit_holder";
                                        };
                                    } | {
                                        state: "sign-in";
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
        };
    } & {
        v1: {
            realms: {
                ":realmId": {
                    settings: {
                        get: {
                            body: unknown;
                            params: {
                                realmId: string;
                            };
                            query: unknown;
                            headers: unknown;
                            response: {
                                200: {
                                    snapshot: {
                                        realmId: string;
                                        head: string;
                                        address: string | null;
                                        title: string;
                                        summary: string;
                                        contextId: string | null;
                                        visibility: "protected" | "public";
                                        state: "active";
                                        ownershipState: "orphaned" | "owned";
                                        governanceReadOnly: boolean;
                                        canManage: boolean;
                                        votes: Record<string, -1 | 1>;
                                        presentation: {
                                            avatarMediaId: string | null;
                                            bannerMediaId: string | null;
                                            rules: {
                                                postId: string;
                                                revisionId: string;
                                            } | null;
                                        };
                                        avatar: {
                                            state: "available";
                                            value: {
                                                id: string;
                                                containerId: string;
                                                digest: string;
                                                width: number;
                                                height: number;
                                                variants: {
                                                    format: "avif" | "webp";
                                                    width: number;
                                                    height: number;
                                                }[];
                                                placeholder: {
                                                    thumbhash: string;
                                                    color: string;
                                                } | null;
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
                                                    obligations: ("cc:Attribution" | "cc:Notice" | "cc:ShareAlike" | "cc:SourceCode")[];
                                                } | null;
                                            };
                                        } | {
                                            state: "none" | "unavailable";
                                            value: null;
                                        };
                                        banner: {
                                            state: "available";
                                            value: {
                                                id: string;
                                                containerId: string;
                                                digest: string;
                                                width: number;
                                                height: number;
                                                variants: {
                                                    format: "avif" | "webp";
                                                    width: number;
                                                    height: number;
                                                }[];
                                                placeholder: {
                                                    thumbhash: string;
                                                    color: string;
                                                } | null;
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
                                                    obligations: ("cc:Attribution" | "cc:Notice" | "cc:ShareAlike" | "cc:SourceCode")[];
                                                } | null;
                                            };
                                        } | {
                                            state: "none" | "unavailable";
                                            value: null;
                                        };
                                        rules: {
                                            state: "available";
                                            value: {
                                                postId: string;
                                                revisionId: string;
                                                title: string;
                                                summary: string;
                                                body: unknown;
                                                licence: string;
                                                sha256: string;
                                            };
                                        } | {
                                            state: "none" | "unavailable";
                                            value: null;
                                        };
                                    };
                                    operations: {
                                        update: {
                                            method: "PATCH" | "POST" | "PUT";
                                            path: string;
                                            available: boolean;
                                            reason: "governance_read_only" | null;
                                            headers: string[];
                                            ifMatch: string | null;
                                            requirements: string[];
                                        };
                                        changeAddress: {
                                            method: "PATCH" | "POST" | "PUT";
                                            path: string;
                                            available: boolean;
                                            reason: "governance_read_only" | null;
                                            headers: string[];
                                            ifMatch: string | null;
                                            requirements: string[];
                                        };
                                        reserveMedia: {
                                            method: "PATCH" | "POST" | "PUT";
                                            path: string;
                                            available: boolean;
                                            reason: "governance_read_only" | null;
                                            headers: string[];
                                            ifMatch: string | null;
                                            requirements: string[];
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
            realms: {
                ":realmId": {
                    rulesAuthoring: {
                        get: {
                            body: unknown;
                            params: {
                                realmId: string;
                            };
                            query: object;
                            headers: unknown;
                            response: {
                                200: {
                                    realm: {
                                        realmId: string;
                                        head: string;
                                    };
                                    current: {
                                        state: "none";
                                        reference: null;
                                    } | {
                                        state: "available";
                                        reference: {
                                            postId: string;
                                            revisionId: string;
                                        };
                                        title: string | null;
                                        authorId: string;
                                        threadId: string;
                                        mediaIds: string[];
                                        body: unknown;
                                        language: string | null;
                                        licence: string;
                                        sha256: string;
                                        currentRevision: boolean;
                                    } | {
                                        state: "erased";
                                        reference: {
                                            postId: string;
                                            revisionId: string;
                                        };
                                    } | {
                                        state: "concealed";
                                        reference: {
                                            postId: string;
                                            revisionId: string;
                                        };
                                    } | {
                                        state: "unavailable";
                                        reference: {
                                            postId: string;
                                            revisionId: string;
                                        } | null;
                                    };
                                    actions: {
                                        attach: {
                                            state: "allowed";
                                        } | {
                                            state: "denied";
                                        } | {
                                            state: "unavailable";
                                        } | {
                                            state: "stale";
                                        };
                                        create: {
                                            state: "allowed";
                                        } | {
                                            state: "denied";
                                        } | {
                                            state: "unavailable";
                                        } | {
                                            state: "stale";
                                        };
                                        edit: {
                                            state: "allowed";
                                        } | {
                                            state: "denied";
                                        } | {
                                            state: "unavailable";
                                        } | {
                                            state: "stale";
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
            realms: {
                ":realmId": {
                    presentation: {
                        get: {
                            body: unknown;
                            params: {
                                realmId: string;
                            };
                            query: unknown;
                            headers: unknown;
                            response: {
                                200: {
                                    community: {
                                        realmId: string;
                                        contextId: string | null;
                                        name: string;
                                        description: string;
                                        avatar: {
                                            state: "available";
                                            value: {
                                                id: string;
                                                containerId: string;
                                                digest: string;
                                                width: number;
                                                height: number;
                                                variants: {
                                                    format: "avif" | "webp";
                                                    width: number;
                                                    height: number;
                                                }[];
                                                placeholder: {
                                                    thumbhash: string;
                                                    color: string;
                                                } | null;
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
                                                    obligations: ("cc:Attribution" | "cc:Notice" | "cc:ShareAlike" | "cc:SourceCode")[];
                                                } | null;
                                            };
                                        } | {
                                            state: "none" | "unavailable";
                                            value: null;
                                        };
                                        banner: {
                                            state: "available";
                                            value: {
                                                id: string;
                                                containerId: string;
                                                digest: string;
                                                width: number;
                                                height: number;
                                                variants: {
                                                    format: "avif" | "webp";
                                                    width: number;
                                                    height: number;
                                                }[];
                                                placeholder: {
                                                    thumbhash: string;
                                                    color: string;
                                                } | null;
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
                                                    obligations: ("cc:Attribution" | "cc:Notice" | "cc:ShareAlike" | "cc:SourceCode")[];
                                                } | null;
                                            };
                                        } | {
                                            state: "none" | "unavailable";
                                            value: null;
                                        };
                                        members: {
                                            state: "current";
                                            count: number;
                                            version: string;
                                        } | {
                                            state: "unknown";
                                            count: null;
                                            version: null;
                                        };
                                        rules: {
                                            state: "available";
                                            value: {
                                                postId: string;
                                                revisionId: string;
                                                body: unknown;
                                                licence: string;
                                                sha256: string;
                                            };
                                        } | {
                                            state: "none" | "unavailable";
                                            value: null;
                                        };
                                        join: {
                                            membership: "member" | "nonmember" | "unknown";
                                            action: "join" | "leave" | "sign-in" | null;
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
            realms: {
                ":realmId": {
                    participation: {
                        get: {
                            body: unknown;
                            params: {
                                realmId: string;
                            };
                            query: unknown;
                            headers: unknown;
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
            realms: {
                ":realmId": {
                    claimRequests: {
                        get: {
                            body: unknown;
                            params: {
                                realmId: string;
                            };
                            query: {
                                limit?: number;
                                cursor?: string;
                                inspectRequestId?: string;
                            };
                            headers: unknown;
                            response: {
                                200: {
                                    claimRequests: {
                                        realmId: string;
                                        requestId: string;
                                        claimantAccountId: string;
                                        state: "pending";
                                        orphanedAt: string;
                                        claimEligibleAt: string;
                                        requestedAt: string;
                                        claimant: {
                                            label: string;
                                            href: string | null;
                                        };
                                        approvalAdvice: {
                                            method: "POST";
                                            destination: string;
                                            requiredAction: "realm:approve_claim";
                                            requiredHeader: "Idempotency-Key";
                                        };
                                    }[];
                                    next: string | null;
                                    selectedRequest: {
                                        requestId: string;
                                        claimantAccountId: string;
                                        state: "pending";
                                        orphanedAt: string;
                                        claimEligibleAt: string;
                                        requestedAt: string;
                                        currentEpisode: true;
                                        claimant: {
                                            label: string;
                                            href: string | null;
                                        };
                                        approvalAdvice: {
                                            method: "POST";
                                            destination: string;
                                            requiredAction: "realm:approve_claim";
                                            requiredHeader: "Idempotency-Key";
                                        };
                                    } | {
                                        requestId: string;
                                        state: "approved";
                                        orphanedAt: string;
                                        requestedAt: string;
                                        approvedAt: string;
                                        currentEpisode: false;
                                    } | null;
                                    realmPresentation: {
                                        state: "available";
                                        name: string;
                                        description: string;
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
            realms: {
                ":realmId": {
                    claimRequests: {
                        post: {
                            body: object;
                            params: {
                                realmId: string;
                            };
                            query: unknown;
                            headers: {
                                "idempotency-key": string;
                            };
                            response: {
                                200: {
                                    realmId: string;
                                    requestId: string;
                                    state: 'pending';
                                    orphanedAt: string;
                                    claimEligibleAt: string;
                                    requestedAt: string;
                                };
                                202: {
                                    realmId: string;
                                    requestId: string;
                                    state: "pending";
                                    orphanedAt: string;
                                    claimEligibleAt: string;
                                    requestedAt: string;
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
            realms: {
                ":realmId": {
                    claimRequests: {
                        mine: {
                            get: {
                                body: unknown;
                                params: {
                                    realmId: string;
                                };
                                query: unknown;
                                headers: unknown;
                                response: {
                                    200: {
                                        claimRequest: {
                                            realmId: string;
                                            requestId: string;
                                            orphanedAt: string;
                                            requestedAt: string;
                                            currentEpisode: boolean;
                                            state: "pending";
                                            approvedAt: null;
                                        } | {
                                            realmId: string;
                                            requestId: string;
                                            orphanedAt: string;
                                            requestedAt: string;
                                            currentEpisode: boolean;
                                            state: "approved";
                                            approvedAt: string;
                                        } | {
                                            realmId: string;
                                            requestId: string;
                                            orphanedAt: string;
                                            requestedAt: string;
                                            currentEpisode: boolean;
                                            state: "withdrawn";
                                            approvedAt: null;
                                            withdrawnAt: string;
                                        } | null;
                                        currentRealm: {
                                            ownershipState: "orphaned" | "owned";
                                            orphanedAt: string | null;
                                            claimEligibleAt: string | null;
                                        };
                                        requestAdvice: {
                                            available: boolean;
                                            method: "POST";
                                            destination: string;
                                            requiredAction: "realm:participate";
                                            requiredHeader: "Idempotency-Key";
                                            body: object;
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
            };
        };
    } & {
        v1: {
            realms: {
                ":realmId": {
                    claimRequests: {
                        ":requestId": {
                            get: {
                                body: unknown;
                                params: {
                                    realmId: string;
                                    requestId: string;
                                };
                                query: unknown;
                                headers: unknown;
                                response: {
                                    200: {
                                        claimRequest: {
                                            realmId: string;
                                            requestId: string;
                                            orphanedAt: string;
                                            requestedAt: string;
                                            currentEpisode: boolean;
                                            state: "pending";
                                            approvedAt: null;
                                        } | {
                                            realmId: string;
                                            requestId: string;
                                            orphanedAt: string;
                                            requestedAt: string;
                                            currentEpisode: boolean;
                                            state: "approved";
                                            approvedAt: string;
                                        } | {
                                            realmId: string;
                                            requestId: string;
                                            orphanedAt: string;
                                            requestedAt: string;
                                            currentEpisode: boolean;
                                            state: "withdrawn";
                                            approvedAt: null;
                                            withdrawnAt: string;
                                        };
                                        currentRealm: {
                                            ownershipState: "orphaned" | "owned";
                                            orphanedAt: string | null;
                                            claimEligibleAt: string | null;
                                        };
                                        requestAdvice: {
                                            available: boolean;
                                            method: "POST";
                                            destination: string;
                                            requiredAction: "realm:participate";
                                            requiredHeader: "Idempotency-Key";
                                            body: object;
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
            };
        };
    } & {
        v1: {
            realms: {
                ":realmId": {
                    claimRequests: {
                        ":requestId": {
                            $withdraw: {
                                post: {
                                    body: unknown;
                                    params: {
                                        realmId: string;
                                        requestId: string;
                                    };
                                    query: unknown;
                                    headers: {
                                        "idempotency-key": string;
                                    };
                                    response: {
                                        200: {
                                            realmId: string;
                                            requestId: string;
                                            state: "withdrawn";
                                            orphanedAt: string;
                                            requestedAt: string;
                                            withdrawnAt: string;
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
            };
        };
    } & {
        v1: {
            realms: {
                ":realmId": {
                    claimRequests: {
                        ":requestId": {
                            $approve: {
                                post: {
                                    body: unknown;
                                    params: {
                                        realmId: string;
                                        requestId: string;
                                    };
                                    query: unknown;
                                    headers: {
                                        "idempotency-key": string;
                                    };
                                    response: {
                                        200: {
                                            claim: {
                                                realmId: string;
                                                requestId: string;
                                                claimantAccountId: string;
                                                state: "owned";
                                                orphanedAt: string;
                                                approvedAt: string;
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
            };
        };
    } & {
        v1: {
            realms: {
                ":realmId": {
                    patch: {
                        body: {
                            presentation?: {
                                avatarMediaId: string | null;
                                bannerMediaId: string | null;
                                rules: {
                                    postId: string;
                                    revisionId: string;
                                } | null;
                            };
                            readingSchedule?: {
                                id: string;
                                date: string;
                                editionId: string;
                                reading: string;
                            }[];
                            appIds?: string[];
                            title?: string;
                            summary?: string;
                            visibility?: "protected" | "public";
                            contextId?: string;
                            votes?: {
                                upvote?: -1 | 1;
                                downvote?: -1 | 1;
                                like?: -1 | 1;
                                love?: -1 | 1;
                                laugh?: -1 | 1;
                                insightful?: -1 | 1;
                                sad?: -1 | 1;
                            };
                        };
                        params: {
                            realmId: string;
                        };
                        query: unknown;
                        headers: {
                            "idempotency-key": string;
                            'if-match': string;
                        };
                        response: {
                            200: {
                                realm: {
                                    realmId: string;
                                    address: string | null;
                                    state: "active";
                                    visibility: "protected" | "public";
                                    contextId: string | null;
                                    ownershipState: "orphaned" | "owned";
                                    orphanedAt: string | null;
                                    claimEligibleAt: string | null;
                                    governanceReadOnly: boolean;
                                    headRevisionId: string;
                                    createdAt: string;
                                    creator: string;
                                    predecessor: string | null;
                                    title: string;
                                    summary: string;
                                    revisionCreatedAt: string;
                                    author: string;
                                    votes: {
                                        upvote?: -1 | 1;
                                        downvote?: -1 | 1;
                                        like?: -1 | 1;
                                        love?: -1 | 1;
                                        laugh?: -1 | 1;
                                        insightful?: -1 | 1;
                                        sad?: -1 | 1;
                                    };
                                    presentation: {
                                        avatarMediaId: string | null;
                                        bannerMediaId: string | null;
                                        rules: {
                                            postId: string;
                                            revisionId: string;
                                        } | null;
                                    };
                                    appIds?: string[];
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
    } & {
        v1: {
            subjects: {
                ":id": {
                    "community-realms": {
                        get: {
                            body: unknown;
                            params: {
                                id: string;
                            };
                            query: {
                                cursor?: string;
                                limit?: string | number;
                            };
                            headers: unknown;
                            response: {
                                200: {
                                    realms: {
                                        id: string;
                                        title: string;
                                        official: boolean;
                                        includeInFeed: boolean;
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
            };
        };
    } & {
        v1: {
            subjects: {
                ":id": {
                    "community-realms": {
                        config: {
                            get: {
                                body: unknown;
                                params: {
                                    id: string;
                                };
                                query: unknown;
                                headers: unknown;
                                response: {
                                    200: {
                                        revision: string | null;
                                        sourceRealmIds: string[];
                                        officialRealmId: string | null;
                                        withheld: boolean;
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
        };
    } & {
        v1: {
            subjects: {
                ":id": {
                    "community-realms": {
                        config: {
                            put: {
                                body: {
                                    revision: string | null;
                                    sourceRealmIds: string[];
                                    officialRealmId: string | null;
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
                                        revision: string | null;
                                        sourceRealmIds: string[];
                                        officialRealmId: string | null;
                                        withheld: boolean;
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
        };
    } & {
        v1: {
            realms: {
                ":realmId": {
                    publications: {
                        post: {
                            body: {
                                subjectId: string;
                            };
                            params: {
                                realmId: string;
                            };
                            query: unknown;
                            headers: {
                                "idempotency-key": string;
                                'if-match'?: string;
                            };
                            response: {
                                200: {
                                    publication: {
                                        realmId: string;
                                        subjectId: string;
                                        publicationId: string;
                                        verdict: 'adopt';
                                        subjectRevisionId: null;
                                        publishedAt: string;
                                    };
                                };
                                201: {
                                    publication: {
                                        realmId: string;
                                        subjectId: string;
                                        publicationId: string;
                                        subjectRevisionId: null;
                                        publishedAt: string;
                                        verdict: "adopt";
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
            realms: {
                ":realmId": {
                    publications: {
                        get: {
                            body: unknown;
                            params: {
                                realmId: string;
                            };
                            query: {
                                cursor?: string;
                                limit?: string | number;
                            };
                            headers: unknown;
                            response: {
                                200: {
                                    items: {
                                        realmId: string;
                                        subjectId: string;
                                        publicationId: string;
                                        subjectRevisionId: null;
                                        publishedAt: string;
                                        verdict: "adopt";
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
            realms: {
                ":realmId": {
                    publicationShelf: {
                        get: {
                            body: unknown;
                            params: {
                                realmId: string;
                            };
                            query: {
                                cursor?: string;
                                languages?: string[];
                                category?: "characters" | "concepts" | "works";
                            };
                            headers: unknown;
                            response: {
                                200: {
                                    items: {
                                        publication: {
                                            realmId: string;
                                            subjectId: string;
                                            publicationId: string;
                                            verdict: "adopt";
                                            subjectRevisionId: null;
                                            publishedAt: string;
                                        };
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
                                    next: string | null;
                                    category?: {
                                        id: string;
                                        key: "characters" | "concepts" | "works";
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
            books: {
                ":subjectId": {
                    realmPlacements: {
                        sameHome: {
                            get: {
                                body: unknown;
                                params: {
                                    subjectId: string;
                                };
                                query: unknown;
                                headers: unknown;
                                response: {
                                    200: {
                                        scope: "same-home";
                                        allRealms: "preparing";
                                        state: "preparing";
                                    } | {
                                        scope: "same-home";
                                        allRealms: "preparing";
                                        state: "ready";
                                        items: {
                                            realmId: string;
                                            title: string | null;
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
        };
    } & {
        v1: {
            realms: {
                ":realmId": {
                    publications: {
                        ":subjectId": {
                            preparation: {
                                get: {
                                    body: unknown;
                                    params: {
                                        realmId: string;
                                        subjectId: string;
                                    };
                                    query: unknown;
                                    headers: unknown;
                                    response: {
                                        200: {
                                            preparation: {
                                                realm: {
                                                    realmId: string;
                                                    contextId: string;
                                                    title: {
                                                        state: "available";
                                                        value: string;
                                                    } | {
                                                        state: "unavailable";
                                                    };
                                                };
                                                subject: {
                                                    originalId: string;
                                                    currentId: string;
                                                    presentation: {
                                                        original: {
                                                            label: {
                                                                state: "available";
                                                                value: string;
                                                                language: string;
                                                            } | {
                                                                state: "empty";
                                                            } | {
                                                                state: "concealed";
                                                            } | {
                                                                state: "unavailable";
                                                            };
                                                            cover: {
                                                                state: "available";
                                                                value: {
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
                                                            } | {
                                                                state: "empty";
                                                            } | {
                                                                state: "concealed";
                                                            } | {
                                                                state: "unavailable";
                                                            };
                                                        };
                                                        terminal: {
                                                            label: {
                                                                state: "available";
                                                                value: string;
                                                                language: string;
                                                            } | {
                                                                state: "empty";
                                                            } | {
                                                                state: "concealed";
                                                            } | {
                                                                state: "unavailable";
                                                            };
                                                            cover: {
                                                                state: "available";
                                                                value: {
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
                                                            } | {
                                                                state: "empty";
                                                            } | {
                                                                state: "concealed";
                                                            } | {
                                                                state: "unavailable";
                                                            };
                                                        };
                                                    };
                                                };
                                                current: {
                                                    publicationId: string;
                                                    verdict: "adopt" | "reject" | "withdraw";
                                                    decidedAt: string;
                                                } | null;
                                                commands: {
                                                    publish: {
                                                        method: "POST";
                                                        href: string;
                                                        subjectId: string;
                                                        expectedHead: string | null;
                                                        ifMatch: string | null;
                                                    };
                                                    withdraw: {
                                                        method: "POST";
                                                        href: string;
                                                        subjectId: string;
                                                        expectedHead: string | null;
                                                        ifMatch: string | null;
                                                    } | null;
                                                    reject: {
                                                        method: "POST";
                                                        href: string;
                                                        subjectId: string;
                                                        expectedHead: string | null;
                                                        ifMatch: string | null;
                                                    } | null;
                                                };
                                                recovery: {
                                                    requestIdentity: "unknown";
                                                    replay: "original-command";
                                                };
                                                viewer: {
                                                    accountId: string;
                                                    clientId: string;
                                                    authnEpoch: number;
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
            };
        };
    } & {
        v1: {
            realms: {
                ":realmId": {
                    publications: {
                        ":subjectId": {
                            get: {
                                body: unknown;
                                params: {
                                    realmId: string;
                                    subjectId: string;
                                };
                                query: unknown;
                                headers: unknown;
                                response: {
                                    200: {
                                        publication: {
                                            realmId: string;
                                            subjectId: string;
                                            publicationId: string;
                                            subjectRevisionId: null;
                                            publishedAt: string;
                                            verdict: "adopt";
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
            };
        };
    } & {
        v1: {
            realms: {
                ":realmId": {
                    publications: {
                        ":subjectId": {
                            $withdraw: {
                                post: {
                                    body: unknown;
                                    params: {
                                        realmId: string;
                                        subjectId: string;
                                    };
                                    query: unknown;
                                    headers: {
                                        "idempotency-key": string;
                                        'if-match': string;
                                    };
                                    response: {
                                        200: {
                                            publication: {
                                                realmId: string;
                                                subjectId: string;
                                                publicationId: string;
                                                subjectRevisionId: null;
                                                publishedAt: string;
                                                verdict: "reject" | "withdraw";
                                                predecessor: string | null;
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
            };
        };
    } & {
        v1: {
            realms: {
                ":realmId": {
                    publications: {
                        ":subjectId": {
                            $reject: {
                                post: {
                                    body: unknown;
                                    params: {
                                        realmId: string;
                                        subjectId: string;
                                    };
                                    query: unknown;
                                    headers: {
                                        "idempotency-key": string;
                                        'if-match': string;
                                    };
                                    response: {
                                        200: {
                                            publication: {
                                                realmId: string;
                                                subjectId: string;
                                                publicationId: string;
                                                subjectRevisionId: null;
                                                publishedAt: string;
                                                verdict: "reject" | "withdraw";
                                                predecessor: string | null;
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
            };
        };
    } & {
        v1: {
            realms: {
                ":realmId": {
                    membership: {
                        post: {
                            body: unknown;
                            params: {
                                realmId: string;
                            };
                            query: unknown;
                            headers: {
                                "idempotency-key": string;
                            };
                            response: {
                                200: {
                                    workflowId: string;
                                };
                                202: {
                                    workflowId: string;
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
            realms: {
                ":realmId": {
                    membership: {
                        delete: {
                            body: unknown;
                            params: {
                                realmId: string;
                            };
                            query: unknown;
                            headers: unknown;
                            response: {
                                200: {
                                    workflowId: string;
                                };
                                202: {
                                    workflowId: string;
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
            realms: {
                ":realmId": {
                    members: {
                        post: {
                            body: {
                                accountId: string;
                            };
                            params: {
                                realmId: string;
                            };
                            query: unknown;
                            headers: {
                                "idempotency-key": string;
                            };
                            response: {
                                200: {
                                    workflowId: string;
                                };
                                202: {
                                    workflowId: string;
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
            realms: {
                ":realmId": {
                    members: {
                        ":accountId": {
                            delete: {
                                body: {
                                    episode: string;
                                    authority: string;
                                };
                                params: {
                                    realmId: string;
                                    accountId: string;
                                };
                                query: unknown;
                                headers: {
                                    "idempotency-key": string;
                                };
                                response: {
                                    200: {
                                        workflowId: string;
                                        realmId: string;
                                        accountId: string;
                                        episode: string;
                                    };
                                    202: {
                                        realmId: string;
                                        accountId: string;
                                        episode: string;
                                        workflowId: string;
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
        };
    } & {
        v1: {
            realms: {
                ":realmId": {
                    members: {
                        me: {
                            get: {
                                body: unknown;
                                params: {
                                    realmId: string;
                                };
                                query: unknown;
                                headers: unknown;
                                response: {
                                    200: {
                                        state: "member" | "none" | "pending";
                                        since: string | null;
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
        };
    } & {
        v1: {
            realms: {
                ":realmId": {
                    members: {
                        get: {
                            body: unknown;
                            params: {
                                realmId: string;
                            };
                            query: {
                                cursor?: string;
                                accountId?: string;
                            };
                            headers: unknown;
                            response: {
                                200: {
                                    realmId: string;
                                    realmLabel: string;
                                    pageBound: 20;
                                    state: "preparing" | "ready";
                                    viewer: {
                                        accountId: string;
                                        authority: string;
                                    } | null;
                                    items: {
                                        accountId: string;
                                        episode: string;
                                        membership: "member";
                                        identity: {
                                            id: string;
                                            kind: "actor" | "organization";
                                            state: "active";
                                            handle: string | null;
                                            displayName: string | null;
                                        } | {
                                            id: string;
                                            kind: "actor" | "organization";
                                            state: "deleted";
                                        } | null;
                                        displayName: string;
                                        banState: "banned" | "clear" | "unknown";
                                        actions: {
                                            addMember: {
                                                state: "available";
                                                method: "DELETE" | "POST" | "PUT";
                                                path: string;
                                                body: {
                                                    accountId: string;
                                                } | {
                                                    reason: string;
                                                } | {
                                                    episode: string;
                                                } | null;
                                                expectedStatus: 200 | 202 | 204;
                                                outcome: string;
                                            } | {
                                                state: "prohibited";
                                                reason: "already_banned" | "already_member" | "deleted_account" | "identity_unavailable" | "not_authorized" | "not_banned" | "protected_owner_or_moderator";
                                            } | {
                                                state: "uncertain";
                                                reason: "authority_unavailable" | "identity_unavailable";
                                            } | {
                                                state: "unavailable";
                                                reason: "no_mounted_method";
                                            };
                                            ban: {
                                                state: "available";
                                                method: "DELETE" | "POST" | "PUT";
                                                path: string;
                                                body: {
                                                    accountId: string;
                                                } | {
                                                    reason: string;
                                                } | {
                                                    episode: string;
                                                } | null;
                                                expectedStatus: 200 | 202 | 204;
                                                outcome: string;
                                            } | {
                                                state: "prohibited";
                                                reason: "already_banned" | "already_member" | "deleted_account" | "identity_unavailable" | "not_authorized" | "not_banned" | "protected_owner_or_moderator";
                                            } | {
                                                state: "uncertain";
                                                reason: "authority_unavailable" | "identity_unavailable";
                                            } | {
                                                state: "unavailable";
                                                reason: "no_mounted_method";
                                            };
                                            unban: {
                                                state: "available";
                                                method: "DELETE" | "POST" | "PUT";
                                                path: string;
                                                body: {
                                                    accountId: string;
                                                } | {
                                                    reason: string;
                                                } | {
                                                    episode: string;
                                                } | null;
                                                expectedStatus: 200 | 202 | 204;
                                                outcome: string;
                                            } | {
                                                state: "prohibited";
                                                reason: "already_banned" | "already_member" | "deleted_account" | "identity_unavailable" | "not_authorized" | "not_banned" | "protected_owner_or_moderator";
                                            } | {
                                                state: "uncertain";
                                                reason: "authority_unavailable" | "identity_unavailable";
                                            } | {
                                                state: "unavailable";
                                                reason: "no_mounted_method";
                                            };
                                            removeMember: {
                                                state: "available";
                                                method: "DELETE" | "POST" | "PUT";
                                                path: string;
                                                body: {
                                                    accountId: string;
                                                } | {
                                                    reason: string;
                                                } | {
                                                    episode: string;
                                                } | null;
                                                expectedStatus: 200 | 202 | 204;
                                                outcome: string;
                                            } | {
                                                state: "prohibited";
                                                reason: "already_banned" | "already_member" | "deleted_account" | "identity_unavailable" | "not_authorized" | "not_banned" | "protected_owner_or_moderator";
                                            } | {
                                                state: "uncertain";
                                                reason: "authority_unavailable" | "identity_unavailable";
                                            } | {
                                                state: "unavailable";
                                                reason: "no_mounted_method";
                                            };
                                            reviseRole: {
                                                state: "available";
                                                method: "DELETE" | "POST" | "PUT";
                                                path: string;
                                                body: {
                                                    accountId: string;
                                                } | {
                                                    reason: string;
                                                } | {
                                                    episode: string;
                                                } | null;
                                                expectedStatus: 200 | 202 | 204;
                                                outcome: string;
                                            } | {
                                                state: "prohibited";
                                                reason: "already_banned" | "already_member" | "deleted_account" | "identity_unavailable" | "not_authorized" | "not_banned" | "protected_owner_or_moderator";
                                            } | {
                                                state: "uncertain";
                                                reason: "authority_unavailable" | "identity_unavailable";
                                            } | {
                                                state: "unavailable";
                                                reason: "no_mounted_method";
                                            };
                                        };
                                    }[];
                                    next: string | null;
                                    selected: {
                                        accountId: string;
                                        episode: string;
                                        membership: "member" | "none";
                                        identity: {
                                            id: string;
                                            kind: "actor" | "organization";
                                            state: "active";
                                            handle: string | null;
                                            displayName: string | null;
                                        } | {
                                            id: string;
                                            kind: "actor" | "organization";
                                            state: "deleted";
                                        } | null;
                                        displayName: string;
                                        banState: "banned" | "clear" | "unknown";
                                        actions: {
                                            addMember: {
                                                state: "available";
                                                method: "DELETE" | "POST" | "PUT";
                                                path: string;
                                                body: {
                                                    accountId: string;
                                                } | {
                                                    reason: string;
                                                } | {
                                                    episode: string;
                                                } | null;
                                                expectedStatus: 200 | 202 | 204;
                                                outcome: string;
                                            } | {
                                                state: "prohibited";
                                                reason: "already_banned" | "already_member" | "deleted_account" | "identity_unavailable" | "not_authorized" | "not_banned" | "protected_owner_or_moderator";
                                            } | {
                                                state: "uncertain";
                                                reason: "authority_unavailable" | "identity_unavailable";
                                            } | {
                                                state: "unavailable";
                                                reason: "no_mounted_method";
                                            };
                                            ban: {
                                                state: "available";
                                                method: "DELETE" | "POST" | "PUT";
                                                path: string;
                                                body: {
                                                    accountId: string;
                                                } | {
                                                    reason: string;
                                                } | {
                                                    episode: string;
                                                } | null;
                                                expectedStatus: 200 | 202 | 204;
                                                outcome: string;
                                            } | {
                                                state: "prohibited";
                                                reason: "already_banned" | "already_member" | "deleted_account" | "identity_unavailable" | "not_authorized" | "not_banned" | "protected_owner_or_moderator";
                                            } | {
                                                state: "uncertain";
                                                reason: "authority_unavailable" | "identity_unavailable";
                                            } | {
                                                state: "unavailable";
                                                reason: "no_mounted_method";
                                            };
                                            unban: {
                                                state: "available";
                                                method: "DELETE" | "POST" | "PUT";
                                                path: string;
                                                body: {
                                                    accountId: string;
                                                } | {
                                                    reason: string;
                                                } | {
                                                    episode: string;
                                                } | null;
                                                expectedStatus: 200 | 202 | 204;
                                                outcome: string;
                                            } | {
                                                state: "prohibited";
                                                reason: "already_banned" | "already_member" | "deleted_account" | "identity_unavailable" | "not_authorized" | "not_banned" | "protected_owner_or_moderator";
                                            } | {
                                                state: "uncertain";
                                                reason: "authority_unavailable" | "identity_unavailable";
                                            } | {
                                                state: "unavailable";
                                                reason: "no_mounted_method";
                                            };
                                            removeMember: {
                                                state: "available";
                                                method: "DELETE" | "POST" | "PUT";
                                                path: string;
                                                body: {
                                                    accountId: string;
                                                } | {
                                                    reason: string;
                                                } | {
                                                    episode: string;
                                                } | null;
                                                expectedStatus: 200 | 202 | 204;
                                                outcome: string;
                                            } | {
                                                state: "prohibited";
                                                reason: "already_banned" | "already_member" | "deleted_account" | "identity_unavailable" | "not_authorized" | "not_banned" | "protected_owner_or_moderator";
                                            } | {
                                                state: "uncertain";
                                                reason: "authority_unavailable" | "identity_unavailable";
                                            } | {
                                                state: "unavailable";
                                                reason: "no_mounted_method";
                                            };
                                            reviseRole: {
                                                state: "available";
                                                method: "DELETE" | "POST" | "PUT";
                                                path: string;
                                                body: {
                                                    accountId: string;
                                                } | {
                                                    reason: string;
                                                } | {
                                                    episode: string;
                                                } | null;
                                                expectedStatus: 200 | 202 | 204;
                                                outcome: string;
                                            } | {
                                                state: "prohibited";
                                                reason: "already_banned" | "already_member" | "deleted_account" | "identity_unavailable" | "not_authorized" | "not_banned" | "protected_owner_or_moderator";
                                            } | {
                                                state: "uncertain";
                                                reason: "authority_unavailable" | "identity_unavailable";
                                            } | {
                                                state: "unavailable";
                                                reason: "no_mounted_method";
                                            };
                                        };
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
            realms: {
                ":realmId": {
                    bans: {
                        ":accountId": {
                            put: {
                                body: {
                                    reason: string;
                                    expiresAt?: string;
                                };
                                params: {
                                    realmId: string;
                                    accountId: string;
                                };
                                query: unknown;
                                headers: {
                                    "idempotency-key": string;
                                };
                                response: {
                                    200: {
                                        ban: {
                                            accountId: string;
                                            reason: string;
                                            actor: string | null;
                                            at: string;
                                            expiresAt: string | null;
                                            realmId: string;
                                            workflowId: string | null;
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
        };
    } & {
        v1: {
            realms: {
                ":realmId": {
                    bans: {
                        ":accountId": {
                            delete: {
                                body: unknown;
                                params: {
                                    realmId: string;
                                    accountId: string;
                                };
                                query: {
                                    expectedEpisode?: string;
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
    }, "get", "/v1/realms/:realmId/bans", import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
        params: import("typebox").TObject<{
            realmId: import("typebox").TString;
        }>;
        query: import("typebox").TObject<{
            limit: import("typebox").TOptional<import("typebox").TInteger>;
            cursor: import("typebox").TOptional<import("typebox").TString>;
            selectedAccountId: import("typebox").TOptional<import("typebox").TString>;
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
            200: {
                '~standard': {
                    version: 1;
                    vendor: string;
                    types: {
                        input: {
                            items: {
                                accountId: string;
                                reason: string;
                                actor: string | null;
                                at: string;
                                expiresAt: string | null;
                                account: {
                                    state: "available";
                                    accountId: string;
                                    displayName: string | null;
                                    handle: string | null;
                                    label: string;
                                    destination: string | null;
                                } | {
                                    state: "concealed";
                                    accountId: string;
                                    label: "Account";
                                    destination: null;
                                };
                                moderator: {
                                    state: "available";
                                    accountId: string;
                                    displayName: string | null;
                                    handle: string | null;
                                    label: string;
                                    destination: string | null;
                                } | {
                                    state: "concealed";
                                    accountId: string;
                                    label: "Account";
                                    destination: null;
                                } | null;
                                unban: {
                                    state: "permitted";
                                    realmId: string;
                                    accountId: string;
                                    episode: string;
                                    observedAt: string;
                                    membershipRestored: false;
                                };
                                removal: {
                                    state: "unavailable";
                                };
                            }[];
                            next: string | null;
                            context: {
                                state: "available";
                                realmTitle: string;
                            } | {
                                state: "concealed";
                            };
                            viewer: {
                                accountId: string;
                                clientId: string;
                                requestedBy: string | null;
                                authnEpoch: number;
                                unban: {
                                    state: "permitted";
                                    operationId: "realm.unban";
                                    action: "realm:ban";
                                    resource: {
                                        route: number;
                                        id: string;
                                    };
                                    reauthorizes: true;
                                };
                            };
                            selected: {
                                state: "not-requested";
                            } | {
                                state: "current";
                                ban: {
                                    accountId: string;
                                    reason: string;
                                    actor: string | null;
                                    at: string;
                                    expiresAt: string | null;
                                    account: {
                                        state: "available";
                                        accountId: string;
                                        displayName: string | null;
                                        handle: string | null;
                                        label: string;
                                        destination: string | null;
                                    } | {
                                        state: "concealed";
                                        accountId: string;
                                        label: "Account";
                                        destination: null;
                                    };
                                    moderator: {
                                        state: "available";
                                        accountId: string;
                                        displayName: string | null;
                                        handle: string | null;
                                        label: string;
                                        destination: string | null;
                                    } | {
                                        state: "concealed";
                                        accountId: string;
                                        label: "Account";
                                        destination: null;
                                    } | null;
                                    unban: {
                                        state: "permitted";
                                        realmId: string;
                                        accountId: string;
                                        episode: string;
                                        observedAt: string;
                                        membershipRestored: false;
                                    };
                                    removal: {
                                        state: "unavailable";
                                    };
                                };
                            } | {
                                state: "absent";
                                accountId: string;
                                account: {
                                    state: "available";
                                    accountId: string;
                                    displayName: string | null;
                                    handle: string | null;
                                    label: string;
                                    destination: string | null;
                                } | {
                                    state: "concealed";
                                    accountId: string;
                                    label: "Account";
                                    destination: null;
                                };
                            };
                        };
                        output: {
                            items: {
                                accountId: string;
                                reason: string;
                                actor: string | null;
                                at: string;
                                expiresAt: string | null;
                                account: {
                                    state: "available";
                                    accountId: string;
                                    displayName: string | null;
                                    handle: string | null;
                                    label: string;
                                    destination: string | null;
                                } | {
                                    state: "concealed";
                                    accountId: string;
                                    label: "Account";
                                    destination: null;
                                };
                                moderator: {
                                    state: "available";
                                    accountId: string;
                                    displayName: string | null;
                                    handle: string | null;
                                    label: string;
                                    destination: string | null;
                                } | {
                                    state: "concealed";
                                    accountId: string;
                                    label: "Account";
                                    destination: null;
                                } | null;
                                unban: {
                                    state: "permitted";
                                    realmId: string;
                                    accountId: string;
                                    episode: string;
                                    observedAt: string;
                                    membershipRestored: false;
                                };
                                removal: {
                                    state: "unavailable";
                                };
                            }[];
                            next: string | null;
                            context: {
                                state: "available";
                                realmTitle: string;
                            } | {
                                state: "concealed";
                            };
                            viewer: {
                                accountId: string;
                                clientId: string;
                                requestedBy: string | null;
                                authnEpoch: number;
                                unban: {
                                    state: "permitted";
                                    operationId: "realm.unban";
                                    action: "realm:ban";
                                    resource: {
                                        route: number;
                                        id: string;
                                    };
                                    reauthorizes: true;
                                };
                            };
                            selected: {
                                state: "not-requested";
                            } | {
                                state: "current";
                                ban: {
                                    accountId: string;
                                    reason: string;
                                    actor: string | null;
                                    at: string;
                                    expiresAt: string | null;
                                    account: {
                                        state: "available";
                                        accountId: string;
                                        displayName: string | null;
                                        handle: string | null;
                                        label: string;
                                        destination: string | null;
                                    } | {
                                        state: "concealed";
                                        accountId: string;
                                        label: "Account";
                                        destination: null;
                                    };
                                    moderator: {
                                        state: "available";
                                        accountId: string;
                                        displayName: string | null;
                                        handle: string | null;
                                        label: string;
                                        destination: string | null;
                                    } | {
                                        state: "concealed";
                                        accountId: string;
                                        label: "Account";
                                        destination: null;
                                    } | null;
                                    unban: {
                                        state: "permitted";
                                        realmId: string;
                                        accountId: string;
                                        episode: string;
                                        observedAt: string;
                                        membershipRestored: false;
                                    };
                                    removal: {
                                        state: "unavailable";
                                    };
                                };
                            } | {
                                state: "absent";
                                accountId: string;
                                account: {
                                    state: "available";
                                    accountId: string;
                                    displayName: string | null;
                                    handle: string | null;
                                    label: string;
                                    destination: string | null;
                                } | {
                                    state: "concealed";
                                    accountId: string;
                                    label: "Account";
                                    destination: null;
                                };
                            };
                        };
                    } | undefined;
                    validate(value: unknown): {
                        value: {
                            items: {
                                accountId: string;
                                reason: string;
                                actor: string | null;
                                at: string;
                                expiresAt: string | null;
                                account: {
                                    state: "available";
                                    accountId: string;
                                    displayName: string | null;
                                    handle: string | null;
                                    label: string;
                                    destination: string | null;
                                } | {
                                    state: "concealed";
                                    accountId: string;
                                    label: "Account";
                                    destination: null;
                                };
                                moderator: {
                                    state: "available";
                                    accountId: string;
                                    displayName: string | null;
                                    handle: string | null;
                                    label: string;
                                    destination: string | null;
                                } | {
                                    state: "concealed";
                                    accountId: string;
                                    label: "Account";
                                    destination: null;
                                } | null;
                                unban: {
                                    state: "permitted";
                                    realmId: string;
                                    accountId: string;
                                    episode: string;
                                    observedAt: string;
                                    membershipRestored: false;
                                };
                                removal: {
                                    state: "unavailable";
                                };
                            }[];
                            next: string | null;
                            context: {
                                state: "available";
                                realmTitle: string;
                            } | {
                                state: "concealed";
                            };
                            viewer: {
                                accountId: string;
                                clientId: string;
                                requestedBy: string | null;
                                authnEpoch: number;
                                unban: {
                                    state: "permitted";
                                    operationId: "realm.unban";
                                    action: "realm:ban";
                                    resource: {
                                        route: number;
                                        id: string;
                                    };
                                    reauthorizes: true;
                                };
                            };
                            selected: {
                                state: "not-requested";
                            } | {
                                state: "current";
                                ban: {
                                    accountId: string;
                                    reason: string;
                                    actor: string | null;
                                    at: string;
                                    expiresAt: string | null;
                                    account: {
                                        state: "available";
                                        accountId: string;
                                        displayName: string | null;
                                        handle: string | null;
                                        label: string;
                                        destination: string | null;
                                    } | {
                                        state: "concealed";
                                        accountId: string;
                                        label: "Account";
                                        destination: null;
                                    };
                                    moderator: {
                                        state: "available";
                                        accountId: string;
                                        displayName: string | null;
                                        handle: string | null;
                                        label: string;
                                        destination: string | null;
                                    } | {
                                        state: "concealed";
                                        accountId: string;
                                        label: "Account";
                                        destination: null;
                                    } | null;
                                    unban: {
                                        state: "permitted";
                                        realmId: string;
                                        accountId: string;
                                        episode: string;
                                        observedAt: string;
                                        membershipRestored: false;
                                    };
                                    removal: {
                                        state: "unavailable";
                                    };
                                };
                            } | {
                                state: "absent";
                                accountId: string;
                                account: {
                                    state: "available";
                                    accountId: string;
                                    displayName: string | null;
                                    handle: string | null;
                                    label: string;
                                    destination: string | null;
                                } | {
                                    state: "concealed";
                                    accountId: string;
                                    label: "Account";
                                    destination: null;
                                };
                            };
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
                            items: import("typebox").TArray<import("typebox").TObject<{
                                accountId: import("typebox").TString;
                                reason: import("typebox").TString;
                                actor: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                at: import("typebox").TString;
                                expiresAt: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                account: import("typebox").TUnion<[import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"available">;
                                    accountId: import("typebox").TString;
                                    displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    label: import("typebox").TString;
                                    destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                }>, import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"concealed">;
                                    accountId: import("typebox").TString;
                                    label: import("typebox").TLiteral<"Account">;
                                    destination: import("typebox").TNull;
                                }>]>;
                                moderator: import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"available">;
                                    accountId: import("typebox").TString;
                                    displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    label: import("typebox").TString;
                                    destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                }>, import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"concealed">;
                                    accountId: import("typebox").TString;
                                    label: import("typebox").TLiteral<"Account">;
                                    destination: import("typebox").TNull;
                                }>]>, import("typebox").TNull]>;
                                unban: import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"permitted">;
                                    realmId: import("typebox").TString;
                                    accountId: import("typebox").TString;
                                    episode: import("typebox").TString;
                                    observedAt: import("typebox").TString;
                                    membershipRestored: import("typebox").TLiteral<false>;
                                }>;
                                removal: import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"unavailable">;
                                }>;
                            }>>;
                            next: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                            context: import("typebox").TUnion<[import("typebox").TObject<{
                                state: import("typebox").TLiteral<"available">;
                                realmTitle: import("typebox").TString;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"concealed">;
                            }>]>;
                            viewer: import("typebox").TObject<{
                                accountId: import("typebox").TString;
                                clientId: import("typebox").TString;
                                requestedBy: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                authnEpoch: import("typebox").TInteger;
                                unban: import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"permitted">;
                                    operationId: import("typebox").TLiteral<"realm.unban">;
                                    action: import("typebox").TLiteral<"realm:ban">;
                                    resource: import("typebox").TObject<{
                                        route: import("typebox").TInteger;
                                        id: import("typebox").TString;
                                    }>;
                                    reauthorizes: import("typebox").TLiteral<true>;
                                }>;
                            }>;
                            selected: import("typebox").TUnion<[import("typebox").TObject<{
                                state: import("typebox").TLiteral<"not-requested">;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"current">;
                                ban: import("typebox").TObject<{
                                    accountId: import("typebox").TString;
                                    reason: import("typebox").TString;
                                    actor: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    at: import("typebox").TString;
                                    expiresAt: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    account: import("typebox").TUnion<[import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"available">;
                                        accountId: import("typebox").TString;
                                        displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        label: import("typebox").TString;
                                        destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    }>, import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"concealed">;
                                        accountId: import("typebox").TString;
                                        label: import("typebox").TLiteral<"Account">;
                                        destination: import("typebox").TNull;
                                    }>]>;
                                    moderator: import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"available">;
                                        accountId: import("typebox").TString;
                                        displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        label: import("typebox").TString;
                                        destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    }>, import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"concealed">;
                                        accountId: import("typebox").TString;
                                        label: import("typebox").TLiteral<"Account">;
                                        destination: import("typebox").TNull;
                                    }>]>, import("typebox").TNull]>;
                                    unban: import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"permitted">;
                                        realmId: import("typebox").TString;
                                        accountId: import("typebox").TString;
                                        episode: import("typebox").TString;
                                        observedAt: import("typebox").TString;
                                        membershipRestored: import("typebox").TLiteral<false>;
                                    }>;
                                    removal: import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"unavailable">;
                                    }>;
                                }>;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"absent">;
                                accountId: import("typebox").TString;
                                account: import("typebox").TUnion<[import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"available">;
                                    accountId: import("typebox").TString;
                                    displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    label: import("typebox").TString;
                                    destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                }>, import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"concealed">;
                                    accountId: import("typebox").TString;
                                    label: import("typebox").TLiteral<"Account">;
                                    destination: import("typebox").TNull;
                                }>]>;
                            }>]>;
                        }>;
                        output: () => import("typebox").TObject<{
                            items: import("typebox").TArray<import("typebox").TObject<{
                                accountId: import("typebox").TString;
                                reason: import("typebox").TString;
                                actor: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                at: import("typebox").TString;
                                expiresAt: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                account: import("typebox").TUnion<[import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"available">;
                                    accountId: import("typebox").TString;
                                    displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    label: import("typebox").TString;
                                    destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                }>, import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"concealed">;
                                    accountId: import("typebox").TString;
                                    label: import("typebox").TLiteral<"Account">;
                                    destination: import("typebox").TNull;
                                }>]>;
                                moderator: import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"available">;
                                    accountId: import("typebox").TString;
                                    displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    label: import("typebox").TString;
                                    destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                }>, import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"concealed">;
                                    accountId: import("typebox").TString;
                                    label: import("typebox").TLiteral<"Account">;
                                    destination: import("typebox").TNull;
                                }>]>, import("typebox").TNull]>;
                                unban: import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"permitted">;
                                    realmId: import("typebox").TString;
                                    accountId: import("typebox").TString;
                                    episode: import("typebox").TString;
                                    observedAt: import("typebox").TString;
                                    membershipRestored: import("typebox").TLiteral<false>;
                                }>;
                                removal: import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"unavailable">;
                                }>;
                            }>>;
                            next: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                            context: import("typebox").TUnion<[import("typebox").TObject<{
                                state: import("typebox").TLiteral<"available">;
                                realmTitle: import("typebox").TString;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"concealed">;
                            }>]>;
                            viewer: import("typebox").TObject<{
                                accountId: import("typebox").TString;
                                clientId: import("typebox").TString;
                                requestedBy: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                authnEpoch: import("typebox").TInteger;
                                unban: import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"permitted">;
                                    operationId: import("typebox").TLiteral<"realm.unban">;
                                    action: import("typebox").TLiteral<"realm:ban">;
                                    resource: import("typebox").TObject<{
                                        route: import("typebox").TInteger;
                                        id: import("typebox").TString;
                                    }>;
                                    reauthorizes: import("typebox").TLiteral<true>;
                                }>;
                            }>;
                            selected: import("typebox").TUnion<[import("typebox").TObject<{
                                state: import("typebox").TLiteral<"not-requested">;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"current">;
                                ban: import("typebox").TObject<{
                                    accountId: import("typebox").TString;
                                    reason: import("typebox").TString;
                                    actor: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    at: import("typebox").TString;
                                    expiresAt: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    account: import("typebox").TUnion<[import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"available">;
                                        accountId: import("typebox").TString;
                                        displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        label: import("typebox").TString;
                                        destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    }>, import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"concealed">;
                                        accountId: import("typebox").TString;
                                        label: import("typebox").TLiteral<"Account">;
                                        destination: import("typebox").TNull;
                                    }>]>;
                                    moderator: import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"available">;
                                        accountId: import("typebox").TString;
                                        displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        label: import("typebox").TString;
                                        destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    }>, import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"concealed">;
                                        accountId: import("typebox").TString;
                                        label: import("typebox").TLiteral<"Account">;
                                        destination: import("typebox").TNull;
                                    }>]>, import("typebox").TNull]>;
                                    unban: import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"permitted">;
                                        realmId: import("typebox").TString;
                                        accountId: import("typebox").TString;
                                        episode: import("typebox").TString;
                                        observedAt: import("typebox").TString;
                                        membershipRestored: import("typebox").TLiteral<false>;
                                    }>;
                                    removal: import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"unavailable">;
                                    }>;
                                }>;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"absent">;
                                accountId: import("typebox").TString;
                                account: import("typebox").TUnion<[import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"available">;
                                    accountId: import("typebox").TString;
                                    displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    label: import("typebox").TString;
                                    destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                }>, import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"concealed">;
                                    accountId: import("typebox").TString;
                                    label: import("typebox").TLiteral<"Account">;
                                    destination: import("typebox").TNull;
                                }>]>;
                            }>]>;
                        }>;
                    };
                };
            };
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
            'x-action': string;
            'x-resource-types': string[];
            security: {
                bearerAuth: never[];
            }[];
        };
    }, {}, "/v1/realms/:realmId/bans">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>, {}, ({ params: { realmId }, query, actor, admission, job }: {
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
            200: {
                items: {
                    accountId: string;
                    reason: string;
                    actor: string | null;
                    at: string;
                    expiresAt: string | null;
                    account: {
                        state: "available";
                        accountId: string;
                        displayName: string | null;
                        handle: string | null;
                        label: string;
                        destination: string | null;
                    } | {
                        state: "concealed";
                        accountId: string;
                        label: "Account";
                        destination: null;
                    };
                    moderator: {
                        state: "available";
                        accountId: string;
                        displayName: string | null;
                        handle: string | null;
                        label: string;
                        destination: string | null;
                    } | {
                        state: "concealed";
                        accountId: string;
                        label: "Account";
                        destination: null;
                    } | null;
                    unban: {
                        state: "permitted";
                        realmId: string;
                        accountId: string;
                        episode: string;
                        observedAt: string;
                        membershipRestored: false;
                    };
                    removal: {
                        state: "unavailable";
                    };
                }[];
                next: string | null;
                context: {
                    state: "available";
                    realmTitle: string;
                } | {
                    state: "concealed";
                };
                viewer: {
                    accountId: string;
                    clientId: string;
                    requestedBy: string | null;
                    authnEpoch: number;
                    unban: {
                        state: "permitted";
                        operationId: "realm.unban";
                        action: "realm:ban";
                        resource: {
                            route: number;
                            id: string;
                        };
                        reauthorizes: true;
                    };
                };
                selected: {
                    state: "not-requested";
                } | {
                    state: "current";
                    ban: {
                        accountId: string;
                        reason: string;
                        actor: string | null;
                        at: string;
                        expiresAt: string | null;
                        account: {
                            state: "available";
                            accountId: string;
                            displayName: string | null;
                            handle: string | null;
                            label: string;
                            destination: string | null;
                        } | {
                            state: "concealed";
                            accountId: string;
                            label: "Account";
                            destination: null;
                        };
                        moderator: {
                            state: "available";
                            accountId: string;
                            displayName: string | null;
                            handle: string | null;
                            label: string;
                            destination: string | null;
                        } | {
                            state: "concealed";
                            accountId: string;
                            label: "Account";
                            destination: null;
                        } | null;
                        unban: {
                            state: "permitted";
                            realmId: string;
                            accountId: string;
                            episode: string;
                            observedAt: string;
                            membershipRestored: false;
                        };
                        removal: {
                            state: "unavailable";
                        };
                    };
                } | {
                    state: "absent";
                    accountId: string;
                    account: {
                        state: "available";
                        accountId: string;
                        displayName: string | null;
                        handle: string | null;
                        label: string;
                        destination: string | null;
                    } | {
                        state: "concealed";
                        accountId: string;
                        label: "Account";
                        destination: null;
                    };
                };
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
            200: {
                items: {
                    accountId: string;
                    reason: string;
                    actor: string | null;
                    at: string;
                    expiresAt: string | null;
                    account: {
                        state: "available";
                        accountId: string;
                        displayName: string | null;
                        handle: string | null;
                        label: string;
                        destination: string | null;
                    } | {
                        state: "concealed";
                        accountId: string;
                        label: "Account";
                        destination: null;
                    };
                    moderator: {
                        state: "available";
                        accountId: string;
                        displayName: string | null;
                        handle: string | null;
                        label: string;
                        destination: string | null;
                    } | {
                        state: "concealed";
                        accountId: string;
                        label: "Account";
                        destination: null;
                    } | null;
                    unban: {
                        state: "permitted";
                        realmId: string;
                        accountId: string;
                        episode: string;
                        observedAt: string;
                        membershipRestored: false;
                    };
                    removal: {
                        state: "unavailable";
                    };
                }[];
                next: string | null;
                context: {
                    state: "available";
                    realmTitle: string;
                } | {
                    state: "concealed";
                };
                viewer: {
                    accountId: string;
                    clientId: string;
                    requestedBy: string | null;
                    authnEpoch: number;
                    unban: {
                        state: "permitted";
                        operationId: "realm.unban";
                        action: "realm:ban";
                        resource: {
                            route: number;
                            id: string;
                        };
                        reauthorizes: true;
                    };
                };
                selected: {
                    state: "not-requested";
                } | {
                    state: "current";
                    ban: {
                        accountId: string;
                        reason: string;
                        actor: string | null;
                        at: string;
                        expiresAt: string | null;
                        account: {
                            state: "available";
                            accountId: string;
                            displayName: string | null;
                            handle: string | null;
                            label: string;
                            destination: string | null;
                        } | {
                            state: "concealed";
                            accountId: string;
                            label: "Account";
                            destination: null;
                        };
                        moderator: {
                            state: "available";
                            accountId: string;
                            displayName: string | null;
                            handle: string | null;
                            label: string;
                            destination: string | null;
                        } | {
                            state: "concealed";
                            accountId: string;
                            label: "Account";
                            destination: null;
                        } | null;
                        unban: {
                            state: "permitted";
                            realmId: string;
                            accountId: string;
                            episode: string;
                            observedAt: string;
                            membershipRestored: false;
                        };
                        removal: {
                            state: "unavailable";
                        };
                    };
                } | {
                    state: "absent";
                    accountId: string;
                    account: {
                        state: "available";
                        accountId: string;
                        displayName: string | null;
                        handle: string | null;
                        label: string;
                        destination: string | null;
                    } | {
                        state: "concealed";
                        accountId: string;
                        label: "Account";
                        destination: null;
                    };
                };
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
            params: import("typebox").TObject<{
                realmId: import("typebox").TString;
            }>;
            query: import("typebox").TObject<{
                limit: import("typebox").TOptional<import("typebox").TInteger>;
                cursor: import("typebox").TOptional<import("typebox").TString>;
                selectedAccountId: import("typebox").TOptional<import("typebox").TString>;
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
                200: {
                    '~standard': {
                        version: 1;
                        vendor: string;
                        types: {
                            input: {
                                items: {
                                    accountId: string;
                                    reason: string;
                                    actor: string | null;
                                    at: string;
                                    expiresAt: string | null;
                                    account: {
                                        state: "available";
                                        accountId: string;
                                        displayName: string | null;
                                        handle: string | null;
                                        label: string;
                                        destination: string | null;
                                    } | {
                                        state: "concealed";
                                        accountId: string;
                                        label: "Account";
                                        destination: null;
                                    };
                                    moderator: {
                                        state: "available";
                                        accountId: string;
                                        displayName: string | null;
                                        handle: string | null;
                                        label: string;
                                        destination: string | null;
                                    } | {
                                        state: "concealed";
                                        accountId: string;
                                        label: "Account";
                                        destination: null;
                                    } | null;
                                    unban: {
                                        state: "permitted";
                                        realmId: string;
                                        accountId: string;
                                        episode: string;
                                        observedAt: string;
                                        membershipRestored: false;
                                    };
                                    removal: {
                                        state: "unavailable";
                                    };
                                }[];
                                next: string | null;
                                context: {
                                    state: "available";
                                    realmTitle: string;
                                } | {
                                    state: "concealed";
                                };
                                viewer: {
                                    accountId: string;
                                    clientId: string;
                                    requestedBy: string | null;
                                    authnEpoch: number;
                                    unban: {
                                        state: "permitted";
                                        operationId: "realm.unban";
                                        action: "realm:ban";
                                        resource: {
                                            route: number;
                                            id: string;
                                        };
                                        reauthorizes: true;
                                    };
                                };
                                selected: {
                                    state: "not-requested";
                                } | {
                                    state: "current";
                                    ban: {
                                        accountId: string;
                                        reason: string;
                                        actor: string | null;
                                        at: string;
                                        expiresAt: string | null;
                                        account: {
                                            state: "available";
                                            accountId: string;
                                            displayName: string | null;
                                            handle: string | null;
                                            label: string;
                                            destination: string | null;
                                        } | {
                                            state: "concealed";
                                            accountId: string;
                                            label: "Account";
                                            destination: null;
                                        };
                                        moderator: {
                                            state: "available";
                                            accountId: string;
                                            displayName: string | null;
                                            handle: string | null;
                                            label: string;
                                            destination: string | null;
                                        } | {
                                            state: "concealed";
                                            accountId: string;
                                            label: "Account";
                                            destination: null;
                                        } | null;
                                        unban: {
                                            state: "permitted";
                                            realmId: string;
                                            accountId: string;
                                            episode: string;
                                            observedAt: string;
                                            membershipRestored: false;
                                        };
                                        removal: {
                                            state: "unavailable";
                                        };
                                    };
                                } | {
                                    state: "absent";
                                    accountId: string;
                                    account: {
                                        state: "available";
                                        accountId: string;
                                        displayName: string | null;
                                        handle: string | null;
                                        label: string;
                                        destination: string | null;
                                    } | {
                                        state: "concealed";
                                        accountId: string;
                                        label: "Account";
                                        destination: null;
                                    };
                                };
                            };
                            output: {
                                items: {
                                    accountId: string;
                                    reason: string;
                                    actor: string | null;
                                    at: string;
                                    expiresAt: string | null;
                                    account: {
                                        state: "available";
                                        accountId: string;
                                        displayName: string | null;
                                        handle: string | null;
                                        label: string;
                                        destination: string | null;
                                    } | {
                                        state: "concealed";
                                        accountId: string;
                                        label: "Account";
                                        destination: null;
                                    };
                                    moderator: {
                                        state: "available";
                                        accountId: string;
                                        displayName: string | null;
                                        handle: string | null;
                                        label: string;
                                        destination: string | null;
                                    } | {
                                        state: "concealed";
                                        accountId: string;
                                        label: "Account";
                                        destination: null;
                                    } | null;
                                    unban: {
                                        state: "permitted";
                                        realmId: string;
                                        accountId: string;
                                        episode: string;
                                        observedAt: string;
                                        membershipRestored: false;
                                    };
                                    removal: {
                                        state: "unavailable";
                                    };
                                }[];
                                next: string | null;
                                context: {
                                    state: "available";
                                    realmTitle: string;
                                } | {
                                    state: "concealed";
                                };
                                viewer: {
                                    accountId: string;
                                    clientId: string;
                                    requestedBy: string | null;
                                    authnEpoch: number;
                                    unban: {
                                        state: "permitted";
                                        operationId: "realm.unban";
                                        action: "realm:ban";
                                        resource: {
                                            route: number;
                                            id: string;
                                        };
                                        reauthorizes: true;
                                    };
                                };
                                selected: {
                                    state: "not-requested";
                                } | {
                                    state: "current";
                                    ban: {
                                        accountId: string;
                                        reason: string;
                                        actor: string | null;
                                        at: string;
                                        expiresAt: string | null;
                                        account: {
                                            state: "available";
                                            accountId: string;
                                            displayName: string | null;
                                            handle: string | null;
                                            label: string;
                                            destination: string | null;
                                        } | {
                                            state: "concealed";
                                            accountId: string;
                                            label: "Account";
                                            destination: null;
                                        };
                                        moderator: {
                                            state: "available";
                                            accountId: string;
                                            displayName: string | null;
                                            handle: string | null;
                                            label: string;
                                            destination: string | null;
                                        } | {
                                            state: "concealed";
                                            accountId: string;
                                            label: "Account";
                                            destination: null;
                                        } | null;
                                        unban: {
                                            state: "permitted";
                                            realmId: string;
                                            accountId: string;
                                            episode: string;
                                            observedAt: string;
                                            membershipRestored: false;
                                        };
                                        removal: {
                                            state: "unavailable";
                                        };
                                    };
                                } | {
                                    state: "absent";
                                    accountId: string;
                                    account: {
                                        state: "available";
                                        accountId: string;
                                        displayName: string | null;
                                        handle: string | null;
                                        label: string;
                                        destination: string | null;
                                    } | {
                                        state: "concealed";
                                        accountId: string;
                                        label: "Account";
                                        destination: null;
                                    };
                                };
                            };
                        } | undefined;
                        validate(value: unknown): {
                            value: {
                                items: {
                                    accountId: string;
                                    reason: string;
                                    actor: string | null;
                                    at: string;
                                    expiresAt: string | null;
                                    account: {
                                        state: "available";
                                        accountId: string;
                                        displayName: string | null;
                                        handle: string | null;
                                        label: string;
                                        destination: string | null;
                                    } | {
                                        state: "concealed";
                                        accountId: string;
                                        label: "Account";
                                        destination: null;
                                    };
                                    moderator: {
                                        state: "available";
                                        accountId: string;
                                        displayName: string | null;
                                        handle: string | null;
                                        label: string;
                                        destination: string | null;
                                    } | {
                                        state: "concealed";
                                        accountId: string;
                                        label: "Account";
                                        destination: null;
                                    } | null;
                                    unban: {
                                        state: "permitted";
                                        realmId: string;
                                        accountId: string;
                                        episode: string;
                                        observedAt: string;
                                        membershipRestored: false;
                                    };
                                    removal: {
                                        state: "unavailable";
                                    };
                                }[];
                                next: string | null;
                                context: {
                                    state: "available";
                                    realmTitle: string;
                                } | {
                                    state: "concealed";
                                };
                                viewer: {
                                    accountId: string;
                                    clientId: string;
                                    requestedBy: string | null;
                                    authnEpoch: number;
                                    unban: {
                                        state: "permitted";
                                        operationId: "realm.unban";
                                        action: "realm:ban";
                                        resource: {
                                            route: number;
                                            id: string;
                                        };
                                        reauthorizes: true;
                                    };
                                };
                                selected: {
                                    state: "not-requested";
                                } | {
                                    state: "current";
                                    ban: {
                                        accountId: string;
                                        reason: string;
                                        actor: string | null;
                                        at: string;
                                        expiresAt: string | null;
                                        account: {
                                            state: "available";
                                            accountId: string;
                                            displayName: string | null;
                                            handle: string | null;
                                            label: string;
                                            destination: string | null;
                                        } | {
                                            state: "concealed";
                                            accountId: string;
                                            label: "Account";
                                            destination: null;
                                        };
                                        moderator: {
                                            state: "available";
                                            accountId: string;
                                            displayName: string | null;
                                            handle: string | null;
                                            label: string;
                                            destination: string | null;
                                        } | {
                                            state: "concealed";
                                            accountId: string;
                                            label: "Account";
                                            destination: null;
                                        } | null;
                                        unban: {
                                            state: "permitted";
                                            realmId: string;
                                            accountId: string;
                                            episode: string;
                                            observedAt: string;
                                            membershipRestored: false;
                                        };
                                        removal: {
                                            state: "unavailable";
                                        };
                                    };
                                } | {
                                    state: "absent";
                                    accountId: string;
                                    account: {
                                        state: "available";
                                        accountId: string;
                                        displayName: string | null;
                                        handle: string | null;
                                        label: string;
                                        destination: string | null;
                                    } | {
                                        state: "concealed";
                                        accountId: string;
                                        label: "Account";
                                        destination: null;
                                    };
                                };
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
                                items: import("typebox").TArray<import("typebox").TObject<{
                                    accountId: import("typebox").TString;
                                    reason: import("typebox").TString;
                                    actor: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    at: import("typebox").TString;
                                    expiresAt: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    account: import("typebox").TUnion<[import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"available">;
                                        accountId: import("typebox").TString;
                                        displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        label: import("typebox").TString;
                                        destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    }>, import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"concealed">;
                                        accountId: import("typebox").TString;
                                        label: import("typebox").TLiteral<"Account">;
                                        destination: import("typebox").TNull;
                                    }>]>;
                                    moderator: import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"available">;
                                        accountId: import("typebox").TString;
                                        displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        label: import("typebox").TString;
                                        destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    }>, import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"concealed">;
                                        accountId: import("typebox").TString;
                                        label: import("typebox").TLiteral<"Account">;
                                        destination: import("typebox").TNull;
                                    }>]>, import("typebox").TNull]>;
                                    unban: import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"permitted">;
                                        realmId: import("typebox").TString;
                                        accountId: import("typebox").TString;
                                        episode: import("typebox").TString;
                                        observedAt: import("typebox").TString;
                                        membershipRestored: import("typebox").TLiteral<false>;
                                    }>;
                                    removal: import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"unavailable">;
                                    }>;
                                }>>;
                                next: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                context: import("typebox").TUnion<[import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"available">;
                                    realmTitle: import("typebox").TString;
                                }>, import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"concealed">;
                                }>]>;
                                viewer: import("typebox").TObject<{
                                    accountId: import("typebox").TString;
                                    clientId: import("typebox").TString;
                                    requestedBy: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    authnEpoch: import("typebox").TInteger;
                                    unban: import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"permitted">;
                                        operationId: import("typebox").TLiteral<"realm.unban">;
                                        action: import("typebox").TLiteral<"realm:ban">;
                                        resource: import("typebox").TObject<{
                                            route: import("typebox").TInteger;
                                            id: import("typebox").TString;
                                        }>;
                                        reauthorizes: import("typebox").TLiteral<true>;
                                    }>;
                                }>;
                                selected: import("typebox").TUnion<[import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"not-requested">;
                                }>, import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"current">;
                                    ban: import("typebox").TObject<{
                                        accountId: import("typebox").TString;
                                        reason: import("typebox").TString;
                                        actor: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        at: import("typebox").TString;
                                        expiresAt: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        account: import("typebox").TUnion<[import("typebox").TObject<{
                                            state: import("typebox").TLiteral<"available">;
                                            accountId: import("typebox").TString;
                                            displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                            handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                            label: import("typebox").TString;
                                            destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        }>, import("typebox").TObject<{
                                            state: import("typebox").TLiteral<"concealed">;
                                            accountId: import("typebox").TString;
                                            label: import("typebox").TLiteral<"Account">;
                                            destination: import("typebox").TNull;
                                        }>]>;
                                        moderator: import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TObject<{
                                            state: import("typebox").TLiteral<"available">;
                                            accountId: import("typebox").TString;
                                            displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                            handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                            label: import("typebox").TString;
                                            destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        }>, import("typebox").TObject<{
                                            state: import("typebox").TLiteral<"concealed">;
                                            accountId: import("typebox").TString;
                                            label: import("typebox").TLiteral<"Account">;
                                            destination: import("typebox").TNull;
                                        }>]>, import("typebox").TNull]>;
                                        unban: import("typebox").TObject<{
                                            state: import("typebox").TLiteral<"permitted">;
                                            realmId: import("typebox").TString;
                                            accountId: import("typebox").TString;
                                            episode: import("typebox").TString;
                                            observedAt: import("typebox").TString;
                                            membershipRestored: import("typebox").TLiteral<false>;
                                        }>;
                                        removal: import("typebox").TObject<{
                                            state: import("typebox").TLiteral<"unavailable">;
                                        }>;
                                    }>;
                                }>, import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"absent">;
                                    accountId: import("typebox").TString;
                                    account: import("typebox").TUnion<[import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"available">;
                                        accountId: import("typebox").TString;
                                        displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        label: import("typebox").TString;
                                        destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    }>, import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"concealed">;
                                        accountId: import("typebox").TString;
                                        label: import("typebox").TLiteral<"Account">;
                                        destination: import("typebox").TNull;
                                    }>]>;
                                }>]>;
                            }>;
                            output: () => import("typebox").TObject<{
                                items: import("typebox").TArray<import("typebox").TObject<{
                                    accountId: import("typebox").TString;
                                    reason: import("typebox").TString;
                                    actor: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    at: import("typebox").TString;
                                    expiresAt: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    account: import("typebox").TUnion<[import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"available">;
                                        accountId: import("typebox").TString;
                                        displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        label: import("typebox").TString;
                                        destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    }>, import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"concealed">;
                                        accountId: import("typebox").TString;
                                        label: import("typebox").TLiteral<"Account">;
                                        destination: import("typebox").TNull;
                                    }>]>;
                                    moderator: import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"available">;
                                        accountId: import("typebox").TString;
                                        displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        label: import("typebox").TString;
                                        destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    }>, import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"concealed">;
                                        accountId: import("typebox").TString;
                                        label: import("typebox").TLiteral<"Account">;
                                        destination: import("typebox").TNull;
                                    }>]>, import("typebox").TNull]>;
                                    unban: import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"permitted">;
                                        realmId: import("typebox").TString;
                                        accountId: import("typebox").TString;
                                        episode: import("typebox").TString;
                                        observedAt: import("typebox").TString;
                                        membershipRestored: import("typebox").TLiteral<false>;
                                    }>;
                                    removal: import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"unavailable">;
                                    }>;
                                }>>;
                                next: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                context: import("typebox").TUnion<[import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"available">;
                                    realmTitle: import("typebox").TString;
                                }>, import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"concealed">;
                                }>]>;
                                viewer: import("typebox").TObject<{
                                    accountId: import("typebox").TString;
                                    clientId: import("typebox").TString;
                                    requestedBy: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    authnEpoch: import("typebox").TInteger;
                                    unban: import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"permitted">;
                                        operationId: import("typebox").TLiteral<"realm.unban">;
                                        action: import("typebox").TLiteral<"realm:ban">;
                                        resource: import("typebox").TObject<{
                                            route: import("typebox").TInteger;
                                            id: import("typebox").TString;
                                        }>;
                                        reauthorizes: import("typebox").TLiteral<true>;
                                    }>;
                                }>;
                                selected: import("typebox").TUnion<[import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"not-requested">;
                                }>, import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"current">;
                                    ban: import("typebox").TObject<{
                                        accountId: import("typebox").TString;
                                        reason: import("typebox").TString;
                                        actor: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        at: import("typebox").TString;
                                        expiresAt: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        account: import("typebox").TUnion<[import("typebox").TObject<{
                                            state: import("typebox").TLiteral<"available">;
                                            accountId: import("typebox").TString;
                                            displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                            handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                            label: import("typebox").TString;
                                            destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        }>, import("typebox").TObject<{
                                            state: import("typebox").TLiteral<"concealed">;
                                            accountId: import("typebox").TString;
                                            label: import("typebox").TLiteral<"Account">;
                                            destination: import("typebox").TNull;
                                        }>]>;
                                        moderator: import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TObject<{
                                            state: import("typebox").TLiteral<"available">;
                                            accountId: import("typebox").TString;
                                            displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                            handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                            label: import("typebox").TString;
                                            destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        }>, import("typebox").TObject<{
                                            state: import("typebox").TLiteral<"concealed">;
                                            accountId: import("typebox").TString;
                                            label: import("typebox").TLiteral<"Account">;
                                            destination: import("typebox").TNull;
                                        }>]>, import("typebox").TNull]>;
                                        unban: import("typebox").TObject<{
                                            state: import("typebox").TLiteral<"permitted">;
                                            realmId: import("typebox").TString;
                                            accountId: import("typebox").TString;
                                            episode: import("typebox").TString;
                                            observedAt: import("typebox").TString;
                                            membershipRestored: import("typebox").TLiteral<false>;
                                        }>;
                                        removal: import("typebox").TObject<{
                                            state: import("typebox").TLiteral<"unavailable">;
                                        }>;
                                    }>;
                                }>, import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"absent">;
                                    accountId: import("typebox").TString;
                                    account: import("typebox").TUnion<[import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"available">;
                                        accountId: import("typebox").TString;
                                        displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        label: import("typebox").TString;
                                        destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    }>, import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"concealed">;
                                        accountId: import("typebox").TString;
                                        label: import("typebox").TLiteral<"Account">;
                                        destination: import("typebox").TNull;
                                    }>]>;
                                }>]>;
                            }>;
                        };
                    };
                };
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
                'x-action': string;
                'x-resource-types': string[];
                security: {
                    bearerAuth: never[];
                }[];
            };
        }, {}, "/v1/realms/:realmId/bans">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>>, NoInfer<import("elysia").DefaultSingleton & {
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
            limit?: number;
            cursor?: string;
            selectedAccountId?: string;
        };
        params: {
            realmId: string;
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
        items: {
            accountId: string;
            reason: string;
            actor: string | null;
            at: string;
            expiresAt: string | null;
            account: {
                state: "available";
                accountId: string;
                displayName: string | null;
                handle: string | null;
                label: string;
                destination: string | null;
            } | {
                state: "concealed";
                accountId: string;
                label: "Account";
                destination: null;
            };
            moderator: {
                state: "available";
                accountId: string;
                displayName: string | null;
                handle: string | null;
                label: string;
                destination: string | null;
            } | {
                state: "concealed";
                accountId: string;
                label: "Account";
                destination: null;
            } | null;
            unban: {
                state: "permitted";
                realmId: string;
                accountId: string;
                episode: string;
                observedAt: string;
                membershipRestored: false;
            };
            removal: {
                state: "unavailable";
            };
        }[];
        next: string | null;
        context: {
            state: "available";
            realmTitle: string;
        } | {
            state: "concealed";
        };
        viewer: {
            accountId: string;
            clientId: string;
            requestedBy: string | null;
            authnEpoch: number;
            unban: {
                state: "permitted";
                operationId: "realm.unban";
                action: "realm:ban";
                resource: {
                    route: number;
                    id: string;
                };
                reauthorizes: true;
            };
        };
        selected: {
            state: "not-requested";
        } | {
            state: "current";
            ban: {
                accountId: string;
                reason: string;
                actor: string | null;
                at: string;
                expiresAt: string | null;
                account: {
                    state: "available";
                    accountId: string;
                    displayName: string | null;
                    handle: string | null;
                    label: string;
                    destination: string | null;
                } | {
                    state: "concealed";
                    accountId: string;
                    label: "Account";
                    destination: null;
                };
                moderator: {
                    state: "available";
                    accountId: string;
                    displayName: string | null;
                    handle: string | null;
                    label: string;
                    destination: string | null;
                } | {
                    state: "concealed";
                    accountId: string;
                    label: "Account";
                    destination: null;
                } | null;
                unban: {
                    state: "permitted";
                    realmId: string;
                    accountId: string;
                    episode: string;
                    observedAt: string;
                    membershipRestored: false;
                };
                removal: {
                    state: "unavailable";
                };
            };
        } | {
            state: "absent";
            accountId: string;
            account: {
                state: "available";
                accountId: string;
                displayName: string | null;
                handle: string | null;
                label: string;
                destination: string | null;
            } | {
                state: "concealed";
                accountId: string;
                label: "Account";
                destination: null;
            };
        };
    }>, {
        params: import("typebox").TObject<{
            realmId: import("typebox").TString;
        }>;
        query: import("typebox").TObject<{
            limit: import("typebox").TOptional<import("typebox").TInteger>;
            cursor: import("typebox").TOptional<import("typebox").TString>;
            selectedAccountId: import("typebox").TOptional<import("typebox").TString>;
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
            200: {
                '~standard': {
                    version: 1;
                    vendor: string;
                    types: {
                        input: {
                            items: {
                                accountId: string;
                                reason: string;
                                actor: string | null;
                                at: string;
                                expiresAt: string | null;
                                account: {
                                    state: "available";
                                    accountId: string;
                                    displayName: string | null;
                                    handle: string | null;
                                    label: string;
                                    destination: string | null;
                                } | {
                                    state: "concealed";
                                    accountId: string;
                                    label: "Account";
                                    destination: null;
                                };
                                moderator: {
                                    state: "available";
                                    accountId: string;
                                    displayName: string | null;
                                    handle: string | null;
                                    label: string;
                                    destination: string | null;
                                } | {
                                    state: "concealed";
                                    accountId: string;
                                    label: "Account";
                                    destination: null;
                                } | null;
                                unban: {
                                    state: "permitted";
                                    realmId: string;
                                    accountId: string;
                                    episode: string;
                                    observedAt: string;
                                    membershipRestored: false;
                                };
                                removal: {
                                    state: "unavailable";
                                };
                            }[];
                            next: string | null;
                            context: {
                                state: "available";
                                realmTitle: string;
                            } | {
                                state: "concealed";
                            };
                            viewer: {
                                accountId: string;
                                clientId: string;
                                requestedBy: string | null;
                                authnEpoch: number;
                                unban: {
                                    state: "permitted";
                                    operationId: "realm.unban";
                                    action: "realm:ban";
                                    resource: {
                                        route: number;
                                        id: string;
                                    };
                                    reauthorizes: true;
                                };
                            };
                            selected: {
                                state: "not-requested";
                            } | {
                                state: "current";
                                ban: {
                                    accountId: string;
                                    reason: string;
                                    actor: string | null;
                                    at: string;
                                    expiresAt: string | null;
                                    account: {
                                        state: "available";
                                        accountId: string;
                                        displayName: string | null;
                                        handle: string | null;
                                        label: string;
                                        destination: string | null;
                                    } | {
                                        state: "concealed";
                                        accountId: string;
                                        label: "Account";
                                        destination: null;
                                    };
                                    moderator: {
                                        state: "available";
                                        accountId: string;
                                        displayName: string | null;
                                        handle: string | null;
                                        label: string;
                                        destination: string | null;
                                    } | {
                                        state: "concealed";
                                        accountId: string;
                                        label: "Account";
                                        destination: null;
                                    } | null;
                                    unban: {
                                        state: "permitted";
                                        realmId: string;
                                        accountId: string;
                                        episode: string;
                                        observedAt: string;
                                        membershipRestored: false;
                                    };
                                    removal: {
                                        state: "unavailable";
                                    };
                                };
                            } | {
                                state: "absent";
                                accountId: string;
                                account: {
                                    state: "available";
                                    accountId: string;
                                    displayName: string | null;
                                    handle: string | null;
                                    label: string;
                                    destination: string | null;
                                } | {
                                    state: "concealed";
                                    accountId: string;
                                    label: "Account";
                                    destination: null;
                                };
                            };
                        };
                        output: {
                            items: {
                                accountId: string;
                                reason: string;
                                actor: string | null;
                                at: string;
                                expiresAt: string | null;
                                account: {
                                    state: "available";
                                    accountId: string;
                                    displayName: string | null;
                                    handle: string | null;
                                    label: string;
                                    destination: string | null;
                                } | {
                                    state: "concealed";
                                    accountId: string;
                                    label: "Account";
                                    destination: null;
                                };
                                moderator: {
                                    state: "available";
                                    accountId: string;
                                    displayName: string | null;
                                    handle: string | null;
                                    label: string;
                                    destination: string | null;
                                } | {
                                    state: "concealed";
                                    accountId: string;
                                    label: "Account";
                                    destination: null;
                                } | null;
                                unban: {
                                    state: "permitted";
                                    realmId: string;
                                    accountId: string;
                                    episode: string;
                                    observedAt: string;
                                    membershipRestored: false;
                                };
                                removal: {
                                    state: "unavailable";
                                };
                            }[];
                            next: string | null;
                            context: {
                                state: "available";
                                realmTitle: string;
                            } | {
                                state: "concealed";
                            };
                            viewer: {
                                accountId: string;
                                clientId: string;
                                requestedBy: string | null;
                                authnEpoch: number;
                                unban: {
                                    state: "permitted";
                                    operationId: "realm.unban";
                                    action: "realm:ban";
                                    resource: {
                                        route: number;
                                        id: string;
                                    };
                                    reauthorizes: true;
                                };
                            };
                            selected: {
                                state: "not-requested";
                            } | {
                                state: "current";
                                ban: {
                                    accountId: string;
                                    reason: string;
                                    actor: string | null;
                                    at: string;
                                    expiresAt: string | null;
                                    account: {
                                        state: "available";
                                        accountId: string;
                                        displayName: string | null;
                                        handle: string | null;
                                        label: string;
                                        destination: string | null;
                                    } | {
                                        state: "concealed";
                                        accountId: string;
                                        label: "Account";
                                        destination: null;
                                    };
                                    moderator: {
                                        state: "available";
                                        accountId: string;
                                        displayName: string | null;
                                        handle: string | null;
                                        label: string;
                                        destination: string | null;
                                    } | {
                                        state: "concealed";
                                        accountId: string;
                                        label: "Account";
                                        destination: null;
                                    } | null;
                                    unban: {
                                        state: "permitted";
                                        realmId: string;
                                        accountId: string;
                                        episode: string;
                                        observedAt: string;
                                        membershipRestored: false;
                                    };
                                    removal: {
                                        state: "unavailable";
                                    };
                                };
                            } | {
                                state: "absent";
                                accountId: string;
                                account: {
                                    state: "available";
                                    accountId: string;
                                    displayName: string | null;
                                    handle: string | null;
                                    label: string;
                                    destination: string | null;
                                } | {
                                    state: "concealed";
                                    accountId: string;
                                    label: "Account";
                                    destination: null;
                                };
                            };
                        };
                    } | undefined;
                    validate(value: unknown): {
                        value: {
                            items: {
                                accountId: string;
                                reason: string;
                                actor: string | null;
                                at: string;
                                expiresAt: string | null;
                                account: {
                                    state: "available";
                                    accountId: string;
                                    displayName: string | null;
                                    handle: string | null;
                                    label: string;
                                    destination: string | null;
                                } | {
                                    state: "concealed";
                                    accountId: string;
                                    label: "Account";
                                    destination: null;
                                };
                                moderator: {
                                    state: "available";
                                    accountId: string;
                                    displayName: string | null;
                                    handle: string | null;
                                    label: string;
                                    destination: string | null;
                                } | {
                                    state: "concealed";
                                    accountId: string;
                                    label: "Account";
                                    destination: null;
                                } | null;
                                unban: {
                                    state: "permitted";
                                    realmId: string;
                                    accountId: string;
                                    episode: string;
                                    observedAt: string;
                                    membershipRestored: false;
                                };
                                removal: {
                                    state: "unavailable";
                                };
                            }[];
                            next: string | null;
                            context: {
                                state: "available";
                                realmTitle: string;
                            } | {
                                state: "concealed";
                            };
                            viewer: {
                                accountId: string;
                                clientId: string;
                                requestedBy: string | null;
                                authnEpoch: number;
                                unban: {
                                    state: "permitted";
                                    operationId: "realm.unban";
                                    action: "realm:ban";
                                    resource: {
                                        route: number;
                                        id: string;
                                    };
                                    reauthorizes: true;
                                };
                            };
                            selected: {
                                state: "not-requested";
                            } | {
                                state: "current";
                                ban: {
                                    accountId: string;
                                    reason: string;
                                    actor: string | null;
                                    at: string;
                                    expiresAt: string | null;
                                    account: {
                                        state: "available";
                                        accountId: string;
                                        displayName: string | null;
                                        handle: string | null;
                                        label: string;
                                        destination: string | null;
                                    } | {
                                        state: "concealed";
                                        accountId: string;
                                        label: "Account";
                                        destination: null;
                                    };
                                    moderator: {
                                        state: "available";
                                        accountId: string;
                                        displayName: string | null;
                                        handle: string | null;
                                        label: string;
                                        destination: string | null;
                                    } | {
                                        state: "concealed";
                                        accountId: string;
                                        label: "Account";
                                        destination: null;
                                    } | null;
                                    unban: {
                                        state: "permitted";
                                        realmId: string;
                                        accountId: string;
                                        episode: string;
                                        observedAt: string;
                                        membershipRestored: false;
                                    };
                                    removal: {
                                        state: "unavailable";
                                    };
                                };
                            } | {
                                state: "absent";
                                accountId: string;
                                account: {
                                    state: "available";
                                    accountId: string;
                                    displayName: string | null;
                                    handle: string | null;
                                    label: string;
                                    destination: string | null;
                                } | {
                                    state: "concealed";
                                    accountId: string;
                                    label: "Account";
                                    destination: null;
                                };
                            };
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
                            items: import("typebox").TArray<import("typebox").TObject<{
                                accountId: import("typebox").TString;
                                reason: import("typebox").TString;
                                actor: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                at: import("typebox").TString;
                                expiresAt: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                account: import("typebox").TUnion<[import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"available">;
                                    accountId: import("typebox").TString;
                                    displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    label: import("typebox").TString;
                                    destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                }>, import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"concealed">;
                                    accountId: import("typebox").TString;
                                    label: import("typebox").TLiteral<"Account">;
                                    destination: import("typebox").TNull;
                                }>]>;
                                moderator: import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"available">;
                                    accountId: import("typebox").TString;
                                    displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    label: import("typebox").TString;
                                    destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                }>, import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"concealed">;
                                    accountId: import("typebox").TString;
                                    label: import("typebox").TLiteral<"Account">;
                                    destination: import("typebox").TNull;
                                }>]>, import("typebox").TNull]>;
                                unban: import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"permitted">;
                                    realmId: import("typebox").TString;
                                    accountId: import("typebox").TString;
                                    episode: import("typebox").TString;
                                    observedAt: import("typebox").TString;
                                    membershipRestored: import("typebox").TLiteral<false>;
                                }>;
                                removal: import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"unavailable">;
                                }>;
                            }>>;
                            next: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                            context: import("typebox").TUnion<[import("typebox").TObject<{
                                state: import("typebox").TLiteral<"available">;
                                realmTitle: import("typebox").TString;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"concealed">;
                            }>]>;
                            viewer: import("typebox").TObject<{
                                accountId: import("typebox").TString;
                                clientId: import("typebox").TString;
                                requestedBy: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                authnEpoch: import("typebox").TInteger;
                                unban: import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"permitted">;
                                    operationId: import("typebox").TLiteral<"realm.unban">;
                                    action: import("typebox").TLiteral<"realm:ban">;
                                    resource: import("typebox").TObject<{
                                        route: import("typebox").TInteger;
                                        id: import("typebox").TString;
                                    }>;
                                    reauthorizes: import("typebox").TLiteral<true>;
                                }>;
                            }>;
                            selected: import("typebox").TUnion<[import("typebox").TObject<{
                                state: import("typebox").TLiteral<"not-requested">;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"current">;
                                ban: import("typebox").TObject<{
                                    accountId: import("typebox").TString;
                                    reason: import("typebox").TString;
                                    actor: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    at: import("typebox").TString;
                                    expiresAt: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    account: import("typebox").TUnion<[import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"available">;
                                        accountId: import("typebox").TString;
                                        displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        label: import("typebox").TString;
                                        destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    }>, import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"concealed">;
                                        accountId: import("typebox").TString;
                                        label: import("typebox").TLiteral<"Account">;
                                        destination: import("typebox").TNull;
                                    }>]>;
                                    moderator: import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"available">;
                                        accountId: import("typebox").TString;
                                        displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        label: import("typebox").TString;
                                        destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    }>, import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"concealed">;
                                        accountId: import("typebox").TString;
                                        label: import("typebox").TLiteral<"Account">;
                                        destination: import("typebox").TNull;
                                    }>]>, import("typebox").TNull]>;
                                    unban: import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"permitted">;
                                        realmId: import("typebox").TString;
                                        accountId: import("typebox").TString;
                                        episode: import("typebox").TString;
                                        observedAt: import("typebox").TString;
                                        membershipRestored: import("typebox").TLiteral<false>;
                                    }>;
                                    removal: import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"unavailable">;
                                    }>;
                                }>;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"absent">;
                                accountId: import("typebox").TString;
                                account: import("typebox").TUnion<[import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"available">;
                                    accountId: import("typebox").TString;
                                    displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    label: import("typebox").TString;
                                    destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                }>, import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"concealed">;
                                    accountId: import("typebox").TString;
                                    label: import("typebox").TLiteral<"Account">;
                                    destination: import("typebox").TNull;
                                }>]>;
                            }>]>;
                        }>;
                        output: () => import("typebox").TObject<{
                            items: import("typebox").TArray<import("typebox").TObject<{
                                accountId: import("typebox").TString;
                                reason: import("typebox").TString;
                                actor: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                at: import("typebox").TString;
                                expiresAt: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                account: import("typebox").TUnion<[import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"available">;
                                    accountId: import("typebox").TString;
                                    displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    label: import("typebox").TString;
                                    destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                }>, import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"concealed">;
                                    accountId: import("typebox").TString;
                                    label: import("typebox").TLiteral<"Account">;
                                    destination: import("typebox").TNull;
                                }>]>;
                                moderator: import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"available">;
                                    accountId: import("typebox").TString;
                                    displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    label: import("typebox").TString;
                                    destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                }>, import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"concealed">;
                                    accountId: import("typebox").TString;
                                    label: import("typebox").TLiteral<"Account">;
                                    destination: import("typebox").TNull;
                                }>]>, import("typebox").TNull]>;
                                unban: import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"permitted">;
                                    realmId: import("typebox").TString;
                                    accountId: import("typebox").TString;
                                    episode: import("typebox").TString;
                                    observedAt: import("typebox").TString;
                                    membershipRestored: import("typebox").TLiteral<false>;
                                }>;
                                removal: import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"unavailable">;
                                }>;
                            }>>;
                            next: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                            context: import("typebox").TUnion<[import("typebox").TObject<{
                                state: import("typebox").TLiteral<"available">;
                                realmTitle: import("typebox").TString;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"concealed">;
                            }>]>;
                            viewer: import("typebox").TObject<{
                                accountId: import("typebox").TString;
                                clientId: import("typebox").TString;
                                requestedBy: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                authnEpoch: import("typebox").TInteger;
                                unban: import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"permitted">;
                                    operationId: import("typebox").TLiteral<"realm.unban">;
                                    action: import("typebox").TLiteral<"realm:ban">;
                                    resource: import("typebox").TObject<{
                                        route: import("typebox").TInteger;
                                        id: import("typebox").TString;
                                    }>;
                                    reauthorizes: import("typebox").TLiteral<true>;
                                }>;
                            }>;
                            selected: import("typebox").TUnion<[import("typebox").TObject<{
                                state: import("typebox").TLiteral<"not-requested">;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"current">;
                                ban: import("typebox").TObject<{
                                    accountId: import("typebox").TString;
                                    reason: import("typebox").TString;
                                    actor: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    at: import("typebox").TString;
                                    expiresAt: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    account: import("typebox").TUnion<[import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"available">;
                                        accountId: import("typebox").TString;
                                        displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        label: import("typebox").TString;
                                        destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    }>, import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"concealed">;
                                        accountId: import("typebox").TString;
                                        label: import("typebox").TLiteral<"Account">;
                                        destination: import("typebox").TNull;
                                    }>]>;
                                    moderator: import("typebox").TUnion<[import("typebox").TUnion<[import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"available">;
                                        accountId: import("typebox").TString;
                                        displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                        label: import("typebox").TString;
                                        destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    }>, import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"concealed">;
                                        accountId: import("typebox").TString;
                                        label: import("typebox").TLiteral<"Account">;
                                        destination: import("typebox").TNull;
                                    }>]>, import("typebox").TNull]>;
                                    unban: import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"permitted">;
                                        realmId: import("typebox").TString;
                                        accountId: import("typebox").TString;
                                        episode: import("typebox").TString;
                                        observedAt: import("typebox").TString;
                                        membershipRestored: import("typebox").TLiteral<false>;
                                    }>;
                                    removal: import("typebox").TObject<{
                                        state: import("typebox").TLiteral<"unavailable">;
                                    }>;
                                }>;
                            }>, import("typebox").TObject<{
                                state: import("typebox").TLiteral<"absent">;
                                accountId: import("typebox").TString;
                                account: import("typebox").TUnion<[import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"available">;
                                    accountId: import("typebox").TString;
                                    displayName: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    handle: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                    label: import("typebox").TString;
                                    destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
                                }>, import("typebox").TObject<{
                                    state: import("typebox").TLiteral<"concealed">;
                                    accountId: import("typebox").TString;
                                    label: import("typebox").TLiteral<"Account">;
                                    destination: import("typebox").TNull;
                                }>]>;
                            }>]>;
                        }>;
                    };
                };
            };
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
            'x-action': string;
            'x-resource-types': string[];
            security: {
                bearerAuth: never[];
            }[];
        };
    }>;
}>;
export type CommunityHttpDeclaration = ReturnType<typeof createCommunityHttpDeclaration>;
