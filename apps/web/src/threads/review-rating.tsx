import { useId, useLayoutEffect, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useThreadCreationVisit } from './thread-creation-lifetime';
import { selectedVoteCitation, type CurrentReviewVote } from './review-vote';
import { useSession } from '../session/query';
import { useReviewScore } from '../features/pages/review-score';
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
  const score = useReviewScore({
    session,
    subjectId,
    subjectType,
    locale,
    accountId: visit.lifetime?.accountId,
    isCurrent: visit.isCurrent,
    isEditable: visit.isEditable,
    onPendingChange,
  });
  const vote = score?.kind === 'ready' ? score.vote : null;
  const [lastIncluded, setLastIncluded] = useState<CurrentReviewVote>();
  const checked =
    !!vote &&
    citation?.questionId === vote.questionId &&
    citation.revision === vote.revision &&
    citation.units === vote.units;
  useLayoutEffect(() => {
    if (citation && !checked && !disabled) onChange(undefined);
  }, [citation, checked, disabled, onChange]);
  if (!score) return null;
  if (score.kind === 'retry')
    return (
      <Button type="button" variant="ghost" disabled={disabled} onClick={score.retry}>
        {m.thread_review_vote_retry()}
      </Button>
    );
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1 @min-[21rem]:gap-x-3" inert={disabled}>
      <div id={`${id}-score`} className="min-w-0">
        {score.editor ?? (vote && citationScore(vote, undefined, locale))}
      </div>
      {vote && (
        <>
          <Field
            orientation="horizontal"
            data-disabled={disabled || full}
            className="w-auto min-w-0 gap-2 rounded-lg bg-muted/40 px-1 text-sm @min-[21rem]:gap-3 @min-[21rem]:px-3"
          >
            <Checkbox
              id={`${id}-consent`}
              aria-labelledby={`${id}-label`}
              aria-describedby={`${id}-score ${id}-privacy`}
              checked={checked}
              disabled={disabled || full}
              onCheckedChange={(next) => {
                if (!score.canInclude()) return;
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
