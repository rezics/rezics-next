import { useLayoutEffect, useRef, type MouseEventHandler } from 'react';
import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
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
import { m } from '../paraglide/messages.js';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { ShellContextNavigation } from '../shell/contextual-navigation';
import { productName } from '../shell/product-navigation';
import { ShellPathLink } from '../shell/path-link';
import { manuscriptBookLink } from './book-toc';
import type { HostedOwnerViewer } from './hosted-contract';
import type { ManuscriptPlacement } from './manuscript-editor-visit';
import type { chapterDestinations } from './narrata-choice';
import type { BookStructure } from './contract';
import { hostedBookAnchor } from './hosted-inventory';
import { manuscriptCopy } from './manuscript-editor-copy';
import { overviewCopy } from './manuscript-overview-copy';
import { WritingOutline } from './writing-outline';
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
  onNumber: (number: number | undefined) => void;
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
  if (!revision || !placement)
    return (
      <ShellContextNavigation workspace label={productName('studio', locale)}>
        {destinationsMenu}
      </ShellContextNavigation>
    );
  return (
    <WritingOutline
      key={JSON.stringify([
        viewer.accountId,
        viewer.authnEpoch,
        book.catalogueId,
        revision,
        placement.occurrenceId,
        locale,
      ])}
      bookHref={bookHref}
      catalogueId={book.catalogueId}
      revision={revision}
      occurrenceId={placement.occurrenceId}
      viewer={viewer}
      current={current}
      destinations={destinations}
      onNumber={onNumber}
      locale={locale}
      menu={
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
      }
    />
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
