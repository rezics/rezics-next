import { Pagination, PaginationContent, PaginationEllipsis, PaginationItem } from '@rezics/ui/shadcn/pagination';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { readCursors, type Cursors } from './data';
import type { Movement } from './window';
import type { WindowNavigation } from './window-route';

export function WindowControls({
  cursor,
  field,
  cursors,
  navigation,
  footer = false,
}: {
  cursor: string | null;
  field: keyof Cursors;
  cursors: Cursors;
  navigation?: WindowNavigation | undefined;
  footer?: boolean;
}) {
  const current = cursors[field];
  const { page, prior } = navigation?.trail(field) ?? { page: current ? null : 1, prior: [] };
  const offered = readCursors({ [field]: cursor })[field];
  const next = offered && offered !== current && !prior.includes(offered) ? offered : undefined;
  if (!current && !next) return null;
  const section =
    field === 'organizationsCursor'
      ? m.managed_organizations_title()
      : field === 'membersCursor'
        ? m.acctdirectory_members()
        : m.managed_operated_title();

  function link(target: string | undefined, movement: Movement, number: number | null, adjacent = true) {
    const search = { ...cursors };
    if (target === undefined) delete search[field];
    else search[field] = target;
    const forward = movement === 'next';
    const action =
      movement === 'first' ? m.settings_managed_start_first_page() : forward ? m.managed_next() : m.prq_previous();
    const label = number === null ? action : m.library_window_number({ page: number });
    return (
      <PaginationItem key={number ?? movement}>
        <a
          className={cn(
            buttonVariants({ variant: 'ghost' }),
            'h-auto min-h-11 min-w-11 gap-1 px-2 whitespace-normal tabular-nums',
          )}
          aria-label={`${label} · ${section}`}
          title={adjacent ? action : label}
          rel={adjacent ? (forward ? 'next' : 'prev') : undefined}
          href={`?${new URLSearchParams(search)}`}
          onClick={(event) => navigation?.move(event, field, target, movement)}
        >
          {adjacent && !forward && number === null && (
            <ChevronLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
          )}
          {number ?? action}
          {forward && <ChevronRight aria-hidden="true" className="size-4 rtl:rotate-180" />}
        </a>
      </PaginationItem>
    );
  }

  // A deep link can resume a list without revealing its rank. Keep those moves relative.
  const recent = prior.slice(page === null ? -1 : -2);
  const showFirst = Boolean(current) && !recent.includes(undefined);
  return (
    <Pagination className="justify-start" aria-label={footer ? `${section} · ${m.rwshelfspot_page_links()}` : section}>
      <PaginationContent className="min-w-0 flex-wrap gap-1 [&>li]:max-w-full">
        {showFirst && link(undefined, 'first', page === null ? null : 1, false)}
        {showFirst && page !== null && page > recent.length + 2 && (
          <PaginationItem>
            <PaginationEllipsis className="w-5" />
          </PaginationItem>
        )}
        {recent.map((address, index) =>
          link(address, 'previous', page === null ? null : page - recent.length + index, index === recent.length - 1),
        )}
        {page !== null && (
          <PaginationItem>
            <span
              aria-current="page"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-primary px-2 text-sm font-medium text-primary-foreground tabular-nums"
            >
              <span className="sr-only">{m.library_window_number({ page })}</span>
              <span aria-hidden="true">{page}</span>
            </span>
          </PaginationItem>
        )}
        {next && link(next, 'next', page === null ? null : page + 1)}
      </PaginationContent>
    </Pagination>
  );
}
