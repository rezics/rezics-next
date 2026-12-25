import { createContext, lazy, Suspense, useContext, useId, useState, useEffect, type ReactNode } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Avatar, AvatarFallback, AvatarImage } from '@rezics/ui/shadcn/avatar';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown, List, ListChecks, Rss } from 'lucide-react';
import { feedPath, feedsFor, homeFeedTabLink, type FeedDefinition } from '../feeds/model';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { shellFollowingQueryKey } from '../library/mine-following-refresh';
import { useOperationAdmission, useReaderCurrentOrigin } from '../session/reader';
import { navigationPathMatches, navigationPathname, type NavigationVisit } from './navigation';
import { shellNavigationLinkClass } from '@rezics/ui/platform-bar';
import { ShellPathLink } from './path-link';
import { useShellWorkspaceNavigation } from './contextual-navigation';
import { useLocation } from '@tanstack/react-router';
import { SHELL_PIN_LIMIT, type ShellCommunity } from './community-navigation';
import {
  allTitle,
  itemKey,
  publicDirectory,
  sectionItems,
  sectionTitle,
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

function FeedSection({ feed, context }: { feed: FeedDefinition; context: NavigationVisit }) {
  const { open, toggle } = useContext(DisclosureContext);
  const group = 'feed:' + feed.id;
  const expanded = open[group] ?? false;
  const contentId = useId();
  const path = feedPath(feed.id);
  return (
    <section data-shell-navigation-group={group} className="min-w-0 border-t border-border/60 py-1">
      <div className="flex min-w-0 items-center text-muted-foreground">
        <h2 className="min-w-0 flex-1">
          <ShellPathLink
            path={path}
            href={`/${context.locale}${path}`}
            className={`${shellNavigationLinkClass} font-semibold`}
            aria-current={navigationPathMatches(context, path, 'exact') ? 'page' : undefined}
          >
            <bdi className="min-w-0 wrap-anywhere">{feed.title}</bdi>
          </ShellPathLink>
        </h2>
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          aria-label={feed.title}
          title={m.feeds_sources()}
          aria-expanded={expanded}
          aria-controls={contentId}
          onClick={() => toggle?.(group, !expanded)}
        >
          <ChevronDown aria-hidden className={expanded ? undefined : '-rotate-90 rtl:rotate-90'} />
        </Button>
      </div>
      <div id={contentId} hidden={!expanded}>
        {expanded && (
          <Suspense
            fallback={
              <p role="status" className="px-3 text-xs text-muted-foreground">
                {m.candidate_loading()}
              </p>
            }
          >
            <FeedShortcuts feed={feed} />
          </Suspense>
        )}
      </div>
    </section>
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

function SidebarResourceLink({ item, context }: { item: ShellCommunity; context: NavigationVisit }) {
  const subtitle = sidebarResourceKind(item.kind);
  const portrait = (size: 'sm' | 'lg') => (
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
      aria-current={
        navigationPathMatches(context, item.path, item.kind === 'link' ? 'exact' : 'prefix') ? 'page' : undefined
      }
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
}: {
  section: SidebarSection;
  items: ShellCommunity[];
  context: NavigationVisit;
  personal: boolean;
}) {
  const { settings } = useContext(SidebarContext);
  const contentId = useId();
  const [more, setMore] = useState(false);
  const compact = section.limit > 0 && items.length > section.limit;
  const rows = compact && !more ? items.slice(0, section.limit) : items;
  const { open, toggle } = useContext(DisclosureContext);
  const kind = subscription(section.id);
  const inventory = section.id === 'owned' ? '/my/zones' : section.id === 'joined' ? '/realms' : undefined;
  const filter = personal ? kind : undefined;
  const allPath =
    inventory ??
    (filter ? '/library/following' : kind === 'zone' || kind === 'realm' ? publicDirectory(kind, settings) : undefined);
  const active =
    allPath &&
    navigationPathMatches(context, allPath, 'exact') &&
    (!filter || new URLSearchParams(context.searchStr).get('kind') === filter);
  const expanded = !toggle || (open[section.id] ?? !section.collapsed);
  const label = kind ? allTitle(kind) : sectionTitle(section);
  const DirectoryIcon = filter ? ListChecks : List;
  if (!allPath && !items.length) return null;
  return (
    <section data-shell-navigation-group={section.id} className="min-w-0 border-t border-border/60 py-1">
      <div className="flex min-w-0 items-center text-muted-foreground">
        {allPath && (
          <h2 className="min-w-0 flex-1">
            <ShellPathLink
              path={allPath}
              search={filter ? { kind: filter } : undefined}
              href={`/${context.locale}${allPath}${filter ? '?kind=' + filter : ''}`}
              className={`${shellNavigationLinkClass} font-semibold`}
              title={filter ? m.library_nav_following() : undefined}
              aria-current={active ? 'page' : undefined}
            >
              <DirectoryIcon aria-hidden className="size-4 shrink-0" />
              <span>{label}</span>
            </ShellPathLink>
          </h2>
        )}
        {items.length > 0 && toggle && (
          <button
            type="button"
            className={`${shellNavigationLinkClass} font-semibold ${allPath ? 'min-w-10 justify-center' : 'w-full justify-between'}`}
            aria-label={sectionTitle(section)}
            aria-expanded={expanded}
            aria-controls={contentId}
            onClick={() => toggle(section.id, !expanded)}
          >
            {!allPath && <bdi className="min-w-0">{label}</bdi>}
            <ChevronDown aria-hidden className={`size-4 shrink-0 ${expanded ? '' : '-rotate-90 rtl:rotate-90'}`} />
          </button>
        )}
      </div>
      <ul id={contentId} hidden={!expanded || !items.length} className="grid min-w-0 gap-0.5 ps-2">
        {rows.map((item) => (
          <li key={itemKey(item)} className="group/item flex min-w-0 items-center">
            <SidebarResourceLink item={item} context={context} />
            {!['recent', 'owned', 'joined', 'updates'].includes(section.id) && (
              <span
                className={
                  settings.favorites.includes(itemKey(item))
                    ? undefined
                    : 'md:opacity-0 md:group-hover/item:opacity-100 md:focus-within:opacity-100'
                }
              >
                <StarAction item={itemKey(item)} />
              </span>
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
      </ul>
    </section>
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
  const feeds = ready ? feedsFor(settings).filter((feed) => feed.pinned) : [];
  const mixes = ready ? settings.feedMixes?.filter((mix) => mix.pinned) : undefined;
  return (
    <div aria-busy={loading || undefined} className="mt-2 grid min-w-0 gap-1">
      {feeds.map((feed) => (
        <FeedSection key={feed.id} feed={feed} context={context} />
      ))}
      {ready &&
        settings.topicFeeds
          ?.filter((feed) => feed.pinned)
          .map((feed) => {
            const path = feedPath(feed.id);
            return (
              <ShellPathLink
                key={feed.id}
                path={path}
                href={'/' + context.locale + path}
                className={shellNavigationLinkClass}
                aria-current={navigationPathMatches(context, path, 'exact') ? 'page' : undefined}
              >
                <Rss aria-hidden className="size-4 shrink-0" />
                <bdi className="min-w-0 wrap-anywhere">{feed.title}</bdi>
              </ShellPathLink>
            );
          })}
      {mixes?.map((mix) => (
        <ShellPathLink
          key={mix.id}
          {...homeFeedTabLink(context.locale, mix.id)}
          path={navigationPathname(context) === '/' ? undefined : '/'}
          className={shellNavigationLinkClass}
        >
          <Rss aria-hidden className="size-4 shrink-0" />
          <bdi className="min-w-0 wrap-anywhere">{mix.title}</bdi>
        </ShellPathLink>
      ))}
      {settings.sections
        .filter((s) => s.visible)
        .map((section) => {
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
              personal={showFollowing}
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
  const { pathname, searchStr } = useLocation();
  const origin = useReaderCurrentOrigin(`shell-communities:${locale}`, operations);
  const workspace = useShellWorkspaceNavigation();
  const enabled =
    !workspace &&
    origin.session.state === 'signed-in' &&
    origin.hydrated &&
    !!origin.subject &&
    origin.allowed[0] === true;
  const controller = useSidebarSettings(origin, enabled);
  const following = useOperationAdmission('follow.list');
  // A fresh Home visit must not choose the built-in default while account preferences are still gated.
  const preparing = !workspace && origin.session.state === 'signed-in' && following === 'unknown';
  const { settings, enabled: visible } = controller;
  const types = settings.sections.flatMap((s) => {
    const kind = subscription(s.id);
    return s.visible && kind && (kind !== 'collection' || origin.allowed[2]) ? [kind] : [];
  });
  const base = [...shellFollowingQueryKey(origin.subject), locale, origin.lifetime(0), origin.lifetime(2)];
  const read = useQuery(
    {
      queryKey: [...base, types],
      enabled: enabled && !controller.pending && types.length > 0,
      queryFn: async ({ signal }) => {
        const { readShellCommunities } = await import('./community-navigation-actions');
        signal.throwIfAborted();
        if (!origin.current(0)) throw new DOMException('Community viewer changed', 'AbortError');
        const data = await readShellCommunities({ data: types, signal });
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
  const defaults =
    origin.session.state === 'signed-out' ||
    (data && types.includes('zone') && !data.unavailable?.includes('zone') && !data.items.length && !data.more);
  const guest = useQuery(
    {
      queryKey: shellGuestZonesQueryKey(locale),
      enabled: !workspace && Boolean(defaults) && origin.hydrated,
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
    <SidebarContext value={preparing ? { ...controller, pending: true } : controller}>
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
  const current = items.find((item) =>
    navigationPathMatches({ locale: getLocale(), pathname }, item.path, item.kind === 'link' ? 'exact' : 'prefix'),
  );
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
