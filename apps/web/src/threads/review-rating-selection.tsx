import { useCallback, useEffect, useId, useState } from 'react';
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
  const id = useId();
  return (
    <div className="space-y-3">
      {props.value.length ? (
        <ul className="space-y-2">
          {props.value.map((vote) => (
            <li className="flex min-w-0 items-center justify-between gap-3" key={vote.questionId}>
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
            </li>
          ))}
        </ul>
      ) : null}
      <Button
        variant="outline"
        type="button"
        disabled={props.disabled}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          if (current()) setOpen(!open);
        }}
      >
        {m.review_rating_choose()}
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
            onSelect={(vote, question) => {
              if (!current()) return;
              const existing = props.value.findIndex((item) => item.questionId === vote.questionId);
              if (existing < 0 && props.value.length >= (props.limit ?? 5)) return;
              setLabels((previous) => ({ ...previous, [vote.questionId]: question }));
              props.onChange(
                existing < 0 ? [...props.value, vote] : props.value.map((item, i) => (i === existing ? vote : item)),
              );
            }}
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
  }, [choice?.id, subjectId, disabled, attempt]);
  const question = choice?.scale
    ? {
        id: choice.id,
        label: choice.label,
        scale: choice.scale,
        ...(choice.realmId ? { realmId: choice.realmId } : {}),
        ...(choice.realmId && realmLabel ? { realmLabel } : {}),
      }
    : undefined;
  const current = read && choice && read.id === choice.id ? read : null;
  const selected = value.find((row) => row.questionId === choice?.id);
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
      {current?.failed ? (
        <p role="alert">{m.thread_review_vote_read_failed()}</p>
      ) : current && !current.vote ? (
        <p role="status">{m.library_my_ratings_review_missing()}</p>
      ) : null}
      {current?.vote && question ? (
        <Button
          type="button"
          disabled={
            disabled ||
            (!selected && value.length >= limit) ||
            (selected?.units === current.vote.units && selected?.revision === current.vote.revision)
          }
          onClick={() => {
            if (current.vote) onSelect(current.vote, question);
          }}
        >
          {m.review_rating_cite({ units: citationScore(current.vote, question, getLocale())! })}
        </Button>
      ) : null}
      {choice ? (
        <Button type="button" variant="link" disabled={disabled} onClick={() => setAttempt((n) => n + 1)}>
          {m.library_my_ratings_review_original()}
        </Button>
      ) : null}
    </div>
  );
}
