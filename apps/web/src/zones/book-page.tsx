import { MAX_BOOK_FILTERS, platformRegistry, walkStructuralContent, type CompositionNode } from '@rezics/composition';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { CoverCard } from '@rezics/ui/cover-card';
import { cn } from '@rezics/ui/utils';
import { coverSrc } from '../media/cover-src';
import { coverOf, coverSubject } from '../media/summary';
import { nativeSummary, nativeTypeListPage } from '../features/pages/type-list-page-admission';
import { layoutComponents, PageSectionLinkContext } from '../features/pages/layout';
import { PageReadState } from '../features/pages/page-read-state';
import { isRecord, pageText } from '../features/pages/shared';
import { TypeList, TypeListContext } from '../features/pages/type-list';
import { OverviewContext } from '../features/pages/overview';
import { SectionHeading } from '../library/section-heading';
import { m } from '../paraglide/messages.js';
import {
  bookChapterReader,
  BookChapterTarget,
  BookReviewTarget,
  chapterSource,
  type BookChapterDestination,
} from './book-targets';
import { isLocale, type Locale } from '../paraglide/runtime.js';
import { Check, X } from 'lucide-react';
import { bookFeedCaption } from './book-feed-caption';
import { rememberBookOrigin, takeBookOrigin, type BookOrigin } from './book-origin';
import { isZoneSubjectId } from './destinations';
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
  // A classification read with no eligible terms is still a scoped Books page.
  let enabled = page.classifications !== undefined || !!visit.selection || !!visit.focus;
  for (const node of walkStructuralContent(platformRegistry, page.document.content)) {
    nodes.set(node.props.id, node);
    if (
      node.type === 'BookTabs' ||
      node.type === 'BookEditorial' ||
      node.type === 'BookFeed' ||
      (node.type === 'TypeList' && Array.isArray(node.props.types) && node.props.types.includes('bf:Instance'))
    )
      enabled = true;
  }
  return enabled ? { visit, page, nodes } : undefined;
}

function workHref({ visit, page }: BookContext, node: string, id: string, row?: string) {
  const href = zoneMemberHref(visit, { id });
  if (visit.target.kind !== 'route') return href;
  const route = visit.target.route;
  if (!page.zone.navigation.some((entry) => entry.route === route)) return href;
  const via = zoneVisitHref({ ...visit, focus: [node, id, row].filter(Boolean).join('.') });
  return href + '?' + new URLSearchParams({ via });
}

/** Resolve focus only against mounted links from this read. A URL never supplies a title or grants a link. */
export function restoreBookFocus(root: HTMLElement, visit: ZoneVisit, origin?: BookOrigin): boolean {
  if (!origin && !visit.focus) return false;
  const [node, subject, row] = visit.focus?.split('.') ?? [];
  const section = [...root.querySelectorAll<HTMLElement>('[data-book-section]')].find(
    (element) => element.dataset.bookSection === (origin?.section ?? node),
  );
  const link =
    section &&
    [...section.querySelectorAll<HTMLAnchorElement>('a[href]')].find((element) => {
      if (element.tabIndex < 0) return false;
      const candidate = element.closest<HTMLElement>('[data-book-row]')?.dataset.bookRow ?? null;
      if (origin) return candidate === origin.row && (element.dataset.bookTarget ?? element.pathname) === origin.target;
      return !!subject && (!row || candidate === row) && element.pathname === zoneMemberHref(visit, { id: subject });
    });
  const target = link ?? section ?? root;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  return !section || (Boolean(origin || subject) && !link);
}

export function BookPage({ context, children }: { context: BookContext; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const restored = useRef<{ page: ReceivedZonePage; focus: string | undefined } | null>(null);
  const [missing, setMissing] = useState(false);
  const { visit, page } = context;
  const [withdrawn, setWithdrawn] = useState(false);
  useLayoutEffect(() => {
    setWithdrawn(false);
    const transition = (event: PageTransitionEvent) => {
      if (!event.isTrusted || !event.persisted) return;
      // Drop links, excerpts and open sample portals before freezing, even if reload later stalls.
      flushSync(() => setWithdrawn(true));
      if (event.type === 'pageshow') window.location.reload();
    };
    window.addEventListener('pagehide', transition);
    window.addEventListener('pageshow', transition);
    return () => {
      window.removeEventListener('pagehide', transition);
      window.removeEventListener('pageshow', transition);
    };
  }, [page]);
  useEffect(() => {
    const current = root.current;
    if (!current || (restored.current?.page === page && restored.current.focus === visit.focus)) return;
    restored.current = { page, focus: visit.focus };
    setMissing(restoreBookFocus(current, visit, takeBookOrigin(current)));
  }, [page, visit.focus, withdrawn]);
  if (withdrawn) return <PageReadState failure={{ status: 202 }} locale={visit.locale} href={zoneVisitHref(visit)} />;
  return (
    <Books.Provider value={context}>
      <div
        ref={root}
        tabIndex={-1}
        className="min-w-0 scroll-mt-24"
        onClick={(event) => rememberBookOrigin(event, { visit })}
      >
        <p className="sr-only" role="status">
          {missing ? m.subject_relation_changed({}, { locale: isLocale(visit.locale) ? visit.locale : 'en' }) : null}
        </p>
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
    'h-auto min-h-11 min-w-0 max-w-full whitespace-normal wrap-anywhere text-start',
    active && 'font-semibold text-primary',
  );
}

function BookFilters({ context, node }: { context: BookContext; node: string }) {
  const { visit, page } = context;
  const selected = visit.selection?.filters?.filter((term) => term.node === node) ?? [];
  const locale: Locale = isLocale(visit.locale) ? visit.locale : 'en';
  const options = { locale };
  const terms = page.classifications?.filter((term) => term.node === node) ?? [];
  if (!terms.length && !selected.length) return null;
  return (
    <div data-zone-filters className="@container min-w-0 border-y border-border py-2">
      {(['schema:keywords', 'schema:genre'] as const).map((property) => {
        const group = terms.filter((term) => term.property === property);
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
                if (!active && visit.selection?.filters?.length === MAX_BOOK_FILTERS)
                  return (
                    <span
                      key={term.scheme + term.concept}
                      aria-disabled="true"
                      className={cn(choiceClass(false), 'opacity-60')}
                    >
                      {term.label}
                    </span>
                  );
                return (
                  <a
                    key={term.scheme + term.concept}
                    href={bookFilterHref(visit, node, term)}
                    aria-current={active ? 'true' : undefined}
                    className={choiceClass(active)}
                  >
                    {active && <Check className="size-4 shrink-0" aria-hidden="true" />}
                    {term.label}
                  </a>
                );
              })}
            </div>
          </div>
        );
      })}
      {selected.length > 0 && (
        <a
          className={buttonVariants({ variant: 'link', className: 'min-h-11 whitespace-normal wrap-anywhere' })}
          href={bookFilterHref(visit, node)}
        >
          {m.collection_filter_clear({}, options)}
        </a>
      )}
    </div>
  );
}

/** A filtered preview can only promise more of the same list. The destination reads its own first page. */
function BookSection(props: Record<string, unknown>) {
  const context = useContext(Books);
  const overview = useContext(OverviewContext);
  const resolve = useContext(PageSectionLinkContext);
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
  if (!filters?.length) return content;
  const slot = overview?.sections.get(node);
  const hint = slot?.ok && nativeTypeListPage(slot.read, slot.body, child.props) ? slot.body.bookContinuation : null;
  const href =
    resolve(route) && isRecord(hint) && hint.section === section && hint.node === node && hint.route === route
      ? zoneVisitHref({
          locale: visit.locale,
          zoneId: visit.zoneId,
          target: { kind: 'route', route },
          selection: { filters },
          focus: node,
        })
      : undefined;
  return (
    <PageSectionLinkContext.Provider value={(target) => (target === route ? href : resolve(target))}>
      {content}
    </PageSectionLinkContext.Provider>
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
      {current.ok && nativeTypeListPage(current.read, current.body, props) && (
        <BookFilters context={context} node={node} />
      )}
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
  const lists = children.filter(
    (child): child is CompositionNode => child.type === 'TypeList' || child.type === 'BookFeed',
  );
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
      <nav aria-label={title.text} className="flex min-w-0 flex-wrap items-baseline gap-x-5">
        {lists.map(({ props: { id, title } }) => {
          const label = pageText(title, visit.locale);
          return (
            <a
              key={id}
              lang={label.lang}
              href={bookTabHref(visit, group, active.props.id, id)}
              aria-current={id === active.props.id ? 'page' : undefined}
              className="inline-flex min-h-11 min-w-0 max-w-full items-center rounded-sm text-sm font-medium wrap-anywhere text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-[current=page]:font-semibold aria-[current=page]:text-foreground aria-[current=page]:no-underline"
            >
              {label.text}
            </a>
          );
        })}
      </nav>
      {active.type === 'BookFeed' ? <BookFeed {...active.props} /> : <BookList {...active.props} />}
    </section>
  );
}

function admittedWork(row: Record<string, unknown>) {
  const { workId, summary } = row;
  if (typeof workId !== 'string' || !isZoneSubjectId(workId) || !nativeSummary(summary, workId, 'schema:Book')) return;
  if (!summary.label || typeof summary.label === 'string' || !summary.label.value.trim()) return;
  return { workId, summary, title: summary.label.value, lang: summary.label.language };
}

function BookEditorial(props: Record<string, unknown>) {
  const context = useContext(Books);
  const value = useContext(OverviewContext);
  const node = String(props.id);
  const slot = value?.sections.get(node);
  if (!context || !value || !slot) return null;
  const { visit } = context;
  if (!slot.ok) return <PageReadState failure={slot} locale={visit.locale} href={zoneVisitHref(visit)} />;
  const { entries } = slot.body;
  if (slot.read.kind !== 'bookEditorial' || !Array.isArray(entries)) return null;
  const declared = slot.read.entries;
  if (entries.length > slot.read.limit) return null;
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
    const hasList =
      isRecord(collection) &&
      collection.id === entry.collectionId &&
      typeof collection.title === 'string' &&
      collection.title.trim();
    if ((entry.workId && !work) || (entry.collectionId && !hasList)) return null;
    if (entry.chapterId) {
      const target = chapterDestination(row);
      if (!work || !target || target.workId !== work.workId) return null;
      if (target.occurrenceId !== entry.chapterId || target.catalogueId !== entry.catalogueId) return null;
      return (
        <li key={entry.id} data-book-row={entry.id} className="min-w-0">
          <BookChapterTarget
            locale={visit.locale as Locale}
            target={target}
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
    return (
      <li key={entry.id} data-book-row={entry.id} className="min-w-0 space-y-3 wrap-anywhere">
        {work && (
          <div className="mx-auto max-w-44">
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
          </div>
        )}
        {hasList && entry.collectionId && isRecord(collection) && (
          <>
            <a
              className="font-semibold underline underline-offset-4"
              href={`/${visit.locale}/collections/${encodeURIComponent(entry.collectionId)}`}
            >
              {String(collection.title)}
            </a>
            {!work && typeof collection.description === 'string' && <p className="text-sm">{collection.description}</p>}
            {!work && Array.isArray(collection.occurrences) && (
              <ol className="space-y-2">
                {collection.occurrences.map((occurrence) => {
                  if (!isRecord(occurrence) || typeof occurrence.occurrenceId !== 'string') return null;
                  const item = admittedWork(occurrence);
                  if (!item) return null;
                  return (
                    <li key={occurrence.occurrenceId} data-book-row={occurrence.occurrenceId}>
                      <a
                        className="font-medium underline underline-offset-4"
                        lang={item.lang}
                        href={workHref(context, node, item.workId, occurrence.occurrenceId)}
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
  if (!cards.some(Boolean)) return null;
  return (
    <ol
      tabIndex={-1}
      data-book-section={node}
      data-book-editorial={props.section}
      className={cn(
        'grid min-w-0 scroll-mt-24 gap-5',
        props.section === 'themed'
          ? 'sm:grid-cols-2'
          : props.section === 'daily'
            ? 'max-w-sm'
            : 'grid-cols-2 md:grid-cols-3 lg:grid-cols-5',
      )}
    >
      {cards}
    </ol>
  );
}

function chapterDestination(input: unknown): BookChapterDestination | undefined {
  if (!isRecord(input)) return;
  const source = chapterSource(input);
  if (!source) return;
  const {
    workId,
    title,
    catalogueId,
    editionId,
    releaseRevisionId,
    occurrenceId,
    language,
    targetRevisionId,
    targetSha256,
  } = input;
  if (
    typeof workId !== 'string' ||
    typeof title !== 'string' ||
    !title.trim() ||
    typeof catalogueId !== 'string' ||
    (editionId != null && typeof editionId !== 'string') ||
    typeof releaseRevisionId !== 'string' ||
    typeof occurrenceId !== 'string' ||
    (language !== null && typeof language !== 'string') ||
    typeof targetRevisionId !== 'string' ||
    typeof targetSha256 !== 'string'
  )
    return;
  return {
    workId,
    title,
    catalogueId,
    ...(editionId !== undefined ? { editionId } : {}),
    releaseRevisionId,
    occurrenceId,
    language,
    ...source,
    targetRevisionId,
    targetSha256,
  };
}

function postedAt(value: unknown, locale: string) {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return null;
  return (
    <time dateTime={value} className="text-sm text-muted-foreground">
      {new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value))}
    </time>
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
  const target = chapterDestination(chapter);
  const reader = target && bookChapterReader(target, locale);
  if (!target || !reader) return;
  return {
    occurrence: target.occurrenceId,
    link: (
      <a
        href={reader.href}
        data-book-target={reader.targetKey}
        className="mt-1 min-h-11 flex-col justify-center gap-0.5 rounded-sm text-primary underline-offset-4 hover:underline"
      >
        <span className="text-xs font-medium">{m.book_reader_open_chapter({}, { locale })}</span>
        <bdi className="line-clamp-2 max-w-full">{target.title}</bdi>
      </a>
    ),
  };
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
  if (!slot.ok) return <PageReadState failure={slot} locale={locale} href={zoneVisitHref(visit)} />;
  const { entries } = slot.body;
  const { read } = slot;
  if (read.kind !== 'bookFeed' || read.order !== props.order || !Array.isArray(entries) || entries.length > read.limit)
    return <PageReadState failure={{}} locale={locale} href={zoneVisitHref(visit)} />;
  const caption =
    read.order === 'recentReviews' || read.order === 'updated' || read.order === 'latestChapters'
      ? undefined
      : bookFeedCaption(read.order, locale);
  const rows = entries
    .map((row) => {
      if (!isRecord(row)) return null;
      if (read.order === 'recentReviews') {
        const { workId, workTitle, threadId, author, excerpt, publishedAt } = row;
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
              {postedAt(publishedAt, locale)}
            </BookReviewTarget>
          </li>
        );
      }
      const work = admittedWork({ workId: row.id, summary: row.summary });
      if (!work) return null;
      if (read.order === 'latestChapters' || read.order === 'updated') {
        const target = chapterDestination(row.chapter);
        if (!target || target.workId !== work.workId) return null;
        return (
          <li key={target.occurrenceId} data-book-row={target.occurrenceId} className="min-w-0">
            <BookChapterTarget
              locale={locale}
              workTitle={work.title}
              workHref={workHref(context, node, work.workId, target.occurrenceId)}
              target={target}
            >
              {postedAt(row.publishedAt, locale)}
            </BookChapterTarget>
          </li>
        );
      }
      const evidence = caption?.(row);
      if (!evidence) return null;
      const opening = read.order === 'newSerials' ? serialOpening(row, work.workId, locale) : undefined;
      if (read.order === 'newSerials' && !opening) return null;
      return (
        <li key={work.workId} data-book-row={opening?.occurrence} className="min-w-0">
          <CoverCard
            secondary={
              <>
                {evidence}
                {opening?.link}
              </>
            }
            href={workHref(context, node, work.workId)}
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

export const bookPageComponents = { Section: BookSection, BookTabs, BookEditorial, BookFeed, TypeList: BookList };
