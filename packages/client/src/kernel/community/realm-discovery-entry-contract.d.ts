import type { Static } from 'typebox';
import type { FollowingRealmActions, FollowingRealmDestination } from '../library/contract/presentation.ts';
export declare const RealmEntryAvatarSchema: import("typebox").TUnion<[import("typebox").TObject<{
    state: import("typebox").TLiteral<"available">;
    mediaId: import("typebox").TString;
    realmId: import("typebox").TString;
    format: import("typebox").TUnion<[import("typebox").TLiteral<"avif">, import("typebox").TLiteral<"webp">]>;
    width: import("typebox").TInteger;
}>, import("typebox").TObject<{
    state: import("typebox").TUnion<[import("typebox").TLiteral<"none">, import("typebox").TLiteral<"withheld">, import("typebox").TLiteral<"unavailable">]>;
}>]>;
export declare const RealmEntryPresentationSchema: import("typebox").TObject<{
    identity: import("typebox").TObject<{
        kind: import("typebox").TLiteral<"realm">;
        id: import("typebox").TString;
        name: import("typebox").TString;
    }>;
    avatar: import("typebox").TUnion<[import("typebox").TObject<{
        state: import("typebox").TLiteral<"available">;
        mediaId: import("typebox").TString;
        realmId: import("typebox").TString;
        format: import("typebox").TUnion<[import("typebox").TLiteral<"avif">, import("typebox").TLiteral<"webp">]>;
        width: import("typebox").TInteger;
    }>, import("typebox").TObject<{
        state: import("typebox").TUnion<[import("typebox").TLiteral<"none">, import("typebox").TLiteral<"withheld">, import("typebox").TLiteral<"unavailable">]>;
    }>]>;
}>;
export declare const RealmEntryFollowSchema: import("typebox").TUnion<[import("typebox").TObject<{
    state: import("typebox").TLiteral<"current">;
    following: import("typebox").TBoolean;
    action: import("typebox").TUnion<[import("typebox").TLiteral<"allowed">, import("typebox").TLiteral<"disabled">, import("typebox").TLiteral<"unavailable">, import("typebox").TLiteral<"sign-in">]>;
}>, import("typebox").TObject<{
    state: import("typebox").TUnion<[import("typebox").TLiteral<"sign-in">, import("typebox").TLiteral<"unavailable">]>;
}>]>;
export declare const RealmEntryRowSchema: import("typebox").TObject<{
    id: import("typebox").TString;
    destination: import("typebox").TUnion<[import("typebox").TObject<{
        kind: import("typebox").TLiteral<"realm">;
        realmId: import("typebox").TString;
        address: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    }>, import("typebox").TObject<{
        kind: import("typebox").TLiteral<"unavailable">;
    }>]>;
    entry: import("typebox").TUnion<[import("typebox").TLiteral<"allowed">, import("typebox").TLiteral<"disabled">, import("typebox").TLiteral<"unavailable">, import("typebox").TLiteral<"sign-in">]>;
    admission: import("typebox").TUnion<[import("typebox").TLiteral<"allowed">, import("typebox").TLiteral<"disabled">, import("typebox").TLiteral<"unavailable">, import("typebox").TLiteral<"sign-in">]>;
    follow: import("typebox").TUnion<[import("typebox").TObject<{
        state: import("typebox").TLiteral<"current">;
        following: import("typebox").TBoolean;
        action: import("typebox").TUnion<[import("typebox").TLiteral<"allowed">, import("typebox").TLiteral<"disabled">, import("typebox").TLiteral<"unavailable">, import("typebox").TLiteral<"sign-in">]>;
    }>, import("typebox").TObject<{
        state: import("typebox").TUnion<[import("typebox").TLiteral<"sign-in">, import("typebox").TLiteral<"unavailable">]>;
    }>]>;
}>;
export declare const RealmEntryPageSchema: import("typebox").TObject<{
    reader: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    rows: import("typebox").TArray<import("typebox").TObject<{
        id: import("typebox").TString;
        destination: import("typebox").TUnion<[import("typebox").TObject<{
            kind: import("typebox").TLiteral<"realm">;
            realmId: import("typebox").TString;
            address: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
        }>, import("typebox").TObject<{
            kind: import("typebox").TLiteral<"unavailable">;
        }>]>;
        entry: import("typebox").TUnion<[import("typebox").TLiteral<"allowed">, import("typebox").TLiteral<"disabled">, import("typebox").TLiteral<"unavailable">, import("typebox").TLiteral<"sign-in">]>;
        admission: import("typebox").TUnion<[import("typebox").TLiteral<"allowed">, import("typebox").TLiteral<"disabled">, import("typebox").TLiteral<"unavailable">, import("typebox").TLiteral<"sign-in">]>;
        follow: import("typebox").TUnion<[import("typebox").TObject<{
            state: import("typebox").TLiteral<"current">;
            following: import("typebox").TBoolean;
            action: import("typebox").TUnion<[import("typebox").TLiteral<"allowed">, import("typebox").TLiteral<"disabled">, import("typebox").TLiteral<"unavailable">, import("typebox").TLiteral<"sign-in">]>;
        }>, import("typebox").TObject<{
            state: import("typebox").TUnion<[import("typebox").TLiteral<"sign-in">, import("typebox").TLiteral<"unavailable">]>;
        }>]>;
    }>>;
}>;
export type RealmEntryPresentation = Static<typeof RealmEntryPresentationSchema>;
export type RealmEntryFollow = Static<typeof RealmEntryFollowSchema>;
export type RealmEntryRow = Static<typeof RealmEntryRowSchema>;
export type RealmEntryPage = Static<typeof RealmEntryPageSchema>;
/** Native observations stay inside the request. Bindings are never response fields. */
export type RealmEntryCard = Readonly<{
    id: string;
    address: string | null;
    title: string;
    description: string;
    binding: string;
    presentation: RealmEntryPresentation;
    destination: FollowingRealmDestination;
    actions: FollowingRealmActions;
}>;
