import { useEffect, useId, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { citationLabel, citationScore, type ReviewRatingQuestionChoice } from './review-rating-display';
import { readCurrentReviewVote, readReviewRatingChoices, readReviewRatingQuestion } from './review-vote-read';
import { STANDARD_QUESTION_ID, isCurrentReviewVoteUnavailable } from './review-vote';
import type { VoteCitation } from './post-writes';
import { useThreadCreationVisit } from './thread-creation-lifetime';

type Choice = { id: string; label: string; scale?: ReviewRatingQuestionChoice['scale']; realmId?: string };

function useDirectory(source: 'realms' | 'questions', realmId: string, enabled: boolean) {
  const [cursor, setCursor] = useState<string>();
  const [page, setPage] = useState<{ rows: Choice[]; next: string | null } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const abort = new AbortController();
    setFailed(false);
    void readReviewRatingChoices({
      data: { source, ...(realmId ? { realmId } : {}), ...(cursor ? { cursor } : {}) },
      signal: abort.signal,
    })
      .then((reply) => {
        if (!abort.signal.aborted)
          setPage((previous) => ({
            rows: [
              ...new Map(
                [...(cursor ? (previous?.rows ?? []) : []), ...reply.rows].map((row) => [row.id, row]),
              ).values(),
            ],
            next: reply.next,
          }));
      })
      .catch(() => {
        if (!abort.signal.aborted) setFailed(true);
      });
    return () => abort.abort();
  }, [source, realmId, cursor, enabled, attempt]);
  return {
    page,
    failed,
    more: () => {
      if (page?.next) setCursor(page.next);
    },
    retry: () => setAttempt((n) => n + 1),
  };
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
            <NativeSelect value={realm} disabled={props.disabled} onChange={(event) => setRealm(event.target.value)}>
              <NativeSelectOption value="">{m.review_rating_global()}</NativeSelectOption>
              {props.realmId && !scopes.page?.rows.some((row) => row.id === props.realmId) ? (
                <NativeSelectOption value={props.realmId}>{m.review_rating_board_realm()}</NativeSelectOption>
              ) : null}
              {scopes.page?.rows.map((row) => (
                <NativeSelectOption key={row.id} value={row.id}>
                  {row.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
          {scopes.page?.next ? (
            <Button variant="link" type="button" onClick={scopes.more}>
              {m.review_rating_more()}
            </Button>
          ) : null}
          {scopes.failed ? (
            <Button variant="link" type="button" onClick={scopes.retry}>
              {m.thread_review_vote_retry()}
            </Button>
          ) : null}
          <QuestionSelection
            key={realm}
            {...props}
            realm={realm}
            realmLabel={scopes.page?.rows.find((row) => row.id === realm)?.label}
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
  const [questionId, setQuestionId] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [read, setRead] = useState<{ id: string; vote: VoteCitation | null; failed: boolean }>();
  const choices = options.page?.rows.filter((row) => !standardElsewhere || row.id !== STANDARD_QUESTION_ID) ?? [];
  const fixed = realm && choices.length === 1 ? choices[0] : undefined;
  const choice = fixed ?? choices.find((row) => row.id === questionId);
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
          <NativeSelect value={questionId} disabled={disabled} onChange={(event) => setQuestionId(event.target.value)}>
            <NativeSelectOption value="">{m.review_rating_choose()}</NativeSelectOption>
            {choices.map((row) => (
              <NativeSelectOption key={row.id} value={row.id}>
                {row.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
      )}
      {options.page?.next ? (
        <Button variant="link" type="button" onClick={options.more}>
          {m.review_rating_more()}
        </Button>
      ) : null}
      {options.failed ? (
        <Button type="button" variant="link" onClick={options.retry}>
          {m.thread_review_vote_retry()}
        </Button>
      ) : null}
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
