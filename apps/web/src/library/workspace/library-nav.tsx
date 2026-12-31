import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { CollectionRail } from './collection-rail';
import type { ContinueEntry } from '../continue/continue-source';
import { Button } from '@rezics/ui/shadcn/button';
import { useIsMobile } from '@rezics/ui/hooks/use-mobile';
import { ShellContextNavigation } from '../../shell/contextual-navigation';
import { ChevronDownIcon, PanelLeftIcon } from 'lucide-react';
import { useId, type ReactNode, type RefCallback } from 'react';
import { useTemplateMode } from '../../templates/api';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { builtinCollectionDestinations, type BuiltinCollectionRecord } from './builtin-collections';
import type { LibraryPinsRead } from './pins-read';
import { compareCollectionTitles, type CollectionComparison } from '../collections/collection-comparison';
import { dynamicCollectionTitle } from '../collections/reader/dynamic-collection';

export type LibraryDestination =
  | 'tracked'
  | 'visual-novels'
  | 'continue'
  | 'collections'
  | 'resources'
  | 'exploration'
  | { collectionId: string };
export type LibraryNavigationEntry = {
  id: string;
  label: string;
  href?: string;
  current: boolean;
  collection?: { dynamic: boolean; liked?: boolean; count?: number | undefined };
  pin?: { collectionId: string; available: boolean };
};
type CollectionsState = 'loaded' | 'preparing' | 'denied' | 'unavailable' | 'error';

/** Only returned Collection identities become destinations. Pins retain their native order, including hidden targets. */
export function libraryNavigationEntries(
  current: LibraryDestination,
  pins: LibraryPinsRead,
  collections: readonly BuiltinCollectionRecord[],
  locale: string,
  directoryComparisons?: ReadonlyMap<string, CollectionComparison>,
) {
  const seen = new Set<string>();
  const pinned: LibraryNavigationEntry[] = [];
  const overflow: LibraryNavigationEntry[] = [];
  const collectionEntry = (collection: BuiltinCollectionRecord): LibraryNavigationEntry => ({
    id: collection.id,
    collection: { dynamic: collection.membershipKind === 'dynamic', count: collection.memberCount },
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
      id: 'books',
      label: m.library_books_books(),
      href: `/${locale}/library/books`,
      current: false,
    },
    {
      id: 'visual-novels',
      label: m.library_playlog_visual_novels(),
      href: `/${locale}/library/visual-novels`,
      current: current === 'visual-novels',
    },
    {
      id: 'continue',
      label: m.library_continue(),
      href: `/${locale}/library/continue`,
      current: current === 'continue',
    },
    {
      id: 'resources',
      label: m.library_resources(),
      href: `/${locale}/library/resources`,
      current: current === 'resources',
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
      collection: { dynamic: true, liked: builtin.kind === 'liked' },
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
  return { primary, pinned, overflow };
}

function destinationMenuEntries(entries: readonly LibraryNavigationEntry[]): MenuEntry[] {
  return entries.map((entry) =>
    entry.href
      ? { type: 'link', label: entry.label, href: entry.href, current: entry.current }
      : { type: 'item', label: entry.label, disabled: true, current: entry.current, onSelect: () => {} },
  );
}

/** The same destinations for a page's overflow menu, without a second selected-title trigger. */
export function libraryNavigationMenuEntries(
  current: LibraryDestination,
  pins: LibraryPinsRead,
  collections: readonly BuiltinCollectionRecord[],
  locale = getLocale(),
): MenuEntry[] {
  const { primary, pinned, overflow } = libraryNavigationEntries(current, pins, collections, locale);
  return destinationMenuEntries([...primary, ...pinned, ...overflow]);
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
          data-library-chooser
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
          {besideTitle ? <PanelLeftIcon aria-hidden /> : <ChevronDownIcon aria-hidden />}
        </Button>
      }
    />
  );
}

/** Keep the public Collection reader in its own shell. Only personal pages take over the desktop rail. */
export function LibraryNavigation({
  current,
  currentHref,
  besideTitle = false,
  resume,
  workspace = false,
  directoryHref,
  pins,
  collections,
  comparisons,
  locale = getLocale(),
  collectionsCount,
  collectionsState = 'loaded',
  showCollectionsNotice = true,
}: {
  collectionsCount?: ReactNode;
  resume?: readonly ContinueEntry[] | undefined;
  workspace?: boolean;
  directoryHref?: string | undefined;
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
  const { primary, pinned, overflow } = libraryNavigationEntries(current, pins, collections, locale, comparisons);
  const reader = typeof current === 'object' && !workspace;
  const selected = [...primary, ...pinned, ...overflow].find((entry) => entry.current);
  const pages = primary.map((entry) =>
    entry.current && typeof current === 'string' && currentHref ? { ...entry, href: currentHref } : entry,
  );
  const notice = (
    <LibraryNavigationNotice
      pins={pins}
      collectionsState={collectionsState}
      showCollectionsNotice={showCollectionsNotice}
    />
  );
  const host = (content: ReactNode, attach?: RefCallback<HTMLElement>) => {
    const template =
      templateMode !== 'off' ? (
        <a
          className="ui-control mt-2 flex min-w-0 items-center border-t px-2 text-sm hover:underline"
          href={`/${locale}/templates?scope=saved`}
        >
          {m.tpl_gallery_saved_title()}
        </a>
      ) : null;
    if (mobile || reader)
      return (
        <nav
          ref={attach}
          aria-label={m.library_nav_sidebar_label()}
          data-library-navigation
          data-collections-state={collectionsState}
          className="min-w-0"
        >
          <DestinationMenu current={selected?.label} besideTitle={besideTitle}>
            {content}
            {template}
          </DestinationMenu>
          {notice}
        </nav>
      );
    return (
      <ShellContextNavigation workspace label={m.library_nav_sidebar_label()}>
        <div
          ref={attach}
          data-library-navigation
          data-collections-state={collectionsState}
          className="min-w-0 space-y-2"
        >
          {content}
          {template}
          {notice}
        </div>
      </ShellContextNavigation>
    );
  };
  return (
    <CollectionRail
      locale={locale}
      pages={pages}
      pins={pinned}
      collections={overflow}
      count={collectionsCount}
      resume={resume}
      currentDirectory={current === 'collections' ? currentHref : directoryHref}
      privateLinks={!reader}
      host={host}
    />
  );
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
