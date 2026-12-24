import { ContentItem } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronRightIcon } from 'lucide-react';
import { useId, useRef } from 'react';
import { useDiscoveryNavigation } from '../../community/realm-community/discovery-navigation';
import { FeedRows } from '../../features/feed/feed-results';
import { m } from '../../paraglide/messages.js';
import { threadCommentsHref, threadLocation } from '../../threads/thread-href';
import type { Activity, Conversation, Observation } from './contract';
import { status, useConversationFilters, type ReplyFilter as Filter } from './publication-dates';

type Props = { page: Observation; owner: string; current: () => boolean };

export function ConversationRows({ page, owner, current }: Props) {
  if (!page.items.length) return null;
  const { locale, kind, cursor } = page.selection;
  return <PageRows key={JSON.stringify([owner, locale, kind, cursor])} page={page} owner={owner} current={current} />;
}

function PageRows({ page, owner, current }: Props) {
  const { locale } = page.selection;
  const options = { locale };
  const navigation = useDiscoveryNavigation(owner, current);
  const heading = useId();
  const results = useId();
  const all = useRef<HTMLButtonElement>(null);
  const selection = useConversationFilters(page, owner, current, results);
  const { filter } = selection;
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

  function replyLabel(activity: Activity) {
    if (activity.state === 'withheld') return m.board_thread_activity_unavailable({}, options);
    const { kind, value } = activity.count;
    if (value === 0) return kind === 'exact' ? m.rwreplies_zero({}, options) : m.rwreplies_unconfirmed({}, options);
    const count = numbers.format(value);
    return m.rwreplies_count({ count: kind === 'exact' ? count : m.rw_insights_at_least({ count }, options) }, options);
  }

  return (
    <div ref={navigation.root} className="@container min-w-0 wrap-anywhere">
      <h2
        id={heading}
        tabIndex={-1}
        data-history-return-heading
        className="mb-2 scroll-mt-24 text-base font-semibold focus-visible:outline-2 focus-visible:outline-ring"
      >
        {m.rwreplies_scope({}, options)}
      </h2>
      {selection.find}
      {selection.control}
      <div role="group" aria-labelledby={heading} className="grid grid-cols-2 gap-x-2 border-b @2xl:grid-cols-4">
        {choices.map(([key, label]) => (
          <Button
            key={key}
            ref={key === 'all' ? all : undefined}
            type="button"
            variant="ghost"
            className="h-auto min-h-11 min-w-0 justify-between gap-2 rounded-none border-0 border-b-2 border-transparent px-2 py-2 text-start whitespace-normal text-muted-foreground aria-pressed:border-primary aria-pressed:bg-muted aria-pressed:text-foreground"
            aria-pressed={filter === key}
            aria-label={label}
            aria-describedby={results + key}
            aria-controls={results}
            onClick={() => {
              if (current()) selection.select(key);
            }}
          >
            <span className="min-w-0 wrap-anywhere">{label}</span>
            <span id={results + key} className="shrink-0 text-base font-semibold text-foreground tabular-nums">
              {numbers.format(counts[key])}
            </span>
          </Button>
        ))}
      </div>
      <div id={results}>
        {rows.length ? (
          <FeedRows
            aria-labelledby={heading}
            onClick={(event) => {
              const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
              const id = link?.dataset.contentItemLink ?? link?.dataset.replyThread;
              if (
                id &&
                !event.defaultPrevented &&
                event.button === 0 &&
                !event.ctrlKey &&
                !event.altKey &&
                !event.shiftKey &&
                !event.metaKey
              )
                selection.remember(id);
              navigation.visit(event);
            }}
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
                  className="min-h-14 items-center py-3 [&_[data-content-item-slot=title]]:text-base"
                  metadata={
                    (row.publishedAt || at) && (
                      <div className="grid gap-0.5 tabular-nums">
                        {row.publishedAt && (
                          <time dateTime={row.publishedAt}>
                            {m.rwcreatedate_posted({ time: dates.format(new Date(row.publishedAt)) + ' UTC' }, options)}
                          </time>
                        )}
                        {at && (!row.publishedAt || Date.parse(at) !== Date.parse(row.publishedAt)) && (
                          <time dateTime={at}>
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
                          data-reply-thread={row.id}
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
            <p role="status" className="text-sm text-muted-foreground">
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
  );
}
