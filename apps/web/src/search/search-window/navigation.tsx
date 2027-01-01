import type { MouseEvent } from 'react';
import { cn } from '@rezics/ui/utils';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import { SearchProgress } from './progress';
import type { SearchReading } from './continuous';
import type { SearchWindowNavigation } from './use-search-window';

/** Native addresses remain available for keyboard, modified clicks, short documents and recovery. */
export function SearchReadingEdge<Page>({
  visit,
  reading,
  locale,
  before = false,
  retry = false,
  label,
  restartInResults = false,
}: {
  visit: SearchWindowNavigation<Page>;
  reading: SearchReading<Page>;
  locale: string;
  before?: boolean;
  retry?: boolean;
  label?: string | undefined;
  restartInResults?: boolean;
}) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const { failure, pages, previous, next, busy, repeated, pending } = reading;
  const direction = before ? 'before' : 'after';
  const failed = failure?.direction === direction && !failure.blocked && !failure.repeated;
  const target = failed ? failure.target : before ? (previous?.cursor ?? undefined) : (next ?? undefined);
  const restart = before ? !previous && !repeated && !!pages[0]?.cursor : repeated;
  const loading = pending?.direction === direction;
  const scanning = reading.scan?.move.direction === direction ? reading.scan : undefined;
  const action = failed ? 'retry' : before ? 'previous' : 'next';
  const available = failed ? retry : !failure && (before ? !!previous : !!next);
  if (!available && !restart && !loading && !scanning) return null;
  const activate = (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    if (busy || scanning) return event.preventDefault();
    if (!visit.readWindow) return visit.activate(event, target, action);
    event.preventDefault();
    reading.move({ target, direction }, undefined, event.currentTarget);
  };
  const link = 'ui-touch-target inline-flex items-center text-sm font-medium text-destination hover:underline';
  return (
    <div className="relative flex min-w-0 flex-col items-center">
      {!before && repeated && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.search_window_repeated({}, options)}
        </p>
      )}
      {restart && !restartInResults && (
        <a
          href={visit.firstHref}
          data-window-action="first"
          className={link}
          onClick={(event) => visit.activate(event, undefined, 'first')}
        >
          {m.discovery_restart_action({}, options)}
        </a>
      )}
      {available && (
        <a
          ref={before ? reading.head : reading.tail}
          href={visit.href(target)}
          data-window-action={action}
          className={cn(link, (scanning || (!failed && !reading.reveal)) && 'sr-only focus:not-sr-only focus:py-2')}
          tabIndex={scanning ? -1 : undefined}
          aria-disabled={busy || !!scanning || undefined}
          onClick={activate}
        >
          {failed
            ? m.search_facet_retry({}, options)
            : before
              ? m.search_window_previous({}, options)
              : (label ?? m.search_more({}, options))}
        </a>
      )}
      {scanning ? (
        <div
          className="flex flex-wrap items-center justify-center gap-2 py-2 text-sm text-muted-foreground"
          role="status"
        >
          <SearchProgress
            key={JSON.stringify([visit.request, visit.entry])}
            receipt={scanning.receipt}
            progress={m.discovery_loading({}, options)}
            locale={locale}
            suspended={busy}
            limit={32}
            read={reading.advance}
          />
        </div>
      ) : (
        loading && (
          <p role="status" className={cn('py-2 text-sm text-muted-foreground', before && 'absolute bottom-0')}>
            {m.discovery_loading({}, options)}
          </p>
        )
      )}
    </div>
  );
}
