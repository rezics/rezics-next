import { ratingTargetGrain } from '@rezics/definitions/rating-target';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowDown } from 'lucide-react';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { BookRatingQuestions, CoverRatingContext } from './book-rating-stars';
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

/** The Subject owns one personal rating and its recovery across tab changes. */
export function BookRatingProvider({
  subjectId,
  subjectType,
  locale,
  children,
}: {
  subjectId: string;
  subjectType: string;
  locale: string;
  children: ReactNode;
}) {
  const native = useContext(RatingsContext);
  const preview = useContext(RatingsPreviewContext);
  const control = useContext(RatingControlContext);
  const recover = useContext(RatingsRecoveryContext);
  const [first, register] = useState<HTMLHeadingElement | null>(null);
  const surface = (editor: ReactNode, overall?: number) => (
    <BookRatingQuestions value={subjectType === 'schema:Book' ? { subjectId, locale, overall, first, register } : null}>
      <SubjectRatingContext.Provider value={editor}>{children}</SubjectRatingContext.Provider>
    </BookRatingQuestions>
  );
  const personal = control?.subjectId === subjectId && control.locale === locale ? control : undefined;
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
      inDialog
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

export function BookPersonalRating({ showRatings }: { showRatings?: () => void }) {
  const questions = useContext(BookRatingQuestions);
  const rating = useContext(SubjectRatingContext);
  const first = questions?.first;
  return (
    <CoverRatingContext value>
      {rating}
      {showRatings && questions && first && (
        <Button
          type="button"
          variant="link"
          className="ui-control h-auto min-w-0 gap-1 px-1 text-sm whitespace-normal wrap-anywhere"
          onClick={(event) => {
            // A different local tab can be active while the cover stays visible.
            const origin = event.currentTarget;
            const focused = origin.ownerDocument.activeElement;
            if (first.closest('[hidden], [inert]')) showRatings();
            requestAnimationFrame(() => {
              const active = origin.ownerDocument.activeElement;
              if (active !== focused && active !== origin.ownerDocument.body) return;
              if (!origin.isConnected || !first.isConnected || first.closest('[hidden], [inert]')) return;
              first.focus({ preventScroll: true });
              first.scrollIntoView({ block: 'center', behavior: 'instant' });
            });
          }}
        >
          {m.work_rating_questions({}, { locale: questions.locale as never })}
          <ArrowDown aria-hidden className="size-4 shrink-0" />
        </Button>
      )}
    </CoverRatingContext>
  );
}
