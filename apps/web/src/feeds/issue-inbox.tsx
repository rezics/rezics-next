import type { SidebarSettings } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { useRouter } from '@tanstack/react-router';
import { Bookmark, ChevronRight, RefreshCw } from 'lucide-react';
import { useContext, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { TextContentPreview } from '../features/feed/content-preview';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { SidebarContext } from '../shell/sidebar-controls';
import { nextIssue, type Scan, type Issue } from './next-issue';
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
  change: (next: Subscription) => Promise<boolean>;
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
  const offset = Math.min(position.offset, Math.floor((subscriptions.length - 1) / groupSize) * groupSize);
  const end = Math.min(offset + groupSize, subscriptions.length);
  const current = subscriptions.slice(offset, end);
  const page = offset / groupSize + 1;
  const prior = Array.from({ length: page - 1 }, (_, i) => (i ? String(i * groupSize) : undefined));

  return (
    <div ref={root} tabIndex={-1} className="min-w-0 scroll-mt-20">
      <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
        <p role="status">{m.feeds_issues_range({ first: offset + 1, last: end, total: subscriptions.length })}</p>
        <Button
          variant="ghost"
          size="icon"
          className="ui-touch-target"
          aria-label={m.library_progress_index_refresh()}
          disabled={busy}
          onClick={props.refresh}
        >
          <RefreshCw aria-hidden />
        </Button>
      </div>
      <ol className="divide-y border-y">
        {current.map((subscription) => {
          const { accountId } = subscription;
          const author = authors.find((row) => row.id === accountId);
          return (
            <li key={accountId} className="grid min-w-0 gap-1 py-3 wrap-anywhere">
              <h2 className="min-w-0">
                <Button
                  variant="link"
                  className="ui-control gap-2 px-0 text-start"
                  disabled={busy}
                  onClick={() => choose(accountId)}
                >
                  {author ? (
                    <span>
                      <bdi>{author.name}</bdi> <bdi className="text-muted-foreground">@{author.handle}</bdi>
                    </span>
                  ) : (
                    <span>
                      {m.access_unknown_account()} <bdi>{accountId}</bdi>
                    </span>
                  )}
                  <ChevronRight aria-hidden className="rtl:rotate-180" />
                </Button>
              </h2>
              {author && <NextOpening {...props} subscription={subscription} />}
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
  change,
  position,
  move,
  returnTo,
  remember,
}: Props & { subscription: Subscription }) {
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
    (list.querySelector<HTMLElement>('h3 a, button') ?? list).focus();
  }, [accountId, returnTo, router, owner, query.isFetching, busy, scan, threadId]);

  return (
    <div className="grid min-w-0 gap-1" ref={root} tabIndex={-1} data-history-return-heading>
      {query.isPending ? (
        <p role="status">{m.candidate_loading()}</p>
      ) : !result || result.state === 'unavailable' ? (
        <Retry retry={() => void query.refetch()} />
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
        <Button variant="outline" className="ui-control w-fit" onClick={() => advance(result.scan)}>
          {m.feeds_issues_continue()}
        </Button>
      ) : next ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm text-muted-foreground">
            <span>
              {place ? m.feeds_issues_next() : m.feeds_issues_first()} ·{' '}
              <time dateTime={next.at}>
                {new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(next.at))}
              </time>
            </span>
            {save && (
              <Button
                variant="outline"
                size="sm"
                className="ui-control"
                aria-label={m.feeds_author_updates_place() + ' · ' + next.title}
                disabled={busy || query.isFetching}
                onClick={async () => {
                  moving.current = true;
                  if (!(await change({ accountId, threadId: next.threadId }))) moving.current = false;
                }}
              >
                <Bookmark aria-hidden />
                {m.feeds_author_updates_place()}
              </Button>
            )}
          </div>
          <h3 className="text-lg leading-snug font-semibold">
            <a
              className="hover:underline"
              href={next.href}
              data-history-return-key={next.threadId}
              onClick={(event) => open(event, next)}
            >
              <bdi>{next.title}</bdi>
            </a>
          </h3>
          {next.detail && <TextContentPreview text={next.detail} locale={locale} />}
        </>
      ) : (
        <p role="status">{place ? m.feeds_issues_done() : m.feeds_issues_quiet()}</p>
      )}
      {place && (
        <div className="mt-1 text-sm">
          <span className="text-muted-foreground">{m.book_reader_checkpoint_place()} · </span>
          <a
            className="underline underline-offset-4"
            href={place.href}
            data-history-return-key={'place-' + place.threadId}
            onClick={(event) => open(event, place)}
          >
            <bdi>{place.title}</bdi>
          </a>
        </div>
      )}
    </div>
  );
}
