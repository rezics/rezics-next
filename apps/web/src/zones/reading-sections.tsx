import {
  platformRegistry,
  walkStructuralContent,
  type CompositionNode,
  type CompositionDocument,
} from '@rezics/composition';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { createContext, useContext, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { layoutComponents } from '../features/pages/layout';
import { pageText } from '../features/pages/shared';
import { m } from '../paraglide/messages.js';
import { isLocale } from '../paraglide/runtime.js';
import { saveReadingEntry } from '../shell/reading-history';
import { OverviewContext } from '../features/pages/overview';
import { TypeList, TypeListContext } from '../features/pages/type-list';
import { mountedReadingEntries, type ReadingEntry } from './book-index';
import { rememberBookOrigin, restoreZoneFocus, mountedSection, takeBookOrigin, type BookOrigin } from './book-origin';
import type { ReceivedZonePage } from './receive';
import { zoneListHref, zoneListMemberHref, zoneVisitHref, type ZoneVisit } from './visit';

const MixedLists = createContext<{ visit: ZoneVisit; page: ReceivedZonePage } | undefined>(undefined);

/** Sibling lists can share a native read. The issuing node, including its cursor link, identifies the return. */
export function ZoneListWindow({
  list,
  inSection = false,
  editionRows = false,
}: {
  list: Record<string, unknown>;
  inSection?: boolean;
  editionRows?: boolean;
}) {
  const source = useContext(MixedLists);
  const parent = useContext(TypeListContext);
  const overview = useContext(OverviewContext);
  if (!source || list.geo !== undefined) return <TypeList {...list} />;
  const node = String(list.id);
  const slot = overview?.sections.get(node);
  if (slot && !slot.ok && slot.status === 204) return null;
  const content = (
    <TypeListContext.Provider
      value={{
        ...parent,
        editionRows,
        memberHref: (subject) => zoneListMemberHref(source, node, subject.id),
        listHref: (id, cursor) =>
          cursor
            ? zoneVisitHref({ ...source.visit, cursor, focus: id })
            : (parent.listHref ?? overview?.listHref)?.(id),
      }}
    >
      <TypeList {...list} />
    </TypeListContext.Provider>
  );
  return inSection ? (
    content
  ) : (
    <div data-zone-list={node} tabIndex={-1} className="min-w-0 scroll-mt-24">
      {content}
    </div>
  );
}

// Section already supplies a heading ID. A stand-alone Heading needs an anchor of its own.
export const readingComponents = {
  TypeList(props: Record<string, unknown>) {
    return <ZoneListWindow list={props} />;
  },
  Heading(props: Record<string, unknown>) {
    const heading = <layoutComponents.Heading {...props} />;
    return props.level === 2 ? (
      <div data-zone-heading="" id={`zone-heading-${props.id}`}>
        {heading}
      </div>
    ) : (
      heading
    );
  },
};

export function readingSections(document: CompositionDocument, locale: string) {
  const sections = [];
  const omitted = new Set<string>();
  for (const { type, props } of walkStructuralContent(platformRegistry, document.content)) {
    if (omitted.has(props.id)) continue;
    // Zone RoutePage supplies no personal content, so the shared layout drops this entire slot.
    if (type === 'Slot' && props.name === 'personal') {
      for (const child of walkStructuralContent(platformRegistry, props.children)) omitted.add(child.props.id);
      continue;
    }
    if (type !== 'Section' && !(type === 'Heading' && props.level === 2)) continue;
    const title = pageText(type === 'Section' ? props.title : props.text, locale);
    if (!title.text.trim()) continue;
    sections.push({
      anchor: true,
      node: props.id,
      id: `${type === 'Section' ? 'section' : 'zone-heading'}-${props.id}`,
      ...title,
    });
  }
  return sections;
}

type Sections = ReturnType<typeof readingSections>;

const listSelector = '[data-slot="type-list"], [data-slot="member-list"]';

/** Members uses a per-mount title ID. Keep only the authored node and resolve its current heading on return. */
function listPosition(list: HTMLElement, readableLists: ReadonlySet<string>) {
  const title = list.getAttribute('aria-labelledby');
  if (!title) return;
  const node = list.dataset.slot === 'member-list' ? list.dataset.node : title.replace(/-title$/, '');
  if (!node || !readableLists.has(node)) return;
  const heading = list.querySelector('h2');
  if (!heading || heading.id !== title || !heading.textContent?.trim()) return;
  if (list.querySelector('[data-page-read-state]')) return;
  return { id: `${list.dataset.slot}:${node}`, heading };
}

function returnHeading(root: HTMLElement, id: unknown, sections: Sections, readableLists: ReadonlySet<string>) {
  if (typeof id === 'string' && id.startsWith('node:')) {
    const section = mountedSection(root, id.slice(5));
    if (!section || section.querySelector('[data-page-read-state]')) return;
    return section.dataset.zoneList ? section.querySelector('h2') : section;
  }
  const section = sections.find((item) => item.id === id);
  if (section) return headingFor(root, section.id);
  for (const list of root.querySelectorAll<HTMLElement>(listSelector)) {
    const position = listPosition(list, readableLists);
    if (position && position.id === id) return position.heading;
  }
}

function headingFor(root: HTMLElement, id: string) {
  const anchor = root.ownerDocument.getElementById(id);
  if (!anchor || !root.contains(anchor)) return;
  return anchor.matches('h2') ? anchor : anchor.querySelector('h2');
}

function reveal(heading: HTMLElement) {
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ block: 'start', inline: 'nearest' });
}

function ordinaryClick(event: MouseEvent) {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey
  );
}

// The history entry owns a reading position, never a destination or a source read.
function remember(browser: Window, address: string, id: string) {
  try {
    saveReadingEntry(browser, 'replace', { ...browser.history.state, zoneReadingSection: { address, id } });
  } catch {
    // An embedded reader can deny history writes. The link must still work.
  }
}

function savedHeading(document: Document, address: string) {
  const saved: unknown = document.defaultView?.history.state?.zoneReadingSection;
  if (
    saved &&
    typeof saved === 'object' &&
    'address' in saved &&
    saved.address === address &&
    'id' in saved &&
    typeof saved.id === 'string'
  )
    return saved.id;
}

export function ZoneReadingSections({
  visit,
  page,
  sections,
  readableLists,
  multipleLists,
  nodes,
  children,
}: {
  visit: ZoneVisit;
  page: ReceivedZonePage;
  sections: Sections;
  readableLists: ReadonlySet<string>;
  multipleLists: boolean;
  nodes?: ReadonlyMap<string, CompositionNode> | undefined;
  children: ReactNode;
}) {
  const address = zoneVisitHref(visit);
  const mixed = multipleLists || !!nodes;
  const content = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const arrived = useRef<{ address: string; origin: BookOrigin | undefined; heading: string | undefined } | null>(null);
  const [mounted, setMounted] = useState<{ page: ReceivedZonePage; entries: ReadingEntry[] }>();
  const [missing, setMissing] = useState(false);
  const entries = mixed && mounted?.page === page ? mounted.entries : sections;
  useLayoutEffect(() => {
    const root = content.current;
    if (!root) return;
    if (mixed) setMounted({ page, entries: mountedReadingEntries(root, nodes, visit.locale, sections) });
    const document = root.ownerDocument;
    const previous = arrived.current;
    const fresh = previous?.address !== address;
    const origin = fresh ? takeBookOrigin(root) : previous.origin;
    const headingId = !fresh ? previous.heading : origin ? undefined : savedHeading(document, address);
    arrived.current = { address, origin, heading: headingId };
    const active = document.activeElement;
    const move =
      fresh &&
      (!active || active === document.body || active === document.documentElement || active.id === 'main-content');
    // Back can come from an ordinary section on a page whose URL still points to an earlier filtered row.
    const focus = !origin && !headingId && visit.focus;
    const position =
      headingId ??
      (focus && !focus.includes('.') && !mountedSection(root, focus)
        ? (sections.find(({ node }) => node === focus)?.id ?? 'type-list:' + focus)
        : undefined);
    const heading = position && returnHeading(root, position, sections, readableLists);
    if (!heading && !headingId) {
      setMissing(!!(origin || mixed || readableLists.size) && restoreZoneFocus(root, visit, origin, { move }));
      return;
    }
    setMissing(false);
    if (!move || !heading) return;
    reveal(heading);
    // The router can restore scroll after the newly admitted document mounts.
    const browser = document.defaultView;
    if (!browser) return;
    const frame = browser.requestAnimationFrame(() => {
      if (heading.isConnected && document.activeElement === heading)
        heading.scrollIntoView({ block: 'start', inline: 'nearest' });
    });
    return () => browser.cancelAnimationFrame(frame);
  }, [address, page, nodes, mixed, visit, sections, readableLists]);

  function leaving(event: MouseEvent<HTMLDivElement>) {
    if (!ordinaryClick(event) || rememberBookOrigin(event, { visit })) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
    const browser = link.ownerDocument.defaultView;
    if (!browser || !event.currentTarget.contains(link)) return;
    const list = link.closest<HTMLElement>(listSelector);
    if (list) {
      const position = listPosition(list, readableLists);
      if (position) remember(browser, address, position.id);
      return;
    }
    // Readers can scroll directly to a later section without opening the index.
    const parent = link.closest('[data-slot="page-section"]')?.getAttribute('aria-labelledby');
    const section = sections.findLast(({ id }) => {
      if (parent) return id === parent;
      const heading = headingFor(event.currentTarget, id);
      return heading && (heading.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    });
    if (section) remember(browser, address, section.id);
  }

  const options = { locale: isLocale(visit.locale) ? visit.locale : 'en' } as const;
  const label = m.rwzonespot_on_this_page({}, options);
  const compact = !mixed && entries.length <= 3;
  const links = (
    <ol className={cn('min-w-0 gap-x-5', compact ? 'flex flex-wrap' : 'grid sm:grid-cols-2 xl:grid-cols-3')}>
      {entries.map(({ id, text, lang, anchor }) => (
        <li key={(anchor ? 'anchor:' : 'node:') + id} className="min-w-0">
          <a
            href={anchor ? '#' + id : zoneVisitHref({ ...visit, focus: id })}
            lang={lang}
            className={cn(
              buttonVariants({ variant: 'link', size: 'sm' }),
              'ui-control-sm justify-start px-0 text-start wrap-anywhere',
            )}
            onClick={(event) => {
              if (!ordinaryClick(event)) return;
              const root = content.current;
              const position = anchor ? id : 'node:' + id;
              const heading = root && returnHeading(root, position, sections, readableLists);
              if (!heading) return;
              event.preventDefault();
              if (menu.current) menu.current.open = false;
              reveal(heading);
              const browser = heading.ownerDocument.defaultView;
              if (browser) remember(browser, address, position);
            }}
          >
            {text}
          </a>
        </li>
      ))}
    </ol>
  );
  const index = entries.length > 1 && (
    <nav data-zone-index="" aria-label={label} className="mb-4 min-w-0 border-b border-border">
      {compact ? (
        links
      ) : (
        <NativeDisclosure key={address} ref={menu} label={label}>
          {links}
        </NativeDisclosure>
      )}
    </nav>
  );
  return (
    <>
      {index}
      <div
        ref={content}
        tabIndex={-1}
        className="min-w-0 [&_h2]:scroll-mt-[calc(var(--shell-header-height,4rem)+6rem)] [&_h2:focus-visible]:outline-2 [&_h2:focus-visible]:outline-offset-4 [&_h2:focus-visible]:outline-ring"
        onClick={leaving}
      >
        <div role="status" aria-atomic="true">
          {missing && (
            <div className="mb-4 flex min-w-0 flex-wrap items-center gap-x-3 rounded-md border p-3 text-sm wrap-anywhere">
              <p>{m.book_return_missing({}, options)}</p>
              {visit.cursor && (
                <a
                  href={zoneListHref(visit)}
                  className={cn(buttonVariants({ variant: 'link', size: 'sm' }), 'ui-control-sm px-0')}
                >
                  {m.zone_directory_first_page({}, options)}
                </a>
              )}
            </div>
          )}
        </div>
        <MixedLists.Provider value={mixed ? { visit, page } : undefined}>{children}</MixedLists.Provider>
      </div>
    </>
  );
}
