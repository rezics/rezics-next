import { DEFAULT_ZONE_HEADER_MODE, type ZoneHeaderMode } from '@rezics/composition';
import { ClientOnly } from '@tanstack/react-router';
import { ChevronDown, ChevronRight, House } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Popover, PopoverContent, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { cn } from '@rezics/ui/utils';
import { m } from '../paraglide/messages.js';
import { useShellZoneHeader, ZoneHeaderBrand, ZoneHeaderTitle, type ZoneHeaderHome } from './zone-header';
import type { LucideIcon } from 'lucide-react';

export type SecondaryCrumb = Omit<ZoneHeaderHome, 'current'>;
export type SecondaryLink = SecondaryCrumb & { href: string; current?: boolean };
type SecondaryBranch = { label: string; landing?: SecondaryLink; children: readonly SecondaryDestination[] };
export type SecondaryDestination = SecondaryLink | SecondaryBranch;

export type SecondaryMenu = {
  label: string;
  home: ZoneHeaderHome;
  destinations: readonly SecondaryDestination[];
  searchLinks?: readonly SecondaryLink[];
};

export type ZoneBranding = { avatar?: string; artwork?: string; mark?: LucideIcon };

function branchDestinations({ children, landing }: SecondaryBranch): readonly SecondaryDestination[] {
  return landing ? [landing, ...children] : children;
}

function containsCurrent(destination: SecondaryDestination): boolean {
  return 'children' in destination
    ? !!destination.landing?.current || destination.children.some(containsCurrent)
    : !!destination.current;
}

function menuEntry(destination: SecondaryDestination): MenuEntry {
  return 'children' in destination
    ? { type: 'submenu', label: destination.label, entries: branchDestinations(destination).map(menuEntry) }
    : { type: 'link', ...destination };
}

function destinationLinks(destinations: readonly SecondaryDestination[]): SecondaryLink[] {
  return destinations.flatMap((destination) =>
    'children' in destination ? destinationLinks(branchDestinations(destination)) : [destination],
  );
}

/** Use the same disclosed destinations for navigation and search suggestions. */
export function secondarySearchLinks({
  searchLinks = [],
  destinations,
}: Pick<SecondaryMenu, 'searchLinks' | 'destinations'>): SecondaryLink[] {
  return [...new Map([...searchLinks, ...destinationLinks(destinations)].map((link) => [link.href, link])).values()];
}

const rowControl =
  'ui-touch-target flex min-h-10 shrink-0 items-center gap-1 rounded-md px-2 text-sm font-medium whitespace-nowrap hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring aria-[current=page]:font-semibold aria-[current=page]:text-primary';
const panelChevron = 'size-4 shrink-0 text-muted-foreground rtl:rotate-180';

function DestinationLink({ link, className, close }: { link: SecondaryLink; className: string; close?: () => void }) {
  return (
    <a
      href={link.href}
      lang={link.lang}
      aria-current={link.current ? 'page' : undefined}
      className={className}
      onClick={(event) => {
        if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) close?.();
      }}
    >
      {link.label}
    </a>
  );
}

function ScriptFreeDestinations({ destinations }: { destinations: readonly SecondaryDestination[] }) {
  return destinations.map((destination, index) => (
    <li key={index}>
      {'children' in destination ? (
        <details className="open:[&>summary>svg]:rotate-180">
          <NativeDisclosureSummary className="ui-menu-row">
            {destination.label}
            <ChevronDown aria-hidden="true" className="ms-auto" />
          </NativeDisclosureSummary>
          <ul className="ms-3 border-s border-border ps-2">
            <ScriptFreeDestinations destinations={branchDestinations(destination)} />
          </ul>
        </details>
      ) : (
        <DestinationLink link={destination} className="ui-menu-row" />
      )}
    </li>
  ));
}

function DestinationColumns({ root, close }: { root: SecondaryBranch; close: () => void }) {
  const [selected, setSelected] = useState<SecondaryBranch[]>([]);
  return (
    <div className="ui-menu-list flex w-max max-w-full flex-wrap divide-x divide-border/70 rtl:divide-x-reverse">
      {[root, ...selected].map((column, depth) => (
        <section key={depth} className="w-44 max-w-full shrink-0 px-1 first:ps-0 last:pe-0" aria-label={column.label}>
          <h2 className="px-3 py-1.5 text-xs font-semibold wrap-anywhere text-muted-foreground">{column.label}</h2>
          <ul>
            {branchDestinations(column).map((destination, index) => (
              <li key={index}>
                {'children' in destination ? (
                  <button
                    type="button"
                    className={cn(
                      'ui-menu-row',
                      selected[depth] === destination && 'bg-accent font-semibold text-accent-foreground',
                      containsCurrent(destination) && 'text-primary',
                    )}
                    aria-expanded={selected[depth] === destination}
                    onClick={() => setSelected([...selected.slice(0, depth), destination])}
                  >
                    <span>{destination.label}</span>
                    <ChevronRight aria-hidden="true" className={cn('ms-auto', panelChevron)} />
                  </button>
                ) : (
                  <DestinationLink link={destination} className="ui-menu-row" close={close} />
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** The last destination can fit in the space the overflow button would otherwise occupy. */
export function zoneMenuPrefix(widths: readonly number[], available: number, overflow: number) {
  if (widths.reduce((sum, width) => sum + width, 0) <= available) return widths.length;
  let remaining = available - overflow;
  for (const [index, width] of widths.entries()) {
    if (width > remaining) return index;
    remaining -= width;
  }
  return widths.length;
}

type MenuSlot = Pick<SecondaryMenu, 'destinations' | 'label'> & { headerRow: HTMLElement | null };
type Panel = number | 'overflow';

function MeasuredMenu({ destinations, label, headerRow }: MenuSlot) {
  const row = useRef<HTMLElement>(null);
  const target = useRef<HTMLSpanElement>(null);
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState<Panel | null>(null);
  const restore = useRef<Panel | null>(null);
  const close = () => setOpen(null);
  const visible = Math.min(count, destinations.length);

  useLayoutEffect(() => {
    const bar = row.current!;
    const reserve = target.current!;
    const items = Array.from(bar.querySelectorAll<HTMLElement>('[data-zone-destination]'));
    const overflow = bar.querySelector<HTMLButtonElement>('[data-zone-menu-overflow]');
    if (restore.current !== null) {
      const next =
        restore.current === 'overflow' ? overflow : items[restore.current]?.querySelector<HTMLElement>('button, a');
      restore.current = null;
      next?.focus({ preventScroll: true });
    }

    // Measure the actual controls, including off-row entries, whenever fonts, labels or available space change.
    // In the replacement bar the search icon has the same minimum target as the overflow control.
    const fit = () => {
      const trigger = reserve.getBoundingClientRect().width;
      const space = headerRow
        ? headerRow.getBoundingClientRect().width - parseFloat(getComputedStyle(headerRow).columnGap) - trigger
        : bar.getBoundingClientRect().width;
      const next = zoneMenuPrefix(
        items.map((item) => item.getBoundingClientRect().width),
        space,
        trigger,
      );
      if (next === visible) return;
      const focused = bar.ownerDocument.activeElement;
      const displaced =
        (typeof open === 'number' && open >= next) || items.slice(next, visible).some((item) => item.contains(focused));
      if (displaced || open === 'overflow' || overflow?.contains(focused)) {
        // A resized group can move into overflow or become a top-level control.
        restore.current = next < items.length ? 'overflow' : visible;
        close();
      }
      setCount(next);
    };
    const observer = new ResizeObserver(fit);
    observer.observe(headerRow ?? bar);
    observer.observe(reserve);
    for (const item of items) observer.observe(item);
    fit();
    return () => observer.disconnect();
  }, [headerRow, destinations.length, visible, open]);

  const rest = destinations.slice(visible);
  return (
    <nav
      ref={row}
      aria-label={label}
      data-shell-secondary-navigation
      data-visible-count={visible}
      data-destination-count={destinations.length}
      data-zone-panel-open={open === null ? undefined : ''}
      className={cn(
        'relative flex min-h-10 min-w-0 items-center overflow-clip',
        headerRow ? 'w-max max-w-full' : 'w-full',
      )}
    >
      <span aria-hidden className="invisible absolute start-0 top-0 size-0 overflow-clip">
        <span ref={target} className="ui-touch-target block size-10" />
      </span>
      {destinations.map((destination, index) => (
        <div
          key={index}
          data-zone-menu-item={index < visible ? '' : undefined}
          inert={index >= visible}
          aria-hidden={index >= visible || undefined}
          className={cn('shrink-0', index >= visible && 'invisible absolute start-0 top-0 size-0 overflow-clip')}
        >
          <div data-zone-destination={index} className="w-max">
            {'children' in destination ? (
              <Popover
                open={open === index}
                onOpenChange={(next) => setOpen((prev) => (next ? index : prev === index ? null : prev))}
              >
                <PopoverTrigger
                  className={cn(
                    rowControl,
                    (containsCurrent(destination) || open === index) && 'bg-accent text-accent-foreground',
                  )}
                >
                  {destination.label}
                  <ChevronDown aria-hidden="true" className="size-3.5 shrink-0" />
                </PopoverTrigger>
                <PopoverContent
                  aria-label={destination.label}
                  align="start"
                  sideOffset={7}
                  className="w-max max-w-[var(--available-width)] max-h-[min(55svh,var(--available-height))] gap-0 overflow-y-auto p-1"
                >
                  {open === index && <DestinationColumns root={destination} close={close} />}
                </PopoverContent>
              </Popover>
            ) : (
              <DestinationLink link={destination} className={rowControl} close={close} />
            )}
          </div>
        </div>
      ))}
      {rest.length > 0 && (
        <Menu
          key={visible}
          title={label}
          entries={rest.map(menuEntry)}
          backLabel={m.zone_menu_back()}
          closeOnNavigation
          onOpenChange={(next) => setOpen((prev) => (next ? 'overflow' : prev === 'overflow' ? null : prev))}
          trigger={
            <Button
              data-zone-menu-overflow
              variant="ghost"
              size="icon-lg"
              aria-label={label}
              className={cn(
                'ui-touch-target shrink-0 focus-visible:outline-offset-[-2px]',
                rest.some(containsCurrent) && 'text-primary',
              )}
            >
              <ChevronDown aria-hidden="true" className="size-4" />
            </Button>
          }
        />
      )}
    </nav>
  );
}

function MenuBar({ label, destinations, headerRow }: MenuSlot) {
  if (!destinations.length) return null;
  return (
    <ClientOnly
      fallback={
        <nav aria-label={label} data-shell-secondary-navigation className="relative flex min-h-10 min-w-0 items-center">
          <details className="relative">
            <summary
              aria-label={label}
              className={cn(rowControl, 'size-10 cursor-pointer justify-center [&::-webkit-details-marker]:hidden')}
            >
              <ChevronDown aria-hidden className="size-4" />
            </summary>
            <ul className="ui-menu-list absolute start-0 z-10 max-h-[50svh] w-60 max-w-[70vw] overflow-y-auto rounded-2xl border border-border bg-popover p-1 shadow-md">
              <ScriptFreeDestinations destinations={destinations} />
            </ul>
          </details>
        </nav>
      }
    >
      <MeasuredMenu label={label} destinations={destinations} headerRow={headerRow} />
    </ClientOnly>
  );
}

function Breadcrumbs({ label, trail }: { label: string; trail: readonly SecondaryCrumb[] }) {
  const list = useRef<HTMLOListElement>(null);
  const path = JSON.stringify(trail);
  useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    const revealCurrent = () => {
      const overflow = element.scrollWidth - element.clientWidth;
      if (overflow > 0) element.scrollLeft = getComputedStyle(element).direction === 'rtl' ? -overflow : overflow;
    };
    const resize = new ResizeObserver(revealCurrent);
    resize.observe(element);
    revealCurrent();
    return () => resize.disconnect();
  }, [path]);
  if (!trail.length) return null;
  return (
    <nav aria-label={label} className="mb-3 border-b border-border/70">
      <ol
        ref={list}
        className="flex min-w-0 items-center gap-1 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {trail.map(({ label: name, href, lang }, index) => {
          const current = index === trail.length - 1;
          return (
            <li key={index} className="flex shrink-0 items-center gap-1">
              {index > 0 && <ChevronRight aria-hidden="true" className={panelChevron} />}
              {href && !current ? (
                <a
                  href={href}
                  lang={lang}
                  aria-label={name}
                  title={name}
                  className="ui-touch-target flex min-h-10 max-w-52 items-center rounded-sm px-1.5 text-sm font-medium text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-ring"
                >
                  {index === 0 && <House className="size-4 shrink-0 sm:hidden" aria-hidden="true" />}
                  <span className={index === 0 ? 'hidden truncate sm:inline' : 'truncate'}>{name}</span>
                </a>
              ) : (
                <span
                  lang={lang}
                  title={name}
                  aria-current={current ? 'page' : undefined}
                  className="max-w-56 truncate px-1.5 text-sm font-semibold text-foreground"
                >
                  {name}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** Provides the inline masthead and moves its menu to the compact toolbar when requested by the shell. */
export function SecondaryNavigation({
  menu,
  trail,
  trailLabel,
  showBreadcrumbs = false,
  branding,
  headerMode = DEFAULT_ZONE_HEADER_MODE,
  actions,
  children,
}: {
  menu: SecondaryMenu;
  trail: readonly SecondaryCrumb[];
  trailLabel?: string;
  showBreadcrumbs?: boolean;
  branding?: ZoneBranding;
  headerMode?: ZoneHeaderMode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const shell = useShellZoneHeader();
  const id = useId();
  const masthead = useRef<HTMLDivElement>(null);
  const { register, path, slot } = shell ?? {};
  const active = shell?.origin?.id === id;
  const replaced = active && shell.state === 'replaced' && !!slot;
  const autoHide = active && headerMode === 'auto-hide';
  const hidden = autoHide && shell.state === 'hidden';
  const { label, href, lang, current } = menu.home;
  const { artwork, avatar, mark } = branding ?? {};
  useLayoutEffect(() => {
    const element = masthead.current;
    if (path === undefined || !element) return;
    return register?.({
      id,
      path,
      mode: headerMode,
      home: { label, ...(href ? { href } : {}), ...(lang ? { lang } : {}), ...(current ? { current } : {}) },
      artwork,
      avatar,
      mark,
      masthead: element,
    });
  }, [register, id, path, headerMode, label, href, lang, current, artwork, avatar, mark]);

  const navigation = <MenuBar key={path} {...menu} headerRow={replaced ? slot.parentElement : null} />;
  return (
    <>
      <div
        ref={masthead}
        data-zone-masthead
        inert={replaced || hidden}
        aria-hidden={replaced || hidden || undefined}
        className={cn(
          '@container mb-4 flex min-w-0 items-center gap-2 border-b border-border py-2 sm:gap-4',
          autoHide &&
            'sticky top-(--shell-header-height) z-30 bg-background transition-transform duration-200 ease-out motion-reduce:transition-none',
          hidden && '-translate-y-[calc(100%+var(--shell-header-height))]',
        )}
      >
        <ZoneHeaderBrand artwork={artwork} avatar={avatar} mark={mark} />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-2 gap-y-1">
            <div className="min-w-0 flex-[1_1_9rem] self-center">
              <ZoneHeaderTitle home={menu.home} />
            </div>
            {actions && (
              <div
                data-zone-toolbar
                role="group"
                aria-label={menu.home.label}
                className="ms-auto flex min-w-0 max-w-full flex-wrap items-start justify-end gap-1 sm:gap-2 [&>*]:min-w-0"
              >
                {actions}
              </div>
            )}
          </div>
          {/* Keep the inline toolbar mounted. Only the navigation moves into the replacement header. */}
          {replaced && menu.destinations.length ? <div className="ui-touch-target min-h-10" /> : navigation}
        </div>
      </div>
      {replaced && createPortal(navigation, slot)}
      {showBreadcrumbs && <Breadcrumbs label={trailLabel ?? m.zone_breadcrumbs()} trail={trail} />}
      {children}
    </>
  );
}
