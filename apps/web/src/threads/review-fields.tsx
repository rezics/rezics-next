import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { coverSrc } from '../media/cover-src';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { selectedReviewSubject } from './review-policy';
import {
  STANDARD_QUESTION_ID,
  CURRENT_REVIEW_VOTE_UNAVAILABLE,
  isCurrentReviewVoteUnavailable,
  selectedVoteCitation,
  type CurrentReviewVote,
  type CurrentReviewVoteReadResult,
} from './review-vote';
import { contentSubjectPreset, searchContentSubjects } from './content-subject-search';
import { useThreadCreationVisit } from './thread-creation-lifetime';
import { useQuery } from '@tanstack/react-query';
import { useSession } from '../session/query';
import { useOperationAdmission } from '../kernel/exposure';
import { useSubjectPersonalReader } from '../features/pages/subject-personal-reader';
import { subjectRatingQuery } from '../features/pages/subject-queries';
import { SubjectRatingControl } from '../features/pages/rating-control';
import { bookStarUnits } from '../features/pages/book-rating-stars';
import { readCurrentReviewVote } from './review-vote-read';

export { STANDARD_QUESTION_ID } from './review-vote';
export type { CurrentReviewVote } from './review-vote';

export { readCurrentReviewVote } from './review-vote-read';

async function readReviewVote(subjectId: string): Promise<CurrentReviewVoteReadResult> {
  try {
    return await readCurrentReviewVote({ data: { subjectId } });
  } catch {
    return CURRENT_REVIEW_VOTE_UNAVAILABLE;
  }
}

export function ReviewFields({
  ...props
}: {
  initialSubjectId?: string;
  initialSubjectTitle?: string;
  disabled?: boolean;
  searchScope?: string;
  onSubjectChange: (subjectId: string | null) => void;
  onVoteCitationChange?: (citation: CurrentReviewVote | undefined) => void;
}) {
  return <ReviewFieldsVisit key={props.searchScope} {...props} />;
}

function ReviewFieldsVisit({
  initialSubjectId,
  initialSubjectTitle,
  disabled = false,
  searchScope,
  onSubjectChange,
  onVoteCitationChange,
}: {
  initialSubjectId?: string;
  initialSubjectTitle?: string;
  disabled?: boolean;
  searchScope?: string;
  onSubjectChange: (subjectId: string | null) => void;
  onVoteCitationChange?: (citation: CurrentReviewVote | undefined) => void;
}) {
  const detailsId = useId();
  const [subject, setSubject] = useState<EntityPickerSubject | null>(() =>
    initialSubjectId ? contentSubjectPreset(initialSubjectId, initialSubjectTitle ?? m.thread_review_subject()) : null,
  );
  const [readVote, setReadVote] = useState<{ subjectId: string; result: CurrentReviewVoteReadResult } | null>(null);
  const [citingVote, setCitingVote] = useState(false);
  const [refreshingVote, setRefreshingVote] = useState(false);
  const visit = useThreadCreationVisit();
  const readGeneration = useRef(0);
  const refreshToken = useRef<object | null>(null);
  const selectedSubject = useRef<string | null>(subject?.id ?? null);
  const visitRef = useRef(visit);
  const disabledRef = useRef(disabled);
  const onVoteCitationChangeRef = useRef(onVoteCitationChange);
  selectedSubject.current = subject?.id ?? null;
  visitRef.current = visit;
  disabledRef.current = disabled;
  onVoteCitationChangeRef.current = onVoteCitationChange;
  const result = readVote && readVote.subjectId === subject?.id ? readVote.result : undefined;
  const vote = result && !isCurrentReviewVoteUnavailable(result) ? result : null;
  const unavailable = result !== undefined && isCurrentReviewVoteUnavailable(result);

  const current = () => visitRef.current.isCurrent();
  const editable = () => !disabledRef.current && visitRef.current.isEditable();

  useEffect(() => {
    const generation = ++readGeneration.current;
    let active = true;
    refreshToken.current = null;
    setRefreshingVote(false);
    setReadVote(null);
    setCitingVote(false);
    if (editable()) {
      onVoteCitationChangeRef.current?.(undefined);
    }
    if (!subject) return () => void (active = false);
    // Keep the invocation behind a visit and subject check so queued effects cannot start an obsolete read.
    void Promise.resolve().then(async () => {
      if (
        !active ||
        readGeneration.current !== generation ||
        selectedSubject.current !== subject.id ||
        !current() ||
        !editable()
      )
        return;
      const value = await readReviewVote(subject.id);
      if (
        active &&
        readGeneration.current === generation &&
        selectedSubject.current === subject.id &&
        current() &&
        editable()
      )
        setReadVote({ subjectId: subject.id, result: value });
    });
    return () => {
      active = false;
      if (readGeneration.current === generation) readGeneration.current++;
    };
  }, [subject?.id, searchScope, visit.ticket]);

  function chooseSubject(items: EntityPickerSubject[]) {
    if (!editable()) return;
    const next = items[0] ?? null;
    if (next?.id === subject?.id) {
      setSubject(next);
      onSubjectChange(selectedReviewSubject(items));
      return;
    }
    readGeneration.current++;
    refreshToken.current = null;
    setRefreshingVote(false);
    setReadVote(null);
    setCitingVote(false);
    setSubject(next);
    onSubjectChange(selectedReviewSubject(items));
    onVoteCitationChange?.(undefined);
  }

  function toggleCitation(checked: boolean) {
    if (!editable() || !current() || refreshToken.current) return;
    setCitingVote(checked);
    onVoteCitationChange?.(selectedVoteCitation(vote, checked));
  }

  async function refreshCurrentVote() {
    const subjectId = subject?.id;
    if (!subjectId || result === undefined || citingVote || !editable() || !current() || refreshToken.current) return;
    const generation = ++readGeneration.current;
    const token = {};
    refreshToken.current = token;
    setRefreshingVote(true);
    const value = await readReviewVote(subjectId);
    if (
      refreshToken.current === token &&
      readGeneration.current === generation &&
      selectedSubject.current === subjectId &&
      current() &&
      editable()
    )
      setReadVote({ subjectId, result: value });
    if (refreshToken.current === token) {
      refreshToken.current = null;
      setRefreshingVote(false);
    }
  }

  const noRating = result === null;
  return (
    <section className="flex min-w-0 flex-col gap-3" aria-labelledby={`${detailsId}-heading`}>
      <h2 id={`${detailsId}-heading`} className="text-base font-medium [overflow-wrap:anywhere]">
        {m.thread_review_details_heading()}
      </h2>
      <EntityPicker
        label={m.thread_review_subject()}
        search={searchContentSubjects}
        src={coverSrc}
        value={subject ? [subject] : []}
        disabled={disabled}
        onValueChange={chooseSubject}
      />
      {subject ? (
        <p data-slot="review-selected-subject" className="min-w-0 text-sm [overflow-wrap:anywhere]">
          {m.thread_review_details_selected_subject({ title: subject.title })}
        </p>
      ) : null}
      {noRating || unavailable ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          {noRating ? <p role="status">{m.thread_review_vote_none()}</p> : null}
          {unavailable ? <p role="alert">{m.thread_review_vote_read_failed()}</p> : null}
          {unavailable ? (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="ui-control-sm"
              aria-busy={refreshingVote}
              disabled={disabled || refreshingVote || !current() || !editable()}
              onClick={() => void refreshCurrentVote()}
            >
              {m.thread_review_vote_retry()}
            </Button>
          ) : null}
        </div>
      ) : null}
      {vote ? (
        <Citation vote={vote} citingVote={citingVote} disabled={disabled || refreshingVote} onChange={toggleCitation} />
      ) : null}
    </section>
  );
}

function Citation({
  vote,
  citingVote,
  compact = false,
  disabled,
  onChange,
}: {
  vote: CurrentReviewVote;
  citingVote: boolean;
  compact?: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  const locale = getLocale();
  const detailsId = useId();
  return (
    <Field data-disabled={disabled} className="min-w-0 gap-0 rounded-lg bg-muted/40 text-sm">
      <div className="flex min-w-0 items-center gap-3 px-3">
        <Checkbox
          id={`${detailsId}-cite-vote`}
          aria-labelledby={`${detailsId}-citation-label`}
          aria-describedby={`${detailsId}-citation-help`}
          className="mt-0.5"
          checked={citingVote}
          disabled={disabled}
          onCheckedChange={(checked) => onChange(checked === true)}
        />
        <FieldLabel
          id={`${detailsId}-citation-label`}
          htmlFor={`${detailsId}-cite-vote`}
          className="min-w-0 w-full min-h-11 cursor-pointer items-center gap-3 text-start has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring"
        >
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            {compact
              ? m.review_rating_include()
              : m.thread_review_cite_vote({
                  score: new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(vote.units / 2),
                })}
          </span>
        </FieldLabel>
      </div>
      <FieldDescription
        id={`${detailsId}-citation-help`}
        className={citingVote ? 'min-w-0 px-3 pb-3 text-start [overflow-wrap:anywhere]' : 'sr-only'}
      >
        {m.thread_review_details_citation_help()}
      </FieldDescription>
    </Field>
  );
}

export function ReviewRating({
  subjectId,
  citation,
  disabled,
  full,
  onChange,
  onPendingChange,
}: {
  subjectId: string;
  citation: CurrentReviewVote | undefined;
  disabled: boolean;
  full: boolean;
  onChange: (vote: CurrentReviewVote | undefined) => void;
  onPendingChange: (pending: boolean) => void;
}) {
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
    source?.kind === 'ready' && source.value.grain === 'work' && bookStarUnits(source.value) ? source.value : undefined;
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
    enabled && !!question && !!vote && citation?.revision === vote.revision && citation.units === vote.units;
  useLayoutEffect(() => {
    if (citation && !checked && !disabled) onChange(undefined);
  }, [citation, checked, disabled, onChange]);
  if (!enabled) return null;
  if (!question)
    return query.isFetching ? null : (
      <Button type="button" variant="ghost" disabled={disabled} onClick={() => void query.refetch()}>
        {m.thread_review_vote_retry()}
      </Button>
    );
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1" inert={disabled}>
      <div className="min-w-0">
        <SubjectRatingControl
          subjectId={subjectId}
          locale={locale}
          returnTo=""
          session={session.state}
          question={question}
          own={own}
          ownRatingRetry={ownRatingRetry}
          {...(binding ? { binding } : {})}
          bookStars
          hideQuestionLabel
          reviewComposer={{ isEditable: visit.isEditable, onPendingChange }}
        />
      </div>
      {vote && (
        <div className="min-w-0">
          <Citation
            vote={vote}
            compact
            citingVote={checked}
            disabled={disabled || full}
            onChange={(next) => {
              if (!binding?.isCurrent() || !visit.isEditable()) return;
              const included = selectedVoteCitation(vote, next);
              setLastIncluded(included);
              onChange(included);
            }}
          />
        </div>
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
