import type { KernelClient } from '@rezics/client';

type Page = NonNullable<Awaited<ReturnType<KernelClient['collections']['get']>>['data']>;
export type CollectionPreview = Required<Pick<Page['collections'][number], 'previewMembers' | 'previewStatus'>>;

/** Opt-in preview lists share the native 100-raw-key budget across at most 20 parents. */
export const COLLECTION_PREVIEW_PAGE_LIMIT = 20;
