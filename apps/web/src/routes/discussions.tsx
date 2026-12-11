import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useLinkProps, useLocation } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { ArrowRightIcon, ClockIcon, FlameIcon, GlobeIcon, PlusIcon } from 'lucide-react';
import { useContext, useEffect, useRef } from 'react';
import { kernelClient } from '../kernel/client';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { reportVerificationConfig } from '../report/verification-config';
import { AccountActionDialog } from '../session/account-action-dialog';
import { useSession } from '../session/query';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { PageHeading } from '../shell/page-heading';
import { ReadingUpdateContext } from '../shell/reading-continuity';
import { fullDateTime, timeText } from '../threads/byline-time';
import { DiscussionRows } from '../threads/discussion-rows';
import {
  discussionSearch,
  discussionWindowHref,
  readGlobalDiscussions,
  type DiscussionSearch,
} from '../threads/publication-discussions';

const readDiscussions = createServerFn({ method: 'GET' })
  .validator(discussionSearch)
  .handler(async ({ data }) => {
    const { env } = await import('cloudflare:workers');
    return {
      page: await readGlobalDiscussions(kernelClient(), data, getRequest().signal),
      verification: reportVerificationConfig(env as Parameters<typeof reportVerificationConfig>[0]),
    };
  });

const discussionQuery = (search: DiscussionSearch) =>
  queryOptions({
    queryKey: ['global-discussions', search.sort ?? 'new', search.cursor, getLocale()],
    queryFn: ({ signal }) => readDiscussions({ data: search, signal }),
    retry: false,
    refetchOnMount: false,
  });

export const Route = createFileRoute('/discussions')({
  staticData: { readingWindowSearch: /^(sort|cursor)$/ },
  validateSearch: discussionSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => ({
    search: deps,
    result: await context.queryClient.fetchQuery(discussionQuery(deps)),
  }),
  head: ({ match }) => pageHead({ title: m.board_directory_discussion() }, pageHeadContext(match.pathname)),
  component: GlobalDiscussions,
});

function StartDiscussion() {
  const session = useSession();
  const label = (
    <>
      <PlusIcon aria-hidden="true" />
      {m.board_start_thread()}
    </>
  );
  const className = 'h-auto min-h-10 max-w-full whitespace-normal pointer-coarse:min-h-11';
  return session.state === 'signed-out' ? (
    <AccountActionDialog
      returnTo={`/${getLocale()}/discussions/new/${PAGE_GLOBAL_CONTEXT}`}
      trigger={<Button className={className}>{label}</Button>}
    />
  ) : (
    <Link
      to="/discussions/new/$placeId"
      params={{ placeId: PAGE_GLOBAL_CONTEXT }}
      className={buttonVariants({ className })}
    >
      {label}
    </Link>
  );
}

function DiscussionSortLink({ option, selected }: { option: 'new' | 'hot'; selected: boolean }) {
  const Icon = option === 'new' ? ClockIcon : FlameIcon;
  const link = useLinkProps({
    to: '/discussions',
    search: option === 'new' ? {} : { sort: option },
    preload: false,
    resetScroll: false,
  });
  // The router's partial search match would also mark the empty New search current on Hot.
  return (
    <a
      {...link}
      aria-current={selected ? 'page' : undefined}
      className={buttonVariants({
        variant: 'ghost',
        className:
          'min-h-11 rounded-none border-b-2 border-transparent text-muted-foreground aria-[current=page]:border-primary aria-[current=page]:text-foreground',
      })}
    >
      <Icon aria-hidden="true" />
      {option === 'new' ? m.board_sort_new() : m.board_sort_hot()}
    </a>
  );
}

function GlobalDiscussions() {
  // Keep both the rows and their selected sort tied to the committed window until the new loader settles.
  const { search, result } = Route.useLoaderData();
  const updating = useContext(ReadingUpdateContext);
  const { data = result, refetch, isFetching, isError } = useQuery(discussionQuery(search));
  const page = data.page;
  const locale = getLocale();
  const sort = search.sort ?? 'new';
  const state = isError ? 'unavailable' : page.state;
  const retrying = isFetching && state === 'unavailable';
  useLoadingFeedback(retrying);
  const hash = useLocation({ select: (location) => location.hash.replace(/^#/, '') });
  const region = useRef<HTMLElement>(null);
  const previous = useRef({ sort, cursor: search.cursor });
  const returnHref = discussionWindowHref(locale, search);

  useEffect(() => {
    if (updating || !region.current) return;
    const cursorChanged = previous.current.sort === sort && previous.current.cursor !== search.cursor;
    previous.current = { sort, cursor: search.cursor };
    const returning = hash.startsWith('discussion-');
    if (!returning && !cursorChanged) return;
    const rows = region.current.querySelectorAll<HTMLElement>('[data-content-item-link="discussion"]');
    const target = returning ? [...rows].find((link) => link.closest('li')?.id === hash) : undefined;
    const destination = target ?? region.current;
    (target?.closest('li') ?? destination).scrollIntoView?.({ block: 'start' });
    destination.focus({ preventScroll: true });
  }, [hash, returnHref, updating]);

  return (
    <section
      aria-labelledby="global-discussions-title"
      className="mx-auto w-full min-w-0 max-w-4xl py-3 text-foreground [overflow-wrap:anywhere]"
    >
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 pb-4">
        <div className="min-w-0 space-y-1">
          <p className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
            <GlobeIcon aria-hidden="true" className="size-4" />
            {m.board_directory_global()}
          </p>
          <PageHeading id="global-discussions-title">{m.board_directory_discussion()}</PageHeading>
        </div>
        {state === 'closed' ? null : <StartDiscussion />}
      </header>
      <div className="flex flex-wrap items-center justify-between gap-x-4 border-b">
        <nav aria-label={m.board_sort_label()} className="flex gap-1">
          <DiscussionSortLink option="new" selected={sort === 'new'} />
          <DiscussionSortLink option="hot" selected={sort === 'hot'} />
        </nav>
        {state === 'ready' && page.state === 'ready' && page.rankRefreshedAt ? (
          <time
            dateTime={page.rankRefreshedAt}
            title={fullDateTime(page.rankRefreshedAt, locale)}
            className="py-2 text-xs text-muted-foreground"
          >
            {m.board_rank_refreshed({ time: timeText(page.rankRefreshedAt, page.now, locale) })}
          </time>
        ) : null}
      </div>
      <section
        ref={region}
        tabIndex={-1}
        aria-busy={updating || retrying}
        aria-label={m.board_directory_discussion()}
        className="min-w-0 scroll-mt-24 focus-visible:outline-2 focus-visible:outline-ring"
      >
        {state === 'closed' ? (
          <p className="py-6" role="status">
            {m.platform_closed_message()}
          </p>
        ) : null}
        {state === 'expired' ? (
          <div role="status" className="space-y-3 py-6">
            <p>{m.rw_discussion_expired()}</p>
            <Link
              to="/discussions"
              search={{ sort }}
              activeOptions={{ exact: true }}
              className={buttonVariants({
                variant: 'outline',
                className: 'h-auto min-h-11 max-w-full whitespace-normal',
              })}
            >
              {m.board_directory_restart()}
            </Link>
          </div>
        ) : null}
        {state === 'unavailable' ? (
          <div className="flex flex-wrap items-center gap-3 py-6" role="status">
            <span>{m.rw_discussion_unavailable()}</span>
            <Button
              variant="outline"
              disabled={isFetching}
              onClick={() => {
                region.current?.focus({ preventScroll: true });
                void refetch();
              }}
            >
              {m.subject_section_retry()}
            </Button>
          </div>
        ) : null}
        {state === 'ready' && page.state === 'ready' ? (
          <>
            <DiscussionRows key={returnHref} page={page} returnHref={returnHref} verification={data.verification} />
            {page.next || search.cursor ? (
              <nav
                aria-label={m.rw_discussion_pages()}
                className="flex flex-wrap items-center justify-between gap-2 border-t py-4"
              >
                {search.cursor ? (
                  <Link
                    to="/discussions"
                    search={{ sort }}
                    activeOptions={{ exact: true }}
                    className={buttonVariants({
                      variant: 'ghost',
                      className: 'min-h-11 h-auto whitespace-normal max-w-full',
                    })}
                  >
                    {m.board_directory_restart()}
                  </Link>
                ) : null}
                {page.next ? (
                  <Link
                    to="/discussions"
                    search={{ sort, cursor: page.next }}
                    className={buttonVariants({
                      variant: 'outline',
                      className: 'ms-auto h-auto min-h-11 max-w-full whitespace-normal',
                    })}
                  >
                    {m.board_directory_next()}
                    <ArrowRightIcon aria-hidden="true" className="rtl:rotate-180" />
                  </Link>
                ) : null}
              </nav>
            ) : null}
          </>
        ) : null}
      </section>
    </section>
  );
}
