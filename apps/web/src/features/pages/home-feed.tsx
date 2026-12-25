import { FollowSignIn } from '../../library/follow-sign-in';
import { SortOption, SortSelector } from '@rezics/ui/sort-selector';
import { DropdownMenuGroup, DropdownMenuLabel } from '@rezics/ui/shadcn/dropdown-menu';
import { PageSort, compareDates } from '../feed/page-sort';
import { useRouter } from '@tanstack/react-router';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { saveReadingEntry } from '../../shell/reading-history';
import { websiteSignInHref } from '../../session/return-target';
import {
  useContext,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { ArrowRight } from 'lucide-react';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { CommunityFeedLayout, FeedInformationSidebar } from '../feed/community-feed-layout';
import { admittedFeedWorkId } from '../feed/home-work-library/contract';
import { HomeExplore, HomePageOutline } from './home-navigation';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { publicCollectionDirectoryHref } from '../../search/contracts/collection-directory';
import { FeedResults, type FeedResultsResult } from '../feed/feed-results';
import { homeFeedRecoveryMessages, type FeedEmptyContext } from '../feed/feed-empty-state';
import { homeFeedItemPresentation } from '../feed/home-feed-item';
import { HomeFeedActions, HomeFeedHeader } from '../feed/home-feed-actions';
import { HomeWorkLibraryProvider } from '../feed/home-work-library/view';
import { homeFollowTargetType, HomeOwnerFollows, HomeOwnerFollowsContext } from '../feed/home-public-owner/follows';
import type {
  HomeWorkLibraryLease,
  HomeWorkLibraryProjection,
  HomeWorkLibraryScope,
} from '../feed/home-work-library/contract';
import { HomeReactionRecovery, useHomeReactionRecovery } from '../feed/home-reaction-currentness-recovery';
import { homeFeedDestination, homeFeedTitle } from './home-feed-destination';
import { useHomeReactionCurrentness } from '../feed/home-reaction-currentness';
import type { VerificationConfig } from '../../report/turnstile';
import { createHomeKindChoices, homeKindChoice, type HomeKindsReader } from './home-feed-kinds';
import { createHomeRealmSelection, type HomeRealmReader } from './home-feed-realms';
import { HomeFeedRealmControl } from './home-feed-realm-control';
import { HomeFeedKindControl } from './home-feed-kind-control';
import { HomeFeedQuestionControl } from './home-feed-question-control';
import { HomeFeedControls } from './home-feed-controls';
import type { HomeFeedFilterSummary } from './home-feed-filter-summary';
import {
  createHomeQuestionChoices,
  questionFeedFailure,
  type HomeQuestionsReader,
  type HomeQuestionReader,
} from './home-feed-questions';
import type { MouseEvent, ReactNode } from 'react';
import {
  createHomeFeedWindow,
  followingEntryForReader,
  HOME_FEED_HISTORY_CURSOR_LIMIT,
  HOME_FEED_HISTORY_KEY,
  homeFeedHistoryState,
  homeFeedNavigationDescriptor,
  readHomeFeedNavigationDescriptor,
  type FeedInput,
  type FeedItem,
  type FeedStream,
  type FeedWindow,
  type HomeFeedResult,
} from './home-feed-read';

// Only the last activated entry can return. Keep ordering out of the URL and the native request.
type StreamOrder = 'default' | 'new' | 'oldest' | 'title';
const returnSort = new WeakMap<object, { key: string; owner: string; order: StreamOrder }>();

type FollowingOrder = Exclude<StreamOrder, 'new'>;

function FollowingSort({
  order,
  onChange,
  locale,
}: {
  order: FollowingOrder;
  onChange: (order: FollowingOrder) => void;
  locale: Locale;
}) {
  const options = { locale };
  const scope = order === 'default' ? m.feeds_activity({}, options) : m.sort_page({}, options);
  const labels = {
    default: m.library_sort_newest({}, options),
    oldest: m.board_sort_oldest({}, options),
    title: m.rw_collections_title({}, options),
  };
  return (
    <div data-slot="page-sort" className="inline-flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
      <span aria-hidden>{scope}</span>
      <SortSelector label={scope} current={labels[order]}>
        <SortOption selected={order === 'default'} onSelect={() => onChange('default')}>
          {labels.default}
        </SortOption>
        <DropdownMenuGroup>
          <DropdownMenuLabel>{m.sort_page({}, options)}</DropdownMenuLabel>
          <SortOption selected={order === 'oldest'} onSelect={() => onChange('oldest')}>
            {labels.oldest}
          </SortOption>
          <SortOption selected={order === 'title'} onSelect={() => onChange('title')}>
            {labels.title}
          </SortOption>
        </DropdownMenuGroup>
      </SortSelector>
    </div>
  );
}

function requestIdentity({ stream, cursor, kind, realmId, ratingQuestionId }: FeedInput) {
  return JSON.stringify([stream, cursor ?? null, kind ?? null, realmId ?? null, ratingQuestionId ?? null]);
}

function selectionIdentity({ stream, kind, realmId, ratingQuestionId }: FeedInput) {
  return JSON.stringify([stream, kind ?? null, realmId ?? null, ratingQuestionId ?? null]);
}

export function HomeFeed({
  result,
  locale,
  as: Root = 'main',
  stream = 'home',
  signedIn = false,
  signedOut = false,
  readerReady = false,
  reader,
  busy = false,
  background = false,
  input,
  applied,
  refreshFailure,
  onSelect,
  filterSelections = [],
  onClearFilters,
  kindControl,
  realmControl,
  questionControl,
  catalogue,
  verification,
  suppressResultMessage = false,
  onRetry,
  onNext,
  onRestart,
}: {
  result: HomeFeedResult;
  locale: string;
  as?: 'main' | 'div' | undefined;
  stream?: FeedStream;
  signedIn?: boolean;
  signedOut?: boolean;
  readerReady?: boolean;
  reader?: string | null | undefined;
  busy?: boolean;
  background?: boolean;
  applied?: FeedInput | undefined;
  refreshFailure?: FeedWindow['refreshFailure'];
  /** Current native request: a replacement selection or refresh cancels pagination focus. */
  input?: FeedInput;
  onSelect?: (stream: FeedStream) => void;
  filterSelections?: readonly HomeFeedFilterSummary[];
  onClearFilters?: (() => void) | undefined;
  kindControl?: ReactNode;
  realmControl?: ReactNode;
  questionControl?: ReactNode;
  /** Native route TypeLists; the feed and Search retain their own adapters. */
  catalogue?: ReactNode;
  verification?: VerificationConfig | undefined;
  /** The selected metadata control already explains and recovers its own blocked selection. */
  suppressResultMessage?: boolean;
  onRetry?: () => void;
  onNext?: (cursor: string) => void;
  onRestart?: () => void;
}) {
  const options = { locale: locale as Locale };
  const renderFollow = useContext(HomeOwnerFollowsContext);
  const displayed = applied ?? input;
  const stale = busy || !!refreshFailure;
  const loading = result.state === 'loading' && !suppressResultMessage;
  useLoadingFeedback(loading, 'cover');
  useLoadingFeedback(!background && busy && !loading);
  const [mounted, setMounted] = useState(false);
  const filterId = useId();
  const boundary = useRef<HTMLElement>(null);
  const advancing = useRef<{ request: string | null } | null>(null);
  const requestKey = input ? requestIdentity(input) : null;
  useEffect(() => {
    if (!advancing.current) return;
    if (requestKey !== null && advancing.current.request !== requestKey) {
      advancing.current = null;
      return;
    }
    if (busy) return;
    advancing.current = null;
    if (refreshFailure) return;
    boundary.current?.focus({ preventScroll: true });
    boundary.current?.scrollIntoView?.({ block: 'start' });
  }, [busy, result, requestKey, refreshFailure]);
  const hasFilters = Boolean(kindControl || realmControl || questionControl);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterPanel = useRef<HTMLDivElement>(null);
  const focusFirstFilter = () =>
    filterPanel.current
      ?.querySelector<HTMLElement>(
        'button:not(:disabled), input:not(:disabled):not([type="hidden"]), a[href], select:not(:disabled)',
      )
      ?.focus();
  useEffect(() => setMounted(true), []);
  const page = result.state === 'ready' ? result.page : undefined;
  const router = useRouter({ warn: false });
  const returnOwner =
    mounted &&
    page &&
    !stale &&
    !applied &&
    input &&
    (stream !== 'following' || page.sources.following === 'ready') &&
    (signedIn ? reader && readerReady : signedOut)
      ? JSON.stringify([locale, reader ?? null, requestKey])
      : undefined;
  const matchesEntry = (browser: Window) => {
    const selection = readHomeFeedNavigationDescriptor(browser.history.state, browser.location, locale);
    if (!selection && Object.hasOwn(browser.history.state ?? {}, HOME_FEED_HISTORY_KEY)) return false;
    return !selection?.frontierUnavailable && requestIdentity(selection?.input ?? { stream: 'home' }) === requestKey;
  };
  const [orders, setOrders] = useState<Record<FeedStream, StreamOrder>>({ home: 'default', following: 'default' });
  const selection = orders[stream];
  const setOrder = (value: StreamOrder) => setOrders((current) => ({ ...current, [stream]: value }));
  useLayoutEffect(() => {
    const region = boundary.current;
    const browser = region?.ownerDocument.defaultView;
    if (!router || !region || !browser || !returnOwner || !matchesEntry(browser)) return;
    const saved = returnSort.get(router);
    if (saved && saved.key === router.history.location.state.__TSR_key && saved.owner === returnOwner) {
      returnSort.delete(router);
      if (selection !== saved.order) {
        setOrder(saved.order);
        return;
      }
    }
    restoreHistoryReturnFocus(router, 'home-feed', region, returnOwner, (id) =>
      Array.from(region.querySelectorAll<HTMLAnchorElement>('a[data-content-item-link="home-activity"]')).find(
        (link) => link.closest<HTMLElement>('[data-feed-id]')?.dataset.feedId === id,
      ),
    );
  }, [page, returnOwner, router, selection]);

  const menuWindow = useMemo(
    () => ({ page, busy: stale, requestKey, stream, locale }),
    [page, stale, requestKey, stream, locale],
  );
  const currentMenuWindow = useRef(menuWindow);
  currentMenuWindow.current = menuWindow;
  const reactions = useHomeReactionCurrentness(result, displayed, stream, signedIn, stale);
  const recovery = useHomeReactionRecovery(onRetry);
  const hasPreparing = page ? Object.values(page.sources).includes('preparing') : false;
  const hasUnavailable = page ? Object.values(page.sources).includes('unavailable') : false;
  const dated = page?.feedItems.some((item) => item.occurredAt !== null);
  const order = !dated && (selection === 'new' || selection === 'oldest') ? 'default' : selection;
  const items = useMemo(() => {
    if (!page) return [];
    if (order === 'default') return page.feedItems;
    if (order === 'title') {
      const collator = new Intl.Collator(locale, { numeric: true });
      return [...page.feedItems].sort((a, b) => collator.compare(homeFeedTitle(a, locale), homeFeedTitle(b, locale)));
    }
    return [...page.feedItems].sort((a, b) => compareDates(a.occurredAt, b.occurredAt, order));
  }, [page, order, locale]);
  const results: FeedResultsResult<FeedItem> =
    result.state === 'ready'
      ? {
          state: 'ready',
          items,
          hasNext: result.page.next !== null,
          availability: {
            state: hasPreparing || hasUnavailable ? 'partial' : 'complete',
            sources: result.page.sources,
          },
        }
      : result.state === 'loading'
        ? { state: 'loading', code: result.code }
        : { state: result.state, code: result.code };
  const emptyContext: FeedEmptyContext = displayed?.cursor
    ? 'continuation'
    : filterSelections.length || displayed?.kind || displayed?.realmId || displayed?.ratingQuestionId
      ? 'filtered'
      : stream === 'following'
        ? 'following'
        : 'discovery';
  // The ready personal lanes distinguish this result from the anonymous Home seed.
  const canStartBookDiscovery =
    signedIn &&
    emptyContext === 'discovery' &&
    page?.next === null &&
    page.feedItems.length === 0 &&
    page.sources.discovery === 'ready' &&
    page.sources.following === 'ready' &&
    page.sources.continue === 'ready';
  const resultMessages = homeFeedRecoveryMessages(locale, emptyContext, page?.sources);
  const feedHeading = stream === 'following' ? m.home_feed_following({}, options) : m.home_feed_discovery({}, options);
  const lead = items.find((item) => item.source === 'discovery' && admittedFeedWorkId(item) === item.key.id);
  const reading = (
    <Root
      className="mx-auto w-full min-w-0 max-w-[50rem] text-foreground"
      aria-busy={busy || result.state === 'loading'}
      data-home-feed-mounted={mounted ? 'true' : 'false'}
      data-home-feed-state={result.state}
      data-feed-source-state={
        page
          ? Object.entries(page.sources)
              .filter(([, state]) => state !== 'not_requested')
              .map(([source, state]) => `${source}:${state}`)
              .join(' ')
          : undefined
      }
    >
      <header>
        <h1 className="sr-only">{m.nav_home({}, options)}</h1>
        <HomeFeedControls
          locale={locale}
          stream={stream}
          signedIn={signedIn}
          busy={busy}
          pendingStream={background || (applied && applied.stream !== input?.stream) ? input?.stream : undefined}
          onSelect={onSelect}
          sort={
            items.length > 1 && stream === 'following' ? (
              <FollowingSort order={order === 'new' ? 'default' : order} onChange={setOrder} locale={options.locale} />
            ) : items.length > 1 ? (
              <PageSort<StreamOrder>
                orders={dated ? ['default', 'new', 'oldest', 'title'] : ['default', 'title']}
                order={order}
                onChange={setOrder}
                locale={options.locale}
              />
            ) : null
          }
          hasFilters={hasFilters}
          open={filtersOpen}
          onOpenChange={setFiltersOpen}
          id={filterId}
          panelRef={filterPanel}
          selections={filterSelections}
          onClear={onClearFilters}
        >
          {kindControl}
          {realmControl}
          {questionControl}
        </HomeFeedControls>
        <HomeExplore locale={locale} following={signedIn && stream === 'following'} compact />
      </header>
      <div className="min-w-0">
        <HomeReactionRecovery scope={recovery} locale={locale} onRefresh={onRetry} />
        {signedIn && onSelect ? <h2 className="sr-only">{feedHeading}</h2> : null}
        {refreshFailure && !suppressResultMessage && (
          <div role="alert" className="flex flex-wrap items-center gap-2 py-2 text-sm">
            {resultMessages.failure[refreshFailure.state]}
            <Button className="ui-control" variant="outline" aria-disabled={busy} onClick={() => !busy && onRetry?.()}>
              {resultMessages.retry}
            </Button>
          </div>
        )}
        {loading && (
          <div role="status" aria-label={m.home_feed_loading({}, options)} className="space-y-4 py-4">
            {[0, 1, 2].map((row) => (
              <Skeleton key={row} className="h-40 w-full" />
            ))}
          </div>
        )}
        <FeedResults
          inert={!!applied}
          boundaryRef={boundary}
          className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] space-y-4 focus-visible:outline-2 focus-visible:outline-ring"
          listClassName="divide-border/60"
          regionLabel={feedHeading}
          itemHeadingLevel={3}
          emptyHeadingLevel={3}
          listAs="ol"
          result={results}
          busy={busy}
          messages={resultMessages}
          emptyContext={emptyContext}
          failureActions={{
            auth: (
              <a href={websiteSignInHref(`/${locale}`)} className={buttonVariants({ className: 'ui-control' })}>
                {m.account_sign_in({}, options)}
              </a>
            ),
          }}
          getItemKey={(item) => item.id}
          itemPresentation={(item) => {
            const presentation = homeFeedItemPresentation(item, locale, reactions.origin, item === lead);
            return {
              ...presentation,
              primaryLinkDataSlot: 'home-activity',
              onClick(event: MouseEvent<HTMLLIElement>) {
                if (!router || !returnOwner || currentMenuWindow.current !== menuWindow) return;
                const browser = event.currentTarget.ownerDocument.defaultView;
                if (!browser || !(event.target instanceof browser.Element) || !matchesEntry(browser)) return;
                const link = event.target.closest<HTMLAnchorElement>(
                  'a[data-content-item-link="home-activity"], a[data-slot="feed-library-action"], ' +
                    '[data-feed-card-author] a, [data-feed-card-reviewed-subject] a',
                );
                const href = link?.getAttribute('href');
                if (!link || !href || link.origin !== browser.location.origin || !presentation.href) return;
                if (link.dataset.contentItemLink === 'home-activity' && href !== presentation.href) return;
                const key = router.history.location.state.__TSR_key;
                if (
                  !key ||
                  !rememberHistoryReturnFocus(router, 'home-feed', event, returnOwner, { link, key: item.id })
                )
                  return;
                returnSort.set(router, { key, owner: returnOwner, order: selection });
                event.preventDefault();
                void router.navigate({ href });
              },
              context: (
                <HomeFeedHeader
                  item={item}
                  locale={locale}
                  signedIn={signedIn}
                  verification={verification}
                  origin={reactions.origin}
                  sourceIsCurrent={() => currentMenuWindow.current === menuWindow && !menuWindow.busy}
                >
                  {presentation.context}
                </HomeFeedHeader>
              ),
              // The primary card link already opens its destination. Only give the row a second action when it can do something else.
              actions:
                item.destination.kind === 'realm' || item.destination.kind === 'collection' ? (
                  signedIn && presentation.href ? (
                    renderFollow?.(item)
                  ) : signedOut && !stale && presentation.href && homeFollowTargetType(item) ? (
                    <FollowSignIn />
                  ) : null
                ) : item.destination.kind === 'account' ? null : (
                  <HomeFeedActions
                    key={item.id}
                    item={item}
                    commandRecovery={{
                      ...recovery.recovery.port(item.id, homeFeedDestination(item, locale) ?? `/${locale}/`),
                      start(command) {
                        recovery.recovery
                          .port(item.id, homeFeedDestination(item, locale) ?? `/${locale}/`)
                          .start(command);
                        reactions.retire();
                      },
                    }}
                    reactionPending={recovery.pending(item.id)}
                    locale={locale}
                    signedIn={signedIn}
                    origin={reactions.origin}
                    onRetry={onRetry}
                    busy={stale}
                    reactionsAsOf={page?.reactionsAsOf}
                    hasReactionFreshness={page !== undefined && Object.hasOwn(page, 'reactionsAsOf')}
                  >
                    {presentation.actions}
                  </HomeFeedActions>
                ),
            };
          }}
          onRetry={refreshFailure ? undefined : onRetry}
          onRestart={onRestart}
          suppressResultMessage={suppressResultMessage || loading || (busy && !!page)}
          nextControl={
            page?.next && onNext ? (
              <Button
                variant="outline"
                className="ui-control w-full"
                disabled={stale || !page.next}
                onClick={() => {
                  if (stale || advancing.current || !page.next) return;
                  advancing.current = { request: input ? requestIdentity({ ...input, cursor: page.next }) : null };
                  onNext(page.next);
                }}
              >
                {busy && advancing.current
                  ? m.home_feed_loading({}, options)
                  : stream === 'following'
                    ? m.home_feed_older({}, options)
                    : m.library_next_page({}, options)}
                <ArrowRight aria-hidden className="size-4 shrink-0" />
              </Button>
            ) : undefined
          }
          emptyActions={
            <>
              {emptyContext === 'continuation' && !page?.next && onRestart ? (
                <Button className="ui-control" variant="outline" disabled={busy} onClick={onRestart}>
                  {m.home_feed_restart({}, options)}
                </Button>
              ) : null}
              {emptyContext === 'filtered' && hasFilters ? (
                <Button
                  className="ui-control"
                  variant="outline"
                  aria-controls={filterId}
                  aria-expanded={filtersOpen}
                  onClick={() => {
                    if (filtersOpen) focusFirstFilter();
                    else setFiltersOpen(true);
                  }}
                >
                  {m.search_filters({}, options)}
                </Button>
              ) : null}
              {canStartBookDiscovery ? (
                <>
                  <a href={`/${locale}/books`} className={buttonVariants({ className: 'ui-control' })}>
                    {m.books_catalogue_browse({}, options)}
                  </a>
                  <a
                    href={publicCollectionDirectoryHref(locale, { presentationKind: 'schema:Book' })}
                    className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
                  >
                    {m.collection_discovery_heading({}, options)}
                  </a>
                </>
              ) : null}
              <a href={`/${locale}/search`} className={buttonVariants({ variant: 'link', className: 'ui-control' })}>
                {m.search_heading({}, options)}
              </a>
              {stream === 'following' && onSelect ? (
                <Button className="ui-control" variant="outline" disabled={busy} onClick={() => onSelect('home')}>
                  {m.home_switch_to_home({}, options)}
                </Button>
              ) : null}
            </>
          }
        />
      </div>
      {emptyContext === 'discovery' && (!page || page.sources.discovery !== 'ready') ? catalogue : null}
    </Root>
  );
  return (
    <CommunityFeedLayout>
      {reading}
      <FeedInformationSidebar>
        <HomeExplore locale={locale} following={signedIn && stream === 'following'} />
        {mounted && page ? (
          <HomePageOutline items={items} boundary={boundary} locale={locale} inactive={!!applied} />
        ) : null}
      </FeedInformationSidebar>
    </CommunityFeedLayout>
  );
}

/** Route and stories both mount this bounded default consumer. Viewer changes remount it synchronously. */
export function HomeFeedConsumer({
  initial,
  locale,
  as,
  signedIn,
  signedOut = !signedIn,
  read,
  readKinds,
  readRealm,
  readQuestions,
  readQuestion,
  origin,
  catalogue,
  verification,
  homeWorkLibrary,
  reader,
  credentialEpoch,
  catalogueObservation,
}: {
  initial: HomeFeedResult;
  locale: string;
  as?: 'main' | 'div' | undefined;
  signedIn: boolean;
  /** A settled sign-out can discard a Following entry that an unresolved session must retain. */
  signedOut?: boolean;
  read: (input: FeedInput, signal: AbortSignal) => Promise<HomeFeedResult>;
  readKinds: HomeKindsReader;
  readRealm: HomeRealmReader;
  readQuestions: HomeQuestionsReader;
  readQuestion: HomeQuestionReader;
  origin: string;
  catalogue?: ReactNode;
  verification?: VerificationConfig | undefined;
  /** Optional local producer seam; no private query is started when it is absent. */
  homeWorkLibrary?: HomeWorkLibraryProjection;
  reader?: string | null;
  credentialEpoch?: string | null;
  catalogueObservation?: string;
}) {
  const window = useState(() => createHomeFeedWindow(initial, read))[0];
  const seed = useRef(initial);
  const choices = useState(() => createHomeKindChoices(readKinds))[0];
  const restoreGeneration = useRef(0);
  const clearingSelections = useRef(false);
  const saveNavigation = (input: FeedInput, mode: 'push' | 'replace') => {
    if (typeof globalThis.window === 'undefined') return;
    const browser = globalThis.window;
    const descriptor = homeFeedNavigationDescriptor(input, browser.location, locale);
    const state = homeFeedHistoryState(browser.history.state, descriptor);
    saveReadingEntry(browser, mode, state);
    if (descriptor?.input.stream === 'following' && reader) followingEntryForReader(browser, reader, true);
  };
  // Store callbacks run after construction, when both independent selection stores exist.
  const questions = useState(() =>
    createHomeQuestionChoices(readQuestions, readQuestion, (question, result) => {
      if (clearingSelections.current) return;
      if (result === undefined) {
        restoreGeneration.current++;
        const { cursor: _cursor, ratingQuestionId: _question, ...selection } = window.snapshot().input;
        saveNavigation({ ...selection, ...(question ? { ratingQuestionId: question.id } : {}) }, 'push');
      }
      choices.retire();
      realms.retire();
      const { cursor: _cursor, ratingQuestionId: _question, ...selection } = window.snapshot().input;
      const input = { ...selection, ...(question ? { ratingQuestionId: question.id } : {}) };
      window.retire(result && result.status !== 'ready' ? questionFeedFailure(result) : undefined, input);
      if ((!question || result?.status === 'ready') && !loadRefusal(input)) void window.load(input);
    }),
  )[0];
  const realms = useState(() =>
    createHomeRealmSelection(readRealm, (realm, available) => {
      if (clearingSelections.current) return;
      restoreGeneration.current++;
      choices.retire();
      questions.retire();
      const { cursor: _cursor, realmId: _space, ...selection } = window.snapshot().input;
      const input = { ...selection, ...(realm ? { realmId: realm.realmId } : {}) };
      const current =
        typeof globalThis.window === 'undefined'
          ? undefined
          : readHomeFeedNavigationDescriptor(globalThis.window.history.state, globalThis.window.location, locale)
              ?.input;
      saveNavigation(input, current && selectionIdentity(current) === selectionIdentity(input) ? 'replace' : 'push');
      window.retire(available ? undefined : { state: 'unavailable', code: 'realm_unavailable' }, input);
      if (available && !loadRefusal(input)) void window.load(input);
    }),
  )[0];
  // These stores retain metadata only. Every feed request still goes through the single window.
  function loadRefusal(input: FeedInput): boolean {
    if (!realms.snapshot().available) {
      window.retire({ state: 'unavailable', code: 'realm_unavailable' }, input);
      return true;
    }
    const question = questions.snapshot();
    if (
      input.ratingQuestionId &&
      (question.selection !== 'ready' || question.selected?.id !== input.ratingQuestionId)
    ) {
      window.retire(
        question.selection === 'loading'
          ? undefined
          : questionFeedFailure(question.failure ?? { status: 'unavailable', code: 'question_unavailable' }),
        input,
      );
      return true;
    }
    return false;
  }
  const loadSelection = (input: FeedInput, historyMode: 'push' | 'replace' = 'push') => {
    restoreGeneration.current++;
    saveNavigation(input, historyMode);
    choices.retire();
    realms.retire();
    questions.retire();
    if (!loadRefusal(input)) void window.load(input);
  };
  const retry = () => {
    if (!realms.snapshot().available) {
      if (realms.snapshot().selected) void realms.refresh();
      else void realms.retry();
    } else if (
      window.snapshot().input.ratingQuestionId &&
      (questions.snapshot().selection !== 'ready' ||
        questions.snapshot().selected?.id !== window.snapshot().input.ratingQuestionId)
    ) {
      if (questions.snapshot().selected?.id === window.snapshot().input.ratingQuestionId) void questions.refresh();
      else void restoreSelection(window.snapshot().input);
    } else void window.load(window.snapshot().input);
  };
  const questionSnapshot = useSyncExternalStore(questions.subscribe, questions.snapshot, questions.snapshot);
  const realmSnapshot = useSyncExternalStore(realms.subscribe, realms.snapshot, realms.snapshot);
  const kinds = useSyncExternalStore(choices.subscribe, choices.snapshot, choices.snapshot);
  const snapshot = useSyncExternalStore(window.subscribe, window.snapshot, window.snapshot);
  useLoadingFeedback(
    kinds.status === 'loading' ||
      realmSnapshot.status === 'loading' ||
      questionSnapshot.status === 'loading' ||
      questionSnapshot.selection === 'loading',
  );
  const displayed = snapshot.applied ?? snapshot.input;
  // Display facts stay with their page. Actions additionally require the current request.
  const result = snapshot.result;
  const feedLease = useMemo<HomeWorkLibraryLease>(
    () => ({
      isCurrent: () => window.snapshot().result === result,
      snapshot: () => (window.snapshot().result === result ? 1 : 0),
      subscribe: (listener) => window.subscribe(listener),
    }),
    [window, result],
  );
  useEffect(
    () => () => {
      choices.retire();
      realms.retire();
      questions.retire();
    },
    [choices, realms, questions],
  );
  const options = { locale: locale as Locale };
  const removeKind = () => {
    choices.select(undefined);
    const { cursor: _cursor, kind: _kind, ...selection } = window.snapshot().input;
    loadSelection(selection);
  };
  const clearFilters = () => {
    // Store callbacks normally own independent selection changes. A bulk clear retires all
    // three synchronously, then passes one replacement through the same feed owner.
    const stream = window.snapshot().input.stream;
    restoreGeneration.current++;
    clearingSelections.current = true;
    try {
      choices.select(undefined);
      realms.clear();
      void questions.select(undefined);
    } finally {
      clearingSelections.current = false;
    }
    loadSelection({ stream });
  };
  const filterSelections: HomeFeedFilterSummary[] = [];
  const suppliedKind = kinds.kinds?.values.find((kind) => kind.id === displayed.kind);
  const selectedKind = suppliedKind
    ? homeKindChoice(suppliedKind, locale)
    : kinds.selected?.id === displayed.kind
      ? kinds.selected
      : undefined;
  if (displayed.kind) {
    filterSelections.push({
      key: 'kind',
      label: m.home_kind_label({}, options),
      value: selectedKind?.text || m.home_kind_unnamed({}, options),
      lang: selectedKind?.lang,
      description: selectedKind?.description,
      descriptionLang: selectedKind?.descriptionLang,
      onRemove: removeKind,
    });
  }
  if (snapshot.input.realmId) {
    const selected = realmSnapshot.selected;
    filterSelections.push({
      key: 'realm',
      label: m.home_realm_selected({}, options),
      value: selected?.title ?? m.home_filter_metadata_unavailable({}, options),
      description: selected?.address ? `/realms/by-address/${selected.address}` : undefined,
      state:
        realmSnapshot.status === 'loading'
          ? m.home_realm_loading({}, options)
          : !realmSnapshot.available
            ? realmSnapshot.status === 'denied'
              ? m.home_feed_denied({}, options)
              : realmSnapshot.status === 'auth'
                ? m.home_feed_auth({}, options)
                : realmSnapshot.status === 'closed'
                  ? m.home_feed_closed({}, options)
                  : m.home_realm_unavailable({}, options)
            : undefined,
      onRemove: realms.clear,
    });
  }
  // The producer refuses a selected question's feed before enumeration; the question's own control explains it.
  const outcome = snapshot.refreshFailure ?? snapshot.result;
  const questionRefused =
    Boolean(questionSnapshot.selected) && outcome.state === 'unavailable' && outcome.code === 'dependency_unavailable';
  if (snapshot.input.ratingQuestionId) {
    const selected = questionSnapshot.selected;
    const states = {
      loading: m.home_questions_loading,
      unavailable: m.home_questions_unavailable,
      auth: m.home_feed_auth,
      denied: m.home_questions_denied,
      closed: m.home_feed_closed,
      restart: m.home_questions_restart,
      invalid: m.home_questions_invalid,
      lost: m.home_questions_lost,
    };
    // Grain, scale and revision stay in the question control's closed information disclosure.
    filterSelections.push({
      key: 'question',
      label: m.home_question_label({}, options),
      value: selected?.label ?? m.home_filter_metadata_unavailable({}, options),
      state:
        questionSnapshot.selection !== 'none' && questionSnapshot.selection !== 'ready'
          ? states[questionSnapshot.selection]({}, options)
          : questionRefused
            ? states.unavailable({}, options)
            : undefined,
      onRemove: () => void questions.select(undefined),
    });
  }
  const currentResult = snapshot.result;
  const realmOwnsResultMessage =
    Boolean(realmSnapshot.selected) &&
    !realmSnapshot.available &&
    currentResult.state === 'unavailable' &&
    currentResult.code === 'realm_unavailable';
  const questionFailure = questionSnapshot.failure ? questionFeedFailure(questionSnapshot.failure) : undefined;
  const questionOwnsResultMessage =
    Boolean(questionSnapshot.selected) &&
    ((questionSnapshot.selection === 'loading' && currentResult.state === 'loading') ||
      questionRefused ||
      (questionFailure !== undefined &&
        currentResult.state !== 'ready' &&
        currentResult.state !== 'loading' &&
        currentResult.state === questionFailure.state &&
        currentResult.code === questionFailure.code));
  const filterOwnsResultMessage = realmOwnsResultMessage || questionOwnsResultMessage;
  const restoreSelection = async (input: FeedInput, frontierUnavailable = false, background = false) => {
    const current = ++restoreGeneration.current;
    choices.retire();
    realms.retire();
    questions.retire();
    choices.select(input.kind ? { id: input.kind, text: '' } : undefined);
    // A same-document stream or kind change needs no intermediate empty page.
    if (!input.realmId && !input.ratingQuestionId && !frontierUnavailable) {
      void questions.restore(undefined);
      void realms.restore(undefined);
      void window.load(input, background);
      return;
    }
    window.retire(undefined, input);
    // Retire the previous question meaning before a Realm refusal can stop restoration.
    void questions.restore(undefined);
    const realm = await realms.restore(input.realmId);
    if (current !== restoreGeneration.current) return;
    if (input.realmId && realm === undefined) return;
    if (input.realmId && realm?.status !== 'ready') {
      window.retire({ state: 'unavailable', code: 'realm_unavailable' }, input);
      return;
    }
    const question = await questions.restore(input.ratingQuestionId);
    if (current !== restoreGeneration.current) return;
    if (input.ratingQuestionId && question?.status !== 'ready') {
      window.retire(
        question ? questionFeedFailure(question) : { state: 'unavailable', code: 'question_unavailable' },
        input,
      );
      return;
    }
    if (frontierUnavailable) {
      window.retire({ state: 'cursor', code: 'frontier_unavailable' }, input);
      return;
    }
    void window.load(input);
  };
  const restoreFromHistory = useEffectEvent((force: boolean, restoredDocument = false) => {
    if (typeof globalThis.window === 'undefined') return;
    const browser = globalThis.window;
    const descriptor = readHomeFeedNavigationDescriptor(browser.history.state, browser.location, locale);
    const following = descriptor?.input.stream === 'following';
    const replaced = following && signedIn && reader && !followingEntryForReader(browser, reader);
    const selection = following && (!signedIn || replaced) ? undefined : descriptor;
    const input = selection?.input ?? { stream: 'home' as const };
    if (
      (!descriptor && Object.hasOwn(browser.history.state ?? {}, HOME_FEED_HISTORY_KEY)) ||
      (following && signedOut) ||
      replaced
    ) {
      saveNavigation(input, 'replace');
    }
    const current = window.snapshot();
    if (
      force &&
      // A frozen document cannot observe a follow or unfollow made in another tab.
      !(restoredDocument && (input.stream === 'following' || current.input.stream === 'following')) &&
      (requestIdentity(current.input) === requestIdentity(input) ||
        (selection?.frontierUnavailable === true &&
          typeof current.input.cursor === 'string' &&
          current.input.cursor.length > HOME_FEED_HISTORY_CURSOR_LIMIT &&
          selectionIdentity(current.input) === selectionIdentity(input))) &&
      current.result.state === 'ready'
    )
      return;
    if (
      !force &&
      !signedIn &&
      !selection?.frontierUnavailable &&
      requestIdentity(current.input) === requestIdentity(input) &&
      current.result.state === 'ready'
    ) {
      void realms.restore(input.realmId);
      void questions.restore(input.ratingQuestionId);
      choices.select(input.kind ? { id: input.kind, text: '' } : undefined);
      return;
    }
    void restoreSelection(
      input,
      selection?.frontierUnavailable === true,
      !force && requestIdentity(input) === requestIdentity({ stream: 'home' }),
    );
  });
  useEffect(() => {
    if (seed.current === initial) return;
    seed.current = initial;
    if (!signedIn) window.adoptSeed(initial);
  }, [initial, signedIn, window]);
  useEffect(() => {
    const popstate = () => restoreFromHistory(true);
    const pageshow = (event: PageTransitionEvent) => {
      if (event.persisted) restoreFromHistory(true, true);
    };
    globalThis.window.addEventListener('popstate', popstate);
    globalThis.window.addEventListener('pageshow', pageshow);
    restoreFromHistory(false);
    return () => {
      globalThis.window.removeEventListener('popstate', popstate);
      globalThis.window.removeEventListener('pageshow', pageshow);
      restoreGeneration.current++;
      choices.retire();
      realms.retire();
      questions.retire();
      window.clear();
    };
  }, [window, signedIn, locale]);
  useEffect(() => {
    if (!signedOut || signedIn || typeof globalThis.window === 'undefined') return;
    const browser = globalThis.window;
    const descriptor = readHomeFeedNavigationDescriptor(browser.history.state, browser.location, locale);
    followingEntryForReader(browser, null);
    // Account resolution does not restart an active public selection.
    if (descriptor?.input.stream === 'following') restoreFromHistory(false);
  }, [signedOut, signedIn, locale]);
  const privateObservation =
    snapshot.result.state === 'ready'
      ? JSON.stringify([
          snapshot.result.page.asOf,
          snapshot.result.page.feedItems.map((item) => [
            item.id,
            item.source,
            item.key,
            item.destination,
            'id' in item.summary ? item.summary.id : null,
            'creativeWork' in item.summary ? item.summary.creativeWork : null,
          ]),
          catalogueObservation ?? 'unavailable',
        ])
      : JSON.stringify([snapshot.result.state, snapshot.result.code, catalogueObservation ?? 'unavailable']);
  const homeWorkLibraryScope: HomeWorkLibraryScope = {
    reader: reader ?? '',
    credentialEpoch: credentialEpoch ?? '',
    source: JSON.stringify(displayed),
    observation: privateObservation,
    locale,
    route: '/',
  };
  // The installed page supplies personal facts for its own rows; the provider maps them under this window's lease.
  const personal = result.state === 'ready' ? result.page.viewerPersonalActions : undefined;
  const feed = (
    <HomeFeed
      result={snapshot.result}
      as={as}
      catalogue={catalogue}
      verification={verification}
      locale={locale}
      signedIn={signedIn}
      reader={reader}
      signedOut={!!signedOut}
      readerReady={snapshot.result !== initial}
      stream={displayed.stream}
      busy={snapshot.busy}
      background={snapshot.background === true}
      input={snapshot.input}
      applied={snapshot.applied}
      refreshFailure={snapshot.refreshFailure}
      filterSelections={filterSelections}
      onClearFilters={clearFilters}
      suppressResultMessage={filterOwnsResultMessage}
      realmControl={
        <HomeFeedRealmControl selection={realms} snapshot={realmSnapshot} locale={locale} origin={origin} />
      }
      questionControl={
        <HomeFeedQuestionControl
          choices={questions}
          snapshot={questionSnapshot}
          locale={locale}
          selectedId={snapshot.input.ratingQuestionId}
          onRestore={() => void restoreSelection(window.snapshot().input)}
        />
      }
      kindControl={
        <HomeFeedKindControl
          choices={choices}
          snapshot={kinds}
          locale={locale}
          onSelect={(choice) => {
            choices.select(choice);
            const { cursor: _cursor, kind: _kind, ...selection } = snapshot.input;
            loadSelection({ ...selection, ...(choice ? { kind: choice.id } : {}) });
          }}
        />
      }
      onSelect={(stream) => {
        if (stream === snapshot.input.stream && !snapshot.input.cursor) {
          if (snapshot.refreshFailure || result.state !== 'ready') retry();
          return;
        }
        const { cursor: _cursor, ...selection } = snapshot.input;
        loadSelection({ ...selection, stream });
      }}
      onRetry={retry}
      onRestart={() => {
        const { cursor: _cursor, ...selection } = snapshot.input;
        loadSelection(selection, 'replace');
      }}
      onNext={(cursor) => {
        const input = { ...snapshot.input, cursor };
        saveNavigation(input, 'push');
        if (!loadRefusal(snapshot.input)) void window.load(input);
      }}
    />
  );
  return (
    <HomeWorkLibraryProvider
      expectedScope={homeWorkLibraryScope}
      signedIn={signedIn}
      enabled
      {...(homeWorkLibrary ? { projection: homeWorkLibrary } : {})}
      {...(personal ? { personal } : {})}
      feedLease={feedLease}
    >
      {signedIn && reader && credentialEpoch ? (
        <HomeOwnerFollows
          snapshot={snapshot}
          reader={reader}
          credentialEpoch={credentialEpoch}
          locale={locale}
          read={read}
          retry={retry}
          window={window}
        >
          {feed}
        </HomeOwnerFollows>
      ) : (
        feed
      )}
    </HomeWorkLibraryProvider>
  );
}
