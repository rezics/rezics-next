import { ContentItem } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowDownWideNarrow, ChevronRightIcon } from 'lucide-react';
import { useId, useRef, type ReactNode } from 'react';
import { FeedRows } from '../../features/feed/feed-results';
import { m } from '../../paraglide/messages.js';
import { threadCommentsHref, threadLocation } from '../../threads/thread-href';
import type { Activity, Conversation, Observation } from './contract';
import type { PageChoice, ReplyFilter as Filter } from './frontier';
import { useOpeningNavigation } from './opening-navigation';
import { status, useConversationFilters } from './publication-dates';

type Props = {
  page: Observation;
  owner: string;
  current: () => boolean;
  retained?: PageChoice | undefined;
  pages?: (choice: PageChoice | undefined) => ReactNode;
};

export function ConversationRows(props: Props) {
  const { page, owner, pages, retained } = props;
  const { locale, kind, order, cursor } = page.selection;
  if (!page.items.length && !retained) {
    if (!pages) return null;
    return (
      <>
        <p role="status" data-writing-empty tabIndex={-1} className="border-t py-6 text-muted-foreground">
          {cursor || page.next
            ? m.rwcreatorreply_sparse()
            : kind === 'discussion'
              ? m.rwcreatorreply_empty_discussions()
              : m.rwcreatorreply_empty_reviews()}
        </p>
        {pages(undefined)}
      </>
    );
  }
  return <PageRows key={JSON.stringify([owner, locale, kind, order, cursor])} {...props} />;
}

function lastActivity(item: Conversation) {
  return item.activity.state === 'current' && item.activity.lastActivityAt
    ? Date.parse(item.activity.lastActivityAt)
    : null;
}

function PageRows({ page, owner, current, pages, retained }: Props) {
  const { locale } = page.selection;
  const options = { locale };
  const heading = useId();
  const results = useId();
  const activityHelp = useId();
  const all = useRef<HTMLButtonElement>(null);
  const selection = useConversationFilters(page, owner, current, results, retained);
  const navigation = useOpeningNavigation(owner, current, selection.remember);
  const { reply: filter, recent, query } = selection.filters;
  if (!page.items.length)
    return (
      <>
        <p
          role="status"
          data-writing-empty
          tabIndex={-1}
          className="grid gap-1 py-4 text-muted-foreground scroll-my-24"
        >
          <span>{m.rwcreatorreply_sparse({}, options)}</span>
          {(query || recent || filter !== 'all' || selection.filters.date !== 'all') && (
            <span className="text-sm">{m.rwcreatorreply_continue({}, options)}</span>
          )}
        </p>
        {pages?.(selection.filters)}
      </>
    );
  const numbers = new Intl.NumberFormat(locale);
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
  const choices: [Filter, string][] = [
    ['all', m.rwreplies_all({}, options)],
    ['with', m.rwreplies_with({}, options)],
    ['zero', m.rwreplies_zero({}, options)],
    ['unknown', m.rwreplies_unknown({}, options)],
  ];
  const counts = { all: 0, with: 0, zero: 0, unknown: 0 };
  const rows: Conversation[] = [];
  const seen = new Set<string>();
  for (const item of page.items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    if (!selection.includes(item)) continue;
    const category = status(item.activity);
    counts.all++;
    counts[category]++;
    if (filter === 'all' || filter === category) rows.push(item);
  }

  if (recent)
    rows.sort((left, right) => {
      const a = lastActivity(left);
      const b = lastActivity(right);
      return a === null || b === null ? Number(a === null) - Number(b === null) : b - a;
    });

  function replyLabel(activity: Activity) {
    if (activity.state === 'withheld') return m.board_thread_activity_unavailable({}, options);
    const { kind, value } = activity.count;
    if (value === 0) return kind === 'exact' ? m.rwreplies_zero({}, options) : m.rwreplies_unconfirmed({}, options);
    const count = numbers.format(value);
    return m.rwreplies_count({ count: kind === 'exact' ? count : m.rw_insights_at_least({ count }, options) }, options);
  }

  return (
    <>
      <div ref={navigation.root} className="@container min-w-0 wrap-anywhere">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-2">
          <h2
            id={heading}
            tabIndex={-1}
            data-history-return-heading
            className="scroll-mt-24 text-base font-semibold focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span aria-live="polite">
              {query && (
                <span className="sr-only">
                  {m.rwcreatorreply_find({}, options)} · <bdi>{query}</bdi> ·{' '}
                </span>
              )}
              {rows.length === seen.size
                ? m.sort_page({}, options)
                : m.rwcreatorreply_matches(
                    { shown: numbers.format(rows.length), total: numbers.format(seen.size) },
                    options,
                  )}
            </span>
          </h2>
          <Button
            type="button"
            variant={recent ? 'default' : 'outline'}
            aria-pressed={recent}
            aria-describedby={activityHelp}
            aria-controls={results}
            className="ui-control px-3"
            onClick={() => {
              if (current()) selection.toggleRecent();
            }}
          >
            <ArrowDownWideNarrow aria-hidden className="size-4" />
            {m.rwcreatorreply_activity({}, options)}
          </Button>
        </div>
        <p id={activityHelp} className="text-sm text-muted-foreground mb-2">
          {m.rwcreatorreply_activity_help({}, options)}
        </p>
        {selection.find}
        {selection.control}
        <div
          role="group"
          aria-label={m.rwreplies_scope({}, options)}
          className="grid grid-cols-2 gap-x-2 border-b @2xl:grid-cols-4"
        >
          {choices.map(([key, label]) => (
            <Button
              key={key}
              ref={key === 'all' ? all : undefined}
              type="button"
              variant="ghost"
              className="h-auto min-h-11 min-w-0 justify-between gap-2 rounded-none border-0 border-b-2 border-transparent px-2 py-2 text-start whitespace-normal text-muted-foreground aria-pressed:border-primary aria-pressed:bg-muted aria-pressed:text-foreground"
              aria-pressed={filter === key}
              aria-controls={results}
              onClick={() => {
                if (current()) selection.select(key);
              }}
            >
              <span className="min-w-0 wrap-anywhere">{label}</span>
              <span className="shrink-0 text-base font-semibold text-foreground tabular-nums">
                {numbers.format(counts[key])}
              </span>
            </Button>
          ))}
        </div>
        <div id={results}>
          {rows.length ? (
            <FeedRows
              aria-labelledby={heading}
              onClick={navigation.visit}
              onAuxClick={navigation.guard}
              onContextMenu={navigation.guard}
            >
              {rows.map((row) => {
                const { activity } = row;
                const href = threadLocation(locale, row);
                const title = row.title?.trim() || m.threads_untitled({}, options);
                const description = `${results}-topic-${row.id}`;
                const at = activity.state === 'current' ? activity.lastActivityAt : null;
                return (
                  <ContentItem
                    key={row.id}
                    primaryLinkDataSlot={row.id}
                    href={href}
                    title={title}
                    headingLevel={3}
                    density="compact"
                    className="min-h-14 items-center py-3 [&_[data-content-item-link]]:scroll-my-24 [&_[data-content-item-slot=title]]:text-base"
                    metadata={
                      (row.publishedAt || at) && (
                        <div className="grid gap-0.5 tabular-nums">
                          {row.publishedAt && (!recent || !at || Date.parse(at) !== Date.parse(row.publishedAt)) && (
                            <time dateTime={row.publishedAt}>
                              {m.rwcreatedate_posted(
                                { time: dates.format(new Date(row.publishedAt)) + ' UTC' },
                                options,
                              )}
                            </time>
                          )}
                          {at && (recent || !row.publishedAt || Date.parse(at) !== Date.parse(row.publishedAt)) && (
                            <time className={recent ? 'order-first text-foreground' : undefined} dateTime={at}>
                              {m.board_thread_last_activity({ time: dates.format(new Date(at)) + ' UTC' }, options)}
                            </time>
                          )}
                        </div>
                      )
                    }
                    state={
                      status(activity) === 'with' ? (
                        <>
                          <span hidden id={description}>
                            {title}
                          </span>
                          <a
                            href={threadCommentsHref(href)}
                            data-history-return-key={`replies-${row.id}`}
                            aria-describedby={description}
                            className="inline-flex min-h-11 items-center gap-1 rounded-sm text-sm font-semibold text-foreground hover:underline focus-visible:outline-2 sm:pointer-fine:min-h-8"
                          >
                            {replyLabel(activity)}
                            <ChevronRightIcon aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
                          </a>
                        </>
                      ) : (
                        <span className="text-sm text-muted-foreground">{replyLabel(activity)}</span>
                      )
                    }
                  />
                );
              })}
            </FeedRows>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-4">
              <p role="status" data-writing-empty tabIndex={-1} className="text-sm text-muted-foreground">
                {m.rwreplies_empty({}, options)}
              </p>
              <Button
                type="button"
                variant="link"
                className="ui-control px-0 text-start"
                onClick={() => {
                  if (!current()) return;
                  selection.reset();
                  all.current?.focus();
                }}
              >
                {m.rwreplies_reset({}, options)}
              </Button>
            </div>
          )}
        </div>
      </div>
      {pages?.(selection.filters)}
    </>
  );
}
