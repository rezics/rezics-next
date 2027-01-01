import { BookOpen, FileText, LoaderCircle, MessageCircle, X } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { SearchProgress } from '../../search/search-window/progress';
import { rememberCursor, seenCursor, type CursorHistory } from '../../search/visited-pages';
import { m } from '../../paraglide/messages.js';
import type { ChapterRecordResult } from './chapter-record';
import type { BookChapterPage } from './source';

export type ReadingDestinations = {
  bookHref: string | undefined;
  lookupScope: string;
  navigate: (href: string) => void;
  chapter: (page: BookChapterPage, signal: AbortSignal, cursor?: string) => Promise<ChapterRecordResult>;
};

type Fit = 'both' | 'chapter' | 'truncated';
type Target = 'title' | 'heading' | 'details' | 'comments';

/** The pinned bar and the open Tools menu share one measured set of destinations. */
export function useReadingTitles(
  page: BookChapterPage | null,
  locale: string,
  destinations: ReadingDestinations | undefined,
  current: () => boolean,
  leave: (href: string) => void,
) {
  const bar = useRef<HTMLDivElement>(null);
  const book = useRef<HTMLSpanElement>(null);
  const chapter = useRef<HTMLElement>(null);
  const [fit, setFit] = useState<Fit>('both');
  const request = useRef<AbortController | null>(null);
  const cursor = useRef<string | undefined>(undefined);
  const visited = useRef<CursorHistory | undefined>(undefined);
  const [lookup, setLookup] = useState<{ from: Target; next: string }>();
  const [pending, setPending] = useState<Target>();
  const [failure, setFailure] = useState<{ from: Target; unlinked: boolean }>();
  const hasBook = !!page?.publicationTitle && page.publicationTitle !== page.title;
  useLayoutEffect(() => {
    cursor.current = undefined;
    visited.current = undefined;
    setLookup(undefined);
    setPending(undefined);
    setFailure(undefined);
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [page, current, locale, destinations?.lookupScope]);
  useLayoutEffect(() => {
    const space = bar.current;
    const first = book.current;
    const second = chapter.current;
    if (!space || !second) return;
    // Keep the intrinsic widths measurable when the first title moves to the menu.
    const update = () => {
      const available = space.clientWidth;
      const width = Math.max(44, second.scrollWidth + 12);
      setFit(width > available ? 'truncated' : width + (first?.offsetWidth ?? 0) > available ? 'chapter' : 'both');
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const resize = new ResizeObserver(update);
    resize.observe(space);
    resize.observe(second);
    if (first) resize.observe(first);
    return () => resize.disconnect();
  }, [page, hasBook]);
  if (!page) return null;
  const options = { locale: locale as never };
  const bookLabel = m.book_reader_book_details({}, options);
  const chapterLabel = m.book_reader_chapter_details({}, options);
  const commentsLabel = m.book_reader_chapter_comments({}, options);
  const openChapter = destinations?.chapter;
  const bookHref = destinations?.bookHref;
  function followBook(event: MouseEvent<HTMLAnchorElement>) {
    if (
      !bookHref ||
      !destinations ||
      event.defaultPrevented ||
      event.button ||
      event.shiftKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    if (!current()) return;
    leave(bookHref);
    destinations.navigate(bookHref);
  }
  async function open(from: Target) {
    if (!openChapter || !destinations || !page || !current() || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(from);
    setFailure(undefined);
    let following = false;
    try {
      const result = await openChapter(page, controller.signal, cursor.current);
      if (controller.signal.aborted || !current()) return;
      if (result.state === 'preparing') {
        if (!result.next || seenCursor(visited.current, result.next)) {
          cursor.current = undefined;
          visited.current = undefined;
          setFailure({ from, unlinked: false });
          return;
        }
        cursor.current = result.next;
        visited.current = rememberCursor(visited.current, result.next);
        following = true;
        setLookup({ from, next: result.next });
        return;
      }
      if (result.state !== 'unavailable' || result.restart) {
        cursor.current = undefined;
        visited.current = undefined;
      }
      if (result.state === 'ready') {
        const href = from === 'comments' ? result.commentsHref : result.href;
        leave(href);
        destinations.navigate(href);
      } else setFailure({ from, unlinked: result.state === 'unlinked' });
    } catch {
      if (!controller.signal.aborted && current()) setFailure({ from, unlinked: false });
    } finally {
      if (request.current === controller) {
        request.current = null;
        if (!following) {
          setLookup(undefined);
          setPending(undefined);
        }
      }
    }
  }
  const action = (from: Target) => ({
    type: 'button' as const,
    'data-chapter-action': from,
    'aria-busy': pending === from,
    'aria-disabled': !!pending,
    onClick: () => !pending && void open(from),
  });
  const notice = lookup ? (
    <div className="reading-title-notice" role="status">
      <SearchProgress
        receipt={lookup.next}
        locale={locale}
        limit={128}
        read={() => {
          if (lookup.next === cursor.current) void open(lookup.from);
        }}
        onStop={() => {
          request.current?.abort();
          request.current = null;
          setLookup(undefined);
          setPending(undefined);
        }}
      />
    </div>
  ) : (
    failure && (
      <div className="reading-title-notice" role="status">
        <span>
          {failure.unlinked
            ? m.book_reader_chapter_unlinked({}, options)
            : m.book_reader_navigation_unavailable({}, options)}
        </span>
        <button
          type="button"
          aria-label={m.library_entry_reading_close({}, options)}
          className="grid size-11 shrink-0 place-items-center"
          onClick={() => setFailure(undefined)}
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
    )
  );
  const origin = lookup?.from ?? failure?.from;
  const menuError = origin === 'comments' || origin === 'details';
  const bookOverflow = bookHref && (!hasBook || fit !== 'both');
  const text = <bdi ref={chapter}>{page.title}</bdi>;
  const loading = <LoaderCircle aria-hidden className="size-4 animate-spin" />;
  const chapterButton = (from: 'title' | 'heading') => (
    <button {...action(from)} className="reading-title-control" title={chapterLabel}>
      {from === 'title' ? text : <bdi>{page.title}</bdi>}
      {pending === from && <span className="reading-title-busy">{loading}</span>}
    </button>
  );
  return {
    heading: openChapter ? chapterButton('heading') : <bdi>{page.title}</bdi>,
    bar: (
      <>
        <div
          ref={bar}
          data-slot="chapter-title"
          className="flex min-w-0 flex-1 items-center text-sm font-medium"
          data-fit={fit}
        >
          {hasBook && (
            <span ref={book} data-title-book="" className="flex shrink-0 items-center text-muted-foreground">
              {bookHref ? (
                <a href={bookHref} title={bookLabel} className="reading-title-control" onClick={followBook}>
                  <bdi>{page.publicationTitle}</bdi>
                </a>
              ) : (
                <span className="px-1.5">
                  <bdi>{page.publicationTitle}</bdi>
                </span>
              )}
              <span aria-hidden className="select-none text-muted-foreground/70">
                ·
              </span>
            </span>
          )}
          {openChapter ? chapterButton('title') : <span className="min-w-0 truncate px-1.5">{text}</span>}
        </div>
        {!menuError && notice}
      </>
    ),
    menu: (bookOverflow || openChapter) && (
      <div data-slot="reading-destinations">
        {bookOverflow && (
          <a href={bookHref} className="reading-tool-row" onClick={followBook}>
            <BookOpen className="tool-icon" aria-hidden />
            <span>{bookLabel}</span>
          </a>
        )}
        {openChapter && fit === 'truncated' && (
          <button {...action('details')} className="reading-tool-row">
            {pending === 'details' ? loading : <FileText className="tool-icon" aria-hidden />}
            <span>{chapterLabel}</span>
          </button>
        )}
        {openChapter && (
          <button {...action('comments')} className="reading-tool-row">
            {pending === 'comments' ? loading : <MessageCircle className="tool-icon" aria-hidden />}
            <span>{commentsLabel}</span>
          </button>
        )}
        {menuError && notice}
      </div>
    ),
  };
}
