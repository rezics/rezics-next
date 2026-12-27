import { choiceGroupClass, choiceItemClass } from '@rezics/ui/choice-controls';
import { Button } from '@rezics/ui/shadcn/button';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
import { useRouter } from '@tanstack/react-router';
import { Check, RefreshCw, Undo2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { useReaderCurrentOrigin } from '../session/reader';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { MarksUnavailable, setIssueRead } from './issue-marks';
import { issueQueue } from './issue-queue';
import { firstPosition, targetPosition, type Position } from './reading';
import { operations, Retry, useUpdateRead } from './update-read';

type Queue = { position: Position; marked: boolean };
export type QueueVisit = { key: string; owner: string; accountId: 'queue'; sources: string; queue: Queue };
type Props = {
  ids: string[];
  authors: { id: string; handle: string }[];
  owner: string;
  resume: QueueVisit | undefined;
  remember: (visit: QueueVisit) => void;
  initialMarked: boolean;
  refresh: (marked: boolean) => void;
};

export function ReadingQueue({ ids, authors, owner, resume, remember, initialMarked, refresh }: Props) {
  const router = useRouter();
  const origin = useReaderCurrentOrigin('issue-queue', operations);
  const locale = getLocale();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  const handles = new Map(authors.map(({ id, handle }) => [id, '@' + handle]));
  const active = ids.filter((id) => handles.has(id));
  const sources = JSON.stringify([ids, active]);
  const [queue, show] = useState<Queue>(() =>
    resume?.sources === sources ? resume.queue : { position: firstPosition(), marked: initialMarked },
  );
  const { position, marked } = queue;
  const root = useRef<HTMLDivElement>(null);
  const moving = useRef(false);
  const [changes, setChanges] = useState<Record<string, boolean>>({});
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState<string>();
  const query = useUpdateRead(['queue', active, position.cursor, marked], true, async (options) => {
    const { loadAuthorUpdates } = await import('./actions');
    return issueQueue(options.data.subject, active, position.cursor, marked, (accountId, cursor) => {
      options.signal.throwIfAborted();
      return loadAuthorUpdates({
        ...options,
        data: { ...options.data, accountId, selection: { order: 'oldest', cursor } },
      });
    });
  });
  const page = query.isError || query.isFetching ? undefined : query.data;
  const result = page === 'expired' ? undefined : page;
  const unavailable = ids.filter((id) => !handles.has(id) || result?.unavailable.includes(id));
  const expired =
    page === 'expired' ||
    (!!result?.next && (result.next === position.cursor || position.trail.prior.includes(result.next)));
  const busy = pending || query.isFetching;

  function move(next: Queue) {
    setChanges({});
    setFailed(undefined);
    moving.current = true;
    show(next);
  }

  async function change(key: string, read: boolean) {
    if (busy || !origin.current(0)) return;
    setPending(true);
    const saved = await setIssueRead(key, read, () => origin.current(0));
    if (!origin.current(0)) return;
    setPending(false);
    setFailed(saved ? undefined : key);
    if (saved) setChanges((previous) => ({ ...previous, [key]: read }));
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
    (list.querySelector<HTMLElement>('ol a, [role=alert] button') ?? list).focus({ preventScroll: true });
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
          value={[marked ? 'read' : 'unread']}
          onValueChange={([value]) => {
            if (value && !busy) move({ marked: value === 'read', position: firstPosition() });
          }}
        >
          <ToggleGroupItem value="unread" className={choiceItemClass} aria-disabled={busy}>
            {m.feeds_queue_unread()}
          </ToggleGroupItem>
          <ToggleGroupItem value="read" className={choiceItemClass} aria-disabled={busy}>
            {m.feeds_queue_read()}
          </ToggleGroupItem>
        </ToggleGroup>
        <Button
          className="ui-touch-target ms-auto"
          variant="ghost"
          size="icon"
          aria-label={m.library_progress_index_refresh()}
          disabled={busy}
          onClick={() => refresh(marked)}
        >
          <RefreshCw aria-hidden />
        </Button>
      </div>
      <p className="my-2 text-sm text-muted-foreground">{m.feeds_queue_device()}</p>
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
          <Button variant="outline" className="ui-control" onClick={() => refresh(marked)}>
            {m.home_feed_restart()}
          </Button>
        </div>
      ) : (
        result && (
          <>
            {unavailable.length > 0 && (
              <p role="status" className="mb-2 text-sm wrap-anywhere">
                {m.feeds_partial()} {unavailable.map((id) => handles.get(id) ?? id).join(' · ')}
              </p>
            )}
            {!result.rows.length && (
              <p role="status" className="py-3">
                {result.next
                  ? m.feeds_queue_continue()
                  : position.cursor || unavailable.length
                    ? m.feeds_queue_end()
                    : marked
                      ? m.feeds_queue_no_read()
                      : m.feeds_queue_no_unread()}
              </p>
            )}
            <ol className="divide-y border-y">
              {result.rows.map((item) => {
                const read = changes[item.key] ?? marked;
                const action = read ? m.feeds_queue_mark_unread() : m.feeds_queue_mark_read();
                return (
                  <li key={item.key} className="grid min-w-0 gap-1 py-2 wrap-anywhere">
                    <div className="flex min-w-0 items-center justify-between gap-2">
                      <h2 className="min-w-0 text-base font-semibold leading-snug">
                        <a
                          className="group grid min-h-11 w-fit scroll-m-20 gap-1"
                          href={item.href}
                          data-history-return-key={item.key}
                          onClick={(event) => open(event, item.href)}
                        >
                          <bdi className="group-hover:underline">{item.title}</bdi>
                          <span className="text-sm font-normal text-muted-foreground">
                            <bdi>{handles.get(item.accountId)}</bdi> ·{' '}
                            <time dateTime={item.at}>{date.format(new Date(item.at))}</time>
                          </span>
                        </a>
                      </h2>
                      <Button
                        variant="outline"
                        size="sm"
                        className="ui-control max-w-[45%] whitespace-normal"
                        disabled={pending}
                        focusableWhenDisabled
                        aria-label={action + ' · ' + item.title + ' · ' + handles.get(item.accountId)}
                        onClick={() => void change(item.key, !read)}
                      >
                        {read ? <Undo2 aria-hidden /> : <Check aria-hidden />}
                        {action}
                      </Button>
                    </div>
                    {failed === item.key && (
                      <p role="alert" className="text-sm">
                        {m.feeds_queue_save_error()}
                      </p>
                    )}
                  </li>
                );
              })}
            </ol>
            <VisitedPageNavigation
              current={position.cursor}
              trail={position.trail}
              offered={result.next}
              busy={busy}
              section={m.feeds_queue_title()}
              onSelect={(cursor, direction) => move({ marked, position: targetPosition(position, cursor, direction) })}
            />
          </>
        )
      )}
    </div>
  );
}
