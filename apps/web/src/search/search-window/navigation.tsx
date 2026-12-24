import { useId, type ReactNode } from 'react';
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
      className={cn('border-t border-border pt-4', compact && 'gap-x-3 pt-2 pb-1 [&_a]:px-2 sm:[&_a]:px-3')}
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
  if (!previous && !cursor && !next && !restart && !retryCurrent && !visit.busy) return null;
  const repeated = !!next && !visit.nextAllowed(next);
  const disabled = !enabled || visit.busy;
  const describedBy = [currentId, visit.position.clipped ? limitId : undefined, repeated ? repeatedId : undefined]
    .filter(Boolean)
    .join(' ');
  const link = (cursor: string | undefined, action: string, label: string) => (
    <a
      href={visit.href(cursor)}
      data-window-action={action}
      className={cn(buttonVariants({ variant: 'outline' }), windowActionClass)}
      aria-disabled={disabled || undefined}
      aria-describedby={currentId}
      onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        if (disabled) event.preventDefault();
        else visit.activate(event, cursor, action);
      }}
    >
      {label}
    </a>
  );
  const first =
    labels.first && (cursor || restart || (firstOnRepeated && repeated)) && link(undefined, 'first', labels.first);
  return (
    <nav
      ref={visit.navigationRef}
      aria-label={label}
      aria-describedby={describedBy}
      aria-busy={visit.busy || undefined}
      className={cn('flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2', className)}
      {...markers}
    >
      <p
        id={currentId}
        role="status"
        className="min-w-0 text-sm text-muted-foreground wrap-anywhere"
        data-search-window-current
      >
        {current}
      </p>
      <div className="flex min-w-0 flex-wrap gap-2 empty:hidden">
        {first}
        {previous && link(previous.cursor ?? undefined, 'previous', labels.previous)}
        {next && !repeated && link(next, retryNext ? 'retry' : 'next', labels.next)}
        {retryCurrent && link(cursor, 'retry', retryCurrent)}
      </div>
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
    </nav>
  );
}
