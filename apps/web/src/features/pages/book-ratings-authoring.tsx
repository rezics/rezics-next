import { createContext, useContext, type ReactNode } from 'react';
import { BookRatingStars, CoverRatingContext } from './book-rating-stars';
import { SubjectRatingControl } from './rating-control';
import { suppliedRatingSources } from './subject-ratings';
import {
  RatingControlContext,
  RatingSourceStatus,
  RatingsContext,
  RatingsPreviewContext,
  RatingsRecoveryContext,
} from './subject-ratings-view';

export const SubjectRatingContext = createContext<ReactNode>(null);

/** The cover and the reviews share one command lifetime, including retries and reader changes. */
export function BookRatingProvider({
  subjectId,
  locale,
  returnTo,
  children,
}: {
  subjectId: string;
  locale: string;
  returnTo: string;
  children: ReactNode;
}) {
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
    return <SubjectRatingContext.Provider value={content}>{children}</SubjectRatingContext.Provider>;
  };
  if (!personal) return render(null);
  return (
    <SubjectRatingControl
      bookStars
      hideQuestionLabel
      question={question?.kind === 'ready' ? question.value : undefined}
      locale={locale}
      own={personal.own}
      ownRatingRetry={personal.ownRatingRetry}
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
  return <CoverRatingContext value>{useContext(SubjectRatingContext)}</CoverRatingContext>;
}
