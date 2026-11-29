import { DEFAULT_ZONE_HEADER_MODE, type ZoneHeaderMode } from '@rezics/composition';
import { ClientOnly } from '@tanstack/react-router';
import { ChevronDown, ChevronRight, House, Search } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Popover, PopoverContent, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { cn } from '@rezics/ui/utils';
import { m } from '../paraglide/messages.js';
import { useShellZoneHeader, ZoneHeaderArtwork, ZoneHeaderTitle, type ZoneHeaderHome } from './zone-header';

export type SecondaryCrumb = Omit<ZoneHeaderHome, 'current'>;
export type SecondaryLink = SecondaryCrumb & { href: string; current?: boolean };
type SecondaryBranch = { label: string; landing?: SecondaryLink; children: readonly SecondaryDestination[] };
export type SecondaryDestination = SecondaryLink | SecondaryBranch;

export type SecondaryMenu = {
  label: string;
  home: ZoneHeaderHome;
  destinations: readonly SecondaryDestination[];
  searchLabel?: string;
  searchLinks?: readonly SecondaryLink[];
};

export type ZoneBranding = { avatar?: string; artwork?: string };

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

const rowControl =
  'flex min-h-10 shrink-0 items-center gap-1 rounded-md px-2 text-sm font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring aria-[current=page]:font-semibold aria-[current=page]:text-primary';
const panelControl =
  'flex min-h-10 w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-start text-sm wrap-anywhere hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring aria-[current=page]:font-semibold aria-[current=page]:text-primary';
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
        <details>
          <summary className="cursor-pointer rounded-md px-2 py-2 text-sm hover:bg-accent">{destination.label}</summary>
          <ul className="ms-3 border-s border-border ps-2">
            <ScriptFreeDestinations destinations={branchDestinations(destination)} />
          </ul>
        </details>
      ) : (
        <DestinationLink link={destination} className={panelControl} />
      )}
    </li>
  ));
}

function DestinationColumns({ root, close }: { root: SecondaryBranch; close: () => void }) {
  const [selected, setSelected] = useState<SecondaryBranch[]>([]);
  return (
    <div className="flex w-max max-w-none divide-x divide-border/70 rtl:divide-x-reverse">
      {[root, ...selected].map((column, depth) => (
        <section key={depth} className="w-44 shrink-0 px-2" aria-label={column.label}>
          <h2 className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">{column.label}</h2>
          <ul>
            {branchDestinations(column).map((destination, index) => (
              <li key={index}>
                {'children' in destination ? (
                  <button
                    type="button"
                    className={cn(
                      panelControl,
                      selected[depth] === destination && 'bg-accent font-semibold text-accent-foreground',
                      containsCurrent(destination) && 'text-primary',
                    )}
                    aria-expanded={selected[depth] === destination}
                    onClick={() => setSelected([...selected.slice(0, depth), destination])}
                  >
                    <span>{destination.label}</span>
                    <ChevronRight aria-hidden="true" className={panelChevron} />
                  </button>
                ) : (
                  <DestinationLink link={destination} className={panelControl} close={close} />
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function SecondarySearch({
  label,
  links,
  open,
  onOpenChange,
}: {
  label: string;
  links: readonly SecondaryLink[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const term = query.trim().toLocaleLowerCase();
  const matches = links.filter(({ label }) => label.toLocaleLowerCase().includes(term)).slice(0, 12);
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setQuery('');
        onOpenChange(next);
      }}
    >
      <PopoverTrigger
        render={<Button variant="ghost" size="icon" className="size-10 shrink-0" aria-label={label} title={label} />}
      >
        <Search aria-hidden="true" className="size-4" />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={6}
        aria-label={label}
        initialFocus={input}
        className="w-68 max-w-[var(--available-width)] gap-1.5"
      >
        <Input
          ref={input}
          type="search"
          aria-label={label}
          placeholder={label}
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
        {matches.length ? (
          <ul className="max-h-[min(17rem,var(--available-height))] overflow-auto">
            {matches.map((link) => (
              <li key={link.href}>
                <DestinationLink link={link} className={panelControl} close={() => onOpenChange(false)} />
              </li>
            ))}
          </ul>
        ) : (
          <p role="status" className="p-2 text-sm text-muted-foreground">
            {m.zone_search_no_pages()}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}

function MenuBar({ label, destinations, searchLabel, searchLinks = [] }: SecondaryMenu) {
  const [open, setOpen] = useState<number | 'search' | 'all' | null>(null);
  const close = () => setOpen(null);
  const search = [
    ...new Map([...searchLinks, ...destinationLinks(destinations)].map((link) => [link.href, link])).values(),
  ];
  return (
    <nav
      aria-label={label}
      data-shell-secondary-navigation
      data-zone-panel-open={open === null ? undefined : ''}
      className="@container relative flex min-h-10 w-full min-w-0 items-center justify-between gap-1"
    >
      {destinations.length > 0 && (
        <ClientOnly
          fallback={
            <details className="relative">
              <summary className={cn(rowControl, 'cursor-pointer [&::-webkit-details-marker]:hidden')}>
                {label} <ChevronDown aria-hidden="true" className="size-4" />
              </summary>
              <ul className="absolute start-0 z-10 max-h-[50svh] w-60 max-w-[70vw] overflow-y-auto rounded-md border border-border bg-popover p-2 shadow-md">
                <ScriptFreeDestinations destinations={destinations} />
              </ul>
            </details>
          }
        >
          <div className="hidden min-w-0 flex-1 items-center overflow-x-auto [scrollbar-width:none] @min-[36rem]:flex">
            {destinations.map((destination, index) =>
              'children' in destination ? (
                <Popover
                  key={index}
                  open={open === index}
                  onOpenChange={(next) => setOpen((prev) => (next ? index : prev === index ? null : prev))}
                >
                  <PopoverTrigger
                    className={cn(
                      rowControl,
                      (containsCurrent(destination) || open === index) && 'bg-accent text-accent-foreground',
                    )}
                  >
                    {destination.label} <ChevronDown aria-hidden="true" className="size-3.5 shrink-0" />
                  </PopoverTrigger>
                  <PopoverContent
                    aria-label={destination.label}
                    align="start"
                    sideOffset={7}
                    className="w-max max-w-[var(--available-width)] max-h-[min(55svh,var(--available-height))] gap-0 overflow-auto p-2"
                  >
                    {open === index && <DestinationColumns root={destination} close={close} />}
                  </PopoverContent>
                </Popover>
              ) : (
                <DestinationLink key={index} link={destination} className={rowControl} close={close} />
              ),
            )}
          </div>
          <div className="min-w-0 @min-[36rem]:hidden">
            <Menu
              title={label}
              entries={destinations.map(menuEntry)}
              backLabel={m.zone_menu_back()}
              closeOnNavigation
              onOpenChange={(next) => setOpen((prev) => (next ? 'all' : prev === 'all' ? null : prev))}
              trigger={
                <Button variant="ghost" className="min-h-10 max-w-full gap-1 px-2">
                  <span className="min-w-0 truncate">{label}</span>
                  <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
                </Button>
              }
            />
          </div>
        </ClientOnly>
      )}
      {search.length > 0 && (
        <ClientOnly>
          <SecondarySearch
            label={searchLabel ?? m.zone_search_pages()}
            links={search}
            open={open === 'search'}
            onOpenChange={(next) => setOpen((prev) => (next ? 'search' : prev === 'search' ? null : prev))}
          />
        </ClientOnly>
      )}
    </nav>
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
                  className="flex min-h-10 max-w-52 items-center rounded-sm px-1.5 text-sm font-medium text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-ring"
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
  children,
}: {
  menu: SecondaryMenu;
  trail: readonly SecondaryCrumb[];
  trailLabel?: string;
  showBreadcrumbs?: boolean;
  branding?: ZoneBranding;
  headerMode?: ZoneHeaderMode;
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
  const artwork = branding?.artwork;
  const icon = branding?.avatar;
  useLayoutEffect(() => {
    const element = masthead.current;
    if (path === undefined || !element) return;
    return register?.({
      id,
      path,
      mode: headerMode,
      home: { label, ...(href ? { href } : {}), ...(lang ? { lang } : {}), ...(current ? { current } : {}) },
      artwork,
      icon,
      masthead: element,
    });
  }, [register, id, path, headerMode, label, href, lang, current, artwork, icon]);

  const navigation = <MenuBar key={path} {...menu} />;
  return (
    <>
      <div
        ref={masthead}
        data-zone-masthead
        inert={replaced || hidden}
        aria-hidden={replaced || hidden || undefined}
        className={cn(
          'mb-4 flex items-center gap-3 border-b border-border py-2',
          autoHide &&
            'sticky top-(--shell-header-height) z-30 bg-background transition-transform duration-200 ease-out motion-reduce:transition-none',
          hidden && '-translate-y-[calc(100%+var(--shell-header-height))]',
        )}
      >
        <ZoneHeaderArtwork src={artwork} />
        <div className="min-w-0 flex-1">
          <ZoneHeaderTitle home={menu.home} />
          {/* Keep the masthead's edge stable when its menu moves to the toolbar. */}
          {replaced ? <div className="min-h-10" /> : navigation}
        </div>
      </div>
      {replaced && createPortal(navigation, slot)}
      {showBreadcrumbs && <Breadcrumbs label={trailLabel ?? m.zone_breadcrumbs()} trail={trail} />}
      {children}
    </>
  );
}
