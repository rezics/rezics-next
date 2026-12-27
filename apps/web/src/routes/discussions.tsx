import { AnswerSettings } from '../community/realm-community/answer-settings';
import { SortOption } from '@rezics/ui/sort-selector';
import { DiscussionToolbar, DiscussionSort, type DiscussionOrder } from '../threads/discussion-sort';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, useLinkProps, useLocation, useRouter } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { GlobeIcon } from 'lucide-react';
import { useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { kernelClient } from '../kernel/client';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import {
  browserObservation,
  browserSessionOwner,
  useReaderVisit,
  type BrowserObservationSnapshot,
} from '../reader/lifetime';
import { useSession } from '../session/query';
import type { SessionEnv } from '../session/client';
import { discussionListReader } from '../threads/discussion-reader-session';
import { reportVerificationConfig } from '../report/verification-config';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { PageHeading } from '../shell/page-heading';
import { ReadingUpdateContext } from '../shell/reading-continuity';
import { fullDateTime, timeText } from '../threads/byline-time';
import {
  canSearchBoardReplies,
  discussionFilters,
  type DiscussionFiltersValue,
} from '../threads/discussion-filter-values';
import { DiscussionFilters } from '../threads/discussion-filters';
import { DiscussionActions } from '../threads/discussion-actions';
import { useDiscussionReplyRecovery } from '../threads/discussion-reply-recovery';
import { SelectionSearch } from '../threads/selection-search';
import { searchBoard } from '../threads/board-selection-search';
import { DiscussionPages } from '../threads/discussion-pages';
import { DiscussionRows } from '../threads/discussion-rows';
import { SavedDiscussions } from '../threads/saved-discussions';
import { useDiscussionRestoration, useDiscussionTrail } from '../threads/discussion-trail';
import {
  discussionSearch,
  discussionWindowHref,
  readGlobalDiscussions,
  type DiscussionSearch,
} from '../threads/publication-discussions';

const readDiscussions = createServerFn({ method: 'GET' })
  .validator((input: { search: DiscussionSearch; viewer: string | null }) => {
    if (input.viewer !== null && (typeof input.viewer !== 'string' || !input.viewer || input.viewer.length > 256))
      throw new TypeError('Invalid discussion reader');
    return { search: discussionSearch(input.search), viewer: input.viewer };
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const { env } = await import('cloudflare:workers');
    const verification = reportVerificationConfig(env as Parameters<typeof reportVerificationConfig>[0]);
    const reader = await discussionListReader(request, env as Partial<SessionEnv>, data.viewer);
    if (reader.kind !== 'ready') return { page: { state: 'unavailable' as const }, verification };
    return {
      page: await readGlobalDiscussions(kernelClient(undefined, reader.authorization), data.search, request.signal),
      verification,
    };
  });

function discussionQuery(search: DiscussionSearch, reader: BrowserObservationSnapshot, entry: string | undefined) {
  const viewer = reader.state === 'signed-in' ? reader.observation : null;
  return queryOptions({
    queryKey: ['global-discussions', getLocale(), search, entry, viewer, reader.state],
    queryFn: ({ signal }) => readDiscussions({ data: { search, viewer: viewer?.subject ?? null }, signal }),
    enabled: reader.state === 'signed-out' || reader.state === 'signed-in',
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
}

export const Route = createFileRoute('/discussions')({
  gcTime: 0,
  staticData: { publicCache: false, readingWindowSearch: /^(sort|query|replyStatus|questionsOnly|cursor)$/ },
  validateSearch: discussionSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps, location }) => {
    // Keep the committed list on screen during navigation. A cold visit waits for the browser reader.
    const reader = browserObservation(context.queryClient).getSnapshot();
    if (reader.state === 'signed-in' || reader.state === 'signed-out')
      await context.queryClient.prefetchQuery(discussionQuery(deps, reader, location.state.__TSR_key));
    return { search: deps, entry: location.state.__TSR_key };
  },
  head: ({ match }) => pageHead({ title: m.board_directory_discussion() }, pageHeadContext(match.pathname)),
  component: GlobalDiscussions,
});

function DiscussionSortLink({
  option,
  label,
  selected,
  filters,
}: {
  option: DiscussionOrder;
  label: string;
  selected: boolean;
  filters: DiscussionFiltersValue;
}) {
  const link = useLinkProps({
    to: '/discussions',
    search: { sort: option, ...filters },
    preload: false,
    resetScroll: false,
  });
  // Keep only the committed order current, even when filter values match across sort links.
  return (
    <SortOption link={<a {...link} />} selected={selected}>
      {label}
    </SortOption>
  );
}

function emptyResults(search: DiscussionSearch, next: string | null) {
  if (next) return m.board_discussion_search_sparse();
  if (search.cursor) return m.board_discussion_search_end();
  if (search.replyStatus && !search.query) return m.board_question_empty();
  return search.query ? m.board_discussion_search_open_empty() : m.board_discussion_search_empty();
}

function GlobalDiscussions() {
  const generation = useDiscussionRestoration();
  return <GlobalWindow key={generation} restored={generation > 0} />;
}

function GlobalWindow({ restored }: { restored: boolean }) {
  // Keep the rows, filters and order on the committed window until the new loader settles.
  const { search, entry } = Route.useLoaderData();
  const updating = useContext(ReadingUpdateContext);
  const client = useQueryClient();
  const location = useLocation();
  const session = useSession();
  const readers = browserObservation(client);
  const reader = useSyncExternalStore(readers.subscribe, readers.getSnapshot, readers.getServerSnapshot);
  const options = discussionQuery(search, reader, entry);
  const { data, dataUpdatedAt, refetch, isFetching, isError } = useQuery({ ...options, refetchOnMount: restored });
  const viewer = reader.state === 'signed-in' ? reader.observation : undefined;
  const identified = viewer
    ? session.state === 'signed-in' && session.subject === viewer.subject
    : reader.state === 'signed-out' && session.state === 'signed-out';
  const page = identified && data && !isFetching ? data.page : { state: 'loading' as const };
  const locale = getLocale();
  const sort = search.sort ?? 'new';
  const filters = discussionFilters(search);
  const filtered = !!(filters.query || filters.replyStatus || filters.questionsOnly);
  const firstPage = { sort, ...filters };
  const state = isError || session.state === 'unavailable' ? 'unavailable' : page.state;
  const retrying = isFetching && state === 'unavailable';
  useLoadingFeedback(retrying);
  const router = useRouter();
  const hash = location.hash.replace(/^#/, '');
  const region = useRef<HTMLElement>(null);
  const returnHref = discussionWindowHref(locale, search);
  // The window and both row groups share one reader. No marker or watch reads on mount.
  const owner = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const key = JSON.stringify([returnHref, location.state.__TSR_key, dataUpdatedAt, owner.revision, viewer?.id]);
  const visit = useReaderVisit(key, locale, getLocale);
  const isCurrent = () => {
    if (
      updating ||
      state !== 'ready' ||
      !identified ||
      (viewer && !session.csrfToken) ||
      owner.client !== client ||
      browserSessionOwner.getSnapshot() !== owner ||
      readers.getSnapshot() !== reader ||
      !visit.isCurrent()
    )
      return false;
    const active = client.getQueryState(options.queryKey);
    return (
      active?.status === 'success' &&
      active.fetchStatus === 'idle' &&
      !active.isInvalidated &&
      active.data === data &&
      active.dataUpdatedAt === dataUpdatedAt
    );
  };
  const rowOrigin = isCurrent() ? { key, isCurrent } : undefined;
  const [saved, setSaved] = useState<string>();
  const savedMessage = useRef<HTMLParagraphElement>(null);
  const editorVisit = JSON.stringify([location.state.__TSR_key, owner.revision, viewer?.id]);
  const showSaved = !!rowOrigin && saved === editorVisit;
  useEffect(() => {
    if (showSaved) savedMessage.current?.focus({ preventScroll: true });
  }, [showSaved]);
  const filterHref = (next: DiscussionFiltersValue) => discussionWindowHref(locale, { sort, ...next });
  const replyOrigin = canSearchBoardReplies(filters) ? rowOrigin : undefined;
  const replies = useDiscussionReplyRecovery({
    filters,
    href: filterHref,
    returnHref,
    reader,
    origin: replyOrigin,
    loading: updating || isFetching,
  });
  const trail = useDiscussionTrail(
    discussionWindowHref(locale, firstPage),
    search.cursor,
    state === 'ready' && page.state === 'ready' ? page.next : null,
    () => !updating && state === 'ready',
  );

  const rowLinks =
    'a[data-content-item-link="discussion"], a[data-history-return-key^="answer-"], a[data-discussion-activity]';
  const pages =
    state === 'ready' && page.state === 'ready'
      ? {
          trail,
          href: (cursor?: string) => discussionWindowHref(locale, cursor ? { ...firstPage, cursor } : firstPage),
          count: page.pinnedThreads.length + page.threads.length,
          nextLabel: filtered ? m.board_discussion_search_next() : m.board_directory_next(),
        }
      : null;
  useEffect(() => {
    if (updating || state === 'loading' || !region.current) return;
    const cursorChanged = trail.takeFocus();
    const returning = hash.startsWith('discussion-');
    if (!cursorChanged) {
      const restored = restoreHistoryReturnFocus(router, 'global-discussions', region.current, undefined, (id) => {
        const rows = region.current?.querySelectorAll<HTMLElement>(rowLinks);
        return (
          (rows && Array.from(rows).find((link) => (link.dataset.historyReturnKey ?? link.closest('li')?.id) === id)) ??
          region.current ??
          undefined
        );
      });
      if (restored || !returning) return;
    }
    const rows = region.current.querySelectorAll<HTMLElement>('[data-content-item-link="discussion"]');
    const target = returning ? [...rows].find((link) => link.closest('li')?.id === hash) : undefined;
    const destination = target ?? region.current;
    destination.focus({ preventScroll: true });
    // The opening-search preset can move into the header during this commit, removing a full row.
    // Align after layout settles, and only while the reader is still on this result.
    const frame = requestAnimationFrame(() => {
      if (document.activeElement === destination) {
        (target?.closest('li') ?? destination).scrollIntoView?.({ block: 'start' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [hash, returnHref, updating, router, state]);

  return (
    <div className="mx-auto w-full min-w-0 max-w-4xl py-3 text-foreground [overflow-wrap:anywhere]">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pb-2">
        <div className="min-w-0 space-y-1">
          <p className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
            <GlobeIcon aria-hidden="true" className="size-4" />
            {m.board_directory_global()}
          </p>
          <PageHeading id="global-discussions-title">{m.board_directory_discussion()}</PageHeading>
        </div>
        {state !== 'closed' ? (
          <DiscussionActions
            placeId={PAGE_GLOBAL_CONTEXT}
            placeTitle={m.board_directory_global()}
            returnTo={returnHref}
            ready={state === 'ready' && !updating}
          >
            <SavedDiscussions
              returnFor={(id) =>
                state === 'ready' &&
                page.state === 'ready' &&
                [...page.pinnedThreads, ...page.threads].some((row) => row.id === id)
                  ? { placeReturn: returnHref }
                  : undefined
              }
            />
          </DiscussionActions>
        ) : null}
      </header>
      {showSaved && (
        <p ref={savedMessage} onBlur={() => setSaved(undefined)} role="status" tabIndex={-1} className="mb-2 text-sm">
          {m.board_answer_saved()}
        </p>
      )}
      {rowOrigin && session?.state === 'signed-in' && session.subject && session.csrfToken && (
        <AnswerSettings
          key={rowOrigin.key}
          placeId={PAGE_GLOBAL_CONTEXT}
          viewerId={session.subject}
          csrfToken={session.csrfToken}
          isCurrent={rowOrigin.isCurrent}
          onSaved={(mode) => {
            const removeAnswered = mode === 'off' && filters.replyStatus === 'answered';
            if (removeAnswered || (search.cursor && (filters.replyStatus || sort === 'active'))) {
              const next = { ...filters };
              if (removeAnswered) delete next.replyStatus;
              void router.navigate({ href: filterHref(next), replace: true });
              return;
            }
            setSaved(editorVisit);
            void refetch();
          }}
        />
      )}
      {state !== 'closed' ? (
        <DiscussionToolbar
          className="border-b pb-1"
          filters={
            <DiscussionFilters
              origin={rowOrigin}
              value={filters}
              answersEnabled={state === 'ready' && page.state === 'ready' && page.answersEnabled}
              href={filterHref}
              locale={locale}
            />
          }
          sort={
            <DiscussionSort order={sort}>
              {(option, label) => (
                <DiscussionSortLink
                  key={option}
                  option={option}
                  label={label}
                  selected={option === sort}
                  filters={filters}
                />
              )}
            </DiscussionSort>
          }
        >
          {replyOrigin && page.state === 'ready' ? (
            <SelectionSearch
              intent="replies"
              initialText={replies.initialText}
              key={replyOrigin.key}
              read={(request) =>
                searchBoard({
                  ...request,
                  data: { ...request.data, placeId: PAGE_GLOBAL_CONTEXT, selection: { sort, ...filters } },
                })
              }
              viewerId={viewer?.subject ?? null}
              locale={locale}
              placeReturn={returnHref}
              isCurrent={replyOrigin.isCurrent}
            />
          ) : null}
          {state === 'ready' && page.state === 'ready' && page.rankRefreshedAt ? (
            <time
              dateTime={page.rankRefreshedAt}
              title={fullDateTime(page.rankRefreshedAt, locale)}
              className="py-2 text-xs text-muted-foreground"
            >
              {m.board_rank_refreshed({ time: timeText(page.rankRefreshedAt, page.now, locale) })}
            </time>
          ) : null}
          {pages && <DiscussionPages {...pages} top ranked={page.state === 'ready' && !!page.rankRefreshedAt} />}
        </DiscussionToolbar>
      ) : null}
      <section
        ref={region}
        onClick={(event) => {
          if (updating || !(event.target instanceof Element)) return;
          const link = event.target.closest<HTMLAnchorElement>(rowLinks);
          const id = link?.dataset.historyReturnKey ?? link?.closest('li')?.id;
          const href = link?.getAttribute('href');
          if (
            !link ||
            !id ||
            !href ||
            !rememberHistoryReturnFocus(router, 'global-discussions', event, undefined, { link, key: id })
          )
            return;
          event.preventDefault();
          void router.navigate({ href });
        }}
        tabIndex={-1}
        aria-busy={updating || retrying || state === 'loading'}
        aria-labelledby="global-discussions-title"
        className="min-w-0 scroll-mt-[calc(var(--shell-header-height,4rem)+4rem)] focus-visible:outline-2 focus-visible:outline-ring"
      >
        {state === 'loading' ? <p role="status">{m.realm_shelf_loading()}</p> : null}
        {state === 'closed' ? (
          <p className="py-6" role="status">
            {m.platform_closed_message()}
          </p>
        ) : null}
        {state === 'expired' ? (
          <div role="status" className="space-y-3 py-6">
            <p>{filtered ? m.board_discussion_search_restart_help() : m.rw_discussion_expired()}</p>
            <Link
              to="/discussions"
              search={firstPage}
              activeOptions={{ exact: true }}
              className={buttonVariants({
                variant: 'outline',
                className: 'ui-control',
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
              className="ui-control"
              variant="outline"
              disabled={isFetching}
              onClick={() => {
                region.current?.focus({ preventScroll: true });
                if (session.state === 'unavailable') window.location.reload();
                else void refetch();
              }}
            >
              {m.subject_section_retry()}
            </Button>
          </div>
        ) : null}
        {state === 'ready' && page.state === 'ready' && data ? (
          <>
            {filtered && page.pinnedThreads.length === 0 && page.threads.length === 0 ? (
              replies.empty(emptyResults(search, trail.next))
            ) : (
              <DiscussionRows
                key={returnHref}
                page={page}
                answeredOnly={search.replyStatus === 'answered'}
                returnHref={returnHref}
                verification={data.verification}
                actions={rowOrigin ? { reader: viewer?.subject ?? null, origin: rowOrigin } : null}
              />
            )}
            {pages && <DiscussionPages {...pages} />}
          </>
        ) : null}
      </section>
    </div>
  );
}
