import { managedHref } from '../community/realm-community/managed-address';
import { subjectViewHref } from '../subject/subject-href';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ChapterStatus, useChapterStatus } from './chapter-status';
import type { ChapterMark } from '../library/continue/chapter-marks';
import { TextContentPreview } from '../features/feed/content-preview';
import { ActivityTime } from '@rezics/ui/relative-time';
import { useContinuousList } from '@rezics/ui/hooks/use-continuous-list';
import { Button } from '@rezics/ui/shadcn/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { useRouter } from '@tanstack/react-router';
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
  Rss,
  Search,
} from 'lucide-react';
import { useContext, useId, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { feedSort } from '../features/feed/page-sort';
import { PullToRefresh } from '../features/feed/pull-to-refresh';
import { useFeedBrowsing } from '../features/feed/browsing';
import { useSparseFeed } from './sparse-feed';
import { m } from '../paraglide/messages.js';
import { additionalTopicTerms } from './interest-label';
import { getLocale } from '../paraglide/runtime.js';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import type { PageMove } from '../search/visited-pages';
import { useOperationAdmission, useReaderCurrentOrigin } from '../session/reader';
import { websiteSignInHref } from '../session/return-target';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { PageHeading } from '../shell/page-heading';
import { ShellPathLink } from '../shell/path-link';
import { SidebarContext } from '../shell/sidebar-controls';
import { languageName } from '../subject/language';
import { AuthorUpdates, ChannelUpdates } from './author-updates';
import { FeedEditor, type Edit } from './editor';
import { SourceSummary } from './source-summary';
import { SavedFeedControls } from '../features/feed/home-feed-controls';
import { ManageSearchFeed } from './search-dialog';
import { SearchReader } from './search-reader';
import { InterestEditor } from './topic-editor';
import { TopicReader } from './topic-books';
import { topicKey } from './topics';
import {
  eventLabel,
  feedLimitReached,
  feedPath,
  feedsFor,
  homeFeedTabLink,
  isPreset,
  preset,
  toggleFeedPin,
  sourceLabel,
  type Activity,
  type FeedDefinition,
  type PinnableFeed,
  type FeedSource,
} from './model';
import { activityGroups, offered, windowSize, type ActivityOrder, type Movement } from './reading';
import { useFeedTuning } from './use-tuning';
import { useFeed, type ReadingOrigin } from './use-feed';
import { useFeedContinuity } from './continuity';
import { previousPosition, targetPosition, type Position } from './feed-trail';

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

function PinFeed({ feed }: { feed: PinnableFeed }) {
  const { busy, settings, save } = useContext(SidebarContext);
  if (!save) return null;
  const label = feed.pinned ? m.feeds_unpin() : m.feeds_pin();
  const full = 'sources' in feed && feedLimitReached(settings) && !settings.feeds?.some((item) => item.id === feed.id);
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      title={full ? m.feeds_limit() : label}
      aria-label={label + ' · ' + feed.title}
      aria-pressed={!!feed.pinned}
      disabled={busy || full}
      onClick={() => void save(toggleFeedPin(settings, feed))}
    >
      <Pin aria-hidden className={feed.pinned ? 'fill-current' : 'text-muted-foreground'} />
    </Button>
  );
}

function Description({ feed, linkCollection }: { feed: FeedDefinition; linkCollection?: boolean }) {
  if (
    !linkCollection &&
    isPreset(feed.id) &&
    feed.title === preset(feed.id).title &&
    !feed.collectionSources?.length &&
    feed.sources.length === 1 &&
    feed.sources[0] === feed.id
  ) {
    return (
      <span className="block text-sm font-normal text-muted-foreground">{feed.events.map(eventLabel).join(' · ')}</span>
    );
  }
  return (
    <span className="block text-sm font-normal text-muted-foreground">
      <SourceSummary
        sources={feed.sources}
        collectionSources={feed.collectionSources ?? []}
        {...(linkCollection && feed.collectionId && { collectionId: feed.collectionId })}
      />
      <span className="mt-0.5 block text-xs">{feed.events.map(eventLabel).join(' · ')}</span>
    </span>
  );
}

function Directory({ feeds, edit }: { feeds: FeedDefinition[]; edit: (value: Edit) => void }) {
  const { save, busy, settings, customize } = useContext(SidebarContext);
  const locale = getLocale();
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <PageHeading>{m.feeds_title()}</PageHeading>
        <div className="flex flex-wrap gap-2">
          {customize}
          {save && (
            <Button
              disabled={busy}
              onClick={(event) =>
                edit({
                  mode: 'new',
                  opener: event.currentTarget,
                  feed: { id: crypto.randomUUID(), title: '', sources: [], events: [], pinned: true },
                })
              }
            >
              <Plus aria-hidden />
              {m.feeds_new()}
            </Button>
          )}
        </div>
      </header>
      <ShellPathLink
        path="/feeds/updates"
        href={'/' + locale + '/feeds/updates'}
        className="group mt-4 flex items-center gap-3 border-y py-3"
      >
        <Radio className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="font-semibold group-hover:underline">{m.feeds_author_updates_title()}</span>
          <span className="block text-sm text-muted-foreground">{m.feeds_author_updates_intro()}</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden />
      </ShellPathLink>
      <p className="mt-4 text-sm text-muted-foreground">{m.feeds_intro()}</p>
      <section className="mt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">{m.feeds_search_heading()}</h2>
          <ShellPathLink
            path="/search"
            href={'/' + locale + '/search'}
            className="ui-control inline-flex items-center gap-2 text-sm underline-offset-4 hover:underline"
          >
            <Search aria-hidden className="size-4" />
            {m.nav_search()}
          </ShellPathLink>
        </div>
        <ul className="divide-y">
          {settings.searchFeeds?.map((search) => (
            <li key={search.id} className="flex min-w-0 items-center gap-1">
              <ShellPathLink
                path={feedPath(search.id)}
                href={'/' + locale + feedPath(search.id)}
                className="flex min-h-11 min-w-0 flex-1 items-center gap-3 py-2 font-medium wrap-anywhere hover:underline"
              >
                <Rss aria-hidden className="size-4 shrink-0" />
                <bdi>{search.title}</bdi>
              </ShellPathLink>
              <PinFeed feed={search} />
            </li>
          ))}
        </ul>
      </section>
      {!!settings.zoneFeeds?.length && (
        <section className="mt-5">
          <h2 className="font-semibold">{m.feeds_zone_lists()}</h2>
          <ul className="divide-y">
            {settings.zoneFeeds.map((feed) => (
              <li key={feed.id} className="flex min-w-0 items-center gap-1">
                <ShellPathLink
                  path={feedPath(feed.id)}
                  href={'/' + locale + feedPath(feed.id)}
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-3 py-2 font-medium wrap-anywhere hover:underline"
                >
                  <Layers aria-hidden className="size-4 shrink-0" />
                  <bdi>{feed.title}</bdi>
                </ShellPathLink>
                <PinFeed feed={feed} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="mt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">{m.feeds_topic_feeds()}</h2>
          <InterestEditor />
        </div>
        {!!settings.interests?.length && (
          <ShellPathLink
            path="/books"
            href={'/' + locale + '/books'}
            className="ui-touch-target inline-flex min-w-0 items-center gap-1.5 text-sm underline-offset-4 hover:underline"
          >
            {m.feeds_topic_heading()}
            <ChevronRight aria-hidden className="size-4" />
          </ShellPathLink>
        )}
        <ul className="divide-y">
          {settings.topicFeeds?.map((topic) => {
            const terms = additionalTopicTerms(topic);
            return (
              <li key={topic.id} className="flex min-w-0 items-center gap-1">
                <ShellPathLink
                  path={feedPath(topic.id)}
                  href={'/' + locale + feedPath(topic.id)}
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-3 py-2 font-medium wrap-anywhere hover:underline"
                >
                  <BookOpen aria-hidden className="size-4 shrink-0" />
                  <span className="min-w-0">
                    <bdi>{topic.title}</bdi>
                    <span className="block text-sm font-normal text-muted-foreground">
                      {topic.zone ? m.following_kind_zone() : m.feeds_topic_catalogue()}
                      {terms && (
                        <>
                          {' '}
                          · <bdi>{terms}</bdi>
                        </>
                      )}
                    </span>
                  </span>
                </ShellPathLink>
                <PinFeed feed={topic} />
              </li>
            );
          })}
        </ul>
      </section>
      {!!settings.feedMixes?.length && (
        <section className="mt-6">
          <h2 className="text-base font-semibold">{m.feeds_tune_mixes()}</h2>
          <ul className="divide-y">
            {settings.feedMixes.map((mix) => (
              <li key={mix.id} className="flex min-w-0 items-center gap-1">
                <ShellPathLink
                  {...homeFeedTabLink(locale, mix.id)}
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-3 py-2 font-medium wrap-anywhere hover:underline"
                >
                  <Rss aria-hidden className="size-4 shrink-0" />
                  <bdi>{mix.title}</bdi>
                  <span className="ms-auto shrink-0 text-sm font-normal text-muted-foreground">
                    {mix.stream === 'home' ? m.feeds_tabs_for_you() : m.home_feed_following()}
                  </span>
                </ShellPathLink>
                <PinFeed feed={mix} />
              </li>
            ))}
          </ul>
        </section>
      )}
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

export function DiscussionAttribution({ source }: { source: FeedSource }) {
  const publication = source.publication;
  if (!publication) return null;
  const { author, place, realmId, delegated, approved } = publication;
  const home = realmId && `/${getLocale()}/realms/${encodeURIComponent(realmId)}`;
  return (
    <span className="flex min-w-0 basis-full flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
      {author && <bdi className="font-medium">{author}</bdi>}
      {delegated && <span className="text-muted-foreground">{m.publishing_byline()}</span>}
      {home ? (
        <a href={home} className="underline">
          <bdi>{place}</bdi>
        </a>
      ) : (
        <bdi>{place}</bdi>
      )}
      {home && approved && (
        <>
          <span className="font-medium text-primary">
            {m.subject_discussion_realm_official()} · <bdi>{approved.field}</bdi>
          </span>
          <a
            href={managedHref(home, { filters: approved.choice })}
            className="ui-touch-target underline"
            aria-description={m.rcv_private()}
          >
            {m.rcv_title()} · {m.rcv_start()}
          </a>
        </>
      )}
    </span>
  );
}

function SourceContext({ source, followingOnly = false }: { source: FeedSource; followingOnly?: boolean }) {
  const labels = {
    author: m.realm_question_author(),
    developer: m.release_search_developer(),
    publisher: m.release_search_publisher(),
  };
  const via = followingOnly && source.via?.length === 1 && source.via[0] === 'following' ? [] : source.via;
  if (!source.roles?.length && !source.credits?.length && !via?.length) return null;
  return (
    <span className="text-xs font-normal text-muted-foreground">
      {[
        ...(source.roles ?? []).map(sourceLabel),
        ...(source.credits ?? []).map((role) => labels[role]),
        ...(via ?? []).map((via) =>
          via === 'collection' ? m.feeds_selected_collection() : m.library_following_heading(),
        ),
      ].join(' · ')}
    </span>
  );
}

function activityLabel(item: Activity) {
  if (item.chapter) return m.book_reader_chapter();
  switch (item.event) {
    case 'releases': {
      const release = item.bookRelease;
      if (!release) return m.discovery_work_context_kind_release();
      const kind =
        release.kind === 'edition'
          ? m.bd_list_edition()
          : release.kind === 'series'
            ? m.work_franchise_kind_book_series()
            : m.discovery_work_context_kind_work();
      return (
        <>
          {m.book_overview_published()} · {kind}
          {release.kind === 'edition' && release.format && (
            <>
              {' '}
              · <bdi>{release.format}</bdi>
            </>
          )}
        </>
      );
    }
    case 'posts':
      return m.exact_revision_post();
    case 'replies':
      return m.home_card_kind_reply();
    case 'discussions':
      return m.home_card_kind_discussion();
    default:
      return eventLabel(item.event);
  }
}

function Entry({
  item,
  mark,
  followingOnly,
}: {
  item: Activity;
  mark?: ChapterMark | undefined;
  followingOnly: boolean;
}) {
  const releaseId = useId();
  const { chapter } = item;
  const titles = chapter
    ? [...new Set([chapter.book, chapter.publication])].filter(
        (title) => title && title !== item.source.title && title !== item.title,
      )
    : [];
  const dateOnly = item.at.length === 10;
  const paths = [item.source, ...(item.also ?? [])].map((source) => (
    <div className="flex flex-wrap items-baseline gap-x-2 text-sm empty:hidden" key={source.kind + source.id}>
      {item.href !== source.href && (
        <a className="font-medium hover:underline" href={source.href}>
          {item.bookRelease?.kind === 'edition' && source.type === 'schema:Book' && source.title === item.title ? (
            <>
              {m.related_work_source()}
              <span className="sr-only">
                {' '}
                · <bdi>{source.title}</bdi>
              </span>
            </>
          ) : (
            <bdi>{source.title}</bdi>
          )}
        </a>
      )}
      <SourceContext source={source} followingOnly={followingOnly} />
      <DiscussionAttribution source={source} />
      {source.type === 'schema:VideoGame' && (item.event === 'releases' || item.event === 'updates') && (
        <a
          className="ui-touch-target underline"
          href={subjectViewHref({ id: source.id, label: source.title }, getLocale(), 'editions')}
        >
          {m.feeds_releases()}
        </a>
      )}
    </div>
  ));
  return (
    <li data-entry={item.id} tabIndex={-1} className="grid min-w-0 gap-1.5 py-4 wrap-anywhere">
      <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
        <span id={item.bookRelease ? releaseId : undefined}>
          {activityLabel(item)}
          {chapter?.language && (
            <>
              {' '}
              · <bdi>{languageName(chapter.language, getLocale()) ?? chapter.language}</bdi>
            </>
          )}
        </span>
        {chapter && mark && (
          <span className={mark === 'changed' ? 'font-semibold text-foreground' : undefined}>
            {mark === 'read'
              ? m.chapterqueue_read()
              : mark === 'changed'
                ? m.chapterqueue_changed()
                : m.library_progress_episodes_unmarked()}
          </span>
        )}
        {dateOnly ? (
          <time className="ms-auto" dateTime={item.at}>
            {new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(item.at))}
          </time>
        ) : (
          <ActivityTime className="ms-auto" value={item.at} locale={getLocale()} inspect />
        )}
      </div>
      <h2 className="text-lg leading-snug font-semibold">
        <a
          className={chapter ? 'grid w-fit gap-1 hover:underline' : 'hover:underline'}
          href={item.href}
          aria-describedby={item.bookRelease ? releaseId : undefined}
        >
          {titles.length > 0 && (
            <span className="text-sm font-normal text-muted-foreground">
              <bdi>{titles.join(' · ')}</bdi>
            </span>
          )}
          <bdi lang={chapter ? (chapter.language ?? '') : undefined}>{item.title}</bdi>
        </a>
      </h2>
      {paths.slice(0, 2)}
      {paths.length > 2 && (
        <NativeDisclosure
          label={
            <>
              {m.feeds_sources()} (+{paths.length - 2})
            </>
          }
          className="text-muted-foreground"
        >
          {paths.slice(2)}
        </NativeDisclosure>
      )}
      {item.detail &&
        (item.event === 'posts' || item.event === 'replies' || item.event === 'discussions' ? (
          <TextContentPreview text={item.detail} locale={getLocale()} />
        ) : (
          <p className="line-clamp-3 text-sm leading-relaxed" dir="auto">
            {item.detail}
          </p>
        ))}
    </li>
  );
}

// Scope both tab positions to this router visit and reader. Never put feed cursors or rows in history.
type FeedVisit = {
  key: string;
  scope: string;
  order: ActivityOrder | 'default';
  activity?: ReadingOrigin;
  sources?: ReadingOrigin;
  tab?: boolean;
};
const feedReturns = new WeakMap<object, FeedVisit>();

function Timeline({ feed, sources, actions }: { feed: FeedDefinition; sources: boolean; actions: ReactNode }) {
  const browsing = useFeedBrowsing();
  const wantsContinuous = !sources && browsing === 'continuous';
  const [continuous, setContinuous] = useState(wantsContinuous);
  const router = useRouter();
  const list = useRef<HTMLDivElement>(null);
  const edge = useRef<HTMLButtonElement>(null);
  const upperEdge = useRef<HTMLButtonElement>(null);
  const recovery = useRef<HTMLButtonElement>(null);
  const tab = sources ? 'sources' : 'activity';
  const [resume] = useState(() => {
    const entry = feedReturns.get(router);
    const state = router.history.location.state;
    const visit = (state as { feedVisit?: string }).feedVisit;
    return entry && (entry.key === state.__TSR_key || entry.key === visit) ? entry : undefined;
  });
  const {
    data,
    query,
    enabled,
    unavailable,
    stale,
    active,
    scope,
    position,
    next,
    load,
    keepPage,
    placeScope,
    denied,
    readHead,
    onRefused,
    viewer,
  } = useFeed(feed, sources ? 'sources' : continuous ? 'continuous' : 'pages', resume?.[tab]);
  const prior = resume?.scope === scope ? resume : undefined;
  const [selection, setSelection] = useState<{ scope: string; order: ActivityOrder | 'default' }>();
  const order = selection?.scope === scope ? selection.order : (prior?.order ?? 'default');
  const locale = getLocale();
  const baseGroups = useMemo(
    () => (data && !sources ? activityGroups(data, 'new', locale) : []),
    [data, sources, locale],
  );
  const manual = useMemo(
    () => (data && !sources && order !== 'default' ? activityGroups(data, order, locale) : undefined),
    [data, sources, order, locale],
  );
  const tuning = useFeedTuning({
    id: feed.id,
    groups: baseGroups,
    enabled: enabled && !sources && !unavailable,
    busy: query.isFetching || stale,
    manual,
    scope: placeScope,
    order,
    position: ({ page }) => ({ cursor: page.position.cursor, next: offered(page) }),
    response: ({ page }) => page,
    onApply: () => setSelection({ scope, order: 'default' }),
    describe: (item: Activity) => ({
      id: item.id,
      title: item.title,
      label: eventLabel(item.event),
      group: item.source.id,
      topic: item.source.title,
      reason: item.source.title + ' · ' + eventLabel(item.event),
      detail: [item.source.title, item.detail].filter(Boolean).join(' · ').slice(0, 500),
    }),
  });
  const groups = tuning.groups;
  const entries = groups.flatMap((group) => group.items);
  const last = data?.pages.at(-1);
  const bookUpdates = !sources && feed.sources.includes('books') && feed.events.includes('updates');
  const marks = useChapterStatus(bookUpdates ? viewer : undefined, entries);
  const showChapterLimit = bookUpdates && (!!last?.next?.books?.length || entries.some((entry) => entry.chapter));
  const directory = last?.sources ?? [];
  const partial = data?.pages.some((page) => page.partial);
  const staleAddress = stale || (!!last?.next && !next);
  const failed = data?.failed;
  const previous = data?.pages[0] && previousPosition(data.pages[0].position);
  const previousFailed = data?.previousFailed;
  const replaceFailed = data?.replaceFailed;
  // A change of browsing mode keeps the same retry control and its focus.
  const retryingNext = !!next && replaceFailed?.cursor === next;
  const owner = JSON.stringify(['feeds', scope, sources]);
  const busy = query.isFetching;
  const sparse = useSparseFeed({
    owner,
    position,
    next:
      enabled &&
      !staleAddress &&
      !failed &&
      !previousFailed &&
      !replaceFailed &&
      !partial &&
      (sources ? !directory.length : !entries.length && !tuning.hiddenLabel)
        ? next
        : undefined,
    busy,
    limit: 10,
    move: (target) => load({ target, append: false }),
  });
  const stalled = staleAddress || sparse.stalled;
  const paging = useRef<{ scope: string; trigger: HTMLButtonElement; move: Movement; previous: typeof data } | null>(
    null,
  );
  function navigate(move: Movement, trigger: HTMLButtonElement) {
    if (busy || (paging.current && !sparse.progress) || !load(move)) return;
    paging.current = { scope, trigger, move, previous: data };
  }
  function retryMovement(target: Position, trigger: HTMLButtonElement) {
    navigate({ target, append: continuous && !!next && next === target.cursor }, trigger);
  }
  function select(target: string | undefined, move: PageMove, trigger: HTMLButtonElement) {
    navigate({ target: targetPosition(position, target, move), append: continuous && move === 'next' }, trigger);
  }

  const rememberReadingRow = useContinuousList({
    region: list,
    edge,
    next,
    rowAttribute: 'data-entry',
    previous: {
      edge: upperEdge,
      enabled:
        continuous &&
        wantsContinuous &&
        enabled &&
        !!previous &&
        !previousFailed &&
        !replaceFailed &&
        !failed &&
        !partial &&
        !!groups[0]?.items.length,
      retiringKeys: groups.length === windowSize ? groups.at(-1)?.items.map((item) => item.id) : undefined,
      onPrevious: (guard) => {
        if (previous && !busy && !paging.current) load({ target: previous, append: false, prepend: true }, guard);
      },
    },
    retiringKeys: groups.length === windowSize ? groups[0]?.items.map((item) => item.id) : undefined,
    enabled:
      continuous &&
      wantsContinuous &&
      enabled &&
      !replaceFailed &&
      !failed &&
      !partial &&
      !!groups.at(-1)?.items.length,
    onNext: (target, guard) => {
      if (target === next && !busy && !paging.current)
        load({ target: targetPosition(position, target, 'next'), append: true }, guard);
    },
  });

  const reading = useFeedContinuity({
    scope: placeScope,
    root: list,
    repeatableTab: true,
    position,
    order,
    onOrder: (order) => setSelection({ scope, order }),
    rowAttribute: 'data-entry',
    ids: entries.map((entry) => entry.id),
    headIds: baseGroups[0]?.items.map((entry) => entry.id),
    groups: groups.map(({ page, items }) => ({ position: page.position, ids: items.map((item) => item.id) })),
    ready: enabled && !!data && !sources && !replaceFailed && !sparse.progress,
    busy,
    denied,
    paused: !!partial || !!failed || !!previousFailed || !!stalled,
    returning: !!prior?.[tab],
    readHead: (signal) => readHead(signal, tuning.visibleIds),
    onRefused,
    move: (target) => load({ target, append: false }),
  });

  useLayoutEffect(() => {
    const request = paging.current;
    if (!request || busy || sparse.progress) return;
    paging.current = null;
    const panel = list.current?.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])');
    if (!panel || !active() || scope !== request.scope || data === request.previous) return;
    const { trigger, move } = request;
    const focused = trigger.ownerDocument.activeElement;
    if (focused !== trigger && (trigger.isConnected || focused !== trigger.ownerDocument.body)) return;
    const seen = new Set(
      move.append || move.prepend ? request.previous?.pages.flatMap((page) => page.entries.map((item) => item.id)) : [],
    );
    const added = Array.from(panel.querySelectorAll<HTMLElement>('[data-entry]')).find(
      (row) => !seen.has(row.dataset.entry!),
    );
    const retry = replaceFailed ? recovery.current : previousFailed ? upperEdge.current : failed ? edge.current : null;
    const target = retry ?? added?.querySelector<HTMLElement>('a') ?? recovery.current ?? edge.current ?? panel;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'center' });
  }, [busy, data, failed, previousFailed, replaceFailed, scope, query.dataUpdatedAt, sparse.progress]);

  useLayoutEffect(() => {
    const root = list.current;
    if (!root || !prior || !active() || feedReturns.get(router) !== prior) return;
    if (prior.tab) {
      feedReturns.delete(router);
      if (document.activeElement === document.body || document.activeElement?.id === 'main-content')
        root.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true });
      return;
    }
    if (!data || sparse.progress) return;
    feedReturns.delete(router);
    restoreHistoryReturnFocus(router, 'home-feed', root, owner, (key) => {
      const target = Array.from(root.querySelectorAll<HTMLAnchorElement>('[data-entry] a')).find(
        (link) =>
          JSON.stringify([link.closest<HTMLElement>('[data-entry]')?.dataset.entry, link.getAttribute('href')]) === key,
      );
      const details = target?.closest('details');
      if (details) details.open = true;
      return target;
    });
  }, [router, data, owner, prior, sparse.progress]);

  // Let a pending page choice or detail return land first. Then keep that row through the mode change.
  useLayoutEffect(() => {
    if (continuous === wantsContinuous || busy) return;
    const id = rememberReadingRow();
    if (!wantsContinuous && groups.length > 1) {
      const group = groups.find(({ items }) => items.some((item) => item.id === id)) ?? groups.at(-1);
      if (group) keepPage(group.page);
    }
    setContinuous(wantsContinuous);
  }, [busy, continuous, wantsContinuous, groups, rememberReadingRow, keepPage]);

  function remember(key: string, reading: ReadingOrigin, changing = false) {
    feedReturns.set(router, { ...prior, key, scope, order, tab: changing, [tab]: reading });
  }

  function open(event: MouseEvent<HTMLDivElement>) {
    if (!data || !active() || !(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('a[href]');
    const id = link?.closest<HTMLElement>('[data-entry]')?.dataset.entry;
    const href = link?.getAttribute('href');
    const key = router.history.location.state.__TSR_key;
    if (!link || !id || !href || !key || link.origin !== location.origin) return;
    const index = data.pages.findIndex((page) =>
      sources
        ? page.sources.some((source) => source.kind + source.id === id)
        : page.entries.some(
            (item) =>
              item.id === id &&
              (item.href === href || item.source.href === href || item.also?.some((source) => source.href === href)),
          ),
    );
    const page = data.pages[index];
    if (
      !page ||
      !rememberHistoryReturnFocus(router, 'home-feed', event, owner, { link, key: JSON.stringify([id, href]) })
    )
      return;
    const origin: ReadingOrigin = { scope, position: page.position };
    if (continuous) {
      const ids = new Set(groups[index]?.items.map((item) => item.id));
      const rows = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[data-entry]')).filter((row) =>
        ids.has(row.dataset.entry!),
      );
      const preceding = data.pages[index - 1];
      if (preceding && (rows[0]?.getBoundingClientRect().top ?? 0) > 0) origin.before = preceding.position;
      if (data.pages[index + 1] && (rows.at(-1)?.getBoundingClientRect().bottom ?? Infinity) < window.innerHeight)
        origin.after = true;
    }
    const opened = entries.find((item) => item.id === id && item.href === href);
    if (opened) tuning.learn(opened);
    remember(key, origin);
    event.preventDefault();
    void router.navigate({ href });
  }

  function changeTab(value: unknown) {
    if (value === tab || !active()) return;
    const feedVisit = crypto.randomUUID();
    // The tab strip precedes the list. Reopen at the first visible group, not a prefetched tail.
    remember(feedVisit, { scope, position: data?.pages[0]?.position ?? position }, true);
    void router.navigate({
      to: '/feeds/$feedId',
      params: { feedId: feed.id },
      search: value === 'sources' ? { view: 'sources' } : {},
      state: (current) => ({ ...current, feedVisit }),
      replace: true,
      resetScroll: false,
    });
  }

  const label = sources ? m.feeds_sources() : m.feeds_activity();
  const empty =
    next || failed || partial || busy || stalled
      ? null
      : bookUpdates && position.cursor
        ? m.feeds_activity_empty_page()
        : directory.length
          ? m.feeds_no_activity()
          : position.cursor
            ? m.feeds_sparse()
            : m.feeds_no_sources();
  const startOver =
    !stalled && position.trail.page !== 1 && (continuous || !data) && !!(data?.pages[0]?.position ?? position).cursor;
  const navigation = (footer: boolean) =>
    !continuous &&
    data && (
      <VisitedPageNavigation
        current={position.cursor}
        offered={sparse.progress || sparse.stalled ? undefined : next}
        trail={position.trail}
        section={label}
        onSelect={select}
        busy={busy}
        footer={footer}
      />
    );
  const count = sources ? directory.length : entries.length;
  return (
    <>
      <SavedFeedControls
        id={feed.id}
        locale={locale}
        sort={
          !sources && (entries.length > 1 || order !== 'default')
            ? feedSort(order, (order) => setSelection({ scope, order }), !tuning.active)
            : undefined
        }
      />
      {actions}
      <header>
        <PageHeading>
          <bdi>{feed.title}</bdi>
        </PageHeading>
        <div className="mt-2">
          <Description feed={feed} linkCollection />
        </div>
      </header>
      <Tabs ref={list} onClick={open} value={tab} onValueChange={changeTab} className="mt-2 min-w-0">
        <div className="border-b">
          <TabsList variant="line" aria-label={feed.title}>
            <TabsTrigger
              value="activity"
              aria-description={!sources && reading.canRefresh ? m.feeds_reading_refresh() : undefined}
              onClick={() => {
                if (!sources && reading.canRefresh) reading.latest();
              }}
            >
              {m.feeds_activity()}
            </TabsTrigger>
            <TabsTrigger
              value="sources"
              aria-description={sources && enabled && !busy ? m.feeds_reading_refresh() : undefined}
              onClick={() => {
                if (sources && enabled && !busy) load();
              }}
            >
              {m.feeds_sources()}
            </TabsTrigger>
          </TabsList>
        </div>
        {tuning.dialog}
        {entries.length > 0 && showChapterLimit && (
          <p className="text-sm text-muted-foreground">{m.feeds_book_scope()}</p>
        )}
        {showChapterLimit && viewer && (
          <ChapterStatus
            entries={entries}
            marks={marks}
            locate={(item) => {
              const link = Array.from(
                list.current?.querySelectorAll<HTMLAnchorElement>('[data-entry] h2 a') ?? [],
              ).find((row) => row.getAttribute('href') === item.href);
              link?.focus({ preventScroll: true });
              link?.scrollIntoView({ block: 'center' });
            }}
          />
        )}
        {continuous && previous && !stalled ? (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {previousFailed && (
              <span role="alert" className="text-sm">
                {m.feeds_partial()}
              </span>
            )}
            <Button
              variant="outline"
              className="ui-control"
              ref={upperEdge}
              aria-disabled={!enabled || busy}
              onClick={(event) => navigate({ target: previous, append: false, prepend: true }, event.currentTarget)}
            >
              {previousFailed ? m.library_follow_retry() : m.feeds_reading_previous()}
            </Button>
          </div>
        ) : (
          startOver && (
            <Button
              variant="ghost"
              className="self-start ui-control"
              disabled={!enabled || busy}
              onClick={(event) => select(undefined, 'first', event.currentTarget)}
            >
              <ArrowLeft aria-hidden />
              {m.library_collections_first_page()}
            </Button>
          )
        )}
        {(count > 10 || !!position.cursor) && navigation(false)}
        {!enabled || unavailable || partial || stalled || replaceFailed ? (
          <div className="flex flex-wrap items-center gap-2 text-sm" role="alert">
            <span>{stalled ? m.home_feed_cursor() : partial ? m.feeds_partial() : m.feeds_unavailable()}</span>
            {enabled && (
              <Button
                variant="outline"
                size="sm"
                ref={recovery}
                aria-disabled={busy}
                onClick={(event) => {
                  if (stalled) select(undefined, 'first', event.currentTarget);
                  else if (replaceFailed) retryMovement(replaceFailed, event.currentTarget);
                  else if (unavailable) navigate({ target: position, append: false }, event.currentTarget);
                  else load();
                }}
              >
                {stalled ? m.home_feed_restart() : m.library_follow_retry()}
              </Button>
            )}
          </div>
        ) : null}
        {enabled && !data && query.isPending && <p role="status">{m.candidate_loading()}</p>}
        <TabsContent value="activity" aria-busy={busy}>
          {reading.notice}
          {tuning.hiddenNotice}
          {entries.length > 0 && (
            <ol className="divide-y">
              {entries.map((item) => (
                <Entry
                  key={item.id}
                  item={item}
                  mark={marks?.get(item.href)}
                  followingOnly={!feed.collectionSources?.length}
                />
              ))}
            </ol>
          )}
          {!entries.length && data && empty && (
            <div className="grid justify-items-start gap-3 py-6">
              {!tuning.hiddenLabel && (
                <p role="status" className="text-muted-foreground">
                  {empty}
                </p>
              )}
              {directory.length > 0 ? (
                <Button variant="outline" onClick={() => changeTab('sources')}>
                  {m.feeds_sources()}
                </Button>
              ) : (
                <a
                  className="underline"
                  href={feed.collectionId ? `/${locale}/collections/${feed.collectionId}` : `/${locale}/search`}
                >
                  {feed.collectionId ? m.feeds_selected_collection() : m.search_heading()}
                </a>
              )}
            </div>
          )}
          {!!next && !failed && !partial && !sparse.progress && !sparse.stalled && (
            <p className="py-2 text-sm text-muted-foreground" role="status">
              {last?.next?.books
                ? m.feeds_book_window()
                : !groups.at(-1)?.items.length && !tuning.hiddenLabel
                  ? m.feeds_more_activity()
                  : m.feeds_window()}
            </p>
          )}
        </TabsContent>
        <TabsContent value="sources" aria-busy={busy}>
          {sources && enabled && (
            <PullToRefresh key={scope} root={list} busy={busy} onRefresh={() => load()} repeatableTab />
          )}
          <ul className="divide-y">
            {directory.map((source) => (
              <li
                key={source.kind + source.id}
                data-entry={source.kind + source.id}
                className="flex flex-wrap items-center gap-x-2"
              >
                <a
                  href={source.href}
                  className="flex min-w-0 flex-1 basis-44 items-center justify-between gap-2 py-3 font-medium wrap-anywhere hover:underline"
                >
                  <span className="grid min-w-0 gap-1">
                    <bdi>{source.title}</bdi>
                    <SourceContext source={source} />
                  </span>
                  <ArrowUpRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                </a>
                {source.accountId && source.roles?.includes('channels') && (
                  <ChannelUpdates accountId={source.accountId} title={source.title} />
                )}
              </li>
            ))}
          </ul>
          {!directory.length && data && !partial && !busy && !failed && !stalled && !sparse.progress && (
            <p role="status" className="py-3 text-muted-foreground">
              {next ? m.feeds_sparse() : empty}
            </p>
          )}
        </TabsContent>
        {sparse.progress}
        {!retryingNext && failed && (
          <p role="alert" className="text-sm">
            {m.feeds_partial()}
          </p>
        )}
        {!retryingNext && (failed || (continuous && next && !sparse.progress && !sparse.stalled)) && (
          <Button
            ref={edge}
            aria-disabled={busy}
            aria-busy={busy}
            variant="outline"
            className="ui-control self-center"
            onClick={(event) =>
              failed ? retryMovement(failed, event.currentTarget) : select(next, 'next', event.currentTarget)
            }
          >
            {busy ? m.candidate_loading() : failed ? m.library_follow_retry() : m.home_feed_more()}
          </Button>
        )}
        {continuous && position.cursor && entries.length > 0 && !next && !partial && !stalled && !failed && (
          <p role="status" className="text-center text-sm text-muted-foreground">
            {m.home_empty_end_title()}
          </p>
        )}
        {navigation(true)}
      </Tabs>
    </>
  );
}

function Workspace({ id, sources = false }: { id?: string; sources?: boolean }) {
  const locale = getLocale();
  const { settings, busy, save } = useContext(SidebarContext);
  const feeds = feedsFor(settings);
  const feed = feeds.find((candidate) => candidate.id === id);
  const search = settings.searchFeeds?.find((item) => item.id === id);
  const topic =
    settings.topicFeeds?.find((item) => item.id === id) ?? settings.zoneFeeds?.find((item) => item.id === id);
  const [edit, setEdit] = useState<Edit>();
  const actions = (
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <ShellPathLink
        path="/feeds"
        href={'/' + locale + '/feeds'}
        className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {m.feeds_title()}
      </ShellPathLink>
      {search && save && (
        <div className="flex items-center gap-1">
          <PinFeed feed={search} />
          <ManageSearchFeed feed={search} locale={locale} />
        </div>
      )}
      {feed && save && (
        <div className="flex flex-wrap items-center gap-1">
          <PinFeed feed={feed} />
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={(event) =>
              setEdit({ mode: 'copy', feed: { ...feed, id: crypto.randomUUID() }, opener: event.currentTarget })
            }
          >
            <Copy aria-hidden />
            {m.curation_puck_duplicate()}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={(event) => setEdit({ mode: 'edit', feed, opener: event.currentTarget })}
          >
            <Pencil aria-hidden />
            {m.library_collection_edit()}
          </Button>
        </div>
      )}
    </div>
  );
  return (
    <>
      {!id ? (
        <Directory feeds={feeds} edit={setEdit} />
      ) : feed ? (
        <Timeline key={sources ? 'sources' : 'activity'} feed={feed} sources={sources} actions={actions} />
      ) : (
        <>
          <SavedFeedControls id={id} locale={locale} />
          {actions}
          {id === 'updates' ? (
            <AuthorUpdates />
          ) : search ? (
            <div className="min-w-0 px-3 sm:px-0">
              <PageHeading>
                <bdi>{search.title}</bdi>
              </PageHeading>
              <SearchReader feed={search} />
            </div>
          ) : topic ? (
            <>
              <PageHeading>
                <bdi>{topic.title}</bdi>
              </PageHeading>
              <TopicReader key={topicKey(topic)} feed={topic} />
            </>
          ) : (
            <p role="status">{m.feeds_missing()}</p>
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
    <div
      className={
        props.id ? 'mx-auto w-full max-w-3xl pb-6 sm:px-6 sm:pt-2' : 'mx-auto w-full max-w-3xl px-4 py-6 sm:px-6'
      }
    >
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
