import { useId, useLayoutEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useThreadCreationVisit } from './thread-creation-lifetime';
import { STANDARD_QUESTION_ID, selectedVoteCitation, type CurrentReviewVote } from './review-vote';
import { useSession } from '../session/query';
import { useOperationAdmission } from '../kernel/exposure';
import { useSubjectPersonalReader } from '../features/pages/subject-personal-reader';
import { subjectRatingQuery } from '../features/pages/subject-queries';
import { SubjectRatingControl } from '../features/pages/rating-control';
import { isStarRating } from '../features/pages/book-rating-stars';
import { ratingTargetGrain } from '@rezics/definitions/rating-target';
import { citationScore } from './review-rating-display';

export function ReviewRating({
  subjectId,
  subjectType,
  citation,
  disabled,
  full,
  onChange,
  onPendingChange,
}: {
  subjectId: string;
  subjectType: string | undefined;
  citation: CurrentReviewVote | undefined;
  disabled: boolean;
  full: boolean;
  onChange: (vote: CurrentReviewVote | undefined) => void;
  onPendingChange: (pending: boolean) => void;
}) {
  const id = useId();
  const session = useSession();
  const locale = getLocale();
  const visit = useThreadCreationVisit();
  const admission = useOperationAdmission('rating.vote_get');
  const enabled =
    session.state === 'signed-in' &&
    !!session.csrfToken &&
    session.subject === visit.lifetime?.accountId &&
    admission === 'available' &&
    visit.isCurrent();
  const query = useQuery({ ...subjectRatingQuery(subjectId, locale, 'question'), enabled });
  const source = query.data?.question;
  const question =
    source?.kind === 'ready' && source.value.grain === 'work' && isStarRating(source.value) ? source.value : undefined;
  const {
    binding,
    ownRating: own,
    ownRatingRetry,
  } = useSubjectPersonalReader({
    session,
    subjectId,
    locale,
    view: 'review',
    enabled,
    includeOwnRating: true,
  });
  // A receipt or an optimistic score has no authoritative revision to disclose.
  const vote =
    own?.kind === 'ready' && !own.provisional && own.units !== null && own.revision !== undefined
      ? { questionId: STANDARD_QUESTION_ID, units: own.units, revision: own.revision }
      : null;
  const [lastIncluded, setLastIncluded] = useState<CurrentReviewVote>();
  const checked =
    enabled &&
    !!question &&
    !!vote &&
    citation?.questionId === vote.questionId &&
    citation.revision === vote.revision &&
    citation.units === vote.units;
  useLayoutEffect(() => {
    if (citation && !checked && !disabled) onChange(undefined);
  }, [citation, checked, disabled, onChange]);
  // Existing citations use their own vote read. Only a known work can open the score editor.
  const work = ratingTargetGrain(subjectType) === 'work';
  if (!enabled || (!work && !vote)) return null;
  if (!question)
    return query.isFetching ? null : (
      <Button type="button" variant="ghost" disabled={disabled} onClick={() => void query.refetch()}>
        {m.thread_review_vote_retry()}
      </Button>
    );
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1" inert={disabled}>
      <div id={`${id}-score`} className="min-w-0">
        {work ? (
          <SubjectRatingControl
            subjectId={subjectId}
            locale={locale}
            returnTo=""
            session={session.state}
            question={question}
            own={own}
            ownRatingRetry={ownRatingRetry}
            {...(binding ? { binding } : {})}
            inDialog
            hideQuestionLabel
            reviewComposer={{ isEditable: visit.isEditable, onPendingChange }}
          />
        ) : (
          vote && citationScore(vote, undefined, locale)
        )}
      </div>
      {vote && (
        <>
          <Field
            orientation="horizontal"
            data-disabled={disabled || full}
            className="w-auto min-w-0 gap-3 rounded-lg bg-muted/40 px-3 text-sm"
          >
            <Checkbox
              id={`${id}-consent`}
              aria-labelledby={`${id}-label`}
              aria-describedby={`${id}-score ${id}-privacy`}
              checked={checked}
              disabled={disabled || full}
              onCheckedChange={(next) => {
                if (!binding?.isCurrent() || !visit.isEditable()) return;
                const included = selectedVoteCitation(vote, next === true);
                setLastIncluded(included);
                onChange(included);
              }}
            />
            <FieldLabel
              id={`${id}-label`}
              htmlFor={`${id}-consent`}
              className="min-h-11 min-w-0 cursor-pointer items-center text-start wrap-anywhere"
            >
              {m.review_rating_include()}
            </FieldLabel>
          </Field>
          <FieldDescription
            id={`${id}-privacy`}
            className={checked ? 'min-w-0 basis-full text-start wrap-anywhere' : 'sr-only'}
          >
            {m.thread_review_details_citation_help()}
          </FieldDescription>
        </>
      )}
      {!checked &&
        vote &&
        lastIncluded &&
        (vote.revision !== lastIncluded.revision || vote.units !== lastIncluded.units) && (
          <p className="basis-full text-sm text-muted-foreground" role="status">
            {m.review_rating_changed()}
          </p>
        )}
    </div>
  );
}
