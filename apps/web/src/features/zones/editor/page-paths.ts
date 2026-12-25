import { platformRegistry, walkStructuralContent, type ZonePage } from '@rezics/composition';
import type { ZoneConfigurationResponse, ZoneConfigureInput } from './model';

export function byRoute(a: ZonePage, b: ZonePage) {
  return a.route < b.route ? -1 : a.route > b.route ? 1 : 0;
}

export function pagePaths(page: ZonePage, route: string, aliases: string[]): ZonePage {
  const next = { ...page, route };
  if (aliases.length) next.aliases = aliases;
  else delete next.aliases;
  return next;
}

/** Keep the saved address once, never intermediate keystrokes. Removing it is an explicit edit. */
export function renamePage(page: ZonePage, saved: ZonePage | undefined, route: string) {
  const aliases = [...(page.aliases ?? [])];
  if (saved && route === saved.route)
    return pagePaths(
      page,
      route,
      aliases.filter((path) => path !== route),
    );
  if (saved && page.route === saved.route) aliases.push(saved.route);
  return pagePaths(page, route, aliases);
}

/** Update local references once, after paths settle. No prefix replacement or cross-site rewriting. */
export function pageLinksForSave(saved: ZoneConfigurationResponse, draft: ZoneConfigureInput): ZoneConfigureInput {
  const next = structuredClone(draft);
  const routes = new Map<string, string>();
  for (const page of next.configuration.pages) {
    const previous = saved.configuration.pages.find(({ id }) => id === page.id);
    if (!previous) continue;
    for (const path of [previous.route, ...(previous.aliases ?? [])]) {
      if (path !== page.route && (path === previous.route || !page.aliases?.includes(path)))
        routes.set(path, page.route);
    }
  }
  if (!routes.size) return next;
  const prefix = '/zones/' + saved.zone.id;
  for (const { document } of next.configuration.pages) {
    for (const { type, props } of walkStructuralContent(platformRegistry, document.content)) {
      if (type === 'Section' && typeof props.moreRoute === 'string') {
        const route = routes.get(props.moreRoute);
        if (route === '') delete props.moreRoute;
        else if (route !== undefined) props.moreRoute = route;
      } else if (type === 'LinkGrid' && Array.isArray(props.links)) {
        for (const link of props.links) {
          if (typeof link?.href !== 'string' || !link.href.startsWith(prefix + '/')) continue;
          const relative = link.href.slice(prefix.length + 1);
          const [path] = relative.split(/[?#]/, 1);
          const route = routes.get(path!);
          if (route !== undefined) link.href = prefix + (route ? '/' + route : '') + relative.slice(path!.length);
        }
      }
    }
  }
  return next;
}
