export type DynamicBuiltinCollectionKey = Readonly<{
    kind: 'everything';
}> | Readonly<{
    kind: 'liked';
}> | Readonly<{
    kind: 'state';
    profileId: string;
    stateSetId: string;
    stateId: string;
}>;
export type BuiltinCollectionKey = DynamicBuiltinCollectionKey | Readonly<{
    kind: 'favorites';
}>;
export declare function builtinCollectionId(ownerAccountId: string, key: BuiltinCollectionKey): string;
