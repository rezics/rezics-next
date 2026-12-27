import { ManageRecordVisibility } from '../../record-links';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { CollectionReadingToolbar } from './collection-reading-toolbar';
import { CollectionFilteredActions } from './collection-filtered-actions';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react';
import { useRouter } from '@tanstack/react-router';
import { collectionFindTarget } from '../../../subject/collection-return';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { CoverSources } from '../../../shell/cover-credit';
import type { DynamicCollectionPage as DynamicCollectionPageData } from './dynamic-collection';
import type { DynamicMembersResult } from './collection-load';
import { CollectionFilterFeedback, CollectionFilters } from './collection-filters';
import { PinControlView, usePinControlActions } from '../../workspace/pin-control';
import { LibraryWorkspace } from '../../workspace/panes';
import { CollectionSections } from '../../workspace/collection-sections';
import { LibraryNavigation } from '../../workspace/library-nav';
import { useCurrentLibraryNavigation } from '../../workspace/pins-current';
import { CollectionFollow } from './collection-follow';
import { CollectionReadActions, CollectionReadMembers, CollectionReadingTools } from './collection-reading';
import { CollectionMembersStatus } from './collection-members-status';
import { copyCollectionMemberReference } from './collection-member-details';
import { collectionViewerProjection } from './collection-viewer/model';
import { CollectionHeader } from './collection-header';
import {
  isOrdinarySavedQuery,
  RuleEditLink,
  savedQueryResultsAddress,
  SavedQueryResultsContext,
} from './saved-query-results';
import { admitsCollectionOperation } from '../collection-records';
import { CollectionAccessState, CollectionDirectoryLink } from '../collection-access';
import { listsReturnTo } from '../directory/mine-collections-return';
import { SavedQueryManagement } from '../editor/saved-query-management';
import {
  SavedQueryPublicationAction,
  savedQueryPublicationActionClassName,
} from '../editor/publication/saved-query-publication';
import { publicationHref } from '../editor/publication/collection-publication-link';
import { useOperationAdmission } from '../../../kernel/exposure';
import { BuiltinCollectionMetadata } from '../../workspace/builtin-collection-metadata';
import { SavedFilterReviewEntry } from '../../saved-filter-review';
import type { ManagedSavedQuery } from '../editor/saved-query-management/controller';
import type { QueryKey } from '@tanstack/react-query';
import type { RulePage } from '../editor/rules/collection-rule-read';
import { DynamicRuleResultsReview } from '../editor/rules/dynamic-rule-review';
import type {
  ResultsCursor,
  ResultsWindowFocusHandoff,
  ResultsWindowMove,
  ResultsWindowView,
} from './saved-query-results-windows';

type DynamicResultsWindowNavigation = {
  view: (page: DynamicCollectionPageData) => ResultsWindowView;
  move: (
    page: DynamicCollectionPageData,
    target: ResultsCursor,
    movement: ResultsWindowMove,
    source?: HTMLElement,
  ) => boolean;
  admit: (page: DynamicCollectionPageData) => { changed: boolean; focus?: ResultsWindowFocusHandoff };
  fail: (page: DynamicCollectionPageData) => boolean;
  retireReplacement: (next: DynamicCollectionPageData) => void;
};

type DynamicCollectionPageProps = {
  page: DynamicCollectionPageData;
  search?: Record<string, string | string[]>;
  readMembers?: (id: string, cursor?: string) => Promise<DynamicMembersResult>;
  readCurrent?: (() => Promise<DynamicCollectionPageData>) | undefined;
  queryKey?: QueryKey | undefined;
  returnTo?: string | undefined;
  layout?: 'grid' | 'list' | undefined;
  viewerId?: string | null;
  readRule?: ((id: string) => Promise<RulePage>) | undefined;
  windowNavigation?: DynamicResultsWindowNavigation | undefined;
};

export function DynamicCollectionPage(props: DynamicCollectionPageProps) {
  const identity = JSON.stringify([props.page.id, props.page.cursor, props.search, props.viewerId, props.queryKey]);
  const [source, setSource] = useState({ page: props.page, identity, lifetime: 0 });
  const navigation = useCurrentLibraryNavigation(
    getLocale(),
    100,
    JSON.stringify([props.page.id, props.page.cursor, props.search]),
  );
  const pinActions = usePinControlActions({
    collectionId: props.page.id,
    pins: navigation.data.pins,
    mode: 'collection',
    origin: navigation.pinsOrigin,
  });
  // A newly observed loader object starts a page before any of its children render, even at the same URL.
  if (source.page !== props.page || source.identity !== identity) {
    if (source.page !== props.page && source.identity === identity)
      props.windowNavigation?.retireReplacement(props.page);
    setSource({ page: props.page, identity, lifetime: source.lifetime + 1 });
  }
  return (
    <DynamicCollectionPageLifetime
      key={source.lifetime}
      {...props}
      pins={navigation.data.pins}
      pinActions={pinActions}
      collections={navigation.data.collections}
    />
  );
}

function DynamicCollectionPageLifetime({
  page,
  readMembers,
  search,
  readCurrent,
  queryKey,
  returnTo,
  layout,
  viewerId = null,
  readRule: propsReadRule,
  windowNavigation,
  pins,
  pinActions,
  collections,
}: DynamicCollectionPageProps & {
  pins: NonNullable<DynamicCollectionPageData['pins']>;
  pinActions: ReturnType<typeof usePinControlActions>;
  collections: NonNullable<DynamicCollectionPageData['navigationCollections']>;
}) {
  const [current, setCurrent] = useState(page);
  const [retries, setRetries] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const [access, setAccess] = useState<'denied' | 'closed' | null>(null);
  const [observation, setObservation] = useState(0);
  const observed = useRef(0);
  const locked = useRef(false);
  const [explicitRetry, setExplicitRetry] = useState(false);
  const retryButton = useRef<HTMLButtonElement>(null);
  const resultNotice = useRef<HTMLParagraphElement>(null);
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const focusResult = useRef(false);
  const [windowObservation, setWindowObservation] = useState(0);
  // The route's reader closes over the originating filter; callback churn must not retarget a timer.
  const origin = useRef({ read: readMembers, id: page.id, cursor: page.cursor });
  const active = useRef(false);
  const [mounted, setMounted] = useState(false);
  useLayoutEffect(() => {
    active.current = true;
    setMounted(true);
    return () => {
      active.current = false;
    };
  }, []);
  const { id, preparing, unavailable, retryAfterMs } = current;
  // Both paths use the same captured reader/address. An explicit retry is a read, never a command replay.
  async function refreshMembers(explicit = false) {
    const { read, id, cursor } = origin.current;
    if (!active.current || locked.current || !read || access) return;
    locked.current = true;
    setRetrying(true);
    if (explicit) {
      setRetries(0);
      setExplicitRetry(true);
    }
    try {
      const result = await read(id, cursor);
      if (!active.current) return;
      if (result.access) {
        setAccess(result.access);
        return;
      }
      if (result.page && result.page.id !== id) {
        setAccess('denied');
        return;
      }
      // A production read replaces the complete admitted page, including definition-bound filters and actions.
      // Standalone readers retain their originating shell and explicitly clear former response status.
      const replacement = result.page ?? {
        ...current,
        ...result,
        filterStatus: result.filterStatus,
        cursorRestarted: result.cursorRestarted === true,
      };
      setCurrent({
        ...replacement,
        ...(replacement.preparing ||
        replacement.unavailable ||
        replacement.filterStatus ||
        replacement.filterIgnored?.length
          ? { members: [], next: null }
          : {}),
      });
      focusResult.current = explicit && document.activeElement === retryButton.current;
      observed.current += 1;
      setObservation(observed.current);
    } catch {
      if (active.current) {
        setCurrent((value) => ({
          ...value,
          members: [],
          next: null,
          preparing: false,
          unavailable: true,
          filterStatus: undefined,
        }));
        observed.current += 1;
        setObservation(observed.current);
      }
    } finally {
      if (active.current) {
        setRetries((count) => count + 1);
        setRetrying(false);
        setExplicitRetry(false);
        locked.current = false;
      }
    }
  }
  useEffect(() => {
    if (!preparing || unavailable || retries >= 3 || retrying || !origin.current.read || access) return;
    const timer = setTimeout(
      () => void refreshMembers(),
      Math.max(1000, Math.min(30_000, Number.isFinite(retryAfterMs) ? retryAfterMs : 1000)),
    );
    return () => clearTimeout(timer);
  }, [preparing, unavailable, retryAfterMs, retries, retrying, access]);
  useLayoutEffect(() => {
    if (!focusResult.current) return;
    focusResult.current = false;
    // A visitor who moved focus during the read keeps it. Only the retry action's own completion moves it.
    if (document.activeElement === retryButton.current || document.activeElement === document.body)
      resultNotice.current?.focus();
  }, [observation]);
  const empty =
    current.builtinKind === 'everything'
      ? m.library_dynamic_empty_everything()
      : current.builtinKind === 'liked'
        ? m.library_dynamic_empty_liked()
        : m.library_collection_empty();
  const incompleteFilter = (current.filterIgnored?.length ?? 0) > 0;
  const membersReady = !current.preparing && !current.unavailable && !current.filterStatus && !incompleteFilter;
  const laterPage = current.cursor !== undefined;
  const windows = windowNavigation?.view(current);
  useLayoutEffect(() => {
    if (!windowNavigation) return;
    if (membersReady) {
      const admitted = windowNavigation.admit(current);
      if (admitted.changed) setWindowObservation((value) => value + 1);
      const heading = resultsHeading.current;
      if (admitted.focus?.keyboard && admitted.focus.eligible()) heading?.focus();
      // Rule return can show the public loader before the owner's results replace it.
      // Complete the shell's focus handoff only while its main region still owns focus.
      else if (
        admitted.changed &&
        !windows?.pendingTarget &&
        !current.cursorRestarted &&
        viewerId &&
        viewerId === current.curatorAccountId &&
        heading &&
        heading.ownerDocument.activeElement === heading.closest('main#main-content')
      ) {
        heading.focus({ preventScroll: true });
      }
    } else if (
      current.unavailable ||
      current.filterStatus === 'unsupported' ||
      current.filterStatus === 'failed' ||
      incompleteFilter
    ) {
      if (windowNavigation.fail(current)) setWindowObservation((value) => value + 1);
    }
  }, [current, membersReady, incompleteFilter, viewerId, windowNavigation, windowObservation, windows?.pendingTarget]);
  function activateWindow(event: MouseEvent<HTMLAnchorElement>, target: ResultsCursor, movement: ResultsWindowMove) {
    if (
      !windowNavigation ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    if (windowNavigation.move(current, target, movement, event.detail === 0 ? event.currentTarget : undefined))
      event.preventDefault();
  }
  const locale = getLocale();
  const saved = isOrdinarySavedQuery(current);
  const publicationAdmission = useOperationAdmission('collection.update');
  const canPublishBuiltin =
    publicationAdmission === 'available' &&
    viewerId !== null &&
    current.curatorAccountId === viewerId &&
    (current.builtinKind === 'everything' || current.builtinKind === 'state');
  const ownerResults = Boolean(saved && viewerId && current.curatorAccountId === viewerId);
  const canEditRule =
    ownerResults && admitsCollectionOperation(current.viewerActions, 'collection:update', 'collection_rule.update');
  const savedIdentity = {
    id: current.id,
    curatorAccountId: current.curatorAccountId ?? null,
    membershipKind: 'dynamic' as const,
    ...(current.builtinKind ? { builtinKind: current.builtinKind } : {}),
  };
  const resultCursor = current.cursorRestarted ? undefined : current.cursor;
  const resultsHref = savedQueryResultsAddress(locale, current.id, resultCursor, search, { layout, returnTo });
  const router = useRouter({ warn: false });
  const hash = useSyncExternalStore(
    (notify) => router?.subscribe('onResolved', notify) ?? (() => {}),
    () => router?.state.location.hash ?? '',
    () => '',
  );
  const target = collectionFindTarget('#' + hash);
  const find = target?.kind === 'subject' ? target : undefined;
  const firstPageHref = savedQueryResultsAddress(locale, current.id, undefined, search, { layout, returnTo });
  if (access === 'denied') return <CollectionAccessState state="not-found" />;
  if (access === 'closed') return <p role="alert">{m.platform_closed_message()}</p>;
  const listsDirectory = listsReturnTo(returnTo);
  const reviewScope =
    saved && viewerId && current.curatorAccountId === viewerId
      ? {
          id: current.id,
          title: current.title,
          ownerId: current.curatorAccountId,
          viewerId,
          editResultsHref: canEditRule ? resultsHref : undefined,
        }
      : null;
  return (
    <LibraryWorkspace
      className="w-full min-w-0 space-y-3 text-foreground sm:space-y-4"
      header={
        viewerId && !listsDirectory ? (
          returnTo ? (
            <CollectionSections id={current.id} directoryHref={returnTo} pins={pins} collections={collections} />
          ) : (
            <LibraryNavigation current={{ collectionId: current.id }} pins={pins} collections={collections} />
          )
        ) : null
      }
    >
      <article
        className={cn(
          'mx-auto w-full min-w-0 space-y-3 text-foreground sm:space-y-4',
          layout === 'grid' ? 'max-w-6xl' : 'max-w-4xl',
        )}
      >
        {listsDirectory && !ownerResults ? (
          <CollectionDirectoryLink returnTo={listsDirectory} viewer={viewerId} />
        ) : null}
        {ownerResults && (
          <SavedQueryResultsContext
            id={current.id}
            revision={current.revision}
            cursor={resultCursor}
            layout={layout}
            search={search}
            returnTo={returnTo}
            unavailable={current.unavailable}
            failedWindow={!membersReady && !current.cursorRestarted ? windows : undefined}
          />
        )}
        <CollectionHeader
          collection={current}
          description={current.description}
          kindLabel={m.collection_presentation_dynamic()}
          visibility={current.visibility}
          curatorHref={
            current.curator?.handle ? `/${locale}/@${encodeURIComponent(current.curator.handle)}` : undefined
          }
          {...(current.curator ? { curator: current.curator } : {})}
          headingRef={resultsHeading}
          actions={
            <>
              <PinControlView control={pinActions} />
              <RuleEditLink
                collection={savedIdentity}
                viewerId={viewerId}
                allowed={canEditRule}
                resultsHref={resultsHref}
              />
              <SavedQueryPublicationAction collection={savedIdentity} viewerId={viewerId} allowed={ownerResults} />
              {canPublishBuiltin ? (
                <a href={publicationHref(current.id)} className={savedQueryPublicationActionClassName}>
                  {m.library_query_publication_heading()}
                </a>
              ) : null}
              <CollectionReadActions
                key={observation}
                details={
                  <p className="text-sm text-muted-foreground">
                    {saved ? m.collection_presentation_dynamic_help() : m.library_collection_builtin_rule()}
                  </p>
                }
                id={current.id}
                current={() => active.current && observed.current === observation}
                shareTitle={
                  current.visibility === 'public' || current.visibility === 'unlisted' ? current.title : undefined
                }
              />
              {viewerId && viewerId === current.curatorAccountId ? null : (
                <CollectionFollow
                  id={current.id}
                  title={current.title}
                  returnTo={resultsHref}
                  following={current.following ?? null}
                />
              )}
            </>
          }
        />
        {viewerId &&
          current.curatorAccountId === viewerId &&
          (current.builtinKind === 'everything' || current.builtinKind === 'liked' || current.recordState) && (
            <ManageRecordVisibility
              selection={{
                kind: current.builtinKind === 'liked' ? 'likes' : current.recordState ? 'tracked' : 'everything',
                audience: 'all',
                ...current.recordState,
              }}
            />
          )}
        {canPublishBuiltin && readCurrent && current.revision !== undefined && current.visibility ? (
          <BuiltinCollectionMetadata
            collectionId={current.id}
            revision={current.revision}
            title={current.title}
            description={current.description}
            visibility={current.visibility}
            readCurrent={readCurrent}
            onRead={(next) => {
              if (!active.current) return;
              setCurrent(next);
              observed.current += 1;
              setObservation(observed.current);
            }}
          />
        ) : null}
        <p ref={resultNotice} tabIndex={-1} role="status" aria-live="polite" className="outline-offset-4 empty:sr-only">
          {retrying
            ? m.library_dynamic_retry_pending()
            : observation > 0 && membersReady
              ? m.library_dynamic_retry_ready()
              : null}
        </p>
        {current.cursorRestarted ? <p role="status">{m.library_collections_cursor_reset()}</p> : null}
        <CollectionReadingToolbar
          searchId={membersReady && current.publicMemberWindow ? current.id : undefined}
          value={layout ?? 'list'}
          href={(next) =>
            savedQueryResultsAddress(locale, current.id, resultCursor, search, { layout: next, returnTo }) +
            (find?.hash ?? '')
          }
        >
          {current.filterProperties && current.filterParams ? (
            <CollectionFilters
              key={observation}
              inspectType={!!reviewScope}
              id={current.id}
              type={current.filterType}
              properties={current.filterProperties}
              params={current.filterParams}
              {...(current.filterReleaseKey ? { filterReleaseKey: current.filterReleaseKey } : {})}
              viewerKey={viewerId ?? 'anonymous'}
            />
          ) : null}
        </CollectionReadingToolbar>
        <CollectionFilterFeedback
          id={current.id}
          {...(current.filter === undefined ? {} : { filter: current.filter })}
          {...(current.filterIgnored === undefined ? {} : { ignored: current.filterIgnored })}
          {...(current.filterStatus === undefined ? {} : { status: current.filterStatus })}
          {...(current.filterType === undefined ? {} : { filterType: current.filterType })}
          empty={membersReady && current.members.length === 0}
          emptyWindow={laterPage || Boolean(current.next)}
          emptyLabel={empty}
          addressRejected={incompleteFilter}
          clearHref={savedQueryResultsAddress(
            locale,
            current.id,
            undefined,
            current.filterType && !current.filterIgnored?.includes('type') ? { type: current.filterType } : {},
            { layout, returnTo },
          )}
          {...(current.unavailable !== undefined ? { unavailable: current.unavailable } : {})}
        />
        {current.preparing ? (
          current.filterStatus === 'preparing' ? null : (
            <CollectionMembersStatus state="preparing" headingLevel={2} />
          )
        ) : current.unavailable ? (
          <CollectionMembersStatus state="unavailable" headingLevel={2} />
        ) : membersReady && (current.members.length || find) ? (
          <CollectionReadMembers
            members={current.members}
            find={
              find && {
                ...find,
                next: current.next
                  ? savedQueryResultsAddress(locale, current.id, current.next, search, { layout, returnTo }) + find.hash
                  : null,
              }
            }
            layout={layout ?? 'list'}
            returnSource={current}
            typeRatios={current.typeRatios}
            listPresentations={current.listPresentations}
            comparisonDefinitions={current.comparisonDefinitions}
            currentHref={resultsHref}
            collection={{ ...(current.builtinKind ? { builtinKind: current.builtinKind } : {}) }}
            viewerProjection={collectionViewerProjection(current.viewerFacts, current.provenance, viewerId, mounted)}
            onCopy={copyCollectionMemberReference}
          />
        ) : null}
        {current.unavailable || (current.preparing && retries >= 3) || explicitRetry ? (
          <div className="min-w-0 space-y-2" aria-busy={retrying}>
            {current.preparing && !retrying && retries >= 3 ? (
              <p role="status">{m.library_dynamic_try_later()}</p>
            ) : null}
            {!retrying ? (
              <p className="text-sm text-muted-foreground">
                {current.unavailable
                  ? m.library_dynamic_retry_unavailable_help()
                  : m.library_dynamic_retry_preparing_help()}
              </p>
            ) : null}
            <Button
              className="ui-control-sm"
              type="button"
              variant="outline"
              size="sm"
              ref={retryButton}
              disabled={retrying || !origin.current.read}
              onClick={() => void refreshMembers(true)}
            >
              {retrying
                ? m.library_dynamic_retry_pending()
                : current.unavailable
                  ? m.library_dynamic_retry_unavailable()
                  : m.library_collection_reload()}
            </Button>
          </div>
        ) : null}
        {membersReady && (laterPage || current.next || windows?.hasPrevious) ? (
          <nav aria-label={m.library_collection_members()} className="flex min-w-0 flex-wrap gap-2">
            {windows?.hasPrevious ? (
              <a
                href={savedQueryResultsAddress(locale, current.id, windows.previous, search, {
                  layout,
                  returnTo,
                })}
                onClick={(event) => activateWindow(event, windows.previous, 'previous')}
                className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'ui-control-sm')}
              >
                {m.library_dynamic_page_reader_previous()}
              </a>
            ) : null}
            {laterPage ? (
              <a
                href={firstPageHref}
                onClick={(event) => activateWindow(event, undefined, 'first')}
                className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'ui-control-sm')}
              >
                {m.library_dynamic_page_reader_first_page()}
              </a>
            ) : null}
            {current.next ? (
              <a
                href={savedQueryResultsAddress(locale, current.id, current.next, search, { layout, returnTo })}
                onClick={(event) => activateWindow(event, current.next!, 'continue')}
                className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'ui-control-sm')}
              >
                {saved ? m.library_dynamic_page_reader_continue() : m.library_collection_more()}
              </a>
            ) : null}
          </nav>
        ) : null}
        <SavedQueryManagement
          key={observation}
          page={current}
          viewerId={viewerId}
          {...(queryKey === undefined ? {} : { queryKey })}
          {...(readCurrent === undefined ? {} : { readCurrent })}
          {...(returnTo === undefined ? {} : { returnTo })}
          onMetadata={(metadata: ManagedSavedQuery) => {
            if (!active.current || observed.current !== observation || metadata.id !== id) return;
            setCurrent((value) =>
              value.id !== metadata.id
                ? value
                : {
                    ...value,
                    title: metadata.title,
                    description: metadata.description ?? null,
                    ...(metadata.revision === undefined ? {} : { revision: metadata.revision }),
                    ...(metadata.curatorAccountId === undefined ? {} : { curatorAccountId: metadata.curatorAccountId }),
                    ...(metadata.visibility === undefined ? {} : { visibility: metadata.visibility }),
                    ...(metadata.viewerActions === undefined ? {} : { viewerActions: metadata.viewerActions }),
                  },
            );
          }}
        />
        {reviewScope ? (
          <NativeDisclosure label={m.library_rule_results_heading()} data-saved-query-review="">
            <div className="flex min-w-0 flex-wrap items-start gap-3">
              <SavedFilterReviewEntry key={observation} scope={reviewScope} />
              <DynamicRuleResultsReview
                page={current}
                pageObservation={observation}
                viewerId={reviewScope.viewerId}
                editResultsHref={reviewScope.editResultsHref}
                {...(propsReadRule === undefined ? {} : { read: propsReadRule })}
              />
            </div>
          </NativeDisclosure>
        ) : null}
        <CollectionReadingTools
          actions={
            viewerId ? (
              <CollectionFilteredActions
                key={observation}
                page={current}
                address={JSON.stringify([current.id, current.cursor, search, queryKey])}
                removalBoundary={JSON.stringify([current.visibility, current.cursor, search])}
                readReady={membersReady}
                isCurrent={() => active.current}
              />
            ) : null
          }
        />
        <CoverSources cover={current.cover} locale={locale} />
      </article>
    </LibraryWorkspace>
  );
}
