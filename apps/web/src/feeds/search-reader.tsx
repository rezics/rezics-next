import { ListToolbar } from '@rezics/ui/toolbar';
import { useQuery } from '@tanstack/react-query';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { useContext, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { requestLanguages } from '../kernel/languages';
import { useSparseFeed } from './sparse-feed';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { searchPreparing } from '../search/search-recovery';
import { searchFeedRowIds, useSearchFeedDiscovery } from '../search/feed-discovery';
import { discoverySearchHref, type SearchLoaderDeps } from '../search/search-params';
import type { SearchPageData } from '../search/search';
import { readSearchResults, searchApplication } from '../search/search-query-options';
import { SearchResultsRegion } from '../search/search-regions/results';
import { searchSessionOwner } from '../search/search-session-owner';
import { resultIdentity, uniqueResultLink } from '../search/search-window/result-return';
import { useCollectionVisit } from '../search/use-collection-visit';
import { SearchTextMeaning } from '../search/search-text-meaning';
import { usesQueryTextOperators } from '../search/query-text-operators';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { assertReaderCurrent, useReaderCurrentOrigin } from '../session/reader';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { SidebarContext } from '../shell/sidebar-controls';
import { useFeedContinuity } from './continuity';
import { savedFeedPosition } from './reading-place';
import { feedPath } from './model';
import { firstPosition, targetPosition, type Position } from './feed-trail';
import { editSearchFeed } from './search-edit-visit';
import { readSearchFeedQuery, type SearchFeed } from './search-query';

const operations = ['follow.list'] as const;
const returns = new WeakMap<AnyRouter, { key: string; owner: string; position: Position }>();

function refused(page: SearchPageData) {
  return (
    ['closed', 'session', 'denied'].includes(page.recovery?.status ?? '') ||
    page.discovery?.status === 'denied' ||
    page.discovery?.status === 'closed'
  );
}

export function SearchReader({ feed }: { feed: SearchFeed }) {
  const state = readSearchFeedQuery(feed.query);
  if (!state) return <p role="alert">{m.discovery_invalid()}</p>;
  return <Results key={feed.query} state={state} feed={feed} />;
}

function Results({ feed, state }: { feed: SearchFeed; state: SearchLoaderDeps }) {
  const locale = getLocale();
  const router = useRouter();
  const { feedSession, save } = useContext(SidebarContext);
  const origin = useReaderCurrentOrigin(feed.id, operations);
  const reader = searchSessionOwner(origin.session);
  const current = !!reader && !!feedSession && origin.current(0, false);
  const scope = JSON.stringify(['search', origin.subject, locale, feed.id, feed.query]);
  const owner = JSON.stringify([scope, origin.admissionKey(0)]);
  const path = '/' + locale + feedPath(feed.id);
  const root = useRef<HTMLDivElement>(null);
  const [resume] = useState(() => {
    const item = returns.get(router);
    return item?.owner === owner && item.key === router.history.location.state.__TSR_key ? item : undefined;
  });
  const [position, setPosition] = useState<Position>(
    () => resume?.position ?? savedFeedPosition(scope) ?? firstPosition(),
  );
  const [retired, retire] = useState(false);
  const params = { ...state, cursor: position.cursor };
  const visit = useCollectionVisit(
    router,
    state.resourceScope?.kind === 'collection' ? JSON.stringify([locale, feed.id, origin.admissionKey(0)]) : undefined,
  );
  async function read(request: SearchLoaderDeps, signal: AbortSignal, activeVisit?: () => string) {
    assertReaderCurrent(() => origin.current(0), signal);
    const page = await readSearchResults(locale, request, reader ?? undefined, origin.client, signal, {}, activeVisit);
    assertReaderCurrent(() => origin.current(0), signal);
    return page;
  }
  const query = useQuery(
    {
      queryKey: ['search-feed', origin.boundary.id, owner, position.cursor],
      queryFn: ({ signal }) => read(params, signal, visit),
      enabled: current && !retired,
      gcTime: 0,
      retry: false,
      refetchOnReconnect: false,
      refetchOnWindowFocus: false,
    },
    origin.client,
  );
  const source = retired
    ? { ...searchApplication.unavailablePage(params), recovery: { status: 'denied' as const } }
    : query.isError
      ? searchApplication.unavailablePage(params)
      : (query.data ?? searchApplication.loadingPage(params));
  const personal = useSearchFeedDiscovery({ source, params, locale, returnTo: path, current, requestLanguages });
  const data = personal.state ? { ...source, discovery: personal.state } : source;
  const ready = current && data.recovery?.status === 'ready' && (!data.discovery || data.discovery.status === 'ready');
  const busy = query.isFetching;
  const next = ready ? (data.discovery?.status === 'ready' ? data.discovery.page.next : data.result?.next) : undefined;

  function move(target: Position) {
    if (busy || !origin.current(0)) return false;
    if (position.cursor === target.cursor) void query.refetch({ cancelRefetch: !searchPreparing(data.recovery) });
    else setPosition(target);
  }

  const sparse = useSparseFeed({
    owner,
    position,
    next: current && data.recovery?.status === 'sparse' ? data.recovery.next : undefined,
    preparing: searchPreparing(data.recovery),
    busy: query.isFetching || query.isPaused,
    move,
  });
  const reading = useFeedContinuity({
    scope: current ? scope : undefined,
    root,
    position,
    ready,
    busy,
    move,
    ids: searchFeedRowIds(data),
    rowAttribute: 'data-search-hit',
    returning: !!resume,
    denied: refused(data),
    async readHead(signal) {
      const head = await read(state, signal);
      return refused(head) ? 'denied' : head.recovery?.status === 'ready' ? searchFeedRowIds(head) : undefined;
    },
    onRefused: () => retire(true),
  });

  function openResult(event: MouseEvent<HTMLElement>) {
    const link =
      event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('[data-search-hit] a[href]') : null;
    const href = link?.getAttribute('href');
    const key = router.history.location.state.__TSR_key;
    if (!link || !key || !href?.startsWith('/' + locale + '/') || !origin.current(0)) return;
    const identity = resultIdentity(link, locale);
    if (!identity || !rememberHistoryReturnFocus(router, 'home-feed', event, owner, { link, key: identity })) return;
    returns.set(router, { owner, key, position });
    event.preventDefault();
    void router.navigate({ href });
  }

  const paging = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    const list = root.current;
    if (!list || busy || !current || sparse.progress || searchPreparing(data.recovery)) return;
    if (resume && returns.get(router) === resume) {
      returns.delete(router);
      restoreHistoryReturnFocus(
        router,
        'home-feed',
        list,
        owner,
        (key) =>
          uniqueResultLink(list, locale, key) ?? list.querySelector<HTMLElement>('[data-search-results]') ?? list,
      );
    }
    const trigger = paging.current;
    paging.current = null;
    if (!trigger || (document.activeElement !== trigger && document.activeElement !== document.body)) return;
    const target = list.querySelector<HTMLElement>('[data-search-hit] a[href], [data-search-recovery] button') ?? list;
    target.focus({ preventScroll: true });
    list.scrollIntoView({ block: 'start' });
  }, [busy, current, resume, router, owner, locale, data, sparse.progress]);

  if (!current) return null;
  const edit = (href: string) => {
    if (!origin.current(0)) return;
    if (save) editSearchFeed(router, feedSession, feed, href);
    else void router.navigate({ href });
  };
  const pages = (footer = false) => (
    <VisitedPageNavigation
      current={position.cursor}
      offered={next}
      trail={position.trail}
      section={feed.title}
      busy={busy}
      footer={footer}
      onSelect={(cursor, direction, trigger) => {
        if (move(targetPosition(position, cursor, direction)) !== false) paging.current = trigger;
      }}
    />
  );
  return (
    <div ref={root} tabIndex={-1} data-search-feed className="min-w-0 scroll-mt-20 space-y-2">
      {state.syntax && usesQueryTextOperators(state.query) && <SearchTextMeaning locale={locale} query={state.query} />}
      <SearchResultsRegion
        standalone
        query={params.query}
        result={data.result}
        data={data}
        type={state.type}
        locale={locale}
        selectedFacets={state.facets}
        recoveryOwnerKey={JSON.stringify([owner, position.cursor])}
        retryState={params}
        personal={personal}
        saveAccess="host"
        currentSearchHref={path}
        onNavigate={edit}
        onRetry={() => {
          move(position);
        }}
        onResultLink={openResult}
        hrefForState={(next) => discoverySearchHref(locale, next)}
        fixedSearch={{
          href: path,
          progress: sparse.progress,
          restart: () => move(firstPosition()),
          toolbar: (coverage, sort) => (
            <>
              <ListToolbar
                label={m.search_results()}
                className="gap-x-3 border-b py-1 text-sm"
                scope={
                  <Button
                    variant="link"
                    className="ui-control px-0"
                    onClick={() => edit(discoverySearchHref(locale, state))}
                  >
                    {m.search_edit_criteria()}
                  </Button>
                }
                sort={ready && <span className="text-muted-foreground">{sort}</span>}
                actions={coverage}
              />
              {ready && pages()}
              {reading.notice}
            </>
          ),
        }}
      />
      {(sparse.stalled || (next && (next === position.cursor || position.trail.prior.includes(next)))) && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.search_window_repeated()}
        </p>
      )}
      {ready && pages(true)}
    </div>
  );
}
