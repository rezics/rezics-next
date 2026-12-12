import { useCallback, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { threadLocation } from './thread-href';
import { readOwnRatingReviews } from './review-vote-read';
import { ReviewPageControls, useReviewPage } from './review-page';

type Props = { subjectId: string; questionId: string; locale: string };

export function OwnRatingReviews(props: Props) {
  return <OwnRatingReviewPage key={JSON.stringify([props.subjectId, props.questionId])} {...props} />;
}

function OwnRatingReviewPage({ subjectId, questionId, locale }: Props) {
  const [enabled, setEnabled] = useState(false);
  const reviews = useReviewPage(
    enabled,
    useCallback(
      (cursor, signal) =>
        readOwnRatingReviews({
          data: { subjectId, questionId, ...(cursor ? { cursor } : {}) },
          signal,
        }),
      [subjectId, questionId],
    ),
  );
  return (
    <div className="mt-4 space-y-2" aria-busy={reviews.pending}>
      {reviews.page?.rows.length ? (
        <ul className="space-y-2">
          {reviews.page.rows.map((thread) => (
            <li key={thread.id}>
              <a
                className="block text-sm wrap-anywhere underline underline-offset-4"
                href={threadLocation(locale, thread)}
              >
                {thread.title ?? m.thread_review_existing()}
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
              : m.review_rating_no_links()}
        </p>
      ) : null}
      {!enabled ? (
        <Button
          variant="outline"
          type="button"
          className="h-auto min-h-10 max-w-full whitespace-normal wrap-anywhere"
          onClick={() => setEnabled(true)}
        >
          {m.review_rating_find_links()}
        </Button>
      ) : null}
      <ReviewPageControls {...reviews} label={m.review_rating_find_links()} />
    </div>
  );
}
