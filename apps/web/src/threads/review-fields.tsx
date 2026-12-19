import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { useEffect, useId, useRef, useState } from 'react';
import { coverSrc } from '../media/cover-src';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { selectedReviewSubject } from './review-policy';
import {
  CURRENT_REVIEW_VOTE_UNAVAILABLE,
  isCurrentReviewVoteUnavailable,
  selectedVoteCitation,
  type CurrentReviewVote,
  type CurrentReviewVoteReadResult,
} from './review-vote';
import { contentSubjectPreset, searchContentSubjects } from './content-subject-search';
import { useThreadCreationVisit } from './thread-creation-lifetime';
import { ReviewRatingSelection } from './review-rating-selection';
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
  fixedSubject?: boolean;
  searchScope?: string;
  realmId?: string;
  onVoteCitationsChange?: (citations: CurrentReviewVote[]) => void;
  onSubjectChange: (subjectId: string | null) => void;
  onVoteCitationChange?: (citation: CurrentReviewVote | undefined) => void;
}) {
  return <ReviewFieldsVisit key={props.searchScope} {...props} />;
}

function ReviewFieldsVisit({
  initialSubjectId,
  initialSubjectTitle,
  disabled = false,
  fixedSubject = false,
  searchScope,
  onSubjectChange,
  onVoteCitationChange,
  realmId,
  onVoteCitationsChange,
}: {
  initialSubjectId?: string;
  initialSubjectTitle?: string;
  disabled?: boolean;
  fixedSubject?: boolean;
  searchScope?: string;
  realmId?: string;
  onVoteCitationsChange?: (citations: CurrentReviewVote[]) => void;
  onSubjectChange: (subjectId: string | null) => void;
  onVoteCitationChange?: (citation: CurrentReviewVote | undefined) => void;
}) {
  const detailsId = useId();
  const [subject, setSubject] = useState<EntityPickerSubject | null>(() =>
    initialSubjectId ? contentSubjectPreset(initialSubjectId, initialSubjectTitle ?? m.thread_review_subject()) : null,
  );
  const [readVote, setReadVote] = useState<{ subjectId: string; result: CurrentReviewVoteReadResult } | null>(null);
  const [extra, setExtra] = useState<CurrentReviewVote[]>([]);
  const [citingVote, setCitingVote] = useState(false);
  const [refreshingVote, setRefreshingVote] = useState(false);
  const visit = useThreadCreationVisit();
  const readGeneration = useRef(0);
  const refreshToken = useRef<object | null>(null);
  const selectedSubject = useRef<string | null>(subject?.id ?? null);
  const visitRef = useRef(visit);
  const disabledRef = useRef(disabled);
  const onVoteCitationChangeRef = useRef(onVoteCitationChange);
  const onVoteCitationsChangeRef = useRef(onVoteCitationsChange);
  selectedSubject.current = subject?.id ?? null;
  visitRef.current = visit;
  disabledRef.current = disabled;
  onVoteCitationChangeRef.current = onVoteCitationChange;
  onVoteCitationsChangeRef.current = onVoteCitationsChange;
  const result = readVote && readVote.subjectId === subject?.id ? readVote.result : undefined;
  const vote = result && !isCurrentReviewVoteUnavailable(result) ? result : null;
  const unavailable = result !== undefined && isCurrentReviewVoteUnavailable(result);
  const locale = getLocale();

  const current = () => visitRef.current.isCurrent();
  const editable = () => !disabledRef.current && visitRef.current.isEditable();

  useEffect(() => {
    const generation = ++readGeneration.current;
    let active = true;
    refreshToken.current = null;
    setRefreshingVote(false);
    setReadVote(null);
    setCitingVote(false);
    setExtra([]);
    if (editable()) {
      onVoteCitationChangeRef.current?.(undefined);
      onVoteCitationsChangeRef.current?.([]);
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
    setExtra([]);
    setSubject(next);
    onSubjectChange(selectedReviewSubject(items));
    onVoteCitationChange?.(undefined);
    onVoteCitationsChange?.([]);
  }

  function toggleCitation(checked: boolean) {
    if (!editable() || !current() || refreshToken.current) return;
    setCitingVote(checked);
    onVoteCitationChange?.(selectedVoteCitation(vote, checked));
    onVoteCitationsChange?.(checked && vote ? [vote, ...extra] : extra);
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

  const noRating = result === null && !extra.length;
  const showRefresh = unavailable || (onVoteCitationsChange && result !== undefined && !citingVote);
  return (
    <section className="flex min-w-0 flex-col gap-3" aria-labelledby={`${detailsId}-heading`}>
      <h2 id={`${detailsId}-heading`} className="text-base font-medium [overflow-wrap:anywhere]">
        {m.thread_review_details_heading()}
      </h2>
      {!fixedSubject && (
        <EntityPicker
          label={m.thread_review_subject()}
          search={searchContentSubjects}
          src={coverSrc}
          value={subject ? [subject] : []}
          disabled={disabled}
          onValueChange={chooseSubject}
        />
      )}
      {subject && !fixedSubject ? (
        <p data-slot="review-selected-subject" className="min-w-0 text-sm [overflow-wrap:anywhere]">
          {m.thread_review_details_selected_subject({ title: subject.title })}
        </p>
      ) : null}
      {noRating || showRefresh ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          {noRating ? <p role="status">{m.thread_review_vote_none()}</p> : null}
          {unavailable ? <p role="alert">{m.thread_review_vote_read_failed()}</p> : null}
          {showRefresh ? (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="ui-control-sm"
              aria-busy={refreshingVote}
              disabled={disabled || refreshingVote || !current() || !editable()}
              onClick={() => void refreshCurrentVote()}
            >
              {unavailable ? m.thread_review_vote_retry() : m.thread_review_refresh_rating()}
            </Button>
          ) : null}
        </div>
      ) : null}
      {vote ? (
        <Field data-disabled={disabled} className="min-w-0 gap-0 rounded-lg bg-muted/40 text-sm">
          <div className="flex min-w-0 items-center gap-3 px-3">
            <Checkbox
              id={`${detailsId}-cite-vote`}
              aria-labelledby={`${detailsId}-citation-label`}
              aria-describedby={`${detailsId}-citation-help`}
              className="mt-0.5"
              checked={citingVote}
              disabled={disabled || refreshingVote || (!citingVote && extra.length >= 5)}
              onCheckedChange={(checked) => toggleCitation(checked === true)}
            />
            <FieldLabel
              id={`${detailsId}-citation-label`}
              htmlFor={`${detailsId}-cite-vote`}
              className="min-w-0 w-full min-h-11 cursor-pointer items-start gap-3 text-start has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring"
            >
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {m.thread_review_cite_vote({
                  score: new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(vote.units / 2),
                })}
              </span>
            </FieldLabel>
          </div>
          <FieldDescription
            id={`${detailsId}-citation-help`}
            className="min-w-0 px-3 pb-3 text-start [overflow-wrap:anywhere]"
          >
            {m.thread_review_details_citation_help()}
          </FieldDescription>
        </Field>
      ) : null}
      {subject && onVoteCitationsChange ? (
        <ReviewRatingSelection
          key={subject.id}
          subjectId={subject.id}
          {...(realmId ? { realmId } : {})}
          standardElsewhere
          value={extra}
          disabled={disabled}
          limit={citingVote ? 4 : 5}
          onChange={(next) => {
            if (!editable() || !current()) return;
            setExtra(next);
            onVoteCitationsChange(citingVote && vote ? [vote, ...next] : next);
          }}
        />
      ) : null}
    </section>
  );
}
