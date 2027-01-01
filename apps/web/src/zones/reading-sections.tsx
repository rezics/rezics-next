import { Menu } from '@rezics/ui/menu';
import { isListTab, type ListTab, type CompositionNode } from '@rezics/composition';
import { SectionHeading } from '../library/section-heading';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { createContext, useContext, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { layoutComponents } from '../features/pages/layout';
import { pageText } from '../features/pages/shared';
import { m } from '../paraglide/messages.js';
import { isLocale } from '../paraglide/runtime.js';
import { saveReadingEntry } from '../shell/reading-history';
import { ZoneColumns, ZoneDrawer } from '../shell/zone-panels';
import { useSeparateSectionNavigation } from '../shell/contextual-navigation';
import { OverviewContext } from '../features/pages/overview-context';
import { TypeList } from '../features/pages/type-list';
import { TypeListContext } from '../features/pages/type-list-context';
import type { readingSections } from './reading-layout';
export { readingSections, zoneReadingLayout } from './reading-layout';
import { GuideFinder, GuideReading } from './guide-finder';
import { ZoneEventTimeline } from './event-window';
import { mountedReadingEntries, type ReadingEntry } from './reading-index';
import {
  listNode,
  listSelector,
  rememberListOrigin,
  restoreZoneFocus,
  mountedSection,
  takeListOrigin,
  type ListOrigin,
} from './reading-origin';
import { PageReadState } from '../features/pages/page-read-state';
import { useDocumentWithdrawal } from '../shell/use-document-withdrawal';
import type { ReceivedZonePage } from './receive';
import { listTabHref, zoneListHref, zoneListMemberHref, zoneVisitHref, type ZoneVisit } from './visit';

/** Retire the masthead, lists and open portals together before a persisted page can reappear. */
export function ZoneReadingPage({
  page,
  visit,
  children,
}: {
  page: ReceivedZonePage;
  visit: ZoneVisit;
  children: ReactNode;
}) {
  const withdrawn = useDocumentWithdrawal(page);
  return withdrawn ? (
    <PageReadState failure={{ status: 202 }} locale={visit.locale} href={zoneVisitHref(visit)} />
  ) : (
    children
  );
}

type ListReader = {
  railTabs?: boolean;
  discovery?: { node: string; content: ReactNode } | undefined;
  visit: ZoneVisit;
  page: ReceivedZonePage;
  nodes?: ReadonlyMap<string, CompositionNode> | undefined;
  renderTab?: ((active: ListTab) => ReactNode) | undefined;
};
const MixedLists = createContext<ListReader | undefined>(undefined);

/** Sibling lists can share a native read. The issuing node, including its cursor link, identifies the return. */
export function ZoneListWindow({
  list,
  inSection = false,
  editionRows = false,
  labelledByTab = false,
}: {
  list: Record<string, unknown>;
  inSection?: boolean;
  editionRows?: boolean;
  labelledByTab?: boolean;
}) {
  const source = useContext(MixedLists);
  const parent = useContext(TypeListContext);
  const overview = useContext(OverviewContext);
  if (!source || list.geo !== undefined) return <TypeList {...list} />;
  const node = String(list.id);
  const slot = overview?.sections.get(node);
  if (slot && !slot.ok && slot.status === 204) return null;
  if (source.discovery?.node === node)
    return (
      <div data-zone-list={node} tabIndex={-1} className="min-w-0 scroll-mt-24">
        {source.discovery.content}
      </div>
    );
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
      <TypeList {...list} labelledByTab={labelledByTab} />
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

function ListTabs(props: Record<string, unknown>) {
  const context = useContext(MixedLists);
  const { separate } = useSeparateSectionNavigation();
  const overview = useContext(OverviewContext);
  const group = String(props.id);
  const children = context?.nodes?.get(group)?.props.children;
  const content = context?.page.document.content;
  const inRail = separate && !!context?.railTabs;
  const standalone =
    (!!context?.page.zone.sidebar || inRail) && content?.length === 1 && content[0]?.props.id === group;
  const activeLink = useRef<HTMLAnchorElement>(null);
  useLayoutEffect(() => {
    const link = activeLink.current;
    const nav = link?.parentElement;
    if (!standalone || !nav || !link || nav.scrollWidth <= nav.clientWidth) return;
    const viewport = nav.getBoundingClientRect();
    const rect = link.getBoundingClientRect();
    if (rect.left < viewport.left || rect.right > viewport.right)
      nav.scrollLeft += rect.left - viewport.left - (viewport.width - rect.width) / 2;
  }, [standalone, props.active, content]);
  if (!context || !Array.isArray(children)) return null;
  const { visit } = context;
  const title = pageText(props.title, visit.locale);
  const lists = children.filter(isListTab);
  const active = lists.find((child) => child.props.id === props.active);
  if (!active) return null;
  const slot = overview?.sections.get(active.props.id);
  if (!slot || (!slot.ok && slot.status === 204)) return null;
  const heading = (
    <SectionHeading id={group + '-group'} lang={title.lang}>
      {title.text}
    </SectionHeading>
  );
  return (
    <section
      data-zone-group={group}
      tabIndex={-1}
      aria-labelledby={group + '-group'}
      className="min-w-0 scroll-mt-24 space-y-4"
    >
      {standalone ? <div className="sr-only">{heading}</div> : heading}
      {!inRail && (
        <nav
          aria-label={title.text}
          className={cn('flex min-w-0 items-baseline gap-x-5', standalone ? 'overflow-x-auto border-b' : 'flex-wrap')}
        >
          {lists.map(({ props: { id, title } }) => {
            const label = pageText(title, visit.locale);
            if (!label.text.trim()) return null;
            return (
              <a
                key={id}
                ref={id === active.props.id ? activeLink : undefined}
                lang={label.lang}
                href={listTabHref(visit, group, active.props.id, id)}
                aria-current={id === active.props.id ? 'page' : undefined}
                className={cn(
                  'inline-flex ui-control min-w-0 max-w-full items-center text-sm font-medium wrap-anywhere text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-[current=page]:font-semibold aria-[current=page]:text-foreground',
                  standalone
                    ? 'shrink-0 border-b-2 border-transparent focus-visible:-outline-offset-2 aria-[current=page]:border-primary'
                    : 'rounded-sm underline underline-offset-4 aria-[current=page]:no-underline',
                )}
              >
                {label.text}
              </a>
            );
          })}
        </nav>
      )}
      {context.renderTab ? (
        context.renderTab(active)
      ) : active.type === 'TypeList' ? (
        <ZoneListWindow list={active.props} labelledByTab={!!standalone && !inRail} />
      ) : null}
    </section>
  );
}

// Section already supplies a heading ID. A stand-alone Heading needs an anchor of its own.
export const readingComponents = {
  ListTabs,
  EventTimeline(props: Record<string, unknown>) {
    const source = useContext(MixedLists);
    if (!source) return null;
    return <ZoneEventTimeline page={source.page} visit={source.visit} node={String(props.id)} title={props.title} />;
  },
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

type Sections = ReturnType<typeof readingSections>;

function listPosition(list: HTMLElement, readableLists: ReadonlySet<string>) {
  const title = list.getAttribute('aria-labelledby');
  if (!title) return;
  const node = listNode(list);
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
  fragment = '',
  visit,
  page,
  sections,
  readableLists,
  multipleLists,
  railTabs = false,
  discovery,
  pinned = false,
  guide,
  nodes,
  renderTab,
  children,
}: {
  fragment?: string;
  sections: Sections;
  readableLists: ReadonlySet<string>;
  multipleLists: boolean;
  pinned?: boolean;
  guide?: boolean;
  children: ReactNode;
} & ListReader) {
  // A public hash can name an authored heading only. History and explicit list focus take precedence.
  const anchor =
    !visit.focus && /^#?(section|zone-heading)-[A-Za-z0-9_-]{1,64}$/.test(fragment)
      ? fragment.replace(/^#/, '')
      : undefined;
  const address = zoneVisitHref(visit) + (anchor ? '#' + anchor : '');
  const mixed = multipleLists || !!nodes;
  const content = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const arrived = useRef<{ address: string; origin: ListOrigin | undefined; heading: string | undefined } | null>(null);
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
    const origin = fresh ? takeListOrigin(root) : previous.origin;
    const headingId = !fresh ? previous.heading : origin ? undefined : (savedHeading(document, address) ?? anchor);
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
    if ((guide || anchor) && !heading && (headingId || focus)) {
      setMissing(true);
      return;
    }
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
  }, [address, anchor, page, nodes, mixed, visit, sections, readableLists, guide]);

  function leaving(event: MouseEvent<HTMLDivElement>) {
    if (!ordinaryClick(event) || rememberListOrigin(event, { visit })) return;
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
  const compact = !guide && !mixed && entries.length <= 3;
  const indexLinks = (close?: (afterClose: () => void) => void) => (
    <ol
      className={cn(
        'min-w-0 gap-x-5',
        pinned ? 'grid' : compact ? 'flex flex-wrap' : guide ? 'grid' : 'grid sm:grid-cols-2 xl:grid-cols-3',
      )}
    >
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
              if (close)
                close(() => {
                  if (heading.isConnected) reveal(heading);
                });
              else reveal(heading);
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
  const links = indexLinks();
  const index = entries.length > 1 && (
    <nav
      data-zone-index=""
      aria-label={label}
      className={guide ? 'min-w-0 flex-1' : 'mb-4 min-w-0 border-b border-border'}
    >
      {compact ? (
        links
      ) : guide ? (
        <Menu
          key={address}
          title={label}
          closeOnNavigation
          trigger={
            <Button type="button" variant="ghost" className="ui-control h-auto max-w-full whitespace-normal">
              {label}
            </Button>
          }
          content={links}
        />
      ) : (
        <NativeDisclosure key={address} ref={menu} label={label}>
          {links}
        </NativeDisclosure>
      )}
    </nav>
  );
  const body = (
    <div
      ref={content}
      tabIndex={-1}
      className="min-w-0 [&_h2]:scroll-mt-[calc(var(--shell-header-height,4rem)+var(--guide-masthead,0px)+6rem)] [&_h2:focus-visible]:outline-2 [&_h2:focus-visible]:outline-offset-4 [&_h2:focus-visible]:outline-ring"
      onClick={leaving}
    >
      <div role="status" aria-atomic="true">
        {missing && (
          <div className="mb-4 flex min-w-0 flex-wrap items-center gap-x-3 rounded-md border p-3 text-sm wrap-anywhere">
            <p>{m.zone_return_missing({}, options)}</p>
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
      <MixedLists.Provider
        value={mixed || discovery ? { visit, page, nodes, renderTab, railTabs, discovery } : undefined}
      >
        {children}
      </MixedLists.Provider>
    </div>
  );
  if (pinned && entries.length > 1)
    return (
      <ZoneColumns
        navigation
        drawerOnSmall
        label={label}
        inspector={
          <nav aria-label={label} data-zone-index="">
            <h2 className="mb-2 text-sm font-semibold">{label}</h2>
            {links}
          </nav>
        }
      >
        <div className="mb-3 flex justify-end @3xl/columns:hidden">
          <ZoneDrawer
            side="right"
            label={label}
            trigger={
              <Button variant="outline" size="sm" className="ui-touch-target">
                {label}
              </Button>
            }
          >
            {(close) => (
              <nav aria-label={label} data-zone-index="">
                {indexLinks(close)}
              </nav>
            )}
          </ZoneDrawer>
        </div>
        {guide ? (
          <GuideReading
            tools={
              <GuideFinder key={JSON.stringify([address, page.zone.revision])} zone={page.zone} locale={visit.locale} />
            }
          >
            {body}
          </GuideReading>
        ) : (
          body
        )}
      </ZoneColumns>
    );
  if (!guide)
    return (
      <>
        {index}
        {body}
      </>
    );
  return (
    <GuideReading
      tools={
        <>
          {index}
          <GuideFinder key={JSON.stringify([address, page.zone.revision])} zone={page.zone} locale={visit.locale} />
        </>
      }
    >
      {body}
    </GuideReading>
  );
}
