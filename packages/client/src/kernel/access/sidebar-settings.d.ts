import { Type, type Static } from 'typebox';
export declare const feedEventsBySource: {
    readonly channels: readonly ['posts', 'replies'];
    readonly books: readonly ['releases', 'updates'];
    readonly authors: readonly ['releases'];
    readonly games: readonly ['releases', 'updates'];
    readonly studios: readonly ['releases', 'updates'];
    readonly realms: readonly ['discussions'];
    readonly collections: readonly ['collections'];
    readonly subjects: readonly ['discussions'];
};
export declare const sidebarSettingsSchema: Type.TObject<{
    sections: Type.TArray<Type.TObject<{
        id: Type.TString;
        title: Type.TOptional<Type.TString>;
        visible: Type.TBoolean;
        collapsed: Type.TBoolean;
        limit: Type.TInteger;
        items: Type.TArray<Type.TString>;
    }>>;
    favorites: Type.TArray<Type.TString>;
    hidden: Type.TArray<Type.TString>;
    directories: Type.TObject<{
        zone: Type.TOptional<Type.TString>;
        realm: Type.TOptional<Type.TString>;
    }>;
    feeds: Type.TOptional<Type.TArray<Type.TObject<{
        id: Type.TUnion<[Type.TString, Type.TUnsafe<"authors" | "books" | "channels" | "collections" | "games" | "realms" | "studios" | "subjects">]>;
        title: Type.TString;
        sources: Type.TArray<Type.TUnsafe<"authors" | "books" | "channels" | "collections" | "games" | "realms" | "studios" | "subjects">>;
        events: Type.TArray<Type.TUnsafe<"collections" | "discussions" | "posts" | "releases" | "replies" | "updates">>;
        collectionId: Type.TOptional<Type.TString>;
        collectionSources: Type.TOptional<Type.TArray<Type.TUnsafe<"authors" | "books" | "channels" | "games" | "studios" | "subjects">>>;
        pinned: Type.TBoolean;
    }>>>;
    feedMixes: Type.TOptional<Type.TArray<Type.TObject<{
        id: Type.TString;
        title: Type.TString;
        pinned: Type.TOptional<Type.TBoolean>;
        stream: Type.TUnsafe<"following" | "home">;
    }>>>;
    interests: Type.TOptional<Type.TArray<Type.TObject<{
        property: Type.TUnsafe<"schema:genre" | "schema:keywords">;
        scheme: Type.TString;
        concept: Type.TString;
        label: Type.TString;
    }>>>;
    topicFeeds: Type.TOptional<Type.TArray<Type.TObject<{
        id: Type.TString;
        title: Type.TString;
        pinned: Type.TBoolean;
        terms: Type.TArray<Type.TObject<{
            property: Type.TUnsafe<"schema:genre" | "schema:keywords">;
            scheme: Type.TString;
            concept: Type.TString;
            label: Type.TString;
        }>>;
        zone: Type.TOptional<Type.TObject<{
            id: Type.TString;
            route: Type.TString;
            node: Type.TString;
            group: Type.TOptional<Type.TString>;
        }>>;
    }>>>;
    feedTabs: Type.TOptional<Type.TArray<Type.TUnion<[Type.TString, Type.TUnsafe<"authors" | "books" | "channels" | "collections" | "following" | "games" | "home" | "realms" | "studios" | "subjects">]>>>;
    feedTuning: Type.TOptional<Type.TArray<Type.TObject<{
        id: Type.TUnion<[Type.TString, Type.TUnsafe<"authors" | "books" | "channels" | "collections" | "following" | "games" | "home" | "realms" | "studios" | "subjects">]>;
        more: Type.TArray<Type.TString>;
        less: Type.TArray<Type.TString>;
        keep: Type.TArray<Type.TString>;
        pause: Type.TOptional<Type.TObject<{
            phrases: Type.TArray<Type.TString>;
            until: Type.TInteger;
        }>>;
        variety: Type.TBoolean;
        learning: Type.TUnsafe<"off" | "private" | "shared">;
    }>>>;
}>;
export type SidebarSettings = Static<typeof sidebarSettingsSchema>;
export declare function isSidebarSettings(value: unknown): value is SidebarSettings;
