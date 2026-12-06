import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { localizeHref } from '../../paraglide/runtime.js';
import { moderationDirectoryPage, type ModerationDirectoryPage } from './directory';
import { workbenchDirectorySearch, workbenchQueueHref, workbenchSearch, type WorkbenchSearch } from './scope';

const control = 'h-auto min-h-7 max-w-full whitespace-normal break-words text-start';

/** Only source advice creates a selection control. Exact selected reads remain independent. */
export function ModerationDirectory({
  page,
  search,
  onSearch,
  onRetry,
  isCurrent,
}: {
  page?: ModerationDirectoryPage | undefined;
  search: WorkbenchSearch;
  onSearch: (search: WorkbenchSearch) => void;
  onRetry?: (event?: MouseEvent<HTMLButtonElement>) => void;
  isCurrent?: () => boolean;
}) {
  const [, setExpired] = useState(0);
  const current = useRef(page);
  current.current = page;
  const observation = moderationDirectoryPage(page);
  useEffect(() => {
    if (observation.state !== 'ready') return;
    const timer = setTimeout(
      () => setExpired((version) => version + 1),
      Math.max(0, Date.parse(observation.validUntil) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [page]);
  useEffect(() => {
    current.current = page;
    return () => {
      if (current.current === page) current.current = undefined;
    };
  }, [page]);
  const visitCurrent = () => current.current === page && (!isCurrent || isCurrent());
  const live = () => visitCurrent() && page?.state === 'ready' && Date.now() < Date.parse(page.validUntil);
  if (observation.state !== 'ready') {
    const message =
      observation.state === 'preparing'
        ? m.moderation_directory_preparing()
        : observation.state === 'denied'
          ? m.moderation_workbench_denied()
          : observation.state === 'stale'
            ? m.moderation_directory_expired()
            : search.directoryCursor
              ? m.moderation_directory_continuation_failed()
              : m.moderation_directory_unavailable();
    return (
      <section aria-label={m.moderation_directory_heading()} className="min-w-0 space-y-4">
        <h2 className="text-lg font-semibold">{m.moderation_directory_heading()}</h2>
        <p role={observation.state === 'unavailable' ? 'alert' : 'status'}>{message}</p>
        {onRetry && observation.state !== 'denied' && observation.state !== 'stale' ? (
          <Button
            data-workbench-retry
            className={control}
            onClick={(event) => {
              if (visitCurrent()) onRetry(event);
            }}
          >
            {m.moderation_queue_retry()}
          </Button>
        ) : null}
        {observation.state === 'stale' ? (
          <Button
            className={control}
            onClick={() => {
              if (visitCurrent()) onSearch(workbenchDirectorySearch(search, true));
            }}
          >
            {m.moderation_directory_restart()}
          </Button>
        ) : null}
      </section>
    );
  }
  const next = observation.next;
  return (
    <section aria-label={m.moderation_directory_heading()} className="min-w-0 space-y-4">
      <h2 className="text-lg font-semibold">{m.moderation_directory_heading()}</h2>
      {observation.items.length > 0 ? <p role="status">{m.moderation_directory_ready()}</p> : null}
      {observation.items.length === 0 ? (
        <p role="status">{next ? m.moderation_directory_empty_next() : m.moderation_directory_empty()}</p>
      ) : null}
      <ul className="min-w-0 divide-y divide-border">
        {observation.items.map((entry) => {
          const scope = entry.scope;
          const allowed = entry.viewer.open === 'permitted';
          const key = scope.kind === 'publication' ? `publication:${scope.id}` : 'catalogue';
          return (
            <li key={key} className="min-w-0 space-y-3 py-4">
              <div className="min-w-0 space-y-1">
                <h3 className="break-words font-semibold">{entry.label}</h3>
                {entry.parent ? (
                  <p className="break-words text-sm text-muted-foreground">{entry.parent.label}</p>
                ) : null}
              </div>
              <div className="flex min-w-0 flex-wrap gap-2">
                {entry.queues.map((queue) => {
                  const label =
                    queue === 'appeals'
                      ? m.moderation_workbench_queue_appeals()
                      : queue === 'resolved'
                        ? m.moderation_workbench_queue_resolved()
                        : m.moderation_workbench_queue_reports();
                  const name = `${entry.label}: ${label}`;
                  const className = `${control} justify-start`;
                  if (!allowed)
                    return (
                      <Button
                        key={queue}
                        data-moderation-scope
                        type="button"
                        variant="outline"
                        className={className}
                        disabled
                        aria-describedby={`${key}-advice`}
                        aria-label={name}
                      >
                        {label}
                      </Button>
                    );
                  const next = workbenchSearch({
                    queue,
                    order: 'newest',
                    directory: true,
                    directoryCursor: search.directoryCursor,
                    directoryRealm: search.realm,
                    ...(scope.kind === 'publication'
                      ? { place: scope.id, ...(entry.parent ? { realm: entry.parent.id } : {}) }
                      : { scope: 'catalogue' }),
                  });
                  return (
                    <a
                      key={queue}
                      data-moderation-scope
                      aria-label={name}
                      className={buttonVariants({ variant: 'outline', className })}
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
                        onSearch(next);
                      }}
                    >
                      {label}
                    </a>
                  );
                })}
              </div>
              {!allowed ? (
                <p id={`${key}-advice`} role="status">
                  {entry.viewer.open === 'denied'
                    ? m.moderation_workbench_denied()
                    : m.moderation_directory_unavailable()}
                </p>
              ) : null}
              {allowed ? (
                <a
                  className="inline-flex max-w-full items-center break-words px-2 underline underline-offset-4"
                  href={localizeHref(
                    scope.kind === 'publication'
                      ? entry.parent ? `/realms/${encodeURIComponent(entry.parent.id)}` : '/discussions'
                      : '/moderation/catalogue',
                  )}
                  onClick={(event) => {
                    if (!live()) event.preventDefault();
                  }}
                >
                  {m.moderation_directory_open_scope({ label: entry.label })}
                </a>
              ) : null}
            </li>
          );
        })}
      </ul>
      {next ? (
        <div className="border-t pt-4">
          <Button
            type="button"
            className={control}
            onClick={() => {
              if (live()) onSearch(workbenchSearch({ ...search, directoryCursor: next }));
            }}
          >
            {m.threads_next_page()}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
