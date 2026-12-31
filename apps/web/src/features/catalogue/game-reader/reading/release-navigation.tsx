import type { MouseEventHandler } from 'react';
import { PageButton, PageLink, PageNavigation, PagePosition } from '@rezics/ui/page-navigation';
import { m } from '../../../../paraglide/messages.js';

type Turn =
  | { href: string; first?: boolean; onClick: MouseEventHandler<HTMLAnchorElement> }
  | { onClick: MouseEventHandler<HTMLButtonElement> };

/** A direct cursor can have no known ordinal. Only the current reading supplies neighbouring addresses. */
export function ReleaseNavigation({
  locale,
  busy,
  previous,
  next,
  page,
  statusId,
}: {
  locale: string;
  busy: boolean;
  previous: Turn | undefined;
  next: Turn | undefined;
  page: number | undefined;
  statusId?: string;
}) {
  const o = { locale: locale as never };
  function action(direction: 'previous' | 'next', turn: Turn | undefined) {
    const label = direction === 'previous' ? m.subject_connections_previous({}, o) : m.subject_connections_next({}, o);
    if (turn && 'href' in turn) {
      return (
        <PageLink
          {...(turn.first ? { rel: 'first' } : { direction })}
          href={turn.href}
          onClick={busy ? (event) => event.preventDefault() : turn.onClick}
          aria-disabled={busy}
          aria-describedby={statusId}
          data-slot={direction === 'next' ? 'continue-group' : undefined}
        >
          {turn.first ? m.subject_relation_restart({}, o) : label}
        </PageLink>
      );
    }
    return (
      <PageButton
        direction={direction}
        disabled={!turn || busy}
        onClick={turn?.onClick}
        aria-label={direction === 'previous' ? m.game_reader_previous({}, o) : undefined}
      >
        {label}
      </PageButton>
    );
  }
  return (
    <div className="@container/releases">
      <PageNavigation
        aria-label={m.subject_releases({}, o)}
        className="@max-[22rem]/releases:[&_:is(button,a)>span]:sr-only"
      >
        {action('previous', previous)}
        <PagePosition>
          {page === undefined
            ? m.subject_connections_current_page({}, o)
            : m.subject_connections_page_status({ page }, o)}
        </PagePosition>
        {action('next', next)}
      </PageNavigation>
    </div>
  );
}
