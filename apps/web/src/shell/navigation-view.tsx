import { shellNavigationLinkClass } from '@rezics/ui/platform-bar';
import { createContext, Fragment, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import {
  BookOpen,
  CalendarDays,
  ChartNoAxesColumn,
  FilePenLine,
  FileText,
  Folders,
  Grid2X2,
  LayoutGrid,
  House,
  Inbox,
  Library,
  LayoutTemplate,
  Map,
  MapPinned,
  Newspaper,
  ReceiptText,
  ShieldCheck,
} from 'lucide-react';
import { useTemplateMode } from '../templates/api';
import { useSession } from '../session/query';
import { useOperation } from '../kernel/exposure';
import { m } from '../paraglide/messages.js';
import { threadsNavigation } from '../threads/navigation';
import { knowledgeNavigation } from '../knowledge/navigation';
import { productsPath, productName } from './product-navigation';
import { ShellPathLink } from './path-link';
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
  knowledgeNavigation,
  ...threadsNavigation,
  {
    id: 'shell.products',
    kind: 'navigation',
    group: 'primary',
    order: 5,
    href: productsPath,
    label: ({ locale }) => productName('products', locale),
    icon: Grid2X2,
  },
  {
    id: 'shell.browse',
    kind: 'navigation',
    group: 'primary',
    order: 10,
    href: '/discover',
    label: ({ locale }) => m.discover_by_type({}, { locale }),
    icon: LayoutGrid,
  },
  {
    // Guests already have the site's configured Books shortcut in the navigation rail.
    id: 'shell.books',
    kind: 'navigation',
    signedIn: true,
    group: 'primary',
    order: 11,
    href: '/books',
    label: ({ locale }) => m.rw_home_books({}, { locale }),
    icon: BookOpen,
  },
  {
    id: 'templates.gallery',
    kind: 'navigation',
    group: 'primary',
    order: 22,
    href: '/templates',
    match: 'prefix',
    icon: LayoutTemplate,
    label: ({ locale }) => m.tpl_gallery_title({}, { locale }),
  },
  {
    id: 'templates.create',
    kind: 'creation',
    group: 'create',
    order: 22,
    href: '/templates?new=1',
    match: 'query',
    icon: LayoutTemplate,
    signedIn: true,
    label: ({ locale }) => m.tpl_gallery_new({}, { locale }),
  },
  {
    id: 'atlas.gallery',
    kind: 'navigation',
    group: 'primary',
    order: 23,
    href: '/atlases',
    icon: MapPinned,
    label: ({ locale }) => productName('worlds', locale),
  },
  {
    id: 'atlas.create',
    kind: 'creation',
    group: 'create',
    order: 23,
    href: '/atlases/new',
    signedIn: true,
    icon: MapPinned,
    label: ({ locale }) => m.atlas_gallery_new({}, { locale }),
  },
  {
    id: 'benchmarks.directory',
    kind: 'navigation',
    group: 'primary',
    order: 24,
    href: '/benchmarks',
    icon: ChartNoAxesColumn,
    label: ({ locale }) => m.benchmark_title({}, { locale }),
  },
  {
    id: 'semantic.catalogue',
    kind: 'navigation',
    group: 'primary',
    order: 25,
    href: '/catalogue',
    match: 'prefix',
    label: ({ locale }) => m.wikidesk_title({}, { locale }),
    icon: BookOpen,
  },
  {
    id: 'openings.directory',
    kind: 'navigation',
    group: 'primary',
    order: 26,
    href: '/openings',
    icon: CalendarDays,
    signedIn: true,
    operation: 'opening.read',
    label: ({ locale }) => m.opening_title({}, { locale }),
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
    id: 'shell.feeds',
    kind: 'navigation',
    group: 'personal',
    order: -1,
    href: '/feeds',
    label: ({ locale }) => m.feeds_title({}, { locale }),
    icon: Newspaper,
    signedIn: true,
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
    label: ({ locale }) => productName('studio', locale),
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
    id: 'shell.geography',
    kind: 'navigation',
    group: 'personal',
    order: 25,
    href: '/geography',
    label: ({ locale }) => m.geography_title({}, { locale }),
    icon: Map,
    signedIn: true,
    operation: 'geo.query',
  },
  {
    id: 'shell.geography-review',
    kind: 'navigation',
    group: 'personal',
    order: 26,
    href: '/geography/review',
    label: ({ locale }) => m.geography_adoptable({}, { locale }),
    signedIn: true,
    operation: 'geo.place_candidate',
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
    if (
      entry.id === 'shell.library' &&
      context.pathname.endsWith('/library/following') &&
      new URLSearchParams(context.searchStr).has('kind')
    )
      entry = { ...entry, current: false };
    if ((kind && entry.kind !== kind) || (entry.desktopOnly && !desktop)) return null;
    // Guest creation links lead to sign-in. Do not resolve private capabilities for the menu.
    if (kind === 'creation' && session === 'signed-out') {
      return entry.guestSignIn && !entry.operation ? <Fragment key={entry.id}>{children(entry)}</Fragment> : null;
    }
    if (entry.signedIn && (!hydrated || session !== 'signed-in')) {
      return entry.retainWhenUnavailable ? (
        <Fragment key={entry.id}>{children({ ...entry, unavailable: true })}</Fragment>
      ) : null;
    }
    return (
      <NavigationEntry key={entry.id} entry={entry}>
        {children}
      </NavigationEntry>
    );
  });
}

function TemplateNavigation({
  entry,
  children,
}: {
  entry: ResolvedNavigationEntry;
  children: (entry: ResolvedNavigationEntry) => ReactNode;
}) {
  const mode = useTemplateMode();
  if (mode === 'off' || (mode !== 'active' && entry.kind === 'creation')) return null;
  return children(entry);
}

function studioCreation(id: string) {
  return id === 'shell.studio-draft' || id === 'shell.studio-book';
}

function StudioCreationEntry({ children }: { children: ReactNode }) {
  const session = useSession();
  return session.state === 'signed-in' && session.csrfToken ? children : null;
}

function NavigationEntry({
  entry,
  children,
}: {
  entry: ResolvedNavigationEntry;
  children: (entry: ResolvedNavigationEntry) => ReactNode;
}) {
  if (studioCreation(entry.id)) return <StudioCreationEntry>{children(entry)}</StudioCreationEntry>;
  if (entry.id === 'templates.gallery' || entry.id === 'templates.create')
    return <TemplateNavigation entry={entry}>{children}</TemplateNavigation>;
  return entry.operation ? <OperationEntry entry={entry}>{children}</OperationEntry> : children(entry);
}

export function NavigationLink({
  entry,
  locale,
  clientRoute = false,
  menu = false,
  search,
}: {
  entry: ResolvedNavigationEntry;
  locale: NavigationVisit['locale'];
  clientRoute?: boolean;
  menu?: boolean;
  search?: Record<string, string>;
}) {
  const className = menu
    ? 'ui-menu-row aria-[current=page]:bg-accent aria-[current=page]:font-semibold'
    : shellNavigationLinkClass;
  const Icon = entry.icon;
  const current = entry.current ? 'page' : undefined;
  const content = (
    <>
      {Icon && <Icon aria-hidden="true" className="size-4 shrink-0" />}
      <span className="min-w-0 wrap-anywhere">{entry.label}</span>
    </>
  );
  if (entry.unavailable) {
    const unavailable = m.library_subject_unavailable({}, { locale });
    return (
      <span
        role="link"
        aria-disabled="true"
        aria-current={current}
        title={unavailable}
        className={`${className} text-muted-foreground`}
      >
        {content}
        <span className="sr-only">{`: ${unavailable}`}</span>
      </span>
    );
  }
  // These creation routes use fixed, single-valued query contracts. Other
  // contributed addresses keep their exact native query and fragment.
  const query =
    studioCreation(entry.id) || entry.id === 'templates.create' || entry.id === 'blog.create'
      ? Object.fromEntries(new URLSearchParams(entry.path.split('?')[1]))
      : search;
  const path = query ? (entry.path.split('?')[0] as `/${string}`) : entry.path;
  return (
    <ShellPathLink
      href={entry.href}
      path={clientRoute && !/[?#]/.test(path) ? path : undefined}
      search={query}
      aria-current={current}
      className={className}
    >
      {content}
    </ShellPathLink>
  );
}

export function NavigationLinks({
  label,
  className,
  clientRoute = false,
  ...props
}: Omit<Parameters<typeof NavigationEntries>[0], 'children'> & {
  label: string;
  className?: string;
  clientRoute?: boolean;
}) {
  return (
    <nav aria-label={label} className={className ?? 'grid min-w-0 gap-1'}>
      <NavigationEntries {...props}>
        {(entry) => <NavigationLink entry={entry} locale={props.context.locale} clientRoute={clientRoute} />}
      </NavigationEntries>
    </nav>
  );
}
