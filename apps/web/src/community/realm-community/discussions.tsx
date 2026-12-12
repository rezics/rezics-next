import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation } from '@tanstack/react-router';
import { ContentItem } from '@rezics/ui/content-item';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ArrowLeft, UsersRound } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { FeedRows } from '../../features/feed/feed-results';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { browserObservation, useReaderVisit } from '../../reader/lifetime';
import { useSession } from '../../session/query';
import { PageHeading } from '../../shell/page-heading';
import { Byline } from '../../threads/byline';
import { threadLocation } from '../../threads/thread-href';
import { realmDiscussionsHref, realmPlace, type RealmDiscussionSearch } from './discussion-address';
import { useDiscoveryNavigation } from './discovery-navigation';
import type { RealmDiscussionPage } from './discussion-reader';
import { loadRealmDiscussions } from './discussion-server';
import { realmViewHref } from './views';

export function RealmDiscussions({ realmId, search }: { realmId: string; search: RealmDiscussionSearch }) {
  const client = useQueryClient();
  const session = useSession();
  const readers = browserObservation(client);
  const reader = useSyncExternalStore(readers.subscribe, readers.getSnapshot, readers.getServerSnapshot);
  const locale = getLocale();
  const location = useLocation();
  const entry = location.state.__TSR_key;
  const visit = useReaderVisit(JSON.stringify([realmId, location.publicHref, entry]), locale, getLocale);
  const viewer = reader.state === 'signed-in' ? reader.observation : undefined;
  const identified = viewer
    ? session.state === 'signed-in' && session.subject === viewer.subject
    : session.state === 'signed-out' && reader.state === 'signed-out';
  const { sort, cursor } = search;
  const queryKey = ['realm-discussions', realmId, locale, sort, cursor, entry, viewer?.subject, viewer?.id];
  const current = () => identified && readers.getSnapshot() === reader && visit.isCurrent();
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
        data: { realmId, locale, subject: viewer?.subject ?? null, sort, ...(cursor ? { cursor } : {}) },
        signal,
      });
      signal.throwIfAborted();
      if (!current() || (result.state === 'ready' && result.realmId !== realmId)) return { state: 'denied' };
      return result;
    },
  });

  const page: RealmDiscussionPage | { state: 'loading' } = !realmPlace(realmId)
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
    return current() && active?.data === query.data && active?.fetchStatus === 'idle' && !active.isInvalidated;
  }
  const navigation = useDiscoveryNavigation(
    JSON.stringify([realmId, viewer?.subject, viewer?.id]),
    resultCurrent,
    page.state !== 'loading',
  );
  const heading = m.rw_discover_all();
  const home = `/${locale}/realms/${realmId}`;
  const href = (order = sort, next?: string) => realmDiscussionsHref(locale, realmId, order, next);
  return (
    <div ref={navigation.root} className="mx-auto w-full max-w-3xl space-y-5 py-3">
      <header className="space-y-3">
        {page.state === 'ready' ? (
          <nav
            className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1"
            aria-label={m.realm_view_navigation()}
            onClick={navigation.visit}
            onAuxClick={navigation.guard}
            onContextMenu={navigation.guard}
          >
            <a
              className="inline-flex min-h-9 items-center gap-2 text-sm font-medium text-muted-foreground underline-offset-4 hover:underline pointer-coarse:min-h-11"
              href={home}
              data-history-return-key="realm"
            >
              <ArrowLeft aria-hidden="true" className="size-4 shrink-0" />
              <span className="wrap-anywhere">{page.realmTitle}</span>
            </a>
            {page.hasCatalogue ? (
              <a
                href={realmViewHref(home, 'categories')}
                data-history-return-key="characters"
                className={buttonVariants({ variant: 'ghost', size: 'sm', className: 'pointer-coarse:min-h-11' })}
              >
                <UsersRound aria-hidden="true" />
                {m.character_person_characters()}
              </a>
            ) : null}
          </nav>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PageHeading tabIndex={-1} data-history-return-heading data-discovery-heading="discussions">
            {heading}
          </PageHeading>
          {page.state === 'ready' || page.state === 'expired' ? (
            <nav aria-label={m.board_sort_label()} className="flex flex-wrap gap-1">
              {(['new', 'hot'] as const).map((option) => (
                <a
                  key={option}
                  href={href(option)}
                  data-history-return-key={option}
                  data-discovery-focus="discussions"
                  onClick={page.state === 'ready' ? navigation.visit : undefined}
                  aria-current={sort === option ? 'page' : undefined}
                  className={buttonVariants({ variant: sort === option ? 'secondary' : 'ghost' })}
                >
                  {option === 'new' ? m.board_sort_new() : m.board_sort_hot()}
                </a>
              ))}
            </nav>
          ) : null}
        </div>
      </header>
      {page.state === 'loading' ? <p role="status">{m.realm_shelf_loading()}</p> : null}
      {page.state === 'closed' ? <p role="status">{m.platform_closed_message()}</p> : null}
      {page.state === 'denied' ? <p role="status">{m.subject_view_unavailable()}</p> : null}
      {page.state === 'expired' ? (
        <div role="status" className="space-y-3">
          <p>{m.realm_shelf_stale()}</p>
          <a href={href()} className={buttonVariants({ variant: 'outline' })}>
            {m.board_directory_restart()}
          </a>
        </div>
      ) : null}
      {page.state === 'unavailable' ? (
        <div className="flex flex-wrap items-center gap-3" role="status">
          <span>{m.realm_shelf_unavailable()}</span>
          {session.state === 'unavailable' ? (
            <a href={href(sort, cursor)} className={buttonVariants({ variant: 'outline' })}>
              {m.realm_shelf_retry()}
            </a>
          ) : (
            <Button
              variant="outline"
              disabled={query.isFetching}
              onClick={() => {
                if (current()) void query.refetch();
              }}
            >
              {m.realm_shelf_retry()}
            </Button>
          )}
        </div>
      ) : null}
      {page.state === 'ready' ? (
        <section
          aria-label={heading}
          className="min-w-0 space-y-4"
          onClick={navigation.visit}
          onAuxClick={navigation.guard}
          onContextMenu={navigation.guard}
        >
          {page.pinnedThreads.length || page.threads.length ? (
            <FeedRows aria-label={heading}>
              {[...page.pinnedThreads, ...page.threads].map((thread, index) => (
                <ContentItem
                  key={thread.id}
                  primaryLinkDataSlot={thread.id}
                  title={thread.title ?? m.threads_untitled()}
                  href={threadLocation(locale, thread)}
                  metadata={
                    <Byline
                      locale={locale}
                      author={page.authors?.[thread.authorId]}
                      createdAt={thread.createdAt}
                      now={page.now}
                      showAuthor
                      size="sm"
                    />
                  }
                  state={
                    index < page.pinnedThreads.length ? (
                      <Badge variant="secondary">{m.board_pin_badge()}</Badge>
                    ) : undefined
                  }
                  preview={
                    thread.excerpt ? <p className="line-clamp-3 text-muted-foreground">{thread.excerpt}</p> : undefined
                  }
                />
              ))}
            </FeedRows>
          ) : (
            <p role="status" className="text-muted-foreground">
              {page.next
                ? m.board_threads_page_empty()
                : cursor
                  ? m.board_discussion_search_end()
                  : m.subject_threads_empty()}
            </p>
          )}
          {cursor || page.next ? (
            <nav aria-label={heading} className="flex flex-wrap justify-between gap-2">
              {cursor ? (
                <a
                  href={href()}
                  data-history-return-key="first"
                  data-discovery-focus="discussions"
                  className={buttonVariants({ variant: 'ghost' })}
                >
                  {m.realms_first_page()}
                </a>
              ) : null}
              {page.next ? (
                <a
                  data-history-return-key="next"
                  data-discovery-focus="discussions"
                  href={href(sort, page.next)}
                  className={buttonVariants({ variant: 'outline' })}
                >
                  {m.threads_next_page()}
                </a>
              ) : null}
            </nav>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
