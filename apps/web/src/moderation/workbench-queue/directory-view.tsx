import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { QueryClientContext } from '@tanstack/react-query';
import { useContext, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { LibraryBig } from 'lucide-react';
import { CommunityAvatar } from '../../community/community-presentation-parts';
import { ResourceIdentifier } from '../../resource-identifier';
import { m } from '../../paraglide/messages.js';
import { localizeHref } from '../../paraglide/runtime.js';
import { queueLabel } from './navigation';
import { directoryList, continueDirectory, replaceDirectory, rows, keyOf, type ReadMore } from './directory-list';
import { moderationDirectoryPage, type ModerationDirectoryPage } from './directory';
import { rememberQueue, returningQueue } from './directory-visit';
import { workbenchDirectorySearch, workbenchQueueHref, workbenchSearch, type WorkbenchSearch } from './scope';

const control = 'ui-control text-start';

type Props = {
  page?: ModerationDirectoryPage | undefined;
  search: WorkbenchSearch;
  onSearch: (search: WorkbenchSearch) => void;
  onRetry?: (event?: MouseEvent<HTMLButtonElement>) => void;
  isCurrent?: () => boolean;
  readMore?: ReadMore;
};
export function ModerationDirectory(props: Props) {
  const initial = moderationDirectoryPage(props.page);
  // A new observation, including a retry, starts a new list.
  return (
    <DirectoryVisit key={initial.state === 'ready' ? initial.source : initial.state} {...props} initial={initial} />
  );
}

function DirectoryVisit({
  initial,
  page,
  search,
  onSearch,
  onRetry,
  isCurrent,
  readMore,
}: Props & { initial: ModerationDirectoryPage }) {
  const client = useContext(QueryClientContext);
  const frame = useRef<HTMLElement>(null);
  const [filter, setFilter] = useState('');
  const [list, setList] = useState(() => directoryList(initial, search.directoryCursor));
  const [returned, setReturned] = useState<string>();
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const current = useRef(page);
  const focus = useRef<{ control: HTMLElement; before: Set<string> } | null>(null);
  const visitCurrent = () => current.current === page && isCurrent?.() !== false;
  const latest = useRef(list);
  latest.current = list;
  const live = () => visitCurrent() && latest.current === list && !list.failure && Date.now() < list.until;
  const [elapsed, setElapsed] = useState(false);
  useLayoutEffect(() => {
    current.current = page;
    return () => {
      current.current = undefined;
      request.current?.abort();
      request.current = null;
    };
  }, [page]);
  useEffect(() => {
    if (!Number.isFinite(list.until)) return;
    const timer = setTimeout(
      () => {
        request.current?.abort();
        setElapsed(true);
      },
      Math.max(0, list.until - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [list.until]);
  const failure = elapsed || Date.now() >= list.until ? 'stale' : list.failure;
  const entries = rows(list.windows);
  const peers = [...entries.values()].flatMap(({ entry }) =>
    entry.scope.kind === 'publication' ? [entry.scope.id] : [],
  );
  const labels = new Map<string, number>();
  for (const { entry } of entries.values()) labels.set(entry.label, (labels.get(entry.label) ?? 0) + 1);
  const query = filter.trim().toLocaleLowerCase();
  const matches = [...entries.values()].filter(
    ({ entry }) =>
      !query ||
      [entry.label, entry.parent?.label, entry.scope.kind === 'publication' ? entry.scope.id : null].some((value) =>
        value?.toLocaleLowerCase().includes(query),
      ),
  );
  const auto = useRef(false);
  const restarted = useRef<string | undefined>(undefined);
  const retryHead =
    !!readMore && !!restarted.current && !list.cursor && (failure === 'unavailable' || failure === 'preparing');
  const restarting = !!readMore && !!list.rejectedCursor && !restarted.current && !elapsed && Date.now() < list.until;
  useVisibleRead(list, restarting && !busy ? 0 : null, () => void recover());
  async function recover(control?: HTMLElement) {
    const rejected = control ? restarted.current : list.rejectedCursor;
    if (
      !rejected ||
      !(control ? retryHead : restarting && !restarted.current) ||
      !readMore ||
      latest.current !== list ||
      request.current ||
      !visitCurrent() ||
      Date.now() >= list.until
    )
      return;
    restarted.current = rejected;
    if (control) focus.current = { control, before: new Set() };
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    try {
      const head = moderationDirectoryPage(await readMore(undefined, controller.signal).catch(() => undefined));
      if (controller.signal.aborted || !visitCurrent() || latest.current !== list || Date.now() >= list.until) return;
      const source = initial.state === 'ready' && !search.directoryCursor ? initial.source : undefined;
      auto.current = false;
      setList(replaceDirectory(head, rejected, source, list.until));
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }
  async function more(control?: HTMLElement) {
    if (latest.current !== list || !visitCurrent() || !list.cursor || request.current || Date.now() >= list.until)
      return;
    if (!readMore) return onSearch(workbenchSearch({ ...search, directoryCursor: list.cursor }));
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    if (control) focus.current = { control, before: new Set(entries.keys()) };
    try {
      const result = await continueDirectory(list, readMore, controller.signal, visitCurrent);
      if (result && !controller.signal.aborted && visitCurrent()) setList(result);
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }
  const sparse = !!readMore && !failure && !entries.size && !!list.cursor && !auto.current;
  useVisibleRead(list, sparse && !busy ? 0 : null, () => {
    if (live()) {
      auto.current = true;
      void more();
    }
  });
  useLayoutEffect(() => {
    if (!frame.current || busy || restarting || sparse || initial.state === 'preparing') return;
    const links = [...frame.current.querySelectorAll<HTMLAnchorElement>('a[data-moderation-scope]')];
    const pending = focus.current;
    focus.current = null;
    const back = client ? returningQueue(client, search) : undefined;
    if (back?.place) setReturned(back.place);
    if (pending && document.activeElement !== pending.control && document.activeElement !== document.body) return;
    const target = back
      ? links.find(
          (link) =>
            link.dataset.scope === (back.place ? 'publication:' + back.place : 'catalogue') &&
            link.dataset.queue === back.queue,
        )
      : pending
        ? links.find((link) => !pending.before.has(link.dataset.scope!))
        : null;
    if (target || pending || back) {
      const anchor =
        target ??
        frame.current.querySelector<HTMLElement>('[data-workbench-retry],[data-directory-more]') ??
        frame.current.querySelector('h2');
      anchor?.focus({ preventScroll: true });
      anchor?.scrollIntoView?.({ block: 'center' });
    }
  }, [list, busy, restarting, sparse]);
  function restart(event: MouseEvent<HTMLButtonElement>) {
    if (latest.current !== list || !visitCurrent()) return;
    if (!search.directoryCursor && onRetry) onRetry(event);
    else onSearch(workbenchDirectorySearch(search, true));
  }
  const heading = (
    <h2 tabIndex={-1} className="text-lg font-semibold">
      {m.moderation_directory_heading()}
    </h2>
  );
  if (restarting || (busy && list.rejectedCursor))
    return (
      <section ref={frame} aria-label={m.moderation_directory_heading()} className="min-w-0 space-y-4">
        {heading}
        <p role="status">{m.moderation_directory_preparing()}</p>
      </section>
    );
  if (failure) {
    const message =
      failure === 'repeated'
        ? m.moderation_directory_unavailable()
        : failure === 'preparing'
          ? m.moderation_directory_preparing()
          : failure === 'denied'
            ? m.moderation_workbench_denied()
            : failure === 'stale'
              ? m.moderation_directory_expired()
              : list.cursor || (search.directoryCursor && !retryHead)
                ? m.moderation_directory_continuation_failed()
                : m.moderation_directory_unavailable();
    return (
      <section ref={frame} aria-label={m.moderation_directory_heading()} className="min-w-0 space-y-4">
        {heading}
        <p role={failure === 'unavailable' ? 'alert' : 'status'}>{message}</p>
        <div className="flex flex-wrap gap-2">
          {(onRetry || list.cursor || retryHead) && (failure === 'unavailable' || failure === 'preparing') ? (
            <Button
              data-workbench-retry
              className={control}
              disabled={busy}
              onClick={(event) => {
                if (latest.current !== list || !visitCurrent()) return;
                if (retryHead) void recover(event.currentTarget);
                else if (list.cursor) void more(event.currentTarget);
                else onRetry?.(event);
              }}
            >
              {m.moderation_queue_retry()}
            </Button>
          ) : null}
          {!retryHead && failure !== 'denied' && (failure === 'stale' || list.cursor || search.directoryCursor) ? (
            <Button variant="outline" className={control} onClick={restart}>
              {failure === 'stale' ? m.moderation_directory_restart() : m.moderation_directory_start()}
            </Button>
          ) : null}
        </div>
      </section>
    );
  }
  const searching = busy || sparse;
  return (
    <section ref={frame} aria-label={m.moderation_directory_heading()} className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {heading}
        {entries.size > 5 || filter ? (
          <Input
            type="search"
            autoComplete="off"
            className="w-full sm:max-w-xs"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            aria-label={m.moderation_directory_filter()}
            placeholder={m.moderation_directory_filter()}
          />
        ) : null}
      </div>
      {!matches.length && !searching ? (
        <p role="status">
          {query
            ? m.search_no_results()
            : list.cursor
              ? m.moderation_directory_empty_next()
              : m.moderation_directory_empty()}
        </p>
      ) : null}
      <ul className="min-w-0 divide-y divide-border">
        {matches.map(({ entry, cursor }) => {
          const scope = entry.scope;
          const key = keyOf(entry);
          const allowed = entry.viewer.open === 'permitted';
          const duplicate =
            allowed && scope.kind === 'publication' && (scope.id === returned || (labels.get(entry.label) ?? 0) > 1);
          return (
            <li
              key={key}
              className="grid min-w-0 gap-2 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,auto)] md:items-center md:gap-5"
            >
              <div className="flex min-w-0 items-center gap-3">
                {scope.kind === 'publication' ? (
                  <CommunityAvatar compact name={entry.label} avatar={null} realmId={entry.parent?.id ?? null} />
                ) : (
                  <LibraryBig aria-hidden className="size-10 shrink-0 p-2 sm:size-12" />
                )}
                <div className="min-w-0">
                  <h3 className="break-words font-semibold">
                    {allowed ? (
                      <a
                        className="hover:underline underline-offset-4"
                        aria-label={m.moderation_directory_open_scope({ label: entry.label })}
                        href={localizeHref(
                          scope.kind === 'publication'
                            ? entry.parent
                              ? `/realms/${encodeURIComponent(entry.parent.id)}`
                              : '/discussions'
                            : '/moderation/catalogue',
                        )}
                        onClick={(event) => {
                          if (!live()) event.preventDefault();
                        }}
                      >
                        {entry.label}
                      </a>
                    ) : (
                      entry.label
                    )}
                  </h3>
                  {entry.parent && entry.parent.label !== entry.label ? (
                    <p className="text-sm text-muted-foreground">{entry.parent.label}</p>
                  ) : null}
                  {duplicate && scope.kind === 'publication' ? (
                    <ResourceIdentifier value={scope.id} peers={peers} />
                  ) : null}
                </div>
              </div>
              {allowed ? (
                <div className="flex min-w-0 flex-wrap gap-1 md:max-w-xs md:justify-end">
                  {entry.queues.map((queue) => {
                    const next = workbenchSearch({
                      queue,
                      order: 'newest',
                      directory: true,
                      directoryCursor: cursor,
                      directoryRealm: search.realm,
                      ...(scope.kind === 'publication'
                        ? { place: scope.id, ...(entry.parent ? { realm: entry.parent.id } : {}) }
                        : { scope: 'catalogue' }),
                    });
                    const name = entry.label + ': ' + queueLabel(queue);
                    return (
                      <a
                        key={queue}
                        data-moderation-scope
                        data-scope={key}
                        data-queue={queue}
                        aria-label={name}
                        aria-description={duplicate && scope.kind === 'publication' ? scope.id : undefined}
                        className={buttonVariants({
                          variant: queue === 'reports' ? 'secondary' : 'outline',
                          className: control,
                        })}
                        href={localizeHref(workbenchQueueHref(next))}
                        onClick={(event) => {
                          if (!live()) {
                            event.preventDefault();
                            return;
                          }
                          if (
                            event.defaultPrevented ||
                            event.button !== 0 ||
                            event.metaKey ||
                            event.ctrlKey ||
                            event.shiftKey ||
                            event.altKey
                          )
                            return;
                          event.preventDefault();
                          if (client) rememberQueue(client, next, entry.label, list.until);
                          onSearch(next);
                        }}
                      >
                        {queue === 'reports'
                          ? m.moderation_reports_tab()
                          : queue === 'appeals'
                            ? m.moderation_appeals_tab()
                            : m.moderation_filter_resolved()}
                      </a>
                    );
                  })}
                </div>
              ) : (
                <p role="status">
                  {entry.viewer.open === 'denied'
                    ? m.moderation_workbench_denied()
                    : m.moderation_directory_unavailable()}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {searching ? <p role="status">{m.moderation_directory_preparing()}</p> : null}
      {list.cursor || (search.directoryCursor && !restarted.current) || list.seen.size > (restarted.current ? 1 : 0) ? (
        <div className="flex flex-wrap items-center gap-2 border-t pt-3">
          {list.cursor ? (
            <Button
              data-directory-more
              className={control}
              aria-disabled={busy}
              onClick={(event) => void more(event.currentTarget)}
            >
              {m.moderation_directory_more()}
            </Button>
          ) : null}
          <Button variant="outline" className={control} disabled={busy} onClick={restart}>
            {m.moderation_directory_start()}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
