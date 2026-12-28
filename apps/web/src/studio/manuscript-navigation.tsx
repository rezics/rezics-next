import { useLayoutEffect, useMemo, useRef, useState, type MouseEventHandler } from 'react';
import { ArrowLeft, BookOpen, Files, LayoutDashboard, ListTree, NotebookTabs, Plus, SquarePen } from 'lucide-react';
import { shellNavigationLinkClass } from '@rezics/ui/platform-bar';
import { Input } from '@rezics/ui/shadcn/input';
import { SidebarMenu, SidebarMenuItem } from '@rezics/ui/shadcn/sidebar';
import { m } from '../paraglide/messages.js';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import { ShellContextNavigation } from '../shell/contextual-navigation';
import { productName } from '../shell/product-navigation';
import { ShellPathLink } from '../shell/path-link';
import { bookTocRows, chapterNumbers, manuscriptBookLink, manuscriptPlacementLink } from './book-toc';
import type { BookStructure } from './contract';
import { hostedBookAnchor } from './hosted-inventory';
import { manuscriptCopy } from './manuscript-editor-copy';
import { overviewCopy } from './manuscript-overview-copy';
import './studio-navigation.css';

type BookAddress = { bookHref: string; catalogueId: string; title: string; locale: Locale };

/** Only request the read-only list. No chapter, version or release intent travels with the fragment. */
export function OverviewLink({
  bookHref,
  locale,
  className = 'studio-skip inline-flex min-h-11 items-center gap-2 font-medium',
  onClick,
}: Pick<BookAddress, 'bookHref' | 'locale'> & { className?: string; onClick?: MouseEventHandler<HTMLAnchorElement> }) {
  const link = manuscriptBookLink(bookHref + '&points=publish');
  return (
    <ShellPathLink {...link} hash="manuscript" href={link.href + '#manuscript'} className={className} onClick={onClick}>
      <NotebookTabs aria-hidden className="size-4 shrink-0" />
      {overviewCopy(locale).title}
    </ShellPathLink>
  );
}

/** The list cursor and focus anchor belong to the Works visit that opened this book. */
export function ManuscriptBookHome({ bookHref, catalogueId, title, locale }: BookAddress) {
  const { cursor } = manuscriptBookLink(bookHref).search;
  const search = { books: '1', ...(cursor ? { cursor } : {}) };
  const hash = hostedBookAnchor(catalogueId);
  return (
    <div className="min-w-0">
      <ShellPathLink
        className={shellNavigationLinkClass}
        path="/studio"
        search={{}}
        href={localizeHref('/studio', { locale })}
      >
        <LayoutDashboard aria-hidden className="size-4 shrink-0" />
        {m.rw_studio_overview({}, { locale })}
      </ShellPathLink>
      <ShellPathLink
        className={shellNavigationLinkClass}
        path="/studio"
        search={search}
        hash={hash}
        href={localizeHref('/studio?' + new URLSearchParams(search) + '#' + hash, { locale })}
      >
        <ArrowLeft aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
        {m.rw_studio_works({}, { locale })}
      </ShellPathLink>
      <div className="flex min-w-0 items-start gap-2 px-3 py-3">
        <BookOpen aria-hidden className="mt-1 size-4 shrink-0" />
        <bdi className="work-title min-w-0 text-lg wrap-anywhere">{title}</bdi>
      </div>
    </div>
  );
}

export function ManuscriptNavigation({
  structure,
  occurrenceId,
  directDocument,
  ...book
}: BookAddress & {
  structure?: BookStructure | null | undefined;
  occurrenceId?: string | undefined;
  directDocument?: boolean;
}) {
  const { bookHref, locale } = book;
  const copy = manuscriptCopy[locale];
  return (
    <ShellContextNavigation workspace label={productName('studio', locale)}>
      <ManuscriptBookHome {...book} />
      <nav className="grid min-w-0 gap-0.5" aria-label={copy.manuscript}>
        <OverviewLink bookHref={bookHref} locale={locale} className={shellNavigationLinkClass} />
        <ShellPathLink className={shellNavigationLinkClass} {...manuscriptBookLink(bookHref)}>
          <ListTree aria-hidden className="size-4 shrink-0" />
          {m.studio_book_outline_heading({}, { locale })}
        </ShellPathLink>
        {(occurrenceId || directDocument) && (
          <>
            <ShellPathLink className={shellNavigationLinkClass} {...manuscriptBookLink(bookHref + '&chapter=drafts')}>
              <Files aria-hidden className="size-4 shrink-0" />
              {copy.chapters}
            </ShellPathLink>
            <ShellPathLink className={shellNavigationLinkClass} {...manuscriptBookLink(bookHref + '&chapter=new')}>
              <Plus aria-hidden className="size-4 shrink-0" />
              {copy.newChapter}
            </ShellPathLink>
          </>
        )}
        <ShellPathLink className={shellNavigationLinkClass} {...manuscriptBookLink(bookHref + '&points=1')}>
          <SquarePen aria-hidden className="size-4 shrink-0" />
          {m.studio_draft_point_entry({}, { locale })}
        </ShellPathLink>
      </nav>
      {structure && occurrenceId && (
        <ChapterNavigation structure={structure} current={occurrenceId} bookHref={bookHref} locale={locale} />
      )}
    </ShellContextNavigation>
  );
}

export function useRevealChapter(selection: string | undefined, structure: BookStructure | null | undefined) {
  const contents = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    // A reused Post has no unique location. Do not guess which occurrence the author meant.
    const rows = contents.current?.querySelectorAll<HTMLElement>('.studio-navigation-entry[data-current="true"]');
    if (rows?.length !== 1 || !selection) return;
    const row = rows[0]!;
    const frame = window.requestAnimationFrame?.(() => {
      if (!row.isConnected || !row.getClientRects().length) return;
      // Scroll the rail or sheet only, leaving the editor and keyboard focus in place.
      for (let host = row.parentElement; host && host !== document.body; host = host.parentElement) {
        if (host.scrollHeight <= host.clientHeight || !/auto|scroll/.test(getComputedStyle(host).overflowY)) continue;
        const bounds = host.getBoundingClientRect();
        const active = row.getBoundingClientRect();
        if (active.top < bounds.top || active.bottom > bounds.bottom - active.height)
          host.scrollTop += active.top - bounds.top - host.clientHeight / 3;
        break;
      }
    });
    return () => window.cancelAnimationFrame?.(frame);
  }, [selection, structure]);
  return contents;
}

const pageSize = 12;

/** Only a complete admitted outline can supply ordinal positions and chapter links. */
function ChapterNavigation({
  structure,
  current,
  bookHref,
  locale,
}: {
  structure: BookStructure;
  current: string;
  bookHref: string;
  locale: Locale;
}) {
  const contents = useRevealChapter(current, structure);
  const chapters = useMemo(() => {
    const rows = bookTocRows(structure);
    const numbers = chapterNumbers(rows);
    const parts = new Map<string, string>();
    return rows.flatMap(({ placement, ancestors }) => {
      const { occurrenceId, target, title } = placement;
      if (target.kind === 'part') {
        parts.set(occurrenceId, title);
        return [];
      }
      const path = ancestors.map((id) => parts.get(id)).join(' / ');
      const number = numbers.get(occurrenceId)!;
      const editable =
        'documentId' in target.document &&
        target.document.catalogueId === structure.catalogueId &&
        target.document.documentId !== structure.catalogueId;
      return [{ occurrenceId, title, number, path, editable }];
    });
  }, [structure]);
  const initialPage = Math.floor(chapters.findIndex((chapter) => chapter.occurrenceId === current) / pageSize) + 1;
  const [page, setPage] = useState(initialPage);
  const [filter, setFilter] = useState('');
  const query = filter.trim().normalize().toLocaleLowerCase(locale);
  const matches = query
    ? chapters.filter(
        ({ number, path, title }) =>
          String(number) === query || (path + ' ' + title).normalize().toLocaleLowerCase(locale).includes(query),
      )
    : chapters;
  const start = (page - 1) * pageSize;
  const label = m.studio_book_outline_label({}, { locale });
  return (
    <section ref={contents} className="studio-navigation mt-3 grid min-w-0 gap-2 border-t pt-3" aria-label={label}>
      {chapters.length > pageSize && (
        <Input
          type="search"
          value={filter}
          aria-label={m.book_chapter_search_open({}, { locale })}
          placeholder={m.book_chapter_search_open({}, { locale })}
          maxLength={512}
          onChange={(event) => {
            setFilter(event.target.value);
            setPage(event.target.value.trim() ? 1 : initialPage);
          }}
        />
      )}
      <CataloguePageNavigation
        page={page}
        pages={Math.ceil(matches.length / pageSize)}
        labels={{
          navigation: label,
          previous: m.search_window_previous({}, { locale }),
          next: m.search_window_next({}, { locale }),
          page: (page) => m.library_window_number({ page }, { locale }),
        }}
        onPageChange={setPage}
      />
      {!matches.length && (
        <p role="status" className="studio-help px-3">
          {m.search_no_results({}, { locale })}
        </p>
      )}
      <SidebarMenu className="studio-navigation-branch">
        {matches.slice(start, start + pageSize).map(({ occurrenceId, title, number, path, editable }, index) => {
          const selected = occurrenceId === current;
          const className =
            'ui-control-lg studio-navigation-row px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring';
          const content = (
            <>
              <span className="min-w-5 shrink-0 text-muted-foreground tabular-nums">
                {number.toLocaleString(locale)}
              </span>
              <bdi className="min-w-0 wrap-anywhere">{title}</bdi>
            </>
          );
          return (
            <SidebarMenuItem key={occurrenceId}>
              {path && (!index || path !== matches[start + index - 1]?.path) && (
                <p className="px-3 pt-2 text-xs font-semibold wrap-anywhere text-muted-foreground">{path}</p>
              )}
              <div className="studio-navigation-entry" data-current={selected || undefined}>
                {selected || !editable ? (
                  <span
                    className={editable ? className : className + ' text-muted-foreground'}
                    aria-current={selected ? 'page' : undefined}
                  >
                    {content}
                  </span>
                ) : (
                  <ShellPathLink
                    className={className}
                    {...manuscriptPlacementLink(bookHref, occurrenceId, structure.revision)}
                  >
                    {content}
                  </ShellPathLink>
                )}
              </div>
            </SidebarMenuItem>
          );
        })}
      </SidebarMenu>
    </section>
  );
}
