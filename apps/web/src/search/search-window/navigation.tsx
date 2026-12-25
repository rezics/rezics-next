import { useId, type ReactNode } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { Pagination, PaginationContent, PaginationItem, PaginationEllipsis } from '@rezics/ui/shadcn/pagination';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import type { SearchWindowNavigation } from './use-search-window';

const windowActionClass =
  'ui-touch-target h-auto min-h-9 min-w-0 max-w-full whitespace-normal text-start wrap-anywhere';

/** Window numbers describe admitted addresses, never result offsets or totals. */
export function SearchWindowControls({
  window: visit,
  cursor,
  query,
  locale,
  next,
  nextLabel,
  compact = false,
  enabled = true,
}: {
  window: SearchWindowNavigation;
  cursor: string | undefined;
  query?: string | undefined;
  locale: string;
  next?: string | null | undefined;
  nextLabel?: string | undefined;
  compact?: boolean;
  enabled?: boolean;
}) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const number = visit.position.current?.number ?? (cursor ? null : 1);
  const label = m.search_window_navigation({}, options);
  const previousIsFirst = compact && number === 2 && visit.position.previous?.cursor === null;
  return (
    <ResultWindowNavigation
      visit={visit}
      cursor={cursor}
      next={next}
      enabled={enabled}
      label={label}
      numbered={
        compact && number !== null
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
        first: previousIsFirst ? undefined : m.search_window_first({}, options),
        next: nextLabel ?? (compact ? m.search_window_next({}, options) : m.search_more({}, options)),
        limit: m.search_window_limit({}, options),
        repeated: m.search_window_repeated({}, options),
      }}
      className={cn(
        'border-t border-border pt-4',
        compact && 'gap-x-3 py-1 bg-background border-b sticky top-[var(--shell-header-height,4rem)] z-10',
      )}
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
  labels: { previous: string; first: string | undefined; next: string; limit: string; repeated: string };
  firstOnRepeated?: boolean;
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
  const previous = visit.position.previous;
  const earlier = visit.history.windows[visit.position.index - 2];
  if (!previous && !cursor && !next && !restart && !retryCurrent && !visit.busy) return null;
  const repeated = !!next && !visit.nextAllowed(next);
  const disabled = !enabled || visit.busy;
  const describedBy = [currentId, visit.position.clipped ? limitId : undefined, repeated ? repeatedId : undefined]
    .filter(Boolean)
    .join(' ');
  const link = (
    cursor: string | undefined,
    action: string,
    label: string,
    content?: ReactNode,
    destination?: string,
  ) => (
    <a
      href={visit.href(cursor)}
      data-window-action={action}
      aria-label={destination ? `${label} · ${destination}` : label}
      title={destination ?? label}
      className={cn(
        buttonVariants({ variant: content ? 'ghost' : 'outline' }),
        windowActionClass,
        content && 'min-w-9 px-2 tabular-nums',
      )}
      aria-disabled={disabled || undefined}
      aria-describedby={destination ? undefined : currentId}
      onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        if (disabled) event.preventDefault();
        else visit.activate(event, cursor, action);
      }}
    >
      {content ?? label}
    </a>
  );
  const first = labels.first && (cursor || restart || (firstOnRepeated && repeated)) ? labels.first : undefined;
  return (
    <>
      <Pagination
        ref={visit.navigationRef}
        aria-label={label}
        aria-describedby={describedBy}
        aria-busy={visit.busy || undefined}
        className={cn('min-w-0 flex-wrap items-center justify-start gap-x-4 gap-y-2', className)}
        {...markers}
      >
        {numbered ? (
          <PaginationContent role="list" className="flex-wrap gap-1">
            {first && <PaginationItem>{link(undefined, 'first', first, 1, numbered.page(1))}</PaginationItem>}
            {numbered.number > 4 && (
              <PaginationItem>
                <PaginationEllipsis className="w-4" />
              </PaginationItem>
            )}
            {earlier && earlier.number !== null && earlier.number > 1 && (
              <PaginationItem>
                {link(earlier.cursor ?? undefined, 'earlier', numbered.page(earlier.number), earlier.number)}
              </PaginationItem>
            )}
            {previous && previous.number !== null && (
              <PaginationItem>
                {link(
                  previous.cursor ?? undefined,
                  'previous',
                  labels.previous,
                  <>
                    <ChevronLeftIcon aria-hidden />
                    {previous.number}
                  </>,
                  numbered.page(previous.number),
                )}
              </PaginationItem>
            )}
            <PaginationItem>
              <span
                id={currentId}
                role="status"
                aria-current="page"
                data-search-window-current
                className={cn(buttonVariants(), 'ui-touch-target min-w-9 px-2 tabular-nums')}
              >
                <span className="sr-only">{current}</span>
                <span aria-hidden>{numbered.number}</span>
              </span>
            </PaginationItem>
            {next && !repeated && (
              <PaginationItem>
                {link(
                  next,
                  'next',
                  labels.next,
                  <>
                    {numbered.number + 1}
                    <ChevronRightIcon aria-hidden />
                  </>,
                  numbered.page(numbered.number + 1),
                )}
              </PaginationItem>
            )}
          </PaginationContent>
        ) : (
          <>
            <p
              id={currentId}
              role="status"
              className="min-w-0 text-sm text-muted-foreground wrap-anywhere"
              data-search-window-current
            >
              {current}
            </p>
            <div className="flex min-w-0 flex-wrap gap-2 empty:hidden">
              {first && link(undefined, 'first', first)}
              {previous && link(previous.cursor ?? undefined, 'previous', labels.previous)}
              {next && !repeated && link(next, retryNext ? 'retry' : 'next', labels.next)}
              {retryCurrent && link(cursor, 'retry', retryCurrent)}
            </div>
          </>
        )}
      </Pagination>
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
