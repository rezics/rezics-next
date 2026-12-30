import type { KernelClient, ReadingPageResponse } from '@rezics/client';

type AccountsRead = NonNullable<Awaited<ReturnType<KernelClient['accounts']['get']>>['data']>;

type LiveReadingAuthor = Exclude<ReadingPageResponse['authors']['items'][number], { state: 'deleted' }>;

export type PageAuthor = AccountsRead['accounts'][number] | (LiveReadingAuthor & { state?: never; kind?: never });
export type PageAuthors = Record<string, PageAuthor> | null;
