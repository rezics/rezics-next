import { BooksZoneBar } from '../books/catalogue/zone-bar';
import type { ZoneSlotProjection } from './slots';
import { TermIdentity } from './term-identity';
import {
  bookFeedFilter,
  isListTab,
  MAX_BOOK_FILTERS,
  platformRegistry,
  walkStructuralContent,
  type BookFeedRead,
  type CompositionNode,
} from '@rezics/composition';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ZoneBookInterests } from './book-interests';
import { useZoneWithdrawal } from './use-zone-withdrawal';
import { CoverCard } from '@rezics/ui/cover-card';
import { cn } from '@rezics/ui/utils';
import { coverSrc } from '../media/cover-src';
import { coverOf, coverSubject } from '../media/summary';
import { nativeSummary, nativeTypeListPage } from '../features/pages/type-list-page-admission';
import { layoutComponents, PageSectionLinkContext } from '../features/pages/layout';
import { PageReadState, type NativePageFailure } from '../features/pages/page-read-state';
import { isRecord, pageText } from '../features/pages/shared';
import { TypeList, TypeListContext } from '../features/pages/type-list';
import { OverviewContext } from '../features/pages/overview';
import { SectionHeading } from '../library/section-heading';
import { m } from '../paraglide/messages.js';
import { bookChapterReader, BookChapterTarget, BookReviewTarget } from './book-targets';
import { isLocale, type Locale } from '../paraglide/runtime.js';
import { Check, X } from 'lucide-react';
import { bookFilterShareHref, BookFilterShare } from './book-filter-share';
import { FeaturedCarousel } from '../discovery/featured-carousel';
import { bookFeedCaption } from './book-feed-caption';
import { bookEditorialNames } from './book-editorial-names';
import { useBookIndex } from './book-index';
import { rememberBookOrigin, takeBookOrigin, type BookOrigin } from './book-origin';
import { isZoneSubjectId } from './destinations';
import type { ReceivedZonePage } from './receive';
import {
  appliesBookFilters,
  bookCollectionRow,
  bookFilterHref,
  listTabHref,
  matchesBookFilter,
  validZoneFocus,
  zoneListHref,
  zoneMemberHref,
  zoneVisitHref,
  type ZoneVisit,
} from './visit';

type BookContext = {
  visit: ZoneVisit;
  page: ReceivedZonePage;
  nodes: Map<string, CompositionNode>;
  showNavigation: boolean;
};

const Books = createContext<BookContext | undefined>(undefined);

export function bookPageContext(
  page: ReceivedZonePage,
  visit: ZoneVisit,
  home?: ZoneSlotProjection,
): BookContext | undefined {
  if (
    visit.target.kind !== 'route' ||
    page.zone.id !== visit.zoneId ||
    page.template.scope !== 'route' ||
    page.template.key !== visit.target.route
  )
    return;
  const nodes = new Map<string, CompositionNode>();
  // A classification read with no eligible terms is still a scoped Books page.
  let enabled = page.classifications !== undefined || !!visit.selection;
  for (const node of walkStructuralContent(platformRegistry, page.document.content)) {
    nodes.set(node.props.id, node);
    if (
      node.type === 'ListTabs' ||
      node.type === 'BookEditorial' ||
      node.type === 'BookFeed' ||
      (node.type === 'TypeList' &&
        Array.isArray(node.props.types) &&
        (node.props.types.includes('bf:Instance') ||
          (node.props.types.length === 1 && node.props.types[0] === 'schema:Book' && !!node.props.statisticLabel)))
    )
      enabled = true;
  }
  // A direct link to an ordinary list must retain the Zone's own reading sections.
  if (!enabled && visit.focus) {
    const focused = nodes.get(visit.focus);
    enabled =
      focused?.type !== 'TypeList' ||
      !Array.isArray(focused.props.types) ||
      focused.props.types.some((type) => type === 'schema:Book' || type === 'bf:Instance');
  }
  // A site entrance alone says nothing about the subject of this page. Require a visible,
  // active Work list with a matching native read before mounting personal reading controls.
  let showNavigation = false;
  if (home && visit.target.route === '' && !visit.cursor && !visit.selection?.filters?.length) {
    const hidden = new Set<string>();
    for (const { type, props } of nodes.values()) {
      if (hidden.has(props.id)) continue;
      if (type === 'Slot' && props.name === 'personal') {
        for (const child of walkStructuralContent(platformRegistry, props.children)) hidden.add(child.props.id);
      }
      if (type !== 'TypeList' || !supportsBookFilters(props)) continue;
      const key = home.plan.nodes[props.id];
      if (!key) continue;
      const slot = home.reads[key];
      if (slot?.status === 200 && nativeTypeListPage(home.plan.reads[key], slot.body, props)) {
        showNavigation = true;
        break;
      }
    }
  }
  return enabled || showNavigation ? { visit, page, nodes, showNavigation } : undefined;
}

function workHref({ visit, page }: BookContext, node: string, id: string, row?: string) {
  const href = zoneMemberHref(visit, { id });
  if (visit.target.kind !== 'route') return href;
  const route = visit.target.route;
  if (!page.zone.navigation.some((entry) => entry.route === route)) return href;
  const focus = [node, id, row].filter(Boolean).join('.');
  // History keeps the full row. A partial URL locator could select another occurrence of this Work.
  const via = zoneVisitHref({ ...visit, focus: validZoneFocus(focus) ? focus : node });
  return href + '?' + new URLSearchParams({ via });
}

/** Resolve focus only against mounted links from this read. A URL never supplies a title or grants a link. */
export function restoreBookFocus(
  root: HTMLElement,
  visit: ZoneVisit,
  origin?: BookOrigin,
  options?: { move: boolean },
): boolean {
  if (!origin && !visit.focus) return false;
  const [node, subject, row] = visit.focus?.split('.') ?? [];
  const section = [...root.querySelectorAll<HTMLElement>('[data-book-section]')].find(
    (element) => element.dataset.bookSection === (origin?.section ?? node) && !element.closest('[hidden], [inert]'),
  );
  const link =
    section &&
    [...section.querySelectorAll<HTMLAnchorElement>('a[href]')].find((element) => {
      if (
        element.tabIndex < 0 ||
        element.closest('[hidden], [inert], [data-slot=book-interests]') ||
        element.closest('[data-book-section]') !== section
      )
        return false;
      const candidate = element.closest<HTMLElement>('[data-book-row]')?.dataset.bookRow ?? null;
      if (origin) return candidate === origin.row && (element.dataset.bookTarget ?? element.pathname) === origin.target;
      return !!subject && candidate === (row ?? null) && element.pathname === zoneMemberHref(visit, { id: subject });
    });
  // A failed or preparing read has its own explanation and cannot settle a row's absence.
  const missing =
    Boolean(origin || subject) &&
    !link &&
    (section
      ? !section.querySelector('[data-page-read-state]')
      : ![...root.querySelectorAll('[data-page-read-state]')].some((state) => !state.closest('[data-book-section]')));
  if (options?.move !== false) {
    // Mixed pages can include ordinary lists outside the Book sections.
    const heading = !section && node && !subject ? root.ownerDocument.getElementById(node + '-title') : null;
    const list = heading?.closest('[data-slot="type-list"]');
    const mounted =
      list && root.contains(list) && !list.closest('[hidden], [inert]') && !list.querySelector('[data-page-read-state]')
        ? heading
        : null;
    if (mounted) mounted.tabIndex = -1;
    const target = link ?? section ?? mounted ?? root;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: link ? 'nearest' : 'start', inline: 'nearest' });
  }
  return missing;
}

export function BookPage({ context, children }: { context: BookContext; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const restored = useRef<{ address: string; origin: BookOrigin | undefined } | null>(null);
  const [missing, setMissing] = useState(false);
  const { visit, page } = context;
  const address = zoneVisitHref(visit);
  const options = { locale: isLocale(visit.locale) ? visit.locale : 'en' } as const;
  const withdrawn = useZoneWithdrawal(page);
  const index = useBookIndex(root, context.nodes, visit, withdrawn);
  useLayoutEffect(() => {
    const current = root.current;
    if (withdrawn) restored.current = null;
    if (!current || withdrawn) return;
    // Recheck the mounted rows on a new read, but restore focus only once per visit.
    const previous = restored.current;
    const fresh = previous?.address !== address;
    const origin = fresh ? takeBookOrigin(current) : previous?.origin;
    restored.current = { address, origin };
    const { activeElement, body, documentElement } = current.ownerDocument;
    const move =
      fresh &&
      (!activeElement ||
        activeElement === body ||
        activeElement === documentElement ||
        activeElement.id === 'main-content');
    setMissing(restoreBookFocus(current, visit, origin, { move }));
  }, [address, page, visit, withdrawn]);
  if (withdrawn) return <PageReadState failure={{ status: 202 }} locale={visit.locale} href={address} />;
  return (
    <Books.Provider value={context}>
      {context.showNavigation && <BooksZoneBar />}
      {index}
      <div
        ref={root}
        tabIndex={-1}
        className="min-w-0 scroll-mt-24"
        onClick={(event) => rememberBookOrigin(event, { visit })}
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
        {children}
      </div>
    </Books.Provider>
  );
}

function choiceClass(active: boolean) {
  return cn(
    buttonVariants({
      variant: active ? 'secondary' : 'ghost',
      size: 'sm',
    }),
    'ui-control-sm min-w-0 text-start',
    active && 'font-semibold text-primary',
  );
}

function supportsBookFilters({ types, geo }: Record<string, unknown>) {
  return Array.isArray(types) && types.length === 1 && types[0] === 'schema:Book' && geo === undefined;
}

function BookFilterLimit({ context, node, locale }: { context: BookContext; node: string; locale: Locale }) {
  const overview = useContext(OverviewContext);
  const selected = new Set(context.visit.selection?.filters?.map((term) => term.node));
  const options = { locale };
  // The section plan includes only active tabs. Match BookList admission before naming a destination.
  const targets: { id: string; title: string }[] = [];
  for (const [id, slot] of overview?.sections ?? []) {
    if (!selected.has(id) || !slot.ok) continue;
    const list = context.nodes.get(id);
    if (
      list?.type !== 'TypeList' ||
      !supportsBookFilters(list.props) ||
      !nativeTypeListPage(slot.read, slot.body, list.props)
    )
      continue;
    const title = pageText(list.props.title, locale).text;
    if (title.trim()) targets.push({ id, title });
  }

  // One jump per list cycles through the existing controls, including saved choices outside the shortcut window.
  const index = targets.findIndex(({ id }) => id === node);
  const next = targets[index + 1] ?? targets[0];
  const link = cn(
    buttonVariants({ variant: 'link', size: 'sm' }),
    'ui-control-sm min-w-0 justify-start px-0 text-start',
  );
  return (
    <div className="flex min-w-0 flex-wrap items-baseline gap-x-4 text-sm">
      <p id={'book-filter-limit-' + node} className="wrap-anywhere">
        {m.bd_chips_limit({ limit: MAX_BOOK_FILTERS }, options)}
      </p>
      {next && next.id !== node && (
        <a href={'#book-filters-' + next.id} className={link}>
          {m.bd_chips_review({ title: next.title }, options)}
        </a>
      )}
      {targets.length < selected.size && (
        <a href="?" className={link}>
          {m.book_filter_reset_view({}, options)}
        </a>
      )}
    </div>
  );
}

function BookFilters({ context, node, title }: { context: BookContext; node: string; title: string }) {
  const { visit, page } = context;
  const selected = visit.selection?.filters?.filter((term) => term.node === node) ?? [];
  const locale: Locale = isLocale(visit.locale) ? visit.locale : 'en';
  const options = { locale };
  const terms = page.classifications?.filter((term) => term.node === node) ?? [];
  if (!terms.length && !selected.length) return null;
  const atLimit = visit.selection?.filters?.length === MAX_BOOK_FILTERS;
  const share = bookFilterShareHref(context, node);
  return (
    <div
      id={'book-filters-' + node}
      data-zone-filters
      tabIndex={-1}
      role="group"
      aria-label={m.bd_scope_controls({ title }, options)}
      aria-describedby={atLimit ? 'book-filter-limit-' + node : undefined}
      className="@container min-w-0 scroll-mt-24 border-y border-border py-2"
    >
      {atLimit && <BookFilterLimit context={context} node={node} locale={locale} />}
      {(['schema:keywords', 'schema:genre'] as const).map((property) => {
        const group = terms.filter((term) => term.property === property);
        const displayKey = (value: string) => value.trim().replace(/\s+/g, ' ').normalize();
        const byLabel = new Map<string, typeof group>();
        for (const term of group) {
          const key = displayKey(term.label);
          const peers = byLabel.get(key);
          if (peers) peers.push(term);
          else byLabel.set(key, [term]);
        }
        // A valid saved selection can fall outside the current shortcut window.
        // Let the reader undo it without inventing a name or reusing an old label.
        const unlisted = selected.filter(
          (filter) => filter.property === property && !group.some((term) => matchesBookFilter(filter, term)),
        );
        if (!group.length && !unlisted.length) return null;
        const label =
          property === 'schema:keywords'
            ? m.subject_tags({}, options)
            : page.genreLabel || m.manga_classification({}, options);
        return (
          <div
            role="group"
            key={property}
            aria-label={label}
            className="grid min-w-0 items-baseline gap-x-3 @min-[30rem]:grid-cols-[8rem_minmax(0,1fr)]"
          >
            <span className="py-1 text-sm font-medium wrap-anywhere text-muted-foreground">{label}</span>
            <div className="flex min-w-0 flex-wrap gap-1">
              {unlisted.map((filter, index) => (
                <a
                  key={filter.scheme + filter.concept}
                  href={bookFilterHref(visit, node, filter)}
                  className={choiceClass(true)}
                >
                  <X className="size-4 shrink-0" aria-hidden="true" />
                  {property === 'schema:keywords'
                    ? m.book_filter_remove_tag({ position: index + 1 }, options)
                    : m.book_filter_remove_genre({ position: index + 1 }, options)}
                </a>
              ))}
              {group.map((term) => {
                const active = selected.some((filter) => matchesBookFilter(filter, term));
                const key = term.scheme + term.concept;
                const peers = byLabel.get(displayKey(term.label));
                const ambiguous = peers && peers.length > 1;
                const name = ambiguous
                  ? m.bd_names_choice({ label: term.label, position: peers.indexOf(term) + 1 }, options)
                  : term.label;
                const choice =
                  !active && atLimit ? (
                    <span key={key} aria-disabled="true" className={cn(choiceClass(false), 'opacity-60')}>
                      {name}
                    </span>
                  ) : (
                    <a
                      key={key}
                      href={bookFilterHref(visit, node, term)}
                      aria-current={active ? 'true' : undefined}
                      aria-label={active && ambiguous ? m.bd_names_remove({ name }, options) : undefined}
                      className={choiceClass(active)}
                    >
                      {active && <Check className="size-4 shrink-0" aria-hidden="true" />}
                      {name}
                    </a>
                  );
                if (!ambiguous) return choice;
                return (
                  <div key={key} className="min-w-0 max-w-full">
                    {choice}
                    <NativeDisclosure
                      className="px-2 text-muted-foreground wrap-anywhere"
                      label={
                        <>
                          {m.bd_names_ids({}, options)}
                          <span className="sr-only"> {name}</span>
                        </>
                      }
                    >
                      <TermIdentity item={term} peers={peers} locale={locale} />
                    </NativeDisclosure>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      {selected.length > 0 && (
        <a className={buttonVariants({ variant: 'link', className: 'ui-control' })} href={bookFilterHref(visit, node)}>
          {m.collection_filter_clear({}, options)}
        </a>
      )}
      {share && <BookFilterShare key={share} href={share} locale={locale} />}
      {!!selected.length && <ZoneBookInterests context={context} node={node} />}
    </div>
  );
}

/** A filtered preview can only promise more of the same list. The destination reads its own first page. */
function BookSection(props: Record<string, unknown>) {
  const context = useContext(Books);
  const overview = useContext(OverviewContext);
  const resolve = useContext(PageSectionLinkContext);
  const parent = useContext(TypeListContext);
  const content = <layoutComponents.Section {...props} />;
  const route = props.moreRoute;
  if (!context || !resolve || typeof route !== 'string' || !route) return content;
  const section = String(props.id);
  const children = context.nodes.get(section)?.props.children;
  if (!Array.isArray(children) || children.length !== 1) return content;
  const [child] = children;
  if (!isRecord(child) || child.type !== 'TypeList' || !isRecord(child.props) || child.props.paged === true)
    return content;
  const node = child.props.id;
  if (typeof node !== 'string') return content;
  const { visit } = context;
  const filters = visit.selection?.filters?.filter((term) => term.node === node);
  const title = pageText(props.title, visit.locale).text;
  const combined = title && title === pageText(child.props.title, visit.locale).text;
  if (!filters?.length && !combined) return content;
  const slot = overview?.sections.get(node);
  const hint = slot?.ok && nativeTypeListPage(slot.read, slot.body, child.props) ? slot.body.bookContinuation : null;
  const destination = resolve(route);
  const href =
    destination && isRecord(hint) && hint.section === section && hint.node === node && hint.route === route
      ? zoneVisitHref({
          locale: visit.locale,
          zoneId: visit.zoneId,
          target: { kind: 'route', route },
          ...(filters?.length ? { selection: { filters } } : {}),
          focus: node,
        })
      : !filters?.length && slot?.ok
        ? destination
        : undefined;
  // Matching titles share a link. Carry filters only for a confirmed continuation.
  if (combined && href)
    return (
      <TypeListContext.Provider
        value={{
          ...parent,
          wrapPreview: true,
          listHref: (id, cursor) => (id === node && !cursor ? href : parent.listHref?.(id, cursor)),
        }}
      >
        <layoutComponents.Stack gap="sm">{props.children as ReactNode}</layoutComponents.Stack>
      </TypeListContext.Provider>
    );
  if (!filters?.length) return content;
  return (
    <PageSectionLinkContext.Provider value={(target) => (target === route ? href : resolve(target))}>
      {content}
    </PageSectionLinkContext.Provider>
  );
}

function BookList({ inTabs, ...props }: Record<string, unknown>) {
  const context = useContext(Books);
  const parent = useContext(TypeListContext);
  const value = useContext(OverviewContext);
  const node = String(props.id);
  if (
    !context ||
    !Array.isArray(props.types) ||
    (!inTabs && !props.types.some((type) => type === 'schema:Book' || type === 'bf:Instance'))
  )
    return <TypeList {...props} />;
  const { visit } = context;
  const current = value?.sections.get(node);
  if (!current || (!current.ok && current.status === 204)) return null;
  const heading = pageText(props.title, visit.locale);
  // Only an exact Work list can supply classification shortcuts, including on a mixed Books page.
  const admitted = supportsBookFilters(props) && current.ok && nativeTypeListPage(current.read, current.body, props);
  return (
    <div
      data-book-section={node}
      tabIndex={-1}
      role="group"
      aria-label={heading.text}
      className="min-w-0 scroll-mt-24 space-y-4"
    >
      {admitted && <BookFilters context={context} node={node} title={heading.text} />}
      <TypeListContext.Provider
        value={{
          ...parent,
          editionRows: props.paged === true && props.types.length === 1 && props.types[0] === 'bf:Instance',
          memberHref: (subject) => workHref(context, node, subject.id),
          listHref: (id, cursor) => (cursor ? zoneVisitHref({ ...visit, cursor, focus: id }) : parent.listHref?.(id)),
        }}
      >
        <TypeList {...props} />
      </TypeListContext.Provider>
      {admitted && !visit.selection?.filters?.length && <ZoneBookInterests context={context} node={node} />}
    </div>
  );
}

function ListTabs(props: Record<string, unknown>) {
  const context = useContext(Books);
  const overview = useContext(OverviewContext);
  const group = String(props.id);
  const children = context?.nodes.get(group)?.props.children;
  if (!context || !Array.isArray(children)) return null;
  const { visit } = context;
  const title = pageText(props.title, visit.locale);
  const lists = children.filter(isListTab);
  const active = lists.find((child) => child.props.id === props.active);
  if (!active) return null;
  const slot = overview?.sections.get(active.props.id);
  if (!slot || (!slot.ok && slot.status === 204)) return null;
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
      <nav aria-label={title.text} className="flex min-w-0 flex-wrap items-baseline gap-x-5">
        {lists.map(({ props: { id, title } }) => {
          const label = pageText(title, visit.locale);
          if (!label.text.trim()) return null;
          return (
            <a
              key={id}
              lang={label.lang}
              href={listTabHref(visit, group, active.props.id, id)}
              aria-current={id === active.props.id ? 'page' : undefined}
              className="inline-flex ui-control min-w-0 max-w-full items-center rounded-sm text-sm font-medium wrap-anywhere text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-[current=page]:font-semibold aria-[current=page]:text-foreground aria-[current=page]:no-underline"
            >
              {label.text}
            </a>
          );
        })}
      </nav>
      {active.type === 'BookFeed' ? <BookFeed {...active.props} /> : <BookList {...active.props} inTabs />}
    </section>
  );
}

function admittedWork(row: Record<string, unknown>) {
  const { workId, summary } = row;
  if (typeof workId !== 'string' || !isZoneSubjectId(workId) || !nativeSummary(summary, workId, 'schema:Book')) return;
  if (!summary.label || typeof summary.label === 'string' || !summary.label.value.trim()) return;
  return { workId, summary, title: summary.label.value, lang: summary.label.language };
}

function bookReadFailure(node: string, visit: ZoneVisit, failure: NativePageFailure) {
  if (failure.status === 204) return null;
  return (
    <div data-book-section={node} tabIndex={-1} className="min-w-0 scroll-mt-24">
      <PageReadState failure={failure} locale={visit.locale} href={zoneVisitHref(visit)} />
    </div>
  );
}

function BookEditorial(props: Record<string, unknown>) {
  const context = useContext(Books);
  const value = useContext(OverviewContext);
  const node = String(props.id);
  const slot = value?.sections.get(node);
  if (!context || !value || !slot) return null;
  const { visit } = context;
  if (!slot.ok) return bookReadFailure(node, visit, slot);
  const { entries } = slot.body;
  if (slot.read.kind !== 'bookEditorial' || slot.read.section !== props.section || !Array.isArray(entries))
    return bookReadFailure(node, visit, {});
  const declared = slot.read.entries;
  if (entries.length > slot.read.limit) return bookReadFailure(node, visit, {});
  const cards = entries.map((row) => {
    if (!isRecord(row)) return null;
    const entry = declared.find((item) => item.id === row.id);
    if (
      !entry ||
      entry.workId !== row.workId ||
      entry.collectionId !== row.collectionId ||
      entry.chapterId !== row.chapterId ||
      entry.catalogueId !== row.catalogueId
    )
      return null;
    const note = pageText(row.note, visit.locale);
    const work = admittedWork(row);
    const collection = row.collection;
    const collectionId = entry.collectionId;
    const collectionHref =
      collectionId &&
      isZoneSubjectId(collectionId) &&
      isRecord(collection) &&
      collection.id === collectionId &&
      typeof collection.title === 'string' &&
      collection.title.trim()
        ? `/${visit.locale}/collections/${encodeURIComponent(collectionId)}`
        : undefined;
    if ((entry.workId && !work) || (collectionId && !collectionHref)) return null;
    if (entry.chapterId) {
      if (!work || row.occurrenceId !== entry.chapterId) return null;
      const reader = bookChapterReader(row, visit.locale as Locale);
      if (!reader) return null;
      return (
        <li key={entry.id} data-book-row={entry.id} className="min-w-0">
          <BookChapterTarget
            reader={reader}
            workTitle={work.title}
            workHref={workHref(context, node, work.workId, entry.id)}
          >
            <p lang={note.lang} className="text-sm leading-relaxed">
              {note.text}
            </p>
          </BookChapterTarget>
        </li>
      );
    }
    const cover = work && (
      <CoverCard
        href={workHref(context, node, work.workId, entry.id)}
        title={work.title}
        titleLang={work.lang}
        cover={{
          subject: coverSubject(work.workId, work.title, work.summary),
          cover: coverOf(work.summary),
          src: coverSrc,
          suitability: value.reader.suitability,
          labels: value.labels.cover,
        }}
      />
    );
    const collectionLink = collectionHref && collectionId && isRecord(collection) && (
      <a className="font-semibold underline underline-offset-4" href={collectionHref} data-book-target={collectionHref}>
        {String(collection.title)}
      </a>
    );
    if (props.section === 'featured') {
      if (!cover) return null;
      return (
        <div
          key={entry.id}
          data-book-row={entry.id}
          className="flex min-w-0 flex-wrap items-center gap-5 rounded-xl bg-muted/40 p-4 wrap-anywhere sm:gap-8 sm:p-6"
        >
          <div className="mx-auto min-w-0 flex-1 basis-28 max-w-44">{cover}</div>
          <div className="min-w-0 flex-[3_1_16rem] space-y-4">
            <p lang={note.lang} className="max-w-prose text-base leading-relaxed sm:text-lg">
              {note.text}
            </p>
            {collectionLink}
          </div>
        </div>
      );
    }
    return (
      <li key={entry.id} data-book-row={entry.id} className="min-w-0 space-y-3 wrap-anywhere">
        {cover && <div className="mx-auto max-w-44">{cover}</div>}
        {collectionHref && collectionId && isRecord(collection) && (
          <>
            {collectionLink}
            {!work && typeof collection.description === 'string' && <p className="text-sm">{collection.description}</p>}
            {!work && Array.isArray(collection.occurrences) && (
              <ol className="space-y-2">
                {collection.occurrences.map((occurrence) => {
                  if (!isRecord(occurrence) || typeof occurrence.occurrenceId !== 'string') return null;
                  const item = admittedWork(occurrence);
                  const rowId = bookCollectionRow(entry.id, collectionId, occurrence.occurrenceId);
                  if (!item || !rowId) return null;
                  return (
                    <li key={rowId} data-book-row={rowId}>
                      <a
                        className="font-medium underline underline-offset-4"
                        lang={item.lang}
                        href={workHref(context, node, item.workId, rowId)}
                      >
                        {item.title}
                      </a>
                      {typeof occurrence.note === 'string' && (
                        <p className="text-sm text-muted-foreground">{occurrence.note}</p>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </>
        )}
        <p lang={note.lang} className="text-sm leading-relaxed">
          {note.text}
        </p>
      </li>
    );
  });
  const visible = cards.filter((card) => card !== null);
  if (!visible.length) return null;
  const locale = isLocale(visit.locale) ? visit.locale : 'en';
  const label = bookEditorialNames[locale][slot.read.section];
  if (slot.read.section === 'featured') {
    return (
      <FeaturedCarousel
        markers={{ 'data-book-section': node, 'data-book-editorial': 'featured' }}
        locale={locale}
        label={label}
        previous={m.bd_feature_previous({}, { locale })}
        next={m.bd_feature_next({}, { locale })}
        cards={visible}
      />
    );
  }
  return (
    <ol
      tabIndex={-1}
      data-book-section={node}
      data-book-editorial={props.section}
      aria-label={label}
      className={cn(
        'grid min-w-0 scroll-mt-24 gap-5',
        props.section === 'themed'
          ? 'sm:grid-cols-2'
          : props.section === 'daily'
            ? 'max-w-sm'
            : 'grid-cols-2 md:grid-cols-3 lg:grid-cols-5',
      )}
    >
      {visible}
    </ol>
  );
}

function serialOpening(row: Record<string, unknown>, workId: string, locale: Locale) {
  const chapter = row.startChapter;
  if (
    !isRecord(chapter) ||
    chapter.workId !== workId ||
    chapter.editionId !== null ||
    chapter.chapterRole !== 'main' ||
    chapter.releasedAt !== row.startedAt
  )
    return;
  return bookChapterReader(chapter, locale);
}

function BookFeedScope({ context, node, read }: { context: BookContext; node: string; read: BookFeedRead }) {
  const overview = useContext(OverviewContext);
  const { page, visit, nodes } = context;
  const selected = visit.selection?.filters?.filter((term) => term.node === read.source);
  if (!selected?.length) return null;
  const source = nodes.get(read.source);
  const slot = overview?.sections.get(read.source);
  if (
    source?.type !== 'TypeList' ||
    !slot?.ok ||
    slot.read.kind !== 'search' ||
    !nativeTypeListPage(slot.read, slot.body, source.props)
  )
    return null;

  // Resolve the independent list under the same rules as the feed. A saved visit alone cannot prove a refinement.
  let filter;
  try {
    filter = bookFeedFilter(page.document, read);
  } catch {
    return null;
  }
  if (!appliesBookFilters(filter, selected) || JSON.stringify(filter) !== JSON.stringify(slot.read.body.filter))
    return null;

  const locale = visit.locale as Locale;
  const title = pageText(source.props.title, locale).text;
  if (!title.trim()) return null;
  const link = cn(
    buttonVariants({ variant: 'link', size: 'sm' }),
    'ui-control-sm min-w-0 justify-start px-0 text-start',
  );
  return (
    <div className="flex min-w-0 flex-wrap items-baseline gap-x-4">
      <a
        id={'book-scope-' + node}
        href={'#book-filters-' + read.source}
        className={cn(link, 'underline underline-offset-4')}
      >
        {m.bd_scope_applied({ title }, { locale })}
      </a>
      <a
        href={bookFilterHref(visit, read.source, undefined, node)}
        aria-describedby={'book-scope-' + node}
        className={link}
      >
        {m.collection_filter_clear({}, { locale })}
      </a>
    </div>
  );
}

function BookFeed(props: Record<string, unknown>) {
  const context = useContext(Books);
  const value = useContext(OverviewContext);
  const node = String(props.id);
  const slot = value?.sections.get(node);
  if (!value || !context || !slot || (!slot.ok && slot.status === 204)) return null;
  const { visit } = context;
  const locale = visit.locale as Locale;
  const title = pageText(props.title, locale);
  if (!slot.ok) return bookReadFailure(node, visit, slot);
  const { entries } = slot.body;
  const { read } = slot;
  if (
    read.kind !== 'bookFeed' ||
    read.order !== props.order ||
    read.source !== props.source ||
    read.limit !== props.limit ||
    !Number.isInteger(read.limit) ||
    read.limit < 1 ||
    read.limit > 12 ||
    !Array.isArray(entries) ||
    entries.length > read.limit
  )
    return bookReadFailure(node, visit, {});
  const caption = bookFeedCaption(read.order, locale);
  const rows = entries
    .map((row) => {
      if (!isRecord(row)) return null;
      const evidence = caption(row);
      if (!evidence) return null;
      if (read.order === 'recentReviews') {
        const { workId, workTitle, threadId, author, excerpt } = row;
        if (
          typeof workId !== 'string' ||
          !isZoneSubjectId(workId) ||
          typeof workTitle !== 'string' ||
          !workTitle.trim() ||
          typeof threadId !== 'string' ||
          !isZoneSubjectId(threadId) ||
          typeof author !== 'string' ||
          typeof excerpt !== 'string' ||
          !excerpt.trim()
        )
          return null;
        return (
          <li key={threadId} data-book-row={threadId} className="min-w-0">
            <BookReviewTarget
              locale={locale}
              workId={workId}
              workTitle={workTitle}
              workHref={workHref(context, node, workId, threadId)}
              author={author}
              excerpt={excerpt}
              threadId={threadId}
            >
              {evidence}
            </BookReviewTarget>
          </li>
        );
      }
      const work = admittedWork({ workId: row.id, summary: row.summary });
      if (!work) return null;
      if (read.order === 'latestChapters' || read.order === 'updated') {
        const reader = bookChapterReader(row.chapter, locale);
        if (!reader || reader.workId !== work.workId) return null;
        const { occurrenceId } = reader.selection;
        return (
          <li key={occurrenceId} data-book-row={occurrenceId} className="min-w-0">
            <BookChapterTarget
              reader={reader}
              workTitle={work.title}
              workHref={workHref(context, node, work.workId, occurrenceId)}
            >
              {evidence}
            </BookChapterTarget>
          </li>
        );
      }
      const opening = read.order === 'newSerials' ? serialOpening(row, work.workId, locale) : undefined;
      if (read.order === 'newSerials' && !opening) return null;
      return (
        <li key={work.workId} data-book-row={opening?.selection.occurrenceId} className="min-w-0">
          <CoverCard
            secondary={
              <>
                {evidence}
                {opening && <BookChapterTarget onCover reader={opening} workTitle={work.title} />}
              </>
            }
            href={workHref(context, node, work.workId, opening?.selection.occurrenceId)}
            title={work.title}
            titleLang={work.lang}
            cover={{
              subject: coverSubject(work.workId, work.title, work.summary),
              cover: coverOf(work.summary),
              src: coverSrc,
              suitability: value.reader.suitability,
              labels: value.labels.cover,
            }}
          />
        </li>
      );
    })
    .filter(Boolean);
  return (
    <section
      data-book-section={node}
      tabIndex={-1}
      aria-labelledby={node + '-title'}
      className="min-w-0 scroll-mt-24 space-y-4"
    >
      <SectionHeading id={node + '-title'} lang={title.lang}>
        {title.text}
      </SectionHeading>
      {rows.length === entries.length && <BookFeedScope context={context} node={node} read={read} />}
      {rows.length !== entries.length ? (
        <PageReadState failure={{}} locale={locale} href={zoneVisitHref(visit)} />
      ) : rows.length ? (
        <ol
          className={cn(
            'grid min-w-0 gap-4 wrap-anywhere',
            ['recentReviews', 'latestChapters', 'updated'].includes(read.order)
              ? 'md:grid-cols-2'
              : 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-6',
          )}
        >
          {rows}
        </ol>
      ) : (
        <p>{m.public_read_empty({}, { locale })}</p>
      )}
    </section>
  );
}

export const bookPageComponents = { Section: BookSection, ListTabs, BookEditorial, BookFeed, TypeList: BookList };
