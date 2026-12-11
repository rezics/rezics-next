import { createContext, useContext, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Avatar, AvatarFallback, AvatarImage } from '@rezics/ui/shadcn/avatar';
import { ChevronDown, Settings2 } from 'lucide-react';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { shellFollowingQueryKey } from '../library/mine-following-refresh';
import { useReaderCurrentOrigin } from '../session/reader';
import { useSession } from '../session/query';
import { navigationPathMatches, type NavigationVisit } from './navigation';
import { shellNavigationLinkClass } from './navigation-view';
import { ShellPathLink } from './path-link';
import { useShellWorkspaceNavigation } from './contextual-navigation';
import { useLocation } from '@tanstack/react-router';
import type { ShellCommunities } from './community-navigation';

const CommunitiesContext = createContext<ReactNode>(null);
type BrowseGroup = 'zones' | 'realms';
export const shellGuestZonesQueryKey = (locale: string) => ['shell-guest-zones', locale] as const;
const BrowseGroupContext = createContext<{
  open: Readonly<Record<BrowseGroup, boolean>>;
  setOpen?: (group: BrowseGroup, value: boolean) => void;
}>({ open: { zones: true, realms: true } });

export function SideNavProvider({ communities, children }: { communities?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState({ zones: true, realms: true });
  const setGroupOpen = (group: BrowseGroup, value: boolean) => {
    setOpen((previous) => (previous[group] === value ? previous : { ...previous, [group]: value }));
  };
  return (
    <BrowseGroupContext value={{ open, setOpen: setGroupOpen }}>
      {communities === undefined ? (
        <ShellCommunitiesProvider>{children}</ShellCommunitiesProvider>
      ) : (
        <CommunitiesContext value={communities}>{children}</CommunitiesContext>
      )}
    </BrowseGroupContext>
  );
}
export const useSideNavCommunities = () => useContext(CommunitiesContext);

function BrowseSection({
  group,
  title,
  items,
  context,
}: {
  group: BrowseGroup;
  title: string;
  items: ShellCommunities['items'];
  context: NavigationVisit;
}) {
  const { open, setOpen } = useContext(BrowseGroupContext);
  return (
    <details
      data-shell-navigation-group={group}
      className="group/browse min-w-0"
      open={open[group]}
      onToggle={(event) => setOpen?.(group, event.currentTarget.open)}
    >
      <summary
        className={`${shellNavigationLinkClass} cursor-pointer list-none justify-between font-semibold text-muted-foreground [&::-webkit-details-marker]:hidden`}
      >
        <span>{title}</span>
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 -rotate-90 group-open/browse:rotate-0" />
      </summary>
      <ul className="grid min-w-0 gap-1 ps-2">
        {items.map((item) => {
          const current = navigationPathMatches(context, item.path, 'prefix');
          return (
            <li key={item.id} className="min-w-0">
              <ShellPathLink
                path={item.path}
                href={`/${context.locale}${item.path}`}
                title={item.title}
                aria-current={current ? 'page' : undefined}
                className={shellNavigationLinkClass}
              >
                <Avatar size="sm" aria-hidden="true">
                  {item.avatar && <AvatarImage src={item.avatar} alt="" />}
                  <AvatarFallback>{Array.from(item.title.trim())[0]?.toUpperCase()}</AvatarFallback>
                </Avatar>
                <span lang={item.titleLanguage} className="min-w-0 wrap-anywhere">
                  {item.title}
                </span>
              </ShellPathLink>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

export function SideNav({
  items,
  pathname,
  footer,
  showFollowing = true,
}: {
  items: ShellCommunities['items'];
  pathname: string;
  footer?: ReactNode;
  showFollowing?: boolean;
}) {
  const locale = getLocale();
  const context = { locale, pathname };
  const zones = items.filter((item) => item.kind === 'zone');
  const realms = items.filter((item) => item.kind === 'realm');
  if (items.length === 0 && !showFollowing) return null;
  return (
    <div className="mt-3 grid min-w-0 gap-1 border-t border-border/60 pt-3">
      {zones.length > 0 && (
        <BrowseSection group="zones" title={m.following_kind_zone()} items={zones} context={context} />
      )}
      {realms.length > 0 && (
        <BrowseSection group="realms" title={m.public_account_realms()} items={realms} context={context} />
      )}
      {showFollowing && (
        <section aria-label={m.library_following_heading()} className="grid min-w-0 gap-1">
          {footer}
          <ShellPathLink
            path="/library/following"
            href={`/${locale}/library/following`}
            className={`${shellNavigationLinkClass} text-muted-foreground`}
            aria-current={navigationPathMatches(context, '/library/following', 'exact') ? 'page' : undefined}
          >
            <Settings2 aria-hidden="true" className="size-4 shrink-0" />
            <span className="min-w-0 wrap-anywhere">{m.shell_manage_following()}</span>
          </ShellPathLink>
        </section>
      )}
    </div>
  );
}

const operations = ['follow.list'] as const;
/** The rail and drawer share one view of the current guest or followed destinations. */
function ShellCommunitiesProvider({ children }: { children: ReactNode }) {
  const locale = getLocale();
  const { pathname } = useLocation();
  const { state: session } = useSession();
  const origin = useReaderCurrentOrigin(`shell-communities:${locale}`, operations);
  const current = () => origin.current(0);
  const workspace = useShellWorkspaceNavigation();
  const showGuestZones = !workspace && session === 'signed-out' && origin.hydrated;
  const showFollowing =
    !workspace && session === 'signed-in' && origin.hydrated && !!origin.subject && origin.allowed[0] === true;
  const guest = useQuery(
    {
      queryKey: shellGuestZonesQueryKey(locale),
      enabled: showGuestZones,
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
  const read = useQuery(
    {
      queryKey: [...shellFollowingQueryKey(origin.subject), locale, origin.lifetime(0)],
      enabled: showFollowing,
      queryFn: async ({ signal }) => {
        const guard = () => {
          if (signal.aborted || !current()) throw new DOMException('Community viewer changed', 'AbortError');
        };
        guard();
        const { readShellCommunities } = await import('./community-navigation-actions');
        guard();
        const data = await readShellCommunities();
        guard();
        if (!data || data.subject !== origin.subject || data.locale !== locale)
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
  const visible = showFollowing && current();
  const data = read.isSuccess && read.data.subject === origin.subject && read.data.locale === locale ? read.data : null;
  const loading = !read.isError && !data;
  const status =
    read.isError || data?.unavailable?.length
      ? m.library_follow_unavailable()
      : loading
        ? m.library_follow_loading()
        : data && data.items.length === 0
          ? m.library_following_page_empty()
          : null;
  const communities = (
    <SideNav
      items={showGuestZones ? (guest.data ?? []) : visible ? (data?.items ?? []) : []}
      pathname={pathname}
      showFollowing={visible}
      footer={
        visible && status ? (
          <p
            role="status"
            aria-busy={loading || undefined}
            className="min-w-0 px-3 py-2 text-xs wrap-anywhere text-muted-foreground"
          >
            {status}
          </p>
        ) : null
      }
    />
  );
  return <CommunitiesContext value={communities}>{children}</CommunitiesContext>;
}
