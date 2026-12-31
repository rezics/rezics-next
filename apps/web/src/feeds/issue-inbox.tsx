import type { SidebarSettings } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { useRouter } from '@tanstack/react-router';
import { Bookmark, ChevronRight } from 'lucide-react';
import { useContext, useLayoutEffect, useReducer, useRef, type MouseEvent } from 'react';
import { TextContentPreview } from '../features/feed/content-preview';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { SidebarContext } from '../shell/sidebar-controls';
import { nextIssue, type Scan, type Issue } from './next-issue';
import type { PlaceControls } from './place-change';
import { PullToRefresh } from '../features/feed/pull-to-refresh';
import { Retry, useUpdateRead } from './update-read';

type Subscription = NonNullable<SidebarSettings['authorUpdates']>[number];
type Checkpoint = { marker: string | undefined; scan: Scan };
type Scans = Record<string, Checkpoint | undefined>;
export type InboxPosition = { offset: number; scans: Scans };
export type InboxVisit = { key: string; owner: string; accountId: string; inbox: InboxPosition };
type Props = {
  owner: string;
  subscriptions: Subscription[];
  authors: { id: string; handle: string; name: string | null }[];
  choose: (id: string) => void;
  places: PlaceControls;
  position: InboxPosition;
  move: (next: InboxPosition) => void;
  returnTo: string | undefined;
  remember: (visit: InboxVisit) => void;
  refresh: () => void;
};

const groupSize = 2;

export function IssueInbox(props: Props) {
  const { subscriptions, position, move, authors, choose } = props;
  const { busy } = useContext(SidebarContext);
  const root = useRef<HTMLDivElement>(null);
  // A directory refresh would discard either author's in-flight scan.
  const [pending, adjustPending] = useReducer((count: number, delta: 1 | -1) => count + delta, 0);
  const offset = Math.min(position.offset, Math.floor((subscriptions.length - 1) / groupSize) * groupSize);
  const end = Math.min(offset + groupSize, subscriptions.length);
  const current = subscriptions.slice(offset, end);
  const page = offset / groupSize + 1;
  const prior = Array.from({ length: page - 1 }, (_, i) => (i ? String(i * groupSize) : undefined));

  return (
    <div ref={root} tabIndex={-1} className="min-w-0 scroll-mt-20">
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <p role="status">
          {m.feeds_issues_range({
            range: offset + 1 === end ? String(end) : offset + 1 + '–' + end,
            total: subscriptions.length,
          })}
        </p>
        <Button className="ui-control ms-auto" variant="outline" disabled={busy} onClick={() => choose('queue')}>
          {m.feeds_queue_title()}
        </Button>
      </div>
      <PullToRefresh key={offset} root={root} busy={busy || pending > 0} onRefresh={props.refresh} />
      <ol className="divide-y border-y">
        {current.map((subscription) => {
          const { accountId } = subscription;
          const author = authors.find((row) => row.id === accountId);
          return (
            <li key={accountId} className="grid min-w-0 py-2 wrap-anywhere">
              <h2 className="min-w-0">
                <Button
                  variant="link"
                  className="ui-control gap-2 px-0 text-start text-base font-semibold"
                  disabled={busy}
                  onClick={() => choose(accountId)}
                >
                  {author ? (
                    <span>
                      <bdi>{author.name}</bdi>{' '}
                      <bdi className="text-sm font-normal text-muted-foreground">@{author.handle}</bdi>
                    </span>
                  ) : (
                    <span>
                      {m.access_unknown_account()} <bdi>{accountId}</bdi>
                    </span>
                  )}
                  <ChevronRight aria-hidden className="rtl:rotate-180" />
                </Button>
              </h2>
              {author && <NextOpening {...props} subscription={subscription} adjustPending={adjustPending} />}
            </li>
          );
        })}
      </ol>
      <VisitedPageNavigation
        current={offset ? String(offset) : undefined}
        trail={{ page, prior }}
        offered={end < subscriptions.length ? String(end) : null}
        section={m.feeds_authors()}
        busy={busy}
        onSelect={(cursor) => {
          move({ offset: Number(cursor ?? 0), scans: {} });
          root.current?.focus({ preventScroll: true });
          root.current?.scrollIntoView({ block: 'start' });
        }}
      />
    </div>
  );
}

function NextOpening({
  owner,
  subscription,
  places,
  position,
  move,
  returnTo,
  remember,
  adjustPending,
}: Props & { subscription: Subscription; adjustPending: (delta: 1 | -1) => void }) {
  const router = useRouter();
  const locale = getLocale();
  const { busy, save } = useContext(SidebarContext);
  const { accountId, threadId } = subscription;
  const checkpoint = position.scans[accountId];
  const scan = checkpoint?.marker === threadId ? checkpoint?.scan : undefined;
  const root = useRef<HTMLDivElement>(null);
  const moving = useRef(false);
  const query = useUpdateRead(['next', accountId, threadId, scan], true, async (options) => {
    const { loadAuthorUpdates } = await import('./actions');
    return nextIssue(
      (selection) => loadAuthorUpdates({ ...options, data: { ...options.data, accountId, selection } }),
      threadId,
      scan,
    );
  });
  const result = query.isError ? undefined : query.data;
  const checking = query.isFetching || query.isPaused;
  useLayoutEffect(() => {
    if (!checking) return;
    adjustPending(1);
    return () => adjustPending(-1);
  }, [checking, adjustPending]);
  const next = result?.state === 'ready' ? result.next : undefined;
  const place = result && 'place' in result ? result.place : undefined;

  function advance(scan: Scan | undefined) {
    moving.current = true;
    move({ ...position, scans: { ...position.scans, [accountId]: scan ? { marker: threadId, scan } : undefined } });
  }

  function open(event: MouseEvent<HTMLAnchorElement>, issue: Issue) {
    const key = router.history.location.state.__TSR_key;
    if (!key || !rememberHistoryReturnFocus(router, 'home-feed', event, owner)) return;
    remember({ key, owner, accountId, inbox: position });
    event.preventDefault();
    void router.navigate({ href: issue.href });
  }

  useLayoutEffect(() => {
    const list = root.current;
    if (!list || query.isFetching || busy) return;
    if (returnTo === accountId) restoreHistoryReturnFocus(router, 'home-feed', list, owner);
    if (!moving.current) return;
    moving.current = false;
    if (document.activeElement !== document.body && !list.contains(document.activeElement)) return;
    (list.querySelector<HTMLElement>('h3 a') ?? list.querySelector<HTMLElement>('button, a') ?? list).focus();
  }, [accountId, returnTo, router, owner, query.isFetching, busy, scan, threadId]);

  return (
    <div className="grid min-w-0 gap-1" ref={root} tabIndex={-1} data-history-return-heading>
      {places.notice(subscription)}
      {query.isPending ? (
        <p role="status">{m.candidate_loading()}</p>
      ) : !result || result.state === 'unavailable' ? (
        <Retry
          message={result ? m.feeds_issues_unavailable() : m.feeds_unavailable()}
          retry={() => {
            moving.current = true;
            void query.refetch();
          }}
        />
      ) : result.state === 'expired' ? (
        <div role="alert">
          {m.home_feed_cursor()}{' '}
          <Button
            variant="outline"
            className="ui-control"
            onClick={() => (scan ? advance(undefined) : void query.refetch())}
          >
            {m.home_feed_restart()}
          </Button>
        </div>
      ) : result.state === 'missing' ? (
        <p role="status">{m.feeds_issues_missing()}</p>
      ) : result.state === 'continue' ? (
        <Button variant="outline" className="ui-control w-fit" disabled={busy} onClick={() => advance(result.scan)}>
          {m.feeds_issues_continue()}
        </Button>
      ) : next ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <h3 className="min-w-0 flex-1 text-lg leading-snug font-semibold">
              <a
                className="group grid min-h-11 w-fit scroll-m-20 gap-1"
                href={next.href}
                data-history-return-key={next.threadId}
                onClick={(event) => open(event, next)}
              >
                <span className="text-sm font-normal text-muted-foreground">
                  {place ? m.feeds_issues_next() : m.feeds_issues_first()} ·{' '}
                  <time dateTime={next.at}>
                    {new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(next.at))}
                  </time>
                </span>
                <bdi className="group-hover:underline">{next.title}</bdi>
              </a>
            </h3>
            {save && (
              <Button
                variant="outline"
                size="sm"
                className="ui-control"
                title={m.feeds_author_updates_place()}
                aria-label={m.feeds_author_updates_place() + ' · ' + next.title}
                disabled={busy || query.isFetching}
                onClick={(event) => places.change(subscription, next.threadId, event.currentTarget)}
              >
                <Bookmark aria-hidden />
                <span className="hidden sm:inline">{m.feeds_author_updates_place()}</span>
              </Button>
            )}
          </div>
          {next.detail && <TextContentPreview text={next.detail} locale={locale} />}
        </>
      ) : (
        <p role="status">{place ? m.feeds_issues_done() : m.feeds_issues_quiet()}</p>
      )}
      {place && (
        <a
          className="ui-control flex w-fit scroll-m-20 items-center text-sm"
          href={place.href}
          data-history-return-key={'place-' + place.threadId}
          onClick={(event) => open(event, place)}
        >
          <span>
            <span className="text-muted-foreground">{m.book_reader_checkpoint_place()} · </span>
            <bdi className="underline underline-offset-4">{place.title}</bdi>
          </span>
        </a>
      )}
    </div>
  );
}
