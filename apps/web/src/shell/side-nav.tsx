import { createContext, useContext, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Compass, Globe, Settings2, Users } from 'lucide-react';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { useReaderCurrentOrigin } from '../session/reader';
import { useSession } from '../session/query';
import { navigationPathMatches, type NavigationSession, type NavigationVisit } from './navigation';
import { NavigationEntries, NavigationLink, shellNavigationLinkClass } from './navigation-view';
import { useLocation } from '@tanstack/react-router';
import type { ShellCommunities } from './community-navigation';

const CommunitiesContext = createContext<ReactNode>(null);
type BrowseGroup = 'zones' | 'realms';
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
        <FollowedCommunities>{children}</FollowedCommunities>
      ) : (
        <StaticCommunities content={communities}>{children}</StaticCommunities>
      )}
    </BrowseGroupContext>
  );
}
export const useSideNavCommunities = () => useContext(CommunitiesContext);

function StaticCommunities({ content, children }: { content: ReactNode; children: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <CommunitiesContext value={content ?? <SideNav items={[]} pathname={pathname} showFollowing={false} />}>
      {children}
    </CommunitiesContext>
  );
}

function FollowLinks({ items, context }: { items: ShellCommunities['items']; context: NavigationVisit }) {
  return items.map((item) => {
    const Icon = item.kind === 'zone' ? Compass : item.kind === 'realm' ? Globe : Users;
    const current = navigationPathMatches(context, item.path, 'prefix');
    return (
      <li key={item.id} className="min-w-0">
        <a
          href={`/${context.locale}${item.path}`}
          title={item.title}
          aria-current={current ? 'page' : undefined}
          className={shellNavigationLinkClass}
        >
          <Icon aria-hidden="true" className="size-4 shrink-0" />
          <span lang={item.titleLanguage} className="min-w-0 wrap-anywhere">
            {item.title}
          </span>
        </a>
      </li>
    );
  });
}

function BrowseSection({
  group,
  title,
  items,
  context,
  session,
  unavailable,
}: {
  group: BrowseGroup;
  title: string;
  items: ShellCommunities['items'];
  context: NavigationVisit;
  session: NavigationSession;
  unavailable: boolean;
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
        <NavigationEntries context={context} session={session} placement={group}>
          {(entry) => (
            <li>
              <NavigationLink entry={entry} locale={context.locale} />
            </li>
          )}
        </NavigationEntries>
        <FollowLinks items={items} context={context} />
      </ul>
      {unavailable && (
        <p role="status" className="px-3 py-2 text-xs text-muted-foreground">
          {m.library_follow_unavailable()}
        </p>
      )}
    </details>
  );
}

export function SideNav({
  items,
  pathname,
  footer,
  session = 'signed-out',
  showFollowing = true,
  unavailable = [],
}: {
  items: ShellCommunities['items'];
  pathname: string;
  footer?: ReactNode;
  session?: NavigationSession;
  showFollowing?: boolean;
  unavailable?: NonNullable<ShellCommunities['unavailable']>;
}) {
  const locale = getLocale();
  const context = { locale, pathname };
  const spaces = items.filter((item) => item.kind === 'space');
  return (
    <div className="mt-3 grid min-w-0 gap-1 border-t border-border/60 pt-3">
      <BrowseSection
        group="zones"
        title={m.following_kind_zone()}
        items={items.filter((item) => item.kind === 'zone')}
        context={context}
        session={session}
        unavailable={unavailable.includes('zone')}
      />
      <BrowseSection
        group="realms"
        title={m.public_account_realms()}
        items={items.filter((item) => item.kind === 'realm')}
        context={context}
        session={session}
        unavailable={unavailable.includes('space')}
      />
      {showFollowing && (
        <section aria-label={m.library_following_heading()} className="grid min-w-0 gap-1">
          {spaces.length > 0 && (
            <ul className="grid min-w-0 gap-1">
              <FollowLinks items={spaces} context={context} />
            </ul>
          )}
          {footer}
          <a
            href={`/${locale}/library/following`}
            className={`${shellNavigationLinkClass} text-muted-foreground`}
            aria-current={navigationPathMatches(context, '/library/following', 'exact') ? 'page' : undefined}
          >
            <Settings2 aria-hidden="true" className="size-4 shrink-0" />
            <span className="min-w-0 wrap-anywhere">{m.shell_manage_following()}</span>
          </a>
        </section>
      )}
    </div>
  );
}

const operations = ['follow.list'] as const;
/** One identity/locale/gate-bound read shared by the rail and the phone drawer. */
function FollowedCommunities({ children }: { children: ReactNode }) {
  const locale = getLocale();
  const { pathname } = useLocation();
  const { state: session } = useSession();
  const origin = useReaderCurrentOrigin(`shell-communities:${locale}`, operations);
  const current = () => origin.current(0);
  const read = useQuery(
    {
      queryKey: ['shell-communities', origin.subject, locale, origin.lifetime(0)],
      enabled: origin.hydrated && !!origin.subject && origin.allowed[0] === true,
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
  const visible = origin.hydrated && !!origin.subject && origin.allowed[0] === true && current();
  const data = read.isSuccess && read.data.subject === origin.subject && read.data.locale === locale ? read.data : null;
  const loading = !read.isError && !data;
  const status = read.isError
    ? m.library_follow_unavailable()
    : loading
      ? m.library_follow_loading()
      : data && data.items.length === 0
        ? m.library_following_page_empty()
        : null;
  const communities = (
    <SideNav
      items={visible ? (data?.items ?? []) : []}
      pathname={pathname}
      session={session}
      showFollowing={visible}
      unavailable={visible ? (data?.unavailable ?? []) : []}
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
