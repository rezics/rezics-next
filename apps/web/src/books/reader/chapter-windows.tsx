import type { ChapterSearchPage, ChapterPreparing } from '@rezics/client/chapter-discovery';
import { Button } from '@rezics/ui/shadcn/button';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { useEffect } from 'react';
import { m } from '../../paraglide/messages.js';

type Choice = ChapterSearchPage['labels'][number];
type Window<T> = { items: T[]; next: string | null; labels?: Choice[] };
export const pill = 'ui-touch-target h-auto min-w-0 max-w-full gap-1.5 py-1.5 whitespace-normal wrap-anywhere';

/** Follow at most two preparation continuations automatically. Ordinary pages always wait for the reader. */
export function useWindows<T>(
  key: unknown[],
  read: (cursor: string | null, signal: AbortSignal) => Promise<Window<T> | ChapterPreparing | null>,
  initial: string | null = null,
  enabled = true,
) {
  const query = useInfiniteQuery({
    enabled,
    queryKey: ['book-chapter-search', ...key, initial],
    initialPageParam: initial,
    queryFn: async ({ pageParam, signal }) => {
      const page = await read(pageParam, signal);
      if (!page || (page.next && page.next === pageParam)) throw new Error('Chapter search unavailable');
      return { ...page, cursor: pageParam };
    },
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
    getNextPageParam: ({ next }, _, __, seen) => (next && !seen.includes(next) ? next : undefined),
  });
  const pages = query.isError ? [] : (query.data?.pages ?? []);
  const last = pages.at(-1);
  const rows = pages.flatMap((page) =>
    'preparing' in page ? [] : page.items.map((item) => ({ item, cursor: page.cursor })),
  );
  const labels = pages.flatMap((page) => ('preparing' in page ? [] : (page.labels ?? [])));
  const preparing = !!last && 'preparing' in last;
  const advance = preparing && query.hasNextPage && pages.length <= 2;
  const { fetchNextPage, isFetching } = query;
  useEffect(() => {
    if (!advance || isFetching) return;
    const timer = setTimeout(() => void fetchNextPage({ cancelRefetch: false }), 150);
    return () => clearTimeout(timer);
  }, [advance, isFetching, fetchNextPage, last]);
  const busy = isFetching || advance;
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
      ) : busy ? (
        <span role="status">{m.discovery_loading()}</span>
      ) : more ? (
        <>
          {preparing && <span role="status">{m.book_chapter_search_preparing()}</span>}
          <Button type="button" size="sm" variant="ghost" className={pill} onClick={() => void query.fetchNextPage()}>
            <ChevronDown aria-hidden />
            {preparing ? m.book_chapter_search_continue() : m.disclosure_show_more()}
          </Button>
        </>
      ) : null}
    </div>
  );
  return { rows, labels, controls, busy, failed, preparing, more, empty: !busy && !failed && !more && !rows.length };
}
