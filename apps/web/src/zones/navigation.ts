import type { SecondaryDestination } from '../shell/secondary-navigation';
import { zonePathLabel } from './zone-title';

type ZoneNavigationRoute = { route: string; href: string };

export function zoneNavigationDestinations(
  routes: readonly ZoneNavigationRoute[],
  locale: string,
  current?: string,
  currentTitle?: string,
  currentLang?: string,
) {
  const admitted = new Set(routes.map(({ route }) => route));
  const children = new Map<string, ZoneNavigationRoute[]>();
  for (const entry of routes) {
    if (!entry.route) continue;
    let parent = entry.route;
    do {
      parent = parent.slice(0, Math.max(0, parent.lastIndexOf('/')));
    } while (parent && !admitted.has(parent));
    const siblings = children.get(parent) ?? [];
    siblings.push(entry);
    children.set(parent, siblings);
  }

  const link = ({ route, href }: ZoneNavigationRoute, parent: string) => ({
    href,
    current: route === current,
    label:
      route === current && currentTitle
        ? currentTitle
        : zonePathLabel(route.slice(parent ? parent.length + 1 : 0), locale),
    ...(route === current && currentTitle && currentLang ? { lang: currentLang } : {}),
  });
  const branch = (parent: string): SecondaryDestination[] =>
    (children.get(parent) ?? []).map((entry) => {
      const landing = link(entry, parent);
      const subpages = branch(entry.route);
      return subpages.length ? { label: landing.label, landing, children: subpages } : landing;
    });
  return branch('');
}
