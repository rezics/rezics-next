import { Pagination, PaginationContent, PaginationEllipsis, PaginationItem } from '@rezics/ui/shadcn/pagination';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ChevronLeft, ChevronRight } from 'lucide-react';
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

  function link(target: string | undefined, movement: PageMove, number: number | null, adjacent = true) {
    const forward = movement === 'next';
    const action =
      movement === 'first'
        ? m.library_collections_first_page({}, options)
        : forward
          ? m.prq_next({}, options)
          : m.prq_previous({}, options);
    const label = number === null ? action : m.library_window_number({ page: number }, options);
    const props = {
      className: cn(
        buttonVariants({ variant: 'ghost' }),
        'h-auto min-h-11 min-w-11 gap-1 px-2 whitespace-normal tabular-nums',
      ),
      'aria-label': `${label} · ${section}`,
      title: adjacent ? action : label,
      'aria-disabled': busy || undefined,
    };
    const contents = (
      <>
        {adjacent && !forward && number === null && (
          <ChevronLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
        )}
        {number ?? action}
        {forward && <ChevronRight aria-hidden="true" className="size-4 rtl:rotate-180" />}
      </>
    );
    return (
      <PaginationItem key={number ?? movement}>
        {onSelect ? (
          <Button
            variant="ghost"
            type="button"
            {...props}
            onClick={(event) => !busy && onSelect(target, movement, event.currentTarget)}
          >
            {contents}
          </Button>
        ) : (
          <a
            {...props}
            rel={adjacent ? (forward ? 'next' : 'prev') : undefined}
            href={href(target)}
            onClick={(event) => (busy ? event.preventDefault() : onMove(event, target, movement))}
          >
            {contents}
          </a>
        )}
      </PaginationItem>
    );
  }

  // A deep link can resume a list without revealing its rank. Keep those moves relative.
  const recent = prior.slice(page === null ? -1 : -2);
  const showFirst = Boolean(current) && !recent.includes(undefined);
  return (
    <Pagination
      className="w-auto max-w-full justify-start mx-0"
      aria-label={footer ? `${section} · ${m.rwshelfspot_page_links({}, options)}` : section}
    >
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
              <span className="sr-only">{m.library_window_number({ page }, options)}</span>
              <span aria-hidden="true">{page}</span>
            </span>
          </PaginationItem>
        )}
        {next && link(next, 'next', page === null ? null : page + 1)}
      </PaginationContent>
    </Pagination>
  );
}
