import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { useRouter } from '@tanstack/react-router';
import { ResourceIdentifier } from '../resource-identifier';
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type ReactNode,
} from 'react';
import {
  ArrowRight,
  BookOpen,
  ChartNoAxesColumn,
  ChevronRight,
  Ellipsis,
  FilePlus2,
  ListTree,
  Plus,
  UserPen,
} from 'lucide-react';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Menu } from '@rezics/ui/menu';
import { ActionBar } from '@rezics/ui/toolbar';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ShellPathLink } from '../shell/path-link';
import { hostedOpeningHref } from '../books/reader/address';
import { m } from '../paraglide/messages.js';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { CreatorHeading, type StudioSection } from './creator-center';
import { creatorEntryCopy } from './creator-entry-copy';
import {
  hostedOpeningVisibility,
  type HostedBookNative,
  type HostedOwnerBook,
  type HostedOwnerInventory,
  type HostedOwnerViewer,
} from './hosted-contract';
import { HostedHistoryDisclosure } from './hosted-history-view';
import { ManuscriptFilter, matchingTitles } from './manuscript-filter';
import { workSearchCopy } from './work-search-copy';
import { WorkSearch } from './work-search-view';
import { ManuscriptResume } from './manuscript-resume';
import { writingDeskCopy } from './writing-desk-copy';
import { manuscriptCopy } from './manuscript-editor-copy';
import { OverviewLink } from './manuscript-navigation';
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
  startCreating?: boolean;
  createBook?: (viewer: HostedOwnerViewer) => ReactNode;
  locale: Locale;
  section?: Exclude<StudioSection, 'drafts'>;
  historyNative?: Pick<HostedBookNative, 'listHistory'>;
};

/** These native links preserve the selected Works row before leaving the inventory. */
function BookActions({
  book,
  viewer,
  locale,
  label,
  canWrite,
  onFollow,
  continuation,
}: {
  book: HostedOwnerBook;
  viewer: HostedOwnerViewer;
  locale: Locale;
  label: string;
  canWrite: boolean;
  continuation: string;
  onFollow: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const options = { locale };
  const href = hostedOwnerBookHref(book, viewer) + continuation;
  const insights = localizeHref(`/insights/studio?catalogueId=${encodeURIComponent(book.catalogueId)}`, options);
  if (!canWrite)
    return (
      <a className="ui-touch-target text-sm font-medium hover:underline" href={insights} onClick={onFollow}>
        {m.rw_insights_title({}, options)}
        <span className="sr-only"> — {label}</span>
      </a>
    );

  const original = book.threadId === null;
  const organize = m.studio_book_organize_title({ title: label }, options);
  const outline = localizeHref(`${href}&points=1`, options);
  return (
    <>
      {!original ? (
        <a
          className={buttonVariants({ variant: 'secondary', className: 'ui-control studio-book-outline' })}
          href={outline}
          onClick={onFollow}
        >
          {m.studio_draft_point_entry({}, options)}
          <span className="sr-only"> — {label}</span>
        </a>
      ) : null}
      <Menu
        closeOnNavigation
        title={m.studio_book_organize({}, options)}
        sheetDescription={<bdi className="line-clamp-4 wrap-anywhere">{label}</bdi>}
        trigger={
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="ui-touch-target studio-book-menu"
            aria-label={organize}
            title={organize}
          >
            <Ellipsis aria-hidden="true" />
          </Button>
        }
        content={
          <div className="ui-menu-list grid min-w-0 gap-1">
            {original ? (
              <>
                <OverviewLink
                  bookHref={localizeHref(href, options)}
                  locale={locale}
                  className="ui-menu-row"
                  onClick={onFollow}
                />
                <a className="ui-menu-row" href={outline} onClick={onFollow}>
                  <ListTree aria-hidden="true" />
                  {m.studio_draft_point_entry({}, options)}
                </a>
              </>
            ) : null}
            <a
              className="ui-menu-row"
              href={localizeHref(hostedOwnerBookHref(book, viewer, true), options)}
              onClick={onFollow}
            >
              <FilePlus2 aria-hidden="true" />
              {original ? creatorEntryCopy[locale].appendDiscussion : m.studio_root_append_entry({}, options)}
            </a>
            {original ? (
              <>
                <a
                  className="ui-menu-row"
                  href={localizeHref('/studio?titleEditor=' + book.catalogueId, options)}
                  onClick={onFollow}
                >
                  <UserPen aria-hidden="true" />
                  {titleCopy[locale].manage}
                </a>
                <a
                  className="ui-menu-row"
                  href={localizeHref('/studio?orderEditor=' + book.catalogueId, options)}
                  onClick={onFollow}
                >
                  <UserPen aria-hidden="true" />
                  {orderCopy[locale].manage}
                </a>
              </>
            ) : null}
            <a className="ui-menu-row" href={insights} onClick={onFollow}>
              <ChartNoAxesColumn aria-hidden="true" />
              {m.rw_insights_title({}, options)}
            </a>
          </div>
        }
      />
    </>
  );
}

function BookRow({
  book,
  canWrite,
  cursor,
  page,
  visit,
  section,
  locale,
  historyNative,
  sameTitle,
  peers,
  keep,
  selected,
}: InventoryProps & {
  selected: boolean;
  keep?: ((id: string) => void) | undefined;
  canWrite: boolean;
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
    keep?.(book.catalogueId);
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
  const actionLabel =
    keep && sameTitle ? label + ' · ' + (peers ? shortenIdentifier(book.catalogueId, peers) : created) : label;
  const ownerSearch = hostedOwnerBookSearch(book, page.viewer);
  const copy = manuscriptCopy[locale];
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
        <bdi className="min-w-0 font-work-title text-lg leading-snug font-semibold group-hover:underline">{label}</bdi>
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
  const chapterLink = (chapter: 'drafts' | 'new') => (
    <ShellPathLink
      path="/studio"
      search={{ ...ownerSearch, ...(cursor ? { cursor } : {}), chapter }}
      className={buttonVariants({ variant: chapter === 'drafts' ? 'secondary' : 'ghost', className: 'ui-control' })}
      href={editorHref + '&chapter=' + chapter}
      onClick={preserveReturn}
    >
      {chapter === 'new' ? <Plus aria-hidden="true" /> : null}
      {chapter === 'drafts' ? copy.chapters : copy.newChapter}
      <span className="sr-only"> — {actionLabel}</span>
    </ShellPathLink>
  );
  return (
    <li className="grid min-w-0 gap-2 py-3.5 wrap-anywhere">
      <div className="studio-book-row">
        <div className="group relative flex min-w-0 items-center gap-3 rounded-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring">
          <BookOpen className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="grid min-w-0 flex-1 gap-1">
            {keep ? (
              <ShellPathLink
                {...titleLink}
                path="/studio"
                search={{ ...ownerSearch, ...(cursor ? { cursor } : {}) }}
                onClick={preserveReturn}
              />
            ) : section === 'overview' && book.threadId === null ? (
              <ShellPathLink {...titleLink} path="/studio" search={ownerSearch} />
            ) : (
              <a {...titleLink} ref={title} onClick={preserveReturn} />
            )}
            <span id={anchor + '-status'} className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              {(sameTitle || keep) && section !== 'history' && book.title?.trim() && (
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
              {selected && <span className="font-medium text-primary">{workSearchCopy(locale).selected}</span>}
              {book.threadId === null && book.openingChanged ? <span>{copy.pendingOpening}</span> : null}
              {section === 'works' && book.threadId === null && (book.publicationId || opening === 'published') && (
                <span>
                  {book.publicationId ? m.rw_studio_release_record({}, options) : workSearchCopy(locale).noRelease}
                </span>
              )}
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
                  {book.threadId !== null
                    ? m.own_drafts_discussion({}, options) + ' · '
                    : opening === 'published'
                      ? copy.opening + ' · '
                      : ''}
                  {visibility}
                </span>
              )}
            </span>
            {section === 'works' && book.threadId === null && opening === 'published' ? (
              <a
                className="relative inline-flex w-fit items-center text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
                href={hostedOpeningHref(book.catalogueId, locale)}
                target="_blank"
                rel="noopener"
              >
                {m.rw_studio_read_chapter({ title: copy.opening }, options)}
                <span className="sr-only">
                  {' '}
                  — {label} — {m.books_catalogue_new_tab({}, options)}
                </span>
              </a>
            ) : null}
          </span>
        </div>
        {canWrite && book.threadId === null ? (
          <div className="studio-book-writing">
            {chapterLink('drafts')}
            {chapterLink('new')}
          </div>
        ) : null}
        {section === 'works' ? (
          <BookActions
            book={book}
            viewer={page.viewer}
            locale={locale}
            label={actionLabel}
            canWrite={canWrite}
            onFollow={preserveReturn}
            continuation={continuation}
          />
        ) : null}
      </div>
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
  const router = useRouter({ warn: false });
  const state = useSyncExternalStore(visit.subscribe, visit.snapshot, visit.snapshot);
  const page = state.kind === 'ready' ? state.page : state.kind === 'loading' ? state.previous : null;
  const cursor = state.kind === 'ended' ? null : state.cursor;
  const initial = state.kind === 'loading' && !page && !state.retry;
  useLoadingFeedback(state.kind === 'loading', initial ? 'cover' : 'activity');
  const options = { locale };
  const overview = section === 'overview';
  const [filter, setFilter] = useState('');
  const items = overview ? (page?.items.slice(0, 3) ?? []) : matchingTitles(page?.items ?? [], filter, locale);
  const paging = useRef(false);
  const move = (request: () => Promise<void>) => {
    if (state.kind !== 'ready' || !visit.isCurrent()) return;
    paging.current = true;
    void request();
  };
  const inventory = useRef<HTMLElement>(null);
  const returning = useRef(true);
  useLayoutEffect(() => {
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
    if (state.kind === 'loading' || !visit.isCurrent()) return;
    if (paging.current) {
      paging.current = false;
      inventory.current?.focus({ preventScroll: true });
      inventory.current?.scrollIntoView?.({ block: 'start' });
      return;
    }
    if (section !== 'works' || !returning.current) return;
    returning.current = false;
    const hash = window.location.hash.slice(1) || router?.state.location.hash;
    if (hash === 'studio-new-book') {
      document.getElementById(hash)?.focus();
      return;
    }
    if (!hash?.startsWith('studio-book-') || inventory.current?.querySelector('[data-work-results]')) return;
    const book = state.kind === 'ready' && state.page.items.find((item) => hostedBookAnchor(item.catalogueId) === hash);
    const target = book ? document.getElementById(hostedBookAnchor(book.catalogueId)) : inventory.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: 'start' });
  }, [router, section, state, visit]);
  const restart = visit.canRestart();
  const reopen = localizeHref(section === 'history' ? `/studio?section=${section}` : '/studio?books=1', options);
  const empty =
    page?.scope.crossHome === 'complete' &&
    state.kind === 'ready' &&
    state.cursor === null &&
    page.nextCursor === null &&
    !page.items.length;
  const viewer = section === 'history' ? undefined : visit.authorViewer();
  const direct = section === 'works' && props.startCreating;
  const creation = viewer ? props.createBook?.(viewer) : null;
  function list(
    shown: readonly HostedOwnerBook[],
    compared = shown,
    cursors?: Map<string, string | null>,
    keep?: (id: string) => void,
    selected?: string,
  ) {
    if (!page) return null;
    const titles = identityPeers(
      compared,
      (item) => item.catalogueId,
      (item) => [item.title ?? ''],
    );
    const peers = identityPeers(
      compared,
      (item) => item.catalogueId,
      (item) => [item.title ?? '', new Date(item.createdAt).toLocaleString(locale)],
    );
    return (
      <ol className="studio-book-list min-w-0 divide-y border-t" inert={state.kind === 'loading'}>
        {shown.map((book) => (
          <BookRow
            key={book.catalogueId}
            {...props}
            section={section}
            canWrite={Boolean(viewer) && state.kind === 'ready'}
            cursor={cursors ? (cursors.get(book.catalogueId) ?? null) : cursor}
            keep={keep}
            selected={selected === book.catalogueId}
            book={book}
            sameTitle={titles.has(book.catalogueId)}
            peers={peers.get(book.catalogueId)}
            page={page}
          />
        ))}
      </ol>
    );
  }
  const browse = page && (
    <>
      {section === 'history' && (page.items.length > 6 || page.nextCursor || cursor || filter) ? (
        <ManuscriptFilter
          locale={locale}
          value={filter}
          change={setFilter}
          shown={items.length}
          total={page.items.length}
        />
      ) : null}
      {page.items.length ? (
        <>
          {section === 'history' ? <p className="studio-help">{m.rw_studio_record_help({}, options)}</p> : null}
          {list(items)}
        </>
      ) : empty && creation ? (
        <div className="studio-return">
          <div className="grid gap-2">
            <p className="font-work-title text-xl leading-snug">{writingDeskCopy[locale].intro}</p>
            <p className="studio-help">{m.studio_workspace_private_help({}, options)}</p>
          </div>
        </div>
      ) : (
        <p className="studio-help">
          {empty ? m.studio_books_empty({}, options) : m.studio_books_empty_page({}, options)}
        </p>
      )}
      <div className="studio-action-row empty:hidden">
        {!overview && cursor !== null && (
          <>
            <Button
              className="ui-control"
              type="button"
              variant="ghost"
              disabled={state.kind === 'loading'}
              onClick={() => move(() => visit.load(null))}
            >
              {m.av_first_page({}, options)}
            </Button>
            {visit.hasPrevious() && (
              <Button
                className="ui-control"
                type="button"
                variant="outline"
                disabled={state.kind === 'loading'}
                onClick={() => move(visit.previous)}
              >
                {m.av_previous_page({}, options)}
              </Button>
            )}
          </>
        )}
        {page.nextCursor !== null && (!overview || !page.items.length) ? (
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            aria-disabled={state.kind === 'loading'}
            onClick={() => move(visit.next)}
          >
            {state.kind === 'loading' ? m.studio_books_loading({}, options) : m.studio_books_more({}, options)}
          </Button>
        ) : null}
      </div>
    </>
  );
  return (
    <section
      ref={inventory}
      tabIndex={-1}
      className="studio-stack studio-create-area scroll-mt-24"
      aria-labelledby={direct ? undefined : 'studio-books-heading'}
      aria-busy={state.kind === 'loading'}
    >
      {direct ? (
        (creation ?? (
          <>
            <h1 className="text-2xl font-semibold">{manuscriptCopy[locale].newBook}</h1>
            {state.kind === 'ready' ? <p role="alert">{m.studio_book_denied({}, options)}</p> : null}
          </>
        ))
      ) : section !== 'history' ? (
        <ActionBar
          className="mb-2 sm:mb-4"
          label={m.studio_books_heading({}, options)}
          context={<CreatorHeading section={section} />}
          primary={creation}
        />
      ) : null}
      {overview && state.kind === 'ready' && !empty && viewer && creation && (
        <ManuscriptResume visit={visit} page={state.page} locale={locale} />
      )}
      {!direct ? (
        <div className={section === 'works' ? 'sr-only' : 'studio-section-heading'}>
          <h2 className="scroll-mt-24 text-lg font-semibold" id="studio-books-heading">
            {empty && overview && creation ? writingDeskCopy[locale].begin : m.studio_books_heading({}, options)}
          </h2>
          {overview ? (
            <ShellPathLink
              className="studio-creator-more ui-touch-target"
              href={reopen}
              path="/studio"
              search={{ books: '1' }}
            >
              {m.studio_account_open_books({}, options)}
              <ArrowRight aria-hidden="true" className="size-4" />
            </ShellPathLink>
          ) : null}
        </div>
      ) : null}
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
      {page && !direct ? (
        <>
          {page.scope.crossHome !== 'complete' ? (
            <p className="studio-help" role="status">
              {page.scope.crossHome === 'partial'
                ? m.studio_books_partial({}, options)
                : m.studio_books_same_home({}, options)}
            </p>
          ) : null}
          {section === 'works' && state.kind === 'ready' && !empty ? (
            <WorkSearch page={page} visit={visit} locale={locale} results={list}>
              {browse}
            </WorkSearch>
          ) : (
            browse
          )}
        </>
      ) : null}
      {!overview &&
      !restart &&
      (state.kind === 'ended' ||
        state.kind === 'failed' ||
        (page && (direct ? !creation : page.scope.crossHome !== 'complete'))) ? (
        <a className={`${bookActionClass} border-t pt-3 text-sm font-medium text-primary`} href={reopen}>
          {m.studio_books_reopen({}, options)}
        </a>
      ) : null}
    </section>
  );
}
