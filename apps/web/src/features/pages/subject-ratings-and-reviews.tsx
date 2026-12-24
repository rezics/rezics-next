import { useContext, useId, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { ReadingDomainContext } from './reading-overview';
import { SubjectRatingContext } from './book-ratings-authoring';
import { OverviewContext } from './overview-context';
import { OverviewSection } from './overview-section';
import { RatingControlContext } from './subject-ratings-view';
import { WorkRatings } from './work-ratings';
import { WorkRatingSourcesProvider } from './work-rating-sources';

function RatingInvitation({
  locale,
  rating,
  invitation,
}: {
  locale: string;
  rating: ReactNode;
  invitation?: ReactNode;
}) {
  const headingId = useId();
  const options = { locale: locale as never };
  const literary = useContext(ReadingDomainContext) === 'book';
  if (!rating && !invitation) return null;
  return (
    <OverviewSection
      id="book-ratings-and-reviews"
      data-slot="book-ratings-authoring"
      tabIndex={-1}
      headingId={headingId}
      title={literary ? m.subject_book_ratings_authoring({}, options) : m.work_ratings_title({}, options)}
      className="scroll-mt-32"
      action={
        <div
          data-slot="book-ratings-actions"
          className="flex min-w-0 max-w-full flex-wrap items-center gap-x-4 gap-y-2"
        >
          {rating && <div className="min-w-0 max-w-full">{rating}</div>}
          {invitation}
        </div>
      }
    />
  );
}

/** The mounted review window supplies the invitation, the return address and the published rows together. */
export function SubjectRatingsAndReviews({
  subjectId,
  locale,
  invitation,
  linkedReviewPlace,
  children,
}: {
  subjectId: string;
  locale: string;
  invitation?: ReactNode;
  linkedReviewPlace?: string | undefined;
  children?: ReactNode;
}) {
  const domain = useContext(ReadingDomainContext);
  const rating = useContext(SubjectRatingContext);
  const page = useContext(OverviewContext);
  const realm = page?.realm;
  const body = (
    <div data-slot="subject-ratings-and-reviews" className="min-w-0 space-y-6 empty:hidden sm:space-y-8">
      <RatingInvitation locale={locale} rating={rating} invitation={invitation} />
      {domain && (
        <RatingControlContext value={null}>
          <WorkRatings
            key={JSON.stringify([subjectId, realm, locale])}
            subjectId={subjectId}
            domain={domain}
            locale={locale}
            realm={realm}
            reviewsHref={page?.reviewsHref}
            underReviewHeading={Boolean(rating || invitation)}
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
