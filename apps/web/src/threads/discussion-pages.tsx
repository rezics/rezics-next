import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { m } from '../paraglide/messages.js';
import type { useDiscussionTrail } from './discussion-trail';

/** A shared cursor URL resumes the list without assuming its ordinal. */
export function DiscussionPages({
  trail,
  href,
  count,
}: {
  trail: ReturnType<typeof useDiscussionTrail>;
  href: (cursor?: string) => string;
  count: number;
}) {
  if (!trail.current && !trail.next) return null;
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 border-t py-1">
      {count > 0 && (
        <span className="text-sm text-muted-foreground">{m.library_subject_page_rows({ count: String(count) })}</span>
      )}
      <VisitedPageNavigation
        current={trail.current}
        trail={trail.trail}
        offered={trail.next}
        href={href}
        section={m.rw_discussion_pages_after_list()}
        onMove={trail.onMove}
      />
    </div>
  );
}
