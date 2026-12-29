import { ArrowLeft, Box, FileStack, FolderHeart, House, Package, PanelTop, type LucideIcon } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { ShellContextNavigation } from '../shell/contextual-navigation';
import type { SecondaryDestination, SecondaryLink, SecondaryMenu } from '../shell/secondary-navigation';
import { zoneRouteHref } from './destinations';

function PageLink({ link, icon: Icon }: { link: SecondaryLink; icon?: LucideIcon }) {
  return (
    <a
      href={link.href}
      aria-current={link.current ? 'page' : undefined}
      className="ui-touch-target flex min-h-11 min-w-0 items-center gap-3 rounded-lg px-3 py-2 text-sm wrap-anywhere hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-ring aria-[current=page]:bg-sidebar-accent aria-[current=page]:font-semibold"
    >
      {Icon && <Icon aria-hidden className="size-4 shrink-0" />}
      <span lang={link.lang}>{link.label}</span>
    </a>
  );
}

function PageTree({
  pages,
  icons,
  nested = false,
}: {
  pages: readonly SecondaryDestination[];
  icons: ReadonlyMap<string, LucideIcon>;
  nested?: boolean;
}) {
  return (
    <ul className={nested ? 'ms-5 border-s border-sidebar-border ps-2' : undefined}>
      {pages.map((page) => {
        const branch = 'children' in page;
        const link = branch ? page.landing : page;
        return (
          <li key={link?.href ?? page.label}>
            {link ? (
              <PageLink link={link} {...(!nested ? { icon: icons.get(link.href) ?? PanelTop } : {})} />
            ) : (
              <h3 className="px-3 py-2 text-sm font-medium wrap-anywhere">{page.label}</h3>
            )}
            {branch && <PageTree pages={page.children} icons={icons} nested />}
          </li>
        );
      })}
    </ul>
  );
}

/** Use the same admitted tree as the header. A hidden Home must not be restored by its sidebar. */
export function ZoneSidebar({ menu, locale, zoneId }: { menu: SecondaryMenu; locale: string; zoneId: string }) {
  const { home, destinations } = menu;
  const icons = new Map([
    [zoneRouteHref(locale, zoneId, 'asset-versions'), Box],
    [zoneRouteHref(locale, zoneId, 'my-assets'), FolderHeart],
    [zoneRouteHref(locale, zoneId, 'packages'), Package],
    [zoneRouteHref(locale, zoneId, 'works'), FileStack],
  ]);
  return (
    <ShellContextNavigation workspace label={home.label}>
      <div data-zone-sidebar>
        {home.href && (
          <PageLink link={{ current: !!home.current, href: home.href, label: m.zone_home() }} icon={House} />
        )}
        <PageTree pages={destinations} icons={icons} />
        <div className="mt-3 border-t border-sidebar-border pt-3">
          <PageLink link={{ href: '/' + locale + '/zones', label: m.discover_zone_directory() }} icon={ArrowLeft} />
        </div>
      </div>
    </ShellContextNavigation>
  );
}
