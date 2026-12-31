import { useLayoutEffect, useMemo, useRef, useState, type MouseEventHandler } from 'react';
import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { useIsMobile } from '@rezics/ui/hooks/use-mobile';
import {
  ArrowLeft,
  Ellipsis,
  BookOpen,
  Files,
  LayoutDashboard,
  ListTree,
  NotebookTabs,
  Plus,
  SquarePen,
} from 'lucide-react';
import { shellNavigationLinkClass } from '@rezics/ui/platform-bar';
import { Input } from '@rezics/ui/shadcn/input';
import { SidebarMenu, SidebarMenuItem } from '@rezics/ui/shadcn/sidebar';
import { m } from '../paraglide/messages.js';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { ShellContextNavigation } from '../shell/contextual-navigation';
import { productName } from '../shell/product-navigation';
import { ShellPathLink } from '../shell/path-link';
import { manuscriptBookLink, manuscriptPlacementLink } from './book-toc';
import { hostedOutlineWindowNative } from './hosted-actions';
import type { HostedOwnerViewer } from './hosted-contract';
import type { ManuscriptPlacement } from './manuscript-editor-visit';
import { authorCopy } from './narrata-author-copy';
import type { chapterDestinations } from './narrata-choice';
import { choiceCopy } from './narrata-choice-copy';
import { createDraftSource, type DraftChapter } from './narrata-draft';
import { PageActions, useTitlePages } from './title-pages';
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

type ChapterLinks = {
  viewer: HostedOwnerViewer;
  current: () => boolean;
  destinations: ReturnType<typeof chapterDestinations> | undefined;
  onNumber: (number: number) => void;
};

export function ManuscriptNavigation({
  revision,
  placement,
  directDocument,
  viewer,
  current,
  destinations,
  onNumber,
  ...book
}: BookAddress &
  ChapterLinks & {
    revision: string | null;
    placement: ManuscriptPlacement | undefined;
    directDocument?: boolean;
  }) {
  const { bookHref, locale } = book;
  const copy = manuscriptCopy[locale];
  const phone = useIsMobile();
  const destinationsMenu = (
    <>
      <ManuscriptBookHome {...book} />
      <nav className="grid min-w-0 gap-0.5" aria-label={copy.manuscript}>
        <OverviewLink bookHref={bookHref} locale={locale} className={shellNavigationLinkClass} />
        <ShellPathLink className={shellNavigationLinkClass} {...manuscriptBookLink(bookHref)}>
          <ListTree aria-hidden className="size-4 shrink-0" />
          {m.studio_book_outline_heading({}, { locale })}
        </ShellPathLink>
        {(placement || directDocument) && (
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
    </>
  );
  return (
    <ShellContextNavigation workspace label={productName('studio', locale)}>
      {revision && placement && !phone ? (
        <div className="studio-contents-heading flex min-w-0 items-center justify-between gap-2 ps-2 pe-1">
          <h2 className="font-semibold">{m.studio_book_outline_heading({}, { locale })}</h2>
          <Menu
            title={copy.manuscript}
            closeOnNavigation
            navigationScope={placement}
            trigger={
              <Button type="button" variant="ghost" size="icon" aria-label={copy.manuscript} title={copy.manuscript}>
                <Ellipsis />
              </Button>
            }
            content={<div className="w-60 max-w-full">{destinationsMenu}</div>}
          />
        </div>
      ) : (
        destinationsMenu
      )}
      {revision && placement && (
        <ChapterNavigation
          key={revision}
          {...book}
          revision={revision}
          placement={placement}
          viewer={viewer}
          current={current}
          destinations={destinations}
          onNumber={onNumber}
        />
      )}
    </ShellContextNavigation>
  );
}

export function useRevealChapter(
  selection: string | undefined,
  structure: BookStructure | DraftChapter[] | null | undefined,
) {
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

/** The rail can page independently while the author keeps editing the exact placement. */
function ChapterNavigation({
  catalogueId,
  revision,
  placement,
  current,
  viewer,
  onNumber,
  destinations,
  bookHref,
  locale,
}: BookAddress & ChapterLinks & { revision: string; placement: ManuscriptPlacement }) {
  const source = useMemo(
    () =>
      createDraftSource(
        {
          outline: { catalogueId, revision, native: hostedOutlineWindowNative },
          viewer,
          current,
          locale,
        },
        (items) => destinations?.observe(revision, items),
      ),
    [catalogueId, revision, viewer, current, locale, destinations],
  );
  const pages = useTitlePages(source.page, true, source.observe);
  const contents = useRevealChapter(placement.occurrenceId, pages.items);
  const [filter, setFilter] = useState('');
  const query = filter.trim().normalize().toLocaleLowerCase(locale);
  const match = ({ number, path, title }: DraftChapter) =>
    String(number) === query || (path + ' ' + title).normalize().toLocaleLowerCase(locale).includes(query);
  const matches = query ? pages.items.filter(match) : pages.items;
  const selected = pages.items.find((row) => row.occurrenceId === placement.occurrenceId);
  const currentMatches = placement.title.normalize().toLocaleLowerCase(locale).includes(query);
  const trigger = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    const rail = contents.current;
    if (!rail) return;
    if (pages.pending) {
      trigger.current = rail.querySelector<HTMLButtonElement>('button:focus');
      return;
    }
    // Retain the action across search steps. Hand off only when it disappears and focus was lost.
    const origin = trigger.current;
    trigger.current = null;
    const doc = rail.ownerDocument;
    if (origin && !origin.isConnected && doc.activeElement === doc.body) {
      const result = rail.querySelector<HTMLElement>('.studio-navigation-row') ?? rail.querySelector('input');
      result?.focus();
    }
  }, [contents, pages.pending]);
  useLayoutEffect(() => {
    if (selected) onNumber(selected.number);
  }, [selected, onNumber]);
  const label = m.studio_book_outline_label({}, { locale });
  return (
    <section ref={contents} className="studio-navigation mt-3 grid min-w-0 gap-2 border-t pt-3" aria-label={label}>
      {(pages.more || pages.cursor || pages.items.length > 12 || filter) && (
        <Input
          type="search"
          value={filter}
          aria-label={m.book_chapter_search_open({}, { locale })}
          placeholder={m.book_chapter_search_open({}, { locale })}
          maxLength={512}
          onChange={(event) => {
            pages.cancelSearch();
            setFilter(event.target.value);
          }}
        />
      )}
      {!matches.length && !currentMatches && !pages.pending && !pages.error && (
        <p role="status" className="studio-help px-3">
          {choiceCopy[locale].noResults}
        </p>
      )}
      {(!selected || !matches.includes(selected)) && (
        <p aria-current="page" className="px-3 text-sm font-medium wrap-anywhere">
          {authorCopy[locale].thisChapter} · <bdi>{placement.title}</bdi>
        </p>
      )}
      <SidebarMenu className="studio-navigation-branch">
        {matches.map(({ occurrenceId, title, number, path, target }, index) => {
          const selected = occurrenceId === placement.occurrenceId;
          const editable =
            'documentId' in target && target.catalogueId === catalogueId && target.documentId !== catalogueId;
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
              {path && (!index || path !== matches[index - 1]?.path) && (
                <p className="px-3 pt-2 text-xs font-semibold wrap-anywhere text-muted-foreground">{path}</p>
              )}
              <div className="studio-navigation-entry" data-current={selected || undefined}>
                {selected || !editable ? (
                  <span
                    tabIndex={-1}
                    className={editable ? className : className + ' text-muted-foreground'}
                    aria-current={selected ? 'page' : undefined}
                  >
                    {content}
                  </span>
                ) : (
                  <ShellPathLink className={className} {...manuscriptPlacementLink(bookHref, occurrenceId, revision)}>
                    {content}
                  </ShellPathLink>
                )}
              </div>
            </SidebarMenuItem>
          );
        })}
      </SidebarMenu>
      <PageActions
        locale={locale}
        pages={pages}
        more={query ? authorCopy[locale].search : label}
        error={choiceCopy[locale].failed}
        {...(query ? { match } : {})}
      />
    </section>
  );
}
