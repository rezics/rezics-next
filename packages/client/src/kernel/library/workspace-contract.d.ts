import { Type as t, type Static } from 'typebox';
export declare const workspaceChunkSize: number;
export declare const workspaceFileSize: number;
export declare const account: t.TString;
export declare const entry: t.TString;
declare const record: t.TObject<{
    tags: t.TArray<t.TString>;
    projects: t.TArray<t.TString>;
    notes: t.TString;
    title: t.TString;
    kind: t.TString;
    version: t.TString;
    subjectId: t.TOptional<t.TString>;
    targetId: t.TOptional<t.TString>;
    source: t.TUnion<[t.TLiteral<"internal">, t.TLiteral<"reference">, t.TLiteral<"purchase">]>;
    terms: t.TString;
    files: t.TArray<t.TObject<{
        name: t.TString;
        sha256: t.TString;
        size: t.TInteger;
    }>>;
}>;
export declare const workspaceFilter: t.TUnion<[t.TObject<{
    ownerId: t.TString;
    after: t.TOptional<t.TString>;
    entryId: t.TOptional<t.TString>;
    query: t.TOptional<t.TString>;
    project: t.TOptional<t.TString>;
    tag: t.TOptional<t.TString>;
    subjectId: t.TOptional<t.TString>;
    sha256: t.TOptional<t.TString>;
}>, t.TObject<{
    ownerId: t.TString;
    view: t.TLiteral<"licenses">;
    before: t.TOptional<t.TString>;
    orderId: t.TOptional<t.TString>;
}>]>;
export declare const workspacePage: t.TObject<{
    ownerId: t.TString;
    role: t.TUnion<[t.TLiteral<"owner">, t.TLiteral<"curator">, t.TLiteral<"member">]>;
    organization: t.TBoolean;
    curators: t.TArray<t.TString>;
    licenses: t.TOptional<t.TObject<{
        orders: t.TArray<t.TObject<{
            orderId: t.TString;
            title: t.TString;
            kind: t.TString;
            version: t.TString;
            seats: t.TInteger;
            createdAt: t.TString;
        }>>;
        next: t.TUnion<[t.TString, t.TNull]>;
    }>>;
    items: t.TArray<t.TObject<{
        entryId: t.TString;
        revision: t.TInteger;
        item: t.TObject<{
            tags: t.TArray<t.TString>;
            projects: t.TArray<t.TString>;
            notes: t.TString;
            title: t.TString;
            kind: t.TString;
            version: t.TString;
            subjectId: t.TOptional<t.TString>;
            targetId: t.TOptional<t.TString>;
            source: t.TUnion<[t.TLiteral<"internal">, t.TLiteral<"reference">, t.TLiteral<"purchase">]>;
            terms: t.TString;
            files: t.TArray<t.TObject<{
                name: t.TString;
                sha256: t.TString;
                size: t.TInteger;
            }>>;
        }>;
        seatLimit: t.TInteger;
        draftCount: t.TInteger;
        assigned: t.TArray<t.TObject<{
            memberId: t.TString;
            project: t.TString;
            expiresAt: t.TUnion<[t.TString, t.TNull]>;
        }>>;
        mine: t.TUnion<[t.TObject<{
            memberId: t.TString;
            project: t.TString;
            expiresAt: t.TUnion<[t.TString, t.TNull]>;
        }>, t.TNull]>;
        status: t.TUnion<[t.TLiteral<"internal">, t.TLiteral<"reference">, t.TLiteral<"settled">, t.TLiteral<"unavailable">]>;
        updatedAt: t.TString;
        copies: t.TArray<t.TObject<{
            sha256: t.TString;
            received: t.TInteger;
        }>>;
        catalogue: t.TOptional<t.TString>;
    }>>;
    next: t.TUnion<[t.TString, t.TNull]>;
}>;
export declare const workspaceCommand: t.TUnion<[t.TObject<{
    op: t.TLiteral<"add">;
    ownerId: t.TString;
    entryId: t.TString;
    item: t.TObject<{
        tags: t.TArray<t.TString>;
        projects: t.TArray<t.TString>;
        notes: t.TString;
        title: t.TString;
        kind: t.TString;
        version: t.TString;
        subjectId: t.TOptional<t.TString>;
        targetId: t.TOptional<t.TString>;
        source: t.TUnion<[t.TLiteral<"internal">, t.TLiteral<"reference">, t.TLiteral<"purchase">]>;
        terms: t.TString;
        files: t.TArray<t.TObject<{
            name: t.TString;
            sha256: t.TString;
            size: t.TInteger;
        }>>;
    }>;
    seatLimit: t.TInteger;
    catalogue: t.TOptional<t.TString>;
}>, t.TObject<{
    tags: t.TArray<t.TString>;
    projects: t.TArray<t.TString>;
    notes: t.TString;
    op: t.TLiteral<"link">;
    ownerId: t.TString;
    entryId: t.TString;
    orderId: t.TString;
}>, t.TObject<{
    tags: t.TArray<t.TString>;
    projects: t.TArray<t.TString>;
    notes: t.TString;
    ownerId: t.TString;
    entryId: t.TString;
    revision: t.TInteger;
    op: t.TLiteral<"edit">;
}>, t.TObject<{
    memberId: t.TString;
    project: t.TString;
    expiresAt: t.TUnion<[t.TString, t.TNull]>;
    ownerId: t.TString;
    entryId: t.TString;
    revision: t.TInteger;
    op: t.TLiteral<"assign">;
}>, t.TObject<{
    ownerId: t.TString;
    entryId: t.TString;
    revision: t.TInteger;
    op: t.TLiteral<"revoke">;
    memberId: t.TString;
}>, t.TObject<{
    op: t.TLiteral<"curator">;
    ownerId: t.TString;
    memberId: t.TString;
    allow: t.TBoolean;
}>, t.TObject<{
    ownerId: t.TString;
    entryId: t.TString;
    revision: t.TInteger;
    op: t.TLiteral<"remove">;
}>, t.TObject<{
    ownerId: t.TString;
    entryId: t.TString;
    revision: t.TInteger;
    op: t.TLiteral<"reset">;
    sha256: t.TString;
}>]>;
export declare const workspaceReceipt: t.TObject<{
    entryId: t.TUnion<[t.TString, t.TNull]>;
    revision: t.TInteger;
    op: t.TString;
}>;
export declare const workspaceRead: t.TObject<{
    ownerId: t.TString;
    entryId: t.TString;
    revision: t.TInteger;
    sha256: t.TString;
    offset: t.TInteger;
    project: t.TOptional<t.TString>;
}>;
export declare const workspaceWrite: t.TObject<{
    ownerId: t.TString;
    entryId: t.TString;
    revision: t.TInteger;
    sha256: t.TString;
    offset: t.TInteger;
    data: t.TString;
}>;
export declare const workspaceProgress: t.TObject<{
    received: t.TInteger;
}>;
export declare const workspaceBytes: t.TObject<{
    sha256: t.TString;
    size: t.TInteger;
    offset: t.TInteger;
    data: t.TString;
}>;
export type WorkspaceItem = Static<typeof record>;
export type WorkspaceFilter = Static<typeof workspaceFilter>;
export type WorkspaceCommand = Static<typeof workspaceCommand>;
export type WorkspacePage = Static<typeof workspacePage>;
export type WorkspaceReceipt = Static<typeof workspaceReceipt>;
export type WorkspaceRead = Static<typeof workspaceRead>;
export type WorkspaceWrite = Static<typeof workspaceWrite>;
export {};
