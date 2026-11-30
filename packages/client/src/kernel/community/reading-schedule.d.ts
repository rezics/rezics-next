import type { RealmDependencies } from './realm.ts';
declare const entry: import("typebox").TObject<{
    id: import("typebox").TString;
    date: import("typebox").TString;
    editionId: import("typebox").TString;
    reading: import("typebox").TString;
}>;
export declare const RealmReadingScheduleSchema: import("typebox").TArray<import("typebox").TObject<{
    id: import("typebox").TString;
    date: import("typebox").TString;
    editionId: import("typebox").TString;
    reading: import("typebox").TString;
}>>;
declare const scheduleEntryView: import("typebox").TObject<{
    id: import("typebox").TString;
    date: import("typebox").TString;
    reading: import("typebox").TString;
    edition: import("typebox").TUnion<[import("typebox").TObject<{
        id: import("typebox").TString;
        label: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    }>, import("typebox").TNull]>;
}>;
export declare const RealmReadingScheduleViewSchema: import("typebox").TUnion<[import("typebox").TArray<import("typebox").TObject<{
    id: import("typebox").TString;
    date: import("typebox").TString;
    reading: import("typebox").TString;
    edition: import("typebox").TUnion<[import("typebox").TObject<{
        id: import("typebox").TString;
        label: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    }>, import("typebox").TNull]>;
}>>, import("typebox").TNull]>;
export type RealmReadingScheduleEntry = import('typebox').Static<typeof entry>;
export type RealmReadingScheduleEntryView = import('typebox').Static<typeof scheduleEntryView>;
export declare function realmReadingSchedule(value: unknown): RealmReadingScheduleEntry[];
export declare function requireReadingScheduleEditions(deps: RealmDependencies, entries: readonly RealmReadingScheduleEntry[], deadline: number): Promise<void>;
/** Membership and management are established by the enclosing Realm home observation. */
export declare function presentRealmReadingSchedule(deps: RealmDependencies, entries: readonly RealmReadingScheduleEntry[], languages: readonly string[], deadline: number): Promise<RealmReadingScheduleEntryView[]>;
export {};
