import { platformRegistry, walkStructuralContent, type CompositionNode } from '@rezics/composition';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { pageText } from '../features/pages/shared';
import { TypeList, TypeListContext } from '../features/pages/type-list';
import { OverviewContext } from '../features/pages/overview';
import { SectionHeading } from '../library/section-heading';
import { m } from '../paraglide/messages.js';
import type { ReceivedZonePage } from './receive';
import { bookFilterHref, bookTabHref, matchesBookFilter, zoneMemberHref, zoneVisitHref, type ZoneVisit } from './visit';

type BookContext = {
  visit: ZoneVisit;
  page: ReceivedZonePage;
  nodes: Map<string, CompositionNode>;
};

const Books = createContext<BookContext | undefined>(undefined);

export function bookPageContext(page: ReceivedZonePage, visit: ZoneVisit): BookContext | undefined {
  if (
    visit.target.kind !== 'route' ||
    page.zone.id !== visit.zoneId ||
    page.template.scope !== 'route' ||
    page.template.key !== visit.target.route
  )
    return;
  const nodes = new Map<string, CompositionNode>();
  let enabled = !!page.classifications || !!visit.selection;
  for (const node of walkStructuralContent(platformRegistry, page.document.content)) {
    nodes.set(node.props.id, node);
    if (node.type === 'BookTabs' || node.type === 'BookEditorial' || node.type === 'BookFeed') enabled = true;
  }
  return enabled ? { visit, page, nodes } : undefined;
}

function workHref({ visit, page }: BookContext, node: string, id: string) {
  const href = zoneMemberHref(visit, { id });
  if (visit.target.kind !== 'route') return href;
  const route = visit.target.route;
  if (!page.zone.navigation.some((entry) => entry.route === route)) return href;
  const via = zoneVisitHref({ ...visit, focus: node + '.' + id });
  return href + '?' + new URLSearchParams({ via });
}

/** Resolve focus only against mounted links from this read. A URL never supplies a title or grants a link. */
export function restoreBookFocus(root: HTMLElement, visit: ZoneVisit): boolean {
  if (!visit.focus) return false;
  const [node, subject] = visit.focus.split('.');
  const section = [...root.querySelectorAll<HTMLElement>('[data-book-section]')].find(
    (element) => element.dataset.bookSection === node,
  );
  const link =
    subject && section
      ? [...section.querySelectorAll<HTMLAnchorElement>('a[href]')].find(
          (element) => element.pathname === zoneMemberHref(visit, { id: subject }) && element.tabIndex >= 0,
        )
      : undefined;
  const target = link ?? section ?? root;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  return !section || (!!subject && !link);
}

export function BookPage({ context, children }: { context: BookContext; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const [missing, setMissing] = useState(false);
  const { visit, page } = context;
  useEffect(() => {
    const current = root.current;
    if (!current) return;
    setMissing(restoreBookFocus(current, visit));
    const refresh = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener('pageshow', refresh);
    return () => window.removeEventListener('pageshow', refresh);
  }, [page, visit.focus]);
  return (
    <Books.Provider value={context}>
      <div ref={root} tabIndex={-1} className="min-w-0 scroll-mt-24">
        <p className="sr-only" role="status">
          {missing ? m.zone_book_return_missing({}, { locale: visit.locale as never }) : null}
        </p>
        {children}
      </div>
    </Books.Provider>
  );
}

function choiceClass(active: boolean) {
  return buttonVariants({
    variant: active ? 'default' : 'outline',
    size: 'sm',
    className: 'h-auto min-h-10 max-w-full whitespace-normal wrap-anywhere text-start',
  });
}

function BookFilters({ context, node }: { context: BookContext; node: string }) {
  const { visit, page } = context;
  const selected = visit.selection?.filters?.filter((term) => term.node === node) ?? [];
  const options = { locale: visit.locale as never };
  const terms = page.classifications?.filter((term) => term.node === node) ?? [];
  if (!terms.length && !selected.length) return null;
  return (
    <div className="min-w-0 space-y-3">
      {(['schema:keywords', 'schema:genre'] as const).map((property) => {
        const group = terms.filter((term) => term.property === property);
        if (!group.length) return null;
        const label = property === 'schema:keywords' ? m.subject_tags({}, options) : m.zone_book_genres({}, options);
        return (
          <div role="group" key={property} aria-label={label} className="flex flex-wrap items-center gap-2">
            <span className="me-1 text-sm font-medium text-muted-foreground">{label}</span>
            {group.map((term) => {
              const active = selected.some((filter) => matchesBookFilter(filter, term));
              return (
                <a
                  key={term.scheme + term.concept}
                  href={bookFilterHref(visit, node, term)}
                  aria-current={active ? 'true' : undefined}
                  className={choiceClass(active)}
                >
                  {term.label}
                </a>
              );
            })}
          </div>
        );
      })}
      {selected.length > 0 && (
        <a className={buttonVariants({ variant: 'link', size: 'sm' })} href={bookFilterHref(visit, node)}>
          {m.collection_filter_clear({}, options)}
        </a>
      )}
    </div>
  );
}

function BookList(props: Record<string, unknown>) {
  const context = useContext(Books);
  const parent = useContext(TypeListContext);
  const value = useContext(OverviewContext);
  const node = String(props.id);
  if (
    !context ||
    !Array.isArray(props.types) ||
    !props.types.some((type) => type === 'schema:Book' || type === 'bf:Instance')
  )
    return <TypeList {...props} />;
  const { visit } = context;
  const current = value?.sections.get(node);
  if (!current || (!current.ok && current.status === 204)) return null;
  const heading = pageText(props.title, visit.locale);
  return (
    <div
      data-book-section={node}
      tabIndex={-1}
      role="group"
      aria-label={heading.text}
      className="min-w-0 scroll-mt-24 space-y-4"
    >
      {current.ok && <BookFilters context={context} node={node} />}
      <TypeListContext.Provider
        value={{
          ...parent,
          memberHref: (subject) => workHref(context, node, subject.id),
          listHref: (id, cursor) => (cursor ? zoneVisitHref({ ...visit, cursor, focus: id }) : parent.listHref?.(id)),
        }}
      >
        <TypeList {...props} />
      </TypeListContext.Provider>
    </div>
  );
}

function BookTabs(props: Record<string, unknown>) {
  const context = useContext(Books);
  const group = String(props.id);
  const children = context?.nodes.get(group)?.props.children;
  if (!context || !Array.isArray(children)) return null;
  const { visit } = context;
  const title = pageText(props.title, visit.locale);
  const lists = children.filter((child): child is CompositionNode => child.type === 'TypeList');
  const active = lists.find((child) => child.props.id === props.active);
  if (!active) return null;
  return (
    <section
      data-book-section={group}
      tabIndex={-1}
      aria-labelledby={group + '-group'}
      className="min-w-0 scroll-mt-24 space-y-4"
    >
      <SectionHeading id={group + '-group'} lang={title.lang}>
        {title.text}
      </SectionHeading>
      <nav aria-label={title.text} className="flex flex-wrap gap-2">
        {lists.map(({ props: { id, title } }) => {
          const label = pageText(title, visit.locale);
          return (
            <a
              key={id}
              lang={label.lang}
              href={bookTabHref(visit, group, active.props.id, id)}
              aria-current={id === active.props.id ? 'page' : undefined}
              className={choiceClass(id === active.props.id)}
            >
              {label.text}
            </a>
          );
        })}
      </nav>
      <BookList {...active.props} />
    </section>
  );
}

export const bookPageComponents = { BookTabs, TypeList: BookList };
