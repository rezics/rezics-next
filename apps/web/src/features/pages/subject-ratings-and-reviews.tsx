import { useContext, useId, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { ReadingDomainContext } from './reading-overview';
import { SubjectRatingContext } from './book-ratings-authoring';
import { OverviewContext } from './overview-context';
import { headingClass } from './overview-section';
import { RatingControlContext } from './subject-ratings-view';
import { WorkRatings } from './work-ratings';
import { WorkRatingSourcesProvider } from './work-rating-sources';

/** The mounted review window supplies the invitation, the return address and the published rows together. */
export function SubjectRatingsAndReviews({
  subjectId,
  locale,
  invitation,
  ratings,
  linkedReviewPlace,
  reviewCount,
  children,
}: {
  subjectId: string;
  locale: string;
  invitation?: ReactNode;
  ratings?: ReactNode;
  reviewCount?: string | undefined;
  linkedReviewPlace?: string | undefined;
  children?: ReactNode;
}) {
  const domain = useContext(ReadingDomainContext);
  const headingId = useId();
  const options = { locale: locale as never };
  const showHeading = Boolean(useContext(SubjectRatingContext) || invitation);
  const page = useContext(OverviewContext);
  const realm = page?.realm;
  const body = (
    <div data-slot="subject-ratings-and-reviews" className="min-w-0 space-y-6 empty:hidden sm:space-y-8">
      {showHeading && (
        <section
          id="book-ratings-and-reviews"
          data-slot="book-ratings-authoring"
          aria-labelledby={headingId}
          tabIndex={-1}
          className="flex min-w-0 scroll-mt-32 flex-wrap items-center justify-between gap-x-4 gap-y-2"
        >
          <h2 id={headingId} className={headingClass + ' max-sm:text-xl'}>
            {domain === 'book' ? m.subject_book_ratings_authoring({}, options) : m.work_ratings_title({}, options)}
          </h2>
          {invitation}
        </section>
      )}
      {ratings}
      {domain && (
        <RatingControlContext value={null}>
          <WorkRatings
            key={JSON.stringify([subjectId, realm, locale])}
            subjectId={subjectId}
            domain={domain}
            locale={locale}
            realm={realm}
            reviewsHref={page?.reviewsHref}
            underReviewHeading={showHeading}
            reviewCount={reviewCount}
            linkedReviewPlace={linkedReviewPlace}
          />
        </RatingControlContext>
      )}
      {children}
    </div>
  );
  return domain ? (
    <WorkRatingSourcesProvider subjectId={subjectId} locale={locale} domain={domain} realm={realm}>
      {body}
    </WorkRatingSourcesProvider>
  ) : (
    body
  );
}
