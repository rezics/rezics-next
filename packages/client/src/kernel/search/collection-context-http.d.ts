export declare const CollectionCuratorSchema: import("typebox").TUnion<[import("typebox").TObject<{
    state: import("typebox").TLiteral<"available">;
    id: import("typebox").TString;
    label: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
    destination: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
}>, import("typebox").TObject<{
    state: import("typebox").TLiteral<"unavailable">;
    reason: import("typebox").TUnion<[import("typebox").TLiteral<"deidentified">, import("typebox").TLiteral<"withheld">, import("typebox").TLiteral<"native_projection">]>;
}>]>;
export declare const CollectionPreviewSchema: import("typebox").TUnion<[import("typebox").TObject<{
    state: import("typebox").TLiteral<"available">;
    members: import("typebox").TArray<import("typebox").TUnion<[import("typebox").TObject<{
        id: import("typebox").TString;
        resource: import("typebox").TObject<{
            family: import("typebox").TEnum<["subject", "post", "thread", "realm", "zone", "collection", "conversation"]>;
            id: import("typebox").TString;
            threadId: import("typebox").TOptional<import("typebox").TString>;
            title: import("typebox").TUnion<[import("typebox").TString, import("typebox").TNull]>;
        }>;
    }>, import("typebox").TObject<{
        id: import("typebox").TString;
        subject: import("typebox").TObject<{
            id: import("typebox").TString;
            type: import("typebox").TString;
            types: import("typebox").TArray<import("typebox").TString>;
            label: import("typebox").TUnion<[import("typebox").TObject<{
                value: import("typebox").TString;
                language: import("typebox").TString;
            }>, import("typebox").TNull]>;
        }>;
    }>]>>;
    partial: import("typebox").TBoolean;
    truncated: import("typebox").TBoolean;
}>, import("typebox").TObject<{
    state: import("typebox").TLiteral<"empty">;
}>, import("typebox").TObject<{
    state: import("typebox").TLiteral<"withheld">;
}>, import("typebox").TObject<{
    state: import("typebox").TLiteral<"unavailable">;
}>]>;
export declare const FollowDiscoverySchema: import("typebox").TUnion<[import("typebox").TObject<{
    state: import("typebox").TLiteral<"signed-out">;
}>, import("typebox").TObject<{
    state: import("typebox").TLiteral<"unavailable">;
    reason: import("typebox").TUnion<[import("typebox").TLiteral<"identity">, import("typebox").TLiteral<"changed">, import("typebox").TLiteral<"native">]>;
}>, import("typebox").TObject<{
    state: import("typebox").TLiteral<"current">;
    accountId: import("typebox").TString;
    partition: import("typebox").TInteger;
    rows: import("typebox").TArray<import("typebox").TObject<{
        targetId: import("typebox").TString;
        targetType: import("typebox").TUnion<[import("typebox").TLiteral<"subject">, import("typebox").TLiteral<"collection">, import("typebox").TLiteral<"realm">]>;
        source: import("typebox").TString;
        following: import("typebox").TBoolean;
        actions: import("typebox").TObject<{
            follow: import("typebox").TBoolean;
            unfollow: import("typebox").TBoolean;
        }>;
    }>>;
}>]>;
