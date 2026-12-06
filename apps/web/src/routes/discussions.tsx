import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { ContentItem } from '@rezics/ui/content-item';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { FeedRows } from '../features/feed/feed-results';
import { kernelClient } from '../kernel/client';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { PageHeading } from '../shell/page-heading';
import { Byline } from '../threads/byline';
import { discussionSearch, readGlobalDiscussions, type DiscussionSearch } from '../threads/publication-discussions';
import { threadLocation } from '../threads/thread-href';

const readDiscussions = createServerFn({ method: 'GET' })
  .validator(discussionSearch)
  .handler(({ data }) => readGlobalDiscussions(kernelClient(), data, getRequest().signal));

const discussionQuery = (search: DiscussionSearch) =>
  queryOptions({
    queryKey: ['global-discussions', search.sort ?? 'new', search.cursor, getLocale()],
    queryFn: ({ signal }) => readDiscussions({ data: search, signal }),
    retry: false,
    refetchOnMount: false,
  });

export const Route = createFileRoute('/discussions')({
  validateSearch: discussionSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => context.queryClient.fetchQuery(discussionQuery(deps)),
  head: ({ match }) => pageHead({ title: m.board_directory_discussion() }, pageHeadContext(match.pathname)),
  component: GlobalDiscussions,
});

function GlobalDiscussions() {
  const search = Route.useSearch();
  const initial = Route.useLoaderData();
  const { data = initial, refetch, isFetching, isError } = useQuery(discussionQuery(search));
  const locale = getLocale();
  const sort = search.sort ?? 'new';
  const state = isError ? 'unavailable' : data.state;

  return (
    <section
      aria-labelledby="global-discussions-title"
      className="mx-auto w-full max-w-3xl space-y-6 py-3 text-foreground"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeading id="global-discussions-title">{m.board_directory_discussion()}</PageHeading>
        <Link to="/discussions/new/$placeId" params={{ placeId: PAGE_GLOBAL_CONTEXT }} className={buttonVariants()}>
          {m.board_start_thread()}
        </Link>
        <nav aria-label={m.board_sort_label()} className="flex gap-1">
          {(['new', 'hot'] as const).map((option) => (
            <Link
              key={option}
              to="/discussions"
              search={option === 'new' ? {} : { sort: option }}
              aria-current={sort === option ? 'page' : undefined}
              className={buttonVariants({ variant: sort === option ? 'secondary' : 'ghost' })}
            >
              {option === 'new' ? m.board_sort_new() : m.board_sort_hot()}
            </Link>
          ))}
        </nav>
      </div>
      {state === 'closed' ? <p role="status">{m.platform_closed_message()}</p> : null}
      {state === 'expired' ? (
        <p role="status">
          <Link to="/discussions" search={{ sort }} className="underline">
            {m.subject_relation_restart()}
          </Link>
        </p>
      ) : null}
      {state === 'unavailable' ? (
        <div className="flex flex-wrap items-center gap-2" role="status">
          <span>{m.subject_view_unavailable()}</span>
          <Button variant="outline" disabled={isFetching} onClick={() => void refetch()}>
            {m.subject_section_retry()}
          </Button>
        </div>
      ) : null}
      {state === 'ready' && data.state === 'ready' ? (
        <>
          {data.pinnedThreads.length + data.threads.length === 0 && !data.next ? (
            <p role="status" className="text-muted-foreground">
              {m.subject_threads_empty()}
            </p>
          ) : (
            <FeedRows aria-label={m.board_directory_discussion()}>
              {[
                ...data.pinnedThreads.map((thread) => ({ thread, pinned: true })),
                ...data.threads.map((thread) => ({ thread, pinned: false })),
              ].map(({ thread, pinned }) => (
                <ContentItem
                  key={thread.id}
                  title={thread.title ?? m.threads_untitled()}
                  href={threadLocation(locale, thread)}
                  metadata={
                    <Byline
                      locale={locale}
                      author={data.authors?.[thread.authorId]}
                      createdAt={thread.createdAt}
                      now={data.now}
                      showAuthor
                      size="sm"
                    />
                  }
                  state={pinned ? <Badge variant="secondary">{m.board_pin_badge()}</Badge> : undefined}
                  preview={thread.excerpt ? <p className="text-muted-foreground">{thread.excerpt}</p> : undefined}
                />
              ))}
            </FeedRows>
          )}
          {data.next ? (
            <Link
              to="/discussions"
              search={{ sort, cursor: data.next }}
              className={buttonVariants({ variant: 'outline' })}
            >
              {m.board_directory_next()}
            </Link>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
