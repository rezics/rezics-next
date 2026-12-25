import { useCallback, useEffect, useId, useRef, useState, type ReactElement } from 'react';
import { ChevronDown } from 'lucide-react';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { citationScore, type ReviewRatingQuestionChoice } from './review-rating-display';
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
  expectedReader: string;
  subjectId: string;
  realmId?: string;
  value: readonly VoteCitation[];
  onChange: (value: VoteCitation[]) => void;
  disabled?: boolean;
  standard?: ReactElement;
  limit?: number;
  published?: readonly VoteCitation[];
  initialQuestions?: readonly ReviewRatingQuestionChoice[];
};

export function ReviewRatingSelection(props: Props) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const selectedRows = useRef<HTMLUListElement>(null);
  function focusSelection(questionId?: string) {
    requestAnimationFrame(() => {
      const button = opener.current;
      if (!button || button.disabled || (document.activeElement !== document.body && document.activeElement !== button))
        return;
      const row = questionId
        ? selectedRows.current?.querySelector<HTMLElement>(`[data-selected-question="${questionId}"]`)
        : null;
      (row ?? button).focus();
    });
  }
  const [realm, setRealm] = useState(props.realmId ?? '');
  const [chosenRealm, setChosenRealm] = useState<Choice>();
  const [labels, setLabels] = useState<Record<string, ReviewRatingQuestionChoice>>(() =>
    Object.fromEntries(props.initialQuestions?.map((q) => [q.id, q]) ?? []),
  );
  // Current question metadata cannot supply a historical scale for a published citation.
  function selectedScore(vote: VoteCitation) {
    const recorded = props.published?.some(
      (old) => old.questionId === vote.questionId && old.revision === vote.revision && old.units === vote.units,
    );
    return (
      citationScore(vote, recorded ? undefined : labels[vote.questionId], getLocale()) ??
      m.discussion_provenance_details_rating_units({ units: new Intl.NumberFormat(getLocale()).format(vote.units) })
    );
  }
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
    setOpen(false);
    setLabels((previous) => ({ ...previous, [vote.questionId]: question }));
    focusSelection(vote.questionId);
    props.onChange(
      existing < 0 ? [...props.value, vote] : props.value.map((item, i) => (i === existing ? vote : item)),
    );
  }

  const id = useId();
  return (
    <fieldset className={props.standard ? 'min-w-0 space-y-2' : 'mb-4 min-w-0 space-y-2'}>
      <legend className="text-sm font-medium">
        {props.standard ? m.review_rating_optional() : m.review_rating_draft()}
      </legend>
      <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1">
        {props.standard}
        <Button
          ref={opener}
          className="ui-control h-auto min-h-11 max-w-full scroll-my-28 gap-1 px-1 whitespace-normal"
          variant="ghost"
          type="button"
          disabled={props.disabled}
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onClick={() => {
            if (current()) setOpen(!open);
          }}
        >
          {props.standard ? m.review_rating_cite_others() : m.review_rating_choose()}
          <ChevronDown aria-hidden="true" className={open ? 'size-4 rotate-180' : 'size-4'} />
        </Button>
      </div>
      {props.value.length ? (
        <ul ref={selectedRows} className="divide-y border-y">
          {props.value.map((vote) => (
            <li key={vote.questionId} className="min-w-0 py-1">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3 text-sm">
                  <strong className="shrink-0 font-semibold tabular-nums">{selectedScore(vote)}</strong>
                  <div className="min-w-0 wrap-anywhere">
                    <bdi
                      data-selected-question={vote.questionId}
                      tabIndex={-1}
                      className="block scroll-my-28 rounded-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      {labels[vote.questionId]?.label ||
                        (vote.questionId === STANDARD_QUESTION_ID
                          ? m.review_rating_global()
                          : m.thread_provenance_rating())}
                    </bdi>
                    {labels[vote.questionId]?.realmLabel ? (
                      <bdi className="block text-muted-foreground">{labels[vote.questionId]?.realmLabel}</bdi>
                    ) : null}
                  </div>
                </div>
                <Button
                  className="ui-control-sm"
                  variant="ghost"
                  size="sm"
                  type="button"
                  disabled={props.disabled}
                  onClick={() => {
                    if (!current()) return;
                    props.onChange(props.value.filter((row) => row.questionId !== vote.questionId));
                    focusSelection();
                  }}
                >
                  {m.review_rating_remove()}
                </Button>
              </div>
              {!props.disabled ? (
                <CitationCheck
                  key={JSON.stringify([props.subjectId, vote.units, vote.revision])}
                  subjectId={props.subjectId}
                  expectedReader={props.expectedReader}
                  selected={vote}
                  onReplace={select}
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {open ? (
        <div
          id={id}
          className="min-w-0 space-y-3 border-s-2 ps-3"
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || event.nativeEvent.isComposing || !current()) return;
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
            opener.current?.focus();
          }}
        >
          <p className="text-sm text-muted-foreground">{m.review_rating_readers()}</p>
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
          <QuestionSelection key={realm} {...props} realm={realm} realmLabel={currentRealm?.label} onSelect={select} />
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
    </fieldset>
  );
}

function CitationCheck({
  expectedReader,
  subjectId,
  selected,
  onReplace,
}: {
  subjectId: string;
  expectedReader: string;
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
      readCurrentReviewVote({ data: { expectedReader, subjectId, questionId }, signal }),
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
  }, [open, expectedReader, subjectId, questionId]);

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
          ) : vote.revision < selected.revision ||
            (vote.revision === selected.revision && vote.units !== selected.units) ? (
            <p>{m.library_my_ratings_review_failed()}</p>
          ) : vote.revision === selected.revision ? (
            <>
              <p>{m.review_rating_matches()}</p>
              {score && questionId !== STANDARD_QUESTION_ID && <p>{m.review_rating_saved({ value: score })}</p>}
            </>
          ) : score ? (
            <>
              <p>{m.review_rating_saved({ value: score })}</p>
              {vote.units === selected.units && (
                <p>{m.review_rating_revisions({ before: String(selected.revision), after: String(vote.revision) })}</p>
              )}
              {!result.question.retired && vote.revision > selected.revision ? (
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control h-auto min-h-11 max-w-full whitespace-normal"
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
  expectedReader,
  subjectId,
  realm,
  value,
  limit = 5,
  disabled,
  standard,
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
  const choices = options.page?.rows.filter((row) => !standard || row.id !== STANDARD_QUESTION_ID) ?? [];
  const fixed = realm && !options.first && !options.page?.next && choices.length === 1 ? choices[0] : undefined;
  const choiceOnPage = choices.find((row) => row.id === chosen?.id);
  const choice = fixed ?? choiceOnPage ?? chosen;
  const selected = value.find((row) => row.questionId === choice?.id);
  useEffect(() => {
    if (!choice || disabled || selected) return;
    const abort = new AbortController();
    setRead(undefined);
    void readCurrentReviewVote({ data: { expectedReader, subjectId, questionId: choice.id }, signal: abort.signal })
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
  }, [choice?.id, expectedReader, subjectId, disabled, attempt, selected?.revision]);
  const question = choice?.scale
    ? {
        id: choice.id,
        label: choice.label,
        scale: choice.scale,
        ...(choice.realmId ? { realmId: choice.realmId } : {}),
        ...(choice.realmId && realmLabel ? { realmLabel } : {}),
      }
    : undefined;
  const current = !disabled && !selected && read && choice && read.id === choice.id ? read : null;
  return (
    <div className="space-y-2">
      {!choice && options.page && !choices.length ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.review_rating_page_empty()}
        </p>
      ) : fixed ? (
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
      {choice && !selected && !current && !disabled ? <p role="status">{m.subject_rating_control_reading()}</p> : null}
      {current?.failed ? (
        <p role="alert">{m.thread_review_vote_read_failed()}</p>
      ) : current && !current.vote ? (
        <p role="status">{m.library_my_ratings_review_missing()}</p>
      ) : null}
      {selected ? (
        <p role="status" className="text-sm font-medium">
          {m.review_rating_included()}
        </p>
      ) : current?.vote && question ? (
        <Button
          className="ui-control h-auto min-h-11 max-w-full whitespace-normal"
          type="button"
          disabled={disabled || value.length >= limit}
          onClick={() => {
            if (current.vote) onSelect(current.vote, question);
          }}
        >
          {m.review_rating_cite({ units: citationScore(current.vote, question, getLocale())! })}
        </Button>
      ) : null}
      {choice && !selected ? (
        <Button
          type="button"
          variant="link"
          disabled={disabled}
          aria-disabled={!current}
          className="ui-control h-auto min-h-11 max-w-full whitespace-normal"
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
