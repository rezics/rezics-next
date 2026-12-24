import { useRouter } from '@tanstack/react-router';
import { m } from '../../paraglide/messages.js';
import { GLOBAL } from '../../ratings/question-ids';
import { placedReviewsHref, followReviewLink } from './subject-community-navigation';

export function WorkReviewLink({ href, id, name, locale }: { href: string; id: string; name: string; locale: string }) {
  const router = useRouter({ warn: false });
  return (
    <a
      href={placedReviewsHref(href, id)}
      onClick={(event) => followReviewLink(router, true, event)}
      className="inline-flex min-h-10 items-center text-sm font-medium wrap-anywhere underline underline-offset-4"
    >
      {id === GLOBAL
        ? m.work_global_reviews({}, { locale: locale as never })
        : m.work_reviews_in({ place: name }, { locale: locale as never })}
    </a>
  );
}
