import { createContext, useContext, useId, type ReactNode } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '@rezics/ui/shadcn/avatar';
import { m } from '../../paraglide/messages.js';
import { coverSrc } from '../../media/cover-src';
import { BookRatingStars } from './book-rating-stars';
import { OverviewSection } from './overview-section';
import { SubjectRatingControl } from './rating-control';
import { useSubjectCommunityReading } from './subject-community-lifetime';
import { communityRegionReturnTo } from './subject-community-navigation';
import { BookWriteReviewLink, SubjectCommunityContext, useSubjectCommunity } from './subject-community-view';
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
function ReaderPortrait({ src }: { src?: string | undefined }) {
  return (
    <Avatar aria-hidden="true" className="size-20 after:hidden">
      {src && <AvatarImage src={src} alt="" loading="lazy" />}
      <AvatarFallback className="overflow-hidden bg-muted text-muted-foreground">
        <svg viewBox="0 0 80 80" fill="currentColor" className="size-full" aria-hidden="true">
          <circle cx="40" cy="26" r="14" />
          <path d="M10 74c1-14 7-24 17-30l13 6 13-6c10 6 16 16 17 30z" />
          <g stroke="var(--muted)" strokeWidth="3" strokeLinejoin="round">
            <path d="M40 51Q30 43 15 43v24q15 0 25 8 10-8 25-8V43q-15 0-25 8Z" />
            <path d="M40 51v24" />
          </g>
        </svg>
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
  if (!reading.available || !ready || entry?.state !== 'current') return;
  const reader = community?.reader;
  const guest =
    personal?.session === 'signed-out' && !reader && (entry.action === 'allowed' || entry.action === 'sign-in');
  const member = personal?.session === 'signed-in' && !!reader && entry.action === 'allowed';
  if (!member && !guest) return;
  const regionalReturn = communityRegionReturnTo({
    currentHref: returnTo,
    locale,
    id: reviewNode ?? 'reviews',
    subjectId,
    kind: 'review',
    paged: false,
    region: ready,
  });
  const author = member && reader ? community?.authors?.[reader] : undefined;
  const avatar =
    author && author.state !== 'deleted' && author.id === reader && 'avatar' in author ? author.avatar : null;
  const variant = avatar?.variants.find((item) => item.format === 'webp' && item.width >= 80) ?? avatar?.variants[0];
  return {
    guest,
    portrait: avatar && variant ? coverSrc(avatar.media, variant.format, variant.width) : undefined,
    placeId: ready.context.place.id,
    returnTo: regionalReturn,
    current: guest ? reading.isCurrent : reading.privateActionsCurrent,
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

export function BookPersonalRating() {
  return useContext(BookRatingContext);
}

export function BookRatingsAuthoring(props: BookRatingsAuthoringProps) {
  const headingId = useId();
  const options = { locale: props.locale as never };
  const review = useBookReviewEntry(props);
  const rating = useContext(BookRatingContext);
  if (!rating && !review) return null;
  return (
    <OverviewSection
      id="book-ratings-and-reviews"
      data-slot="book-ratings-authoring"
      tabIndex={-1}
      headingId={headingId}
      title={m.subject_book_ratings_authoring({}, options)}
      headingClassName="font-work-title text-3xl leading-tight sm:text-[2rem]"
      className="mx-auto w-full max-w-[43.75rem] scroll-mt-24 space-y-0"
    >
      <div className="flex min-w-0 flex-col items-center gap-5 py-9 text-center sm:gap-6 sm:py-12">
        <ReaderPortrait src={review?.portrait} />
        <h3 className="font-work-title text-3xl leading-tight font-semibold tracking-tight text-balance wrap-anywhere sm:text-4xl">
          {m.subject_book_review_prompt({}, options)}
        </h3>
        <div
          data-slot="book-ratings-actions"
          className="flex w-full min-w-0 flex-wrap items-start justify-center gap-x-12 gap-y-5"
        >
          {rating && <div className="w-60 min-w-0 max-w-full [--book-star-size:2.25rem]">{rating}</div>}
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
