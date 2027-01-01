import { useDiscussionRowReturn } from './discussion-row-return';
import { SortOption } from '@rezics/ui/sort-selector';
import { DiscussionToolbar, DiscussionSort } from '../../threads/discussion-sort';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useRouterState } from '@tanstack/react-router';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ArrowLeft, Shapes } from 'lucide-react';
import { useContext, useEffect, useRef, useSyncExternalStore } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { browserObservation, browserSessionOwner, useReaderVisit } from '../../reader/lifetime';
import { useSession } from '../../session/query';
import { PageHeading } from '../../shell/page-heading';
import { ReadingUpdateContext } from '../../shell/reading-continuity';
import {
  canSearchBoardReplies,
  discussionFilters,
  type DiscussionFiltersValue,
} from '../../threads/discussion-filter-values';
import { DiscussionFilters } from '../../threads/discussion-filters';
import { DiscussionActions } from '../../threads/discussion-actions';
import { DiscussionRows } from '../../threads/discussion-rows';
import { DiscussionPages } from '../../threads/discussion-pages';
import { useDiscussionReplyRecovery } from '../../threads/discussion-reply-recovery';
import { SelectionSearch } from '../../threads/selection-search';
import { searchBoard } from '../../threads/board-selection-search';
import { useDiscussionRestoration, useDiscussionTrail } from '../../threads/discussion-trail';
import { realmDiscussionsHref, realmPlace, type RealmDiscussionSearch } from './discussion-address';
import { useDiscoveryNavigation } from './discovery-navigation';
import type { RealmDiscussionPage } from './discussion-reader';
import { loadRealmDiscussions } from './discussion-server';
import { realmReference } from '../realm-place';
import { realmViewHref } from './views';

type RealmList = { realmId: string; search: RealmDiscussionSearch };

export function RealmDiscussions(props: RealmList) {
  const generation = useDiscussionRestoration();
  return <RealmWindow key={generation} {...props} />;
}

function RealmWindow({ realmId, search }: RealmList) {
  const client = useQueryClient();
  const session = useSession();
  const updating = useContext(ReadingUpdateContext);
  const owner = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const readers = browserObservation(client);
  const reader = useSyncExternalStore(readers.subscribe, readers.getSnapshot, readers.getServerSnapshot);
  const locale = getLocale();
  const location = useLocation();
  const entry = location.state.__TSR_key;
  // During retained navigation the new history entry can still be paired with the previous match's cursor.
  const changingWindow = useRouterState({
    select: ({ resolvedLocation }) =>
      updating && (resolvedLocation?.publicHref !== location.publicHref || resolvedLocation?.state.__TSR_key !== entry),
  });
  const visit = useReaderVisit(JSON.stringify([realmId, location.publicHref, entry]), locale, getLocale);
  const viewer = reader.state === 'signed-in' ? reader.observation : undefined;
  const identified = viewer
    ? session.state === 'signed-in' && session.subject === viewer.subject
    : session.state === 'signed-out' && reader.state === 'signed-out';
  const { sort = 'new', cursor } = search;
  const filters = discussionFilters(search);
  const filtered = !!(filters.query || filters.replyStatus || filters.questionsOnly);
  const queryKey = [
    'realm-discussions',
    realmId,
    locale,
    sort,
    filters.query,
    filters.replyStatus,
    filters.questionsOnly,
    cursor,
    entry,
    viewer?.subject,
    viewer?.id,
  ];
  const current = () => !changingWindow && identified && readers.getSnapshot() === reader && visit.isCurrent();
  const enabled = realmPlace(realmId) && !search.expired && current();
  const query = useQuery({
    queryKey,
    enabled,
    gcTime: 0,
    retry: false,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    queryFn: async ({ signal }): Promise<RealmDiscussionPage> => {
      if (!current()) return { state: 'denied' };
      const result = await loadRealmDiscussions({
        data: { realmId, locale, subject: viewer?.subject ?? null, sort, ...filters, ...(cursor ? { cursor } : {}) },
        signal,
      });
      signal.throwIfAborted();
      if (!current() || (result.state === 'ready' && result.realmId !== realmId)) return { state: 'denied' };
      return result;
    },
  });

  const received: RealmDiscussionPage | { state: 'loading' } = !realmPlace(realmId)
    ? { state: 'denied' }
    : search.expired
      ? { state: 'expired' }
      : session.state === 'unavailable' || query.isError
        ? { state: 'unavailable' }
        : !enabled || query.isPending || query.isFetching
          ? { state: 'loading' }
          : query.data;
  function resultCurrent() {
    const active = client.getQueryState(queryKey);
    return (
      current() &&
      active?.status === 'success' &&
      active.data === query.data &&
      active.fetchStatus === 'idle' &&
      !active.isInvalidated
    );
  }
  const href = (order = search.sort, next?: string) => realmDiscussionsHref(locale, realmId, order, next, filters);
  const hrefForPage = (next?: string) => href(search.sort, next);
  const trail = useDiscussionTrail(
    JSON.stringify([href(), reader.state, viewer?.id]),
    cursor,
    received.state === 'ready' ? received.next : null,
    resultCurrent,
    !updating &&
      received.state === 'ready' &&
      !location.hash &&
      !received.pinnedThreads.length &&
      !received.threads.length
      ? hrefForPage
      : undefined,
  );
  const page = trail.pending ? { state: 'loading' as const } : received;
  const rowOrigin =
    page.state === 'ready' && !updating && owner.client === client && resultCurrent()
      ? {
          key: JSON.stringify([queryKey, location.publicHref, query.dataUpdatedAt, owner.revision]),
          isCurrent: () =>
            browserSessionOwner.getSnapshot() === owner &&
            resultCurrent() &&
            client.getQueryState(queryKey)?.dataUpdatedAt === query.dataUpdatedAt,
        }
      : undefined;
  const realmOwner = JSON.stringify([realmId, viewer?.subject, viewer?.id]);
  const navigation = useDiscoveryNavigation(realmOwner, resultCurrent, page.state !== 'loading');
  const { root } = navigation;
  useDiscussionRowReturn(root, page.state === 'ready');
  const heading = m.rw_discover_all();
  const home = `/${locale}/realms/${realmId}`;
  const returnHref = href(search.sort, cursor);
  const filterHref = (next: DiscussionFiltersValue) =>
    realmDiscussionsHref(locale, realmId, search.sort, undefined, next);
  const replyOrigin = canSearchBoardReplies(filters) && (!viewer || session.csrfToken) ? rowOrigin : undefined;
  const replies = useDiscussionReplyRecovery({
    filters,
    href: filterHref,
    returnHref,
    reader,
    origin: replyOrigin,
    loading: updating || page.state === 'loading',
  });
  const pages =
    page.state === 'ready'
      ? {
          trail,
          href: hrefForPage,
          count: page.pinnedThreads.length + page.threads.length,
        }
      : null;
  const results = useRef<HTMLElement>(null);
  useEffect(() => {
    if (page.state !== 'ready' || !results.current || !trail.takeFocus()) return;
    results.current.scrollIntoView({ block: 'start' });
    results.current.focus({ preventScroll: true });
  }, [entry, page.state]);
  function emptyLabel(hasNext: boolean) {
    if (hasNext) return filtered ? m.board_discussion_search_sparse() : m.board_threads_page_empty();
    if (cursor) return m.board_discussion_search_end();
    if (filters.query) return m.board_discussion_search_open_empty();
    if (filters.replyStatus) return m.board_question_empty();
    return filters.questionsOnly ? m.home_questions_empty() : m.subject_threads_empty();
  }
  return (
    <div ref={root} className="mx-auto w-full max-w-3xl space-y-1 py-3">
      <header className="space-y-2">
        {page.state === 'ready' ? (
          <nav
            className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1"
            aria-label={m.realm_view_navigation()}
            onClick={navigation.visit}
            onAuxClick={navigation.guard}
            onContextMenu={navigation.guard}
          >
            <a
              className="ui-touch-target inline-flex min-h-9 min-w-0 max-w-full items-center gap-2 text-sm font-medium text-muted-foreground underline-offset-4 hover:underline"
              href={home}
              data-history-return-key="realm"
            >
              <ArrowLeft aria-hidden="true" className="size-4 shrink-0" />
              <span className="min-w-0 wrap-anywhere">
                <bdi>{page.realmTitle}</bdi>{' '}
                <bdi dir="ltr" className="inline-block max-w-full">
                  {realmReference(realmId, page.realmAddress)}
                </bdi>
              </span>
            </a>
            {page.hasCatalogue ? (
              <a
                href={realmViewHref(home, 'categories')}
                data-history-return-key="categories"
                className={buttonVariants({ variant: 'ghost', size: 'sm', className: 'ui-control-sm' })}
              >
                <Shapes aria-hidden="true" />
                {m.realm_view_categories()}
              </a>
            ) : null}
          </nav>
        ) : null}
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <PageHeading tabIndex={-1} data-history-return-heading data-discovery-heading="discussions">
            {heading}
          </PageHeading>
          {page.state === 'ready' ? (
            <DiscussionActions
              placeId={realmId}
              placeTitle={`${page.realmTitle} · ${realmReference(realmId, page.realmAddress)}`}
              returnTo={returnHref}
              current={resultCurrent}
              ready
            />
          ) : null}
        </div>
        <DiscussionToolbar
          filters={
            page.state === 'ready' ? (
              <DiscussionFilters
                origin={rowOrigin}
                locale={locale}
                value={filters}
                answersEnabled={page.questions !== undefined}
                href={filterHref}
              />
            ) : null
          }
          sort={
            page.state === 'ready' || page.state === 'expired' ? (
              <DiscussionSort order={sort}>
                {(option, label) => (
                  <SortOption
                    key={option}
                    selected={sort === option}
                    link={
                      <a
                        href={href(option)}
                        data-history-return-key={option}
                        data-discovery-focus="discussions"
                        onClick={page.state === 'ready' ? navigation.visit : undefined}
                      />
                    }
                  >
                    {label}
                  </SortOption>
                )}
              </DiscussionSort>
            ) : null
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
                  data: { ...request.data, placeId: realmId, selection: { sort, ...filters } },
                })
              }
              viewerId={viewer?.subject ?? null}
              locale={locale}
              placeReturn={returnHref}
              isCurrent={replyOrigin.isCurrent}
            />
          ) : null}
        </DiscussionToolbar>
      </header>
      {page.state === 'loading' ? <p role="status">{m.realm_shelf_loading()}</p> : null}
      {page.state === 'closed' ? <p role="status">{m.platform_closed_message()}</p> : null}
      {page.state === 'denied' ? <p role="status">{m.subject_view_unavailable()}</p> : null}
      {page.state === 'expired' ? (
        <div role="status" className="space-y-3">
          <p>{filtered ? m.board_discussion_search_restart_help() : m.realm_shelf_stale()}</p>
          <a href={href()} className={buttonVariants({ variant: 'outline', className: 'ui-control' })}>
            {m.board_directory_restart()}
          </a>
        </div>
      ) : null}
      {page.state === 'unavailable' ? (
        <div className="flex flex-wrap items-center gap-3" role="status">
          <span>{m.realm_shelf_unavailable()}</span>
          {session.state === 'unavailable' ? (
            <a href={returnHref} className={buttonVariants({ variant: 'outline', className: 'ui-control' })}>
              {m.realm_shelf_retry()}
            </a>
          ) : (
            <Button
              className="ui-control"
              variant="outline"
              disabled={query.isFetching}
              onClick={() => {
                if (current()) void query.refetch();
              }}
            >
              {m.realm_shelf_retry()}
            </Button>
          )}
          {filtered ? (
            <a
              href={realmDiscussionsHref(locale, realmId, search.sort)}
              className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
            >
              {m.board_discussion_reset()}
            </a>
          ) : null}
        </div>
      ) : null}
      {page.state === 'ready' ? (
        <section
          aria-label={heading}
          ref={results}
          tabIndex={-1}
          className="min-w-0 scroll-mt-[calc(var(--shell-header-height,4rem)+4rem)] border-t focus-visible:outline-2 focus-visible:outline-ring"
          onClick={navigation.visit}
          onAuxClick={navigation.guard}
          onContextMenu={navigation.guard}
        >
          {page.pinnedThreads.length || page.threads.length ? (
            <DiscussionRows
              key={returnHref}
              realmOwner={realmOwner}
              activityOrder={sort === 'active'}
              answeredOnly={filters.replyStatus === 'answered'}
              page={page}
              returnHref={returnHref}
              actions={rowOrigin ? { reader: viewer?.subject ?? null, origin: rowOrigin } : null}
            />
          ) : (
            replies.empty(emptyLabel(!!trail.next))
          )}
          {pages && <DiscussionPages {...pages} />}
        </section>
      ) : null}
    </div>
  );
}
