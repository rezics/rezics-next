import { useCallback, useState } from 'react';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ChevronDown } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { useSession } from '../session/query';
import { threadLocation } from './thread-href';
import { readOwnRatingReviews } from './review-vote-read';
import { citationScore } from './review-rating-display';
import { ReviewPageControls, useReviewPage } from './review-page';
import type { OwnWorkReview } from './own-work-reviews';

type Props = { subjectId: string; questionId?: string; locale: string; returnTo?: string | undefined };

export function OwnRatingReviews(props: Props) {
  const session = useSession();
  if (session.state !== 'signed-in' || !session.subject) return null;
  return (
    <OwnReviewDisclosure
      key={JSON.stringify([session.subject, props.subjectId, props.questionId, props.returnTo])}
      {...props}
      reader={session.subject}
    />
  );
}

export function WrittenRating({ review, locale }: { review: OwnWorkReview; locale: string }) {
  if (!review.citation) return null;
  const value =
    citationScore(review.citation, undefined, locale) ??
    m.discussion_provenance_details_rating_units({
      units: new Intl.NumberFormat(locale).format(review.citation.units),
    });
  return (
    <span className="text-sm tabular-nums text-muted-foreground">
      {m.thread_provenance_rating()} · {value}
    </span>
  );
}

function OwnReviewDisclosure(props: Props & { reader: string }) {
  const [open, setOpen] = useState(false);
  const label = props.questionId ? m.review_rating_find_links() : m.thread_review_mine();
  return (
    <details
      className={cn('min-w-0 max-w-full open:basis-full group/own', props.questionId && 'mt-4')}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <NativeDisclosureSummary
        className={cn(
          buttonVariants({ variant: props.questionId ? 'outline' : 'ghost' }),
          'ui-control h-auto min-h-10 max-w-full cursor-pointer whitespace-normal',
        )}
      >
        {label}
        <ChevronDown className="size-4 group-open/own:rotate-180" aria-hidden />
      </NativeDisclosureSummary>
      {open && <OwnReviewPage {...props} label={label} />}
    </details>
  );
}

function OwnReviewPage({
  subjectId,
  questionId,
  locale,
  reader,
  returnTo,
  label,
}: Props & { reader: string; label: string }) {
  const reviews = useReviewPage(
    true,
    useCallback(
      (cursor, signal) =>
        readOwnRatingReviews({
          data: {
            expectedReader: reader,
            subjectId,
            ...(questionId ? { questionId } : {}),
            ...(cursor ? { cursor } : {}),
          },
          signal,
        }),
      [reader, subjectId, questionId],
    ),
  );
  return (
    <div className="my-2 space-y-2" aria-busy={reviews.pending}>
      {reviews.page?.rows.length ? (
        <ul className="divide-y border-y">
          {reviews.page.rows.map((thread) => (
            <li key={thread.id}>
              <a
                className="flex min-h-11 flex-wrap items-baseline gap-x-4 gap-y-1 py-2 text-sm wrap-anywhere"
                href={threadLocation(locale, thread, undefined, undefined, undefined, undefined, undefined, returnTo)}
              >
                <span className="font-medium underline underline-offset-4" dir="auto">
                  {thread.title ?? m.thread_review_existing()}
                </span>
                <span dir="auto">
                  {thread.placeId === PAGE_GLOBAL_CONTEXT
                    ? m.review_rating_global()
                    : (thread.realm ?? m.realm_resource_label())}
                </span>
                <WrittenRating review={thread} locale={locale} />
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      {reviews.page && reviews.page.rows.length === 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          {reviews.page.next
            ? m.public_read_sparse()
            : reviews.first
              ? m.entitlements_page_empty()
              : questionId
                ? m.review_rating_no_links()
                : m.thread_review_mine_empty()}
        </p>
      ) : null}
      <ReviewPageControls {...reviews} label={label} />
    </div>
  );
}
