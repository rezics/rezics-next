import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { ListRow, ListRowLink } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { useIsMobile } from '@rezics/ui/hooks/use-mobile';
import { ShellContextNavigation } from '../shell/contextual-navigation';
import {
  BookOpenIcon,
  CheckIcon,
  ChevronDownIcon,
  FolderIcon,
  LibraryBigIcon,
  ListIcon,
  PinIcon,
  ShieldCheckIcon,
} from 'lucide-react';
import { useId, type ComponentProps, type ReactNode } from 'react';
import { useTemplateMode } from '../templates/api';
import { useOperation } from '../kernel/exposure';
import { useSession } from '../session';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { builtinCollectionDestinations, type BuiltinCollectionRecord } from './builtin-collections';
import type { LibraryPinsRead } from './pins-read';
import { compareCollectionTitles, type CollectionComparison } from './collection-comparison';
import { dynamicCollectionTitle } from './dynamic-collection';

export type LibraryDestination =
  | 'records'
  | 'tracked'
  | 'continue'
  | 'collections'
  | 'follow-counts'
  | 'progress'
  | 'history'
  | 'exploration'
  | 'logs'
  | 'goals'
  | 'insights'
  | { collectionId: string };
export type LibraryNavigationEntry = {
  id: string;
  label: string;
  href?: string;
  current: boolean;
  pin?: { collectionId: string; available: boolean };
};
type CollectionsState = 'loaded' | 'preparing' | 'denied' | 'unavailable' | 'error';

/** Only returned Collection identities become destinations. Pins retain their native order, including hidden targets. */
export function libraryNavigationEntries(
  current: LibraryDestination,
  pins: LibraryPinsRead,
  collections: readonly BuiltinCollectionRecord[],
  locale: string,
  progressAvailable = false,
  directoryComparisons?: ReadonlyMap<string, CollectionComparison>,
) {
  const seen = new Set<string>();
  const pinned: LibraryNavigationEntry[] = [];
  const overflow: LibraryNavigationEntry[] = [];
  const collectionEntry = (collection: BuiltinCollectionRecord): LibraryNavigationEntry => ({
    id: collection.id,
    label:
      collection.title ??
      (collection.membershipKind === 'dynamic' && collection.builtinKind
        ? dynamicCollectionTitle({ ...collection, builtinKind: collection.builtinKind }, locale)
        : m.library_pin_unavailable()),
    href: `/${locale}/collections/${encodeURIComponent(collection.id)}`,
    current: typeof current === 'object' && current.collectionId === collection.id,
  });
  if (pins.state === 'loaded') {
    for (const pin of pins.pins) {
      if (seen.has(pin.collectionId)) continue;
      seen.add(pin.collectionId);
      pinned.push({
        ...(pin.target
          ? collectionEntry(pin.target)
          : {
              id: pin.collectionId,
              label: m.library_pin_unavailable(),
              current: typeof current === 'object' && current.collectionId === pin.collectionId,
            }),
        pin: { collectionId: pin.collectionId, available: pin.target !== null },
      });
    }
  }
  const primary: LibraryNavigationEntry[] = [
    {
      id: 'tracked',
      label: m.library_nav_tracked_entries(),
      href: `/${locale}/library`,
      current: current === 'tracked',
    },
    {
      id: 'records',
      label: m.library_records(),
      href: `/${locale}/library/records`,
      current: current === 'records',
    },
    {
      id: 'continue',
      label: m.library_continue(),
      href: `/${locale}/library/continue`,
      current: current === 'continue',
    },
    {
      id: 'collections',
      label: m.library_nav_all_collections(),
      href: `/${locale}/library/collections`,
      current: current === 'collections',
    },
  ];
  for (const builtin of builtinCollectionDestinations(collections, locale)) {
    if (seen.has(builtin.id)) continue;
    seen.add(builtin.id);
    primary.push({
      id: builtin.id,
      label: builtin.title,
      href: `/${locale}/collections/${encodeURIComponent(builtin.id)}`,
      current: typeof current === 'object' && current.collectionId === builtin.id,
    });
  }
  // A state Collection is a shortcut only when the reader pinned it.
  for (const collection of collections) {
    if (seen.has(collection.id)) continue;
    seen.add(collection.id);
    overflow.push(collectionEntry(collection));
  }
  // Pins and overflow are choices in the same picker. Missing targets must stay unavailable.
  const choices = [...primary, ...pinned, ...overflow].filter((entry) => entry.href && seen.has(entry.id));
  let comparisons = directoryComparisons;
  if (!comparisons) {
    const descriptions = new Map(collections.map((row) => [row.id, row.description]));
    if (pins.state === 'loaded') {
      for (const { target } of pins.pins) if (target) descriptions.set(target.id, target.description);
    }
    comparisons = compareCollectionTitles(
      choices.map(({ id, label }) => ({ id, title: label, description: descriptions.get(id) })),
    );
  }
  for (const entry of choices) entry.label = comparisons.get(entry.id)?.label ?? entry.label;
  return { primary, pinned, tools: managementDestinations(current, locale, progressAvailable), overflow };
}

function destinationMenuEntries(entries: readonly LibraryNavigationEntry[]): MenuEntry[] {
  return entries.map((entry) =>
    entry.href
      ? { type: 'link', label: entry.label, href: entry.href, current: entry.current }
      : { type: 'item', label: entry.label, disabled: true, current: entry.current, onSelect: () => {} },
  );
}

const destinationIcons = new Map([
  ['tracked', LibraryBigIcon],
  ['continue', BookOpenIcon],
  ['records', ShieldCheckIcon],
  ['collections', FolderIcon],
]);

function DestinationIcon({ entry }: { entry: LibraryNavigationEntry }) {
  const Icon = entry.pin ? PinIcon : (destinationIcons.get(entry.id) ?? ListIcon);
  return <Icon aria-hidden className="size-4 shrink-0" />;
}

/** Show full titles in either host. Only the open selector reveals unavailable pin identities. */
function DestinationList({
  entries,
  collectionsCount,
  inMenu = true,
}: {
  inMenu?: boolean;
  entries: readonly LibraryNavigationEntry[];
  collectionsCount?: ReactNode;
}) {
  const countId = useId();
  if (!entries.length) return null;
  return (
    <ul data-library-destinations className="m-0 min-w-0 max-w-full list-none p-0">
      {entries.map((entry) =>
        inMenu && entry.href ? (
          <li key={entry.id} data-library-destination={entry.id} data-library-pin={entry.pin?.collectionId}>
            <a
              href={entry.href}
              className="ui-menu-row aria-[current=page]:bg-muted"
              aria-current={entry.current ? 'page' : undefined}
              aria-label={entry.label}
              aria-describedby={entry.id === 'collections' && collectionsCount ? countId : undefined}
            >
              <span className="min-w-0 flex-1">
                {entry.label}
                {entry.id === 'collections' && collectionsCount ? <span id={countId}>{collectionsCount}</span> : null}
              </span>
              {entry.current ? <CheckIcon aria-hidden="true" /> : null}
            </a>
          </li>
        ) : (
          <ListRow
            key={entry.id}
            data-library-destination={entry.id}
            data-library-pin={entry.pin?.collectionId}
            className="min-w-0 rounded-md p-0 aria-[current=page]:bg-muted"
            aria-current={entry.current && !entry.href ? 'page' : undefined}
          >
            <div
              aria-hidden={entry.href ? true : undefined}
              className={`ui-touch-target flex min-h-10 min-w-0 items-center gap-2 rounded-md px-3 py-2 text-sm leading-5 ${entry.current ? 'bg-muted font-semibold' : ''} ${entry.href ? '' : 'text-muted-foreground'}`}
            >
              <DestinationIcon entry={entry} />
              <div className="min-w-0 flex-1 space-y-1 whitespace-normal [overflow-wrap:anywhere]">
                <span>{entry.label}</span>
                {!entry.href && inMenu ? <span className="block text-xs font-normal">{entry.id}</span> : null}
              </div>
              {entry.id === 'collections' && collectionsCount ? <span id={countId}>{collectionsCount}</span> : null}
              {entry.current ? <CheckIcon aria-hidden="true" className="size-4 shrink-0" /> : null}
            </div>
            {entry.href ? (
              <ListRowLink
                href={entry.href}
                aria-current={entry.current ? 'page' : undefined}
                aria-describedby={entry.id === 'collections' && collectionsCount ? countId : undefined}
                className="min-w-0 before:inset-0 focus-visible:-outline-offset-2"
              >
                {entry.label}
              </ListRowLink>
            ) : null}
          </ListRow>
        ),
      )}
    </ul>
  );
}

function managementDestinations(
  current: LibraryDestination,
  locale: string,
  progressAvailable: boolean,
): LibraryNavigationEntry[] {
  const destinations: LibraryNavigationEntry[] = [];
  if (progressAvailable) {
    destinations.push(
      {
        id: 'progress',
        label: m.library_progress_heading(),
        href: `/${locale}/library/progress`,
        current: current === 'progress',
      },
      {
        id: 'history',
        label: m.library_diary_nav(),
        href: `/${locale}/library/history?returnTo=${encodeURIComponent(`/${locale}/library`)}`,
        current: current === 'history',
      },
    );
  }
  destinations.push(
    {
      id: 'exploration',
      label: m.atlas_entry_exploration(),
      href: `/${locale}/library/exploration`,
      current: current === 'exploration',
    },
    {
      id: 'insights',
      label: m.library_insights_title(),
      href: `/${locale}/library/insights`,
      current: current === 'insights',
    },
    {
      id: 'goals',
      label: m.library_yearly_goal_title(),
      href: `/${locale}/library/goals`,
      current: current === 'goals',
    },
    {
      id: 'logs',
      label: m.library_my_logs_heading(),
      href: `/${locale}/library/logs`,
      current: current === 'logs',
    },
    {
      id: 'follow-counts',
      label: m.library_follow_counts_heading(),
      href: `/${locale}/library/follow-counts`,
      current: current === 'follow-counts',
    },
  );
  return destinations;
}

/** The same destinations for a page's overflow menu, without a second selected-title trigger. */
export function libraryNavigationMenuEntries(
  current: LibraryDestination,
  pins: LibraryPinsRead,
  collections: readonly BuiltinCollectionRecord[],
  locale = getLocale(),
  progressAvailable = false,
): MenuEntry[] {
  const { primary, pinned, tools, overflow } = libraryNavigationEntries(
    current,
    pins,
    collections,
    locale,
    progressAvailable,
  );
  return destinationMenuEntries([...primary, ...tools, ...pinned, ...overflow]);
}

function DestinationMenu({
  children,
  current,
  besideTitle = false,
}: {
  children: ReactNode;
  current?: string | undefined;
  besideTitle?: boolean;
}) {
  const titleId = useId();
  const purposeId = useId();
  return (
    <Menu
      title={m.library_nav_selector()}
      content={<div className="ui-menu-list min-w-0 max-w-full">{children}</div>}
      closeOnNavigation
      trigger={
        <Button
          aria-labelledby={`${titleId} ${purposeId}`}
          variant={besideTitle ? 'ghost' : 'outline'}
          size={besideTitle ? 'icon' : 'default'}
          className={besideTitle ? 'ui-touch-target' : 'ui-control justify-between md:w-full'}
        >
          <span id={titleId} className={besideTitle ? 'sr-only' : 'truncate'}>
            {current ?? m.library_more()}
          </span>
          <span id={purposeId} className="sr-only">
            {m.library_nav_selector()}
          </span>
          <ChevronDownIcon aria-hidden="true" />
        </Button>
      }
    />
  );
}

function PinnedDestinations({ entries, inMenu }: { entries: readonly LibraryNavigationEntry[]; inMenu: boolean }) {
  if (!entries.length) return null;
  return (
    <div data-library-pin-shortcuts className="border-t pt-2">
      <h3 className="px-3 py-1 text-xs font-semibold wrap-anywhere text-muted-foreground">
        {m.library_pin_pinned_section()}
      </h3>
      <DestinationList entries={entries} inMenu={inMenu} />
    </div>
  );
}

/** Keep the public Collection reader in its own shell. Only personal pages take over the desktop rail. */
export function LibraryNavigation({
  current,
  currentHref,
  besideTitle = false,
  pins,
  collections,
  comparisons,
  locale = getLocale(),
  collectionsCount,
  collectionsState = 'loaded',
  showCollectionsNotice = true,
  progressAvailable = false,
}: {
  collectionsCount?: ReactNode;
  progressAvailable?: boolean;
  current: LibraryDestination;
  /** The active personal page owns its admitted filters, display and window. */
  currentHref?: string | undefined;
  besideTitle?: boolean;
  pins: LibraryPinsRead;
  collections: readonly BuiltinCollectionRecord[];
  comparisons?: ReadonlyMap<string, CollectionComparison>;
  locale?: string;
  collectionsState?: CollectionsState;
  /** A leaf page can explain its own Collection read while retaining independent pin notices. */
  showCollectionsNotice?: boolean;
}) {
  const templateMode = useTemplateMode();
  const mobile = useIsMobile();
  const { primary, pinned, tools, overflow } = libraryNavigationEntries(
    current,
    pins,
    collections,
    locale,
    progressAvailable,
    comparisons,
  );
  if (templateMode !== 'off')
    tools.unshift({
      id: 'templates.saved',
      label: m.tpl_gallery_saved_title(),
      href: `/${locale}/templates?scope=saved`,
      current: false,
    });
  const selectorOnly = mobile || typeof current === 'object';
  const limit = selectorOnly ? 3 : 8;
  const remainingPins = pinned.slice(limit);
  const selectedTool = selectorOnly ? undefined : tools.find((entry) => entry.current);
  const pages = primary.map((entry) =>
    entry.current && typeof current === 'string' && currentHref ? { ...entry, href: currentHref } : entry,
  );
  const destinations = (
    <DestinationList
      inMenu={selectorOnly}
      entries={selectedTool ? [...pages, selectedTool] : pages}
      collectionsCount={collectionsCount}
    />
  );
  const shortcuts = <PinnedDestinations entries={pinned.slice(0, limit)} inMenu={selectorOnly} />;
  const additional = (
    <>
      <div className="border-t first:border-0">
        <DestinationList entries={tools.filter((entry) => entry !== selectedTool)} />
      </div>
      {remainingPins.length ? (
        <div className="border-t pt-2">
          <h3 className="px-3 py-1 text-xs font-semibold wrap-anywhere text-muted-foreground">
            {m.library_pin_pinned_section()}
          </h3>
          <DestinationList entries={remainingPins} />
        </div>
      ) : null}
      {overflow.length ? (
        <div className="border-t pt-2">
          <h3 className="px-3 py-1 text-xs font-semibold wrap-anywhere text-muted-foreground">
            {m.collection_discovery_more()}
          </h3>
          <DestinationList entries={overflow} />
        </div>
      ) : null}
    </>
  );
  const notice = (
    <LibraryNavigationNotice
      pins={pins}
      collectionsState={collectionsState}
      showCollectionsNotice={showCollectionsNotice}
    />
  );
  if (selectorOnly) {
    const selected = [...primary, ...pinned, ...tools, ...overflow].find((entry) => entry.current);
    return (
      <nav
        aria-label={m.library_nav_sidebar_label()}
        data-library-navigation
        data-collections-state={collectionsState}
        className="min-w-0"
      >
        <DestinationMenu current={selected?.label} besideTitle={besideTitle}>
          {destinations}
          {shortcuts}
          {additional}
        </DestinationMenu>
        {notice}
      </nav>
    );
  }
  return (
    <ShellContextNavigation workspace label={m.library_nav_sidebar_label()}>
      <div data-library-navigation data-collections-state={collectionsState} className="min-w-0 space-y-2">
        {destinations}
        {shortcuts}
        <DestinationMenu>{additional}</DestinationMenu>
        {notice}
      </div>
    </ShellContextNavigation>
  );
}

export function useLibraryProgressNavigation() {
  const session = useSession();
  const listable = useOperation('progress_session.list');
  return session.state === 'signed-in' && !!session.subject && listable;
}

export function CurrentLibraryNavigation(props: Omit<ComponentProps<typeof LibraryNavigation>, 'progressAvailable'>) {
  return <LibraryNavigation {...props} progressAvailable={useLibraryProgressNavigation()} />;
}

export function LibraryNavigationNotice({
  pins,
  collectionsState = 'loaded',
  showCollectionsNotice = true,
}: {
  pins: LibraryPinsRead;
  collectionsState?: CollectionsState;
  showCollectionsNotice?: boolean;
}) {
  const collectionsUnavailable =
    showCollectionsNotice &&
    (collectionsState === 'unavailable' || collectionsState === 'denied' || collectionsState === 'error');
  const platformClosed = pins.state === 'closed' && pins.platformClosed === true;
  const pinNotice =
    pins.state === 'unavailable'
      ? m.library_pin_read_failed()
      : pins.state === 'denied'
        ? m.library_pin_denied()
        : platformClosed
          ? m.library_subject_closed()
          : undefined;
  const collectionsNotice = collectionsUnavailable
    ? collectionsState === 'denied'
      ? m.library_collections_denied()
      : m.library_collections_unavailable()
    : undefined;
  const notice = pinNotice ?? collectionsNotice;
  return notice ? (
    <p role="status" className="text-sm text-muted-foreground">
      {notice}
    </p>
  ) : pins.state === 'preparing' || (showCollectionsNotice && collectionsState === 'preparing') ? (
    <p role="status" className="text-sm text-muted-foreground">
      {m.library_navigation_loading()}
    </p>
  ) : null;
}
