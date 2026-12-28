import { choiceGroupClass, choiceItemClass } from '@rezics/ui/choice-controls';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
import { useRouter } from '@tanstack/react-router';
import { RefreshCw } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { IssueFind, matchTitle, type IssueQuery } from './issue-find';
import { placeLimit, type PassagePlace } from './issue-passage';
import { MarksUnavailable } from './issue-marks';
import { QueueRows } from './queue-rows';
import { issueQueue, type QueueFilter } from './issue-queue';
import { firstPosition, targetPosition, type Position } from './reading';
import { Retry, useUpdateRead } from './update-read';

const scanLimit = 3;
type Scan = { step: number; handle: string } | 'stopped';
type Place = { position: Position; filter: QueueFilter };
type Search = { query: IssueQuery; from: Place; sources: string };
export type QueueStart = { filter: QueueFilter; search?: Search };
type Queue = QueueStart & { position: Position };
export type QueueVisit = {
  key: string;
  owner: string;
  accountId: 'queue';
  sources: string;
  queue: Queue;
  places: PassagePlace[];
};
type Props = {
  ids: string[];
  authors: { id: string; handle: string }[];
  owner: string;
  resume: QueueVisit | undefined;
  remember: (visit: QueueVisit) => void;
  initial: QueueStart;
  refresh: (start: QueueStart) => void;
};

export function ReadingQueue({ ids, authors, owner, resume, remember, initial, refresh }: Props) {
  const router = useRouter();
  // An unavailable writer remains a subscription. Recover the same query and recheck admission on Back.
  const sources = JSON.stringify(ids);
  const [queue, show] = useState<Queue>(() => {
    if (resume?.sources === sources) return resume.queue;
    return initial.search?.sources === sources
      ? { ...initial, position: firstPosition() }
      : { filter: initial.filter, position: firstPosition() };
  });
  const places = useRef<PassagePlace[]>(resume?.sources === sources ? resume.places : []);
  function rememberPlace(place: PassagePlace) {
    places.current = [place, ...places.current.filter((p) => p.threadId !== place.threadId)].slice(0, placeLimit);
  }
  const { position, filter, search } = queue;
  const applied = search?.query;
  const scoped = applied?.author ? ids.filter((id) => id === applied.author) : ids;
  const restart = () => refresh(search ? { filter, search } : { filter });
  const root = useRef<HTMLDivElement>(null);
  const moving = useRef(false);
  const [scan, setScan] = useState<Scan>();
  const stopped = scan === 'stopped';
  const running = stopped ? undefined : scan;
  const stopButton = useRef<HTMLButtonElement>(null);
  // Leave the in-flight query on Stop so its signal is aborted. Keep the
  // interrupted position as the target for an explicit single-page retry.
  const query = useUpdateRead(
    ['queue', sources, position.cursor, filter, applied, stopped],
    !stopped,
    async (options) => {
      const { loadAuthorUpdates, updateAuthors } = await import('./actions');
      options.signal.throwIfAborted();
      const directory = await updateAuthors({ ...options, data: { ...options.data, lookup: { ids } } });
      const available = new Set(directory.map((author) => author.id));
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
      );
      return { page, directory };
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

  function move(next: Queue) {
    setScan(undefined);
    moving.current = true;
    show(next);
  }

  function retryPage() {
    moving.current = true;
    if (stopped) setScan(undefined);
    else void query.refetch();
  }

  function open(event: MouseEvent<HTMLAnchorElement>, href: string) {
    const key = router.history.location.state.__TSR_key;
    if (!key || !rememberHistoryReturnFocus(router, 'home-feed', event, owner)) return;
    remember({ key, owner, accountId: 'queue', sources, queue, places: places.current });
    event.preventDefault();
    void router.navigate({ href });
  }

  // Reuse the normal page read and its admission checks at each step.
  // Only a settled, fully available empty page can spend another step.
  useLayoutEffect(() => {
    if (!running) return;
    if (document.hidden || query.isPaused) {
      setScan('stopped');
      return;
    }
    if (busy) {
      const interrupt = () => setScan('stopped');
      document.addEventListener('visibilitychange', interrupt);
      window.addEventListener('offline', interrupt);
      if (running.step === 1) stopButton.current?.focus({ preventScroll: true });
      return () => {
        document.removeEventListener('visibilitychange', interrupt);
        window.removeEventListener('offline', interrupt);
      };
    }
    if (next && writer === running.handle && running.step < scanLimit) {
      setScan({ ...running, step: running.step + 1 });
      show({ ...queue, position: targetPosition(queue.position, next, 'next') });
    } else setScan(undefined);
  }, [running, busy, query.isPaused, next, writer, queue]);

  useLayoutEffect(() => {
    const list = root.current;
    if (!list || running || query.isFetching || query.isPaused) return;
    if (resume) restoreHistoryReturnFocus(router, 'home-feed', list, owner);
    if (!moving.current) return;
    moving.current = false;
    if (document.activeElement !== document.body && !list.contains(document.activeElement)) return;
    (
      list.querySelector<HTMLElement>('ol a, [role=alert] button, [role=status] button, [role=status][tabindex]') ??
      list
    ).focus({
      preventScroll: true,
    });
    list.scrollIntoView({ block: 'start' });
  }, [
    queue,
    owner,
    running,
    stopped,
    query.isFetching,
    query.isPaused,
    query.dataUpdatedAt,
    query.errorUpdatedAt,
    resume,
    router,
  ]);

  return (
    <div className="min-w-0 scroll-mt-20" ref={root} tabIndex={-1} data-history-return-heading>
      <ToggleGroup
        aria-label={m.feeds_queue_title()}
        variant="outline"
        spacing={0}
        className={choiceGroupClass}
        value={[filter]}
        onValueChange={([value]) => {
          if (value === 'all' || value === 'read' || value === 'changed' || value === 'unread' || value === 'starred')
            move({ ...queue, filter: value, position: firstPosition() });
        }}
      >
        <ToggleGroupItem value="all" className={choiceItemClass}>
          {m.feeds_queue_all()}
        </ToggleGroupItem>
        <ToggleGroupItem value="unread" className={choiceItemClass}>
          {m.feeds_queue_unread()}
        </ToggleGroupItem>
        <ToggleGroupItem value="read" className={choiceItemClass}>
          {m.feeds_queue_read()}
        </ToggleGroupItem>
        <ToggleGroupItem value="changed" className={choiceItemClass}>
          {m.feeds_changedissue_filter()}
        </ToggleGroupItem>
        <ToggleGroupItem value="starred" className={choiceItemClass}>
          {m.feeds_queue_starred()}
        </ToggleGroupItem>
      </ToggleGroup>
      <IssueFind
        ids={ids}
        authorName={authorName}
        applied={applied}
        reviewing={filter === 'changed'}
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
      <div className="my-2 flex items-center gap-2">
        <p className="text-sm text-muted-foreground">
          {filter === 'changed'
            ? m.feeds_changedissue_scope()
            : filter === 'starred'
              ? m.feeds_queue_star_device()
              : m.feeds_queue_device()}
        </p>
        <Button
          className="ui-touch-target ms-auto"
          variant="ghost"
          size="icon"
          aria-label={m.library_progress_index_refresh()}
          disabled={busy}
          onClick={restart}
        >
          <RefreshCw aria-hidden />
        </Button>
      </div>
      {running ? (
        <div className="flex flex-wrap items-center gap-3 py-2">
          <span role="status">
            {m.feeds_sparseissue_progress({ page: number, step: running.step, limit: scanLimit })}
          </span>
          <Button ref={stopButton} variant="outline" className="ui-control" onClick={() => setScan('stopped')}>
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
                    setScan({ step: 1, handle: writer });
                    show({ ...queue, position: targetPosition(position, next, 'next') });
                  }}
                >
                  {m.feeds_sparseissue_continue()}
                </Button>
              </div>
            ) : (
              !result.rows.length &&
              (!noSources || result.next) && (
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
                rows={result.rows}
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
                move({ ...queue, position: targetPosition(position, cursor, direction) })
              }
            />
          </>
        )
      )}
    </div>
  );
}
