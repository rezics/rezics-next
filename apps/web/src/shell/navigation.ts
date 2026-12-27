import type { LucideIcon } from 'lucide-react';
import type { useOperation } from '../kernel/exposure';
import type { locales } from '../paraglide/runtime.js';
import type { SessionState } from '../session/state';

export type NavigationSession = SessionState | 'unknown';
export type NavigationContext = Readonly<{ locale: (typeof locales)[number]; pathname: string }>;
export type NavigationVisit = NavigationContext & Readonly<{ searchStr?: string }>;
export type NavigationOperation = Parameters<typeof useOperation>[0];
export type NavigationContribution = Readonly<
  {
    /** Stable, owner-namespaced identity, independent of label and locale. */
    id: string;
    order: number;
    label: string | ((context: NavigationContext) => string);
    /** An unprefixed site path. Returning null omits a context-unsupported entry. */
    href: `/${string}` | ((context: NavigationContext) => `/${string}` | null);
    icon?: LucideIcon;
    match?: 'exact' | 'prefix' | 'query';
    signedIn?: boolean;
    /** Offer this static creation destination through sign-in without probing private capabilities. */
    guestSignIn?: boolean;
    /** Preserve an existing desktop-only destination without adding it to phone menus. */
    desktopOnly?: boolean;
    /** Keep a disabled destination visible when its existing operation is not offered. */
    retainWhenUnavailable?: boolean;
    /** Affordance only; the native destination still authorizes every read and command. */
    operation?: NavigationOperation;
  } & ({ kind: 'navigation'; group: 'primary' | 'personal' } | { kind: 'creation'; group: 'create' })
>;

export type ResolvedNavigationEntry = Readonly<
  Omit<NavigationContribution, 'label' | 'href'> & {
    label: string;
    path: `/${string}`;
    href: string;
    current: boolean;
    unavailable?: boolean;
  }
>;
const groups = { primary: 0, personal: 1, create: 2 } as const;

export type NavigationPlacement =
  | 'global-sidebar'
  | 'utilities'
  | 'account-work'
  | 'library-tools'
  | 'account-tools'
  | 'contextual';
const shellEssentials = [
  'shell.home',
  'shell.products',
  'shell.browse',
  'content.discussions',
  'shell.feeds',
  'shell.library',
];
const work = ['shell.studio', 'shell.drafts', 'knowledge.owned'];

function placementFor(entry: NavigationContribution) {
  if (entry.kind !== 'navigation') return;
  if (shellEssentials.includes(entry.id)) return 'global-sidebar';
  if (entry.group === 'primary') return 'utilities';
  if (work.includes(entry.id)) return 'account-work';
  // Inbox and personal Collections already have dedicated controls.
  if (entry.id === 'shell.inbox' || entry.id === 'shell.collections') return;
  return typeof entry.href === 'string' && entry.href.startsWith('/library/') ? 'library-tools' : 'account-tools';
}

/** Placement is shell presentation, independent of native operation admission. */
export function navigationForPlacement(
  entries: readonly NavigationContribution[],
  placement: NavigationPlacement,
  session: NavigationSession,
): readonly NavigationContribution[] {
  if (placement === 'contextual') return entries;
  const placed = entries.filter((entry) => placementFor(entry) === placement);
  if (placement === 'account-work') return placed.sort((a, b) => work.indexOf(a.id) - work.indexOf(b.id));
  if (placement !== 'global-sidebar') return placed;
  return placed
    .filter((entry) => !entry.signedIn || session === 'signed-in')
    .sort((a, b) => shellEssentials.indexOf(a.id) - shellEssentials.indexOf(b.id));
}

/** Copy static metadata into a snapshot; never register request or account state globally. */
export function createNavigation(contributions: readonly NavigationContribution[]): readonly NavigationContribution[] {
  const ids = new Set<string>();
  const entries = contributions.map((entry) => {
    if (!entry.id.trim() || !Number.isFinite(entry.order))
      throw new Error('Navigation requires a stable id and finite order');
    if (ids.has(entry.id)) throw new Error(`Duplicate navigation id: ${entry.id}`);
    ids.add(entry.id);
    return Object.freeze({ ...entry });
  });
  entries.sort(
    (a, b) => groups[a.group] - groups[b.group] || a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  return Object.freeze(entries);
}

function pathOnly(path: string): string {
  return path.split(/[?#]/, 1)[0]!.replace(/\/+$/, '') || '/';
}

/** Router pathnames may already be unprefixed; document and story paths may include the current locale. */
export function navigationPathname(context: NavigationContext): string {
  const path = pathOnly(context.pathname);
  const prefix = `/${context.locale}`;
  return path === prefix ? '/' : path.startsWith(`${prefix}/`) ? path.slice(prefix.length) : path;
}

export function navigationPathMatches(
  context: NavigationContext,
  destination: string,
  match: 'exact' | 'prefix',
): boolean {
  const pathname = navigationPathname(context);
  const path = pathOnly(destination);
  return pathname === path || (match === 'prefix' && path !== '/' && pathname.startsWith(`${path}/`));
}

export function resolveNavigation(
  entries: readonly NavigationContribution[],
  context: NavigationVisit,
): readonly ResolvedNavigationEntry[] {
  const publicContext = Object.freeze({ locale: context.locale, pathname: navigationPathname(context) });
  const destinations = new Set<string>();
  const currentQueryPaths = new Set<string>();
  const resolved = entries.flatMap((entry): ResolvedNavigationEntry[] => {
    const path = typeof entry.href === 'function' ? entry.href(publicContext) : entry.href;
    if (path === null) return [];
    if (!path.startsWith('/') || path.startsWith('//') || /[\\\u0000-\u0020\u007f]/.test(path)) {
      throw new Error(`Navigation href must be a local path: ${entry.id}`);
    }
    const destination = `${entry.kind}:${path}`;
    if (destinations.has(destination)) throw new Error(`Duplicate navigation destination: ${path}`);
    destinations.add(destination);
    const currentPath = pathOnly(path);
    let current = navigationPathMatches(publicContext, currentPath, entry.match === 'prefix' ? 'prefix' : 'exact');
    if (current && entry.match === 'query') {
      const target = new URLSearchParams(path.split('#', 1)[0]?.split('?', 2)[1]);
      const visited = new URLSearchParams(context.searchStr);
      current =
        target.size > 0 &&
        [...target].every(([key, value]) => {
          const values = visited.getAll(key);
          return values.length === 1 && values[0] === value;
        });
      if (current) currentQueryPaths.add(currentPath);
    }
    return [
      {
        ...entry,
        label: typeof entry.label === 'function' ? entry.label(publicContext) : entry.label,
        path,
        href: `/${context.locale}${path === '/' ? '' : path}`,
        current,
      },
    ];
  });
  return resolved.map((entry) =>
    entry.current && entry.match !== 'query' && currentQueryPaths.has(pathOnly(entry.path))
      ? { ...entry, current: false }
      : entry,
  );
}
