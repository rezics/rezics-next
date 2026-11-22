import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import {
  Clapperboard,
  FilePenLine,
  FileText,
  Folders,
  Gamepad2,
  House,
  Inbox,
  Library,
  ReceiptText,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useOperation } from '../kernel/exposure';
import { m } from '../paraglide/messages.js';
import { knowledgeNavigation } from '../knowledge/navigation';
import { bookCatalogueNavigation } from '../books/catalogue/navigation';
import { discoveryCataloguePath } from '../search/search-params';
import {
  createNavigation,
  resolveNavigation,
  navigationForPlacement,
  type NavigationPlacement,
  type NavigationVisit,
  type NavigationContribution,
  type NavigationSession,
  type ResolvedNavigationEntry,
} from './navigation';

export const defaultNavigation = createNavigation([
  bookCatalogueNavigation,
  knowledgeNavigation,
  {
    id: 'catalogue.screen',
    kind: 'navigation',
    group: 'primary',
    order: 21,
    href: discoveryCataloguePath(['schema:Movie', 'schema:TVSeries']),
    label: ({ locale }) => m.nav_screen_catalogue({}, { locale }),
    icon: Clapperboard,
    match: 'query',
  },
  {
    id: 'catalogue.games',
    kind: 'navigation',
    group: 'primary',
    order: 22,
    href: discoveryCataloguePath(['schema:VideoGame']),
    label: ({ locale }) => m.nav_game_catalogue({}, { locale }),
    icon: Gamepad2,
    match: 'query',
  },
  {
    id: 'shell.home',
    kind: 'navigation',
    group: 'primary',
    order: 0,
    href: '/',
    label: ({ locale }) => m.nav_home({}, { locale }),
    icon: House,
  },
  {
    id: 'shell.search',
    kind: 'navigation',
    group: 'primary',
    order: 10,
    href: '/search',
    label: ({ locale }) => m.nav_search({}, { locale }),
    icon: Search,
  },
  {
    id: 'shell.library',
    kind: 'navigation',
    group: 'personal',
    order: 0,
    href: '/library',
    label: ({ locale }) => m.nav_library({}, { locale }),
    icon: Library,
    match: 'prefix',
    signedIn: true,
    operation: 'library_entry.list',
    retainWhenUnavailable: true,
  },
  {
    id: 'shell.collections',
    kind: 'navigation',
    group: 'personal',
    order: 5,
    href: '/library/collections',
    label: ({ locale }) => m.library_nav_collections({}, { locale }),
    icon: Folders,
    match: 'prefix',
    signedIn: true,
    operation: 'collection.list',
    retainWhenUnavailable: true,
  },
  {
    id: 'shell.orders',
    kind: 'navigation',
    group: 'personal',
    order: 10,
    href: '/orders',
    label: ({ locale }) => m.nav_orders({}, { locale }),
    icon: ReceiptText,
    match: 'prefix',
    signedIn: true,
    operation: 'order.list',
  },
  {
    id: 'shell.drafts',
    kind: 'navigation',
    group: 'personal',
    order: 15,
    href: '/drafts',
    label: ({ locale }) => m.nav_drafts({}, { locale }),
    icon: FileText,
    match: 'exact',
    signedIn: true,
  },
  {
    id: 'shell.studio',
    kind: 'navigation',
    group: 'personal',
    order: 16,
    href: '/studio',
    label: ({ locale }) => m.own_drafts_open_studio({}, { locale }),
    icon: FilePenLine,
    signedIn: true,
    match: 'prefix',
  },
  {
    id: 'shell.inbox',
    kind: 'navigation',
    group: 'personal',
    order: 20,
    href: '/inbox',
    label: ({ locale }) => m.nav_inbox({}, { locale }),
    icon: Inbox,
    match: 'prefix',
    signedIn: true,
    desktopOnly: true,
  },
  {
    id: 'shell.catalogue-moderation',
    kind: 'navigation',
    group: 'personal',
    order: 30,
    href: '/moderation/workbench',
    label: ({ locale }) => m.moderation_workbench_heading({}, { locale }),
    icon: ShieldCheck,
    match: 'prefix',
    signedIn: true,
  },
]);
const NavigationContextValue = createContext(defaultNavigation);

export function NavigationProvider({
  contributions = [],
  children,
}: {
  contributions?: readonly NavigationContribution[];
  children: ReactNode;
}) {
  const entries = useMemo(() => createNavigation([...defaultNavigation, ...contributions]), [contributions]);
  return <NavigationContextValue.Provider value={entries}>{children}</NavigationContextValue.Provider>;
}

const subscribe = () => () => {};
function OperationEntry({
  entry,
  children,
}: {
  entry: ResolvedNavigationEntry;
  children: (entry: ResolvedNavigationEntry) => ReactNode;
}) {
  const offered = useOperation(entry.operation!);
  return offered ? children(entry) : entry.retainWhenUnavailable ? children({ ...entry, unavailable: true }) : null;
}

/** Shared by the desktop rail, script-free links and phone menus/CreateSheet. */
export function NavigationEntries({
  context,
  session,
  kind,
  desktop = false,
  placement = 'contextual',
  children,
}: {
  context: NavigationVisit;
  session: NavigationSession;
  kind?: NavigationContribution['kind'];
  desktop?: boolean;
  placement?: NavigationPlacement;
  children: (entry: ResolvedNavigationEntry) => ReactNode;
}) {
  const entries = useContext(NavigationContextValue);
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return resolveNavigation(navigationForPlacement(entries, placement, session), context).map((entry) => {
    if ((kind && entry.kind !== kind) || (entry.desktopOnly && !desktop)) return null;
    if (entry.signedIn && (!hydrated || session !== 'signed-in')) {
      return entry.retainWhenUnavailable ? (
        <span key={entry.id} className="contents">
          {children({ ...entry, unavailable: true })}
        </span>
      ) : null;
    }
    return (
      <NavigationEntry key={entry.id} entry={entry}>
        {children}
      </NavigationEntry>
    );
  });
}

function NavigationEntry({
  entry,
  children,
}: {
  entry: ResolvedNavigationEntry;
  children: (entry: ResolvedNavigationEntry) => ReactNode;
}) {
  return entry.operation ? <OperationEntry entry={entry}>{children}</OperationEntry> : children(entry);
}

export const shellNavigationLinkClass =
  'flex min-h-10 min-w-0 items-center gap-2 rounded-md p-2 text-sm wrap-anywhere whitespace-normal outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-ring aria-disabled:pointer-events-none aria-[current=page]:bg-sidebar-accent aria-[current=page]:font-semibold aria-[current=page]:text-sidebar-accent-foreground';

export function NavigationLinks({
  label,
  className,
  ...props
}: Omit<Parameters<typeof NavigationEntries>[0], 'children'> & {
  label: string;
  className?: string;
}) {
  return (
    <nav aria-label={label} className={className ?? 'grid min-w-0 gap-1'}>
      <NavigationEntries {...props}>
        {(entry) => {
          const Icon = entry.icon;
          if (entry.unavailable)
            return (
              <span
                role="link"
                aria-disabled="true"
                aria-current={entry.current ? 'page' : undefined}
                title={m.library_subject_unavailable({}, { locale: props.context.locale })}
                className={`${shellNavigationLinkClass} text-muted-foreground`}
              >
                {Icon && <Icon aria-hidden="true" className="size-4 shrink-0" />}
                <span className="min-w-0 wrap-anywhere">{entry.label}</span>
                <span className="sr-only">{`: ${m.library_subject_unavailable({}, { locale: props.context.locale })}`}</span>
              </span>
            );
          return (
            <a href={entry.href} aria-current={entry.current ? 'page' : undefined} className={shellNavigationLinkClass}>
              {Icon && <Icon aria-hidden="true" className="size-4 shrink-0" />}
              <span className="min-w-0 wrap-anywhere">{entry.label}</span>
            </a>
          );
        }}
      </NavigationEntries>
    </nav>
  );
}
