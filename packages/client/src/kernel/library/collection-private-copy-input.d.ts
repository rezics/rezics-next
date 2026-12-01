export declare const COLLECTION_COPY_LIMIT = 10;
export type CollectionCopySelection = Readonly<{
    sourceRevision: number;
    memberIds: readonly string[];
}>;
export type CollectionPrivateCopy = CollectionCopySelection & Readonly<{
    sourceCollectionId: string;
    previewSha256: string;
}>;
export type CollectionCopyPreview = Readonly<{
    source: {
        id: string;
        revision: number;
        title: string;
    };
    members: {
        id: string;
        subjectId: string;
    }[];
    previewSha256: string;
}>;
export declare function parseCollectionCopySelection(input: CollectionCopySelection): CollectionCopySelection;
export declare function parseCollectionPrivateCopy(input: CollectionPrivateCopy): CollectionPrivateCopy;
