import { Type, type Static } from 'typebox';
/** Public portable values. A device binding, capability or third-party payload is never a record kind. */
export declare const applicationDataLimits: {
    readonly records: 4096;
    readonly bytes: number;
    readonly recordBytes: number;
    readonly page: 50;
};
export declare const applicationDataNamespace = "launcher";
export declare const launcherShortcuts: readonly ['ctrl-shift-space', 'ctrl-shift-f9', 'ctrl-shift-f10'];
export declare const applicationDataSchemas: {
    readonly settings: Type.TObject<{
        overlay: Type.TOptional<Type.TObject<{
            enabled: Type.TBoolean;
            shortcut: Type.TUnsafe<"ctrl-shift-f10" | "ctrl-shift-f9" | "ctrl-shift-space">;
        }>>;
        favoriteExtensions: Type.TOptional<Type.TArray<Type.TString>>;
    }>;
    readonly sources: Type.TObject<{
        sources: Type.TArray<Type.TUnion<[Type.TObject<{
            kind: Type.TLiteral<"collection">;
            id: Type.TString;
        }>, Type.TObject<{
            kind: Type.TLiteral<"shelf">;
            id: Type.TUnsafe<"video-games" | "visual-novels">;
        }>]>>;
    }>;
    readonly profile: Type.TObject<{
        label: Type.TString;
        kind: Type.TUnsafe<"local" | "minecraft" | "visual-novel">;
        subjectId: Type.TUnion<[Type.TString, Type.TNull]>;
        edition: Type.TString;
        patch: Type.TString;
    }>;
    readonly journal: Type.TObject<{
        status: Type.TUnsafe<"completed" | "dropped" | "paused" | "plan" | "reading">;
        rating: Type.TUnion<[Type.TInteger, Type.TNull]>;
        routes: Type.TArray<Type.TObject<{
            name: Type.TString;
            completed: Type.TBoolean;
        }>>;
        notes: Type.TUnion<[Type.TString, Type.TNull]>;
    }>;
    readonly collection: Type.TUnion<[Type.TObject<{
        title: Type.TString;
        mode: Type.TLiteral<"manual">;
        members: Type.TArray<Type.TString>;
    }>, Type.TObject<{
        title: Type.TString;
        mode: Type.TLiteral<"dynamic">;
        filter: Type.TUnsafe<{
            query?: string | undefined;
            kinds?: ("local" | "minecraft" | "visual-novel")[] | undefined;
            loaders?: ("fabric" | "forge" | "neoforge" | "vanilla")[] | undefined;
            setup?: ("installed" | "unprepared")[] | undefined;
            history?: ("played" | "unplayed")[] | undefined;
            reading?: ("completed" | "dropped" | "paused" | "plan" | "reading")[] | undefined;
            favorite?: boolean | undefined;
            linked?: boolean | undefined;
            openSource?: boolean | undefined;
        }>;
    }>]>;
    readonly mods: Type.TObject<{
        game: Type.TString;
        version: Type.TString;
        loader: Type.TString;
        loaderVersion: Type.TString;
        artifacts: Type.TArray<Type.TObject<{
            source: Type.TUnsafe<"local" | "modrinth" | "rezics">;
            id: Type.TString;
            releaseId: Type.TString;
            version: Type.TString;
            digest: Type.TString;
            enabled: Type.TBoolean;
            requires: Type.TArray<Type.TString>;
        }>>;
    }>;
};
export type ApplicationDataKind = keyof typeof applicationDataSchemas;
export type ApplicationDataValues = {
    [K in ApplicationDataKind]: Static<(typeof applicationDataSchemas)[K]>;
};
export type LauncherPreferences = ApplicationDataValues['settings'];
export type ApplicationDataKey<K extends ApplicationDataKind = ApplicationDataKind> = {
    kind: K;
    id: string;
};
export type ApplicationDataRecord<K extends ApplicationDataKind = ApplicationDataKind> = ApplicationDataKey<K> & {
    value: ApplicationDataValues[K] | null;
    revision: number;
    generation: number;
};
export type ApplicationDataPage = {
    items: ApplicationDataRecord[];
    cursor: string;
    hasMore: boolean;
    generation: number;
    writable: boolean;
};
export declare const applicationDataKeySchema: Type.TUnion<[Type.TObject<{
    kind: Type.TUnsafe<"settings" | "sources">;
    id: Type.TLiteral<"default">;
}>, Type.TObject<{
    kind: Type.TUnsafe<"collection" | "journal" | "mods" | "profile">;
    id: Type.TString;
}>]>;
export declare function isApplicationDataKey(value: unknown): value is ApplicationDataKey;
export declare function isApplicationDataValue<K extends ApplicationDataKind>(kind: K, value: unknown): value is ApplicationDataValues[K];
export declare function isLauncherPreferences(value: unknown): value is LauncherPreferences;
