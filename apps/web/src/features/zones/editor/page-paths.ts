import { platformRegistry, walkStructuralContent, type CompositionNode, type ZonePage } from '@rezics/composition';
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

export function pathChanges(saved: ZoneConfigurationResponse, pages: ZonePage[]) {
  const routes = new Map<string, string>();
  for (const page of pages) {
    const previous = saved.configuration.pages.find(({ id }) => id === page.id);
    if (!previous) continue;
    for (const path of [previous.route, ...(previous.aliases ?? [])]) {
      if (path !== page.route && (path === previous.route || !page.aliases?.includes(path)))
        routes.set(path, page.route);
    }
  }
  return routes;
}

/** Site-relative links in a grid have no locale prefix. Keep suffixes opaque during renames. */
export function* localLinks(zoneId: string, nodes: Iterable<CompositionNode>) {
  const prefix = '/zones/' + zoneId;
  for (const { type, props } of nodes) {
    if (type === 'Section' && typeof props.moreRoute === 'string' && props.moreRoute) {
      yield {
        block: props.id,
        index: -1,
        label: props.title,
        path: props.moreRoute,
        suffix: '',
        replace(path: string) {
          if (path) props.moreRoute = path;
          else delete props.moreRoute;
        },
      };
    }
    if (type !== 'LinkGrid' || !Array.isArray(props.links)) continue;
    for (const [index, link] of props.links.entries()) {
      if (typeof link?.href !== 'string' || !link.href.startsWith(prefix)) continue;
      const rest = link.href.slice(prefix.length);
      const address = rest.split(/[?#]/, 1)[0]!;
      if (address && !address.startsWith('/')) continue;
      const path = address.slice(1);
      if (path === 'subjects' || path.startsWith('subjects/')) continue;
      yield {
        block: props.id,
        index,
        label: link.label as unknown,
        path,
        suffix: rest.slice(address.length),
        rename(text: string, language?: string) {
          link.label = language ? { ...link.label, [language]: text } : text;
        },
        replace(path: string, suffix: string) {
          link.href = prefix + (path ? '/' + path : '') + suffix;
        },
      };
    }
  }
}

/** Update local references once, after paths settle. No prefix replacement or cross-site rewriting. */
export function pageLinksForSave(saved: ZoneConfigurationResponse, draft: ZoneConfigureInput): ZoneConfigureInput {
  const next = structuredClone(draft);
  const routes = pathChanges(saved, next.configuration.pages);
  if (!routes.size) return next;
  for (const { document } of next.configuration.pages) {
    for (const link of localLinks(saved.zone.id, walkStructuralContent(platformRegistry, document.content))) {
      const route = routes.get(link.path);
      if (route !== undefined) link.replace(route, link.suffix);
    }
  }
  return next;
}
