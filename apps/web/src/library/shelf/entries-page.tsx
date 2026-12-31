import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { activeFilterClass } from '@rezics/ui/filter-panel';
import { cn } from '@rezics/ui/utils';
import { GameShelfNavigation } from '../playlog-links';
import { EmptyBookShelf } from '../../books/catalogue/empty-shelf';
import { ShelfPagination, VisitedPages } from './shelf-pagination';
import { Pagination, PaginationContent, PaginationItem, PaginationLink } from '@rezics/ui/shadcn/pagination';
import { useStatusFile } from './status-file';
import { ShelfTitleSearch } from './shelf-title-search';
import { ResultEmptyState } from '../../search/result-empty-state';
import { lazy, Suspense, useCallback, useId, useRef, useState, type ReactNode, type MouseEventHandler } from 'react';
import { DocumentMenu } from '../../features/document-menu';
import { Menu } from '@rezics/ui/menu';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { ActionBar, ListToolbar } from '@rezics/ui/toolbar';
import { ManageRecordVisibility } from '../record-links';
import {
  BookMarkedIcon,
  BookmarkXIcon,
  ChevronDownIcon,
  CompassIcon,
  FolderCogIcon,
  LockKeyholeIcon,
  XIcon,
} from 'lucide-react';
import { EmptyState } from '@rezics/ui/empty-state';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { EntryRestoreFeedback, EntryUndoForm } from './entry-undo';
import { ContinueSection, useContinueRefresh } from '../continue/continue';
import { LibraryNavigation } from '../workspace/library-nav';
import { assetShelfHref, visibleAssetSubjects } from '../asset-shelf';
import { AssetOffers } from '../../economy/library-offers';
import { WishList } from '../wish-list';
import { matchesPinsOrigin, readLibraryNavigationPage, type LibraryNavigationRead } from '../workspace/pins-read';
import { useCurrentLibraryNavigation, useLibraryReadOrigin } from '../workspace/pins-current';
import { readContinueEntries, type ContinueEntry, type ContinueView } from '../continue/continue-read';
import type { LibraryRestoreReceipt, LibraryRestoreResult, PersonalLibraryView } from './entries-read';
import { Exposure } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import { PageHeading } from '../../shell/page-heading';
import { LibrarySignInLink } from '../page-status';
import {
  explicitShelfDisplay,
  shelfHref,
  shelfTitleFilter,
  shelfSort,
  type ShelfDisplay,
  type ShelfPresentationIntent,
} from './shelf-params';
import type { ShelfPresentationResolution } from './shelf-preferences';
import { ShelfEntries, ShelfScoreUnavailable } from './shelf-view';
import { useShelfSortReturn } from './shelf-return';
import { LibraryWorkspace } from '../workspace/panes';
import { LibrarySections } from '../workspace/sections';
import { DisplayControls, SortControls, PresentationNotice, EntriesFirstPage } from './entries-current';
import { useHydrated, shelfMutationLease, type ShelfMutationLease } from './shelf-rows';
import { LabelShelfEntries } from './shelf-view';
import type { LabelShelfPageData } from './label-shelf-read';
import { SubjectLabelNotice } from '../subject-labels.tsx';
import { ShelfTypes } from './shelf-types';
import { SaveQueryLink } from '../collections/editor/rules/save-query';
import { admitSavedQuerySelection } from '../collections/editor/rules/saved-query-editor/selection';
import { ShelfTitlePreparation } from './shelf-title-preparation';
import { ShelfScorePreparation } from './shelf-score-preparation';

import {
  ShelfImportLinks,
  ShelfSummaryCount,
  ShelfStateFilter,
  ShelfSummaryNotice,
  ShelfSummaryFirstUseLinks,
  shelfSummaryFirstUse,
  type ShelfSummaryPresentation,
} from './shelf-summary-view';

import type { EntriesWindowControls } from './entries-window-navigation';

type Display = ShelfDisplay;
const TaskReview = lazy(() => import('./task-review'));

const shelfRecoveryAction = buttonVariants({
  variant: 'outline',
  className: 'ui-control',
});

/** A failed shortcut read can be retried without replacing shelf rows, pins or the current window. */
function ShelfCollectionRecovery({
  href,
  isCurrent,
  source,
  children,
}: {
  href: string;
  isCurrent: (() => boolean) | undefined;
  source: LibraryNavigationRead;
  children: (read: LibraryNavigationRead, notice?: ReactNode) => ReactNode;
}) {
  const origin = useLibraryReadOrigin(href);
  const noticeId = useId();
  const pending = useRef<(() => boolean) | null>(null);
  const [attempt, setAttempt] = useState<{
    current: () => boolean;
    result?: Pick<LibraryNavigationRead, 'collections' | 'collectionsState'>;
  }>();
  const active = attempt?.current() ? attempt : undefined;
  const loading = !!active && !active.result;
  const read = active?.result ?? source;
  const current = () => origin.collectionsCurrent() && (isCurrent?.() ?? true);

  async function retry(trigger: HTMLButtonElement) {
    const subject = origin.subject;
    if (!subject || loading || !trigger.isConnected || !origin.mounted() || !current() || pending.current?.()) return;
    const live = () => origin.mounted() && current();
    pending.current = live;
    setAttempt({ current: live });
    try {
      const value = await readLibraryNavigationPage({ data: { limit: 8, pins: false, collections: true } });
      if (!live()) return;
      if (!matchesPinsOrigin(value.origin, subject, 8)) throw new Error('Unaccepted shelf Collections read');
      if (value.collectionsState === 'loaded' && document.activeElement === trigger) {
        trigger.closest('header')?.querySelector('h1')?.focus({ preventScroll: true });
      }
      setAttempt({
        current: live,
        result: { collections: value.collections, collectionsState: value.collectionsState ?? 'unavailable' },
      });
    } catch {
      if (live()) setAttempt({ current: live, result: { collections: [], collectionsState: 'unavailable' } });
    } finally {
      if (pending.current === live) pending.current = null;
    }
  }

  if (!origin.hydrated || !current()) return children(source);
  if (read.collectionsState === 'loaded') return children({ ...read, pins: source.pins });
  return children(
    { ...source, collections: [], collectionsState: loading ? 'preparing' : (read.collectionsState ?? 'unavailable') },
    <div className="flex min-w-0 basis-full flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <p role="status" id={noticeId} className="min-w-0 text-muted-foreground wrap-anywhere">
        {loading
          ? m.library_navigation_loading()
          : read.collectionsState === 'preparing'
            ? m.library_collections_preparing()
            : m.library_collections_unavailable()}
      </p>
      <Button
        type="button"
        variant="outline"
        className="ui-control"
        aria-describedby={noticeId}
        aria-disabled={loading}
        onClick={(event) => void retry(event.currentTarget)}
      >
        {m.library_collections_retry()}
      </Button>
    </div>,
  );
}

export type LabelShelfWindowLink = { href: string; onClick?: MouseEventHandler<HTMLAnchorElement> };
export type LabelShelfWindowLinks = {
  number?: number | undefined;
  visited?: (string | null)[];
  choose?: (position: string | null, control: HTMLButtonElement) => void;
  previous?: LabelShelfWindowLink;
  first?: LabelShelfWindowLink;
  next?: LabelShelfWindowLink;
  retry?: LabelShelfWindowLink;
};

function LabelShelfWindowActions({ links }: { links: LabelShelfWindowLinks }) {
  if (!links.previous && !links.first && !links.next && !links.retry) return null;
  return (
    <Pagination aria-label={m.library_labels_heading()}>
      <PaginationContent className="flex-wrap justify-center">
        {links.first && !links.visited?.includes(null) && links.first.href !== links.previous?.href && (
          <PaginationItem>
            <PaginationLink role="link" size="default" className="ui-control-sm" {...links.first}>
              {m.library_label_first_page()}
            </PaginationLink>
          </PaginationItem>
        )}
        {links.previous && (
          <PaginationItem>
            <PaginationLink role="link" size="default" className="ui-control-sm" {...links.previous}>
              {m.library_label_previous_page()}
            </PaginationLink>
          </PaginationItem>
        )}
        {links.number && <VisitedPages current={links.number} visited={links.visited} choose={links.choose} />}
        {links.next && (
          <PaginationItem>
            <PaginationLink role="link" size="default" className="ui-control-sm" {...links.next}>
              {m.library_next_page()}
            </PaginationLink>
          </PaginationItem>
        )}
        {links.retry && (
          <PaginationItem>
            <PaginationLink role="link" size="default" className="ui-control-sm" {...links.retry}>
              {m.library_label_retry_page()}
            </PaginationLink>
          </PaginationItem>
        )}
      </PaginationContent>
    </Pagination>
  );
}

export function PersonalLibraryPage({
  page,
  windowControls,
  windowRetry,
  presentation,
  summary,
  locale,
  display,
  cursor,
  savedChapters,
  continueEntries,
  continueState,
  undo,
  restore,
  csrfToken,
  acceptedNavigation,
  originatingLease,
  continueRead,
  continueCurrent,
  continueScope,
  titlePreparation,
  scorePreparation,
  entriesAdmitted = true,
  continueAdmitted = true,
  isCurrent,
}: {
  page: PersonalLibraryView;
  windowControls?: EntriesWindowControls;
  windowRetry?: ReactNode;
  presentation?: ShelfPresentationResolution;
  summary?: ShelfSummaryPresentation;
  locale: string;
  display: Display;
  cursor?: string;
  savedChapters?: ReactNode;
  continueEntries?: ContinueEntry[];
  continueState?: ContinueView;
  undo?: LibraryRestoreReceipt;
  restore?: LibraryRestoreResult;
  csrfToken?: string | null;
  acceptedNavigation?: LibraryNavigationRead;
  originatingLease?: ShelfMutationLease;
  continueRead?: (position?: string) => Promise<Exclude<ContinueView, { state: 'unknown' }>>;
  continueCurrent?: () => boolean;
  continueScope?: string;
  titlePreparation?: {
    prepare: (key: string) => Promise<import('./personal-library-server').ShelfTitlePreparationReceipt>;
    refresh: () => Promise<void>;
  };
  scorePreparation?: {
    prepare: (key: string) => Promise<import('./personal-library-server').ShelfScorePreparationReceipt>;
    refresh: () => Promise<void>;
  };
  entriesAdmitted?: boolean;
  continueAdmitted?: boolean;
  isCurrent?: () => boolean;
}) {
  const hydrated = useHydrated();
  // Keep the write lease while a predicate replaces rows or temporarily shows no matches.
  const [fallbackLease] = useState(shelfMutationLease);
  const [reviewOpen, showReview] = useState(false);
  const organize = useRef<HTMLButtonElement>(null);
  const statusFile = useStatusFile(organize);
  const results = useRef<HTMLElement>(null);
  const rememberSort = useShelfSortReturn(results, isCurrent);
  const mutationLease = originatingLease ?? fallbackLease;
  const navigation = useCurrentLibraryNavigation(
    locale,
    8,
    JSON.stringify(page.signedIn ? [page.type, page.state, cursor, page.sort] : [cursor]),
    acceptedNavigation === undefined,
  );
  const currentNavigation = acceptedNavigation ?? navigation.data;
  const readContinue = useCallback((position?: string) => readContinueEntries({ data: { cursor: position } }), []);
  const resume = useContinueRefresh(continueState, continueRead ?? readContinue, continueScope ?? locale);
  const currentContinue = continueState ? resume.result : undefined;
  // An unavailable read only recovers on request. Keep its empty answer and keyboard focus in place.
  const continueAbsent =
    continueState?.state !== 'unavailable' &&
    currentContinue?.state === 'loaded' &&
    currentContinue.entries.length === 0 &&
    currentContinue.next === null;

  if (!page.signedIn)
    return (
      <div className="container mx-auto max-w-7xl px-4 py-8">
        <PageHeading>{m.library_heading()}</PageHeading>
        <LibrarySignInLink pathname={`/${locale}/library`} />
      </div>
    );
  const sort = page.sort ?? shelfSort(page);
  const filterSort = page.sortExplicit ? sort : undefined;
  const effectiveCursor = page.cursorReset ? undefined : cursor;
  const typeSearch = page.type ? { type: page.type } : {};
  const intent: ShelfPresentationIntent = presentation?.intent ?? {
    ...typeSearch,
    ...(page.state ? { state: page.state } : {}),
    ...(filterSort ?? {}),
    ...explicitShelfDisplay(display),
    ...(effectiveCursor ? { cursor: effectiveCursor } : {}),
  };
  const firstPage: ShelfPresentationIntent = { ...intent };
  delete firstPage.cursor;
  delete firstPage.page;
  const numbered = page.navigation;
  const pageNumber = numbered && numbered.page > 1 ? numbered.page : undefined;
  const expired = numbered && numbered.page > Math.max(1, numbered.through);
  const position = numbered?.page ?? windowControls?.number;
  const pageDescription =
    numbered && !expired && numbered.pages > 0
      ? m.library_window_of({ page: numbered.page, pages: numbered.pages })
      : position
        ? m.library_window_number({ page: position })
        : undefined;
  const pagination = (top: boolean) =>
    page.readState ? null : (
      <ShelfPagination
        top={top}
        next={page.next}
        controls={windowControls}
        locale={locale}
        first={firstPage}
        navigation={numbered}
      />
    );
  const currentHref = shelfHref(locale, {
    ...firstPage,
    ...(pageNumber ? { page: String(pageNumber) } : {}),
    cursor: effectiveCursor,
  });
  const saveQuerySearch = new URL(shelfHref(locale, firstPage), 'https://rezics.local').searchParams;
  const saveQuerySelection = admitSavedQuerySelection({
    ...(page.type ? { type: page.type } : {}),
    search: saveQuerySearch,
  });
  const clearTypeView: ShelfPresentationIntent = { ...firstPage };
  delete clearTypeView.type;
  const clearTypeHref = shelfHref(locale, clearTypeView);
  const clearStateView: ShelfPresentationIntent = { ...firstPage };
  delete clearStateView.state;
  const clearStateHref = shelfHref(locale, clearStateView);
  const typeLabel = page.typeLabel ?? m.library_type_unnamed();
  const titleTerm = firstPage.titleContains ?? firstPage.titlePrefix;
  const currentFilterSort = titleTerm ? { ...sort, ...shelfTitleFilter(firstPage) } : filterSort;
  const firstUse = !titleTerm && entriesAdmitted && shelfSummaryFirstUse(summary?.page, page, effectiveCursor);
  const emptyPage = !page.readState && page.entries.length === 0;
  const windowEmpty = Boolean(pageNumber || effectiveCursor || page.next || numbered?.sparse);
  const unfilteredStart = !titleTerm && !windowEmpty && !page.type && !page.state;
  const single =
    unfilteredStart &&
    !page.readState &&
    page.entries.length === 1 &&
    summary?.page.state === 'loaded' &&
    summary.page.summary.tabs.all.total === 1;
  const shelfDisplay: Display =
    (single || !!page.gameScope) &&
    display.layoutSource === 'application' &&
    !display.layoutExplicit &&
    !display.sizeExplicit &&
    !display.columnsExplicit &&
    presentation?.sources.size !== 'saved' &&
    presentation?.sources.columns !== 'saved'
      ? { ...display, layout: 'list' }
      : display;
  const offerBooks =
    entriesAdmitted &&
    emptyPage &&
    page.type === 'schema:Book' &&
    !page.state &&
    !titleTerm &&
    !cursor &&
    !page.cursorReset &&
    !windowEmpty;
  const offerDiscovery = entriesAdmitted && emptyPage && unfilteredStart;
  const showFilterRecovery = emptyPage && !windowEmpty && !unfilteredStart;
  const heading = page.state
    ? m.library_tracked_entries_state({ status: page.stateLabel ?? m.library_other() })
    : page.gameScope
      ? m.library_playlog()
      : m.library_tracked_entries();
  const landing = !titleTerm && !pageNumber && !effectiveCursor && !page.type && !page.state;
  const activity =
    continueAbsent || !continueAdmitted ? null : (
      <ContinueSection
        {...(currentContinue ? { state: currentContinue } : continueEntries ? { entries: continueEntries } : {})}
        onRetry={() => {
          if (continueCurrent?.() ?? true) void resume.refresh();
        }}
        busy={resume.busy}
        locale={locale}
        density="small"
        shelfPreview
      />
    );
  const recent =
    !continueAdmitted || continueAbsent
      ? undefined
      : currentContinue
        ? currentContinue.state === 'loaded'
          ? currentContinue.entries
          : undefined
        : continueEntries;
  const organization = (close?: () => void) => (
    <div className="ui-menu-list min-w-0">
      {landing ? (
        <Exposure operation="progress_session.list">
          <a className="ui-menu-row md:hidden" href={`/${locale}/library/continue#account-bookmarks`}>
            {m.book_reader_bookmarks()}
          </a>
        </Exposure>
      ) : null}
      {!offerDiscovery ? (
        <a className="ui-menu-row min-[24rem]:hidden" href={`/${locale}/catalogue`}>
          {m.library_browse()}
        </a>
      ) : null}
      <Exposure operation="library_label.list">
        <a className="ui-menu-row" href={`/${locale}/library/labels`}>
          {m.library_nav_labels()}
        </a>
      </Exposure>
      <Exposure operation="copy.list">
        <a className="ui-menu-row" href={`/${locale}/library/copies`}>
          {m.library_copy_heading()}
        </a>
      </Exposure>
      <a className="ui-menu-row" href={assetShelfHref(locale)}>
        {m.library_asset_library()}
      </a>
      <a className="ui-menu-row" href={`/${locale}/library/records`}>
        {m.library_records()}
      </a>
      {entriesAdmitted && !titleTerm && !page.readState && page.entries.length ? (
        <ManageRecordVisibility
          menu
          selection={{ kind: 'tracked', audience: 'all', ...(page.state ? { state: page.state } : {}) }}
        />
      ) : null}
      {offerDiscovery ? null : <ShelfImportLinks locale={locale} menu />}
      {close && entriesAdmitted && !page.readState && statusFile && (
        <button
          type="button"
          className="ui-menu-row"
          aria-haspopup="dialog"
          onClick={() => {
            close();
            statusFile.open();
          }}
        >
          {m.ai_handoff_status_file()}
        </button>
      )}
      {close && entriesAdmitted && (
        <button
          type="button"
          className="ui-menu-row"
          aria-haspopup="dialog"
          onClick={() => {
            close();
            if (isCurrent?.() ?? true) showReview(true);
          }}
        >
          {m.library_task_review_title()}
        </button>
      )}
      <a className="ui-menu-row border-t" href={`/${locale}/settings#shelf`}>
        {m.settings_shelf_heading()}
      </a>
      {presentation ? (
        <details>
          <NativeDisclosureSummary className="ui-menu-row">{m.library_shelf_view_details()}</NativeDisclosureSummary>
          <div className="max-w-xs px-3 py-2">
            <PresentationNotice display={shelfDisplay} presentation={presentation} />
          </div>
        </details>
      ) : null}
    </div>
  );
  const displayControls =
    page.entries.length > 0 ? (
      <Exposure operation="library_entry.list">
        <DisplayControls
          {...typeSearch}
          {...(page.state ? { state: page.state } : {})}
          locale={locale}
          display={shelfDisplay}
          {...(presentation ? { presentation } : {})}
          {...(isCurrent ? { isCurrent } : {})}
          tableAvailable
          {...(currentFilterSort ? { filterSort: currentFilterSort } : {})}
          {...(effectiveCursor ? { cursor: effectiveCursor } : {})}
        />
      </Exposure>
    ) : null;
  const filters = (
    <div
      data-shelf-filters
      className="flex min-w-0 flex-wrap items-center gap-1 @max-3xl/toolbar:me-auto"
      role="group"
      aria-label={m.library_shelf_filters()}
    >
      {entriesAdmitted ? (
        <div className={cn('flex min-w-0 max-w-full items-center rounded-md', page.state && activeFilterClass)}>
          <ShelfStateFilter
            interactive={hydrated}
            summary={titleTerm ? undefined : summary}
            locale={locale}
            view={firstPage}
            stateLabel={page.stateLabel}
            filterLabels={page.filterLabels}
          />
          {!showFilterRecovery && page.state ? (
            <a
              href={clearStateHref}
              className="ui-touch-target inline-flex size-8 shrink-0 items-center justify-center rounded-md hover:bg-destination/10 focus-visible:outline-2 focus-visible:outline-destination"
            >
              <span className="sr-only">{m.library_clear_state()}</span>
              <XIcon aria-hidden className="size-4" />
            </a>
          ) : null}
        </div>
      ) : null}
      <div
        className={cn('flex min-w-0 max-w-full items-center rounded-md empty:hidden', page.type && activeFilterClass)}
      >
        <ShelfTypes
          key={`${locale}:${page.type ?? ''}`}
          locale={locale}
          view={intent}
          {...(page.typeLabel ? { typeLabel: page.typeLabel } : {})}
        />
        {!showFilterRecovery && page.type ? (
          <a
            href={clearTypeHref}
            className="ui-touch-target inline-flex size-8 shrink-0 items-center justify-center rounded-md hover:bg-destination/10 focus-visible:outline-2 focus-visible:outline-destination"
          >
            <span className="sr-only">{m.library_type_clear()}</span>
            <XIcon aria-hidden className="size-4" />
          </a>
        ) : null}
      </div>
      {!titleTerm && (page.type || page.state) ? (
        <Exposure operation="collection.create">
          {saveQuerySelection.state === 'invalid' ? (
            <DocumentMenu
              interactive={hydrated}
              title={m.library_shelf_save_limit()}
              label={
                <>
                  <BookmarkXIcon aria-hidden />
                  <span className="sr-only @5xl/toolbar:not-sr-only">{m.library_shelf_save_limit()}</span>
                </>
              }
            >
              <SaveQueryLink id="library" selection={saveQuerySelection} />
            </DocumentMenu>
          ) : (
            <SaveQueryLink id="library" selection={saveQuerySelection} />
          )}
        </Exposure>
      ) : null}
    </div>
  );
  const scope = (
    <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-x-3">
      <div className="flex min-w-0 flex-wrap items-baseline">
        <h2
          tabIndex={-1}
          id="tracked-entries-heading"
          aria-describedby={pageDescription ? 'tracked-entries-position' : undefined}
          className={
            firstUse
              ? 'sr-only group-has-[[data-shelf-resume]>section]/library:not-sr-only group-has-[[data-shelf-resume]>section]/library:text-lg group-has-[[data-shelf-resume]>section]/library:font-semibold'
              : `${landing ? 'scroll-mt-40' : 'scroll-mt-20'} text-lg font-semibold tracking-tight max-[23rem]:text-[15px]`
          }
        >
          {heading}
        </h2>
        {pageDescription ? (
          <span id="tracked-entries-position" className="sr-only">
            {pageDescription}
          </span>
        ) : null}
        {summary && !titleTerm && !page.state && !firstUse ? (
          <ShelfSummaryCount page={summary.page} locale={locale} />
        ) : null}
      </div>
      {!page.readState && (expired || page.entries.length > 0) ? pagination(true) : null}
    </div>
  );
  const toolbar = (selection: ReactNode) => {
    const sortControls = !emptyPage ? (
      <SortControls
        locale={locale}
        first={firstPage}
        sort={sort}
        onSort={() => rememberSort('menu')}
        {...(isCurrent ? { isCurrent } : {})}
      />
    ) : null;

    return (
      <>
        <ListToolbar
          label={heading}
          scopeClassName="max-lg:w-full max-lg:mb-0.5"
          className="max-[23rem]:gap-x-0.5"
          scope={scope}
          filters={firstUse ? null : filters}
          sort={sortControls}
          view={displayControls}
          actions={selection}
        />
        {entriesAdmitted && page.gameScope && !page.readState && (
          <GameShelfNavigation locale={locale} view={firstPage} scope={page.gameScope} />
        )}
        {entriesAdmitted && !firstUse && (
          <ShelfTitleSearch
            view={firstPage}
            locale={locale}
            direction={sort.orderBy === 'title' ? sort.direction : 'asc'}
            isCurrent={isCurrent}
          />
        )}
        {page.cursorReset && !titleTerm ? <p role="status">{m.library_sort_restarted()}</p> : null}
        {numbered?.sparse ? (
          <p role="status" className="w-full text-sm text-muted-foreground">
            {m.library_window_sparse()}
          </p>
        ) : null}
        {numbered && numbered.through < numbered.pages ? (
          <p className="w-full text-center text-sm text-muted-foreground">
            {m.library_window_direct_limit({ last: numbered.through })}
          </p>
        ) : null}
      </>
    );
  };
  function destinations(read: LibraryNavigationRead, notice?: ReactNode) {
    return (
      <>
        <ActionBar
          label={m.library_heading()}
          className="gap-x-1 [&>div:first-child]:flex-1 [&>div:first-child]:flex-nowrap [&>div:first-child]:gap-1"
          context={
            <>
              <PageHeading tabIndex={-1} className="sr-only">
                {m.library_heading()}
              </PageHeading>
              <LibraryNavigation
                resume={recent?.slice(0, 8)}
                besideTitle
                current="tracked"
                currentHref={currentHref}
                locale={locale}
                pins={read.pins}
                collections={read.collections}
                collectionsState={read.collectionsState ?? 'loaded'}
                showCollectionsNotice={notice === undefined}
                collectionsCount={
                  summary?.page.state === 'loaded' && (!read.collectionsState || read.collectionsState === 'loaded') ? (
                    <Exposure operation="collection.list">
                      <ShelfSummaryCount page={summary.page} locale={locale} bucket="collections" />
                    </Exposure>
                  ) : null
                }
              />
              <LibrarySections active="shelf" currentHref={currentHref} locale={locale} />
              <span title={m.library_shelf_private()} className="hidden text-muted-foreground @3xl/toolbar:block">
                <LockKeyholeIcon className="size-3.5" aria-hidden />
                <span className="sr-only">{m.library_shelf_private()}</span>
              </span>
            </>
          }
        >
          {landing && (
            <Exposure operation="progress_session.list">
              <a
                href={`/${locale}/library/continue#account-bookmarks`}
                title={m.book_reader_bookmarks()}
                className={buttonVariants({
                  variant: 'ghost',
                  size: 'sm',
                  className: 'ui-control-sm max-md:hidden @max-3xl/toolbar:px-0',
                })}
              >
                <BookMarkedIcon aria-hidden />
                <span className="@max-3xl/toolbar:sr-only">{m.book_reader_bookmarks()}</span>
              </a>
            </Exposure>
          )}
          {hydrated ? (
            <Menu
              closeOnNavigation
              title={m.library_shelf_organize()}
              trigger={
                <Button
                  ref={organize}
                  className="ui-control-sm max-[28rem]:px-0"
                  variant="ghost"
                  size="sm"
                  title={m.library_shelf_organize()}
                >
                  <FolderCogIcon aria-hidden className="min-[28rem]:hidden" />
                  <span className="max-[28rem]:sr-only">{m.library_shelf_organize()}</span>
                  <ChevronDownIcon aria-hidden className="max-[28rem]:hidden" />
                </Button>
              }
              content={organization}
            />
          ) : (
            <DocumentMenu title={m.library_shelf_organize()}>{organization()}</DocumentMenu>
          )}
          {hydrated && <WishList locale={locale} compact />}
          {offerDiscovery ? null : (
            <a
              href={`/${locale}/catalogue`}
              title={m.library_browse()}
              className={buttonVariants({ size: 'sm', className: 'ui-control-sm max-[24rem]:hidden' })}
            >
              <CompassIcon aria-hidden />
              <span className="max-md:sr-only">{m.library_browse()}</span>
            </a>
          )}
        </ActionBar>
        {notice}
      </>
    );
  }
  return (
    <LibraryWorkspace
      className="group/library mx-auto w-full min-w-0 max-w-7xl space-y-1.5 md:space-y-3"
      data-personal-library-page
      header={
        <header className="min-w-0 space-y-2 border-b">
          {currentNavigation.collectionsState === 'unavailable' ||
          (acceptedNavigation && currentNavigation.collectionsState === 'preparing') ? (
            <ShelfCollectionRecovery href={currentHref} isCurrent={isCurrent} source={currentNavigation}>
              {destinations}
            </ShelfCollectionRecovery>
          ) : (
            destinations(currentNavigation)
          )}
        </header>
      }
    >
      {hydrated && entriesAdmitted && (
        <ResponsiveDialog
          open={reviewOpen}
          onOpenChange={showReview}
          title={m.library_task_review_title()}
          description={m.library_task_review_subtitle()}
          closeLabel={m.library_destination_close()}
          finalFocus={() => organize.current ?? false}
          className="sm:max-w-xl"
        >
          {reviewOpen && (
            <Suspense fallback={<p role="status">{m.discovery_loading()}</p>}>
              <TaskReview key={currentHref} current={isCurrent ?? (() => true)} />
            </Suspense>
          )}
        </ResponsiveDialog>
      )}
      {undo ? <EntryUndoForm undo={undo} locale={locale} csrfToken={csrfToken ?? null} returnTo={currentHref} /> : null}
      {restore ? <EntryRestoreFeedback restore={restore} locale={locale} /> : null}
      {summary && !titleTerm ? <ShelfSummaryNotice summary={summary} /> : null}
      <section
        ref={results}
        hidden={!entriesAdmitted}
        aria-labelledby="tracked-entries-heading"
        className="min-w-0 space-y-1 md:space-y-2"
      >
        {page.readState ? toolbar(null) : null}
        {page.readState ? (
          <div className="space-y-3" data-shelf-recovery>
            {page.readState === 'score-unavailable' ? (
              <ShelfScoreUnavailable locale={locale} view={firstPage} />
            ) : page.readState === 'preparing' && sort.orderBy === 'personalScore' && scorePreparation ? (
              <div className="flex flex-col items-start gap-3">
                <ShelfScorePreparation
                  isCurrent={isCurrent ?? (() => true)}
                  prepare={scorePreparation.prepare}
                  refresh={scorePreparation.refresh}
                />
                <EntriesFirstPage locale={locale} view={firstPage} />
              </div>
            ) : page.readState === 'preparing' && sort.orderBy === 'title' && titlePreparation ? (
              <div className="flex flex-col items-start gap-3">
                <ShelfTitlePreparation
                  isCurrent={isCurrent ?? (() => true)}
                  prepare={titlePreparation.prepare}
                  refresh={titlePreparation.refresh}
                />
                {!titleTerm || effectiveCursor ? <EntriesFirstPage locale={locale} view={firstPage} /> : null}
              </div>
            ) : (
              <div className="flex flex-col items-start gap-3">
                <p role={page.readState === 'preparing' ? 'status' : 'alert'}>
                  {page.readState === 'closed'
                    ? m.platform_closed_message()
                    : page.readState === 'denied'
                      ? m.library_sort_denied()
                      : page.readState === 'preparing'
                        ? m.library_sort_preparing()
                        : m.error_message()}
                </p>
                {!titleTerm || effectiveCursor ? <EntriesFirstPage locale={locale} view={firstPage} /> : null}
              </div>
            )}
            {windowRetry}
          </div>
        ) : (
          <ShelfEntries
            statusFile={statusFile}
            {...(pageNumber ? { pageNumber } : {})}
            paginationEnd={!expired && (!page.entries.length || page.entries.length > 4) ? pagination(false) : null}
            toolbar={toolbar}
            rememberSort={rememberSort}
            key={JSON.stringify([
              pageNumber,
              firstPage.titleContains,
              firstPage.titlePrefix,
              page.type,
              page.state,
              sort.orderBy,
              sort.direction,
              effectiveCursor,
            ])}
            mutationLease={mutationLease}
            {...(titlePreparation || scorePreparation
              ? { refreshEntries: (scorePreparation ?? titlePreparation)!.refresh }
              : {})}
            {...(page.scoreQuestion ? { scoreQuestion: page.scoreQuestion } : {})}
            {...(page.viewerFacts ? { viewerFacts: page.viewerFacts } : {})}
            {...(isCurrent ? { isCurrent } : {})}
            {...typeSearch}
            sort={sort}
            {...(currentFilterSort ? { filterSort: currentFilterSort } : {})}
            {...(page.state ? { state: page.state } : {})}
            entries={page.entries}
            {...(effectiveCursor ? { cursor: effectiveCursor } : {})}
            locale={locale}
            {...shelfDisplay}
            empty={
              expired ? null : windowEmpty ? (
                <ResultEmptyState
                  locale={locale}
                  title={m.library_entries_page_empty()}
                  actions={
                    !effectiveCursor || windowControls?.first ? null : (
                      <EntriesFirstPage locale={locale} view={firstPage} />
                    )
                  }
                />
              ) : offerBooks ? (
                <EmptyBookShelf locale={locale} typeLabel={typeLabel}>
                  <a href={clearTypeHref} className={shelfRecoveryAction}>
                    {m.library_type_clear()}
                  </a>
                </EmptyBookShelf>
              ) : firstUse ? (
                <EmptyState
                  headingLevel={3}
                  role="status"
                  icon={<BookMarkedIcon />}
                  title={m.library_empty_title()}
                  className="group-has-[[data-shelf-resume]>section]/library:min-h-0 group-has-[[data-shelf-resume]>section]/library:p-0! group-has-[[data-shelf-resume]>section]/library:[&_[data-slot=empty-header]]:hidden"
                  actions={<ShelfSummaryFirstUseLinks locale={locale} />}
                />
              ) : (
                <EmptyState
                  headingLevel={3}
                  role="status"
                  title={
                    titleTerm
                      ? m.library_title_no_match()
                      : page.type
                        ? m.library_type_empty_title({ type: typeLabel })
                        : page.state
                          ? m.library_filter_empty_title({ status: page.stateLabel ?? m.library_other() })
                          : m.library_entries_page_empty()
                  }
                  {...(unfilteredStart ? { description: m.library_empty_description() } : {})}
                  actions={
                    offerDiscovery ? (
                      <ShelfSummaryFirstUseLinks locale={locale} showGuidance={false} />
                    ) : (
                      <>
                        {page.type ? (
                          <a href={clearTypeHref} className={shelfRecoveryAction}>
                            {m.library_type_clear()}
                          </a>
                        ) : null}
                        {page.state ? (
                          <a href={clearStateHref} className={shelfRecoveryAction}>
                            {m.library_clear_state()}
                          </a>
                        ) : null}
                      </>
                    )
                  }
                />
              )
            }
          />
        )}
        {!page.readState ? windowRetry : null}
      </section>
      {landing ? (
        <div
          data-shelf-resume
          className="grid min-w-0 items-start gap-3 border-t py-3 empty:hidden md:grid-cols-2 md:gap-4 md:[&>section:only-child]:col-span-2"
        >
          {savedChapters}
          {activity}
        </div>
      ) : null}
      {landing || titleTerm ? null : activity}
    </LibraryWorkspace>
  );
}

/** One label's complete current page, with the same presentation controls and shelf tile primitives. */
export function LabelShelfPage({
  management,
  page,
  locale,
  display,
  presentation,
  currentCursor,
  retryHref,
  windowLinks,
  isCurrent,
  canUnassign,
}: {
  management?: ReactNode;
  page: LabelShelfPageData;
  locale: string;
  display: Display;
  presentation?: ShelfPresentationResolution;
  currentCursor?: string | null;
  retryHref?: string;
  windowLinks?: LabelShelfWindowLinks;
  isCurrent?: () => boolean;
  canUnassign?: () => boolean;
}) {
  const view = (label: string): ShelfPresentationIntent =>
    presentation?.intent ?? { label, ...explicitShelfDisplay(display) };
  const firstHref = (label: string) => {
    const { cursor: _cursor, ...first } = view(label);
    return shelfHref(locale, first);
  };
  const linksFor = (label: string, next: string | null): LabelShelfWindowLinks =>
    windowLinks ?? {
      ...(currentCursor ? { first: { href: firstHref(label) } } : {}),
      ...(next ? { next: { href: shelfHref(locale, { ...view(label), cursor: next }) } } : {}),
    };
  if (page.state === 'cursor-rejected') {
    return (
      <div className="max-w-6xl space-y-6 text-foreground">
        <PageHeading>{m.library_labels_heading()}</PageHeading>
        <p role="alert">{m.library_label_cursor_rejected()}</p>
        {windowLinks ? (
          <LabelShelfWindowActions links={windowLinks} />
        ) : retryHref || currentCursor ? (
          <LabelShelfWindowActions
            links={{
              ...(currentCursor ? { first: { href: firstHref(page.labelId) } } : {}),
              ...(retryHref ? { retry: { href: retryHref } } : {}),
            }}
          />
        ) : (
          <EntriesFirstPage locale={locale} view={view(page.labelId)} />
        )}
      </div>
    );
  }
  if (page.state === 'unavailable' || page.state === 'denied' || page.state === 'preparing')
    return (
      <div className="max-w-6xl space-y-6 text-foreground">
        <PageHeading>{m.library_labels_heading()}</PageHeading>
        <p role={page.state === 'unavailable' ? 'alert' : 'status'}>
          {page.state === 'preparing'
            ? m.library_labels_preparing()
            : page.state === 'denied'
              ? m.library_labels_denied()
              : m.library_subject_label_unavailable()}
        </p>
        {windowLinks ? <LabelShelfWindowActions links={windowLinks} /> : null}
        <a href={`/${encodeURIComponent(locale)}/library/labels`}>{m.library_labels_heading()}</a>
      </div>
    );
  if (page.state === 'closed')
    return (
      <div className="max-w-6xl space-y-6 text-foreground">
        <PageHeading>{m.library_heading()}</PageHeading>
        <p role="status">{m.library_label_shelf_closed()}</p>
      </div>
    );
  if (page.state === 'signed-out')
    return (
      <div className="max-w-6xl space-y-6 text-foreground">
        <PageHeading>{m.library_heading()}</PageHeading>
        <LibrarySignInLink pathname={`/${locale}/library`} />
      </div>
    );
  const { label: _label, cursor: _cursor, ...libraryView } = view(page.label.id);
  const assetSubjects = page.csrfToken ? visibleAssetSubjects(page.entries) : [];
  return (
    <div className="mx-auto w-full min-w-0 max-w-7xl space-y-5 text-foreground" data-personal-label-shelf>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <PageHeading data-label-shelf-heading tabIndex={-1} className="scroll-mt-20">
          {page.label.name}
        </PageHeading>
        <nav aria-label={m.library_shelf_filters()} className="flex min-w-0 flex-wrap items-center gap-2">
          {management === undefined && (
            <Exposure operation="library_label.list">
              <a href={`/${locale}/library/labels`} className={buttonVariants({ variant: 'ghost' })}>
                {m.library_nav_labels()}
              </a>
            </Exposure>
          )}
          <a href={shelfHref(locale, libraryView)} className={buttonVariants({ variant: 'outline' })}>
            {m.library_heading()}
          </a>
        </nav>
      </header>
      {management !== undefined && (
        <div className="flex flex-wrap items-center justify-between gap-3" data-label-detail-count>
          <h2 className="text-sm text-muted-foreground">
            {m.library_labels_member_page_count({ count: page.entries.length })}
          </h2>
          {management}
        </div>
      )}
      <SubjectLabelNotice {...(page.labelResult !== undefined ? { result: page.labelResult } : {})} />
      {assetSubjects.length > 0 && page.csrfToken && (
        <AssetOffers locale={locale} subjects={assetSubjects} credential={page.csrfToken} />
      )}
      {page.entries.length ? (
        <>
          <DisplayControls
            locale={locale}
            display={display}
            label={page.label.id}
            {...(presentation ? { presentation } : {})}
            {...(isCurrent ? { isCurrent } : {})}
          />
          {page.entries.length > 4 ? <LabelShelfWindowActions links={linksFor(page.label.id, page.next)} /> : null}
          <LabelShelfEntries
            entries={page.entries}
            label={page.label}
            locale={locale}
            {...display}
            {...(canUnassign ? { isCurrent: canUnassign } : {})}
            {...(isCurrent ? { readIsCurrent: isCurrent } : {})}
            readObservation={page}
            csrfToken={page.csrfToken ?? null}
          />
        </>
      ) : currentCursor || page.next ? (
        <ResultEmptyState locale={locale} headingLevel={2} title={m.library_label_window_empty()} />
      ) : (
        <EmptyState title={m.library_label_shelf_empty()} role="status" />
      )}
      <LabelShelfWindowActions links={linksFor(page.label.id, page.next)} />
      {page.undo ? (
        <Exposure operation="library_label.unassign">
          <form
            data-label-undo
            method="post"
            action={shelfHref(
              locale,
              presentation?.intent ?? { label: page.label.id, ...explicitShelfDisplay(display) },
            )}
            onSubmit={(event) => {
              if (canUnassign && !canUnassign()) event.preventDefault();
            }}
          >
            <input type="hidden" name="intent" value="restore" />
            <input type="hidden" name="subjectId" value={page.undo.subjectId} />
            <input type="hidden" name="labelId" value={page.undo.labelId} />
            <input type="hidden" name="assignmentId" value={page.undo.assignmentId} />
            <input type="hidden" name="idempotencyKey" value={page.undoKey} />
            <input type="hidden" name="revision" value={page.undo.revision} />
            <input type="hidden" name="csrf_token" value={page.csrfToken ?? ''} />
            <Button className="ui-control-sm" type="submit" variant="outline" size="sm">
              {m.library_subject_label_undo()}
            </Button>
          </form>
        </Exposure>
      ) : null}
    </div>
  );
}
