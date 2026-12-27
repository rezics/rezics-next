import { choiceGroupClass, choiceItemClass } from '@rezics/ui/choice-controls';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
import { useRouter } from '@tanstack/react-router';
import { ArrowLeft, RefreshCw, Search } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { MarksUnavailable } from './issue-marks';
import { QueueRows } from './queue-rows';
import { issueQueue, type QueueFilter } from './issue-queue';
import { firstPosition, targetPosition, type Position } from './reading';
import { Retry, useUpdateRead } from './update-read';

type Place = { position: Position; filter: QueueFilter };
type Queue = Place & { search?: { phrase: string; from: Place } };
export type QueueStart = { filter: QueueFilter; phrase?: string };
export type QueueVisit = { key: string; owner: string; accountId: 'queue'; sources: string; queue: Queue };
type Props = {
  ids: string[];
  owner: string;
  resume: QueueVisit | undefined;
  remember: (visit: QueueVisit) => void;
  initial: QueueStart;
  refresh: (start: QueueStart) => void;
};

export function ReadingQueue({ ids, owner, resume, remember, initial, refresh }: Props) {
  const router = useRouter();
  // An unavailable writer remains a subscription. Recover the same query and recheck admission on Back.
  const sources = JSON.stringify(ids);
  const [queue, show] = useState<Queue>(() => {
    if (resume?.sources === sources) return resume.queue;
    const from = { position: firstPosition(), filter: initial.filter };
    return initial.phrase ? { ...from, search: { phrase: initial.phrase, from } } : from;
  });
  const { position, filter, search } = queue;
  const [draft, edit] = useState(search?.phrase ?? '');
  const restart = () => refresh(search ? { filter, phrase: search.phrase } : { filter });
  const root = useRef<HTMLDivElement>(null);
  const moving = useRef(false);
  const query = useUpdateRead(['queue', sources, position.cursor, filter, search?.phrase], true, async (options) => {
    const { loadAuthorUpdates, updateAuthors } = await import('./actions');
    const directory = await updateAuthors({ ...options, data: { ...options.data, lookup: { ids } } });
    const available = new Set(directory.map((author) => author.id));
    // Native cursors keep a slot per subscription even if its author disappears.
    // Starred uses a single sequence across the currently available writers.
    const writers = filter === 'starred' ? ids.filter((id) => available.has(id)) : ids;
    const page = await issueQueue(
      options.data.subject,
      writers,
      position.cursor,
      filter,
      async (accountId, selection) => {
        options.signal.throwIfAborted();
        if (!available.has(accountId)) return null;
        return loadAuthorUpdates({
          ...options,
          data: { ...options.data, accountId, selection, ...(search && { phrase: search.phrase }) },
        });
      },
    );
    return { page, directory };
  });
  const data = query.isError || query.isFetching ? undefined : query.data;
  const handles = new Map(data?.directory.map(({ id, handle }) => [id, '@' + handle]));
  const page = data?.page;
  const result = page === 'expired' ? undefined : page;
  const unavailable = ids.filter((id) => !handles.has(id) || result?.unavailable.includes(id));
  const expired =
    page === 'expired' ||
    (!!result?.next && (result.next === position.cursor || position.trail.prior.includes(result.next)));
  const busy = query.isFetching;

  function move(next: Queue) {
    moving.current = true;
    show(next);
  }

  function open(event: MouseEvent<HTMLAnchorElement>, href: string) {
    const key = router.history.location.state.__TSR_key;
    if (!key || !rememberHistoryReturnFocus(router, 'home-feed', event, owner)) return;
    remember({ key, owner, accountId: 'queue', sources, queue });
    event.preventDefault();
    void router.navigate({ href });
  }

  useLayoutEffect(() => {
    const list = root.current;
    if (!list || query.isFetching) return;
    if (resume) restoreHistoryReturnFocus(router, 'home-feed', list, owner);
    if (!moving.current) return;
    moving.current = false;
    if (document.activeElement !== document.body && !list.contains(document.activeElement)) return;
    (list.querySelector<HTMLElement>('ol a, [role=alert] button, [role=status][tabindex]') ?? list).focus({
      preventScroll: true,
    });
    list.scrollIntoView({ block: 'start' });
  }, [queue, owner, query.isFetching, resume, router]);

  return (
    <div className="min-w-0 scroll-mt-20" ref={root} tabIndex={-1} data-history-return-heading>
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          aria-label={m.feeds_queue_title()}
          variant="outline"
          spacing={0}
          className={choiceGroupClass}
          value={[filter]}
          onValueChange={([value]) => {
            if (value === 'all' || value === 'read' || value === 'unread' || value === 'starred')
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
          <ToggleGroupItem value="starred" className={choiceItemClass}>
            {m.feeds_queue_starred()}
          </ToggleGroupItem>
        </ToggleGroup>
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
      <form
        role="search"
        aria-label={m.feeds_queue_title()}
        className="mt-2 flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const phrase = draft.trim().replace(/\s+/gu, ' ');
          if (!phrase) return;
          edit(phrase);
          move({ filter, position: firstPosition(), search: { phrase, from: search?.from ?? { position, filter } } });
        }}
      >
        <Input
          type="search"
          aria-label={m.feeds_queue_find()}
          placeholder={m.feeds_queue_find()}
          autoComplete="off"
          className="min-w-0 flex-1"
          maxLength={96}
          value={draft}
          onChange={(event) => edit(event.target.value)}
        />
        <Button type="submit" variant="outline" className="ui-control" disabled={!draft.trim()}>
          <Search aria-hidden />
          {m.search_submit()}
        </Button>
      </form>
      {search && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <Button
            className="ui-control"
            size="sm"
            variant="ghost"
            onClick={() => {
              edit('');
              move(search.from);
            }}
          >
            <ArrowLeft aria-hidden />
            {m.feeds_queue_return()}
          </Button>
          <span className="min-w-0 flex-1 basis-40 wrap-anywhere">
            {m.feeds_queue_scope({ phrase: search.phrase })}
          </span>
        </div>
      )}
      <p className="my-2 text-sm text-muted-foreground">
        {filter === 'starred' ? m.feeds_queue_star_device() : m.feeds_queue_device()}
      </p>
      {query.isFetching ? (
        <p role="status">{m.candidate_loading()}</p>
      ) : query.isError ? (
        <Retry
          message={query.error instanceof MarksUnavailable ? m.feeds_queue_blocked() : m.feeds_unavailable()}
          retry={() => void query.refetch()}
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
                {m.feeds_partial()} {unavailable.map((id) => handles.get(id) ?? id).join(' · ')}
                {filter === 'starred' && (
                  <Button variant="link" className="ui-control" onClick={() => void query.refetch()}>
                    {m.library_follow_retry()}
                  </Button>
                )}
              </p>
            )}
            {!result.rows.length && (
              <p role="status" className="py-3" tabIndex={-1}>
                {result.next
                  ? m.feeds_queue_continue()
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
            )}
            {result.rows.length > 0 && (
              <QueueRows
                key={JSON.stringify([filter, position.cursor, search?.phrase, query.dataUpdatedAt])}
                searching={!!search}
                review={filter === 'unread'}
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
