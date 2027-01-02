import { Menu } from '@rezics/ui/menu';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronRight,
  CircleCheck,
  ListTodo,
  PenLine,
  Pin,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { ActivityTime } from '@rezics/ui/relative-time';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../paraglide/messages.js';
import { DocumentBody } from '../document-body';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { advanceTrail, type PageMove } from '../search/visited-pages';
import { subjectHref } from '../subject/subject-href';
import { knowledgeActionLink, knowledgeControl } from './workspace';
import { day, journalDay } from './memo-days';
import { MemoJournal } from './memo-journal';
import { MemoMatch, type MemoHit } from './memo-match';
import { useTaskReview } from './memo-task-review';
import { useMemoWindow } from './memo-window';
import { MemoFinder } from './memo-finder';
import { firstMemos, type MemoCriteria, type MemoPosition } from './memo-return';
import {
  memoCapturedAt,
  type MemoCapture,
  type MemoDetail,
  type MemoList,
  type MemoPage,
  type MemoRevision,
  type MemoSummary,
  type MemoTopic,
} from './memo';
import type { MemoOperations } from './memo-workspace';

export function memoDate(value: string, locale: string, timeStyle: 'short' | 'long' = 'short') {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle }).format(new Date(value));
}

export function MemoCaptureTimes({ memo, locale }: { memo: MemoCapture; locale: string }) {
  const { originalCapturedAt, createdAt } = memo;
  if (!originalCapturedAt) return <time dateTime={createdAt}>{memoDate(createdAt, locale, 'long')}</time>;
  return (
    <>
      <time className="block" dateTime={originalCapturedAt}>
        {m.notes_original_date({ date: memoDate(originalCapturedAt, locale, 'long') })}
      </time>
      <time className="block" dateTime={createdAt}>
        {m.notes_original_imported({ date: memoDate(createdAt, locale, 'long') })}
      </time>
    </>
  );
}

export type MemoTopicVisit = {
  query: MemoTopic;
  original: string;
  terminal: string;
  title: string;
  code: string;
};

export function MemoLinks({
  find,
  detail,
  locale,
  remove,
}: {
  detail: MemoDetail;
  locale: string;
  find?: ((visit: MemoTopicVisit) => void) | undefined;
  remove?: ((index: number) => void) | undefined;
}) {
  if (!detail.links.length) return null;
  const peers = detail.links.flatMap((link) => (link?.search ? [link.search.original] : []));
  return (
    <ul className="divide-y divide-border text-sm">
      {detail.links.map((item, i) => {
        const search = item?.search;
        const code = search && find ? shortenIdentifier(search.original, peers) : '';
        return (
          <li key={i} className="flex min-h-11 flex-wrap items-center gap-x-2">
            {item ? (
              <a
                href={subjectHref({ id: item.id, label: item.title }, locale).href}
                target="_blank"
                rel="noreferrer"
                className={knowledgeActionLink}
              >
                <bdi>{item.title}</bdi>
              </a>
            ) : (
              <span className="text-muted-foreground">
                {m.knowledge_history_reference_unavailable()} · {i + 1}
              </span>
            )}
            {code && <bdi className="break-all font-mono text-xs text-muted-foreground">{code}</bdi>}
            <div className="ms-auto flex flex-wrap items-center justify-end">
              {item && search && find && (
                <Button
                  variant="outline"
                  className={knowledgeControl}
                  onClick={() =>
                    find({
                      query: { memoId: detail.memoId, versionId: detail.versionId, slot: i, proof: search.proof },
                      original: search.original,
                      terminal: item.id,
                      title: item.title,
                      code,
                    })
                  }
                >
                  {m.notes_topic_find()}
                  <span className="sr-only">
                    {' '}
                    {item.title} {code}
                  </span>
                </Button>
              )}
              {remove && (
                <Button variant="ghost" className={knowledgeControl} onClick={() => remove(i)}>
                  {m.editor_unlink()}
                  <span className="sr-only">
                    {' '}
                    {item?.title ?? i + 1} {code}
                  </span>
                </Button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function sameSearch(a: MemoCriteria, b: MemoCriteria) {
  return (
    a.q === b.q &&
    a.pinned === b.pinned &&
    a.tasks === b.tasks &&
    a.order === b.order &&
    a.from === b.from &&
    a.until === b.until
  );
}

function MemoRowTags({
  stamp,
  tags,
  active,
  disabled,
  select,
}: {
  stamp: ReactNode;
  tags: readonly string[];
  active: MemoCriteria;
  disabled: boolean;
  select: (label?: string) => void;
}) {
  const more = tags.length - 2;
  const toggle = m.notes_filter_all({ count: tags.length });
  function tagButton(label: string, close?: () => void) {
    const secondary = label.toLowerCase() === active.alsoTag?.toLowerCase();
    const pressed = secondary || label.toLowerCase() === active.tag?.toLowerCase();
    return (
      <Button
        key={label}
        type="button"
        variant={pressed ? 'secondary' : 'ghost'}
        size="sm"
        className="ui-control-sm min-w-11 px-1 text-xs text-foreground"
        aria-pressed={pressed}
        aria-label={
          secondary
            ? m.notes_filter_clear({ label: '#' + label })
            : pressed && active.alsoTag
              ? '#' + label + ' · ' + m.notes_filter_both_clear()
              : m.notes_filter_tag({ tag: label })
        }
        title={label}
        disabled={disabled}
        onClick={() => {
          close?.();
          select(secondary ? active.tag : pressed ? undefined : label);
        }}
      >
        <bdi className="min-w-0 [overflow-wrap:anywhere]">#{label}</bdi>
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-x-1 px-2 pb-1 text-xs text-muted-foreground tabular-nums">
      <span aria-hidden="true">{stamp}</span>
      {tags.slice(0, 2).map((label) => tagButton(label))}
      {more > 0 && (
        <Menu
          title={toggle}
          trigger={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ui-control-sm px-1 text-xs"
              aria-label={toggle}
              disabled={disabled}
            >
              +{more}
            </Button>
          }
          content={(close) => (
            <div className="grid justify-items-start">{tags.map((label) => tagButton(label, close))}</div>
          )}
        />
      )}
    </div>
  );
}

type ListProps = {
  topic?: (MemoTopicVisit & { unavailable: () => void }) | undefined;
  locale: string;
  operations: Pick<MemoOperations, 'current' | 'can' | 'read'>;
  list: Exclude<MemoList, { kind: 'search' }>;
  select: (row: MemoSummary | MemoRevision, hit?: MemoHit) => void;
  toggle?: () => void;
  onBrowse?: (address: MemoPosition) => void;
  viewName?: string | undefined;
  viewButton?: ReactNode;
  taskBlocked?: boolean;
  reviewWeek?: ((date: string, onTasks: (rows: MemoSummary[]) => void) => ReactNode) | undefined;
  week?: boolean;
  hideExcerpts?: boolean;
  writeToday?: (() => void) | undefined;
  disabled?: boolean;
  revision?: number;
  onRefresh?: () => void;
  selected?: ReadonlySet<string>;
  picker?: {
    controls: (rows: MemoSummary[]) => ReactNode;
    disabled: (memoId: string) => boolean;
    excluded?: string | undefined;
  };
  openId?: string | undefined;
  initial?: MemoPosition;
  remember?: (position: MemoPosition) => void;
};

export function MemoRows({
  onBrowse,
  viewName,
  viewButton,
  topic,
  locale,
  operations,
  list,
  select,
  toggle,
  writeToday,
  reviewWeek,
  taskBlocked,
  week = false,
  hideExcerpts = false,
  disabled,
  revision = 0,
  onRefresh,
  selected,
  picker,
  openId,
  initial,
  remember,
}: ListProps) {
  const [address, setAddress] = useState<MemoPosition>(() => initial ?? firstMemos());
  const [reload, setReload] = useState(0);
  const searchable = list.kind === 'active' && operations.can('search');
  const filtering = searchable && (!!topic || Object.keys(address.filters).length > 0);
  const timeline = !!toggle;
  const beforeJournal = searchable && timeline ? address.beforeJournal : undefined;
  const journal = !!beforeJournal;
  const canRead = operations.can('read');
  const canRestore = list.kind === 'trashed' && operations.can('restore');
  const heading = useRef<HTMLHeadingElement>(null);
  const change = (next: MemoPosition) => {
    if (!operations.current()) return;
    if (next.filters !== address.filters) review.clear();
    remember?.(next);
    onBrowse?.(next);
    setAddress(next);
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'nearest' });
  };
  const kind = list.kind;
  const historyId = list.kind === 'history' ? list.memoId : undefined;
  const { q, tag, alsoTag, pinned, tasks } = address.filters;
  const combined = [tag, tasks, pinned].filter((criterion) => criterion !== undefined).length > 1;
  const scan = filtering && (journal ? !!q : !!topic || !!alsoTag || ((timeline || !!picker) && (!!q || combined)));
  // A plain day advances one page at a time. A text search can pass empty windows within the same day.
  const matchQuery = timeline && searchable && canRead && !picker && !hideExcerpts ? q : undefined;
  const { active, pause } = useMemoWindow(
    address,
    revision,
    operations,
    filtering ? 'search' : kind,
    historyId,
    scan,
    topic?.query,
    topic?.unavailable,
  );
  const position = active?.position ?? address;
  const result = active?.result;
  const page = typeof result === 'object' ? result : undefined;
  useLayoutEffect(() => {
    if ((page || result === 'paused') && operations.current()) remember?.(position);
  }, [position, page, result, operations, remember]);
  const failure = result === 'retry' || result === 'stale' ? result : undefined;
  const noOpenTasks = filtering && tasks === 'open' && !address.cursor && !page?.next;
  useLayoutEffect(() => {
    // A short loading state can collapse the phone timeline. Leave the editor alone if focus moved on.
    const target = heading.current;
    if ((timeline || picker) && page && target && document.activeElement === target)
      target.scrollIntoView({ block: 'nearest' });
  }, [page, timeline, picker]);
  const title = topic
    ? m.notes_topic_title()
    : week
      ? m.notes_week_choose()
      : kind === 'history'
        ? m.knowledge_history_heading()
        : kind === 'trashed'
          ? m.knowledge_memo_trash()
          : journal
            ? m.notes_daily_journal()
            : filtering
              ? (viewName ?? m.notes_workspace_results())
              : m.knowledge_memo_recent();

  function applyFilters(filters: MemoCriteria) {
    if (!journal && !week) {
      const next = firstMemos(filters);
      // At most one address for each wider search. Never resume across a changed criterion.
      const single = position.beforePair ?? position;
      if (
        timeline &&
        single.filters.tag &&
        single.filters.tag.toLowerCase() === filters.tag?.toLowerCase() &&
        sameSearch(single.filters, filters)
      ) {
        if (filters.alsoTag && !single.filters.alsoTag) next.beforePair = single;
        else if (!filters.alsoTag && position.beforePair) return change(single);
      }
      const previous = position.beforeTag ?? position;
      if (timeline && !previous.filters.tag && sameSearch(previous.filters, filters)) {
        if (filters.tag) next.beforeTag = previous;
        else if (position.beforeTag) return change(previous);
      }
      return change(next);
    }
    const { q: _, ...range } = address.filters;
    change({ ...address, ...firstMemos(filters.q ? { ...range, q: filters.q } : range) });
  }
  function move(cursor: string | undefined, direction: PageMove) {
    const { resume: _, ...base } = address;
    change({ ...base, cursor, trail: advanceTrail(address.trail, address.cursor, cursor, direction) });
  }
  function refresh() {
    if (onRefresh) onRefresh();
    else setReload((n) => n + 1);
    move(undefined, 'first');
  }
  function emptyMessage(page: MemoPage) {
    if (kind === 'history') return m.knowledge_history_empty();
    if (kind === 'trashed') return m.knowledge_memo_trash_empty();
    if (journal && !address.filters.q && !page.next)
      return address.cursor ? m.knowledge_memo_page_empty() : m.notes_daily_empty();
    if (noOpenTasks) return m.notes_tasks_empty();
    if (filtering) return page.next ? m.notes_workspace_sparse() : m.notes_workspace_no_matches();
    return address.cursor ? m.knowledge_memo_page_empty() : m.knowledge_memo_empty();
  }
  const dates = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }), [locale]);
  const formatted = (value: string) => dates.format(new Date(value));
  const review = useTaskReview({
    operations,
    enabled: timeline && searchable && !picker && !hideExcerpts && !(topic && failure),
    blocked: !!disabled || !!taskBlocked,
    revision: revision + reload,
    formatted,
    openId,
    open: select,
    returnFocus: () => heading.current?.focus(),
  });
  const rowsId = useId();
  const rowKey = (item: MemoSummary | MemoRevision) => ('memoId' in item ? item.memoId : item.revisionId);
  const excerpt = (item: MemoRevision) => (hideExcerpts ? undefined : item.excerpt.slice(0, 48));
  const byExcerpt = identityPeers(page?.items ?? [], rowKey, (item) => [excerpt(item)]);
  const peers = identityPeers(page?.items ?? [], rowKey, (item) => [
    excerpt(item),
    'restoreUntil' in item && item.restoreUntil
      ? memoDate(item.restoreUntil, locale, 'long')
      : formatted('createdAt' in item ? memoCapturedAt(item) : item.savedAt),
  ]);
  return (
    <section className="min-w-0" aria-label={title}>
      <div
        className={
          journal
            ? '@container flex items-center gap-x-1 pb-1 [&>h2]:shrink-0'
            : 'flex flex-wrap items-center gap-x-1 pb-1'
        }
      >
        {beforeJournal && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="ui-touch-target"
            aria-label={m.notes_daily_exit()}
            title={m.notes_daily_exit()}
            onClick={() => change(beforeJournal)}
          >
            <ArrowLeft aria-hidden />
          </Button>
        )}
        <h2
          ref={heading}
          tabIndex={-1}
          className="mr-auto min-w-0 scroll-mt-32 text-base font-semibold wrap-anywhere lg:scroll-mt-44"
        >
          <bdi>{title}</bdi>
        </h2>
        {viewButton}
        {journal && writeToday && (
          <Button
            type="button"
            variant="outline"
            className={knowledgeControl + ' shrink px-2 text-center'}
            onClick={writeToday}
            disabled={disabled}
          >
            <PenLine aria-hidden className="hidden @min-[20rem]:block" /> {m.notes_daily_write()}
          </Button>
        )}
        {searchable && toggle && !onBrowse && !journal && !topic && (
          <Button
            variant="ghost"
            className={knowledgeControl + ' px-1.5'}
            onClick={() => change(journalDay(position, day(new Date().toISOString())))}
          >
            <CalendarDays aria-hidden />
            {m.notes_daily_journal()}
          </Button>
        )}
        {topic && (
          <Button variant="ghost" className={knowledgeControl} onClick={toggle}>
            <ArrowLeft aria-hidden />
            {m.notes_topic_back()}
          </Button>
        )}
        {toggle && !onBrowse && !journal && !topic && (
          <Button variant="ghost" className={knowledgeControl + ' px-1.5'} onClick={toggle}>
            {kind === 'active' ? <Trash2 aria-hidden /> : <ArrowLeft aria-hidden />}
            {kind === 'active' ? m.knowledge_memo_trash() : m.knowledge_memo_recent()}
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="ui-touch-target"
          aria-label={m.notes_workspace_refresh()}
          title={m.notes_workspace_refresh()}
          onClick={refresh}
        >
          <RefreshCw aria-hidden />
        </Button>
      </div>
      {topic && page && (
        <p className="mb-1 text-sm [overflow-wrap:anywhere]">
          <bdi>{topic.title}</bdi> <bdi className="font-mono text-xs text-muted-foreground">{topic.code}</bdi>
        </p>
      )}
      {journal && (
        <MemoJournal
          revision={revision + reload}
          dayPage={page}
          position={address}
          refresh={refresh}
          operations={operations}
          locale={locale}
          review={reviewWeek?.(day(address.filters.from), review.choose)}
          choose={(date) => change(journalDay(address, date))}
        />
      )}
      {searchable && (
        <MemoFinder
          key={journal ? 'journal' : 'archive'}
          journal={week ? 'week' : journal ? 'day' : undefined}
          filters={address.filters}
          embedded={!toggle}
          revision={revision + reload}
          tagReader={(timeline || picker) && !journal ? operations : undefined}
          current={operations.current}
          apply={applyFilters}
        />
      )}
      {review.panel}
      {kind === 'trashed' && <p className="py-2 text-sm text-muted-foreground">{m.notes_workspace_recovery()}</p>}
      {scan && !page && result !== 'stale' && !(topic && failure) && (
        <div className="flex flex-wrap items-center gap-x-2 py-2 text-sm">
          <p role="status" className="me-auto text-muted-foreground">
            {m.notes_find_checked({ count: active?.examined ?? 0 })}
            <span className="block">
              {result === 'paused' || failure ? m.notes_find_incomplete() : m.notes_find_searching()}
            </span>
          </p>
          {!failure && (
            <Button
              variant="outline"
              className={knowledgeControl}
              onClick={result === 'paused' ? () => change({ ...position }) : pause}
            >
              {result === 'paused' ? m.notes_find_continue() : m.notes_find_pause()}
            </Button>
          )}
        </div>
      )}
      {topic && failure === 'stale' ? (
        <p role="alert" className="py-3 text-sm">
          {m.notes_topic_unavailable()}
        </p>
      ) : failure ? (
        <div className="flex flex-wrap items-center gap-2 py-3 text-sm">
          <p role="alert">
            {failure === 'retry'
              ? m.knowledge_private_unavailable()
              : kind === 'history'
                ? m.knowledge_history_stale()
                : m.knowledge_memo_stale()}
          </p>
          {failure === 'retry' ? (
            <Button variant="outline" className={knowledgeControl} onClick={() => change({ ...position })}>
              {m.knowledge_navigation_retry()}
            </Button>
          ) : (
            <Button variant="outline" className={knowledgeControl} onClick={refresh}>
              {m.knowledge_notebook_trash_restart()}
            </Button>
          )}
        </div>
      ) : !page ? (
        scan ? null : (
          <p role="status" className="py-4 text-sm text-muted-foreground">
            {m.knowledge_navigation_preparing()}
          </p>
        )
      ) : (
        <>
          {page.examined !== undefined && ((!journal && !week) || address.filters.q) && (
            <p role="status" className="py-2 text-sm text-muted-foreground">
              <span className="block">
                {scan
                  ? m.notes_find_checked({ count: page.examined })
                  : m.notes_workspace_examined({ count: page.examined })}
              </span>
              {page.next ? page.items.length > 0 && m.notes_workspace_continue() : m.notes_workspace_end()}
            </p>
          )}
          {!page.items.length && (
            <div className="flex flex-wrap items-center gap-2 py-4 text-sm">
              <p role="status" className="text-muted-foreground">
                {emptyMessage(page)}
              </p>
              {noOpenTasks && (
                <Button
                  type="button"
                  variant="outline"
                  className={knowledgeControl}
                  onClick={() => applyFilters({ ...address.filters, tasks: 'done' })}
                >
                  <CircleCheck aria-hidden />
                  {m.notes_tasks_review()}
                </Button>
              )}
            </div>
          )}
          {picker?.controls(page.items.filter((row): row is MemoSummary => 'memoId' in row))}
          <ul className="divide-y divide-border/80 border-y border-border">
            {page.items.map((item, index) => {
              const saved = 'memoId' in item ? item : undefined;
              const key = rowKey(item);
              const description = kind === 'trashed' ? `${rowsId}-${index}` : undefined;
              const date = saved ? memoCapturedAt(saved) : item.savedAt;
              const matches = peers.get(key);
              const filterable =
                saved &&
                timeline &&
                searchable &&
                canRead &&
                !journal &&
                !hideExcerpts &&
                !picker &&
                saved.tags.length > 0;
              const counts = saved?.checklist;
              const showAge =
                kind === 'active' &&
                timeline &&
                canRead &&
                !picker &&
                !journal &&
                !week &&
                !address.filters.from &&
                !address.filters.until &&
                saved &&
                !saved.originalCapturedAt &&
                !byExcerpt.has(key);
              const stamp = !hideExcerpts && (
                <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
                  {counts && (
                    <span className="inline-flex items-center gap-1 font-medium text-foreground">
                      {counts.open ? (
                        <ListTodo className="size-3.5" aria-hidden />
                      ) : (
                        <CircleCheck className="size-3.5" aria-hidden />
                      )}
                      {counts.open
                        ? m.notes_tasks_left({ open: counts.open, total: counts.total })
                        : m.notes_tasks_complete({ total: counts.total })}
                    </span>
                  )}
                  {showAge ? (
                    <ActivityTime value={date} locale={locale} />
                  ) : (
                    <time dateTime={date}>
                      {saved?.originalCapturedAt ? m.notes_original_date({ date: formatted(date) }) : formatted(date)}
                    </time>
                  )}
                </span>
              );
              const content = (
                <span id={description} className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <span className="min-w-0">
                    <bdi
                      className={counts ? 'line-clamp-2 leading-snug whitespace-pre-line' : 'line-clamp-2 leading-snug'}
                    >
                      {saved?.pinned && (
                        <Pin
                          className="me-1.5 inline size-3.5 fill-current align-baseline text-primary"
                          aria-label={m.notes_workspace_pinned()}
                        />
                      )}
                      {hideExcerpts ? <time dateTime={date}>{formatted(date)}</time> : item.excerpt}
                    </bdi>
                    {matches && (
                      <span className="font-mono text-xs text-muted-foreground">{shortenIdentifier(key, matches)}</span>
                    )}
                  </span>
                  {filterable ? (
                    <span className="sr-only">{stamp}</span>
                  ) : (
                    <span className="flex flex-wrap items-center gap-1.5 text-xs tabular-nums text-muted-foreground">
                      {saved?.restoreUntil ? (
                        <>
                          {m.knowledge_lifecycle_window()}{' '}
                          <time dateTime={saved.restoreUntil}>{memoDate(saved.restoreUntil, locale, 'long')}</time>
                        </>
                      ) : (
                        <>
                          {stamp}
                          {saved?.tags.slice(0, 2).map((tag) => (
                            <bdi
                              key={tag}
                              className="max-w-32 truncate rounded-md bg-muted px-1.5 py-0.5 text-foreground"
                            >
                              {tag}
                            </bdi>
                          ))}
                          {saved && saved.tags.length > 2 && <span>+{saved.tags.length - 2}</span>}
                        </>
                      )}
                    </span>
                  )}
                </span>
              );
              return (
                <li key={key}>
                  {kind === 'trashed' ? (
                    <div className="flex items-center gap-2 py-3">
                      {content}
                      {canRestore && (
                        <Button
                          className={knowledgeControl}
                          variant="outline"
                          aria-describedby={description}
                          disabled={disabled}
                          onClick={() => select(item)}
                        >
                          {m.knowledge_memo_restore()}
                        </Button>
                      )}
                    </div>
                  ) : canRead ? (
                    <>
                      <button
                        type="button"
                        onClick={() => select(item)}
                        disabled={disabled || picker?.disabled(key)}
                        aria-current={openId === key ? 'true' : undefined}
                        aria-pressed={selected ? selected.has(key) : undefined}
                        className={`group flex min-h-12 w-full scroll-mt-24 cursor-pointer items-center gap-2 rounded-lg px-2 ${filterable ? 'pt-2 pb-1' : 'py-3'} text-start hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default aria-current:bg-muted aria-pressed:bg-muted`}
                      >
                        {content}
                        {picker?.excluded === key ? (
                          <span className="text-xs text-muted-foreground">{m.notes_batch_open()}</span>
                        ) : selected ? (
                          selected.has(key) ? (
                            <Check className="size-5 shrink-0" aria-hidden />
                          ) : (
                            <span className="size-4 shrink-0 rounded border border-muted-foreground" aria-hidden />
                          )
                        ) : (
                          <ChevronRight
                            aria-hidden
                            className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground"
                          />
                        )}
                      </button>
                      {filterable && (
                        <MemoRowTags
                          stamp={stamp}
                          tags={saved.tags}
                          active={address.filters}
                          disabled={!!disabled}
                          select={(label) => {
                            const { tag: _, alsoTag: _also, ...other } = address.filters;
                            applyFilters(label ? { ...other, tag: label } : other);
                          }}
                        />
                      )}
                    </>
                  ) : (
                    <div className="py-3">{content}</div>
                  )}
                  {saved && review.action(saved)}
                  {matchQuery && saved && (
                    <MemoMatch
                      row={saved}
                      query={matchQuery}
                      operations={operations}
                      disabled={!!disabled}
                      refresh={refresh}
                      open={(passage) =>
                        select(
                          saved,
                          passage ? { passage, versionId: saved.versionId, revisionId: saved.revisionId } : undefined,
                        )
                      }
                    />
                  )}
                </li>
              );
            })}
          </ul>
          {scan && !page.items.length && page.next && (
            <Button className={knowledgeControl + ' my-2'} onClick={() => move(page.next!, 'next')}>
              {m.notes_find_continue()}
            </Button>
          )}
          <VisitedPageNavigation
            current={address.cursor}
            offered={scan && !page.items.length ? null : page.next}
            section={title}
            trail={address.trail}
            onSelect={move}
          />
        </>
      )}
    </section>
  );
}

export function MemoHistory({
  memoId,
  currentRevisionId,
  operations,
  locale,
  recover,
}: {
  recover?: ((detail: MemoDetail) => void) | undefined;
  memoId: string;
  currentRevisionId: string;
  operations: MemoOperations;
  locale: string;
}) {
  const [selection, setSelection] = useState<string>();
  const [result, setResult] = useState<MemoDetail | null>();
  const [retry, setRetry] = useState(0);
  const back = useRef<HTMLButtonElement>(null);
  const previousRow = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const target = selection ? back.current : previousRow.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
  }, [selection]);
  useEffect(() => {
    if (!selection) return;
    let active = true;
    void operations.read({ kind: 'read', memoId, revisionId: selection }).then((response) => {
      if (active && operations.current()) setResult(response.state === 'detail' ? response.detail : null);
    });
    return () => {
      active = false;
    };
  }, [memoId, selection, retry, operations]);
  return (
    <>
      <div hidden={!!selection}>
        <MemoRows
          list={{ kind: 'history', memoId }}
          operations={operations}
          locale={locale}
          select={(row) => {
            previousRow.current = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null;
            setResult(undefined);
            setSelection(row.revisionId);
          }}
        />
      </div>
      {selection && (
        <section className="space-y-3 border-t border-border py-3">
          <Button
            ref={back}
            variant="ghost"
            className={knowledgeControl + ' scroll-mt-24'}
            onClick={() => setSelection(undefined)}
          >
            <ArrowLeft aria-hidden />
            {m.knowledge_history_back()}
          </Button>
          {result === undefined ? (
            <p role="status">{m.knowledge_navigation_preparing()}</p>
          ) : !result ? (
            <div>
              <p role="alert">{m.knowledge_history_unavailable()}</p>
              <Button
                variant="outline"
                className={knowledgeControl}
                onClick={() => {
                  setResult(undefined);
                  setRetry((n) => n + 1);
                }}
              >
                {m.knowledge_retry()}
              </Button>
            </div>
          ) : (
            <>
              <h3 className="font-semibold">{memoDate(result.savedAt, locale)}</h3>
              <DocumentBody document={result.body} locale={locale} />
              <MemoLinks detail={result} locale={locale} />
              {recover && currentRevisionId !== result.revisionId && (
                <div className="space-y-1">
                  <Button type="button" variant="outline" className={knowledgeControl} onClick={() => recover(result)}>
                    {m.notes_workspace_recover_text()}
                  </Button>
                  <p className="text-sm text-muted-foreground">{m.notes_workspace_revision_help()}</p>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </>
  );
}
