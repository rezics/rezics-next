import { useQuery } from '@tanstack/react-query';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { useRetryWait } from '@rezics/ui/hooks/use-retry-wait';
import { useSparseFeed } from './sparse-feed';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { assertReaderCurrent, useReaderCurrentOrigin } from '../session/reader';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { BookReadNotice } from './book-read-notice';
import { useFeedContinuity } from './continuity';
import { savedFeedPosition } from './reading-place';
import { additionalTopicTerms } from './interest-label';
import { firstPosition, targetPosition, type Position } from './feed-trail';
import { TopicAction } from './topic-action';
import { Books, topicHref } from './topic-items';
import { topicKey, topicQuery, type SavedList, type TopicPage } from './topics';

const operations = ['follow.list'] as const;
const returns = new WeakMap<AnyRouter, { key: string; owner: string; position: Position }>();

export function TopicReader({ feed }: { feed: SavedList }) {
  const address = JSON.stringify([getLocale(), feed.id, topicKey(feed)]);
  const origin = useReaderCurrentOrigin(address, operations);
  if (
    !origin.hydrated ||
    !origin.subject ||
    !origin.session.csrfToken ||
    !origin.allowed[0] ||
    !origin.current(0, false)
  )
    return null;
  const owner = JSON.stringify([origin.admissionKey(0), address]);
  const scope = JSON.stringify(['terms' in feed ? 'topic' : 'zone-list', origin.subject, address]);
  return <TopicPageReader key={owner} {...{ feed, origin, owner, scope }} />;
}

function TopicPageReader({
  feed,
  origin,
  owner,
  scope,
}: {
  feed: SavedList;
  origin: ReturnType<typeof useReaderCurrentOrigin>;
  owner: string;
  scope: string;
}) {
  const locale = getLocale();
  const router = useRouter();
  const [resume] = useState(() => {
    const last = returns.get(router);
    return last?.owner === owner && last.key === router.history.location.state.__TSR_key ? last : undefined;
  });
  const [position, move] = useState(() => resume?.position ?? savedFeedPosition(scope) ?? firstPosition());
  const root = useRef<HTMLDivElement>(null);
  const queryKey = ['book-topics', owner, origin.boundary.id, position.cursor];

  async function read(signal: AbortSignal, cursor?: string): Promise<TopicPage> {
    const { loadTopic } = await import('./actions');
    const token = origin.credential(0);
    assertReaderCurrent(() => origin.current(0), signal);
    if (!token || !origin.subject) return { state: 'denied' };
    const page = await loadTopic({
      data: {
        locale,
        subject: origin.subject,
        ...('terms' in feed ? topicQuery(feed) : { zone: feed.zone }),
        ...(cursor ? { cursor } : {}),
      },
      headers: { 'X-CSRF-Token': token },
      signal,
    });
    assertReaderCurrent(() => origin.current(0), signal);
    return page;
  }
  const query = useQuery(
    {
      queryKey,
      networkMode: 'always',
      retry: false,
      gcTime: 0,
      refetchOnWindowFocus: false,
      queryFn: ({ signal }) => {
        // A preparation cursor advances the same page. It never becomes a visited address.
        const prior = origin.client.getQueryData<TopicPage>(queryKey);
        return read(signal, prior?.state === 'preparing' ? (prior.cursor ?? position.cursor) : position.cursor);
      },
    },
    origin.client,
  );
  const busy = query.isFetching;
  const page = query.isError ? undefined : query.data;
  const ready = page?.state === 'ready' ? page : undefined;
  const sparse = useSparseFeed({
    owner,
    position,
    next: ready && !ready.books.length ? ready.next : undefined,
    preparing: page?.state === 'preparing',
    busy,
    move(target) {
      if (!origin.current(0)) return false;
      move(target);
    },
  });
  const reading = useFeedContinuity({
    scope,
    root,
    position,
    busy,
    ready: !!ready && !sparse.progress && !sparse.stalled,
    denied: page?.state === 'denied',
    returning: !!resume,
    rowAttribute: 'data-feed-id',
    ids: ready?.books.map((item) => item.id) ?? [],
    async readHead(signal) {
      const head = await read(signal);
      if (origin.client.getQueryData(queryKey) !== page) return;
      if (head.state === 'denied') return 'denied';
      if (head.state === 'ready') return head.books.map((item) => item.id);
    },
    onRefused() {
      if (origin.current(0) && origin.client.getQueryData(queryKey) === page)
        origin.client.setQueryData<TopicPage>(queryKey, { state: 'denied' });
    },
    move(target) {
      if (!origin.current(0)) return false;
      if (target.cursor === position.cursor) void query.refetch();
      else move(target);
    },
  });
  useEffect(() => {
    const show = (event: PageTransitionEvent) => {
      if (event.persisted && origin.current(0)) void origin.client.resetQueries({ queryKey, exact: true });
    };
    window.addEventListener('pageshow', show);
    return () => window.removeEventListener('pageshow', show);
  }, [owner, position.cursor]);
  useLayoutEffect(() => {
    if (!root.current || busy || sparse.progress || !ready || !resume || returns.get(router) !== resume) return;
    returns.delete(router);
    const element = root.current;
    restoreHistoryReturnFocus(router, 'home-feed', element, owner, (key) => {
      const link = [...element.querySelectorAll<HTMLAnchorElement>('a[href]')].find(
        (a) => a.getAttribute('href') === key,
      );
      // Return to the card without activating its keyboard preview.
      return link?.closest<HTMLElement>('[data-feed-id]') ?? link;
    });
  }, [busy, router, ready, owner, resume, sparse.progress]);
  function remember(event: MouseEvent<HTMLAnchorElement>) {
    const link = event.currentTarget;
    const key = router.history.location.state.__TSR_key;
    const href = link.getAttribute('href');
    if (key && href && rememberHistoryReturnFocus(router, 'home-feed', event, owner, { link, key: href })) {
      returns.set(router, { key, owner, position });
      event.preventDefault();
      void router.navigate({ href });
    }
  }

  const list = !('terms' in feed);
  const source = ready?.source || (feed.zone ? m.feeds_topic_zone() : m.feeds_topic_catalogue());
  const terms = 'terms' in feed && additionalTopicTerms(feed);
  // A saved alias must still be authorized on every read. Links use the current primary route.
  const destination =
    feed.zone && ready?.primaryRoute !== undefined
      ? { ...feed, zone: { ...feed.zone, route: ready.primaryRoute } }
      : feed;
  const restartWaiting = useRetryWait(position.cursor && page?.state !== 'ready' ? page?.retryAt : undefined);
  const stalled =
    sparse.stalled || (ready?.next && (ready.next === position.cursor || position.trail.prior.includes(ready.next)));
  return (
    <div
      ref={root}
      data-slot={list ? 'zone-list-feed' : 'book-topic-feed'}
      tabIndex={-1}
      className="min-w-0 scroll-mt-24 space-y-4 px-3 py-3 sm:px-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 text-sm text-muted-foreground wrap-anywhere">
          {ready ? (
            <a
              className="underline underline-offset-4"
              title={source}
              href={topicHref(destination, locale)}
              onClick={remember}
            >
              {list && source === feed.title ? m.feeds_zone_open() : source}
            </a>
          ) : (
            source
          )}
          {terms && (
            <>
              {' '}
              · <bdi>{terms}</bdi>
            </>
          )}
        </div>
        <TopicAction topic={feed} source={source} edit={feed} />
      </div>
      {reading.notice}
      {sparse.progress}
      {!sparse.progress && page?.state !== 'ready' && (
        <BookReadNotice
          surface={list ? 'zone-list' : 'topic'}
          failure={page ?? { state: 'unavailable' }}
          receipt={query.dataUpdatedAt}
          busy={busy}
          retry={() => {
            if (!origin.current(0)) return;
            if (page?.state === 'restart' && position.cursor) move(firstPosition());
            else void query.refetch({ cancelRefetch: false });
          }}
        />
      )}
      {ready && !sparse.progress && (
        <div aria-busy={busy}>
          {ready.books.length ? (
            <Books books={ready.books} topic={destination} remember={remember} />
          ) : (
            <p role="status" className="text-muted-foreground">
              {ready.next || position.cursor
                ? m.concept_explore_page_empty()
                : list
                  ? m.feeds_zone_empty()
                  : m.feeds_topic_empty()}
            </p>
          )}
          <VisitedPageNavigation
            current={position.cursor}
            offered={stalled ? undefined : ready.next}
            section={feed.title}
            trail={position.trail}
            busy={busy}
            onSelect={(cursor, direction) => {
              move(targetPosition(position, cursor, direction));
              root.current?.focus({ preventScroll: true });
              root.current?.scrollIntoView({ block: 'start' });
            }}
          />
        </div>
      )}
      {(stalled ||
        (!ready &&
          !busy &&
          position.cursor &&
          page?.state !== 'preparing' &&
          page?.state !== 'restart' &&
          page?.state !== 'denied' &&
          page?.state !== 'unsupported')) && (
        <Button variant="outline" disabled={restartWaiting} onClick={() => move(firstPosition())}>
          {m.home_feed_restart()}
        </Button>
      )}
    </div>
  );
}
