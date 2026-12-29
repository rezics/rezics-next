import { LibraryRailGroup, LibraryRailItem } from '@rezics/ui/library-rail';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import {
  ArrowLeft,
  Box,
  FileStack,
  FolderHeart,
  House,
  Layers3,
  LayoutGrid,
  ListTree,
  Package,
  PanelTop,
  type LucideIcon,
} from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { ShellContextNavigation, useSeparateSectionNavigation } from '../shell/contextual-navigation';
import { ZoneDrawer } from '../shell/zone-panels';
import type { SecondaryDestination, SecondaryMenu } from '../shell/secondary-navigation';
import { zoneRouteHref } from './destinations';

export type ZoneRailEntry = {
  id: string;
  label: string;
  href?: string;
  icon?: LucideIcon | undefined;
  lang?: string | undefined;
  count?: number | undefined;
  current?: boolean | undefined;
  expanded?: boolean | undefined;
  children?: readonly ZoneRailEntry[] | undefined;
};
export type ZoneRailGroup = { id: string; label?: string; items: readonly ZoneRailEntry[] };
export type ZoneBack = { href: string; label: string; parent?: boolean };

/** Project links only from the current disclosure. An absent parent never acquires a landing link. */
export function zonePageGroups(menu: SecondaryMenu, locale: string, zoneId: string): ZoneRailGroup[] {
  const marks = new Map([
    [zoneRouteHref(locale, zoneId, 'asset-versions'), Box],
    [zoneRouteHref(locale, zoneId, 'my-assets'), FolderHeart],
    [zoneRouteHref(locale, zoneId, 'packages'), Package],
    [zoneRouteHref(locale, zoneId, 'works'), FileStack],
  ]);
  function entry(item: SecondaryDestination): ZoneRailEntry {
    const branch = 'children' in item;
    const link = branch ? item.landing : item;
    return {
      id: link?.href ?? item.label,
      label: link?.label ?? item.label,
      ...(link ? { href: link.href, current: link.current, lang: link.lang } : {}),
      icon: (link && marks.get(link.href)) || (branch ? Layers3 : PanelTop),
      ...(branch ? { children: item.children.map(entry) } : {}),
    };
  }
  const items = menu.destinations.map(entry);
  if (menu.home.href)
    items.unshift({
      id: 'home',
      label: m.zone_home(),
      href: menu.home.href,
      icon: House,
      current: menu.home.current,
    });
  return [{ id: 'pages', items }];
}

function ZoneReturn({ link }: { link: ZoneBack }) {
  return (
    <a
      href={link.href}
      data-zone-return
      className="ui-touch-target inline-flex min-h-11 min-w-0 max-w-full items-center gap-2 rounded-md px-2 py-1 text-sm font-medium wrap-anywhere hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
    >
      {link.parent ? (
        <LayoutGrid aria-hidden className="size-4 shrink-0" />
      ) : (
        <ArrowLeft aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
      )}
      <span>{link.label}</span>
    </a>
  );
}

function active(entry: ZoneRailEntry): boolean {
  return entry.current === true || entry.children?.some(active) === true;
}

function selectedBranches(groups: readonly ZoneRailGroup[]) {
  const result: string[] = [];
  function visit(items: readonly ZoneRailEntry[], parent: string) {
    for (const item of items) {
      if (!active(item)) continue;
      const id = parent + '/' + item.id;
      if (item.current) result.push(id);
      if (item.children) visit(item.children, id);
    }
  }
  for (const group of groups) visit(group.items, group.id);
  return JSON.stringify(result);
}

// Keep only expansion keys and a scroll offset, scoped to a mounted document. Never cache the group's data.
type Position = { branches: Map<string, boolean>; scroll: number };
const positions = new WeakMap<Document, Map<string, Position>>();
function remember(doc: Document, scope: string, position: Position) {
  const recent = positions.get(doc) ?? new Map<string, Position>();
  recent.delete(scope);
  recent.set(scope, position);
  if (recent.size > 24) recent.delete(recent.keys().next().value!);
  positions.set(doc, recent);
}

function ZoneTree({
  groups,
  scope,
  close,
  back,
  label,
}: {
  groups: readonly ZoneRailGroup[];
  scope: string;
  close?: () => void;
  back?: ZoneBack | undefined;
  label: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [branches, setBranches] = useState(() => new Map<string, boolean>());
  const latest = useRef(branches);
  latest.current = branches;
  const selected = selectedBranches(groups);
  useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    const host = node.closest<HTMLElement>('[data-sidebar="content"],[data-zone-drawer-body]');
    const previous = positions.get(node.ownerDocument)?.get(scope);
    if (previous) {
      setBranches(previous.branches);
      if (host) host.scrollTop = previous.scroll;
    }
    return () => {
      remember(node.ownerDocument, scope, { branches: latest.current, scroll: host?.scrollTop ?? 0 });
    };
  }, [scope]);
  useLayoutEffect(() => {
    const node = root.current;
    const host = node?.closest<HTMLElement>('[data-sidebar="content"],[data-zone-drawer-body]');
    if (!node) return;
    // A deep link may enter through a branch the previous visit left closed.
    const choices = JSON.parse(selected) as string[];
    setBranches((old) => {
      const hidden = [...old].filter(([key, open]) => !open && choices.some((choice) => choice.startsWith(key + '/')));
      if (!hidden.length) return old;
      const next = new Map(old);
      for (const [key] of hidden) next.delete(key);
      return next;
    });
    if (!host) return;
    const frame = requestAnimationFrame(() => {
      const current = [...node.querySelectorAll<HTMLElement>('[aria-current="page"]')].at(-1);
      if (!current) return;
      const viewport = host.getBoundingClientRect();
      const rect = current.getBoundingClientRect();
      if (rect.top < viewport.top + 48 || rect.bottom > viewport.bottom) {
        host.scrollTop += rect.top - viewport.top - viewport.height / 3;
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [selected, scope]);

  function render(item: ZoneRailEntry, parent: string): ReactNode {
    const key = parent + '/' + item.id;
    const Icon = item.icon;
    const link = item.href;
    const props = {
      label: <span lang={item.lang}>{item.label}</span>,
      icon: Icon && <Icon />,
      count: item.count,
      current: item.current,
      render: link
        ? (children: ReactNode) => (
            <a
              href={link}
              aria-current={item.current ? 'page' : undefined}
              onClick={(event) => {
                if (
                  !event.defaultPrevented &&
                  !event.metaKey &&
                  !event.ctrlKey &&
                  !event.altKey &&
                  !event.shiftKey &&
                  event.button === 0
                )
                  close?.();
              }}
            >
              {children}
            </a>
          )
        : undefined,
    };
    if (!item.children?.length) return link ? <LibraryRailItem key={key} {...props} /> : null;
    const open = branches.get(key) ?? (active(item) || item.expanded === true);
    return (
      <LibraryRailGroup
        key={key}
        {...props}
        disclosureLabel={item.label}
        expanded={open}
        onExpandedChange={(next) => setBranches((old) => new Map(old).set(key, next))}
      >
        {item.children.map((child) => render(child, key))}
      </LibraryRailGroup>
    );
  }
  return (
    <div ref={root} data-zone-sidebar>
      {back && (
        <div className="sticky -top-2 z-10 mb-2 border-b border-sidebar-border bg-background pb-1">
          <ZoneReturn link={back} />
        </div>
      )}
      {!close && label !== back?.label && <p className="px-2 pt-1 pb-2 text-sm font-semibold wrap-anywhere">{label}</p>}
      {groups
        .map((group) =>
          back
            ? { ...group, items: group.items.filter((item) => item.href !== back.href || item.children?.length) }
            : group,
        )
        .filter((group) => group.items.length)
        .map((group) => (
          <div
            key={group.id}
            data-zone-group-nav={group.id}
            role={group.label ? 'group' : undefined}
            aria-label={group.label}
            className="min-w-0 not-last:mb-3 not-last:border-b not-last:border-sidebar-border not-last:pb-3"
          >
            {group.label && (
              <h3 className="mb-1 px-2 text-xs font-medium wrap-anywhere text-muted-foreground">{group.label}</h3>
            )}
            {group.items.map((item) => render(item, group.id))}
          </div>
        ))}
    </div>
  );
}

export function ZoneMenuTrigger({
  label,
  scope,
  groups,
  toggleLabel,
}: {
  label: string;
  scope: string;
  groups: readonly ZoneRailGroup[];
  toggleLabel: string;
}) {
  return (
    <ZoneDrawer
      label={label}
      side="left"
      trigger={
        <Button data-zone-menu-trigger variant="outline" size="sm" className="ui-touch-target">
          <ListTree aria-hidden />
          {toggleLabel}
        </Button>
      }
    >
      {(close) => <ZoneTree key={scope} scope={scope} label={label} groups={groups} close={close} />}
    </ZoneDrawer>
  );
}

/** Left rail and touch drawer share data and behavior. The shell's site menu remains independent. */
export function ZoneSidebar({
  label,
  scope,
  groups,
  back,
  toggleLabel = m.zone_navigation(),
  tools,
}: {
  label: string;
  scope: string;
  groups: readonly ZoneRailGroup[];
  back?: ZoneBack | undefined;
  toggleLabel?: string;
  tools?: ReactNode;
}) {
  const { rail, hosted } = useSeparateSectionNavigation();
  const enabled = groups.some((group) => group.items.length);
  const inline = !enabled || (hosted && !rail);
  return (
    <>
      {enabled && (
        <ShellContextNavigation workspace separate label={label}>
          <ZoneTree key={scope} scope={scope} label={label} groups={groups} back={back} />
        </ShellContextNavigation>
      )}
      {((inline && (back || enabled)) || tools) && (
        <div
          data-zone-panel-bar
          className={cn('mb-2 flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1', inline && '-ms-2')}
        >
          {inline && back && <ZoneReturn link={back} />}
          <div className="ms-auto flex min-w-0 flex-wrap items-center gap-2">
            {inline && enabled && (
              <ZoneMenuTrigger label={label} scope={scope} groups={groups} toggleLabel={toggleLabel} />
            )}
            {tools}
          </div>
        </div>
      )}
    </>
  );
}
