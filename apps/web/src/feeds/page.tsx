import { Button } from '@rezics/ui/shadcn/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Building2,
  ChevronRight,
  Copy,
  Gamepad2,
  Layers,
  Library,
  MessagesSquare,
  Pencil,
  PenLine,
  Pin,
  Plus,
  Radio,
  RefreshCw,
  Rss,
} from 'lucide-react';
import { useRouter } from '@tanstack/react-router';
import { useContext, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useOperationAdmission, useReaderCurrentOrigin } from '../session/reader';
import { websiteSignInHref } from '../session/return-target';
import { PageHeading } from '../shell/page-heading';
import { ShellPathLink } from '../shell/path-link';
import { SidebarContext } from '../shell/sidebar-controls';
import { FeedEditor, type Edit } from './editor';
import {
  eventLabel,
  feedPath,
  feedsFor,
  isPreset,
  preset,
  saveDefinition,
  sourceLabel,
  type Activity,
  type FeedDefinition,
  type FeedSource,
} from './model';
import { PageSort, compareDates } from '../features/feed/page-sort';
import { useFeed, type ActivityOrder, type FeedReturn } from './use-feed';

const icons = {
  channels: Radio,
  books: BookOpen,
  games: Gamepad2,
  studios: Building2,
  authors: PenLine,
  realms: MessagesSquare,
  collections: Library,
  subjects: Layers,
};
const operations = ['follow.list'] as const;

function PinFeed({ feed }: { feed: FeedDefinition }) {
  const { busy, settings, save } = useContext(SidebarContext);
  if (!save) return null;
  const label = feed.pinned ? m.feeds_unpin() : m.feeds_pin();
  const full = (settings.feeds?.length ?? 0) >= 32 && !settings.feeds?.some((item) => item.id === feed.id);
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      title={full ? m.feeds_limit() : label}
      aria-label={label + ' · ' + feed.title}
      aria-pressed={feed.pinned}
      disabled={busy || full}
      onClick={() => void save(saveDefinition(settings, feed.id, { ...feed, pinned: !feed.pinned }))}
    >
      <Pin aria-hidden className={feed.pinned ? 'fill-current' : 'text-muted-foreground'} />
    </Button>
  );
}

function Description({ feed, linkCollection }: { feed: FeedDefinition; linkCollection?: boolean }) {
  const fromMembers = feed.collectionSources ?? [];
  const fromFollows = feed.sources.filter((kind) => !fromMembers.some((member) => member === kind));
  if (
    !linkCollection &&
    isPreset(feed.id) &&
    feed.title === preset(feed.id).title &&
    !fromMembers.length &&
    feed.sources.length === 1 &&
    feed.sources[0] === feed.id
  ) {
    return (
      <span className="block text-sm font-normal text-muted-foreground">{feed.events.map(eventLabel).join(' · ')}</span>
    );
  }
  const members = m.feeds_from_collection({ sources: fromMembers.map(sourceLabel).join(' · ') });
  return (
    <span className="block text-sm font-normal text-muted-foreground">
      {fromFollows.length > 0 && (
        <span>
          {m.library_following_heading()} · {fromFollows.map(sourceLabel).join(' · ')}
        </span>
      )}
      {fromMembers.length > 0 && (
        <span>
          {fromFollows.length > 0 ? ' + ' : ''}
          {linkCollection && feed.collectionId ? (
            <a className="underline underline-offset-2" href={'/' + getLocale() + '/collections/' + feed.collectionId}>
              {members}
            </a>
          ) : (
            members
          )}
        </span>
      )}
      <span className="mt-0.5 block text-xs">{feed.events.map(eventLabel).join(' · ')}</span>
    </span>
  );
}

function Directory({ feeds, edit }: { feeds: FeedDefinition[]; edit: (value: Edit) => void }) {
  const { save, busy } = useContext(SidebarContext);
  const locale = getLocale();
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <PageHeading>{m.feeds_title()}</PageHeading>
        {save && (
          <Button
            disabled={busy}
            onClick={() =>
              edit({ mode: 'new', feed: { id: crypto.randomUUID(), title: '', sources: [], events: [], pinned: true } })
            }
          >
            <Plus aria-hidden />
            {m.feeds_new()}
          </Button>
        )}
      </header>
      <p className="mt-2 text-sm text-muted-foreground">{m.feeds_intro()}</p>
      {[false, true].map((builtin) => {
        const rows = feeds.filter((feed) => isPreset(feed.id) === builtin);
        return (
          rows.length > 0 && (
            <section key={String(builtin)} className="mt-7">
              <h2 className="border-b pb-2 text-sm font-medium text-muted-foreground">
                {builtin ? m.feeds_presets() : m.feeds_mine()}
              </h2>
              <ul className="divide-y">
                {rows.map((feed) => {
                  const Icon = isPreset(feed.id) ? icons[feed.id] : Rss;
                  const path = feedPath(feed.id);
                  return (
                    <li key={feed.id} className="flex min-w-0 items-center gap-2">
                      <ShellPathLink
                        path={path}
                        href={'/' + locale + path}
                        className="group flex min-w-0 flex-1 items-center gap-3 py-4"
                      >
                        <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                        <span className="min-w-0 flex-1 font-medium wrap-anywhere">
                          <bdi className="group-hover:underline">{feed.title}</bdi>
                          <Description feed={feed} />
                        </span>
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden />
                      </ShellPathLink>
                      <PinFeed feed={feed} />
                    </li>
                  );
                })}
              </ul>
            </section>
          )
        );
      })}
    </>
  );
}

function SourceContext({ source }: { source: FeedSource }) {
  const labels = {
    author: m.realm_question_author(),
    developer: m.release_search_developer(),
    publisher: m.release_search_publisher(),
  };
  return (
    <span className="text-xs font-normal text-muted-foreground">
      {[
        ...(source.roles ?? []).map(sourceLabel),
        ...(source.credits ?? []).map((role) => labels[role]),
        ...(source.via ?? []).map((via) =>
          via === 'collection' ? m.feeds_selected_collection() : m.library_following_heading(),
        ),
      ].join(' · ')}
    </span>
  );
}

function Entry({ item }: { item: Activity }) {
  const dateOnly = item.at.length === 10;
  const date = new Intl.DateTimeFormat(getLocale(), {
    dateStyle: 'medium',
    ...(dateOnly ? { timeZone: 'UTC' } : { timeStyle: 'short' }),
  });
  const paths = [item.source, ...(item.also ?? [])].map((source) => (
    <div className="flex flex-wrap items-baseline gap-x-2 text-sm" key={source.kind + source.id}>
      {item.href !== source.href && (
        <a className="font-medium hover:underline" href={source.href}>
          <bdi>{source.title}</bdi>
        </a>
      )}
      <SourceContext source={source} />
    </div>
  ));
  return (
    <li data-entry={item.id} className="grid min-w-0 gap-1.5 py-4 wrap-anywhere">
      <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
        <span>
          {item.event === 'releases'
            ? m.discovery_work_context_kind_release()
            : item.event === 'posts'
              ? m.exact_revision_post()
              : item.event === 'replies'
                ? m.home_card_kind_reply()
                : item.event === 'discussions'
                  ? m.home_card_kind_discussion()
                  : eventLabel(item.event)}
        </span>
        <time className="ms-auto" dateTime={item.at}>
          {date.format(new Date(item.at))}
        </time>
      </div>
      <h2 className="text-lg leading-snug font-semibold">
        <a className="hover:underline" href={item.href}>
          <bdi>{item.title}</bdi>
        </a>
      </h2>
      {paths.slice(0, 2)}
      {paths.length > 2 && (
        <details className="space-y-1">
          <summary className="cursor-pointer text-sm text-muted-foreground">
            {m.feeds_sources()} (+{paths.length - 2})
          </summary>
          {paths.slice(2)}
        </details>
      )}
      {item.detail && (
        <p className="line-clamp-3 text-sm leading-relaxed" dir="auto">
          {item.detail}
        </p>
      )}
    </li>
  );
}

// The shell owns focus and movement cancellation. Retain only one bounded request in this router.
const feedReturns = new WeakMap<object, FeedReturn>();

function Timeline({ feed, sources }: { feed: FeedDefinition; sources: boolean }) {
  const router = useRouter();
  const list = useRef<HTMLDivElement>(null);
  const [resume, setResume] = useState(() => {
    const entry = feedReturns.get(router);
    const state = router.history.location.state;
    const visit = (state as { feedVisit?: string }).feedVisit;
    return entry && (entry.key === state.__TSR_key || entry.key === visit) ? entry : undefined;
  });
  const { data, query, enabled, active, scope, resumed } = useFeed(feed, false, resume);
  const [selection, setSelection] = useState<{ scope: string; order: ActivityOrder }>(() => ({
    scope,
    order: resume?.scope === scope ? resume.order : 'new',
  }));
  const order = selection.scope === scope ? selection.order : 'new';
  const entries = data?.entries.slice() ?? [];
  if (order === 'title') {
    const collator = new Intl.Collator(getLocale(), { numeric: true });
    entries.sort((a, b) => collator.compare(a.title, b.title));
  } else if (order === 'oldest') entries.sort((a, b) => compareDates(a.at, b.at, order));
  const owner = JSON.stringify(['feeds', scope, sources]);

  const paging = useRef<{ owner: string; button: HTMLButtonElement; seen: Set<string>; pages: number } | null>(null);
  function loadMore(event: MouseEvent<HTMLButtonElement>) {
    if (!active() || query.isFetching || !query.hasNextPage) return;
    const button = event.currentTarget;
    // New activity can sort ahead of the existing window, including on retry.
    paging.current =
      button.ownerDocument.activeElement === button
        ? {
            owner,
            button,
            pages: query.data?.pages.length ?? 0,
            seen: new Set(
              sources ? data?.sources.map((source) => source.kind + source.id) : entries.map((entry) => entry.id),
            ),
          }
        : null;
    void query.fetchNextPage();
  }
  useLayoutEffect(() => {
    const request = paging.current;
    if (!request || query.isFetching) return;
    paging.current = null;
    const panel = list.current?.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])');
    if (!panel || request.owner !== owner || !active() || (query.data?.pages.length ?? 0) <= request.pages) return;
    const { button, seen } = request;
    const focused = button.ownerDocument.activeElement;
    if (focused !== button && (button.isConnected || focused !== button.ownerDocument.body)) return;
    const added = Array.from(panel.querySelectorAll<HTMLElement>('[data-entry]')).find(
      (row) => !seen.has(row.dataset.entry!),
    );
    const target = added?.querySelector<HTMLElement>('a') ?? (button.isConnected ? button : panel);
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'center' });
  }, [owner, query.isFetching, query.data]);

  useLayoutEffect(() => {
    const root = list.current;
    if (!root || !data || !resume || !active()) return;
    if (feedReturns.get(router) === resume) feedReturns.delete(router);
    restoreHistoryReturnFocus(router, 'home-feed', root, owner, (key) => {
      const target = Array.from(root.querySelectorAll<HTMLAnchorElement>('[data-entry] a')).find(
        (link) =>
          JSON.stringify([link.closest<HTMLElement>('[data-entry]')?.dataset.entry, link.getAttribute('href')]) === key,
      );
      const details = target?.closest('details');
      if (details) details.open = true;
      return target;
    });
  }, [router, data, owner, resume]);

  function open(event: MouseEvent<HTMLDivElement>) {
    if (!query.data || !active() || !(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('a[href]');
    const id = link?.closest<HTMLElement>('[data-entry]')?.dataset.entry;
    const href = link?.getAttribute('href');
    const key = router.history.location.state.__TSR_key;
    if (!link || !id || !href || !key || link.origin !== location.origin) return;
    const page = query.data.pages.find((page) =>
      sources
        ? page.sources.some((source) => source.kind + source.id === id)
        : page.entries.some(
            (item) =>
              item.id === id &&
              (item.href === href || item.source.href === href || item.also?.some((source) => source.href === href)),
          ),
    );
    if (
      !page ||
      !rememberHistoryReturnFocus(router, 'home-feed', event, owner, { link, key: JSON.stringify([id, href]) })
    )
      return;
    feedReturns.set(router, { key, scope, order, cursor: page.request });
    event.preventDefault();
    void router.navigate({ href });
  }

  const changeTab = (value: unknown) => {
    // A search replacement can remount the timeline. Keep private scope and cursor in memory.
    const feedVisit = crypto.randomUUID();
    feedReturns.set(router, { key: feedVisit, scope, order, cursor: query.data?.pages[0]?.request ?? {} });
    void router.navigate({
      to: '/feeds/$feedId',
      params: { feedId: feed.id },
      search: value === 'sources' ? { view: 'sources' } : {},
      state: (current) => ({ ...current, feedVisit }),
      replace: true,
      resetScroll: false,
    });
  };
  const empty =
    query.hasNextPage || query.isError || data?.partial || query.isFetching
      ? null
      : data?.sources.length
        ? m.feeds_no_activity()
        : resumed
          ? m.feeds_sparse()
          : m.feeds_no_sources();
  return (
    <Tabs
      ref={list}
      onClick={open}
      value={sources ? 'sources' : 'activity'}
      onValueChange={changeTab}
      className="mt-5 min-w-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b">
        <TabsList variant="line" aria-label={feed.title}>
          <TabsTrigger value="activity">{m.feeds_activity()}</TabsTrigger>
          <TabsTrigger value="sources">{m.feeds_sources()}</TabsTrigger>
        </TabsList>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {!sources && entries.length > 1 && (
            <PageSort<ActivityOrder>
              scope={m.feeds_loaded()}
              order={order}
              orders={['new', 'oldest', 'title']}
              onChange={(order) => setSelection({ scope, order })}
            />
          )}
          <Button
            disabled={!enabled || query.isFetching}
            variant="ghost"
            size="icon"
            aria-label={m.library_progress_index_refresh()}
            onClick={() => void query.refetch()}
          >
            <RefreshCw aria-hidden className={query.isFetching ? 'motion-safe:animate-spin' : ''} />
          </Button>
        </div>
      </div>
      {resumed && (
        <Button
          className="self-start"
          size="sm"
          variant="outline"
          onClick={() => {
            list.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
            feedReturns.delete(router);
            setResume(undefined);
          }}
        >
          {m.library_collections_first_page()}
        </Button>
      )}
      {!enabled || (!query.isFetchNextPageError && (query.isError || data?.partial)) ? (
        <div className="flex flex-wrap items-center gap-2 text-sm" role="alert">
          <span>{data ? m.feeds_partial() : m.feeds_unavailable()}</span>
          {enabled && (
            <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => void query.refetch()}>
              {m.library_follow_retry()}
            </Button>
          )}
        </div>
      ) : null}
      {enabled && (query.isPending || query.isRefetching) && <p role="status">{m.candidate_loading()}</p>}
      {data && (
        <>
          <TabsContent value="activity">
            {!!data.entries.length && (
              <ol className="divide-y">
                {entries.map((item) => (
                  <Entry key={item.id} item={item} />
                ))}
              </ol>
            )}
            {query.hasNextPage && !query.isFetchNextPageError && (
              <p className="py-2 text-sm text-muted-foreground" role="status">
                {data.entries.length || data.partial || query.isFetching ? m.feeds_window() : m.feeds_more_activity()}
              </p>
            )}
            {!data.entries.length && empty && (
              <div className="grid justify-items-start gap-3 py-6">
                <p role="status" className="text-muted-foreground">
                  {empty}
                </p>
                {data.sources.length > 0 ? (
                  <Button variant="outline" onClick={() => changeTab('sources')}>
                    {m.feeds_sources()}
                  </Button>
                ) : (
                  <a
                    className="underline"
                    href={
                      feed.collectionId ? `/${getLocale()}/collections/${feed.collectionId}` : `/${getLocale()}/search`
                    }
                  >
                    {feed.collectionId ? m.feeds_selected_collection() : m.search_heading()}
                  </a>
                )}
              </div>
            )}
          </TabsContent>
          <TabsContent value="sources">
            <ul className="divide-y">
              {data.sources.map((source) => (
                <li key={source.kind + source.id} data-entry={source.kind + source.id}>
                  <a
                    href={source.href}
                    className="flex items-center justify-between gap-2 py-3 font-medium wrap-anywhere hover:underline"
                  >
                    <span className="grid min-w-0 gap-1">
                      <bdi>{source.title}</bdi>
                      <SourceContext source={source} />
                    </span>
                    <ArrowUpRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  </a>
                </li>
              ))}
            </ul>
            {!data.sources.length && empty && (
              <p className="py-8 text-muted-foreground" role="status">
                {empty}
              </p>
            )}
            {query.hasNextPage && !data.sources.length && !data.partial && !query.isError && !query.isFetching && (
              <p role="status" className="py-3 text-muted-foreground">
                {m.feeds_sparse()}
              </p>
            )}
          </TabsContent>
          {query.isFetchNextPageError && (
            <p role="alert" className="text-sm">
              {m.feeds_partial()}
            </p>
          )}
          {query.hasNextPage && (
            <Button
              aria-disabled={query.isFetching}
              aria-busy={query.isFetchingNextPage}
              variant="outline"
              className="my-3 justify-self-center"
              onClick={loadMore}
            >
              {query.isFetchingNextPage
                ? m.candidate_loading()
                : query.isFetchNextPageError
                  ? m.library_follow_retry()
                  : m.feeds_more_sources()}
            </Button>
          )}
        </>
      )}
    </Tabs>
  );
}

function Workspace({ id, sources = false }: { id?: string; sources?: boolean }) {
  const locale = getLocale();
  const { settings, busy, save } = useContext(SidebarContext);
  const feeds = feedsFor(settings);
  const feed = feeds.find((candidate) => candidate.id === id);
  const [edit, setEdit] = useState<Edit>();
  return (
    <>
      {!id ? (
        <Directory feeds={feeds} edit={setEdit} />
      ) : (
        <>
          <ShellPathLink
            path="/feeds"
            href={'/' + locale + '/feeds'}
            className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"
          >
            <ArrowLeft className="size-4" aria-hidden />
            {m.feeds_title()}
          </ShellPathLink>
          {!feed ? (
            <p role="status">{m.feeds_missing()}</p>
          ) : (
            <>
              <header className="flex flex-wrap items-center justify-between gap-3">
                <PageHeading>
                  <bdi>{feed.title}</bdi>
                </PageHeading>
                {save && (
                  <div className="flex flex-wrap items-center gap-1">
                    <PinFeed feed={feed} />
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => setEdit({ mode: 'copy', feed: { ...feed, id: crypto.randomUUID() } })}
                    >
                      <Copy aria-hidden />
                      {m.curation_puck_duplicate()}
                    </Button>
                    <Button variant="outline" size="sm" disabled={busy} onClick={() => setEdit({ mode: 'edit', feed })}>
                      <Pencil aria-hidden />
                      {m.library_collection_edit()}
                    </Button>
                  </div>
                )}
              </header>
              <div className="mt-2">
                <Description feed={feed} linkCollection />
              </div>
              <Timeline feed={feed} sources={sources} />
            </>
          )}
        </>
      )}
      <footer className="mt-6 flex flex-wrap gap-x-5 gap-y-2 border-t pt-4 text-sm text-muted-foreground">
        <ShellPathLink path="/library/following" href={'/' + locale + '/library/following'} className="hover:underline">
          {m.library_following_heading()}
        </ShellPathLink>
        <ShellPathLink
          path="/library/collections"
          href={'/' + locale + '/library/collections'}
          className="hover:underline"
        >
          {m.library_collections_heading()}
        </ShellPathLink>
      </footer>
      {edit && save && <FeedEditor edit={edit} close={() => setEdit(undefined)} />}
    </>
  );
}

export function FeedsPage(props: { id?: string; sources?: boolean }) {
  const origin = useReaderCurrentOrigin('feeds-page', operations);
  const admission = useOperationAdmission('follow.list');
  const { enabled, failed, pending, retry } = useContext(SidebarContext);
  const path = props.id ? feedPath(props.id) + (props.sources ? '?view=sources' : '') : '/feeds';
  const href = '/' + getLocale() + path;
  const session = origin.session.state;
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
      {!origin.hydrated || session === 'unknown' ? (
        <p role="status">{m.candidate_loading()}</p>
      ) : session !== 'signed-in' ? (
        <div className="grid justify-items-start gap-3">
          <PageHeading>{m.feeds_title()}</PageHeading>
          {session === 'unavailable' && <p role="alert">{m.feeds_unavailable()}</p>}
          <a className="underline" href={websiteSignInHref(href)}>
            {m.account_sign_in()}
          </a>
          {session === 'unavailable' && (
            <a className="underline" href={href}>
              {m.library_follow_retry()}
            </a>
          )}
        </div>
      ) : pending || admission === 'unknown' ? (
        <p role="status">{m.candidate_loading()}</p>
      ) : admission === 'denied' ? (
        <p role="status">{m.public_account_denied()}</p>
      ) : admission === 'unavailable' || !enabled || failed || !origin.current(0, false) ? (
        <div className="grid justify-items-start gap-3" role="alert">
          {m.feeds_unavailable()}
          {failed && admission === 'available' ? (
            <Button variant="outline" onClick={retry}>
              {m.library_follow_retry()}
            </Button>
          ) : (
            <a className="underline" href={href}>
              {m.library_follow_retry()}
            </a>
          )}
        </div>
      ) : (
        <Workspace key={origin.admissionKey(0) + ':' + (props.id ?? '')} {...props} />
      )}
    </div>
  );
}
