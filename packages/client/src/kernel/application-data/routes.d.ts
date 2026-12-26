import type { Pool } from 'pg';
import { type createApp } from '../http/route-metadata.ts';
import { type Admission } from '../http/request.ts';
import { type Access } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
type Config = {
    pool: Pool;
    access(): Access;
    clock(): Date;
    tokens: KeyRing;
};
export declare function applicationDataRoutes(app: ReturnType<typeof createApp>, config: Config): import("elysia/types").AddRoute<"", "local", import("elysia").DefaultSingleton, {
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
                "application-data": {
                    launcher: {
                        get: {
                            body: unknown;
                            params: {
                                accountId: string;
                            };
                            query: {
                                cursor?: string;
                                limit?: number;
                            };
                            headers: unknown;
                            response: {
                                200: {
                                    items: {
                                        kind: "collection" | "journal" | "mods" | "profile" | "settings" | "sources";
                                        id: string;
                                        revision: number;
                                        generation: number;
                                        value: {
                                            overlay?: {
                                                enabled: boolean;
                                                shortcut: "ctrl-shift-f10" | "ctrl-shift-f9" | "ctrl-shift-space";
                                            };
                                            favoriteExtensions?: string[];
                                        } | {
                                            sources: ({
                                                kind: "collection";
                                                id: string;
                                            } | {
                                                kind: "shelf";
                                                id: "video-games" | "visual-novels";
                                            })[];
                                        } | {
                                            label: string;
                                            kind: "local" | "minecraft" | "visual-novel";
                                            subjectId: string | null;
                                            edition: string;
                                            patch: string;
                                        } | {
                                            status: "completed" | "dropped" | "paused" | "plan" | "reading";
                                            rating: number | null;
                                            routes: {
                                                name: string;
                                                completed: boolean;
                                            }[];
                                            notes: string | null;
                                        } | {
                                            title: string;
                                            mode: "manual";
                                            members: string[];
                                        } | {
                                            title: string;
                                            mode: "dynamic";
                                            filter: {
                                                query?: string | undefined;
                                                kinds?: ("local" | "minecraft" | "visual-novel")[] | undefined;
                                                loaders?: ("fabric" | "forge" | "neoforge" | "vanilla")[] | undefined;
                                                setup?: ("installed" | "unprepared")[] | undefined;
                                                history?: ("played" | "unplayed")[] | undefined;
                                                reading?: ("completed" | "dropped" | "paused" | "plan" | "reading")[] | undefined;
                                                favorite?: boolean | undefined;
                                                linked?: boolean | undefined;
                                                openSource?: boolean | undefined;
                                            };
                                        } | {
                                            game: string;
                                            version: string;
                                            loader: string;
                                            loaderVersion: string;
                                            artifacts: {
                                                source: "local" | "modrinth" | "rezics";
                                                id: string;
                                                releaseId: string;
                                                version: string;
                                                digest: string;
                                                enabled: boolean;
                                                requires: string[];
                                            }[];
                                        } | null;
                                    }[];
                                    cursor: string;
                                    hasMore: boolean;
                                    generation: number;
                                    writable: boolean;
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
            };
        };
    };
} & {
    v1: {
        accounts: {
            ":accountId": {
                "application-data": {
                    launcher: {
                        export: {
                            get: {
                                body: unknown;
                                params: {
                                    accountId: string;
                                };
                                query: {
                                    cursor?: string;
                                    limit?: number;
                                };
                                headers: unknown;
                                response: {
                                    200: {
                                        items: {
                                            kind: "collection" | "journal" | "mods" | "profile" | "settings" | "sources";
                                            id: string;
                                            revision: number;
                                            generation: number;
                                            value: {
                                                overlay?: {
                                                    enabled: boolean;
                                                    shortcut: "ctrl-shift-f10" | "ctrl-shift-f9" | "ctrl-shift-space";
                                                };
                                                favoriteExtensions?: string[];
                                            } | {
                                                sources: ({
                                                    kind: "collection";
                                                    id: string;
                                                } | {
                                                    kind: "shelf";
                                                    id: "video-games" | "visual-novels";
                                                })[];
                                            } | {
                                                label: string;
                                                kind: "local" | "minecraft" | "visual-novel";
                                                subjectId: string | null;
                                                edition: string;
                                                patch: string;
                                            } | {
                                                status: "completed" | "dropped" | "paused" | "plan" | "reading";
                                                rating: number | null;
                                                routes: {
                                                    name: string;
                                                    completed: boolean;
                                                }[];
                                                notes: string | null;
                                            } | {
                                                title: string;
                                                mode: "manual";
                                                members: string[];
                                            } | {
                                                title: string;
                                                mode: "dynamic";
                                                filter: {
                                                    query?: string | undefined;
                                                    kinds?: ("local" | "minecraft" | "visual-novel")[] | undefined;
                                                    loaders?: ("fabric" | "forge" | "neoforge" | "vanilla")[] | undefined;
                                                    setup?: ("installed" | "unprepared")[] | undefined;
                                                    history?: ("played" | "unplayed")[] | undefined;
                                                    reading?: ("completed" | "dropped" | "paused" | "plan" | "reading")[] | undefined;
                                                    favorite?: boolean | undefined;
                                                    linked?: boolean | undefined;
                                                    openSource?: boolean | undefined;
                                                };
                                            } | {
                                                game: string;
                                                version: string;
                                                loader: string;
                                                loaderVersion: string;
                                                artifacts: {
                                                    source: "local" | "modrinth" | "rezics";
                                                    id: string;
                                                    releaseId: string;
                                                    version: string;
                                                    digest: string;
                                                    enabled: boolean;
                                                    requires: string[];
                                                }[];
                                            } | null;
                                        }[];
                                        cursor: string;
                                        hasMore: boolean;
                                        generation: number;
                                        writable: boolean;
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
                };
            };
        };
    };
} & {
    v1: {
        accounts: {
            ":accountId": {
                "application-data": {
                    launcher: {
                        ":kind": {
                            ":id": {
                                get: {
                                    body: unknown;
                                    params: {
                                        accountId: string;
                                        kind: "collection" | "journal" | "mods" | "profile" | "settings" | "sources";
                                        id: string;
                                    };
                                    query: unknown;
                                    headers: unknown;
                                    response: {
                                        200: {
                                            kind: "collection" | "journal" | "mods" | "profile" | "settings" | "sources";
                                            id: string;
                                            revision: number;
                                            generation: number;
                                            value: {
                                                overlay?: {
                                                    enabled: boolean;
                                                    shortcut: "ctrl-shift-f10" | "ctrl-shift-f9" | "ctrl-shift-space";
                                                };
                                                favoriteExtensions?: string[];
                                            } | {
                                                sources: ({
                                                    kind: "collection";
                                                    id: string;
                                                } | {
                                                    kind: "shelf";
                                                    id: "video-games" | "visual-novels";
                                                })[];
                                            } | {
                                                label: string;
                                                kind: "local" | "minecraft" | "visual-novel";
                                                subjectId: string | null;
                                                edition: string;
                                                patch: string;
                                            } | {
                                                status: "completed" | "dropped" | "paused" | "plan" | "reading";
                                                rating: number | null;
                                                routes: {
                                                    name: string;
                                                    completed: boolean;
                                                }[];
                                                notes: string | null;
                                            } | {
                                                title: string;
                                                mode: "manual";
                                                members: string[];
                                            } | {
                                                title: string;
                                                mode: "dynamic";
                                                filter: {
                                                    query?: string | undefined;
                                                    kinds?: ("local" | "minecraft" | "visual-novel")[] | undefined;
                                                    loaders?: ("fabric" | "forge" | "neoforge" | "vanilla")[] | undefined;
                                                    setup?: ("installed" | "unprepared")[] | undefined;
                                                    history?: ("played" | "unplayed")[] | undefined;
                                                    reading?: ("completed" | "dropped" | "paused" | "plan" | "reading")[] | undefined;
                                                    favorite?: boolean | undefined;
                                                    linked?: boolean | undefined;
                                                    openSource?: boolean | undefined;
                                                };
                                            } | {
                                                game: string;
                                                version: string;
                                                loader: string;
                                                loaderVersion: string;
                                                artifacts: {
                                                    source: "local" | "modrinth" | "rezics";
                                                    id: string;
                                                    releaseId: string;
                                                    version: string;
                                                    digest: string;
                                                    enabled: boolean;
                                                    requires: string[];
                                                }[];
                                            } | null;
                                            writable: boolean;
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
                    };
                };
            };
        };
    };
} & {
    v1: {
        accounts: {
            ":accountId": {
                "application-data": {
                    launcher: {
                        ":kind": {
                            ":id": {
                                put: {
                                    body: {
                                        expectedRevision: number;
                                        generation: number;
                                        value: {
                                            overlay?: {
                                                enabled: boolean;
                                                shortcut: "ctrl-shift-f10" | "ctrl-shift-f9" | "ctrl-shift-space";
                                            };
                                            favoriteExtensions?: string[];
                                        } | {
                                            sources: ({
                                                kind: "collection";
                                                id: string;
                                            } | {
                                                kind: "shelf";
                                                id: "video-games" | "visual-novels";
                                            })[];
                                        } | {
                                            label: string;
                                            kind: "local" | "minecraft" | "visual-novel";
                                            subjectId: string | null;
                                            edition: string;
                                            patch: string;
                                        } | {
                                            status: "completed" | "dropped" | "paused" | "plan" | "reading";
                                            rating: number | null;
                                            routes: {
                                                name: string;
                                                completed: boolean;
                                            }[];
                                            notes: string | null;
                                        } | {
                                            title: string;
                                            mode: "manual";
                                            members: string[];
                                        } | {
                                            title: string;
                                            mode: "dynamic";
                                            filter: {
                                                query?: string | undefined;
                                                kinds?: ("local" | "minecraft" | "visual-novel")[] | undefined;
                                                loaders?: ("fabric" | "forge" | "neoforge" | "vanilla")[] | undefined;
                                                setup?: ("installed" | "unprepared")[] | undefined;
                                                history?: ("played" | "unplayed")[] | undefined;
                                                reading?: ("completed" | "dropped" | "paused" | "plan" | "reading")[] | undefined;
                                                favorite?: boolean | undefined;
                                                linked?: boolean | undefined;
                                                openSource?: boolean | undefined;
                                            };
                                        } | {
                                            game: string;
                                            version: string;
                                            loader: string;
                                            loaderVersion: string;
                                            artifacts: {
                                                source: "local" | "modrinth" | "rezics";
                                                id: string;
                                                releaseId: string;
                                                version: string;
                                                digest: string;
                                                enabled: boolean;
                                                requires: string[];
                                            }[];
                                        } | null;
                                    };
                                    params: {
                                        accountId: string;
                                        kind: "collection" | "journal" | "mods" | "profile" | "settings" | "sources";
                                        id: string;
                                    };
                                    query: unknown;
                                    headers: {
                                        'idempotency-key': string;
                                    };
                                    response: {
                                        200: {
                                            kind: "collection" | "journal" | "mods" | "profile" | "settings" | "sources";
                                            id: string;
                                            revision: number;
                                            generation: number;
                                            value: {
                                                overlay?: {
                                                    enabled: boolean;
                                                    shortcut: "ctrl-shift-f10" | "ctrl-shift-f9" | "ctrl-shift-space";
                                                };
                                                favoriteExtensions?: string[];
                                            } | {
                                                sources: ({
                                                    kind: "collection";
                                                    id: string;
                                                } | {
                                                    kind: "shelf";
                                                    id: "video-games" | "visual-novels";
                                                })[];
                                            } | {
                                                label: string;
                                                kind: "local" | "minecraft" | "visual-novel";
                                                subjectId: string | null;
                                                edition: string;
                                                patch: string;
                                            } | {
                                                status: "completed" | "dropped" | "paused" | "plan" | "reading";
                                                rating: number | null;
                                                routes: {
                                                    name: string;
                                                    completed: boolean;
                                                }[];
                                                notes: string | null;
                                            } | {
                                                title: string;
                                                mode: "manual";
                                                members: string[];
                                            } | {
                                                title: string;
                                                mode: "dynamic";
                                                filter: {
                                                    query?: string | undefined;
                                                    kinds?: ("local" | "minecraft" | "visual-novel")[] | undefined;
                                                    loaders?: ("fabric" | "forge" | "neoforge" | "vanilla")[] | undefined;
                                                    setup?: ("installed" | "unprepared")[] | undefined;
                                                    history?: ("played" | "unplayed")[] | undefined;
                                                    reading?: ("completed" | "dropped" | "paused" | "plan" | "reading")[] | undefined;
                                                    favorite?: boolean | undefined;
                                                    linked?: boolean | undefined;
                                                    openSource?: boolean | undefined;
                                                };
                                            } | {
                                                game: string;
                                                version: string;
                                                loader: string;
                                                loaderVersion: string;
                                                artifacts: {
                                                    source: "local" | "modrinth" | "rezics";
                                                    id: string;
                                                    releaseId: string;
                                                    version: string;
                                                    digest: string;
                                                    enabled: boolean;
                                                    requires: string[];
                                                }[];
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
                    };
                };
            };
        };
    };
} & {
    v1: {
        accounts: {
            ":accountId": {
                "application-data": {
                    launcher: {
                        clear: {
                            post: {
                                body: {
                                    cursor: string;
                                };
                                params: {
                                    accountId: string;
                                };
                                query: unknown;
                                headers: {
                                    'idempotency-key': string;
                                };
                                response: {
                                    200: {
                                        generation: number;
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
                };
            };
        };
    };
} & {
    v1: {
        accounts: {
            ":accountId": {
                "application-data": {
                    "game-saves": {
                        ":gameKey": {
                            get: {
                                body: unknown;
                                params: {
                                    accountId: string;
                                    gameKey: string;
                                };
                                query: unknown;
                                headers: unknown;
                                response: {
                                    200: {
                                        generation: number;
                                        revision: number;
                                        value: {
                                            slots: {
                                                name: string;
                                                data: string;
                                            }[];
                                        } | null;
                                        writable: boolean;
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
                };
            };
        };
    };
} & {
    v1: {
        accounts: {
            ":accountId": {
                "application-data": {
                    "game-saves": {
                        ":gameKey": {
                            put: {
                                body: {
                                    expectedRevision: number;
                                    generation: number;
                                    value: {
                                        slots: {
                                            name: string;
                                            data: string;
                                        }[];
                                    } | null;
                                };
                                params: {
                                    accountId: string;
                                    gameKey: string;
                                };
                                query: unknown;
                                headers: {
                                    'idempotency-key': string;
                                };
                                response: {
                                    200: {
                                        generation: number;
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
                };
            };
        };
    };
} & {
    v1: {
        accounts: {
            ":accountId": {
                gamebooks: {
                    ":catalogueId": {
                        saves: {
                            ":releaseId": {
                                get: {
                                    body: unknown;
                                    params: {
                                        accountId: string;
                                        catalogueId: string;
                                        releaseId: string;
                                    };
                                    query: {
                                        step?: number;
                                    };
                                    headers: unknown;
                                    response: {
                                        200: {
                                            count: number;
                                            cursor: number;
                                            generation: number;
                                            revision: number;
                                            writable: boolean;
                                            lastRelease: string | null;
                                            first: number;
                                            visits: {
                                                parent: number;
                                                selected: string[];
                                                position: {
                                                    occurrenceId: string;
                                                    point: number;
                                                };
                                                returns: {
                                                    occurrenceId: string;
                                                    point: number;
                                                }[];
                                                counters: {
                                                    key: string;
                                                    value: number;
                                                }[];
                                                ended: boolean;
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
                    };
                };
            };
        };
    };
}, import("elysia").DefaultEphemeral, {
    derive: {
        readonly admission: Admission;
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
}, "put", "/v1/accounts/:accountId/gamebooks/:catalogueId/saves/:releaseId", import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
    params: import("typebox").TObject<{
        accountId: import("typebox").TString;
        catalogueId: import("typebox").TString;
        releaseId: import("typebox").TString;
    }>;
    headers: import("typebox").TObject<{
        'idempotency-key': import("typebox").TString;
    }>;
    body: {
        '~standard': {
            version: 1;
            vendor: string;
            types: {
                input: {
                    generation: number;
                    expectedRevision: number;
                    change: {
                        kind: "visit";
                        visit: {
                            parent: number;
                            selected: string[];
                            position: {
                                occurrenceId: string;
                                point: number;
                            };
                            returns: {
                                occurrenceId: string;
                                point: number;
                            }[];
                            counters: {
                                key: string;
                                value: number;
                            }[];
                            ended: boolean;
                        };
                    } | {
                        kind: "revisit";
                        step: number;
                    };
                };
                output: {
                    generation: number;
                    expectedRevision: number;
                    change: {
                        kind: "visit";
                        visit: {
                            parent: number;
                            selected: string[];
                            position: {
                                occurrenceId: string;
                                point: number;
                            };
                            returns: {
                                occurrenceId: string;
                                point: number;
                            }[];
                            counters: {
                                key: string;
                                value: number;
                            }[];
                            ended: boolean;
                        };
                    } | {
                        kind: "revisit";
                        step: number;
                    };
                };
            } | undefined;
            validate(value: unknown): {
                value: {
                    generation: number;
                    expectedRevision: number;
                    change: {
                        kind: "visit";
                        visit: {
                            parent: number;
                            selected: string[];
                            position: {
                                occurrenceId: string;
                                point: number;
                            };
                            returns: {
                                occurrenceId: string;
                                point: number;
                            }[];
                            counters: {
                                key: string;
                                value: number;
                            }[];
                            ended: boolean;
                        };
                    } | {
                        kind: "revisit";
                        step: number;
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
                input: () => import("typebox").TUnsafe<{
                    generation: number;
                    expectedRevision: number;
                    change: {
                        kind: "visit";
                        visit: {
                            parent: number;
                            selected: string[];
                            position: {
                                occurrenceId: string;
                                point: number;
                            };
                            returns: {
                                occurrenceId: string;
                                point: number;
                            }[];
                            counters: {
                                key: string;
                                value: number;
                            }[];
                            ended: boolean;
                        };
                    } | {
                        kind: "revisit";
                        step: number;
                    };
                }>;
                output: () => import("typebox").TUnsafe<{
                    generation: number;
                    expectedRevision: number;
                    change: {
                        kind: "visit";
                        visit: {
                            parent: number;
                            selected: string[];
                            position: {
                                occurrenceId: string;
                                point: number;
                            };
                            returns: {
                                occurrenceId: string;
                                point: number;
                            }[];
                            counters: {
                                key: string;
                                value: number;
                            }[];
                            ended: boolean;
                        };
                    } | {
                        kind: "revisit";
                        step: number;
                    };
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
        200: import("typebox").TUnsafe<{
            generation: number;
            revision: number;
        }>;
    };
    detail: {
        operationId: string;
        'x-action': "app_data:read" | "app_data:write" | "game_save:read" | "game_save:write" | "progress_session:read" | "progress_session:update";
        'x-authority-anchor': string;
        'x-authority-resource-types': string[];
        'x-exposure': string;
        'x-private-response': boolean;
        security: {
            bearerAuth: never[];
        }[];
        'x-rate-limit'?: Readonly<{
            family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
            units: 1 | 'commands';
        }>;
        'x-body-limit'?: number;
    };
}, {}, "/v1/accounts/:accountId/gamebooks/:catalogueId/saves/:releaseId">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>, {}, (ctx: {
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
            generation: number;
            revision: number;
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
            generation: number;
            revision: number;
        };
    }>;
    defer: (fn: import("elysia/types").AfterResponseHandler<NoInfer<import("elysia/types").IntersectIfObjectSchema<import("elysia").UnwrapRoute<{
        params: import("typebox").TObject<{
            accountId: import("typebox").TString;
            catalogueId: import("typebox").TString;
            releaseId: import("typebox").TString;
        }>;
        headers: import("typebox").TObject<{
            'idempotency-key': import("typebox").TString;
        }>;
        body: {
            '~standard': {
                version: 1;
                vendor: string;
                types: {
                    input: {
                        generation: number;
                        expectedRevision: number;
                        change: {
                            kind: "visit";
                            visit: {
                                parent: number;
                                selected: string[];
                                position: {
                                    occurrenceId: string;
                                    point: number;
                                };
                                returns: {
                                    occurrenceId: string;
                                    point: number;
                                }[];
                                counters: {
                                    key: string;
                                    value: number;
                                }[];
                                ended: boolean;
                            };
                        } | {
                            kind: "revisit";
                            step: number;
                        };
                    };
                    output: {
                        generation: number;
                        expectedRevision: number;
                        change: {
                            kind: "visit";
                            visit: {
                                parent: number;
                                selected: string[];
                                position: {
                                    occurrenceId: string;
                                    point: number;
                                };
                                returns: {
                                    occurrenceId: string;
                                    point: number;
                                }[];
                                counters: {
                                    key: string;
                                    value: number;
                                }[];
                                ended: boolean;
                            };
                        } | {
                            kind: "revisit";
                            step: number;
                        };
                    };
                } | undefined;
                validate(value: unknown): {
                    value: {
                        generation: number;
                        expectedRevision: number;
                        change: {
                            kind: "visit";
                            visit: {
                                parent: number;
                                selected: string[];
                                position: {
                                    occurrenceId: string;
                                    point: number;
                                };
                                returns: {
                                    occurrenceId: string;
                                    point: number;
                                }[];
                                counters: {
                                    key: string;
                                    value: number;
                                }[];
                                ended: boolean;
                            };
                        } | {
                            kind: "revisit";
                            step: number;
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
                    input: () => import("typebox").TUnsafe<{
                        generation: number;
                        expectedRevision: number;
                        change: {
                            kind: "visit";
                            visit: {
                                parent: number;
                                selected: string[];
                                position: {
                                    occurrenceId: string;
                                    point: number;
                                };
                                returns: {
                                    occurrenceId: string;
                                    point: number;
                                }[];
                                counters: {
                                    key: string;
                                    value: number;
                                }[];
                                ended: boolean;
                            };
                        } | {
                            kind: "revisit";
                            step: number;
                        };
                    }>;
                    output: () => import("typebox").TUnsafe<{
                        generation: number;
                        expectedRevision: number;
                        change: {
                            kind: "visit";
                            visit: {
                                parent: number;
                                selected: string[];
                                position: {
                                    occurrenceId: string;
                                    point: number;
                                };
                                returns: {
                                    occurrenceId: string;
                                    point: number;
                                }[];
                                counters: {
                                    key: string;
                                    value: number;
                                }[];
                                ended: boolean;
                            };
                        } | {
                            kind: "revisit";
                            step: number;
                        };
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
            200: import("typebox").TUnsafe<{
                generation: number;
                revision: number;
            }>;
        };
        detail: {
            operationId: string;
            'x-action': "app_data:read" | "app_data:write" | "game_save:read" | "game_save:write" | "progress_session:read" | "progress_session:update";
            'x-authority-anchor': string;
            'x-authority-resource-types': string[];
            'x-exposure': string;
            'x-private-response': boolean;
            security: {
                bearerAuth: never[];
            }[];
            'x-rate-limit'?: Readonly<{
                family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
                units: 1 | 'commands';
            }>;
            'x-body-limit'?: number;
        };
    }, {}, "/v1/accounts/:accountId/gamebooks/:catalogueId/saves/:releaseId">, import("elysia/types").MergeScopedSchemas<{}, {}, {}>>>, NoInfer<import("elysia").DefaultSingleton & {
        derive: {
            readonly admission: Admission;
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
        generation: number;
        expectedRevision: number;
        change: {
            kind: "visit";
            visit: {
                parent: number;
                selected: string[];
                position: {
                    occurrenceId: string;
                    point: number;
                };
                returns: {
                    occurrenceId: string;
                    point: number;
                }[];
                counters: {
                    key: string;
                    value: number;
                }[];
                ended: boolean;
            };
        } | {
            kind: "revisit";
            step: number;
        };
    };
    query: Record<string, string | undefined>;
    params: {
        accountId: string;
        catalogueId: string;
        releaseId: string;
    };
    headers: {
        'idempotency-key': string;
    };
    cookie: Record<string, import("elysia").Cookie<unknown>>;
    readonly admission: Admission;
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
    generation: number;
    revision: number;
}>, {
    params: import("typebox").TObject<{
        accountId: import("typebox").TString;
        catalogueId: import("typebox").TString;
        releaseId: import("typebox").TString;
    }>;
    headers: import("typebox").TObject<{
        'idempotency-key': import("typebox").TString;
    }>;
    body: {
        '~standard': {
            version: 1;
            vendor: string;
            types: {
                input: {
                    generation: number;
                    expectedRevision: number;
                    change: {
                        kind: "visit";
                        visit: {
                            parent: number;
                            selected: string[];
                            position: {
                                occurrenceId: string;
                                point: number;
                            };
                            returns: {
                                occurrenceId: string;
                                point: number;
                            }[];
                            counters: {
                                key: string;
                                value: number;
                            }[];
                            ended: boolean;
                        };
                    } | {
                        kind: "revisit";
                        step: number;
                    };
                };
                output: {
                    generation: number;
                    expectedRevision: number;
                    change: {
                        kind: "visit";
                        visit: {
                            parent: number;
                            selected: string[];
                            position: {
                                occurrenceId: string;
                                point: number;
                            };
                            returns: {
                                occurrenceId: string;
                                point: number;
                            }[];
                            counters: {
                                key: string;
                                value: number;
                            }[];
                            ended: boolean;
                        };
                    } | {
                        kind: "revisit";
                        step: number;
                    };
                };
            } | undefined;
            validate(value: unknown): {
                value: {
                    generation: number;
                    expectedRevision: number;
                    change: {
                        kind: "visit";
                        visit: {
                            parent: number;
                            selected: string[];
                            position: {
                                occurrenceId: string;
                                point: number;
                            };
                            returns: {
                                occurrenceId: string;
                                point: number;
                            }[];
                            counters: {
                                key: string;
                                value: number;
                            }[];
                            ended: boolean;
                        };
                    } | {
                        kind: "revisit";
                        step: number;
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
                input: () => import("typebox").TUnsafe<{
                    generation: number;
                    expectedRevision: number;
                    change: {
                        kind: "visit";
                        visit: {
                            parent: number;
                            selected: string[];
                            position: {
                                occurrenceId: string;
                                point: number;
                            };
                            returns: {
                                occurrenceId: string;
                                point: number;
                            }[];
                            counters: {
                                key: string;
                                value: number;
                            }[];
                            ended: boolean;
                        };
                    } | {
                        kind: "revisit";
                        step: number;
                    };
                }>;
                output: () => import("typebox").TUnsafe<{
                    generation: number;
                    expectedRevision: number;
                    change: {
                        kind: "visit";
                        visit: {
                            parent: number;
                            selected: string[];
                            position: {
                                occurrenceId: string;
                                point: number;
                            };
                            returns: {
                                occurrenceId: string;
                                point: number;
                            }[];
                            counters: {
                                key: string;
                                value: number;
                            }[];
                            ended: boolean;
                        };
                    } | {
                        kind: "revisit";
                        step: number;
                    };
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
        200: import("typebox").TUnsafe<{
            generation: number;
            revision: number;
        }>;
    };
    detail: {
        operationId: string;
        'x-action': "app_data:read" | "app_data:write" | "game_save:read" | "game_save:write" | "progress_session:read" | "progress_session:update";
        'x-authority-anchor': string;
        'x-authority-resource-types': string[];
        'x-exposure': string;
        'x-private-response': boolean;
        security: {
            bearerAuth: never[];
        }[];
        'x-rate-limit'?: Readonly<{
            family: (typeof import("@rezics/operations").RATE_LIMIT_FAMILIES)[number];
            units: 1 | 'commands';
        }>;
        'x-body-limit'?: number;
    };
}>;
export {};
