import { ratingTargetGrain } from '@rezics/definitions/rating-target';
import { createContext, useContext, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { CoverRatingContext } from './book-rating-stars';
import { SubjectRatingControl } from './rating-control';
import { suppliedRatingSources } from './subject-ratings';
import {
  RatingSourceStatus,
  RatingsContext,
  RatingsPreviewContext,
  RatingsRecoveryContext,
} from './subject-ratings-view';
import { RatingControlContext } from './rating-control-context';
import { BookPrivacyRatingContext } from '../../library/subject-entry-state-review/rating';

export const SubjectRatingContext = createContext<ReactNode>(null);

/** The Subject owns one personal rating and its recovery across tab changes. */
export function BookRatingProvider({
  subjectId,
  subjectType,
  locale,
  children,
  onDialogComplete,
}: {
  onDialogComplete?: () => void;
  subjectId: string;
  subjectType: string;
  locale: string;
  children: ReactNode;
}) {
  const native = useContext(RatingsContext);
  const preview = useContext(RatingsPreviewContext);
  const control = useContext(RatingControlContext);
  const recover = useContext(RatingsRecoveryContext);
  const personal = control?.subjectId === subjectId && control.locale === locale ? control : undefined;
  const surface = (editor: ReactNode, overall?: number) => (
    <SubjectRatingContext.Provider value={editor}>
      <BookPrivacyRatingContext.Provider
        value={
          subjectType === 'schema:Book' && editor && personal?.binding && personal.session === 'signed-in'
            ? {
                subjectId,
                subjectType,
                locale,
                editor,
                // The bound control withholds overall while a save is unresolved.
                audience: overall !== undefined && personal.own?.kind === 'ready' ? personal.own.audience : undefined,
              }
            : null
        }
      >
        {children}
      </BookPrivacyRatingContext.Provider>
    </SubjectRatingContext.Provider>
  );
  const data = preview === undefined ? native : preview;
  // A host without a rating source has no request to wait for. Explicit failures still render.
  if (data === undefined || ratingTargetGrain(subjectType) !== 'work') return surface(null);
  const question = data ? ('figures' in data ? suppliedRatingSources(data) : data).question : undefined;
  const render = (rating: ReactNode, overall?: number) => {
    const editor = rating ?? (
      <p className="text-center text-sm text-muted-foreground wrap-anywhere" role="status">
        {question?.kind === 'idle'
          ? m.subject_rating_control_preparing({}, { locale: locale as never })
          : m.subject_rating_control_unavailable({}, { locale: locale as never })}
      </p>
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
          {editor}
        </RatingSourceStatus>
      ) : (
        editor
      );
    return surface(content, overall);
  };
  if (!personal) return render(null);
  return (
    <SubjectRatingControl
      inDialog={!onDialogComplete}
      onDialogComplete={onDialogComplete}
      hideQuestionLabel
      question={question?.kind === 'ready' && question.value.grain === 'work' ? question.value : undefined}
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
