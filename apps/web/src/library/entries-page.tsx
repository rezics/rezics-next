import { EmptyBookShelf } from '../books/catalogue/empty-shelf';
import { ShelfPagination, VisitedPages } from './shelf-pagination';
import { Pagination, PaginationContent, PaginationItem, PaginationLink } from '@rezics/ui/shadcn/pagination';
import { ShelfTitleSearch } from './shelf-title-search';
import { ResultEmptyState } from '../search/result-empty-state';
import { useCallback, useId, useRef, useState, type ReactNode, type MouseEventHandler } from 'react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Menu } from '@rezics/ui/menu';
import { ManageRecordVisibility } from './record-links';
import { BookMarkedIcon, ChevronDownIcon, CompassIcon, LockKeyholeIcon } from 'lucide-react';
import { EmptyState } from '@rezics/ui/empty-state';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { EntryRestoreFeedback, EntryUndoForm } from './entry-undo';
import { ContinueSection, useContinueRefresh } from './continue';
import { CurrentLibraryNavigation } from './library-nav';
import { assetShelfHref, visibleAssetSubjects } from './asset-shelf';
import { AssetOffers } from './asset-offers';
import { WishList } from './wish-list';
import { matchesPinsOrigin, readLibraryNavigationPage, type LibraryNavigationRead } from './pins-read';
import { useCurrentLibraryNavigation, useLibraryReadOrigin } from './pins-current';
import { readContinueEntries, type ContinueEntry, type ContinueView } from './continue-read';
import type { LibraryRestoreReceipt, LibraryRestoreResult, PersonalLibraryView } from './entries-read';
import { Exposure } from '../kernel/exposure';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import { LibrarySignInLink } from './page-status';
import {
  explicitShelfDisplay,
  shelfHref,
  shelfSort,
  type ShelfDisplay,
  type ShelfPresentationIntent,
} from './shelf-params';
import type { ShelfPresentationResolution } from './shelf-preferences';
import { ShelfEntries, ShelfScoreUnavailable } from './shelf-view';
import { DisplayControls, SortControls, EntriesFirstPage } from './entries-current';
import { useHydrated, shelfMutationLease, type ShelfMutationLease } from './shelf-rows';
import { LabelShelfEntries } from './shelf-view';
import type { LabelShelfPageData } from './label-shelf-read';
import { SubjectLabelNotice } from './subject-labels.tsx';
import { ShelfTypes } from './shelf-types';
import { SaveQueryLink } from './save-query';
import { admitSavedQuerySelection } from './saved-query-editor/selection';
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
  choose?: (position: string | null, control: HTMLSelectElement) => void;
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
  continueRead?: () => Promise<Exclude<ContinueView, { state: 'unknown' }>>;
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
  const mutationLease = originatingLease ?? fallbackLease;
  const navigation = useCurrentLibraryNavigation(
    locale,
    8,
    JSON.stringify(page.signedIn ? [page.type, page.state, cursor, page.sort] : [cursor]),
    acceptedNavigation === undefined,
  );
  const currentNavigation = acceptedNavigation ?? navigation.data;
  const readContinue = useCallback(() => readContinueEntries({ data: {} }), []);
  const resume = useContinueRefresh(continueState, continueRead ?? readContinue, continueScope ?? locale);
  const currentContinue = continueState ? resume.result : undefined;
  // Only a successful exhausted source establishes absence; readiness and failed reads remain visible.
  const continueAbsent =
    currentContinue?.state === 'loaded' && currentContinue.entries.length === 0 && currentContinue.next === null;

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
  const prefix = firstPage.titlePrefix;
  const firstUse = !prefix && entriesAdmitted && shelfSummaryFirstUse(summary?.page, page, effectiveCursor);
  const emptyPage = !page.readState && page.entries.length === 0;
  const windowEmpty = Boolean(pageNumber || effectiveCursor || page.next || numbered?.sparse);
  const unfilteredStart = !prefix && !windowEmpty && !page.type && !page.state;
  const single =
    unfilteredStart &&
    !page.readState &&
    page.entries.length === 1 &&
    summary?.page.state === 'loaded' &&
    summary.page.summary.tabs.all.total === 1;
  const shelfDisplay: Display =
    single &&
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
    !prefix &&
    !cursor &&
    !page.cursorReset &&
    !windowEmpty;
  const offerDiscovery = entriesAdmitted && emptyPage && unfilteredStart;
  const showFilterRecovery = emptyPage && !windowEmpty && !unfilteredStart;
  const heading = page.state
    ? m.library_tracked_entries_state({ status: page.stateLabel ?? m.library_other() })
    : m.library_tracked_entries();
  const landing = !prefix && !pageNumber && !effectiveCursor && !page.type && !page.state;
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
  const organization = (
    <div className="ui-menu-list min-w-0">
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
      {entriesAdmitted && !prefix && !page.readState && page.entries.length ? (
        <ManageRecordVisibility
          menu
          selection={{ kind: 'tracked', audience: 'all', ...(page.state ? { state: page.state } : {}) }}
        />
      ) : null}
      {offerDiscovery ? null : <ShelfImportLinks locale={locale} menu />}
    </div>
  );
  const sortControls = (
    <SortControls
      compact
      locale={locale}
      {...(page.state ? { state: page.state } : {})}
      display={shelfDisplay}
      sort={sort}
      {...(presentation ? { presentation } : {})}
      {...(isCurrent ? { isCurrent } : {})}
      {...typeSearch}
    />
  );
  const filters = (
    <div
      data-shelf-filters
      className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"
      role="group"
      aria-label={m.library_shelf_filters()}
    >
      {entriesAdmitted ? (
        <ShelfStateFilter
          interactive={hydrated}
          summary={prefix ? undefined : summary}
          locale={locale}
          view={firstPage}
          stateLabel={page.stateLabel}
          filterLabels={page.filterLabels}
        />
      ) : null}
      <ShelfTypes
        key={`${locale}:${page.type ?? ''}`}
        locale={locale}
        view={intent}
        {...(page.typeLabel ? { typeLabel: page.typeLabel } : {})}
      />
      {!showFilterRecovery && (page.type || page.state) ? (
        <div className="flex flex-wrap gap-3 text-sm" data-shelf-selected-filters>
          {page.type ? (
            <a href={clearTypeHref} className="ui-control content-center underline underline-offset-4">
              {m.library_type_clear()}
            </a>
          ) : null}
          {page.state ? (
            <a href={clearStateHref} className="ui-control content-center underline underline-offset-4">
              {m.library_clear_state()}
            </a>
          ) : null}
        </div>
      ) : null}
      {!prefix && (page.type || page.state) ? (
        <Exposure operation="collection.create">
          {saveQuerySelection.state === 'invalid' ? (
            <NativeDisclosure label={m.library_shelf_save_limit()}>
              <div className="max-w-prose text-sm text-muted-foreground">
                <SaveQueryLink id="library" selection={saveQuerySelection} />
              </div>
            </NativeDisclosure>
          ) : (
            <SaveQueryLink id="library" selection={saveQuerySelection} />
          )}
        </Exposure>
      ) : null}
    </div>
  );
  function destinations(read: LibraryNavigationRead, notice?: ReactNode) {
    return (
      <>
        <div className="flex min-w-0 items-center">
          <PageHeading tabIndex={-1} className="flex items-center gap-2 text-2xl md:text-3xl">
            <a href={`/${locale}/library`}>{m.library_heading()}</a>
            <LockKeyholeIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </PageHeading>
          <span className="sr-only">{m.library_shelf_private()}</span>
          <CurrentLibraryNavigation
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
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-1 md:gap-2">
          <Exposure operation="progress_session.list">
            <a
              href={`/${locale}/library/progress`}
              className={buttonVariants({ variant: 'ghost', size: 'sm', className: 'ui-control-sm max-md:hidden' })}
            >
              {m.library_progress_index_list_heading()}
            </a>
          </Exposure>
          {hydrated ? (
            <Menu
              closeOnNavigation
              title={m.library_shelf_organize()}
              trigger={
                <Button className="ui-control-sm" variant="outline" size="sm">
                  {m.library_shelf_organize()}
                  <ChevronDownIcon aria-hidden />
                </Button>
              }
              content={organization}
            />
          ) : (
            <NativeDisclosure label={m.library_shelf_organize()}>{organization}</NativeDisclosure>
          )}
          {hydrated && <WishList locale={locale} compact />}
          {offerDiscovery ? null : (
            <a
              href={`/${locale}/catalogue`}
              title={m.library_browse()}
              className={buttonVariants({ size: 'sm', className: 'ui-control-sm' })}
            >
              <CompassIcon aria-hidden />
              <span className="max-md:sr-only">{m.library_browse()}</span>
            </a>
          )}
        </div>
        {notice}
      </>
    );
  }
  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl space-y-3 md:space-y-4" data-personal-library-page>
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b pb-2 md:pb-4">
        {currentNavigation.collectionsState === 'unavailable' ||
        (acceptedNavigation && currentNavigation.collectionsState === 'preparing') ? (
          <ShelfCollectionRecovery href={currentHref} isCurrent={isCurrent} source={currentNavigation}>
            {destinations}
          </ShelfCollectionRecovery>
        ) : (
          destinations(currentNavigation)
        )}
      </header>
      {undo ? <EntryUndoForm undo={undo} locale={locale} csrfToken={csrfToken ?? null} returnTo={currentHref} /> : null}
      {restore ? <EntryRestoreFeedback restore={restore} locale={locale} /> : null}
      {landing ? (
        <div className="grid min-w-0 items-start gap-3 empty:hidden md:grid-cols-2 md:gap-4 md:[&>section:only-child]:col-span-2">
          {savedChapters}
          {activity}
        </div>
      ) : null}
      {summary && !prefix ? <ShelfSummaryNotice summary={summary} /> : null}
      <section
        hidden={!entriesAdmitted}
        aria-labelledby="tracked-entries-heading"
        className="min-w-0 space-y-2 md:space-y-3"
      >
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2">
          <div className="flex min-w-0 flex-wrap items-baseline">
            <h2
              tabIndex={-1}
              id="tracked-entries-heading"
              aria-describedby={pageDescription ? 'tracked-entries-position' : undefined}
              className={
                firstUse
                  ? 'sr-only'
                  : `${landing ? 'scroll-mt-40' : 'scroll-mt-20'} text-lg font-semibold tracking-tight`
              }
            >
              {heading}
            </h2>
            {pageDescription ? (
              <span id="tracked-entries-position" className="sr-only">
                {pageDescription}
              </span>
            ) : null}
            {summary && !prefix && !page.state && !firstUse ? (
              <ShelfSummaryCount page={summary.page} locale={locale} />
            ) : null}
          </div>
          {prefix ? (
            <a
              className="ui-control content-center underline underline-offset-4 text-sm"
              href={shelfHref(locale, { ...firstPage, direction: sort.direction === 'asc' ? 'desc' : 'asc' })}
            >
              {m.library_column_title()} {sort.direction === 'asc' ? 'A–Z' : 'Z–A'}
            </a>
          ) : !emptyPage && !single ? (
            sortControls
          ) : null}
        </div>
        {entriesAdmitted && !firstUse && (
          <ShelfTitleSearch
            view={firstPage}
            locale={locale}
            direction={sort.orderBy === 'title' ? sort.direction : 'asc'}
            isCurrent={isCurrent}
          />
        )}
        {page.readState ? filters : null}
        {page.cursorReset && !prefix ? <p role="status">{m.library_sort_restarted()}</p> : null}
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
                {!prefix || effectiveCursor ? <EntriesFirstPage locale={locale} view={firstPage} /> : null}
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
                {!prefix || effectiveCursor ? <EntriesFirstPage locale={locale} view={firstPage} /> : null}
              </div>
            )}
            {windowRetry}
          </div>
        ) : (
          <ShelfEntries
            {...(pageNumber ? { pageNumber } : {})}
            paginationEnd={!expired && (!page.entries.length || page.entries.length > 4) ? pagination(false) : null}
            pagination={
              <>
                {expired || page.entries.length ? pagination(true) : null}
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
            }
            filters={firstUse ? null : filters}
            compactSort={single && sortControls}
            displayControls={
              page.entries.length > 0 ? (
                <Exposure operation="library_entry.list">
                  <DisplayControls
                    compact
                    {...typeSearch}
                    {...(page.state ? { state: page.state } : {})}
                    locale={locale}
                    display={shelfDisplay}
                    {...(presentation ? { presentation } : {})}
                    {...(isCurrent ? { isCurrent } : {})}
                    tableAvailable
                    {...(prefix ? { filterSort: { ...sort, titlePrefix: prefix } } : filterSort ? { filterSort } : {})}
                    {...(effectiveCursor ? { cursor: effectiveCursor } : {})}
                  />
                </Exposure>
              ) : null
            }
            key={`${pageNumber ?? ''}:${prefix ?? ''}:${page.type ?? ''}:${page.state ?? 'all'}:${sort.orderBy}:${sort.direction}:${effectiveCursor ?? ''}`}
            mutationLease={mutationLease}
            {...(titlePreparation || scorePreparation
              ? { refreshEntries: (scorePreparation ?? titlePreparation)!.refresh }
              : {})}
            {...(page.scoreQuestion ? { scoreQuestion: page.scoreQuestion } : {})}
            {...(page.viewerFacts ? { viewerFacts: page.viewerFacts } : {})}
            {...(isCurrent ? { isCurrent } : {})}
            {...typeSearch}
            sort={sort}
            {...(prefix ? { filterSort: { ...sort, titlePrefix: prefix } } : filterSort ? { filterSort } : {})}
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
              ) : (
                <EmptyState
                  headingLevel={3}
                  role="status"
                  icon={firstUse ? <BookMarkedIcon /> : undefined}
                  title={
                    prefix
                      ? m.library_title_prefix_empty()
                      : page.type
                        ? m.library_type_empty_title({ type: typeLabel })
                        : page.state
                          ? m.library_filter_empty_title({ status: page.stateLabel ?? m.library_other() })
                          : firstUse
                            ? m.library_empty_title()
                            : m.library_entries_page_empty()
                  }
                  {...(unfilteredStart && !firstUse ? { description: m.library_empty_description() } : {})}
                  actions={
                    offerDiscovery ? (
                      <ShelfSummaryFirstUseLinks locale={locale} showGuidance={firstUse} />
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
      {landing || prefix ? null : activity}
    </div>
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
  const assetSubjects = visibleAssetSubjects(page.entries);
  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl space-y-5 text-foreground" data-personal-label-shelf>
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
            compact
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
