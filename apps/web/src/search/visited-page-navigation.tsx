import { PageButton, PageLink, PageNavigation, PagePosition } from '@rezics/ui/page-navigation';
import { m } from '../paraglide/messages.js';
import type { MouseEvent } from 'react';
import { startTrail, type PageMove, type PageTrail } from './visited-pages';

type Destination =
  | {
      href: (cursor: string | undefined) => string;
      onMove: (event: MouseEvent<HTMLAnchorElement>, target: string | undefined, movement: PageMove) => void;
      onSelect?: never;
    }
  | {
      href?: never;
      onMove?: never;
      onSelect: (target: string | undefined, movement: PageMove, trigger: HTMLButtonElement) => void;
    };

export function VisitedPageNavigation({
  current,
  offered,
  section,
  trail = startTrail(current),
  href,
  onMove,
  onSelect,
  busy,
  footer = false,
  locale,
}: {
  current: string | undefined;
  offered: string | null | undefined;
  section: string;
  trail?: PageTrail | undefined;
  busy?: boolean;
  footer?: boolean;
  locale?: string;
} & Destination) {
  const options = locale ? { locale: locale as never } : undefined;
  const { page, prior } = trail;
  const next = offered && offered !== current && !prior.includes(offered) ? offered : undefined;
  if (!current && !next) return null;

  const pageName = (number: number) => m.library_window_number({ page: number }, options);
  const previousLabel = page === null ? m.prq_previous({}, options) : m.search_window_previous({}, options);
  const nextLabel = page === null ? m.prq_next({}, options) : m.search_window_next({}, options);
  function link(target: string | undefined, movement: PageMove, label: string, destination?: number | null) {
    const direction: 'next' | 'previous' | undefined =
      destination === undefined ? undefined : movement === 'next' ? 'next' : 'previous';
    const position = destination == null ? undefined : pageName(destination);
    const props = {
      direction,
      'aria-label': [label, position, section].filter(Boolean).join(' · '),
      title: position ?? label,
      'aria-disabled': busy || undefined,
    };
    if (onSelect)
      return (
        <PageButton {...props} onClick={(event) => !busy && onSelect(target, movement, event.currentTarget)}>
          {label}
        </PageButton>
      );
    return (
      <PageLink
        {...props}
        href={href(target)}
        onClick={(event) => {
          if (
            event.defaultPrevented ||
            event.button ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
          )
            return;
          if (busy) event.preventDefault();
          else onMove(event, target, movement);
        }}
      >
        {label}
      </PageLink>
    );
  }

  // A deep link can resume a list without revealing its rank. Keep those moves relative.
  const showFirst = Boolean(current) && page !== 2 && (!prior.length || prior.at(-1) !== undefined);
  const earlier = prior.at(-2);
  return (
    <PageNavigation
      className="w-auto max-w-full"
      aria-label={footer ? [section, m.rwshelfspot_page_links({}, options)].join(' · ') : section}
      aria-busy={busy || undefined}
    >
      {showFirst && link(undefined, 'first', m.library_collections_first_page({}, options))}
      {page !== null && earlier !== undefined && link(earlier, 'previous', pageName(page - 2))}
      <div className="flex min-w-0 max-w-full items-center justify-center gap-1">
        {prior.length
          ? link(prior.at(-1), 'previous', previousLabel, page === null ? null : page - 1)
          : page === 2
            ? link(undefined, 'first', previousLabel, 1)
            : page === 1 && (
                <PageButton direction="previous" disabled>
                  {previousLabel}
                </PageButton>
              )}
        <PagePosition aria-current={page === null ? undefined : 'page'}>
          {page === null ? m.subject_connections_current_page({}, options) : pageName(page)}
        </PagePosition>
        {next
          ? link(next, 'next', nextLabel, page === null ? null : page + 1)
          : page !== null && (
              <PageButton direction="next" disabled>
                {nextLabel}
              </PageButton>
            )}
      </div>
    </PageNavigation>
  );
}
