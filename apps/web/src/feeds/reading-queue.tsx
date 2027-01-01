import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { choiceGroupClass, choiceItemClass } from '@rezics/ui/choice-controls';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Popover, PopoverContent, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
import { useRouter } from '@tanstack/react-router';
import { ArrowLeft, ChevronLeft, ChevronRight, Info, ListOrdered, X } from 'lucide-react';
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { AccountSync, useAccountSync } from '../account-sync';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useReaderCurrentOrigin } from '../session/reader';
import { isPublicationScopeId } from '../threads/publication-scope';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { IssueFind, matchTitle, type IssueQuery } from './issue-find';
import { placeLimit, type PassagePlace } from './issue-passage';
import { issueMarkHints } from './issue-mark-hints';
import { issueMarkAdapter, MarksUnavailable } from './issue-marks';
import { issueStarAdapter } from './issue-stars';
import { QueueRows } from './queue-rows';
import { PullToRefresh } from '../features/feed/pull-to-refresh';
import { issueQueue, issueRef, reopenIssue, type IssueRef, type QueueFilter, type QueueRow } from './issue-queue';
import { firstPosition, targetPosition, type Position } from './feed-trail';
import { operations, Retry, useUpdateRead } from './update-read';

const scanLimit = 3;
const pickLimit = 8;
type Sequence = { sources: string; items: IssueRef[]; index: number; playing: boolean; origin?: string };
type Scan = { step: number; handle: string } | 'stopped';
type Place = { position: Position; filter: QueueFilter };
type Search = { query: IssueQuery; from: Place; sources: string };
type Selection = { filter: QueueFilter; search?: Search };
export type QueueStart = Selection & { sequence?: Sequence };
type Queue = Selection & { position: Position };
export type QueueVisit = {
  key: string;
  owner: string;
  accountId: 'queue';
  sources: string;
  queue: Queue;
  sequence: Sequence;
  opened: IssueRef | undefined;
  places: PassagePlace[];
};
type Props = {
  ids: string[];
  authors: { id: string; handle: string }[];
  owner: string;
  resume: QueueVisit | undefined;
  remember: (visit: QueueVisit) => void;
  initial: QueueStart;
  allAuthors: (() => void) | undefined;
  refresh: (start: QueueStart) => void;
};

export function ReadingQueue({ ids, authors, owner, resume, remember, initial, refresh, allAuthors }: Props) {
  const router = useRouter();
  // An unavailable writer remains a subscription. Recover the same query and recheck admission on Back.
  const sources = JSON.stringify(ids);
  const returned = resume?.sources === sources ? resume : undefined;
  const [sequence, updateSequence] = useState<Sequence>(
    () =>
      returned?.sequence ??
      (initial.sequence?.sources === sources ? initial.sequence : { sources, items: [], index: 0, playing: false }),
  );
  const [opened, setOpened] = useState(returned?.opened);
  const active = sequence.playing ? sequence.items[sequence.index] : undefined;
  const [queue, show] = useState<Queue>(() => {
    if (resume?.sources === sources) return resume.queue;
    return initial.search?.sources === sources
      ? { filter: initial.filter, search: initial.search, position: firstPosition() }
      : { filter: initial.filter, position: firstPosition() };
  });
  const places = useRef<PassagePlace[]>(resume?.sources === sources ? resume.places : []);
  function rememberPlace(place: PassagePlace) {
    places.current = [place, ...places.current.filter((p) => p.threadId !== place.threadId)].slice(0, placeLimit);
  }
  const { position, filter, search } = queue;
  const applied = search?.query;
  const scoped = applied?.author ? ids.filter((id) => id === applied.author) : ids;
  const restart = () => refresh({ filter, ...(search && { search }), sequence });
  const root = useRef<HTMLDivElement>(null);
  const moving = useRef(false);
  const jump = useRef<string | undefined>(undefined);
  function play(index: number, items = sequence.items) {
    moving.current = true;
    const playing = index >= 0 && items.length > 0;
    jump.current = playing ? undefined : (opened?.key ?? sequence.origin);
    updateSequence({
      ...sequence,
      items,
      playing,
      index: Math.max(0, Math.min(index < 0 ? sequence.index : index, items.length - 1)),
    });
  }
  const picks = {
    items: sequence.items,
    full: sequence.items.length >= pickLimit,
    toggle: (item: QueueRow) => {
      const picked = sequence.items.findIndex((ref) => ref.key === item.key);
      if (picked < 0 && sequence.items.length >= pickLimit) return;
      const items =
        picked < 0 ? [...sequence.items, issueRef(item)] : sequence.items.filter((ref) => ref.key !== item.key);
      const index = picked >= 0 && picked < sequence.index ? sequence.index - 1 : sequence.index;
      updateSequence({ ...sequence, items, index: Math.max(0, Math.min(index, items.length - 1)), origin: item.key });
    },
  };
  const [scan, setScan] = useState<Scan>();
  const stopped = scan === 'stopped';
  const running = stopped ? undefined : scan;
  // Back, a numbered page and a retry reopen exactly what the reader requested.
  const [pausedAt, pauseAt] = useState<Position | undefined>(returned ? position : undefined);
  const origin = useReaderCurrentOrigin('queue-marks', operations);
  const reader = origin.current(0, false) ? origin.subject : null;
  const adapter = useMemo(() => (isPublicationScopeId(reader) ? issueMarkAdapter(reader) : null), [reader]);
  const stars = useMemo(() => (isPublicationScopeId(reader) ? issueStarAdapter(reader) : null), [reader]);
  const hints = issueMarkHints[getLocale()];
  // Reopen the same page, including the native admission checks. A reader
  // reviewing a selection must keep the exact observed marks until submit or cancel.
  const [revision, setRevision] = useState(0);
  const [reviewing, setReviewing] = useState(false);
  const deferred = useRef(false);
  const onApplied = useCallback(() => {
    if (reviewing) deferred.current = true;
    else setRevision((value) => value + 1);
  }, [reviewing]);
  const onReview = useCallback((active: boolean) => {
    setReviewing(active);
    if (!active && deferred.current) {
      deferred.current = false;
      setRevision((value) => value + 1);
    }
  }, []);
  // Keep both areas current, with the control for the selected list.
  const saved = filter === 'starred';
  useAccountSync(saved ? adapter : stars, onApplied);
  const visible = saved ? stars : adapter;
  const sync = visible && <AccountSync key={visible.owner + visible.area} adapter={visible} onApplied={onApplied} />;

  // Leave the in-flight query on Stop so its signal is aborted. Keep the
  // interrupted position as the target for an explicit single-page retry.
  const query = useUpdateRead(
    ['queue', sources, position.cursor, filter, applied, stopped, active, opened, revision],
    !stopped,
    async (options) => {
      const { loadAuthorUpdates, updateAuthors } = await import('./actions');
      options.signal.throwIfAborted();
      const directory = await updateAuthors({ ...options, data: { ...options.data, lookup: { ids } } });
      const available = new Set(directory.map((author) => author.id));
      function reopen(ref: IssueRef) {
        return reopenIssue(options.data.subject, ref, options.signal, async (accountId, selection) => {
          options.signal.throwIfAborted();
          if (!available.has(accountId) || !ids.includes(accountId)) return null;
          return loadAuthorUpdates({
            ...options,
            data: { ...options.data, accountId, selection, search: { titleOnly: true } },
          });
        });
      }
      if (active) return { directory, current: await reopen(active) };
      // Native cursors keep a slot per subscription even if its author disappears.
      // Starred uses a single sequence across the currently available writers.
      const writers = filter === 'starred' ? scoped.filter((id) => available.has(id)) : scoped;
      const title = applied?.titleWords && applied.phrase ? matchTitle(applied.phrase) : undefined;
      const phrase = !title && applied?.phrase;
      const page = await issueQueue(
        options.data.subject,
        writers,
        position.cursor,
        filter,
        async (accountId, selection) => {
          options.signal.throwIfAborted();
          if (!available.has(accountId)) return null;
          const result = await loadAuthorUpdates({
            ...options,
            data: {
              ...options.data,
              accountId,
              selection,
              ...(phrase
                ? { search: { phrase, places: places.current } }
                : (title || filter === 'changed') && { search: { titleOnly: true as const } }),
            },
          });
          if (!title || !result || result === 'expired') return result;
          return { ...result, items: result.items.map((item) => ({ ...item, matches: title(item.title) })) };
        },
        options.signal,
      );
      // The opener may have left Unread, Changed or a phrase match. Never insert it in the filtered page.
      const outside =
        opened &&
        scoped.includes(opened.accountId) &&
        (page === 'expired' || !page.rows.some((row) => row.key === opened.key));
      const previous = outside ? await reopen(opened) : undefined;
      return { page, directory, previous, outside };
    },
  );
  const data = query.isError || query.isFetching || query.isPaused ? undefined : query.data;
  const handles = new Map((data?.directory ?? authors).map(({ id, handle }) => [id, '@' + handle]));
  const page = data?.page;
  const result = page === 'expired' ? undefined : page;
  const unavailable = scoped.filter((id) => !handles.has(id) || result?.unavailable.includes(id));
  const authorName = (id: string) => handles.get(id) ?? shortenIdentifier(id, ids);
  const noSources = (!!search || filter === 'changed') && unavailable.length === scoped.length;
  const expired =
    page === 'expired' ||
    (!!result?.next && (result.next === position.cursor || position.trail.prior.includes(result.next)));
  const busy = query.isFetching;

  const writer = applied && scoped.length === 1 ? handles.get(scoped[0]!) : undefined;
  const next = writer && !expired && !unavailable.length && !result?.rows.length ? result?.next : undefined;
  const number = position.trail.page ?? 1;

  function move(next: Queue, exact = false) {
    pauseAt(exact ? next.position : undefined);
    setScan(undefined);
    setOpened(undefined);
    moving.current = true;
    show(next);
  }

  function retryPage() {
    pauseAt(position);
    moving.current = true;
    if (stopped) setScan(undefined);
    else void query.refetch();
  }

  function open(event: MouseEvent<HTMLAnchorElement>, item: QueueRow) {
    const key = router.history.location.state.__TSR_key;
    if (!key || !rememberHistoryReturnFocus(router, 'home-feed', event, owner)) return;
    remember({
      key,
      owner,
      accountId: 'queue',
      sources,
      queue,
      sequence,
      opened: issueRef(item),
      places: places.current,
    });
    event.preventDefault();
    void router.navigate({ href: item.href });
  }

  // A fresh single-writer search includes one bounded continuation. Never spend a further
  // allowance after Stop, Back, a partial page or a change to the writer under the same ID.
  const advance =
    !!next &&
    !!writer &&
    !opened &&
    !stopped &&
    !active &&
    !reviewing &&
    !busy &&
    !query.isPaused &&
    (running ? running.step < scanLimit && writer === running.handle : position !== pausedAt);
  const checking = !!running || advance;
  useVisibleRead(queue, advance ? 200 : null, () => {
    if (!next || !writer || !origin.current(0)) return;
    setScan({ handle: writer, step: (running?.step ?? 0) + 1 });
    show({ ...queue, position: targetPosition(position, next, 'next') });
  });
  useLayoutEffect(() => {
    if (!running || busy || query.isPaused || advance) return;
    pauseAt(position);
    setScan(undefined);
  }, [running, busy, query.isPaused, advance, position]);

  useLayoutEffect(() => {
    const list = root.current;
    if (!list || checking || query.isFetching || query.isPaused) return;
    if (resume) restoreHistoryReturnFocus(router, 'home-feed', list, owner);
    if (!moving.current) return;
    moving.current = false;
    if (document.activeElement !== document.body && !list.contains(document.activeElement)) return;
    const anchor = jump.current;
    jump.current = undefined;
    const target = anchor && list.querySelector<HTMLElement>('[data-history-return-key="' + anchor + '"]');
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'center' });
      return;
    }
    (
      list.querySelector<HTMLElement>('ol a, [role=alert] button, [role=status] button, [role=status][tabindex]') ??
      list
    ).focus({
      preventScroll: true,
    });
    list.scrollIntoView({ block: 'start' });
  }, [
    queue,
    active,
    owner,
    checking,
    stopped,
    query.isFetching,
    query.isPaused,
    query.dataUpdatedAt,
    query.errorUpdatedAt,
    resume,
    router,
  ]);

  const filterRail = useRef<HTMLDivElement>(null);
  // Back and leaving Up next restore the filter as well as the post. Keep focus on that post.
  useLayoutEffect(() => {
    const rail = filterRail.current;
    const applied = rail?.querySelector('[aria-pressed="true"]');
    if (!rail || !applied || rail.scrollWidth <= rail.clientWidth) return;
    const bounds = rail.getBoundingClientRect();
    const item = applied.getBoundingClientRect();
    if (item.left < bounds.left || item.right > bounds.right)
      rail.scrollLeft += item.left - bounds.left - (bounds.width - item.width) / 2;
  }, [filter, active]);

  const filters: Record<QueueFilter, string> = {
    all: m.feeds_queue_all(),
    unread: m.feeds_queue_unread(),
    read: m.feeds_queue_read(),
    changed: m.feeds_changedissue_filter(),
    starred: m.feeds_queue_starred(),
  };
  if (active)
    return (
      <div className="min-w-0 scroll-mt-20" ref={root} tabIndex={-1} data-history-return-heading>
        <Button variant="ghost" className="ui-control max-w-full whitespace-normal" onClick={() => play(-1)}>
          <ArrowLeft aria-hidden className="rtl:rotate-180" /> {m.feeds_queue_return()} · {filters[filter]}
        </Button>
        <div className="flex items-center justify-between gap-2 py-3">
          <h2 className="text-lg font-semibold" aria-live="polite">
            {m.feeds_lettersdesk_title()} · {sequence.index + 1} / {sequence.items.length}
          </h2>
          <Button
            variant="outline"
            className="ui-control"
            onClick={() =>
              play(
                sequence.index,
                sequence.items.filter((ref) => ref.key !== active.key),
              )
            }
          >
            <X aria-hidden /> {m.library_remove()}
          </Button>
        </div>
        {sync}
        {query.isPaused ? (
          <p role="status">{m.feeds_issuefind_offline()}</p>
        ) : busy ? (
          <p role="status">{m.candidate_loading()}</p>
        ) : data?.current ? (
          <QueueRows
            key={JSON.stringify([active.key, query.dataUpdatedAt])}
            search={undefined}
            rememberPlace={rememberPlace}
            retryPage={retryPage}
            filter="all"
            preview
            rows={[data.current]}
            handles={handles}
            open={open}
          />
        ) : (
          <Retry
            retry={retryPage}
            message={query.error instanceof MarksUnavailable ? m.feeds_queue_blocked() : m.feeds_unavailable()}
          />
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 py-3">
          <Button
            variant="outline"
            className="ui-control"
            disabled={sequence.index === 0}
            onClick={() => play(sequence.index - 1)}
          >
            <ChevronLeft className="rtl:rotate-180" aria-hidden /> {m.search_window_previous()}
          </Button>
          <Button
            className="ui-control"
            disabled={sequence.index + 1 >= sequence.items.length}
            onClick={() => play(sequence.index + 1)}
          >
            {m.search_window_next()} <ChevronRight className="rtl:rotate-180" aria-hidden />
          </Button>
        </div>
      </div>
    );

  return (
    <div className="min-w-0 scroll-mt-20" ref={root} tabIndex={-1} data-history-return-heading>
      {allAuthors && (
        <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
          <span className="min-w-0 flex-1 basis-32 wrap-anywhere">{ids.map(authorName).join(' · ')}</span>
          <Button variant="link" className="ui-control" onClick={allAuthors}>
            {m.feeds_issuefind_all()}
          </Button>
        </div>
      )}
      <div ref={filterRail} className="-m-1 overflow-x-auto p-1">
        <ToggleGroup
          aria-label={m.feeds_queue_title()}
          variant="outline"
          spacing={0}
          className={choiceGroupClass + ' max-sm:w-full'}
          value={[filter]}
          onValueChange={([value]) => {
            if (value === 'all' || value === 'read' || value === 'changed' || value === 'unread' || value === 'starred')
              move({ ...queue, filter: value, position: firstPosition() });
          }}
        >
          {Object.entries(filters).map(([value, label]) => (
            <ToggleGroupItem
              key={value}
              value={value}
              className={choiceItemClass + ' shrink-0 max-sm:grow max-sm:px-1!'}
            >
              {label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <IssueFind
        ids={ids}
        authorName={authorName}
        applied={applied}
        submit={(query) => {
          if (
            query.phrase !== applied?.phrase ||
            query.author !== applied.author ||
            query.titleWords !== applied.titleWords
          )
            places.current = [];
          move({
            filter,
            position: firstPosition(),
            search: { query, sources, from: search?.from ?? { position, filter } },
          });
        }}
        leave={() => {
          places.current = [];
          if (search) move(search.from);
        }}
      />
      {(filter === 'changed' || saved) && (
        <p className="mt-2 text-sm text-muted-foreground">{saved ? hints.saved : hints.changed}</p>
      )}
      <div className="my-1 flex min-w-0 flex-wrap items-center gap-x-3">
        {filter !== 'changed' && !saved && (
          <Popover>
            <PopoverTrigger className="ui-control inline-flex items-center gap-1 rounded-sm text-sm text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring">
              {m.library_sort_oldest()} <Info aria-hidden className="size-4" />
            </PopoverTrigger>
            <PopoverContent aria-label={m.library_sort_oldest()} className="max-w-[calc(100vw-2rem)] text-sm">
              {hints.order}
            </PopoverContent>
          </Popover>
        )}
        {sync}
      </div>
      {reader && result && !expired && !scan && !advance && !reviewing && (
        <PullToRefresh root={root} busy={busy} onRefresh={restart} />
      )}
      {data?.outside && !running && (
        <section className="mb-4">
          <h2 className="mb-1 text-sm font-semibold">{m.feeds_lettersdesk_outside()}</h2>
          {data.previous ? (
            <QueueRows
              key={JSON.stringify([data.previous.key, query.dataUpdatedAt])}
              search={undefined}
              rememberPlace={rememberPlace}
              retryPage={retryPage}
              picks={picks}
              filter="all"
              preview
              rows={[data.previous]}
              alongside={expired ? undefined : result?.rows}
              handles={handles}
              open={open}
            />
          ) : (
            <Retry retry={retryPage} />
          )}
        </section>
      )}
      {checking ? (
        <div className="flex flex-wrap items-center gap-3 py-2">
          <span role="status">
            {running
              ? m.feeds_sparseissue_progress({ page: number, step: running.step, limit: scanLimit })
              : m.discovery_loading()}
          </span>
          <Button
            variant="outline"
            className="ui-control"
            onClick={() => {
              pauseAt(position);
              if (running) setScan('stopped');
            }}
          >
            {m.feeds_sparseissue_stop()}
          </Button>
        </div>
      ) : stopped ? (
        <p role="status" className="py-2">
          {m.feeds_sparseissue_stopped({ page: number })}{' '}
          <Button variant="outline" className="ui-control" onClick={retryPage}>
            {m.library_follow_retry()}
          </Button>
        </p>
      ) : query.isPaused ? (
        <p role="status">{m.feeds_issuefind_offline()}</p>
      ) : query.isFetching ? (
        <p role="status">{m.candidate_loading()}</p>
      ) : query.isError ? (
        <Retry
          message={[
            m.library_window_number({ page: number }),
            query.error instanceof MarksUnavailable ? m.feeds_queue_blocked() : m.feeds_unavailable(),
          ].join(' · ')}
          retry={retryPage}
        />
      ) : expired ? (
        <div role="alert">
          {m.home_feed_cursor()}{' '}
          <Button variant="outline" className="ui-control" onClick={restart}>
            {m.home_feed_restart()}
          </Button>
        </div>
      ) : (
        result && (
          <>
            {unavailable.length > 0 && (
              <p role="status" className="mb-2 text-sm wrap-anywhere">
                {m.feeds_partial()} {unavailable.map(authorName).join(' · ')}
                {(filter === 'starred' || noSources) && (
                  <Button
                    variant="link"
                    data-history-return-heading
                    className="ui-control"
                    onClick={filter === 'starred' || applied?.author ? retryPage : restart}
                  >
                    {m.library_follow_retry()}
                  </Button>
                )}
              </p>
            )}
            {next && writer ? (
              <div role="status" className="flex flex-wrap items-center gap-3 py-2">
                <p className="min-w-0 flex-1 basis-64">
                  {m.feeds_sparseissue_range({
                    page: number,
                    limit: scanLimit,
                    posts: scanLimit * (filter === 'starred' ? 5 : 15),
                  })}
                </p>
                <Button
                  className="ui-control"
                  data-history-return-heading
                  onClick={() => {
                    moving.current = true;
                    setOpened(undefined);
                    setScan({ step: 1, handle: writer });
                    show({ ...queue, position: targetPosition(position, next, 'next') });
                  }}
                >
                  {m.feeds_sparseissue_continue()}
                </Button>
              </div>
            ) : (
              !result.rows.length &&
              !noSources && (
                <p role="status" className="py-3" tabIndex={-1} data-history-return-heading>
                  {result.next
                    ? m.feeds_queue_continue()
                    : filter === 'changed'
                      ? m.feeds_changedissue_empty()
                      : search
                        ? m.feeds_queue_no_match()
                        : filter === 'all' || position.cursor || unavailable.length
                          ? m.feeds_queue_end()
                          : filter === 'starred'
                            ? m.feeds_queue_no_stars()
                            : filter === 'read'
                              ? m.feeds_queue_no_read()
                              : m.feeds_queue_no_unread()}
                </p>
              )
            )}
            {result.rows.length > 0 && (
              <QueueRows
                key={JSON.stringify([filter, position.cursor, applied, query.dataUpdatedAt])}
                search={applied}
                rememberPlace={rememberPlace}
                retryPage={retryPage}
                filter={filter}
                onReview={onReview}
                rows={result.rows}
                alongside={data?.previous ? [data.previous] : undefined}
                picks={picks}
                opened={opened?.key}
                handles={handles}
                open={open}
              />
            )}
            <VisitedPageNavigation
              current={position.cursor}
              trail={position.trail}
              offered={result.next}
              busy={busy}
              section={m.feeds_queue_title()}
              onSelect={(cursor, direction) =>
                move({ ...queue, position: targetPosition(position, cursor, direction) }, true)
              }
            />
          </>
        )
      )}
      {!!sequence.items.length && (
        <div className="sticky bottom-[var(--bottom-nav-height,0px)] z-10 flex flex-wrap items-center gap-2 border-t bg-background py-2">
          <Button className="ui-control" disabled={!!scan || advance} onClick={() => play(sequence.index)}>
            <ListOrdered aria-hidden /> {m.feeds_lettersdesk_title()} ({sequence.items.length}/{pickLimit})
          </Button>
          <span role="status" className="min-w-0 flex-1 basis-40 text-sm text-muted-foreground">
            {m.feeds_lettersdesk_session()}
          </span>
        </div>
      )}
    </div>
  );
}
