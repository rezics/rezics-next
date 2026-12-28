import { hashKey } from '@tanstack/react-query';
import { useFeedContinuity } from '../../feeds/continuity';
import { savedFeedPosition, type FeedPlace } from '../../feeds/reading-place';
import { advanceFeedTrail, previousPosition } from '../../feeds/feed-trail';
import { SortOption, SortSelector } from '@rezics/ui/sort-selector';
import { DropdownMenuGroup, DropdownMenuLabel } from '@rezics/ui/shadcn/dropdown-menu';
import { PageSort, compareDates } from './page-sort';
import { useRouter } from '@tanstack/react-router';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { saveReadingEntry } from '../../shell/reading-history';
import { websiteSignInHref } from '../../session/return-target';
import {
  useContext,
  useEffect,
  useEffectEvent,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { useContinuousList, type ContinueList } from '@rezics/ui/hooks/use-continuous-list';
import { readFeedBrowsing, useFeedBrowsing } from './browsing';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { startTrail, type PageMove, type PageTrail } from '../../search/visited-pages';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { CommunityFeedLayout, FeedInformationSidebar } from './community-feed-layout';
import { HomeExplore, HomePageOutline } from './home-navigation';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { publicCollectionDirectoryHref } from '../../search/contracts/collection-directory';
import { FeedResults, type FeedResultsResult } from './feed-results';
import { homeFeedRecoveryMessages, type FeedEmptyContext } from './feed-empty-state';
import type { HomeWorkLibraryProjection } from './home-work-library/contract';
import { HomeBatch, type BatchBindings } from './home-feed-batch';
import { HomeReactionRecovery, useHomeReactionRecovery } from './home-reaction-currentness-recovery';
import { useFeedTuning, sessionFocus } from '../../feeds/use-tuning';
import { positionKey } from '../../feeds/position-key';
import { SidebarContext } from '../../shell/sidebar-controls';
import { feedCardLabel, feedTuningText } from './card-presentation';
import { graphemePrefix } from '../../threads/prose-prefix';
import { homeFeedTitle } from './home-feed-destination';
import type { VerificationConfig } from '../../report/turnstile';
import {
  createHomeKindChoices,
  homeKindChoice,
  type HomeKindChoice,
  type HomeKindsReader,
} from '../pages/home-feed-kinds';
import { createHomeRealmSelection } from './home-feed-realms';
import { type HomeRealmReader } from '../pages/realm-lookup';
import { HomeFeedRealmControl } from './home-feed-realm-control';
import { HomeFeedKindControl } from './home-feed-kind-control';
import { HomeFeedQuestionControl } from './home-feed-question-control';
import { HomeFeedControls } from './home-feed-controls';
import { HOME_TAB_KEY, useHomeTab } from '../../feeds/use-home-tab';
import type { SelectHomeFeed } from '../../feeds/navigation';
import type { HomeFeedFilterSummary } from './home-feed-filter-summary';
import {
  createHomeQuestionChoices,
  questionFeedFailure,
  type HomeQuestionsReader,
  type HomeQuestionReader,
} from '../pages/home-feed-questions';
import type { MouseEvent, ReactNode, Ref } from 'react';
import {
  createHomeFeedWindow,
  followingEntryForReader,
  previousFeedPage,
  homeReplay,
  incompleteHomeSource,
  type FeedBatch,
  type FeedPosition,
  HOME_FEED_BATCHES,
  HOME_FEED_HISTORY_CURSOR_LIMIT,
  HOME_FEED_HISTORY_KEY,
  homeFeedHistoryState,
  homeFeedNavigationDescriptor,
  readHomeFeedNavigationDescriptor,
  type FeedWindow,
} from './home-feed-window';
import type { FeedInput, FeedItem, FeedStream, HomeFeedResult } from '../pages/home-feed-read';

function idleHome() {
  return !document.hidden && !globalThis.window.scrollY && document.activeElement === document.body;
}

// Only the last activated entry can return. Keep ordering out of the URL and the native request.
type StreamOrder = 'default' | 'new' | 'oldest' | 'title';
type CollectionOpener = { href: string; choice: string | undefined };
const returnReading = new WeakMap<
  object,
  {
    key: string;
    owner: string;
    order: StreamOrder;
    input: FeedInput;
    neighbors: FeedPosition;
    collection?: CollectionOpener;
    kindLabel?: Pick<HomeKindChoice, 'id' | 'text' | 'lang'>;
  }
>();

type CaptureReading = () => { input: FeedInput; neighbors: FeedPosition } | undefined;

type FollowingOrder = Exclude<StreamOrder, 'new'>;

function FollowingSort({
  batchLabel,
  order,
  onChange,
  locale,
}: {
  batchLabel: string;
  order: FollowingOrder;
  onChange: (order: FollowingOrder) => void;
  locale: Locale;
}) {
  const options = { locale };
  const scope = order === 'default' ? m.feeds_activity({}, options) : batchLabel;
  const labels = {
    default: m.library_sort_newest({}, options),
    oldest: m.board_sort_oldest({}, options),
    title: m.rw_collections_title({}, options),
  };
  return (
    <div data-slot="page-sort" className="inline-flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
      <span aria-hidden className={order === 'default' ? 'hidden sm:inline' : undefined}>
        {scope}
      </span>
      <SortSelector label={scope} current={labels[order]}>
        <SortOption selected={order === 'default'} onSelect={() => onChange('default')}>
          {labels.default}
        </SortOption>
        <DropdownMenuGroup>
          <DropdownMenuLabel>{batchLabel}</DropdownMenuLabel>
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

function requestIdentity(input: FeedInput) {
  return hashKey([input]);
}

function selectionIdentity({ cursor: _cursor, ...selection }: FeedInput) {
  return hashKey([selection]);
}

function readingScope(locale: string, reader: string | null | undefined, tabId: string, input: FeedInput) {
  return JSON.stringify(['home', locale, reader ?? null, tabId, selectionIdentity(input)]);
}

function atPosition({ cursor: _cursor, ...selection }: FeedInput, cursor?: string): FeedInput {
  return cursor ? { ...selection, cursor } : selection;
}

function restoredNeighbors(input: FeedInput, place: FeedPlace, paged: boolean): FeedPosition {
  const prior = !paged && place.before && previousPosition(place);
  return {
    trail: place.trail,
    ...(place.replay && { replay: place.replay }),
    ...(prior && { before: atPosition(input, prior.cursor) }),
    ...(!paged && place.anchor && !place.cursor && { find: place.anchor.key }),
    ...(!paged && place.after && { after: true }),
  };
}

export function HomeFeed({
  captureReading,
  result,
  bindings,
  locale,
  as: Root = 'main',
  stream = 'home',
  tabId = stream,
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
  onDirection,
  filterSelections = [],
  selectedKind,
  onClearFilters,
  kindControl,
  realmControl,
  questionControl,
  catalogue,
  verification,
  suppressResultMessage = false,
  onRetry,
  onNext,
  onPage,
  onKeepPage,
  onPrevious,
  onVisit,
  onRestart,
}: {
  result: HomeFeedResult;
  captureReading?: Ref<CaptureReading>;
  bindings?: BatchBindings;
  locale: string;
  as?: 'main' | 'div' | undefined;
  stream?: FeedStream;
  tabId?: string;
  signedIn?: boolean;
  signedOut?: boolean;
  readerReady?: boolean;
  reader?: string | null | undefined;
  busy?: boolean;
  background?: boolean;
  applied?: FeedInput | undefined;
  refreshFailure?: FeedWindow['refreshFailure'];
  /** Explicit continuation may move focus only within the same selection. */
  input?: FeedInput;
  onSelect?: SelectHomeFeed;
  onDirection?: (focus?: string) => void;
  filterSelections?: readonly HomeFeedFilterSummary[];
  selectedKind?: HomeKindChoice | undefined;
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
  onNext?: ContinueList;
  onKeepPage?: (batch: FeedBatch) => void;
  onPrevious?: (guard?: () => boolean) => void;
  onVisit?: (target: FeedPlace, latest: boolean) => boolean;
  onPage?: (input: FeedInput, trail: PageTrail) => void;
  onRestart?: () => void;
}) {
  const options = { locale: locale as Locale };

  const displayed = applied ?? input;
  const stale = busy || !!refreshFailure;
  const loading = result.state === 'loading' && !suppressResultMessage;
  useLoadingFeedback(loading, 'cover');
  useLoadingFeedback(!background && busy && !loading);
  const [mounted, setMounted] = useState(false);
  const filterId = useId();
  const browsing = useFeedBrowsing();
  const wantsPages = browsing === 'pages' && !!onPage;
  const [paged, setPaged] = useState(wantsPages);
  const trail = bindings?.snapshot.trail ?? startTrail(displayed?.cursor);
  const boundary = useRef<HTMLElement>(null);
  const pageTop = useRef<HTMLDivElement>(null);
  const edge = useRef<HTMLButtonElement>(null);
  const upperEdge = useRef<HTMLButtonElement>(null);
  const backward = bindings?.snapshot.prepending;
  const previous = bindings && previousFeedPage(bindings.snapshot);
  const previousFailure = bindings?.snapshot.prependFailure;
  const appending = bindings?.snapshot.appending === true;
  const failure = bindings?.snapshot.appendFailure;
  const advancing = useRef<{
    button: HTMLButtonElement;
    selection: string;
    previous: Set<string>;
    backwards?: boolean;
  } | null>(null);
  const requestKey = input ? selectionIdentity(input) : '';
  useLayoutEffect(() => {
    const pending = advancing.current;
    if (!pending || appending || busy) return;
    advancing.current = null;
    if (pending.selection !== requestKey || refreshFailure) return;
    const { button, previous } = pending;
    const { activeElement, body } = button.ownerDocument;
    if (activeElement !== button && (button.isConnected || activeElement !== body)) return;
    const region = boundary.current;
    if (!region) return;
    if (pending.backwards ? previousFailure : failure) {
      (pending.backwards ? upperEdge : edge).current?.focus({ preventScroll: true });
      return;
    }
    const added = Array.from(region.querySelectorAll<HTMLElement>('[data-feed-id]')).find(
      (row) => !previous.has(row.dataset.feedId!),
    );
    // Focusing a cover link here would open its preview over the next title. Tab reaches that link.
    const target = added ?? (pending.backwards ? upperEdge.current : edge.current) ?? region;
    target.focus({ preventScroll: true });
    const start = paged ? (pageTop.current ?? target) : target;
    start.scrollIntoView?.({ block: 'start' });
  }, [busy, appending, failure, previousFailure, result, requestKey, refreshFailure, paged]);
  function restart(event: MouseEvent<HTMLButtonElement>) {
    if (!onRestart || busy || advancing.current) return;
    advancing.current = { button: event.currentTarget, selection: requestKey, previous: new Set() };
    onRestart();
  }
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
      ? JSON.stringify([locale, reader ?? null, tabId, requestKey])
      : undefined;
  const matchesEntry = (browser: Window) => {
    const selection = readHomeFeedNavigationDescriptor(browser.history.state, browser.location, locale);
    if (!selection && Object.hasOwn(browser.history.state ?? {}, HOME_FEED_HISTORY_KEY)) return false;
    return !selection?.frontierUnavailable && selectionIdentity(selection?.input ?? { stream: 'home' }) === requestKey;
  };
  const [orders, setOrders] = useState<Record<string, StreamOrder>>({});
  const selection = orders[tabId] ?? 'default';
  const setOrder = (value: StreamOrder) => setOrders((current) => ({ ...current, [tabId]: value }));
  useLayoutEffect(() => {
    const region = boundary.current;
    const browser = region?.ownerDocument.defaultView;
    if (!router || !region || !browser || !returnOwner || !matchesEntry(browser)) return;
    const saved = returnReading.get(router);
    let collection: CollectionOpener | undefined;
    if (saved && saved.key === router.history.location.state.__TSR_key && saved.owner === returnOwner) {
      if (
        !input ||
        (requestIdentity(saved.input) !== requestIdentity(input) &&
          !bindings?.snapshot.earlier?.some((batch) => requestIdentity(batch.input) === requestIdentity(saved.input)))
      )
        return;
      if (selection !== saved.order) {
        setOrder(saved.order);
        return;
      }
      collection = saved.collection;
      returnReading.delete(router);
    }
    restoreHistoryReturnFocus(router, 'home-feed', region, returnOwner, (id) => {
      if (id === 'book-catalogue')
        return region.querySelector<HTMLAnchorElement>('a[data-history-return-key="book-catalogue"]') ?? undefined;
      const row = Array.from(region.querySelectorAll<HTMLElement>('[data-feed-id]')).find(
        (row) => row.dataset.feedId === id,
      );
      const primary = row?.querySelector<HTMLAnchorElement>('a[data-content-item-link="home-activity"]');
      if (!row || !primary || (collection && primary.getAttribute('href') !== collection.href)) return;
      // A changed or withheld occurrence can fall back only to the same admitted Collection.
      const choice = collection?.choice;
      if (!choice) return primary;
      return (
        Array.from(row.querySelectorAll<HTMLAnchorElement>('a[data-collection-return-key]')).find(
          (link) => link.dataset.collectionReturnKey === choice,
        ) ?? primary
      );
    });
  }, [page, returnOwner, router, selection]);

  const refreshCard = (occurrence: string) => {
    if (!bindings) return onRetry?.();
    const group = groups.find(({ items }) => items.some((item) => item.id === occurrence));
    if (group) void bindings.window.refreshBatch(group.batch);
  };
  const recovery = useHomeReactionRecovery(refreshCard);
  function open(event: MouseEvent<HTMLLIElement>, item: FeedItem, hrefForItem: string | undefined, batch: FeedBatch) {
    if (
      !router ||
      !returnOwner ||
      refreshing?.result === batch.result ||
      retryBatches?.some((item) => item.result === batch.result)
    )
      return;
    const browser = event.currentTarget.ownerDocument.defaultView;
    if (!browser || !(event.target instanceof browser.Element) || !matchesEntry(browser)) return;
    const link = event.target.closest<HTMLAnchorElement>(
      'a[data-content-item-link="home-activity"], a[data-slot="feed-library-action"], a[data-slot="community-activity"], ' +
        '[data-feed-card-author] a, [data-feed-card-reviewed-subject] a, [data-feed-card-parent] a, ' +
        'a[data-slot="feed-open-subject"], [data-feed-work-authors] a, .feed-passage a, a[data-collection-return-key]',
    );
    const href = link?.getAttribute('href');
    if (!link || !href || link.origin !== browser.location.origin || !hrefForItem) return;
    if (link.dataset.contentItemLink === 'home-activity' && href !== hrefForItem) return;
    const key = router.history.location.state.__TSR_key;
    if ((link.target && link.target !== '_self') || link.hasAttribute('download')) return;
    const collection =
      item.destination.kind === 'collection'
        ? { href: hrefForItem, choice: link.dataset.collectionReturnKey }
        : undefined;
    const opener = collection?.choice
      ? link
      : (event.currentTarget.querySelector<HTMLAnchorElement>('a[data-content-item-link="home-activity"]') ?? link);
    if (!key || !rememberHistoryReturnFocus(router, 'home-feed', event, returnOwner, { link: opener, key: item.id }))
      return;
    if (link.dataset.contentItemLink === 'home-activity' || link.dataset.slot === 'feed-open-subject')
      tuning.learn(item);
    const neighbors = readingNeighbors(batch, browser);
    if ((batch.input.cursor?.length ?? 0) <= HOME_FEED_HISTORY_CURSOR_LIMIT)
      returnReading.set(router, {
        key,
        owner: returnOwner,
        order: selection,
        input: batch.input,
        neighbors,
        ...(collection ? { collection } : {}),
        // The public label is display-only and never part of a history entry or selector.
        ...(selectedKind &&
          selectedKind.id === batch.input.kind &&
          selectedKind.text && {
            kindLabel: {
              id: selectedKind.id,
              text: selectedKind.text,
              ...(selectedKind.lang && { lang: selectedKind.lang }),
            },
          }),
      });
    else returnReading.delete(router);
    event.preventDefault();
    void router.navigate({ href });
  }

  function readingNeighbors(batch: FeedBatch, browser: Window) {
    const index = groups.findIndex((group) => group.batch === batch);
    const previous = groups[index - 1]?.batch.input;
    const positions = new Set(groups[index]?.items.map((item) => item.id));
    const rows = Array.from(boundary.current?.querySelectorAll<HTMLElement>('[data-feed-id]') ?? []).filter((row) =>
      positions.has(row.dataset.feedId!),
    );
    const neighbors: FeedPosition = {
      ...(replay && { replay }),
      trail:
        batch.input.cursor === displayed?.cursor
          ? trail
          : advanceFeedTrail(trail, displayed?.cursor, batch.input.cursor, 'previous'),
    };
    if (
      previous &&
      (previous.cursor?.length ?? 0) <= HOME_FEED_HISTORY_CURSOR_LIMIT &&
      (rows.at(0)?.getBoundingClientRect().top ?? -1) >= 0
    )
      neighbors.before = previous;
    if (groups[index + 1] && (rows.at(-1)?.getBoundingClientRect().bottom ?? Infinity) <= browser.innerHeight)
      neighbors.after = true;
    return neighbors;
  }

  const earlier = paged ? undefined : bindings?.snapshot.earlier;
  const batches = useMemo(
    () => (result.state === 'ready' ? [...(earlier ?? []), { result, input: displayed ?? { stream } }] : []),
    [result, earlier, displayed, stream],
  );
  const replay =
    bindings?.snapshot.replay ?? (batches[0] && !batches[0].input.cursor ? homeReplay(batches[0].result) : undefined);
  const incomplete = batches.find((batch) => incompleteHomeSource(batch.result.page));
  const sources = incomplete?.result.page.sources ?? page?.sources;

  const dated = batches.some(({ result }) => result.page.feedItems.some((item) => item.occurredAt !== null));
  const order = !dated && (selection === 'new' || selection === 'oldest') ? 'default' : selection;
  const omitted = paged ? undefined : bindings?.snapshot.omitted;
  const baseGroups = useMemo(() => {
    const seen = new Set(omitted);
    return batches.map((batch) => {
      const items = batch.result.page.feedItems.filter((item) => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      });
      return { batch, items };
    });
  }, [batches, omitted]);
  // Explicit sort changes the display only. Preview and apply must see the same native batch.
  const manual = useMemo(() => {
    if (order === 'default') return;
    const collator = new Intl.Collator(locale, { numeric: true });
    return baseGroups.map(({ batch, items }) => ({
      batch,
      items: [...items].sort((a, b) =>
        order === 'title'
          ? collator.compare(homeFeedTitle(a, locale), homeFeedTitle(b, locale))
          : compareDates(a.occurredAt, b.occurredAt, order),
      ),
    }));
  }, [baseGroups, locale, order]);
  const tuning = useFeedTuning({
    id: tabId,
    groups: baseGroups,
    enabled: signedIn,
    busy: stale || appending || !!bindings?.snapshot.refreshing,
    home: onSelect ? { stream, select: (id, created) => onSelect(stream, id, created) } : undefined,
    manual,
    scope: displayed && signedIn && reader ? readingScope(locale, reader, tabId, displayed) : undefined,
    position: ({ batch }) => ({ cursor: batch.input.cursor, next: batch.result.page.next }),
    response: ({ batch }) => batch.result,
    order,
    onApply: (focus, reviewed) => {
      setOrder('default');
      if (stream === 'home' && !reviewed) onDirection?.(focus);
    },
    describe: (item: FeedItem) => {
      const label = feedCardLabel(item, locale);
      const summary = item.summary;
      const author = 'author' in summary ? summary.author : undefined;
      const bylines =
        'label' in summary
          ? (summary.authors?.map(({ label }) => label.value) ?? [])
          : [author?.displayName || (author?.handle ? '@' + author.handle : '')].filter(Boolean);
      const progress = item.source === 'continue' ? m.home_card_source_continue({}, options) : undefined;
      return {
        id: item.id,
        title: homeFeedTitle(item, locale),
        label,
        group: item.source + ':' + (bylines[0] || item.key.kind),
        bylines,
        ...(bylines[0] && { topic: bylines[0] }),
        reason: [progress, bylines[0]].filter(Boolean).join(' · ') || label,
        detail: graphemePrefix(feedTuningText(item) ?? '', 500),
      };
    },
  });
  const groups = tuning.groups;
  const items = groups.flatMap((group) => group.items);
  const next = page?.next;
  const refreshing = bindings?.snapshot.refreshing;
  const retryBatches = bindings?.snapshot.retryBatches;
  const retryBatch = retryBatches?.[0];
  const retryIncomplete = !!retryBatch && retryBatch.result === incomplete?.result;
  const canRequest = !!next && !!onNext && !stale && !refreshing && !retryBatch;
  const canContinue = canRequest && !appending;
  const batchLabel = groups.length > 1 ? m.home_feed_batch_sort({}, options) : m.sort_page({}, options);
  const canReverse = !paged && !!previous && !!onPrevious && !stale && !refreshing && !retryBatch;
  const rememberReadingRow = useContinuousList({
    region: boundary,
    edge,
    next,
    onNext,
    rowAttribute: 'data-feed-id',
    previous: {
      edge: upperEdge,
      enabled:
        canReverse &&
        !wantsPages &&
        !previousFailure &&
        !incomplete &&
        !filtersOpen &&
        (signedIn ? readerReady : signedOut) &&
        !!groups[0]?.items.length,
      retiringKeys: groups.length >= HOME_FEED_BATCHES ? groups.at(-1)?.items.map((item) => item.id) : undefined,
      onPrevious: (guard) => onPrevious?.(guard),
    },
    retiringKeys: groups.length >= HOME_FEED_BATCHES ? groups[0]?.items.map((item) => item.id) : undefined,
    enabled:
      !paged &&
      !wantsPages &&
      canRequest &&
      !failure &&
      !filtersOpen &&
      !!bindings &&
      (signedIn ? readerReady : signedOut) &&
      !incomplete &&
      !!groups.at(-1)?.items.length,
  });
  const readingSession = useFeedContinuity({
    scope:
      mounted && displayed && bindings && (signedIn ? reader : signedOut || incomplete)
        ? readingScope(locale, reader, tabId, displayed)
        : undefined,
    // The public route can recover even when session discovery is down. Do not touch a reader's saved places.
    persist: signedIn || signedOut,
    root: boundary,
    position: { cursor: displayed?.cursor, trail },
    rowAttribute: 'data-feed-id',
    ids: items.map((item) => item.id),
    headIds: baseGroups[0]?.items.map((item) => item.id),
    groups: groups.map(({ batch, items }) => ({
      ids: items.map((item) => item.id),
      position: {
        cursor: batch.input.cursor,
        ...(replay && { replay }),
        trail:
          batch.input.cursor === displayed?.cursor
            ? trail
            : advanceFeedTrail(trail, displayed?.cursor, batch.input.cursor, 'previous'),
      },
    })),
    order: selection,
    onOrder: setOrder,
    ready: mounted && !!page && !!onVisit && !applied && !refreshFailure && (!signedIn || readerReady),
    paused: filtersOpen,
    returning: !!router && returnReading.get(router)?.key === router.history.location.state.__TSR_key,
    busy: busy || appending || !!refreshing || !!retryBatch,
    denied: result.state === 'denied' || result.state === 'auth' || result.state === 'closed',
    readHead: async (signal, unseen) => {
      if (!bindings || !input) return;
      const head = await bindings.read(atPosition(input), signal);
      if (signal.aborted || document.hidden || bindings.window.snapshot() !== bindings.snapshot) return;
      if (head.state !== 'ready') {
        if (head.state === 'auth' || head.state === 'denied' || head.state === 'closed' || head.code === 'not_found') {
          bindings.window.retire(head, input);
          return 'denied';
        }
        return;
      }
      const pending = incompleteHomeSource(head.page);
      if (pending) return pending === 'preparing' ? 'unchanged' : undefined;
      if (unseen && idleHome() && bindings.window.recoverHead(bindings.snapshot, head)) return 'unchanged';
      return tuning.visibleIds(head.page.feedItems);
    },
    move: (place, latest) => onVisit?.(place, latest),
  });
  // A frozen tab may be reading a previous batch. Keep only its coordinates while every row is replaced.
  const frozen = useRef<{ id: string; owner: string; top: number } | null>(null);
  useImperativeHandle(captureReading, () => () => {
    const list = boundary.current;
    const browser = list?.ownerDocument.defaultView;
    if (!list || !browser || !returnOwner || !matchesEntry(browser)) return;
    advancing.current = null;
    const id = rememberReadingRow();
    const batch = groups.find(({ items }) => items.some((item) => item.id === id))?.batch;
    if (!id || !batch || (batch.input.cursor?.length ?? 0) > HOME_FEED_HISTORY_CURSOR_LIMIT) return;
    const row = Array.from(list.querySelectorAll<HTMLElement>('[data-feed-id]')).find(
      (row) => row.dataset.feedId === id,
    );
    const rect = row?.getBoundingClientRect();
    if (rect && browser.scrollY > 0 && rect.bottom > 0 && rect.top < browser.innerHeight)
      frozen.current = { id, owner: returnOwner, top: rect.top };
    return { input: batch.input, neighbors: readingNeighbors(batch, browser) };
  });
  useLayoutEffect(() => {
    const anchor = frozen.current;
    if (!anchor) return;
    if (busy || result.state === 'loading') {
      const cancel = () => {
        frozen.current = null;
      };
      const events = ['keydown', 'wheel', 'pointerdown', 'touchstart'];
      for (const event of events) window.addEventListener(event, cancel);
      return () => {
        for (const event of events) window.removeEventListener(event, cancel);
      };
    }
    frozen.current = null;
    if (anchor.owner !== returnOwner) return;
    const row = Array.from(boundary.current?.querySelectorAll<HTMLElement>('[data-feed-id]') ?? []).find(
      (row) => row.dataset.feedId === anchor.id,
    );
    if (row) window.scrollBy({ top: row.getBoundingClientRect().top - anchor.top, behavior: 'instant' });
  }, [busy, result, returnOwner]);
  useLayoutEffect(() => {
    if (paged === wantsPages || busy || appending || refreshing || retryBatch || refreshFailure) return;
    const id = rememberReadingRow();
    if (wantsPages && earlier?.length) {
      const group = groups.find(({ items }) => items.some((item) => item.id === id)) ?? groups.at(-1);
      if (group) onKeepPage?.(group.batch);
    }
    setPaged(wantsPages);
  }, [
    paged,
    wantsPages,
    busy,
    appending,
    refreshing,
    retryBatch,
    refreshFailure,
    rememberReadingRow,
    earlier,
    groups,
    onKeepPage,
  ]);
  const results: FeedResultsResult<FeedItem> =
    result.state === 'ready'
      ? {
          state: 'ready',
          items,
          hasNext: result.page.next !== null,
          availability: {
            state: incomplete ? 'partial' : 'complete',
            sources: sources ?? result.page.sources,
          },
        }
      : result.state === 'loading'
        ? { state: 'loading', code: result.code }
        : { state: result.state, code: result.code };
  const emptyContext: FeedEmptyContext = tuning.hiddenLabel
    ? 'filtered'
    : displayed?.cursor
      ? 'continuation'
      : filterSelections.length || displayed?.kind || displayed?.realmId || displayed?.ratingQuestionId
        ? 'filtered'
        : stream === 'following'
          ? 'following'
          : 'discovery';
  const emptyDiscovery =
    !items.length && emptyContext === 'discovery' && page?.next === null && page.sources.discovery === 'ready';
  // A signed-in reader may briefly have the public seed before the personal lanes arrive.
  const canStartBookDiscovery =
    emptyDiscovery && signedIn && page.sources.following === 'ready' && page.sources.continue === 'ready';
  const guestCatalogue =
    emptyDiscovery && signedOut && !signedIn && !stale && !incomplete ? `/${locale}/books?view=catalogue` : undefined;
  const fallback = emptyContext === 'discovery' && (!page || page.sources.discovery !== 'ready') && catalogue;
  const searchExit = () => (
    <a href={`/${locale}/search`} className={buttonVariants({ variant: 'link', className: 'ui-control' })}>
      {m.search_heading({}, options)}
    </a>
  );
  const resultMessages = homeFeedRecoveryMessages(locale, emptyContext, sources);
  if (!signedIn && emptyContext === 'discovery' && !incomplete?.input.cursor && !retryIncomplete)
    resultMessages.retry = m.home_feed_retry_discovery({}, options);
  if (tuning.hiddenLabel && !items.length) {
    resultMessages.empty = tuning.hiddenLabel;
    resultMessages.sparse = tuning.hiddenLabel;
  }
  const feedHeading = stream === 'following' ? m.home_feed_following({}, options) : m.home_feed_discovery({}, options);
  function movePage(target: string | undefined, movement: PageMove, button: HTMLButtonElement) {
    if (!displayed || !onPage || advancing.current || stale || appending || refreshing || retryBatch) return;
    advancing.current = { button, selection: requestKey, previous: new Set() };
    const { cursor, ...rest } = displayed;
    onPage(target ? { ...rest, cursor: target } : rest, advanceFeedTrail(trail, cursor, target, movement));
  }
  const pages = (footer = false) =>
    paged &&
    page &&
    displayed && (
      <VisitedPageNavigation
        current={displayed.cursor}
        offered={next}
        section={feedHeading}
        trail={trail}
        onSelect={movePage}
        busy={stale || appending || !!refreshing || !!retryBatch}
        footer={footer}
        locale={locale}
      />
    );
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
          tabId={tabId}
          signedIn={signedIn}
          busy={busy}
          pendingStream={background || (applied && applied.stream !== input?.stream) ? input?.stream : undefined}
          onSelect={
            onSelect &&
            ((target, id) => {
              if (target === stream && (id ?? target) === tabId && !!input?.cursor && readingSession.refresh)
                readingSession.latest();
              else onSelect(target, id);
            })
          }
          actions={
            <>
              {tuning.button}
              {readingSession.refresh}
            </>
          }
          sort={
            items.length > 1 && stream === 'following' && !tuning.active ? (
              <FollowingSort
                batchLabel={batchLabel}
                order={order === 'new' ? 'default' : order}
                onChange={setOrder}
                locale={options.locale}
              />
            ) : items.length > 1 ? (
              <PageSort<StreamOrder>
                scope={batchLabel}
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
      <div className="min-w-0 scroll-mt-[calc(var(--shell-header-height,4rem)+0.5rem)]" ref={pageTop}>
        {pages()}
        {!paged && batches[0]?.input.cursor && items.length > 0 && failure?.state !== 'cursor' && onRestart && (
          <div className="flex flex-wrap items-center justify-center gap-2 py-2">
            {previousFailure && !backward && (
              <p role="alert" className="text-sm">
                {previousFailure.state === 'unavailable'
                  ? m.home_feed_previous_failed({}, options)
                  : resultMessages.failure[previousFailure.state]}
              </p>
            )}
            {previous && onPrevious && previousFailure?.state !== 'cursor' && (
              <Button
                ref={upperEdge}
                variant="outline"
                className="ui-control"
                aria-disabled={!canReverse || appending}
                aria-busy={!!backward}
                onClick={(event) => {
                  if (!canReverse || appending || advancing.current) return;
                  advancing.current = {
                    button: event.currentTarget,
                    selection: requestKey,
                    previous: new Set(items.map((item) => item.id)),
                    backwards: true,
                  };
                  onPrevious();
                }}
              >
                <ArrowUp aria-hidden />
                {backward
                  ? m.home_feed_loading({}, options)
                  : previousFailure
                    ? m.home_feed_retry_previous({}, options)
                    : m.feeds_reading_previous({}, options)}
              </Button>
            )}
            {(!previous || previousFailure?.state === 'cursor') && (
              <Button variant="ghost" className="ui-control" disabled={busy || appending} onClick={restart}>
                {resultMessages.restart}
              </Button>
            )}
          </div>
        )}
        {readingSession.notice}
        {(items.length > 0 || !!incomplete) && tuning.hiddenNotice}
        <HomeReactionRecovery scope={recovery} locale={locale} onRefresh={refreshCard} />
        {signedIn && onSelect ? <h2 className="sr-only">{feedHeading}</h2> : null}
        {refreshFailure && !suppressResultMessage && (
          <div role="alert" className="flex flex-wrap items-center gap-2 py-2 text-sm">
            {refreshFailure.state === 'unavailable'
              ? m.home_feed_page_failed({}, options)
              : resultMessages.failure[refreshFailure.state]}
            <Button
              className="ui-control"
              variant="outline"
              aria-disabled={busy}
              onClick={(event) => {
                if (busy || !onRetry) return;
                if (paged)
                  advancing.current = { button: event.currentTarget, selection: requestKey, previous: new Set() };
                onRetry();
              }}
            >
              {m.home_feed_retry_page({}, options)}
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
          rows={groups.map(({ batch, items: group }) => (
            <HomeBatch
              tuning={tuning.entry}
              key={requestIdentity(batch.input)}
              batch={batch}
              items={group}
              signedIn={signedIn}
              signedOut={signedOut}
              stale={
                stale ||
                refreshing?.result === batch.result ||
                !!retryBatches?.some((item) => item.result === batch.result)
              }
              locale={locale}
              verification={verification}
              recovery={recovery}
              onRetry={bindings ? () => void bindings.window.refreshBatch(batch) : onRetry}
              open={open}
              bindings={bindings}
            />
          ))}
          onRetry={
            refreshFailure
              ? undefined
              : incomplete && bindings && (earlier?.length || retryIncomplete)
                ? () => void bindings.window.refreshBatch(incomplete)
                : onRetry
          }
          onRestart={onRestart}
          suppressResultMessage={suppressResultMessage || loading || (busy && !!page)}
          nextControl={
            paged ? (
              items.length > 3 ? (
                pages(true)
              ) : undefined
            ) : failure?.state === 'cursor' ? (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span role="alert">{resultMessages.failure.cursor}</span>
                <Button ref={edge} variant="outline" className="ui-control" onClick={restart}>
                  {resultMessages.restart}
                </Button>
              </div>
            ) : next && onNext ? (
              <div className="grid w-full justify-items-center gap-2">
                {failure && !appending && (
                  <p role="alert" className="text-sm">
                    {failure.state === 'unavailable'
                      ? m.home_feed_more_failed({}, options)
                      : resultMessages.failure[failure.state]}
                  </p>
                )}
                <Button
                  ref={edge}
                  variant="outline"
                  className="ui-control"
                  aria-disabled={!canContinue}
                  aria-busy={appending}
                  onClick={(event) => {
                    if (!canContinue || advancing.current) return;
                    advancing.current = {
                      button: event.currentTarget,
                      selection: requestKey,
                      previous: new Set(items.map((item) => item.id)),
                    };
                    onNext(next);
                  }}
                >
                  {(appending && !backward) || (busy && advancing.current)
                    ? m.home_feed_loading({}, options)
                    : failure
                      ? m.home_feed_retry_more({}, options)
                      : stream === 'following'
                        ? m.home_feed_older({}, options)
                        : m.home_feed_more({}, options)}
                  {!failure && (!appending || backward) && <ArrowDown aria-hidden className="size-4 shrink-0" />}
                </Button>
              </div>
            ) : items.length && displayed?.cursor && !incomplete ? (
              <p className="w-full text-center text-sm text-muted-foreground" role="status">
                {m.home_empty_end_title({}, options)}
              </p>
            ) : undefined
          }
          emptyActions={
            <>
              {!incomplete && tuning.review}
              {!paged && emptyContext === 'continuation' && !page?.next && onRestart ? (
                <Button className="ui-control" variant="outline" disabled={busy} onClick={restart}>
                  {m.home_feed_restart({}, options)}
                </Button>
              ) : null}
              {emptyContext === 'filtered' && hasFilters && (!tuning.hiddenLabel || filterSelections.length > 0) ? (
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
              {guestCatalogue ? (
                <a
                  href={guestCatalogue}
                  data-history-return-key="book-catalogue"
                  className={buttonVariants({ className: 'ui-control' })}
                  onClick={(event) => {
                    if (!router || !returnOwner || !rememberHistoryReturnFocus(router, 'home-feed', event, returnOwner))
                      return;
                    event.preventDefault();
                    void router.navigate({ href: guestCatalogue });
                  }}
                >
                  {m.books_catalogue_title({}, options)}
                </a>
              ) : (
                searchExit()
              )}
              {stream === 'following' && onSelect ? (
                <Button className="ui-control" variant="outline" disabled={busy} onClick={() => onSelect('home')}>
                  {m.home_switch_to_home({}, options)}
                </Button>
              ) : null}
            </>
          }
        />
        {retryBatch && !retryIncomplete ? (
          <div role="alert" className="flex flex-wrap items-center gap-2 py-2 text-sm">
            {m.home_feed_page_failed({}, options)}
            <Button
              className="ui-control"
              variant="outline"
              disabled={!!refreshing}
              onClick={() => void bindings?.window.refreshBatch(retryBatch)}
            >
              {m.home_feed_retry_page({}, options)}
            </Button>
          </div>
        ) : null}
      </div>
      {fallback && (!page || items.length > 0) && searchExit()}
      {fallback}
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
  read: (input: FeedInput, signal: AbortSignal, focus?: string) => Promise<HomeFeedResult>;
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
  const router = useRouter({ warn: false });
  const tabs = useHomeTab(locale, signedIn && !!reader);
  const { settings, feedSession } = useContext(SidebarContext);
  const directions = useRef(new Map<string, string>());
  function directionFor(id: string) {
    return sessionFocus(
      feedSession,
      id,
      settings.feedTuning?.find((rule) => rule.id === id),
    );
  }
  function directed(input: FeedInput, focus?: string): FeedInput {
    const { profile: prior, ...selection } = input;
    const profile =
      signedIn && reader && selection.stream === 'home' && focus
        ? positionKey(JSON.stringify([reader, focus]))
        : undefined;
    if (profile && focus) {
      const entries = directions.current;
      entries.delete(profile);
      entries.set(profile, focus);
      if (entries.size > 42) entries.delete(entries.keys().next().value!);
    }
    if (prior !== profile) delete selection.cursor;
    return profile ? { ...selection, profile } : selection;
  }
  // The window and the background probe always consult the original request's direction.
  const [readSelection] = useState(() => ({ profile, ...input }: FeedInput, signal: AbortSignal) => {
    const focus = profile ? directions.current.get(profile) : undefined;
    if (profile && !focus) return Promise.resolve<HomeFeedResult>({ state: 'cursor', code: 'stale_cursor' });
    return read(input, signal, focus);
  });
  const window = useState(() => createHomeFeedWindow(initial, readSelection))[0];
  const seed = useRef(initial);
  const choices = useState(() => createHomeKindChoices(readKinds))[0];
  const restoreGeneration = useRef(0);
  const captureReading = useRef<CaptureReading>(null);
  const clearingSelections = useRef(false);
  const saveNavigation = (input: FeedInput, mode: 'push' | 'replace', tabId?: string) => {
    if (typeof globalThis.window === 'undefined') return;
    const browser = globalThis.window;
    const descriptor = homeFeedNavigationDescriptor(input, browser.location, locale);
    const state = homeFeedHistoryState(browser.history.state, descriptor);
    if (tabId !== undefined) {
      tabs.select(input.stream, tabId);
      if (descriptor && tabId !== input.stream) state[HOME_TAB_KEY] = tabId;
      else delete state[HOME_TAB_KEY];
    }
    if (!descriptor && !Object.hasOwn(browser.history.state ?? {}, HOME_FEED_HISTORY_KEY)) return;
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
  const loadSelection = (
    input: FeedInput,
    historyMode: 'push' | 'replace' = 'push',
    position?: FeedPosition,
    tabId?: string,
    focus = tabId === undefined ? undefined : directionFor(tabId),
  ) => {
    restoreGeneration.current++;
    if (tabId !== undefined) input = directed(input, focus);
    saveNavigation(input, historyMode, tabId);
    choices.retire();
    realms.retire();
    questions.retire();
    if (loadRefusal(input)) return false;
    void window.load(input, false, position);
    return true;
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
    loadSelection(directed({ stream }, directionFor(tabs.active(stream))));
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
  const questionMessage = {
    none: undefined,
    ready: questionRefused ? m.home_question_feed_unavailable : undefined,
    loading: m.home_question_checking,
    unavailable: m.home_question_unavailable,
    auth: m.home_feed_auth,
    denied: m.home_question_denied,
    closed: m.home_feed_closed,
    restart: m.home_question_unavailable,
    invalid: m.home_questions_invalid,
    lost: m.home_questions_lost,
  }[questionSnapshot.selection]?.({}, options);
  function refreshQuestion() {
    const { input } = window.snapshot();
    const current = questions.snapshot();
    if (!input.ratingQuestionId || current.selection === 'loading') return;
    if (current.selected?.id === input.ratingQuestionId) void questions.refresh();
    else void restoreSelection(input);
  }
  if (snapshot.input.ratingQuestionId) {
    const selected = questionSnapshot.selected;
    // Grain, scale and revision stay in the question control's closed information disclosure.
    filterSelections.push({
      key: 'question',
      label: m.home_question_label({}, options),
      value: selected?.label ?? m.home_filter_metadata_unavailable({}, options),
      state: questionMessage,
      recovery: questionMessage
        ? {
            label: m.home_question_refresh({}, options),
            busy: questionSnapshot.selection === 'loading',
            run: refreshQuestion,
          }
        : undefined,
      onRemove: () => void questions.select(undefined),
    });
  }
  const currentResult = snapshot.result;
  const replay = snapshot.replay ?? (!snapshot.input.cursor ? homeReplay(currentResult) : undefined);
  const realmOwnsResultMessage =
    Boolean(realmSnapshot.selected) &&
    !realmSnapshot.available &&
    currentResult.state === 'unavailable' &&
    currentResult.code === 'realm_unavailable';
  const questionFailure = questionSnapshot.failure ? questionFeedFailure(questionSnapshot.failure) : undefined;
  // Keep the result's sign-in action when a session expires during a question read.
  const questionOwnsResultMessage =
    Boolean(snapshot.input.ratingQuestionId) &&
    currentResult.state !== 'auth' &&
    ((questionSnapshot.selection === 'loading' && currentResult.state === 'loading') ||
      questionRefused ||
      (questionFailure !== undefined &&
        currentResult.state !== 'ready' &&
        currentResult.state !== 'loading' &&
        currentResult.state === questionFailure.state &&
        currentResult.code === questionFailure.code));
  const filterOwnsResultMessage = realmOwnsResultMessage || questionOwnsResultMessage;
  const restoreSelection = async (
    input: FeedInput,
    frontierUnavailable = false,
    background = false,
    neighbors?: FeedPosition,
    kindLabel?: HomeKindChoice,
  ) => {
    const current = ++restoreGeneration.current;
    choices.retire();
    realms.retire();
    questions.retire();
    choices.select(input.kind ? (kindLabel?.id === input.kind ? kindLabel : { id: input.kind, text: '' }) : undefined);
    // A same-document stream or kind change needs no intermediate empty page.
    if (!input.realmId && !input.ratingQuestionId && !frontierUnavailable) {
      void questions.restore(undefined);
      void realms.restore(undefined);
      void window.load(input, background, neighbors);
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
    void window.load(input, false, neighbors);
  };
  const restoreFromHistory = useEffectEvent((force: boolean, restoredDocument = false) => {
    if (typeof globalThis.window === 'undefined') return;
    const browser = globalThis.window;
    const descriptor = readHomeFeedNavigationDescriptor(browser.history.state, browser.location, locale);
    const following = descriptor?.input.stream === 'following';
    const replaced = following && signedIn && reader && !followingEntryForReader(browser, reader);
    const selection = following && (!signedIn || replaced) ? undefined : descriptor;
    const invalid = !descriptor && Object.hasOwn(browser.history.state ?? {}, HOME_FEED_HISTORY_KEY);
    const tab = signedIn
      ? tabs.restore(browser, invalid || replaced ? 'home' : selection?.input.stream)
      : { id: 'home', stream: 'home' as const };
    if (!tab) return;
    const entry = directed(selection?.input ?? { stream: tab.stream }, directionFor(tab.id));
    if (entry.stream === window.snapshot().input.stream && tabs.active(entry.stream) !== tab.id)
      window.retire(undefined, entry);
    tabs.select(entry.stream, tab.id);
    const saved = router && returnReading.get(router);
    const resume =
      !force &&
      saved &&
      saved.key === router.history.location.state.__TSR_key &&
      saved.owner === JSON.stringify([locale, reader ?? null, tab.id, selectionIdentity(entry)]) &&
      !selection?.frontierUnavailable;
    const place =
      !resume && !invalid && !replaced && !selection?.frontierUnavailable && (signedIn || signedOut)
        ? savedFeedPosition(readingScope(locale, reader, tab.id, entry))
        : undefined;
    const local =
      place &&
      (place.cursor?.length ?? 0) <= HOME_FEED_HISTORY_CURSOR_LIMIT &&
      place.trail.prior.every((cursor) => (cursor?.length ?? 0) <= HOME_FEED_HISTORY_CURSOR_LIMIT)
        ? place
        : undefined;
    const input = resume && saved ? saved.input : local ? atPosition(entry, local.cursor) : entry;
    if (
      invalid ||
      (following && signedOut) ||
      replaced ||
      (signedIn && !descriptor) ||
      entry.profile !== selection?.input.profile
    ) {
      saveNavigation(input, 'replace', tab.id);
    }
    const current = window.snapshot();
    // Both member streams carry private selections and advice which may have changed while frozen.
    if (restoredDocument && signedIn) {
      const position =
        !selection?.frontierUnavailable && !replaced && selectionIdentity(input) === selectionIdentity(current.input)
          ? captureReading.current?.()
          : undefined;
      const request = position?.input ?? input;
      if (position && descriptor && requestIdentity(request) !== requestIdentity(input))
        saveNavigation(request, 'replace');
      window.retire(undefined, request);
      void restoreSelection(request, selection?.frontierUnavailable, false, position?.neighbors);
      return;
    }
    if (
      force &&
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
      !resume &&
      !local?.after &&
      !local?.replay &&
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
      resume && saved
        ? readFeedBrowsing() === 'pages'
          ? {
              trail: saved.neighbors.trail ?? startTrail(saved.input.cursor),
              ...(saved.neighbors.replay && { replay: saved.neighbors.replay }),
            }
          : saved.neighbors
        : local
          ? restoredNeighbors(input, local, readFeedBrowsing() === 'pages')
          : undefined,
      resume && saved ? saved.kindLabel : undefined,
    );
  });
  useEffect(() => {
    if (seed.current === initial) return;
    seed.current = initial;
    if (!signedIn) window.adoptSeed(initial, idleHome());
  }, [initial, signedIn, window]);
  useEffect(() => {
    if (tabs.waiting) return;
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
  }, [window, signedIn, locale, tabs.waiting]);
  useEffect(() => {
    if (!signedOut || signedIn || typeof globalThis.window === 'undefined') return;
    const browser = globalThis.window;
    const descriptor = readHomeFeedNavigationDescriptor(browser.history.state, browser.location, locale);
    followingEntryForReader(browser, null);
    // Account resolution does not restart an active public selection.
    if (descriptor?.input.stream === 'following') restoreFromHistory(false);
  }, [signedOut, signedIn, locale]);
  return (
    <HomeFeed
      captureReading={captureReading}
      result={snapshot.result}
      bindings={{
        window,
        snapshot,
        reader,
        credentialEpoch,
        catalogueObservation,
        homeWorkLibrary,
        read: readSelection,
      }}
      as={as}
      catalogue={catalogue}
      verification={verification}
      locale={locale}
      signedIn={signedIn}
      reader={reader}
      signedOut={!!signedOut}
      readerReady={snapshot.result !== initial}
      stream={displayed.stream}
      tabId={tabs.active(displayed.stream)}
      busy={snapshot.busy || tabs.waiting}
      background={snapshot.background === true}
      input={snapshot.input}
      applied={snapshot.applied}
      refreshFailure={snapshot.refreshFailure}
      filterSelections={filterSelections}
      selectedKind={selectedKind}
      onClearFilters={clearFilters}
      suppressResultMessage={filterOwnsResultMessage}
      realmControl={
        <HomeFeedRealmControl selection={realms} snapshot={realmSnapshot} locale={locale} origin={origin} />
      }
      questionControl={
        <HomeFeedQuestionControl
          choices={questions}
          snapshot={questionSnapshot}
          selectionMessage={questionMessage}
          locale={locale}
          selectedId={snapshot.input.ratingQuestionId}
          onRefresh={refreshQuestion}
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
      onDirection={(focus) => {
        const current = window.snapshot();
        const selection = directed(current.input, focus);
        if (selection.profile === current.input.profile) return;
        loadSelection(selection, 'replace');
      }}
      onSelect={(stream, tabId = stream, created) => {
        const changedTab = tabId !== tabs.active(stream);
        // This mix starts from an already reviewed page. Its cursor keeps the old focus until a fresh read.
        if (created?.reviewed && stream === snapshot.input.stream && result.state === 'ready') {
          saveNavigation(snapshot.input, 'push', tabId);
          return;
        }
        if (stream === snapshot.input.stream && !changedTab && !snapshot.input.cursor) {
          if (
            snapshot.refreshFailure ||
            result.state !== 'ready' ||
            (!result.page.feedItems.length && incompleteHomeSource(result.page))
          )
            retry();
          return;
        }
        const { cursor: _cursor, ...selection } = snapshot.input;
        // Another tab on this stream may apply different rules to the same native request.
        if (changedTab && stream === snapshot.input.stream) window.retire(undefined, selection);
        loadSelection({ ...selection, stream }, 'push', undefined, tabId, created?.focus);
      }}
      onRetry={retry}
      onRestart={() => {
        const { cursor: _cursor, ...selection } = snapshot.input;
        loadSelection(selection, 'replace');
      }}
      onKeepPage={(batch) => {
        if (window.keepPage(snapshot, batch)) saveNavigation(batch.input, 'replace');
      }}
      onPage={(input, trail) => loadSelection(input, 'replace', { trail, ...(replay && { replay }) })}
      onVisit={(place, latest) => {
        if (window.snapshot() !== snapshot) return false;
        const input = latest
          ? directed(atPosition(snapshot.input), directionFor(tabs.active(snapshot.input.stream)))
          : atPosition(snapshot.input, place.cursor);
        return loadSelection(input, 'replace', restoredNeighbors(input, place, readFeedBrowsing() === 'pages'));
      }}
      onPrevious={(guard) => {
        if (window.snapshot() !== snapshot || loadRefusal(snapshot.input)) return;
        const generation = restoreGeneration.current;
        void window.prepend(guard).then(() => {
          const accepted = window.snapshot();
          if (
            generation === restoreGeneration.current &&
            accepted.result.state === 'ready' &&
            accepted.input.cursor !== snapshot.input.cursor &&
            router?.state.status !== 'pending'
          )
            saveNavigation(accepted.input, 'replace');
        });
      }}
      onNext={(cursor, beforeAutomaticCommit) => {
        if (window.snapshot() !== snapshot || loadRefusal(snapshot.input)) return;
        const generation = restoreGeneration.current;
        void window.append(cursor, beforeAutomaticCommit).then(() => {
          const accepted = window.snapshot();
          if (
            generation !== restoreGeneration.current ||
            accepted.input.cursor !== cursor ||
            accepted.result.state !== 'ready'
          )
            return;
          // Replace only the current entry. Back remains one step to the preceding selection.
          if (
            router?.state.status !== 'pending' &&
            homeFeedNavigationDescriptor(accepted.input, globalThis.window.location, locale)
          )
            saveNavigation(accepted.input, 'replace');
        });
      }}
    />
  );
}
