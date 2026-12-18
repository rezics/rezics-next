import { createContext, useContext, useId, type ReactNode } from 'react';
import { UserRound } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@rezics/ui/shadcn/avatar';
import { m } from '../../paraglide/messages.js';
import { coverSrc } from '../../media/cover-src';
import { ReadingDomainContext } from './reading-overview';
import { BookRatingStars } from './book-rating-stars';
import { OverviewSection } from './overview-section';
import { SubjectRatingControl } from './rating-control';
import { useSubjectCommunityReading } from './subject-community-lifetime';
import { communityRegionReturnTo } from './subject-community-navigation';
import {
  bookReviewEntry,
  BookWriteReviewLink,
  SubjectCommunityContext,
  useSubjectCommunity,
} from './subject-community-view';
import { suppliedRatingSources } from './subject-ratings';
import {
  RatingControlContext,
  RatingSourceStatus,
  RatingsContext,
  RatingsPreviewContext,
  RatingsRecoveryContext,
} from './subject-ratings-view';

type BookRatingsAuthoringProps = {
  subjectId: string;
  locale: string;
  returnTo: string;
  reviewNode?: string | undefined;
};

/** Public identity already admitted by the community read. Never request a profile for this prompt. */
function ReviewerPortrait({ src, literary }: { src?: string | undefined; literary: boolean }) {
  return (
    <Avatar aria-hidden="true" className="size-14 after:hidden">
      {src && <AvatarImage src={src} alt="" loading="lazy" />}
      <AvatarFallback className="overflow-hidden bg-muted text-muted-foreground">
        {literary ? (
          <svg viewBox="0 0 80 80" fill="currentColor" className="size-full" aria-hidden="true">
            <circle cx="40" cy="26" r="14" />
            <path d="M10 74c1-14 7-24 17-30l13 6 13-6c10 6 16 16 17 30z" />
            <g stroke="var(--muted)" strokeWidth="3" strokeLinejoin="round">
              <path d="M40 51Q30 43 15 43v24q15 0 25 8 10-8 25-8V43q-15 0-25 8Z" />
              <path d="M40 51v24" />
            </g>
          </svg>
        ) : (
          <UserRound className="size-8" aria-hidden="true" />
        )}
      </AvatarFallback>
    </Avatar>
  );
}

function useBookReviewEntry({ subjectId, locale, returnTo, reviewNode }: BookRatingsAuthoringProps) {
  const control = useContext(RatingControlContext);
  const personal = control?.subjectId === subjectId && control.locale === locale ? control : undefined;
  const community = useContext(SubjectCommunityContext);
  const region = useSubjectCommunity('review', reviewNode)?.region;
  const ready = region?.state === 'ready' && region.context?.subjectId === subjectId ? region : undefined;
  const entry = ready?.entry;
  const descriptor = JSON.stringify([subjectId, locale, returnTo, reviewNode, ready?.request, entry]);
  const reading = useSubjectCommunityReading({
    source: community?.sourceKey ?? descriptor,
    reader: community?.reader ?? null,
    queryKey: community?.queryKey,
    descriptor,
  });
  if (!reading.available || !ready || (personal?.session !== 'signed-in' && personal?.session !== 'signed-out')) return;
  const reader = community?.reader ?? null;
  if (reader && personal.session !== 'signed-in') return;
  const invitation = bookReviewEntry(ready, reader, personal.session === 'signed-in');
  if (!invitation) return;
  const regionalReturn = communityRegionReturnTo({
    currentHref: returnTo,
    locale,
    id: reviewNode ?? 'reviews',
    subjectId,
    kind: 'review',
    paged: false,
    region: ready,
  });
  const author = reader ? community?.authors?.[reader] : undefined;
  const avatar =
    author && author.state !== 'deleted' && author.id === reader && 'avatar' in author ? author.avatar : null;
  const variant = avatar?.variants.find((item) => item.format === 'webp' && item.width >= 56) ?? avatar?.variants[0];
  return {
    ...invitation,
    portrait: avatar && variant ? coverSrc(avatar.media, variant.format, variant.width) : undefined,
    returnTo: regionalReturn,
    current: reader ? reading.privateActionsCurrent : reading.isCurrent,
  };
}

const BookRatingContext = createContext<ReactNode>(null);

/** The cover and the reviews share one command lifetime, including retries and reader changes. */
export function BookRatingProvider({
  subjectId,
  locale,
  returnTo,
  children,
}: Pick<BookRatingsAuthoringProps, 'subjectId' | 'locale' | 'returnTo'> & { children: ReactNode }) {
  const native = useContext(RatingsContext);
  const preview = useContext(RatingsPreviewContext);
  const control = useContext(RatingControlContext);
  const recover = useContext(RatingsRecoveryContext);
  const personal = control?.subjectId === subjectId && control.locale === locale ? control : undefined;
  const data = preview === undefined ? native : preview;
  const question = data ? ('figures' in data ? suppliedRatingSources(data) : data).question : undefined;
  const render = (rating: ReactNode) => {
    const stars = rating ?? (
      <BookRatingStars
        state={{ kind: !question || question.kind === 'idle' ? 'unknown' : 'unavailable' }}
        locale={locale}
        returnTo={returnTo}
      />
    );
    const content =
      question && question.kind !== 'idle' ? (
        <RatingSourceStatus
          showLabel={false}
          source="question"
          locale={locale}
          outcome={question}
          owner={{ subject: subjectId }}
          retry={recover ? () => recover('question') : undefined}
        >
          {stars}
        </RatingSourceStatus>
      ) : (
        stars
      );
    return <BookRatingContext.Provider value={content}>{children}</BookRatingContext.Provider>;
  };
  if (!personal) return render(null);
  return (
    <SubjectRatingControl
      bookStars
      hideQuestionLabel
      question={question?.kind === 'ready' ? question.value : undefined}
      locale={locale}
      own={personal.own}
      returnTo={personal.returnTo}
      session={personal.session}
      subjectId={subjectId}
      render={render}
      {...(personal.binding ? { binding: personal.binding } : {})}
      {...(personal.result !== undefined
        ? { initialResult: personal.result }
        : personal.failure
          ? { initialFailure: true }
          : {})}
    />
  );
}

export const DetailRatingInvitation = createContext<ReactNode>(null);

export function BookPersonalRating() {
  return useContext(BookRatingContext);
}

export function BookRatingsAuthoring(props: BookRatingsAuthoringProps) {
  const headingId = useId();
  const options = { locale: props.locale as never };
  const review = useBookReviewEntry(props);
  const rating = useContext(BookRatingContext);
  const literary = useContext(ReadingDomainContext) === 'book';
  if (!rating && !review) return null;
  return (
    <OverviewSection
      id="book-ratings-and-reviews"
      data-slot="book-ratings-authoring"
      tabIndex={-1}
      headingId={headingId}
      title={literary ? m.subject_book_ratings_authoring({}, options) : m.work_ratings_title({}, options)}
      className="scroll-mt-32"
    >
      <div className="flex min-w-0 flex-col items-center gap-3 text-center">
        <ReviewerPortrait src={review?.portrait} literary={literary} />
        <h3 className="text-xl leading-snug font-semibold tracking-tight text-balance wrap-anywhere sm:text-2xl">
          {literary ? m.subject_book_review_prompt({}, options) : m.work_review_prompt({}, options)}
        </h3>
        <div
          data-slot="book-ratings-actions"
          className="flex w-full min-w-0 flex-wrap items-center justify-center gap-x-7 gap-y-4"
        >
          {rating && <div className="w-60 min-w-0 max-w-full">{rating}</div>}
          {review && (
            <BookWriteReviewLink
              subjectId={props.subjectId}
              locale={props.locale}
              placeId={review.placeId}
              returnTo={review.returnTo}
              guest={review.guest}
              current={review.current}
            />
          )}
        </div>
      </div>
    </OverviewSection>
  );
}
