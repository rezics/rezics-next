import { Pagination, PaginationContent, PaginationItem, PaginationLink } from '@rezics/ui/shadcn/pagination';
import { useRouter } from '@tanstack/react-router';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { VisitedPages } from '../library/shelf/shelf-pagination';
import { m } from '../paraglide/messages.js';
import type { useDiscussionTrail } from './discussion-trail';

type Trail = ReturnType<typeof useDiscussionTrail>;

/** A cursor from a shared URL has no ordinal. Only a walk from the start can number these pages. */
export function DiscussionPages({
  trail,
  href,
  count,
  nextLabel,
  top = false,
  ranked = false,
}: {
  trail: Trail;
  href: (cursor?: string) => string;
  count: number;
  nextLabel: string;
  top?: boolean;
  ranked?: boolean;
}) {
  const router = useRouter();
  const { number, before, previous, next } = trail;
  if ((!next && number === 1) || (top && count < 4)) return null;
  function link(position: string | null, name: string, move: Trail['onNext'], forward = false) {
    const target = href(position ?? undefined);
    return (
      <PaginationItem>
        <PaginationLink
          role="link"
          size="default"
          className="ui-control-sm gap-1 px-2 text-sm"
          href={target}
          aria-label={name}
          onClick={(event) => {
            move(event);
            if (
              event.defaultPrevented ||
              event.button ||
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey
            )
              return;
            event.preventDefault();
            void router.navigate({ href: target });
          }}
        >
          {!forward && position === previous && <ChevronLeftIcon aria-hidden className="rtl:rotate-180" />}
          <span className={number && position === previous ? 'sr-only' : undefined}>{name}</span>
          {forward && <ChevronRightIcon aria-hidden className="rtl:rotate-180" />}
        </PaginationLink>
      </PaginationItem>
    );
  }
  return (
    <Pagination
      aria-label={top ? m.rw_discussion_pages() : m.rw_discussion_pages_after_list()}
      className={
        top
          ? ranked
            ? 'mx-0 ms-auto w-auto'
            : 'mx-0 ms-auto flex-wrap items-center gap-x-3 sm:w-auto'
          : 'flex-wrap items-center gap-x-3 border-t py-3'
      }
    >
      {count > 0 && !(top && ranked) && (
        <span
          className={
            top ? 'me-auto text-sm text-muted-foreground sm:hidden' : 'text-sm text-muted-foreground max-sm:me-auto'
          }
        >
          {m.library_subject_page_rows({ count: String(count) })}
        </span>
      )}
      <PaginationContent className="flex-wrap justify-center">
        {number !== 1 && !before.includes(null) && link(null, m.library_window_first(), trail.onFirst)}
        {previous !== undefined && link(previous, m.board_directory_previous(), trail.onPrevious)}
        {number && (
          <VisitedPages
            current={number}
            visited={before}
            choose={(position, control) => trail.choose(position, href(position ?? undefined), control)}
          />
        )}
        {next && link(next, nextLabel, trail.onNext, true)}
      </PaginationContent>
    </Pagination>
  );
}
