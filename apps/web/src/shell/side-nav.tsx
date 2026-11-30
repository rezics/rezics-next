import { createContext, useContext, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Globe, PanelsTopLeft, Settings2, Users } from 'lucide-react';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { useReaderCurrentOrigin } from '../session/reader';
import { navigationPathMatches } from './navigation';
import { shellNavigationLinkClass } from './navigation-view';
import { useLocation } from '@tanstack/react-router';
import { ShellNavigationGroup } from './navigation-group';
import type { ShellCommunity } from './community-navigation';

const CommunitiesContext = createContext<{ communities: ReactNode; zones: ReactNode }>({
  communities: null,
  zones: null,
});
export function SideNavProvider({ communities, children }: { communities?: ReactNode; children: ReactNode }) {
  return communities === undefined ? (
    <FollowedCommunities>{children}</FollowedCommunities>
  ) : (
    <CommunitiesContext value={{ communities, zones: null }}>{children}</CommunitiesContext>
  );
}
export const useSideNavCommunities = () => useContext(CommunitiesContext).communities;
export const useSideNavZones = () => useContext(CommunitiesContext).zones;

function FollowLinks({ items, pathname }: { items: readonly ShellCommunity[]; pathname: string }) {
  const locale = getLocale();
  if (!items.length) return null;
  return (
    <ul className="grid min-w-0 gap-1">
      {items.map((item) => {
        const Icon = item.kind === 'zone' ? PanelsTopLeft : item.kind === 'realm' ? Globe : Users;
        const current = navigationPathMatches({ locale, pathname }, item.path, 'prefix');
        return (
          <li key={item.id} className="min-w-0">
            <a
              href={`/${locale}${item.path}`}
              title={item.title}
              aria-current={current ? 'page' : undefined}
              className={shellNavigationLinkClass}
            >
              <Icon aria-hidden="true" className="size-4 shrink-0" />
              <span
                data-community-label
                lang={item.titleLanguage}
                className="min-w-0 wrap-anywhere group-data-[collapsible=icon]:sr-only"
              >
                {item.title}
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

export function SideNav({
  items,
  pathname,
  footer,
}: {
  items: readonly ShellCommunity[];
  pathname: string;
  footer?: ReactNode;
}) {
  const locale = getLocale();
  return (
    <ShellNavigationGroup label={m.library_following_heading()} icon={Users}>
      <FollowLinks items={items} pathname={pathname} />
      <div data-community-footer className="min-w-0 empty:hidden">
        {footer}
      </div>
      <a
        href={`/${locale}/library/following`}
        title={m.shell_manage_following()}
        className={`${shellNavigationLinkClass} mt-1 text-muted-foreground`}
      >
        <Settings2 aria-hidden="true" className="size-4 shrink-0" />
        <span data-community-label className="min-w-0 wrap-anywhere group-data-[collapsible=icon]:sr-only">
          {m.shell_manage_following()}
        </span>
      </a>
    </ShellNavigationGroup>
  );
}

const operations = ['follow.list'] as const;
/** One identity/locale/gate-bound read shared by the rail and the phone drawer. */
function FollowedCommunities({ children }: { children: ReactNode }) {
  const locale = getLocale();
  const { pathname } = useLocation();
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
  const visible = origin.hydrated && !!origin.subject && origin.allowed[0] && current();
  const data = read.isSuccess && read.data.subject === origin.subject && read.data.locale === locale ? read.data : null;
  const loading = !read.isError && !data;
  const status =
    read.isError || (data && data.communities === null)
      ? m.library_follow_unavailable()
      : loading
        ? m.library_follow_loading()
        : data?.communities?.items.length === 0
          ? m.library_following_page_empty()
          : null;
  const communities = visible ? (
    <SideNav
      items={data?.communities?.items ?? []}
      pathname={pathname}
      footer={
        status ? (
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
  ) : null;
  const zones =
    visible && data?.zones ? (
      <>
        <FollowLinks items={data.zones.items} pathname={pathname} />
        {data.zones.more ? (
          <a href={`/${locale}/library/following?kind=zone`} className={shellNavigationLinkClass}>
            <Settings2 aria-hidden="true" className="size-4 shrink-0" />
            <span className="group-data-[collapsible=icon]:sr-only">{m.shell_manage_following()}</span>
          </a>
        ) : null}
      </>
    ) : null;
  return <CommunitiesContext value={{ communities, zones }}>{children}</CommunitiesContext>;
}
