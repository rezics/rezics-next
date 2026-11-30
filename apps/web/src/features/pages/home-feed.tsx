import { RefreshCw } from 'lucide-react';
import { websiteSignInHref } from '../../session/return-target';
import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { saveReadingEntry } from '../../shell/reading-history';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { FeedResults, type FeedResultsResult } from '../feed/feed-results';
import { homeFeedRecoveryMessages, type FeedEmptyContext } from '../feed/feed-empty-state';
import { homeFeedItemPresentation } from '../feed/home-feed-item';
import type { HomeWorkLibraryProjection } from '../feed/home-work-library/contract';
import { HomeFeedCard, HomeFeedWindowRows } from './home-feed-window-rows';
import { useHomeFeedPaging } from './home-feed-paging';
import { HomeReactionRecovery, useHomeReactionRecovery } from '../feed/home-reaction-currentness-recovery';
import { useHomeReactionCurrentness } from '../feed/home-reaction-currentness';
import type { VerificationConfig } from '../../report/turnstile';
import { createHomeKindChoices, homeKindChoice, type HomeKindsReader } from './home-feed-kinds';
import { createHomeSpaceSelection, type HomeSpaceReader } from './home-feed-spaces';
import { HomeFeedControls } from './home-feed-controls';
import type { HomeFeedFilterSummary } from './home-feed-filter-summary';
import {
  createHomeQuestionChoices,
  questionFeedFailure,
  type HomeQuestionsReader,
  type HomeQuestionReader,
} from './home-feed-questions';
import type { ReactNode } from 'react';
import {
  createHomeFeedWindow,
  HOME_FEED_HISTORY_CURSOR_LIMIT,
  HOME_FEED_HISTORY_KEY,
  homeFeedHistoryState,
  homeFeedNavigationDescriptor,
  readHomeFeedNavigationDescriptor,
  type FeedInput,
  type FeedItem,
  type FeedStream,
  type HomeFeedResult,
} from './home-feed-read';

const HomeFeedSpaceControl = lazy(async () => ({
  default: (await import('./home-feed-space-control')).HomeFeedSpaceControl,
}));
const HomeFeedKindControl = lazy(async () => ({
  default: (await import('./home-feed-kind-control')).HomeFeedKindControl,
}));
const HomeFeedQuestionControl = lazy(async () => ({
  default: (await import('./home-feed-question-control')).HomeFeedQuestionControl,
}));

function requestIdentity({ stream, cursor, kind, spaceId, ratingQuestionId }: FeedInput) {
  return JSON.stringify([stream, cursor ?? null, kind ?? null, spaceId ?? null, ratingQuestionId ?? null]);
}

function selectionIdentity({ stream, kind, spaceId, ratingQuestionId }: FeedInput) {
  return JSON.stringify([stream, kind ?? null, spaceId ?? null, ratingQuestionId ?? null]);
}

export function HomeFeed({
  result,
  locale,
  as: Root = 'main',
  stream = 'home',
  signedIn = false,
  busy = false,
  input,
  onSelect,
  activeFilters = [],
  filterSelections = [],
  onClearFilters,
  kindControl,
  spaceControl,
  questionControl,
  catalogue,
  verification,
  suppressResultMessage = false,
  onRetry,
  onNext,
  onRestart,
  onRefresh,
  refreshPending = false,
  nextPending = false,
  refreshed,
  autoNext = false,
  pagingProblem,
  refreshProblem,
  onReviewOccurrence,
  renderWindows,
}: {
  result: HomeFeedResult;
  locale: string;
  as?: 'main' | 'div' | undefined;
  stream?: FeedStream;
  signedIn?: boolean;
  busy?: boolean;
  /** Current native request: a replacement selection or refresh cancels pagination focus. */
  input?: FeedInput;
  onSelect?: (stream: FeedStream) => void;
  activeFilters?: ReactNode[];
  filterSelections?: readonly HomeFeedFilterSummary[];
  onClearFilters?: (() => void) | undefined;
  kindControl?: ReactNode;
  spaceControl?: ReactNode;
  questionControl?: ReactNode;
  /** Native route TypeLists; the feed and Search retain their own adapters. */
  catalogue?: ReactNode;
  verification?: VerificationConfig | undefined;
  /** The selected metadata control already explains and recovers its own blocked selection. */
  suppressResultMessage?: boolean;
  onRetry?: () => void;
  onNext?: (cursor: string) => void;
  onRestart?: () => void;
  onRefresh?: () => void;
  refreshPending?: boolean;
  nextPending?: boolean;
  refreshed?: 'added' | 'empty' | undefined;
  autoNext?: boolean;
  pagingProblem?: ReactNode;
  refreshProblem?: ReactNode;
  onReviewOccurrence?: (occurrence: string) => void;
  renderWindows?: (recovery: ReturnType<typeof useHomeReactionRecovery>) => ReactNode;
}) {
  const options = { locale: locale as Locale };
  const [mounted, setMounted] = useState(false);
  const filterId = useId();
  const root = useRef<HTMLElement>(null);
  const boundary = useRef<HTMLElement>(null);
  const advancing = useRef<{ request: string | null; from?: string | null; trigger?: HTMLButtonElement } | null>(null);
  const requestKey = input ? requestIdentity(input) : null;
  useEffect(() => {
    if (!advancing.current) return;
    if (busy && advancing.current.trigger && advancing.current.from === requestKey) return;
    if (requestKey !== null && advancing.current.request !== requestKey) {
      advancing.current = null;
      return;
    }
    if (busy) return;
    const { trigger } = advancing.current;
    advancing.current = null;
    // Appended rows keep their reader in place. Hand off focus only when their More control disappeared.
    if (trigger && (trigger.isConnected || trigger.ownerDocument.activeElement !== trigger.ownerDocument.body)) return;
    boundary.current?.focus({ preventScroll: true });
    boundary.current?.scrollIntoView?.({ block: 'start' });
  }, [busy, result, requestKey]);
  const [filterPanelState, setFilterPanelState] = useState<'unopened' | 'open' | 'closed'>('unopened');
  const filtersOpen = filterPanelState === 'open';
  const setFiltersOpen = (open: boolean) => setFilterPanelState(open ? 'open' : 'closed');
  const filterPanel = useRef<HTMLDivElement>(null);
  const focusFirstFilter = () =>
    filterPanel.current
      ?.querySelector<HTMLElement>('button:not(:disabled), input:not(:disabled), a[href], select:not(:disabled)')
      ?.focus();
  useEffect(() => setMounted(true), []);
  const page = result.state === 'ready' ? result.page : undefined;
  const reactions = useHomeReactionCurrentness(
    renderWindows ? { state: 'loading', code: 'loading' } : result,
    input,
    stream,
    signedIn,
    busy,
  );
  const recovery = useHomeReactionRecovery(onReviewOccurrence ?? onRetry);
  const { more, pull } = useHomeFeedPaging(root, page?.next, autoNext && !busy, onNext, onRefresh);
  const hasPreparing = page ? Object.values(page.sources).includes('preparing') : false;
  const hasUnavailable = page ? Object.values(page.sources).includes('unavailable') : false;
  const results: FeedResultsResult<FeedItem> =
    result.state === 'ready'
      ? {
          state: 'ready',
          items: result.page.feedItems,
          hasNext: result.page.next !== null,
          availability: {
            state: hasPreparing || hasUnavailable ? 'partial' : 'complete',
            sources: result.page.sources,
          },
        }
      : result.state === 'loading'
        ? { state: 'loading', code: result.code }
        : { state: result.state, code: result.code };
  const emptyContext: FeedEmptyContext = input?.cursor
    ? 'continuation'
    : filterSelections.length || activeFilters.length || input?.kind || input?.spaceId || input?.ratingQuestionId
      ? 'filtered'
      : stream === 'following'
        ? 'following'
        : 'discovery';
  const resultMessages = homeFeedRecoveryMessages(locale, emptyContext);
  const feedHeading = stream === 'following' ? m.home_feed_following({}, options) : m.home_feed_discovery({}, options);
  return (
    <Root
      ref={(node) => {
        root.current = node;
      }}
      className="mx-auto w-full min-w-0 max-w-[50rem] space-y-4 text-foreground sm:space-y-5"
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
          onSelect={onSelect}
          open={filtersOpen}
          onOpenChange={setFiltersOpen}
          id={filterId}
          panelRef={filterPanel}
          selections={filterSelections}
          onClear={onClearFilters}
          legacySummary={activeFilters}
          refreshAction={
            onRefresh ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-lg"
                disabled={busy}
                aria-label={m.home_feed_refresh({}, options)}
                title={m.home_feed_refresh({}, options)}
                onClick={onRefresh}
              >
                <RefreshCw className={refreshPending ? 'motion-safe:animate-spin' : undefined} aria-hidden="true" />
              </Button>
            ) : null
          }
        >
          {filterPanelState !== 'unopened' && (
            <Suspense
              fallback={
                <p role="status" data-home-filter-loading>
                  {m.candidate_loading({}, options)}
                </p>
              }
            >
              {kindControl}
              {spaceControl}
              {questionControl}
            </Suspense>
          )}
        </HomeFeedControls>
      </header>
      {onRefresh ? (
        <p role="status" className={refreshed ? 'text-sm text-muted-foreground' : 'sr-only'}>
          {refreshed === 'added'
            ? m.home_feed_refresh_added({}, options)
            : refreshed === 'empty'
              ? m.home_feed_refresh_empty({}, options)
              : null}
        </p>
      ) : null}
      {refreshProblem}
      <div className="relative min-w-0 space-y-4">
        {pull ? (
          <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex justify-center" aria-hidden="true">
            <span className="flex items-center gap-2 rounded-full border bg-popover px-3 py-2 text-sm font-medium text-popover-foreground shadow-sm">
              <RefreshCw className="size-4" />
              {pull === 'ready' ? m.home_feed_release({}, options) : m.home_feed_pull({}, options)}
            </span>
          </div>
        ) : null}
        <HomeReactionRecovery scope={recovery} locale={locale} onRefresh={onRetry} />
        {signedIn ? <h2 className="sr-only">{feedHeading}</h2> : null}
        <FeedResults
          boundaryRef={boundary}
          regionLabel={feedHeading}
          itemHeadingLevel={3}
          emptyHeadingLevel={3}
          listAs="ol"
          listClassName="list-none divide-y divide-border/60"
          result={results}
          busy={busy}
          messages={resultMessages}
          emptyContext={emptyContext}
          failureActions={{
            auth: (
              <a
                href={websiteSignInHref(`/${locale}`)}
                className={`${buttonVariants()} h-auto min-h-7 max-w-full whitespace-normal`}
              >
                {m.account_sign_in({}, options)}
              </a>
            ),
          }}
          getItemKey={(item) => item.id}
          itemPresentation={(item) =>
            homeFeedItemPresentation(
              item,
              locale,
              reactions.origin,
              stream === 'following' ? 'following' : !signedIn ? 'discovery' : undefined,
            )
          }
          renderItems={renderWindows?.(recovery)}
          renderItem={(item, presentation) => (
            <HomeFeedCard
              item={item}
              presentation={presentation}
              reactions={reactions}
              recovery={recovery}
              locale={locale}
              signedIn={signedIn}
              verification={verification}
              page={page}
              busy={busy}
              onRetry={onRetry}
            />
          )}
          onRetry={onRetry}
          onRestart={onRestart}
          suppressResultMessage={suppressResultMessage}
          nextControl={
            page?.next && onNext ? (
              <Button
                variant="outline"
                disabled={busy || !page.next || Boolean(pagingProblem)}
                onClick={(event) => {
                  if (busy || advancing.current || !page.next) return;
                  const trigger = event.currentTarget;
                  if (!renderWindows || trigger.ownerDocument.activeElement === trigger) {
                    advancing.current = {
                      request: input ? requestIdentity({ ...input, cursor: page.next }) : null,
                      ...(renderWindows ? { trigger, from: requestKey } : {}),
                    };
                  }
                  onNext(page.next);
                }}
              >
                {nextPending || (busy && advancing.current)
                  ? m.home_feed_loading({}, options)
                  : m.library_next_page({}, options)}
              </Button>
            ) : undefined
          }
          emptyActions={
            <>
              {emptyContext === 'continuation' && !page?.next && onRestart ? (
                <Button variant="outline" disabled={busy} onClick={onRestart}>
                  {m.home_feed_restart({}, options)}
                </Button>
              ) : null}
              {emptyContext === 'filtered' ? (
                <Button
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
              <a
                href={`/${locale}/search`}
                className={`${buttonVariants({ variant: 'link' })} h-auto min-h-7 max-w-full whitespace-normal`}
              >
                {m.search_heading({}, options)}
              </a>
              {stream === 'following' && onSelect ? (
                <Button variant="outline" disabled={busy} onClick={() => onSelect('home')}>
                  {m.home_feed_discovery({}, options)}
                </Button>
              ) : null}
            </>
          }
        />
        {pagingProblem}
        {page?.next && onNext ? <div ref={more} className="h-px" aria-hidden="true" data-feed-next-sentinel /> : null}
      </div>
      {stream === 'home' && (!page || page.sources.discovery !== 'ready') ? catalogue : null}
    </Root>
  );
}

/** Route and stories both mount this bounded default consumer. Viewer changes remount it synchronously. */
export function HomeFeedConsumer({
  initial,
  locale,
  as,
  signedIn,
  read,
  readKinds,
  readSpace,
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
  read: (input: FeedInput, signal: AbortSignal) => Promise<HomeFeedResult>;
  readKinds: HomeKindsReader;
  readSpace: HomeSpaceReader;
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
      spaces.retire();
      const { cursor: _cursor, ratingQuestionId: _question, ...selection } = window.snapshot().input;
      const input = { ...selection, ...(question ? { ratingQuestionId: question.id } : {}) };
      window.retire(result && result.status !== 'ready' ? questionFeedFailure(result) : undefined, input);
      if ((!question || result?.status === 'ready') && !loadRefusal(input)) void window.load(input);
    }),
  )[0];
  const spaces = useState(() =>
    createHomeSpaceSelection(readSpace, (space, available) => {
      if (clearingSelections.current) return;
      restoreGeneration.current++;
      choices.retire();
      questions.retire();
      const { cursor: _cursor, spaceId: _space, ...selection } = window.snapshot().input;
      const input = { ...selection, ...(space ? { spaceId: space.spaceId } : {}) };
      const current =
        typeof globalThis.window === 'undefined'
          ? undefined
          : readHomeFeedNavigationDescriptor(globalThis.window.history.state, globalThis.window.location, locale)
              ?.input;
      saveNavigation(input, current && selectionIdentity(current) === selectionIdentity(input) ? 'replace' : 'push');
      window.retire(available ? undefined : { state: 'unavailable', code: 'space_unavailable' }, input);
      if (available && !loadRefusal(input)) void window.load(input);
    }),
  )[0];
  // These stores retain metadata only. Every feed request still goes through the single window.
  function loadRefusal(input: FeedInput): boolean {
    if (!spaces.snapshot().available) {
      window.retire({ state: 'unavailable', code: 'space_unavailable' }, input);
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
    spaces.retire();
    questions.retire();
    window.retire(undefined, input);
    if (!loadRefusal(input)) void window.load(input);
  };
  const retry = () => {
    if (!spaces.snapshot().available) {
      if (spaces.snapshot().selected) void spaces.refresh();
      else void spaces.retry();
    } else if (
      window.snapshot().input.ratingQuestionId &&
      (questions.snapshot().selection !== 'ready' ||
        questions.snapshot().selected?.id !== window.snapshot().input.ratingQuestionId)
    ) {
      if (questions.snapshot().selected?.id === window.snapshot().input.ratingQuestionId) void questions.refresh();
      else void restoreSelection(window.snapshot().input);
    } else void window.retry();
  };
  const questionSnapshot = useSyncExternalStore(questions.subscribe, questions.snapshot, questions.snapshot);
  const spaceSnapshot = useSyncExternalStore(spaces.subscribe, spaces.snapshot, spaces.snapshot);
  const kinds = useSyncExternalStore(choices.subscribe, choices.snapshot, choices.snapshot);
  const snapshot = useSyncExternalStore(window.subscribe, window.snapshot, window.snapshot);
  useEffect(
    () => () => {
      choices.retire();
      spaces.retire();
      questions.retire();
    },
    [choices, spaces, questions],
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
      spaces.clear();
      void questions.select(undefined);
    } finally {
      clearingSelections.current = false;
    }
    loadSelection({ stream });
  };
  const filterSelections: HomeFeedFilterSummary[] = [];
  const suppliedKind = kinds.kinds?.values.find((kind) => kind.id === snapshot.input.kind);
  const selectedKind = suppliedKind ? homeKindChoice(suppliedKind, locale) : kinds.selected;
  if (snapshot.input.kind) {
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
  if (snapshot.input.spaceId) {
    const selected = spaceSnapshot.selected;
    filterSelections.push({
      key: 'space',
      label: m.home_space_selected({}, options),
      value: selected?.title ?? m.home_filter_metadata_unavailable({}, options),
      description: selected?.address ? `/spaces/${selected.address}` : undefined,
      state:
        spaceSnapshot.status === 'loading'
          ? m.home_space_loading({}, options)
          : !spaceSnapshot.available
            ? spaceSnapshot.status === 'denied'
              ? m.home_feed_denied({}, options)
              : spaceSnapshot.status === 'auth'
                ? m.home_feed_auth({}, options)
                : spaceSnapshot.status === 'closed'
                  ? m.home_feed_closed({}, options)
                  : m.home_space_unavailable({}, options)
            : undefined,
      onRemove: spaces.clear,
    });
  }
  // The producer refuses a selected question's feed before enumeration; the question's own control explains it.
  const questionRefused =
    Boolean(questionSnapshot.selected) &&
    snapshot.result.state === 'unavailable' &&
    snapshot.result.code === 'dependency_unavailable';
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
  const spaceOwnsResultMessage =
    Boolean(spaceSnapshot.selected) &&
    !spaceSnapshot.available &&
    currentResult.state === 'unavailable' &&
    currentResult.code === 'space_unavailable';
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
  const filterOwnsResultMessage = spaceOwnsResultMessage || questionOwnsResultMessage;
  const restoreSelection = async (input: FeedInput, frontierUnavailable = false) => {
    const current = ++restoreGeneration.current;
    choices.retire();
    spaces.retire();
    questions.retire();
    window.retire({ state: 'loading', code: 'loading' }, input);
    choices.select(input.kind ? { id: input.kind, text: '' } : undefined);
    // Retire the previous question meaning before a Space refusal can stop restoration.
    void questions.restore(undefined);
    const space = await spaces.restore(input.spaceId);
    if (current !== restoreGeneration.current) return;
    if (input.spaceId && space === undefined) return;
    if (input.spaceId && space?.status !== 'ready') {
      window.retire({ state: 'unavailable', code: 'space_unavailable' }, input);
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
  const restoreFromHistory = (force: boolean) => {
    if (typeof globalThis.window === 'undefined') return;
    const browser = globalThis.window;
    const descriptor = readHomeFeedNavigationDescriptor(browser.history.state, browser.location, locale);
    const input =
      descriptor?.input && (signedIn || descriptor.input.stream !== 'following')
        ? descriptor.input
        : { stream: 'home' as const };
    // A fresh history entry already represents unfiltered Home. A redundant replace starts another router load.
    if (
      (!descriptor && Object.hasOwn(browser.history.state ?? {}, HOME_FEED_HISTORY_KEY)) ||
      (!signedIn && descriptor?.input.stream === 'following')
    ) {
      saveNavigation(input, 'replace');
    }
    const current = window.snapshot();
    if (
      force &&
      (requestIdentity(current.input) === requestIdentity(input) ||
        (!input.cursor &&
          !descriptor?.frontierUnavailable &&
          selectionIdentity(current.input) === selectionIdentity(input)) ||
        (descriptor?.frontierUnavailable === true &&
          typeof current.input.cursor === 'string' &&
          current.input.cursor.length > HOME_FEED_HISTORY_CURSOR_LIMIT &&
          selectionIdentity(current.input) === selectionIdentity(input))) &&
      current.result.state === 'ready'
    )
      return;
    if (
      !force &&
      !signedIn &&
      !descriptor?.frontierUnavailable &&
      requestIdentity(current.input) === requestIdentity(input) &&
      current.result.state === 'ready'
    ) {
      void spaces.restore(input.spaceId);
      void questions.restore(input.ratingQuestionId);
      choices.select(input.kind ? { id: input.kind, text: '' } : undefined);
      return;
    }
    void restoreSelection(input, descriptor?.frontierUnavailable === true);
  };
  useEffect(() => {
    if (seed.current === initial) return;
    seed.current = initial;
    if (!signedIn) window.adoptSeed(initial);
  }, [initial, signedIn, window]);
  useEffect(() => {
    const popstate = () => restoreFromHistory(true);
    const pageshow = (event: PageTransitionEvent) => {
      if (event.persisted) restoreFromHistory(true);
    };
    globalThis.window.addEventListener('popstate', popstate);
    globalThis.window.addEventListener('pageshow', pageshow);
    restoreFromHistory(false);
    return () => {
      globalThis.window.removeEventListener('popstate', popstate);
      globalThis.window.removeEventListener('pageshow', pageshow);
      restoreGeneration.current++;
      choices.retire();
      spaces.retire();
      questions.retire();
      window.clear();
    };
  }, [window, signedIn, locale]);
  const visibleResult = useMemo<HomeFeedResult>(() => {
    if (snapshot.result.state !== 'ready') return snapshot.result;
    return {
      state: 'ready',
      page: {
        ...snapshot.result.page,
        feedItems: snapshot.pages.flatMap(({ result, itemIds }) =>
          result.page.feedItems.filter((item) => itemIds.has(item.id)),
        ),
        next: snapshot.next,
      },
    };
  }, [snapshot]);
  const refresh = () => {
    const current = window.snapshot();
    if (current.busy || loadRefusal(current.input)) return;
    void window.refresh();
  };
  const problem = snapshot.problem;
  const problemView = problem ? (
    <div className="flex flex-wrap items-center gap-2 text-sm" role="status" data-feed-paging-problem>
      <span>
        {
          homeFeedRecoveryMessages(locale, 'discovery').failure[
            problem.failure.state === 'loading' ? 'unavailable' : problem.failure.state
          ]
        }
      </span>
      <Button
        type="button"
        variant="outline"
        disabled={snapshot.busy}
        onClick={() => {
          if (problem.failure.state === 'cursor') {
            const { cursor: _cursor, ...input } = snapshot.input;
            loadSelection(input, 'replace');
          } else retry();
        }}
      >
        {problem.failure.state === 'cursor' ? m.home_feed_restart({}, options) : m.editorial_retry({}, options)}
      </Button>
    </div>
  ) : null;
  return (
    <HomeFeed
      result={visibleResult}
      autoNext={snapshot.autoNext && !problem}
      onRefresh={refresh}
      refreshPending={snapshot.pending?.type === 'refresh'}
      nextPending={snapshot.pending?.type === 'next'}
      refreshed={snapshot.refreshed}
      onReviewOccurrence={(occurrence) => {
        const visit = window.snapshot().pages.find((page) => page.itemIds.has(occurrence));
        if (visit) void window.review(visit);
      }}
      pagingProblem={problem?.request.type === 'refresh' ? null : problemView}
      refreshProblem={problem?.request.type === 'refresh' ? problemView : null}
      renderWindows={(recovery) =>
        snapshot.pages.map((visit) => (
          <HomeFeedWindowRows
            key={visit.key}
            window={window}
            visit={visit}
            locale={locale}
            signedIn={signedIn}
            reader={reader}
            credentialEpoch={credentialEpoch}
            verification={verification}
            recovery={recovery}
            read={read}
            homeWorkLibrary={visit.input.cursor === undefined ? homeWorkLibrary : undefined}
            catalogueObservation={catalogueObservation}
          />
        ))
      }
      as={as}
      catalogue={catalogue}
      verification={verification}
      locale={locale}
      signedIn={signedIn}
      stream={snapshot.input.stream}
      busy={snapshot.busy}
      input={snapshot.input}
      filterSelections={filterSelections}
      onClearFilters={clearFilters}
      suppressResultMessage={filterOwnsResultMessage}
      spaceControl={
        <HomeFeedSpaceControl selection={spaces} snapshot={spaceSnapshot} locale={locale} origin={origin} />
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
        const { cursor: _cursor, ...selection } = snapshot.input;
        loadSelection({ ...selection, stream });
      }}
      onRetry={retry}
      onRestart={() => {
        const { cursor: _cursor, ...selection } = snapshot.input;
        loadSelection(selection, 'replace');
      }}
      onNext={(cursor) => {
        if (!loadRefusal(window.snapshot().input)) void window.append(cursor);
      }}
    />
  );
}
