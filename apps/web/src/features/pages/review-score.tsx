import { ratingTargetGrain } from '@rezics/definitions/rating-target';
import { useQuery } from '@tanstack/react-query';
import { useOperationAdmission } from '../../kernel/exposure';
import type { BrowserSession } from '../../session';
import { isStarRating } from './book-rating-stars';
import { SubjectRatingControl } from './rating-control';
import { useSubjectPersonalReader } from './subject-personal-reader';
import { subjectRatingQuery } from './subject-queries';
import { QUESTION } from './subject-ratings-ids';

/** Keep private answer recovery and editing on the same lease. Only a confirmed vote can be cited. */
export function useReviewScore(input: {
  session: BrowserSession;
  subjectId: string;
  subjectType: string | undefined;
  locale: string;
  accountId: string | undefined;
  isCurrent: () => boolean;
  isEditable: () => boolean;
  onPendingChange: (pending: boolean) => void;
}) {
  const { session, subjectId, subjectType, locale, isEditable, onPendingChange } = input;
  const admission = useOperationAdmission('rating.vote_get');
  const enabled =
    session.state === 'signed-in' &&
    !!session.csrfToken &&
    session.subject === input.accountId &&
    admission === 'available' &&
    input.isCurrent();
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
    includePreferences: false,
  });
  const vote =
    own?.kind === 'ready' && !own.provisional && own.units !== null && own.revision !== undefined
      ? { questionId: QUESTION, units: own.units, revision: own.revision }
      : null;
  // A missing or different grain still permits citing an independently admitted answer.
  const work = ratingTargetGrain(subjectType) === 'work';
  if (!enabled || (!work && !vote)) return null;
  if (!question) return query.isFetching ? null : { kind: 'retry' as const, retry: () => void query.refetch() };
  return {
    kind: 'ready' as const,
    vote,
    canInclude: () => !!vote && binding?.isCurrent() === true && isEditable(),
    editor: work ? (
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
        reviewComposer={{ isEditable, onPendingChange }}
      />
    ) : null,
  };
}
