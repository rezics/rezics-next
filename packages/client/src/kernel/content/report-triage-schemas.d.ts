import type { Static } from 'typebox';
export declare const ReportTriageSchema: import("typebox").TObject<{
    revision: import("typebox").TInteger;
    assigneeId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    offeredTo: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    urgent: import("typebox").TBoolean;
}>;
export type ReportTriage = Static<typeof ReportTriageSchema>;
export declare const TriageNotesSchema: import("typebox").TArray<import("typebox").TObject<{
    revision: import("typebox").TInteger;
    actorId: import("typebox").TString;
    writtenAt: import("typebox").TString;
    text: import("typebox").TString;
}>>;
export type TriageNotes = Static<typeof TriageNotesSchema>;
export declare const TriageCommandSchema: import("typebox").TUnion<[import("typebox").TObject<{
    revision: import("typebox").TInteger;
    action: import("typebox").TLiteral<"claim">;
}>, import("typebox").TObject<{
    revision: import("typebox").TInteger;
    action: import("typebox").TLiteral<"release">;
}>, import("typebox").TObject<{
    revision: import("typebox").TInteger;
    action: import("typebox").TLiteral<"offer">;
    accountId: import("typebox").TString;
}>, import("typebox").TObject<{
    revision: import("typebox").TInteger;
    action: import("typebox").TLiteral<"cancel">;
}>, import("typebox").TObject<{
    revision: import("typebox").TInteger;
    action: import("typebox").TLiteral<"priority">;
    urgent: import("typebox").TBoolean;
}>, import("typebox").TObject<{
    revision: import("typebox").TInteger;
    action: import("typebox").TLiteral<"note">;
    text: import("typebox").TString;
}>]>;
export type TriageCommand = Static<typeof TriageCommandSchema>;
export declare const TaskQuerySchema: import("typebox").TObject<{
    limit: import("typebox").TOptional<Readonly<import("typebox").TUnion<[import("typebox").TNumber, import("typebox").TCodec<import("typebox").TRefine<import("typebox").TString>, number>]>>>;
    cursor: import("typebox").TOptional<import("typebox").TString>;
    reportId: import("typebox").TOptional<import("typebox").TString>;
}>;
export declare const TaskPageSchema: import("typebox").TObject<{
    entries: import("typebox").TArray<import("typebox").TObject<{
        reportId: import("typebox").TString;
        targetKind: import("typebox").TUnion<[import("typebox").TLiteral<"realm">, import("typebox").TLiteral<"thread">, import("typebox").TLiteral<"post">, import("typebox").TLiteral<"board">, import("typebox").TLiteral<"subject">, import("typebox").TLiteral<"account">, import("typebox").TLiteral<"manuscript">]>;
        targetId: import("typebox").TString;
        placeId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
        publicationKind: import("typebox").TUnion<[import("typebox").TLiteral<"discussion">, import("typebox").TLiteral<"review">, import("typebox").TNull]>;
        pending: import("typebox").TBoolean;
        reason: import("typebox").TString;
        createdAt: import("typebox").TString;
        triage: import("typebox").TObject<{
            revision: import("typebox").TInteger;
            assigneeId: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            offeredTo: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
            urgent: import("typebox").TBoolean;
        }>;
    }>>;
    next: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
}>;
export type TaskPage = Static<typeof TaskPageSchema>;
