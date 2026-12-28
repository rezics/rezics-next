import type { KernelClient } from '@rezics/client';

type History = ReturnType<KernelClient['collections']>['metadata-history'];
export type CollectionMetadataHistoryPage = NonNullable<Awaited<ReturnType<History['get']>>['data']>;
export type CollectionMetadataHistoryChange = NonNullable<Awaited<ReturnType<ReturnType<History>['get']>>['data']>;
export type CollectionMetadataHistoryField = CollectionMetadataHistoryChange['changedFields'][number];
export type CollectionMetadataHistorySnapshot = CollectionMetadataHistoryChange['before'];

export type CollectionMetadataHistoryRead<T> = { state: 'available'; value: T } | { state: 'unavailable' };

export type CollectionMetadataHistoryPageInput = {
  collectionId: string;
  cursor: string | null;
  limit: number;
};

export type CollectionMetadataHistoryChangeInput = { collectionId: string; revision: number };

export type CollectionMetadataHistorySource = {
  readPage: (
    input: CollectionMetadataHistoryPageInput,
  ) => Promise<CollectionMetadataHistoryRead<CollectionMetadataHistoryPage>>;
  readChange: (
    input: CollectionMetadataHistoryChangeInput,
  ) => Promise<CollectionMetadataHistoryRead<CollectionMetadataHistoryChange>>;
};
