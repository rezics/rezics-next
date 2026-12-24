import { useCallback, useEffect, useId, useState } from 'react';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { citationLabel, citationScore, type ReviewRatingQuestionChoice } from './review-rating-display';
import { readCurrentReviewVote, readReviewRatingChoices, readReviewRatingQuestion } from './review-vote-read';
import { STANDARD_QUESTION_ID, isCurrentReviewVoteUnavailable } from './review-vote';
import type { VoteCitation } from './post-writes';
import { useThreadCreationVisit } from './thread-creation-lifetime';
import { ReviewPageControls, useReviewPage } from './review-page';

type Choice = { id: string; label: string; scale?: ReviewRatingQuestionChoice['scale']; realmId?: string };

function useDirectory(source: 'realms' | 'questions', realmId: string, enabled: boolean) {
  return useReviewPage(
    enabled,
    useCallback(
      (cursor, signal) =>
        readReviewRatingChoices({
          data: { source, ...(realmId ? { realmId } : {}), ...(cursor ? { cursor } : {}) },
          signal,
        }),
      [source, realmId],
    ),
  );
}

type Props = {
  subjectId: string;
  realmId?: string;
  value: readonly VoteCitation[];
  onChange: (value: VoteCitation[]) => void;
  disabled?: boolean;
  standardElsewhere?: boolean;
  limit?: number;
  initialQuestions?: readonly ReviewRatingQuestionChoice[];
};

export function ReviewRatingSelection(props: Props) {
  const [open, setOpen] = useState(false);
  const [realm, setRealm] = useState(props.realmId ?? '');
  const [chosenRealm, setChosenRealm] = useState<Choice>();
  const [labels, setLabels] = useState<Record<string, ReviewRatingQuestionChoice>>(() =>
    Object.fromEntries(props.initialQuestions?.map((q) => [q.id, q]) ?? []),
  );
  const selectedIds = JSON.stringify(props.value.map((vote) => vote.questionId));
  useEffect(() => {
    if (props.disabled) return;
    const abort = new AbortController();
    const ids: string[] = JSON.parse(selectedIds);
    void Promise.all(
      ids
        .filter((id) => !labels[id] || (labels[id].realmId && !labels[id].realmLabel))
        .map(async (questionId) => {
          try {
            const question = await readReviewRatingQuestion({ data: { questionId }, signal: abort.signal });
            if (question && !abort.signal.aborted) setLabels((previous) => ({ ...previous, [question.id]: question }));
          } catch {
            /* Keep the selected snapshot when current metadata is unavailable. */
          }
        }),
    );
    return () => abort.abort();
  }, [selectedIds, props.disabled]);

  const scopes = useDirectory('realms', '', open && !props.disabled);
  const realmOnPage = scopes.page?.rows.find((row) => row.id === realm);
  const currentRealm = realmOnPage ?? chosenRealm;
  const visit = useThreadCreationVisit();
  const current = () => !props.disabled && visit.isEditable();
  function select(vote: VoteCitation, question: ReviewRatingQuestionChoice) {
    if (!current() || question.retired || vote.questionId !== question.id) return;
    const existing = props.value.findIndex((item) => item.questionId === vote.questionId);
    if (existing < 0 && props.value.length >= (props.limit ?? 5)) return;
    if (existing >= 0 && props.value[existing]!.revision >= vote.revision) return;
    setLabels((previous) => ({ ...previous, [vote.questionId]: question }));
    props.onChange(
      existing < 0 ? [...props.value, vote] : props.value.map((item, i) => (i === existing ? vote : item)),
    );
  }

  const id = useId();
  return (
    <div className="space-y-3">
      {props.value.length ? (
        <ul className="space-y-2">
          {props.value.map((vote) => (
            <li key={vote.questionId} className="min-w-0">
              <div className="flex items-center justify-between gap-3">
                <span className="min-w-0 break-words text-sm">
                  {citationLabel(
                    labels[vote.questionId],
                    vote.questionId === STANDARD_QUESTION_ID ? m.review_rating_global() : m.thread_provenance_rating(),
                  )}{' '}
                  ·{' '}
                  {citationScore(vote, labels[vote.questionId], getLocale()) ??
                    m.discussion_provenance_details_rating_units({ units: String(vote.units) })}
                </span>
                <Button
                  className="ui-control-sm"
                  variant="ghost"
                  size="sm"
                  type="button"
                  disabled={props.disabled}
                  onClick={() => {
                    if (current()) props.onChange(props.value.filter((row) => row.questionId !== vote.questionId));
                  }}
                >
                  {m.review_rating_remove()}
                </Button>
              </div>
              {!props.disabled ? (
                <CitationCheck
                  key={JSON.stringify([props.subjectId, vote.units, vote.revision])}
                  subjectId={props.subjectId}
                  selected={vote}
                  onReplace={select}
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <Button
        className="ui-control h-auto min-h-11 max-w-full whitespace-normal"
        variant="outline"
        type="button"
        disabled={props.disabled}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          if (current()) setOpen(!open);
        }}
      >
        {props.standardElsewhere ? m.review_rating_cite_others() : m.review_rating_choose()}
      </Button>
      {open ? (
        <div id={id} className="space-y-3 border-s-2 ps-3">
          <label className="grid gap-1 text-sm">
            {m.review_rating_source()}
            <NativeSelect
              value={realm}
              disabled={props.disabled}
              onChange={(event) => {
                const id = event.target.value;
                setRealm(id);
                setChosenRealm(scopes.page?.rows.find((row) => row.id === id));
              }}
            >
              <NativeSelectOption value="">{m.review_rating_global()}</NativeSelectOption>
              {realm && !realmOnPage ? (
                <NativeSelectOption value={realm}>
                  {currentRealm?.label ?? m.review_rating_board_realm()}
                </NativeSelectOption>
              ) : null}
              {scopes.page?.rows.map((row) => (
                <NativeSelectOption key={row.id} value={row.id}>
                  {row.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
          {props.disabled ? null : <ReviewPageControls {...scopes} label={m.review_rating_source()} />}
          <QuestionSelection
            key={realm}
            {...props}
            realm={realm}
            realmLabel={currentRealm?.label}
            onSelect={select}
          />
          <a
            className="text-sm underline underline-offset-4"
            href={`/${getLocale()}/library/ratings`}
            target="_blank"
            rel="noreferrer"
          >
            {m.library_my_ratings_heading()}
          </a>
        </div>
      ) : null}
    </div>
  );
}

function CitationCheck({
  subjectId,
  selected,
  onReplace,
}: {
  subjectId: string;
  selected: VoteCitation;
  onReplace: (vote: VoteCitation, question: ReviewRatingQuestionChoice) => void;
}) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<{ question: ReviewRatingQuestionChoice; vote: VoteCitation | null } | null>();
  const { questionId } = selected;
  useEffect(() => {
    if (!open) return;
    const abort = new AbortController();
    const signal = abort.signal;
    void Promise.all([
      readReviewRatingQuestion({ data: { questionId }, signal }),
      readCurrentReviewVote({ data: { subjectId, questionId }, signal }),
    ]).then(
      ([question, vote]) => {
        if (signal.aborted) return;
        setResult(question && !isCurrentReviewVoteUnavailable(vote) ? { question, vote } : null);
      },
      () => {
        if (!signal.aborted) setResult(null);
      },
    );
    return () => abort.abort();
  }, [open, subjectId, questionId]);

  const vote = result?.vote;
  const score = vote && citationScore(vote, result?.question, getLocale());
  return (
    <details
      className="text-sm"
      onToggle={(event) => {
        if (!event.currentTarget.open) setResult(undefined);
        setOpen(event.currentTarget.open);
      }}
    >
      <NativeDisclosureSummary className="min-h-10 cursor-pointer content-center underline underline-offset-4">
        {m.library_my_ratings_review_original()}
      </NativeDisclosureSummary>
      {open ? (
        <div className="space-y-1 py-2" role="status">
          {result?.question.retired ? <p>{m.subject_community_retired_question()}</p> : null}
          {result === undefined ? (
            <p>{m.subject_rating_control_reading()}</p>
          ) : !result ? (
            <p>{m.library_my_ratings_review_failed()}</p>
          ) : !vote ? (
            <p>{m.library_my_ratings_review_missing()}</p>
          ) : vote.units === selected.units && vote.revision === selected.revision ? (
            <p>{m.review_rating_matches()}</p>
          ) : score ? (
            <>
              <p>{m.library_my_ratings_review_current({ value: score })}</p>
              <p>
                {m.review_rating_revisions({ before: String(selected.revision), after: String(vote.revision) })}
              </p>
              {!result.question.retired && vote.revision > selected.revision ? (
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control"
                  onClick={() => onReplace(vote, result.question)}
                >
                  {m.review_rating_replace()}
                </Button>
              ) : null}
            </>
          ) : (
            <p>{m.rating_population_unavailable()}</p>
          )}
        </div>
      ) : null}
    </details>
  );
}

function QuestionSelection({
  subjectId,
  realm,
  value,
  limit = 5,
  disabled,
  standardElsewhere,
  realmLabel,
  onSelect,
}: Props & {
  realm: string;
  realmLabel?: string | undefined;
  onSelect: (vote: VoteCitation, question: ReviewRatingQuestionChoice) => void;
}) {
  const options = useDirectory('questions', realm, !disabled);
  const [chosen, setChosen] = useState<Choice>();
  const [attempt, setAttempt] = useState(0);
  const [read, setRead] = useState<{ id: string; vote: VoteCitation | null; failed: boolean }>();
  const choices = options.page?.rows.filter((row) => !standardElsewhere || row.id !== STANDARD_QUESTION_ID) ?? [];
  const fixed = realm && !options.first && !options.page?.next && choices.length === 1 ? choices[0] : undefined;
  const choiceOnPage = choices.find((row) => row.id === chosen?.id);
  const choice = fixed ?? choiceOnPage ?? chosen;
  const selected = value.find((row) => row.questionId === choice?.id);
  useEffect(() => {
    if (!choice || disabled) return;
    const abort = new AbortController();
    setRead(undefined);
    void readCurrentReviewVote({ data: { subjectId, questionId: choice.id }, signal: abort.signal })
      .then((vote) => {
        if (abort.signal.aborted) return;
        setRead({
          id: choice.id,
          vote: vote && !isCurrentReviewVoteUnavailable(vote) ? vote : null,
          failed: isCurrentReviewVoteUnavailable(vote),
        });
      })
      .catch(() => {
        if (!abort.signal.aborted) setRead({ id: choice.id, vote: null, failed: true });
      });
    return () => abort.abort();
  }, [choice?.id, subjectId, disabled, attempt, selected?.revision]);
  const question = choice?.scale
    ? {
        id: choice.id,
        label: choice.label,
        scale: choice.scale,
        ...(choice.realmId ? { realmId: choice.realmId } : {}),
        ...(choice.realmId && realmLabel ? { realmLabel } : {}),
      }
    : undefined;
  const current = !disabled && read && choice && read.id === choice.id ? read : null;
  return (
    <div className="space-y-2">
      {fixed ? (
        <p className="text-sm font-medium">{fixed.label}</p>
      ) : (
        <label className="grid gap-1 text-sm">
          {m.home_question_label()}
          <NativeSelect
            value={chosen?.id ?? ''}
            disabled={disabled}
            onChange={(event) => setChosen(choices.find((row) => row.id === event.target.value))}
          >
            <NativeSelectOption value="">{m.review_rating_choose()}</NativeSelectOption>
            {chosen && !choiceOnPage ? <NativeSelectOption value={chosen.id}>{chosen.label}</NativeSelectOption> : null}
            {choices.map((row) => (
              <NativeSelectOption key={row.id} value={row.id}>
                {row.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
      )}
      {disabled ? null : <ReviewPageControls {...options} label={m.home_question_label()} />}
      {choice && !current && !disabled ? <p role="status">{m.subject_rating_control_reading()}</p> : null}
      {current?.failed ? (
        <p role="alert">{m.thread_review_vote_read_failed()}</p>
      ) : current && !current.vote ? (
        <p role="status">{m.library_my_ratings_review_missing()}</p>
      ) : null}
      {current?.vote && question ? (
        <Button
          className="ui-control"
          type="button"
          disabled={
            disabled ||
            (!selected && value.length >= limit) ||
            (selected !== undefined && selected.revision >= current.vote.revision)
          }
          onClick={() => {
            if (current.vote) onSelect(current.vote, question);
          }}
        >
          {m.review_rating_cite({ units: citationScore(current.vote, question, getLocale())! })}
        </Button>
      ) : null}
      {choice ? (
        <Button
          type="button"
          variant="link"
          disabled={disabled}
          aria-disabled={!current}
          className="ui-control"
          onClick={() => {
            if (!current) return;
            setRead(undefined);
            setAttempt((n) => n + 1);
          }}
        >
          {current?.failed ? m.thread_review_vote_retry() : m.library_my_ratings_review_original()}
        </Button>
      ) : null}
    </div>
  );
}
