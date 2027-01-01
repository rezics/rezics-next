import { AnswerSettings } from '../community/realm-community/answer-settings';
import { SortOption } from '@rezics/ui/sort-selector';
import { DiscussionToolbar, DiscussionSort, type DiscussionOrder } from './discussion-sort';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { useQuery, useQueryClient, type QueryKey, type UseQueryOptions } from '@tanstack/react-query';
import { Link, useLinkProps, useLoaderData, useLocation, useRouter } from '@tanstack/react-router';
import { GlobeIcon } from 'lucide-react';
import { useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import {
  browserObservation,
  browserSessionOwner,
  useReaderVisit,
  type BrowserObservationSnapshot,
} from '../reader/lifetime';
import type { VerificationConfig } from '../report/contract/contribution-actions';
import { useSession } from '../session/query';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { PageHeading } from '../shell/page-heading';
import { ReadingUpdateContext } from '../shell/reading-continuity';
import { fullDateTime, timeText } from './byline-time';
import { canSearchBoardReplies, discussionFilters, type DiscussionFiltersValue } from './discussion-filter-values';
import { DiscussionFilters } from './discussion-filters';
import { DiscussionActions } from './discussion-actions';
import { useDiscussionReplyRecovery } from './discussion-reply-recovery';
import { SelectionSearch } from './selection-search';
import { searchBoard } from './board-selection-search';
import { DiscussionPages } from './discussion-pages';
import { DiscussionRows } from './discussion-rows';
import { SavedDiscussions } from './saved-discussions';
import { useDiscussionRestoration, useDiscussionTrail } from './discussion-trail';
import { discussionWindowHref, type DiscussionPage, type DiscussionSearch } from './publication-discussions';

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

type DiscussionResult = { page: DiscussionPage; verification: VerificationConfig };
type BoardProps<Data extends DiscussionResult, Key extends QueryKey> = {
  discussionQuery(
    search: DiscussionSearch,
    reader: BrowserObservationSnapshot,
    entry: string | undefined,
  ): UseQueryOptions<Data, Error, Data, Key>;
};

export function GlobalDiscussionBoard<Data extends DiscussionResult, Key extends QueryKey>({
  discussionQuery,
}: BoardProps<Data, Key>) {
  const generation = useDiscussionRestoration();
  return <GlobalWindow key={generation} restored={generation > 0} discussionQuery={discussionQuery} />;
}

function GlobalWindow<Data extends DiscussionResult, Key extends QueryKey>({
  restored,
  discussionQuery,
}: BoardProps<Data, Key> & { restored: boolean }) {
  // Keep the rows, filters and order on the committed window until the new loader settles.
  const { search, entry } = useLoaderData({ from: '/discussions' });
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
  const received = isError || session.state === 'unavailable' ? 'unavailable' : page.state;
  const hrefForPage = (cursor?: string) => discussionWindowHref(locale, cursor ? { ...firstPage, cursor } : firstPage);
  const trail = useDiscussionTrail(
    JSON.stringify([hrefForPage(), reader.state, viewer?.id]),
    search.cursor,
    received === 'ready' && page.state === 'ready' ? page.next : null,
    () => {
      const active = client.getQueryState(options.queryKey);
      return (
        !updating &&
        received === 'ready' &&
        readers.getSnapshot() === reader &&
        active?.status === 'success' &&
        active.data === data &&
        active.dataUpdatedAt === dataUpdatedAt &&
        active.fetchStatus === 'idle' &&
        !active.isInvalidated
      );
    },
    !updating && page.state === 'ready' && !location.hash && !page.pinnedThreads.length && !page.threads.length
      ? hrefForPage
      : undefined,
  );
  const state = trail.pending ? 'loading' : received;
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
    loading: updating || isFetching || trail.pending,
  });
  const rowLinks =
    'a[data-content-item-link="discussion"], a[data-history-return-key^="answer-"], a[data-discussion-activity]';
  const pages =
    state === 'ready' && page.state === 'ready'
      ? {
          trail,
          href: hrefForPage,
          count: page.pinnedThreads.length + page.threads.length,
        }
      : null;
  useEffect(() => {
    if (updating || state === 'loading' || !region.current) return;
    const cursorChanged = trail.takeFocus();
    const returning = hash.startsWith('discussion-');
    if (!cursorChanged) {
      const restored = restoreHistoryReturnFocus(router, 'global-discussions', region.current, undefined, (id) => {
        const rows = region.current?.querySelectorAll<HTMLElement>(
          rowLinks + ', button[data-history-return-key^="unread-"]',
        );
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
                activityOrder={sort === 'active'}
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
