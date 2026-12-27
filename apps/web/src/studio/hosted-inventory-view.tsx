import { identityPeers } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import { useLayoutEffect, useMemo, useRef, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { ArrowRight, BookOpen, ChevronRight } from 'lucide-react';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ShellPathLink } from '../shell/path-link';
import { hostedOpeningHref } from '../books/reader/address';
import { m } from '../paraglide/messages.js';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import type { StudioSection } from './creator-center';
import {
  hostedOpeningVisibility,
  type HostedBookNative,
  type HostedOwnerBook,
  type HostedOwnerInventory,
  type HostedOwnerViewer,
} from './hosted-contract';
import { HostedHistoryDisclosure } from './hosted-history-view';
import { manuscriptCopy } from './manuscript-editor-copy';
import { titleCopy } from './manuscript-title-copy';
import { orderCopy } from './manuscript-order-copy';
import {
  type HostedInventoryVisit,
  hostedBookAnchor,
  hostedOwnerBookHref,
  hostedOwnerBookSearch,
} from './hosted-inventory';

const bookActionClass =
  'inline-flex min-h-10 items-center underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring';

type InventoryProps = {
  visit: HostedInventoryVisit;
  createBook?: (viewer: HostedOwnerViewer) => ReactNode;
  locale: Locale;
  section?: Exclude<StudioSection, 'drafts'>;
  historyNative?: Pick<HostedBookNative, 'listHistory'>;
};

function BookRow({
  book,
  cursor,
  page,
  visit,
  section,
  locale,
  historyNative,
  sameTitle,
  peers,
}: InventoryProps & {
  sameTitle: boolean;
  peers: readonly string[] | undefined;
  book: HostedOwnerBook;
  cursor: string | null;
  page: HostedOwnerInventory;
}) {
  const options = { locale };
  const href = hostedOwnerBookHref(book, page.viewer);
  const anchor = hostedBookAnchor(book.catalogueId);
  const continuation = section === 'works' && cursor ? `&${new URLSearchParams({ cursor })}` : '';
  const editorHref = localizeHref(href + continuation, options);
  function preserveReturn(event: MouseEvent<HTMLAnchorElement>) {
    if (
      section !== 'works' ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      !visit.isCurrent()
    )
      return;
    // Back and the editor's Works link return to the same native page, even after a full navigation.
    const address = new URL(window.location.href);
    if (address.searchParams.get('books') !== '1') return;
    if (cursor) address.searchParams.set('cursor', cursor);
    else address.searchParams.delete('cursor');
    address.hash = anchor;
    window.history.replaceState(window.history.state, '', address);
  }
  const title = useRef<HTMLAnchorElement>(null);
  const label = book.title?.trim()
    ? book.title
    : m.studio_books_open({ id: new Date(book.createdAt).toLocaleString(locale) }, options);
  const created = new Date(book.createdAt).toLocaleString(locale);
  const history = useMemo(
    () =>
      section === 'history' && historyNative
        ? {
            native: historyNative,
            accountId: page.viewer.accountId,
            catalogueId: book.catalogueId,
            inventory: { book, viewer: page.viewer },
            isCurrent: visit.isCurrent,
          }
        : null,
    [book, page, visit, section, historyNative],
  );
  const titleLink = {
    'aria-describedby': anchor + '-status',
    id: anchor,
    className: 'flex min-w-0 scroll-mt-24 items-center gap-1 outline-none after:absolute after:inset-0',
    href: editorHref,
    children: (
      <>
        <bdi className="font-semibold group-hover:underline">{label}</bdi>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </>
    ),
  };
  const opening = hostedOpeningVisibility(book);
  const visibility =
    opening === 'draft'
      ? m.studio_books_draft({}, options)
      : opening === 'protected'
        ? m.studio_books_protected({}, options)
        : m.studio_books_published({}, options);
  return (
    <li className="grid min-w-0 gap-2 py-3 wrap-anywhere">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <div className="group relative flex min-w-0 flex-1 basis-48 items-center gap-3 rounded-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring">
          <BookOpen className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="grid min-w-0 flex-1 gap-1">
            {section === 'overview' && book.threadId === null ? (
              <ShellPathLink {...titleLink} path="/studio" search={hostedOwnerBookSearch(book, page.viewer)} />
            ) : (
              <a {...titleLink} ref={title} onClick={preserveReturn} />
            )}
            <span id={anchor + '-status'} className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              {sameTitle && section !== 'history' && book.title?.trim() && (
                <time dateTime={book.createdAt}>{created}</time>
              )}
              {peers && peers.length > 1 && (
                <ResourceIdentifier
                  className="relative"
                  value={book.catalogueId}
                  label={label}
                  locale={locale}
                  peers={peers}
                />
              )}
              {book.threadId === null && book.openingChanged ? (
                <span>{manuscriptCopy[locale].pendingOpening}</span>
              ) : null}
              {section === 'history' ? (
                <>
                  <span>{m.rw_studio_catalogue({ visibility }, options)}</span>
                  <span>
                    {book.publicationId === null
                      ? m.rw_studio_no_release({}, options)
                      : m.rw_studio_release_record({}, options)}
                  </span>
                  <span>
                    {m.rw_studio_created({}, options)}{' '}
                    <time dateTime={book.createdAt}>
                      {sameTitle ? created : new Date(book.createdAt).toLocaleDateString(locale)}
                    </time>
                  </span>
                </>
              ) : (
                <span>
                  {book.threadId === null && opening === 'published' ? manuscriptCopy[locale].opening + ' · ' : ''}
                  {visibility}
                </span>
              )}
            </span>
          </span>
        </div>
        {section === 'overview' && book.threadId === null ? (
          <ShellPathLink
            path="/studio"
            search={{ ...hostedOwnerBookSearch(book, page.viewer), chapter: 'drafts' }}
            className={buttonVariants({ variant: 'secondary', className: 'ui-control' })}
            href={editorHref + '&chapter=drafts'}
          >
            {manuscriptCopy[locale].chapters}
            <span className="sr-only"> — {label}</span>
          </ShellPathLink>
        ) : null}
      </div>
      {section === 'works' ? (
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm font-medium text-primary">
          {book.threadId === null && opening === 'published' ? (
            <a
              className={bookActionClass}
              href={hostedOpeningHref(book.catalogueId, locale)}
              target="_blank"
              rel="noopener"
            >
              {m.rw_studio_read_chapter({ title: manuscriptCopy[locale].opening }, options)}
              <span className="sr-only">
                {' '}
                — {label} — {m.books_catalogue_new_tab({}, options)}
              </span>
            </a>
          ) : null}
          {book.threadId === null ? (
            <>
              <a className={bookActionClass} href={editorHref + '&chapter=drafts'} onClick={preserveReturn}>
                {manuscriptCopy[locale].chapters}
              </a>
              <a className={bookActionClass} href={editorHref + '&chapter=new'} onClick={preserveReturn}>
                {manuscriptCopy[locale].newChapter}
              </a>
              <a
                className={bookActionClass}
                href={localizeHref('/studio?titleEditor=' + book.catalogueId, options)}
                onClick={preserveReturn}
              >
                {titleCopy[locale].manage}
                <span className="sr-only"> — {label}</span>
              </a>
              <NativeDisclosure label={m.studio_book_organize({}, options)}>
                <div className="grid gap-1">
                  <a
                    className={bookActionClass}
                    href={localizeHref('/studio?orderEditor=' + book.catalogueId, options)}
                    onClick={preserveReturn}
                  >
                    {orderCopy[locale].manage}
                    <span className="sr-only"> — {label}</span>
                  </a>
                  <a className={bookActionClass} href={localizeHref(`${href}&points=1`, options)}>
                    {m.studio_draft_point_entry({}, options)}
                  </a>
                  <a
                    className={bookActionClass}
                    href={localizeHref(hostedOwnerBookHref(book, page.viewer, true), options)}
                  >
                    {m.studio_root_append_entry({}, options)} · {m.studio_book_picker_saved({}, options)}
                  </a>
                </div>
              </NativeDisclosure>
            </>
          ) : (
            <>
              <a className={bookActionClass} href={localizeHref(hostedOwnerBookHref(book, page.viewer, true), options)}>
                {m.studio_root_append_entry({}, options)}
              </a>
              <a className={bookActionClass} href={localizeHref(`${href}&points=1`, options)}>
                {m.studio_draft_point_entry({}, options)}
              </a>
            </>
          )}
          <a
            className={bookActionClass}
            href={localizeHref(`/insights/studio?catalogueId=${encodeURIComponent(book.catalogueId)}`, options)}
          >
            {m.rw_insights_title({}, options)}
          </a>
        </div>
      ) : null}
      {history ? (
        <HostedHistoryDisclosure
          binding={history}
          inventory
          returnToBook={
            <Button
              type="button"
              variant="ghost"
              className="ui-control text-start"
              onClick={() => {
                if (!visit.isCurrent() || !title.current?.isConnected) return;
                title.current.focus({ preventScroll: true });
                title.current.scrollIntoView?.({ block: 'start' });
              }}
            >
              {m.arc_history_back_to_book({ title: label }, options)}
            </Button>
          }
        />
      ) : null}
    </li>
  );
}

/** A preview and two tasks share the same bounded owner page and its exact continuation. */
export function HostedBookInventory(props: InventoryProps) {
  const { visit, locale, section = 'works' } = props;
  const state = useSyncExternalStore(visit.subscribe, visit.snapshot, visit.snapshot);
  const page = state.kind === 'ready' ? state.page : state.kind === 'loading' ? state.previous : null;
  const initial = state.kind === 'loading' && !page && !state.retry;
  useLoadingFeedback(state.kind === 'loading', initial ? 'cover' : 'activity');
  const options = { locale };
  const overview = section === 'overview';
  const items = (overview ? page?.items.slice(0, 3) : page?.items) ?? [];
  const titles = identityPeers(
    items,
    (item) => item.catalogueId,
    (item) => [item.title ?? ''],
  );
  const peers = identityPeers(
    items,
    (item) => item.catalogueId,
    (item) => [item.title ?? '', new Date(item.createdAt).toLocaleString(locale)],
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const returning = useRef(true);
  useLayoutEffect(() => {
    if (section !== 'works') return;
    returning.current = true;
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted || visit.snapshot().kind !== 'ready' || !visit.isCurrent()) return;
      returning.current = true;
      void visit.load();
    };
    const cancel = () => {
      returning.current = false;
    };
    window.addEventListener('pageshow', restore);
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('keydown', cancel, true);
    return () => {
      window.removeEventListener('pageshow', restore);
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('keydown', cancel, true);
    };
  }, [section, visit]);
  useLayoutEffect(() => {
    if (section !== 'works' || !returning.current || state.kind === 'loading' || !visit.isCurrent()) return;
    returning.current = false;
    const hash = window.location.hash;
    if (!hash.startsWith('#studio-book-')) return;
    const book =
      state.kind === 'ready' && state.page.items.find((item) => '#' + hostedBookAnchor(item.catalogueId) === hash);
    const target = book ? document.getElementById(hostedBookAnchor(book.catalogueId)) : heading.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: 'start' });
  }, [section, state, visit]);
  const restart = visit.canRestart();
  const reopen = localizeHref(section === 'history' ? `/studio?section=${section}` : '/studio?books=1', options);
  const empty =
    page?.scope.crossHome === 'complete' &&
    state.kind === 'ready' &&
    state.cursor === null &&
    page.nextCursor === null &&
    !page.items.length;
  const viewer = section === 'works' || (overview && empty) ? visit.authorViewer() : undefined;
  const creation = viewer ? props.createBook?.(viewer) : null;
  return (
    <section className="studio-stack" aria-labelledby="studio-books-heading" aria-busy={state.kind === 'loading'}>
      <div className={section === 'works' ? 'sr-only focus-within:not-sr-only' : 'studio-section-heading'}>
        <h2 ref={heading} tabIndex={-1} className="scroll-mt-24 text-lg font-semibold" id="studio-books-heading">
          {m.studio_books_heading({}, options)}
        </h2>
        {overview ? (
          <a
            className="ui-touch-target inline-flex min-h-10 items-center gap-2 text-sm font-medium hover:underline"
            href={reopen}
          >
            {m.studio_account_open_books({}, options)}
            <ArrowRight aria-hidden="true" className="size-4" />
          </a>
        ) : null}
      </div>
      {creation}
      {initial ? (
        <div role="status" className="grid gap-3">
          <span className="sr-only">{m.studio_books_loading({}, options)}</span>
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ) : null}
      {state.kind === 'ended' ? (
        <p role="alert">{m.studio_books_ended({}, options)}</p>
      ) : state.kind === 'failed' ? (
        <div className="studio-stack" role="alert">
          <p>
            {restart
              ? m.arc_entry_books_page_stale({}, options)
              : state.error.kind === 'unavailable'
                ? m.studio_books_service_unavailable({}, options)
                : state.error.message}
          </p>
          {restart || state.error.kind === 'unavailable' ? (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              onClick={() => {
                returning.current = true;
                void visit.load();
              }}
            >
              {restart ? m.arc_entry_books_restart({}, options) : m.studio_books_retry({}, options)}
            </Button>
          ) : null}
        </div>
      ) : null}
      {page ? (
        <>
          {page.scope.crossHome !== 'complete' ? (
            <p className="studio-help" role="status">
              {page.scope.crossHome === 'partial'
                ? m.studio_books_partial({}, options)
                : m.studio_books_same_home({}, options)}
            </p>
          ) : null}
          {page.items.length ? (
            <>
              {section === 'history' ? <p className="studio-help">{m.rw_studio_record_help({}, options)}</p> : null}
              <ol className="min-w-0 divide-y border-t" inert={section === 'works' && state.kind === 'loading'}>
                {items.map((book) => (
                  <BookRow
                    key={book.catalogueId}
                    {...props}
                    section={section}
                    cursor={state.kind === 'ready' ? state.cursor : null}
                    book={book}
                    sameTitle={titles.has(book.catalogueId)}
                    peers={peers.get(book.catalogueId)}
                    page={page}
                  />
                ))}
              </ol>
            </>
          ) : empty && creation ? null : (
            <p>{empty ? m.studio_books_empty({}, options) : m.studio_books_empty_page({}, options)}</p>
          )}
          {empty && section === 'works' ? (
            <a
              className="ui-touch-target studio-skip min-h-10 w-fit"
              href={localizeHref('/studio?section=create', options)}
            >
              {m.studio_account_create({}, options)}
            </a>
          ) : null}
          {page.nextCursor !== null && (!overview || !page.items.length) ? (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              aria-disabled={state.kind === 'loading'}
              onClick={() => void visit.next()}
            >
              {state.kind === 'loading' ? m.studio_books_loading({}, options) : m.studio_books_more({}, options)}
            </Button>
          ) : null}
        </>
      ) : null}
      {!overview &&
      !restart &&
      (state.kind === 'ended' || state.kind === 'failed' || (page && page.scope.crossHome !== 'complete')) ? (
        <a className={`${bookActionClass} border-t pt-3 text-sm font-medium text-primary`} href={reopen}>
          {m.studio_books_reopen({}, options)}
        </a>
      ) : null}
    </section>
  );
}
