import { ChevronRight } from 'lucide-react';
import { useRouter } from '@tanstack/react-router';
import { m } from '../../paraglide/messages.js';
import { GLOBAL } from '../../ratings/question-ids';
import { placedReviewsHref, followReviewLink } from './subject-community-navigation';

export function WorkReviewLink({
  href,
  id,
  name,
  locale,
  compact,
}: {
  href: string;
  id: string;
  name: string;
  locale: string;
  compact?: boolean;
}) {
  const router = useRouter({ warn: false });
  return (
    <a
      href={placedReviewsHref(href, id)}
      onClick={(event) => followReviewLink(router, true, event)}
      className="inline-flex min-h-10 min-w-0 items-center gap-1 text-sm font-medium wrap-anywhere hover:text-foreground/75"
    >
      {id === GLOBAL
        ? m.work_global_reviews({}, { locale: locale as never })
        : compact
          ? m.work_reviews_heading({}, { locale: locale as never })
          : m.work_reviews_in({ place: name }, { locale: locale as never })}
      <ChevronRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
    </a>
  );
}
