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
import { useContext, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useOperationAdmission, useReaderCurrentOrigin } from '../session/reader';
import { PageHeading } from '../shell/page-heading';
import { ShellPathLink } from '../shell/path-link';
import { SidebarContext } from '../shell/sidebar-controls';
import { FeedEditor, type Edit } from './editor';
import {
  eventLabel,
  feedPath,
  feedsFor,
  isPreset,
  saveDefinition,
  sourceLabel,
  type Activity,
  type FeedDefinition,
} from './model';
import { useFeed } from './use-feed';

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

function Description({ feed }: { feed: FeedDefinition }) {
  const fromMembers = feed.collectionSources ?? [];
  const fromFollows = feed.sources.filter((kind) => !fromMembers.some((member) => member === kind));
  return (
    <span className="block text-sm font-normal text-muted-foreground">
      {fromFollows.length > 0 && <span>{fromFollows.map(sourceLabel).join(' · ')}</span>}
      {fromMembers.length > 0 && (
        <span>
          {fromFollows.length > 0 ? ' + ' : ''}
          {m.feeds_from_collection({ sources: fromMembers.map(sourceLabel).join(' · ') })}
        </span>
      )}
      {' / '}
      {feed.events.map(eventLabel).join(' · ')}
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

function Entry({ item }: { item: Activity }) {
  const locale = getLocale();
  const dateOnly = item.at.length === 10;
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    ...(dateOnly ? { timeZone: 'UTC' } : { timeStyle: 'short' }),
  });
  return (
    <li className="grid min-w-0 gap-1.5 py-4 wrap-anywhere">
      <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
        <a className="text-sm font-medium text-foreground hover:underline" href={item.source.href}>
          <bdi>{item.source.title}</bdi>
        </a>
        <span>{eventLabel(item.event)}</span>
        <time className="ms-auto" dateTime={item.at}>
          {date.format(new Date(item.at))}
        </time>
      </div>
      {item.href !== item.source.href || item.title !== item.source.title ? (
        <a className="text-base font-medium hover:underline" href={item.href}>
          <bdi>{item.title}</bdi>
        </a>
      ) : null}
      {item.detail && (
        <p className="line-clamp-3 text-sm text-muted-foreground" dir="auto">
          {item.detail}
        </p>
      )}
    </li>
  );
}

function Timeline({ feed, sources }: { feed: FeedDefinition; sources: boolean }) {
  const { data, query, enabled } = useFeed(feed);
  const empty = query.hasNextPage ? null : data?.sources.length ? m.feeds_no_activity() : m.feeds_no_sources();
  return (
    <Tabs defaultValue={sources ? 'sources' : 'activity'} className="mt-6 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b">
        <TabsList variant="line" aria-label={feed.title}>
          <TabsTrigger value="activity">{m.feeds_activity()}</TabsTrigger>
          <TabsTrigger value="sources">{m.feeds_sources()}</TabsTrigger>
        </TabsList>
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
      {!enabled || query.isError || data?.partial ? (
        <div className="flex flex-wrap items-center gap-2 text-sm" role="alert">
          <span>{data ? m.feeds_partial() : m.feeds_unavailable()}</span>
          {enabled && (
            <Button
              variant="outline"
              size="sm"
              disabled={query.isFetching}
              onClick={() => void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())}
            >
              {m.library_follow_retry()}
            </Button>
          )}
        </div>
      ) : null}
      {enabled && query.isPending && <p role="status">{m.candidate_loading()}</p>}
      {data && (
        <>
          <TabsContent value="activity">
            {query.hasNextPage && <p className="py-2 text-xs text-muted-foreground">{m.feeds_window()}</p>}
            {!!data.entries.length && (
              <ol className="divide-y">
                {data.entries.map((item) => (
                  <Entry key={item.id} item={item} />
                ))}
              </ol>
            )}
            {!data.entries.length && !data.partial && empty && <p className="py-8 text-muted-foreground">{empty}</p>}
          </TabsContent>
          <TabsContent value="sources">
            <ul className="divide-y">
              {data.sources.map((source) => (
                <li key={source.kind + source.id}>
                  <a
                    href={source.href}
                    className="flex items-center justify-between gap-2 py-3 font-medium wrap-anywhere hover:underline"
                  >
                    <bdi>{source.title}</bdi>
                    <ArrowUpRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  </a>
                </li>
              ))}
            </ul>
            {!data.sources.length && !data.partial && empty && <p className="py-8 text-muted-foreground">{empty}</p>}
          </TabsContent>
          {query.hasNextPage && !query.isFetchNextPageError && (
            <Button
              disabled={query.isFetching}
              variant="outline"
              className="my-3 justify-self-center"
              onClick={() => void query.fetchNextPage()}
            >
              {query.isFetchingNextPage ? m.candidate_loading() : m.feeds_more_sources()}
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
                <Description feed={feed} />
              </div>
              {feed.collectionId && (
                <a className="text-sm underline" href={'/' + locale + '/collections/' + feed.collectionId}>
                  {m.feeds_selected_collection()}
                </a>
              )}
              <Timeline key={String(sources)} feed={feed} sources={sources} />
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
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
      {!origin.hydrated || pending || admission === 'unknown' ? (
        <p role="status">{m.candidate_loading()}</p>
      ) : !enabled || failed || !origin.current(0, false) ? (
        <div className="grid justify-items-start gap-3" role="alert">
          {m.feeds_unavailable()}
          {failed && (
            <Button variant="outline" onClick={retry}>
              {m.library_follow_retry()}
            </Button>
          )}
        </div>
      ) : (
        <Workspace key={origin.admissionKey(0) + ':' + (props.id ?? '')} {...props} />
      )}
    </div>
  );
}
