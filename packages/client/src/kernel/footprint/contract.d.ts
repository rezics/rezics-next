import type { Static } from 'typebox';
export declare const closed: {
    readonly additionalProperties: false;
};
export declare const subjectId: import("typebox").TString;
export declare const instant: import("typebox").TString;
export declare const day: import("typebox").TString;
export declare const revision: import("typebox").TInteger;
export declare const seconds: import("typebox").TInteger;
export declare const roles: {
    targetId: import("typebox").TOptional<import("typebox").TString>;
    deviceId: import("typebox").TOptional<import("typebox").TString>;
    softwareId: import("typebox").TOptional<import("typebox").TString>;
    platformId: import("typebox").TOptional<import("typebox").TString>;
};
export declare const scope: import("typebox").TObject<{
    targetId: import("typebox").TOptional<import("typebox").TString>;
    deviceId: import("typebox").TOptional<import("typebox").TString>;
    softwareId: import("typebox").TOptional<import("typebox").TString>;
    platformId: import("typebox").TOptional<import("typebox").TString>;
    progressSessionId: import("typebox").TOptional<import("typebox").TString>;
}>;
export declare const entryInput: {
    deviceId: import("typebox").TOptional<import("typebox").TString>;
    softwareId: import("typebox").TOptional<import("typebox").TString>;
    platformId: import("typebox").TOptional<import("typebox").TString>;
    targetId: import("typebox").TString;
    progressSessionId: import("typebox").TOptional<import("typebox").TString>;
    startedAt: import("typebox").TOptional<import("typebox").TString>;
    endedAt: import("typebox").TOptional<import("typebox").TString>;
    day: import("typebox").TOptional<import("typebox").TString>;
    durationSeconds: import("typebox").TOptional<import("typebox").TInteger>;
};
export declare const newEntry: import("typebox").TObject<{
    deviceId: import("typebox").TOptional<import("typebox").TString>;
    softwareId: import("typebox").TOptional<import("typebox").TString>;
    platformId: import("typebox").TOptional<import("typebox").TString>;
    targetId: import("typebox").TString;
    progressSessionId: import("typebox").TOptional<import("typebox").TString>;
    startedAt: import("typebox").TOptional<import("typebox").TString>;
    endedAt: import("typebox").TOptional<import("typebox").TString>;
    day: import("typebox").TOptional<import("typebox").TString>;
    durationSeconds: import("typebox").TOptional<import("typebox").TInteger>;
    originId: import("typebox").TOptional<import("typebox").TString>;
}>;
export declare const changeEntry: import("typebox").TObject<{
    deviceId: import("typebox").TOptional<import("typebox").TString>;
    softwareId: import("typebox").TOptional<import("typebox").TString>;
    platformId: import("typebox").TOptional<import("typebox").TString>;
    targetId: import("typebox").TString;
    progressSessionId: import("typebox").TOptional<import("typebox").TString>;
    startedAt: import("typebox").TOptional<import("typebox").TString>;
    endedAt: import("typebox").TOptional<import("typebox").TString>;
    day: import("typebox").TOptional<import("typebox").TString>;
    durationSeconds: import("typebox").TOptional<import("typebox").TInteger>;
    revision: import("typebox").TInteger;
}>;
export declare const acknowledgement: import("typebox").TObject<{
    id: import("typebox").TString;
    revision: import("typebox").TInteger;
}>;
export declare const measurement: import("typebox").TUnion<[import("typebox").TLiteral<"reported">, import("typebox").TLiteral<"process_elapsed">]>;
export declare const entry: import("typebox").TObject<{
    deviceId: import("typebox").TOptional<import("typebox").TString>;
    softwareId: import("typebox").TOptional<import("typebox").TString>;
    platformId: import("typebox").TOptional<import("typebox").TString>;
    progressSessionId: import("typebox").TOptional<import("typebox").TString>;
    startedAt: import("typebox").TOptional<import("typebox").TString>;
    endedAt: import("typebox").TOptional<import("typebox").TString>;
    day: import("typebox").TOptional<import("typebox").TString>;
    durationSeconds: import("typebox").TOptional<import("typebox").TInteger>;
    id: import("typebox").TString;
    revision: import("typebox").TInteger;
    targetId: import("typebox").TOptional<import("typebox").TString>;
    recordedAt: import("typebox").TString;
    measurement: import("typebox").TUnion<[import("typebox").TLiteral<"reported">, import("typebox").TLiteral<"process_elapsed">]>;
}>;
export declare const listQuery: import("typebox").TObject<{
    targetId: import("typebox").TOptional<import("typebox").TString>;
    deviceId: import("typebox").TOptional<import("typebox").TString>;
    softwareId: import("typebox").TOptional<import("typebox").TString>;
    platformId: import("typebox").TOptional<import("typebox").TString>;
    progressSessionId: import("typebox").TOptional<import("typebox").TString>;
    from: import("typebox").TOptional<import("typebox").TString>;
    before: import("typebox").TOptional<import("typebox").TString>;
    cursor: import("typebox").TOptional<import("typebox").TString>;
}>;
export declare const titles: import("typebox").TRecord<"^.*$", import("typebox").TString>;
export declare const timeline: import("typebox").TObject<{
    entries: import("typebox").TArray<import("typebox").TObject<{
        deviceId: import("typebox").TOptional<import("typebox").TString>;
        softwareId: import("typebox").TOptional<import("typebox").TString>;
        platformId: import("typebox").TOptional<import("typebox").TString>;
        progressSessionId: import("typebox").TOptional<import("typebox").TString>;
        startedAt: import("typebox").TOptional<import("typebox").TString>;
        endedAt: import("typebox").TOptional<import("typebox").TString>;
        day: import("typebox").TOptional<import("typebox").TString>;
        durationSeconds: import("typebox").TOptional<import("typebox").TInteger>;
        id: import("typebox").TString;
        revision: import("typebox").TInteger;
        targetId: import("typebox").TOptional<import("typebox").TString>;
        recordedAt: import("typebox").TString;
        measurement: import("typebox").TUnion<[import("typebox").TLiteral<"reported">, import("typebox").TLiteral<"process_elapsed">]>;
    }>>;
    titles: import("typebox").TRecord<"^.*$", import("typebox").TString>;
    next: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
}>;
export declare const totalsQuery: import("typebox").TObject<{
    targetId: import("typebox").TOptional<import("typebox").TString>;
    deviceId: import("typebox").TOptional<import("typebox").TString>;
    softwareId: import("typebox").TOptional<import("typebox").TString>;
    platformId: import("typebox").TOptional<import("typebox").TString>;
    progressSessionId: import("typebox").TOptional<import("typebox").TString>;
    fromDay: import("typebox").TOptional<import("typebox").TString>;
    beforeDay: import("typebox").TOptional<import("typebox").TString>;
}>;
export declare const totals: import("typebox").TArray<import("typebox").TObject<{
    measurement: import("typebox").TUnion<[import("typebox").TLiteral<"reported">, import("typebox").TLiteral<"process_elapsed">]>;
    entries: import("typebox").TString;
    measuredEntries: import("typebox").TString;
    seconds: import("typebox").TString;
}>>;
export declare const provider: import("typebox").TUnion<[import("typebox").TLiteral<"steam">, import("typebox").TLiteral<"xbox">, import("typebox").TLiteral<"playstation">, import("typebox").TLiteral<"epic">]>;
export declare const providerWindow: import("typebox").TUnion<[import("typebox").TLiteral<"lifetime">, import("typebox").TLiteral<"recent_two_weeks">]>;
export declare const providerInput: import("typebox").TObject<{
    provider: import("typebox").TUnion<[import("typebox").TLiteral<"steam">, import("typebox").TLiteral<"xbox">, import("typebox").TLiteral<"playstation">, import("typebox").TLiteral<"epic">]>;
    sourceAccount: import("typebox").TString;
    externalTitle: import("typebox").TString;
    window: import("typebox").TUnion<[import("typebox").TLiteral<"lifetime">, import("typebox").TLiteral<"recent_two_weeks">]>;
    observedAt: import("typebox").TString;
    durationSeconds: import("typebox").TInteger;
    targetId: import("typebox").TString;
}>;
export declare const providerEntry: import("typebox").TObject<{
    provider: import("typebox").TUnion<[import("typebox").TLiteral<"steam">, import("typebox").TLiteral<"xbox">, import("typebox").TLiteral<"playstation">, import("typebox").TLiteral<"epic">]>;
    sourceAccount: import("typebox").TString;
    externalTitle: import("typebox").TString;
    window: import("typebox").TUnion<[import("typebox").TLiteral<"lifetime">, import("typebox").TLiteral<"recent_two_weeks">]>;
    observedAt: import("typebox").TString;
    durationSeconds: import("typebox").TInteger;
    id: import("typebox").TString;
    targetId: import("typebox").TString;
}>;
export declare const providerPage: import("typebox").TObject<{
    steamLookup: import("typebox").TBoolean;
    observations: import("typebox").TArray<import("typebox").TObject<{
        provider: import("typebox").TUnion<[import("typebox").TLiteral<"steam">, import("typebox").TLiteral<"xbox">, import("typebox").TLiteral<"playstation">, import("typebox").TLiteral<"epic">]>;
        sourceAccount: import("typebox").TString;
        externalTitle: import("typebox").TString;
        window: import("typebox").TUnion<[import("typebox").TLiteral<"lifetime">, import("typebox").TLiteral<"recent_two_weeks">]>;
        observedAt: import("typebox").TString;
        durationSeconds: import("typebox").TInteger;
        id: import("typebox").TString;
        targetId: import("typebox").TString;
    }>>;
    next: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
}>;
export type Scope = Static<typeof scope>;
export type EntryInput = Static<typeof newEntry>;
export type Entry = Static<typeof entry>;
export type ListQuery = Static<typeof listQuery>;
export type ProviderInput = Static<typeof providerInput>;
export type ProviderEntry = Static<typeof providerEntry>;
