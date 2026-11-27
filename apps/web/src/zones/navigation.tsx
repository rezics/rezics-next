import { ChevronDown } from 'lucide-react';
import type { ZonePublic } from './appearance';
import { zoneRouteHref } from './destinations';

type ZoneRouteGroup = {
  route: string;
  children: string[];
};

/** A section is the shallowest configured prefix that the native shell actually disclosed. */
export function zoneRouteGroups(entries: ReadonlyArray<{ route: string }>): ZoneRouteGroup[] {
  const visible = new Set(entries.map(({ route }) => route));
  const roots: string[] = [];
  const descendants = new Map<string, string[]>();
  for (const { route } of entries) {
    let parent: string | undefined;
    for (let slash = route.indexOf('/'); slash > 0; slash = route.indexOf('/', slash + 1)) {
      const prefix = route.slice(0, slash);
      if (visible.has(prefix)) {
        parent = prefix;
        break;
      }
    }
    if (parent === undefined) {
      roots.push(route);
      continue;
    }
    const children = descendants.get(parent);
    if (children) children.push(route);
    else descendants.set(parent, [route]);
  }
  return roots.map((route) => ({ route, children: descendants.get(route) ?? [] }));
}

const routeControl =
  'inline-flex min-h-11 max-w-full items-center border-b-2 border-transparent px-2 py-1 text-sm font-medium text-muted-foreground [overflow-wrap:anywhere] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring';

export function ZoneRouteNavigation({
  zone,
  locale,
  current,
  name,
  label,
}: {
  zone: Pick<ZonePublic, 'id' | 'navigation'>;
  locale: string;
  current: string | undefined;
  name: string;
  label: (segment: string) => string;
}) {
  if (zone.navigation.length === 0) return null;

  function routeLabel(route: string): string {
    return route.split('/').map(label).join(' / ');
  }

  function pageLink(route: string, displayedRoute = route) {
    return (
      <a
        href={zoneRouteHref(locale, zone.id, route)}
        aria-current={route === current ? 'page' : undefined}
        className={routeControl + ' aria-[current=page]:border-primary aria-[current=page]:text-foreground'}
      >
        {routeLabel(displayedRoute)}
      </a>
    );
  }

  return (
    <nav aria-label={name} className="min-w-0 max-w-full">
      <ul className="flex min-w-0 max-w-full flex-wrap items-start gap-x-1">
        {zoneRouteGroups(zone.navigation).map(({ route, children }) => {
          const active = current !== undefined && (current === route || children.includes(current));
          return (
            <li key={route} className="min-w-0 max-w-full">
              {children.length === 0 ? (
                pageLink(route)
              ) : (
                <details open={active || undefined} className="group/zone-section min-w-0 max-w-full">
                  <summary
                    data-current-section={active || undefined}
                    className={
                      routeControl +
                      ' cursor-pointer list-none gap-1 [&::-webkit-details-marker]:hidden data-[current-section=true]:text-foreground'
                    }
                  >
                    <span className="min-w-0">{routeLabel(route)}</span>
                    <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open/zone-section:rotate-180" />
                  </summary>
                  <ul className="mb-1 grid min-w-0 border-s border-border ps-2">
                    <li className="min-w-0">{pageLink(route)}</li>
                    {children.map((child) => (
                      <li key={child} className="min-w-0">
                        {pageLink(child, child.slice(route.length + 1))}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
