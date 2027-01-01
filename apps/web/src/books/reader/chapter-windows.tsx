import type { ChapterSearchPage, ChapterPreparing } from '@rezics/client/chapter-discovery';
import { Button } from '@rezics/ui/shadcn/button';
import { hashKey, useInfiniteQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { SearchProgress } from '../../search/search-window/progress';
import { m } from '../../paraglide/messages.js';

type Choice = ChapterSearchPage['labels'][number];
type Window<T> = { items: T[]; next: string | null; labels?: Choice[] };
export const pill = 'ui-touch-target h-auto min-w-0 max-w-full gap-1.5 py-1.5 whitespace-normal wrap-anywhere';

/** Follow preparation or empty windows until the first useful page. More matches remain a reader choice. */
export function useWindows<T>(
  key: unknown[],
  read: (cursor: string | null, signal: AbortSignal) => Promise<Window<T> | ChapterPreparing | null>,
  initial: string | null = null,
  enabled = true,
) {
  const queryKey = ['book-chapter-search', ...key, initial];
  const query = useInfiniteQuery({
    enabled,
    queryKey,
    initialPageParam: initial,
    queryFn: async ({ pageParam, signal }) => {
      const page = await read(pageParam, signal);
      if (!page || (page.next && page.next === pageParam)) throw new Error('Chapter search unavailable');
      return { ...page, cursor: pageParam };
    },
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 0,
    getNextPageParam: ({ next }, _, __, seen) => (next && !seen.includes(next) ? next : undefined),
  });
  const pages = query.isError ? [] : (query.data?.pages ?? []);
  const last = pages.at(-1);
  const rows = pages.flatMap((page) =>
    'preparing' in page ? [] : page.items.map((item) => ({ item, cursor: page.cursor })),
  );
  const labels = pages.flatMap((page) => ('preparing' in page ? [] : (page.labels ?? [])));
  const preparing = enabled && !!last && query.hasNextPage && ('preparing' in last || !last.items.length);
  const busy = query.isFetching || preparing;
  const failed = query.isError || (!!last?.next && !query.hasNextPage);
  const more = query.hasNextPage && !busy;
  const controls = (
    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground empty:hidden">
      {failed ? (
        <>
          <span role="status">{m.subject_section_failed()}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={pill}
            onClick={() => void (more ? query.fetchNextPage() : query.refetch())}
          >
            {m.subject_section_retry()}
          </Button>
        </>
      ) : preparing ? (
        <SearchProgress
          progress={<span role="status">{m.discovery_loading()}</span>}
          key={hashKey(queryKey)}
          receipt={last}
          limit={64}
          suspended={query.isFetching}
          read={() => void query.fetchNextPage({ cancelRefetch: false })}
        />
      ) : busy ? (
        <span role="status">{m.discovery_loading()}</span>
      ) : more ? (
        <Button type="button" size="sm" variant="ghost" className={pill} onClick={() => void query.fetchNextPage()}>
          <ChevronDown aria-hidden />
          {m.disclosure_show_more()}
        </Button>
      ) : null}
    </div>
  );
  return { rows, labels, controls, busy, failed, preparing, more, empty: !busy && !failed && !more && !rows.length };
}
