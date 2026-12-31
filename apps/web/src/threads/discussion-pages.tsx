import { PageLink, PageNavigation } from '@rezics/ui/page-navigation';
import { PaginationContent, PaginationItem } from '@rezics/ui/shadcn/pagination';
import { useRouter } from '@tanstack/react-router';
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
}: {
  trail: Trail;
  href: (cursor?: string) => string;
  count: number;
  nextLabel: string;
}) {
  const router = useRouter();
  const { number, before, previous, next } = trail;
  if (!next && number === 1) return null;
  function link(position: string | null, name: string, move: Trail['onNext'], forward = false) {
    const target = href(position ?? undefined);
    return (
      <PaginationItem>
        <PageLink
          direction={forward ? 'next' : position === previous ? 'previous' : undefined}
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
          {name}
        </PageLink>
      </PaginationItem>
    );
  }
  return (
    <PageNavigation aria-label={m.rw_discussion_pages_after_list()} className="gap-x-3 border-t py-3">
      {count > 0 && (
        <span className="text-sm text-muted-foreground">{m.library_subject_page_rows({ count: String(count) })}</span>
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
    </PageNavigation>
  );
}
