import { createContext, lazy, Suspense, useContext, useId, useState, useEffect, type ReactNode } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Avatar, AvatarFallback, AvatarImage } from '@rezics/ui/shadcn/avatar';
import { Button } from '@rezics/ui/shadcn/button';
import { BookOpen, ChevronDown, LayoutGrid, ListChecks, Rss, UsersRound } from 'lucide-react';
import { feedPath, homeFeedTabLink, type FeedDefinition } from '../feeds/model';
import { arrangeSources, sidebarFeeds } from '../feeds/sidebar';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { shellFollowingQueryKey } from '../library/mine-following-refresh';
import { useOperationAdmission, useReaderCurrentOrigin } from '../session/reader';
import { navigationPathMatches, navigationPathname, type NavigationVisit } from './navigation';
import { shellNavigationLinkClass } from '@rezics/ui/platform-bar';
import { ShellPathLink } from './path-link';
import { useShellProduct, useShellWorkspaceNavigation } from './contextual-navigation';
import { useLocation } from '@tanstack/react-router';
import { SHELL_PIN_LIMIT, type ShellCommunity } from './community-navigation';
import {
  allTitle,
  defaultSidebar,
  itemKey,
  sectionItems,
  sectionTitle,
  sidebarSubscriptions,
  subscription,
  type SidebarSection,
} from './sidebar-model';
import { SidebarContext, StarAction } from './sidebar-controls';
import { SidebarCustomizer } from './sidebar-customizer';
import { useSidebarSettings } from './use-sidebar-settings';

const CommunitiesContext = createContext<ReactNode>(null);
const FeedShortcuts = lazy(() =>
  import('../feeds/shortcuts').then(({ FeedShortcuts }) => ({ default: FeedShortcuts })),
);
export const shellGuestZonesQueryKey = (locale: string) => ['shell-guest-zones', locale] as const;
const DisclosureContext = createContext<{
  open: Record<string, boolean>;
  toggle?: (id: string, value: boolean) => void;
}>({ open: {} });

function SharedDisclosure({ children, scope = '' }: { children: ReactNode; scope?: string }) {
  const [local, setLocal] = useState({ scope, open: {} as Record<string, boolean> });
  const open = local.scope === scope ? local.open : {};
  return (
    <DisclosureContext
      value={{
        open,
        toggle: (id, value) =>
          setLocal((previous) => ({
            scope,
            open: { ...(previous.scope === scope ? previous.open : {}), [id]: value },
          })),
      }}
    >
      {children}
    </DisclosureContext>
  );
}

export function SideNavProvider({ communities, children }: { communities?: ReactNode; children: ReactNode }) {
  return communities === undefined ? (
    <ShellCommunitiesProvider>{children}</ShellCommunitiesProvider>
  ) : (
    <SharedDisclosure>
      <CommunitiesContext value={communities}>{children}</CommunitiesContext>
    </SharedDisclosure>
  );
}
export const useSideNavCommunities = () => useContext(CommunitiesContext);

function SourceGroup({
  section,
  title,
  context,
  activity,
  children,
}: {
  section: SidebarSection;
  title: string;
  context: NavigationVisit;
  activity?: FeedDefinition | undefined;
  children: (visible: boolean) => ReactNode;
}) {
  const { open, toggle } = useContext(DisclosureContext);
  const expanded = !toggle || (open[section.id] ?? !section.collapsed);
  const contentId = useId();
  const path = activity && feedPath(activity.id);
  const heading = <bdi className="min-w-0 wrap-anywhere">{title}</bdi>;
  const disclosure = toggle && (
    <button
      type="button"
      className={`${shellNavigationLinkClass} w-full justify-between ${path ? 'ps-4' : 'font-semibold'}`}
      aria-label={path ? m.feeds_sources() + ' · ' + title : title}
      aria-expanded={expanded}
      aria-controls={contentId}
      onClick={() => toggle(section.id, !expanded)}
    >
      {path ? m.feeds_sources() : heading}
      <ChevronDown aria-hidden className={`size-4 shrink-0 ${expanded ? '' : '-rotate-90 rtl:rotate-90'}`} />
    </button>
  );
  return (
    <section data-shell-navigation-group={section.id} className="min-w-0 border-t border-border/60 py-1">
      <div className="min-w-0 text-muted-foreground">
        <h2 className="min-w-0">
          {path ? (
            <ShellPathLink
              path={path}
              href={`/${context.locale}${path}`}
              className={`${shellNavigationLinkClass} font-semibold`}
              aria-current={navigationPathMatches(context, path, 'exact') ? 'page' : undefined}
            >
              {heading}
            </ShellPathLink>
          ) : (
            disclosure || <span className="px-2 font-semibold">{heading}</span>
          )}
        </h2>
        {path && disclosure}
      </div>
      <div id={contentId} hidden={!expanded}>
        {children(expanded)}
      </div>
    </section>
  );
}
function FeedSection({
  feed,
  section,
  context,
}: {
  feed: FeedDefinition;
  section: SidebarSection;
  context: NavigationVisit;
}) {
  return (
    <SourceGroup section={section} title={feed.title} activity={feed} context={context}>
      {(expanded) =>
        expanded && (
          <Suspense
            fallback={
              <p role="status" className="px-3 text-xs text-muted-foreground">
                {m.candidate_loading()}
              </p>
            }
          >
            <FeedShortcuts feed={feed} limit={section.limit} />
          </Suspense>
        )
      }
    </SourceGroup>
  );
}

function sidebarResourceKind(kind: ShellCommunity['kind']) {
  switch (kind) {
    case 'zone':
      return m.library_following_kind_zone();
    case 'realm':
    case 'joined':
      return m.library_following_kind_realm();
    case 'subject':
    case 'actor':
    case 'organization':
      return m.home_card_kind_subject();
    case 'collection':
      return m.library_following_kind_collection();
  }
}

const siteZoneIcons = new Map([
  ['/zones', LayoutGrid],
  ['/realms/directory', UsersRound],
  ['/books', BookOpen],
]);

function matchesSidebarResource(context: NavigationVisit, item: ShellCommunity) {
  const exact = item.kind === 'link' || item.path === '/zones' || item.path === '/realms/directory';
  return navigationPathMatches(context, item.path, exact ? 'exact' : 'prefix');
}

function SidebarResourceLink({ item, context }: { item: ShellCommunity; context: NavigationVisit }) {
  const subtitle = sidebarResourceKind(item.kind);
  const Icon = item.kind === 'zone' && siteZoneIcons.get(item.path);
  const portrait = (size: 'sm' | 'lg') =>
    Icon ? (
      <Icon aria-hidden className={size === 'sm' ? 'size-5 shrink-0' : 'size-8 shrink-0'} />
    ) : (
      <Avatar size={size} aria-hidden>
        {item.avatar && <AvatarImage src={item.avatar} alt="" />}
        <AvatarFallback>{Array.from(item.title.trim())[0]?.toUpperCase()}</AvatarFallback>
      </Avatar>
    );
  return (
    <ShellPathLink
      path={/[?#]/.test(item.path) ? undefined : item.path}
      href={`/${context.locale}${item.path}`}
      title={subtitle ? undefined : item.title}
      linkPreview={
        subtitle ? { title: item.title, lang: item.titleLanguage, subtitle, visual: portrait('lg') } : undefined
      }
      aria-current={matchesSidebarResource(context, item) ? 'page' : undefined}
      className={`${shellNavigationLinkClass} flex-1`}
    >
      {portrait('sm')}
      <span lang={item.titleLanguage} className="min-w-0 wrap-anywhere">
        {item.title}
      </span>
    </ShellPathLink>
  );
}

function BrowseSection({
  section,
  items,
  context,
  personal,
  activity,
}: {
  section: SidebarSection;
  items: ShellCommunity[];
  context: NavigationVisit;
  personal: boolean;
  activity?: FeedDefinition | undefined;
}) {
  const [more, setMore] = useState(false);
  const compact = section.limit > 0 && items.length > section.limit;
  const rows = compact && !more ? items.slice(0, section.limit) : items;
  const filter = personal ? subscription(section.id) : undefined;
  const inventory = section.id === 'owned' ? '/my/zones' : section.id === 'joined' ? '/realms' : undefined;
  const allPath = personal ? (inventory ?? (filter ? '/library/following' : undefined)) : undefined;
  const active =
    allPath &&
    navigationPathMatches(context, allPath, 'exact') &&
    (!filter || new URLSearchParams(context.searchStr).get('kind') === filter);
  if (!allPath && !items.length) return null;
  return (
    <SourceGroup
      section={section}
      title={filter === 'zone' ? m.sidebar_followed_zones() : (activity?.title ?? sectionTitle(section))}
      activity={activity}
      context={context}
    >
      {() => (
        <ul className="grid min-w-0 gap-0.5 ps-2">
          {rows.map((item) => (
            <li key={itemKey(item)} className="flex min-w-0 items-center">
              <SidebarResourceLink item={item} context={context} />
              {personal && !['recent', 'owned', 'joined', 'updates'].includes(section.id) && (
                <StarAction item={itemKey(item)} name={item.title} />
              )}
            </li>
          ))}
          {compact && (
            <li>
              <button
                type="button"
                aria-expanded={more}
                onClick={() => setMore(!more)}
                className={`${shellNavigationLinkClass} w-full text-muted-foreground`}
              >
                {more ? m.disclosure_show_less() : m.disclosure_show_more()}
              </button>
            </li>
          )}
          {allPath && (
            <li>
              <ShellPathLink
                path={allPath}
                search={filter ? { kind: filter } : undefined}
                href={`/${context.locale}${allPath}${filter ? '?kind=' + filter : ''}`}
                className={`${shellNavigationLinkClass} text-muted-foreground`}
                title={filter ? m.library_nav_following() : undefined}
                aria-current={active ? 'page' : undefined}
              >
                <ListChecks aria-hidden className="size-4 shrink-0" />
                <span>{filter ? allTitle(filter) : sectionTitle(section)}</span>
              </ShellPathLink>
            </li>
          )}
        </ul>
      )}
    </SourceGroup>
  );
}

export function SideNav({
  items,
  pathname,
  searchStr = '',
  loading = false,
  unavailable = false,
  showFollowing = true,
  recent = [],
  dynamic = {},
}: {
  items: ShellCommunity[];
  pathname: string;
  searchStr?: string;
  loading?: boolean;
  unavailable?: boolean;
  showFollowing?: boolean;
  recent?: ShellCommunity[];
  dynamic?: Record<string, ShellCommunity[]>;
}) {
  const context = { locale: getLocale(), pathname, searchStr };
  const { settings, save, pending, failed } = useContext(SidebarContext);
  const ready = showFollowing && !pending && !failed;
  const feeds: ReturnType<typeof sidebarFeeds> = ready ? sidebarFeeds(settings) : new Map();
  const sections = ready ? arrangeSources(settings.sections, feeds) : settings.sections;
  return (
    <div aria-busy={loading || undefined} className="mt-2 grid min-w-0 gap-1">
      {sections
        .filter((s) => s.visible && (ready || s.id === 'zones'))
        .map((section) => {
          const feed = feeds.get(section.id);
          if (feed && !('sources' in feed)) {
            const path = feedPath(feed.id);
            const link =
              'stream' in feed
                ? {
                    ...homeFeedTabLink(context.locale, feed.id),
                    path: navigationPathname(context) === '/' ? undefined : ('/' as const),
                  }
                : {
                    path,
                    href: '/' + context.locale + path,
                    'aria-current': navigationPathMatches(context, path, 'exact') ? ('page' as const) : undefined,
                  };
            return (
              <ShellPathLink key={feed.id} {...link} className={shellNavigationLinkClass}>
                <Rss aria-hidden className="size-4 shrink-0" />
                <bdi className="min-w-0 wrap-anywhere">{feed.title}</bdi>
              </ShellPathLink>
            );
          }
          if (section.id.startsWith('feed:'))
            return feed && <FeedSection key={section.id} feed={feed} section={section} context={context} />;
          const rows = dynamic[section.id] ?? sectionItems(section, settings, items, recent);
          if (!subscription(section.id) && !rows.length && !['owned', 'joined'].includes(section.id)) return null;
          const selected =
            section.limit === 0
              ? rows.filter((row) => section.items.includes(itemKey(row)) || settings.favorites.includes(itemKey(row)))
              : rows;
          return (
            <BrowseSection
              key={section.id}
              section={section}
              context={context}
              items={selected}
              personal={ready}
              activity={feed}
            />
          );
        })}
      {unavailable && (
        <p role="status" className="px-3 text-xs text-muted-foreground">
          {m.shell_shortcuts_unavailable()}
        </p>
      )}
      {showFollowing && save && <SidebarCustomizer items={items} pathname={navigationPathname(context)} />}
    </div>
  );
}

const operations = ['follow.list', 'follow.get', 'collection.get'] as const;
function ShellCommunitiesProvider({ children }: { children: ReactNode }) {
  const locale = getLocale();
  const { pathname, searchStr, hash } = useLocation();
  const origin = useReaderCurrentOrigin(`shell-communities:${locale}`, operations);
  const product = useShellProduct();
  const preferences = hash === 'feeds' && navigationPathMatches({ locale, pathname }, '/settings', 'exact');
  const showSources = !useShellWorkspaceNavigation() && !product && !preferences;
  const readSettings = showSources || preferences;
  const admitted =
    origin.session.state === 'signed-in' && origin.hydrated && !!origin.subject && origin.allowed[0] === true;
  const enabled = showSources && admitted;
  const base = [...shellFollowingQueryKey(origin.subject), locale, origin.lifetime(0), origin.lifetime(2)];
  const { takeInitialFollows, ...controller } = useSidebarSettings(
    origin,
    readSettings && admitted,
    showSources ? [...base, sidebarSubscriptions(defaultSidebar, false)] : undefined,
  );
  const following = useOperationAdmission('follow.list');
  // A fresh Home visit must not choose the built-in default while account preferences are still gated.
  const preparing = readSettings && origin.session.state === 'signed-in' && following === 'unknown';
  const { settings } = controller;
  const visible = showSources && controller.enabled;
  const types = sidebarSubscriptions(settings, origin.allowed[2] === true);
  const read = useQuery(
    {
      queryKey: [...base, types],
      enabled: enabled && !controller.pending && types.length > 0,
      queryFn: async ({ signal, queryKey }) => {
        signal.throwIfAborted();
        if (!origin.current(0)) throw new DOMException('Community viewer changed', 'AbortError');
        const data = await (takeInitialFollows(queryKey, signal) ??
          import('./community-navigation-actions').then(({ readShellCommunities }) => {
            signal.throwIfAborted();
            if (!origin.current(0)) throw new DOMException('Community viewer changed', 'AbortError');
            return readShellCommunities({ data: types, signal });
          }));
        signal.throwIfAborted();
        if (!origin.current(0) || !data || data.subject !== origin.subject || data.locale !== locale)
          throw new Error('Community navigation unavailable');
        return data;
      },
      staleTime: 60_000,
      gcTime: 0,
      retry: false,
      refetchOnWindowFocus: false,
    },
    origin.client,
  );
  const data =
    visible && read.isSuccess && read.data.subject === origin.subject && read.data.locale === locale ? read.data : null;
  // Guest recommendations never enter a signed-in reader's private source list.
  const defaults = origin.session.state === 'signed-out';
  const guest = useQuery(
    {
      queryKey: shellGuestZonesQueryKey(locale),
      enabled: showSources && Boolean(defaults) && origin.hydrated,
      queryFn: async ({ signal }) => {
        const { readShellGuestZones } = await import('./guest-zone-navigation-action');
        signal.throwIfAborted();
        return readShellGuestZones({ data: locale, signal });
      },
      staleTime: 60_000,
      retry: false,
    },
    origin.client,
  );
  const first = [...(data?.items ?? []), ...(defaults ? (guest.data ?? []) : [])];
  const selected = [
    ...new Set(
      [...settings.favorites, ...settings.sections.filter((s) => s.visible).flatMap((s) => s.items)].flatMap((key) => {
        if (key.startsWith('collection:') && !origin.allowed[2]) return [];
        const match =
          /^(?:zone|realm|actor|organization|subject|collection):([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.exec(
            key,
          );
        return match?.[1] && !first.some((item) => itemKey(item) === key) ? [match[1]] : [];
      }),
    ),
  ].slice(0, SHELL_PIN_LIMIT);
  const pins = useQuery(
    {
      queryKey: [...base, 'selected', origin.lifetime(1), selected],
      enabled: visible && origin.allowed[1] === true && selected.length > 0 && !read.isFetching,
      queryFn: async ({ signal }) => {
        const { readSidebarPins } = await import('./community-navigation-actions');
        signal.throwIfAborted();
        if (!origin.current(0) || !origin.current(1)) throw new DOMException('Reader changed', 'AbortError');
        const response = await readSidebarPins({ data: selected, signal });
        if (
          !origin.current(0) ||
          !origin.current(1) ||
          !response ||
          response.subject !== origin.subject ||
          response.locale !== locale
        )
          throw new Error('Sidebar pins unavailable');
        return response.items;
      },
      staleTime: 60_000,
      gcTime: 0,
      retry: false,
    },
    origin.client,
  );
  const items = [
    ...new Map(
      [...first, ...(visible && origin.current(1) && pins.isSuccess ? pins.data : [])].map((item) => [
        itemKey(item),
        item,
      ]),
    ).values(),
  ].filter((item) => item.kind !== 'collection' || origin.current(2));
  const links = settings.sections
    .filter((s) => s.visible && s.id.startsWith('custom:'))
    .flatMap((section) => sectionItems(section, settings, items, []).filter((item) => item.kind === 'link'));
  const recent = useRecentItems(
    visible && settings.sections.some((s) => s.visible && s.id === 'recent') ? origin.lifetime(0) : '',
    pathname,
    [...items, ...links],
  );
  const sources = (['owned', 'joined', 'updates'] as const).filter((id) =>
    settings.sections.some((s) => s.id === id && s.visible),
  );
  const windows = useQueries(
    {
      queries: sources.map((source) => ({
        queryKey: [...base, 'inventory', source],
        enabled,
        queryFn: async ({ signal }: { signal: AbortSignal }) => {
          const { readDynamicSection } = await import('./community-navigation-actions');
          signal.throwIfAborted();
          if (!origin.current(0)) throw new DOMException('Reader changed', 'AbortError');
          const result = await readDynamicSection({ data: source, signal });
          if (!origin.current(0) || !result || result.subject !== origin.subject || result.locale !== locale)
            throw new Error('Sidebar unavailable');
          return result.items.filter((item) => !item.path.startsWith('/collections/') || origin.current(2));
        },
        staleTime: 60_000,
        gcTime: 0,
        retry: false,
      })),
    },
    origin.client,
  );
  const dynamic: Record<string, ShellCommunity[]> = visible
    ? Object.fromEntries(
        sources.map((source, index) => [source, windows[index]?.isSuccess ? (windows[index]?.data ?? []) : []]),
      )
    : {};
  const communities = (
    <>
      <SideNav
        key={origin.lifetime(0)}
        items={items}
        pathname={pathname}
        searchStr={searchStr}
        showFollowing={visible}
        recent={recent}
        dynamic={dynamic}
        loading={visible && read.isFetching}
        unavailable={
          visible &&
          (read.isError || pins.isError || windows.some((w) => w.isError) || Boolean(data?.unavailable?.length))
        }
      />
      {controller.failed && (
        <button type="button" className={shellNavigationLinkClass} onClick={controller.retry}>
          {m.shell_shortcuts_unavailable()} {m.changes_retry()}
        </button>
      )}
    </>
  );
  return (
    <SidebarContext
      value={{
        ...controller,
        pending: preparing || controller.pending,
        customize: visible && controller.save && (
          <SidebarCustomizer
            key={origin.lifetime(0)}
            items={items}
            pathname={navigationPathname({ locale, pathname })}
            inline
          />
        ),
      }}
    >
      <SharedDisclosure
        scope={
          origin.lifetime(0) +
          JSON.stringify(
            settings.sections
              .filter((s) => s.collapsed)
              .map((s) => s.id)
              .sort(),
          )
        }
      >
        <CommunitiesContext value={communities}>{children}</CommunitiesContext>
      </SharedDisclosure>
    </SidebarContext>
  );
}

/** Keep only session-local references. A withdrawn shortcut immediately loses its label and destination. */
function useRecentItems(reader: string, pathname: string, items: ShellCommunity[]) {
  const [history, setHistory] = useState({ reader, keys: [] as string[] });
  const current = items.find((item) => matchesSidebarResource({ locale: getLocale(), pathname }, item));
  const key = current && itemKey(current);
  useEffect(() => {
    setHistory((previous) => {
      const keys = reader === previous.reader ? previous.keys : [];
      if (!reader || !key) return previous.reader === reader ? previous : { reader, keys: [] };
      return { reader, keys: [key, ...keys.filter((k) => k !== key)].slice(0, 12) };
    });
  }, [reader, key]);
  return reader && history.reader === reader
    ? history.keys.flatMap((k) => items.find((item) => itemKey(item) === k) ?? [])
    : [];
}
