import { useId, type ReactNode } from 'react';
import { PageButton, PageLink, PageNavigation, PagePosition } from '@rezics/ui/page-navigation';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import type { SearchWindowNavigation } from './use-search-window';

/** Window numbers describe admitted addresses, never result offsets or totals. */
export function SearchWindowControls({
  window: visit,
  cursor,
  query,
  locale,
  next,
  nextLabel,
  compact = false,
  restartInResults = false,
  enabled = true,
}: {
  window: SearchWindowNavigation;
  cursor: string | undefined;
  query?: string | undefined;
  locale: string;
  next?: string | null | undefined;
  nextLabel?: string | undefined;
  compact?: boolean;
  restartInResults?: boolean;
  enabled?: boolean;
}) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const number = visit.position.current?.number ?? (cursor ? null : 1);
  const label = m.search_window_navigation({}, options);
  return (
    <ResultWindowNavigation
      visit={visit}
      cursor={cursor}
      next={next}
      enabled={enabled}
      restartInResults={restartInResults}
      label={label}
      numbered={
        number !== null
          ? {
              number,
              page: (value) =>
                m.search_window_current({ number: new Intl.NumberFormat(locale).format(value) }, options),
            }
          : undefined
      }
      current={
        <>
          {number === null
            ? m.search_window_address({}, options)
            : m.search_window_current({ number: new Intl.NumberFormat(locale).format(number) }, options)}
          {query && (
            <span className="sr-only">
              {' '}
              · <bdi>{query}</bdi>
            </span>
          )}
        </>
      }
      labels={{
        previous: m.search_window_previous({}, options),
        first: m.search_window_first({}, options),
        next: nextLabel ?? (compact ? m.search_window_next({}, options) : m.search_more({}, options)),
        limit: m.search_window_limit({}, options),
        repeated: m.search_window_repeated({}, options),
      }}
      className="border-t border-border py-3"
      data-search-windows
    />
  );
}

/** Render the controls for an admitted window; each route supplies its navigation intent and localized copy. */
export function ResultWindowNavigation({
  visit,
  cursor,
  next,
  enabled,
  label,
  current,
  numbered,
  labels,
  firstOnRepeated = false,
  restartInResults = false,
  restart = false,
  retryNext = false,
  retryCurrent,
  className,
  ...markers
}: {
  visit: SearchWindowNavigation;
  cursor: string | undefined;
  next: string | null | undefined;
  enabled: boolean;
  label: string;
  current: ReactNode;
  numbered?: { number: number; page: (number: number) => string } | undefined;
  labels: { previous: string; first: string; next: string; limit: string; repeated: string };
  firstOnRepeated?: boolean;
  restartInResults?: boolean;
  restart?: boolean;
  retryNext?: boolean;
  retryCurrent?: string | undefined;
  className?: string;
  'data-search-windows'?: boolean;
  'data-release-group-windows'?: boolean;
}) {
  const id = useId();
  const currentId = `${id}-current`;
  const limitId = `${id}-limit`;
  const repeatedId = `${id}-repeated`;
  const previous =
    restart || (restartInResults && visit.position.previous?.cursor === null) ? undefined : visit.position.previous;
  const earlier = visit.history.windows[visit.position.index - 2];
  if (!previous && (!cursor || restartInResults) && !next && !restart && !retryCurrent && !visit.busy) return null;
  const repeated = !!next && !visit.nextAllowed(next);
  const disabled = !enabled || visit.busy;
  const describedBy = [currentId, visit.position.clipped ? limitId : undefined, repeated ? repeatedId : undefined]
    .filter(Boolean)
    .join(' ');
  const link = (
    target: string | undefined,
    action: 'first' | 'earlier' | 'previous' | 'next' | 'retry',
    text: string,
    number?: number | null,
  ) => {
    const destination = number != null && numbered ? numbered.page(number) : undefined;
    return (
      <PageLink
        href={visit.href(target)}
        direction={action === 'previous' || action === 'next' ? action : undefined}
        data-window-action={action}
        aria-label={destination && action !== 'earlier' ? [text, destination].join(' · ') : undefined}
        aria-disabled={disabled || undefined}
        aria-describedby={destination ? undefined : currentId}
        onClick={(event) => {
          if (
            event.defaultPrevented ||
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
          )
            return;
          if (disabled) event.preventDefault();
          else visit.activate(event, target, action);
        }}
      >
        {text}
      </PageLink>
    );
  };
  // The first step back from page two is already a link to the origin.
  const first = !restartInResults && previous?.cursor !== null && (cursor || restart || (firstOnRepeated && repeated));
  return (
    <>
      <PageNavigation
        ref={visit.navigationRef}
        aria-label={label}
        aria-describedby={describedBy}
        aria-busy={visit.busy || undefined}
        className={className}
        {...markers}
      >
        {first && link(undefined, 'first', labels.first, 1)}
        {numbered &&
          earlier?.number != null &&
          earlier.number > 1 &&
          link(earlier.cursor ?? undefined, 'earlier', numbered.page(earlier.number), earlier.number)}
        <div className="flex min-w-0 max-w-full items-center justify-center gap-1">
          {previous
            ? link(previous.cursor ?? undefined, 'previous', labels.previous, previous.number)
            : numbered?.number === 1 && (
                <PageButton disabled direction="previous">
                  {labels.previous}
                </PageButton>
              )}
          <PagePosition id={currentId} role="status" data-search-window-current>
            {current}
          </PagePosition>
          {next && !repeated
            ? link(next, retryNext ? 'retry' : 'next', labels.next, numbered ? numbered.number + 1 : undefined)
            : numbered &&
              !repeated &&
              !retryCurrent && (
                <PageButton disabled direction="next">
                  {labels.next}
                </PageButton>
              )}
          {retryCurrent && link(cursor, 'retry', retryCurrent)}
        </div>
      </PageNavigation>
      {visit.position.clipped && (
        <p id={limitId} className="min-w-0 text-sm text-muted-foreground wrap-anywhere">
          {labels.limit}
        </p>
      )}
      {repeated && (
        <p id={repeatedId} role="status" className="min-w-0 text-sm text-muted-foreground wrap-anywhere">
          {labels.repeated}
        </p>
      )}
    </>
  );
}
