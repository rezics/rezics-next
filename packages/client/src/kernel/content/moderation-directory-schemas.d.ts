import type { Static } from 'typebox';
/** Public mounted input; directory and selected-queue frontiers are independent. */
export declare const ModerationDirectoryQuerySchema: import("typebox").TObject<{
    cursor: import("typebox").TOptional<import("typebox").TString>;
    realmId: import("typebox").TOptional<import("typebox").TString>;
    limit: import("typebox").TOptional<import("typebox").TString>;
}>;
/** Candidate references, grants, counts and private case payloads never cross this boundary. */
export declare const ModerationDirectoryPageSchema: import("typebox").TUnion<[import("typebox").TObject<{
    state: import("typebox").TLiteral<"ready">;
    items: import("typebox").TArray<import("typebox").TUnion<[import("typebox").TObject<{
        scope: import("typebox").TObject<{
            kind: import("typebox").TLiteral<"publication">;
            id: import("typebox").TString;
        }>;
        label: import("typebox").TString;
        parent: import("typebox").TUnion<[import("typebox").TObject<{
            id: import("typebox").TString;
            label: import("typebox").TString;
        }>, import("typebox").TNull]>;
        queues: import("typebox").TArray<import("typebox").TUnion<[import("typebox").TLiteral<"reports">, import("typebox").TLiteral<"appeals">, import("typebox").TLiteral<"resolved">]>>;
        viewer: import("typebox").TObject<{
            open: import("typebox").TUnion<[import("typebox").TLiteral<"permitted">, import("typebox").TLiteral<"denied">, import("typebox").TLiteral<"unavailable">]>;
        }>;
    }>, import("typebox").TObject<{
        scope: import("typebox").TObject<{
            kind: import("typebox").TLiteral<"catalogue">;
        }>;
        label: import("typebox").TString;
        parent: import("typebox").TNull;
        queues: import("typebox").TArray<import("typebox").TUnion<[import("typebox").TLiteral<"reports">, import("typebox").TLiteral<"resolved">]>>;
        viewer: import("typebox").TObject<{
            open: import("typebox").TUnion<[import("typebox").TLiteral<"permitted">, import("typebox").TLiteral<"denied">, import("typebox").TLiteral<"unavailable">]>;
        }>;
    }>]>>;
    next: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    source: import("typebox").TString;
    validUntil: import("typebox").TString;
}>, import("typebox").TObject<{
    state: import("typebox").TUnion<[import("typebox").TLiteral<"preparing">, import("typebox").TLiteral<"unavailable">, import("typebox").TLiteral<"denied">, import("typebox").TLiteral<"stale">]>;
    items: import("typebox").TTuple<[]>;
    next: import("typebox").TNull;
}>]>;
export type ModerationDirectoryPage = Static<typeof ModerationDirectoryPageSchema>;
export type ModerationDirectoryInput = Readonly<{
    cursor?: string;
    realmId?: string;
    limit: number;
}>;
/** Cross-field public invariants supplement the closed OpenAPI shape. This
 * validates an observation's lifetime; it does not establish native authority. */
export declare function moderationDirectoryPageIssues(value: unknown, now?: number): {
    pointer: string;
    code: string;
}[];
