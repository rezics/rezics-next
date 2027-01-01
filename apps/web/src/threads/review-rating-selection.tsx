import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import { ChevronDown } from 'lucide-react';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { ChoiceField } from '@rezics/ui/choice-field';
import { ResourceDetailsDialog } from '../resource-details';
import { RatingSourceField, useRatingSources } from '../features/pages/rating-source-field';
import { WorkQuestionSearch } from '../features/pages/work-question-search';
import type { RatingQuestion } from '../ratings/question-contract';
import { meaningExcerpt } from '../ratings/question-presentation';
import { reviewQuestionGrain, reviewQuestionLabels, useReviewQuestions } from './review-questions';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { citationScore, recordedUnits, type ReviewRatingQuestionChoice } from './review-rating-display';
import { readCurrentReviewVote, readReviewRatingQuestion } from './review-vote-read';
import { STANDARD_QUESTION_ID, isCurrentReviewVoteUnavailable } from './review-vote';
import type { VoteCitation } from './post-writes';
import { useThreadCreationVisit } from './thread-creation-lifetime';
import { ReviewPageControls } from './review-page';

type Props = {
  expectedReader: string;
  credential: string;
  subjectId: string;
  subjectType: string | undefined;
  realmId?: string;
  value: readonly VoteCitation[];
  onChange: (value: VoteCitation[]) => void;
  disabled?: boolean;
  standard?: ReactElement;
  themes?: ReactElement;
  limit?: number;
  published?: readonly VoteCitation[];
  initialQuestions?: readonly ReviewRatingQuestionChoice[];
};

export function ReviewRatingSelection(props: Props) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const selectedRows = useRef<HTMLUListElement>(null);
  const added = useRef<string | undefined>(undefined);
  function selectionTarget(questionId?: string) {
    const row = questionId
      ? selectedRows.current?.querySelector<HTMLElement>(`[data-selected-question="${questionId}"]`)
      : null;
    return row ?? opener.current;
  }
  function focusSelection(questionId?: string) {
    requestAnimationFrame(() => {
      const button = opener.current;
      if (!button || button.disabled || (document.activeElement !== document.body && document.activeElement !== button))
        return;
      selectionTarget(questionId)?.focus();
    });
  }
  const source = useRatingSources(props.expectedReader, open && !props.disabled, props.realmId);
  const { realm, realmLabel } = source;
  const grain = reviewQuestionGrain(props.subjectType);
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
            const question = await readReviewRatingQuestion({
              data: { expectedReader: props.expectedReader, questionId },
              signal: abort.signal,
            });
            if (question && !abort.signal.aborted) setLabels((previous) => ({ ...previous, [question.id]: question }));
          } catch {
            /* Keep the selected snapshot when current metadata is unavailable. */
          }
        }),
    );
    return () => abort.abort();
  }, [selectedIds, props.disabled, props.expectedReader]);

  const visit = useThreadCreationVisit();
  const current = () => !props.disabled && visit.isEditable();
  function select(vote: VoteCitation, question: ReviewRatingQuestionChoice) {
    if (!current() || question.retired || vote.questionId !== question.id) return;
    const existing = props.value.findIndex((item) => item.questionId === vote.questionId);
    if (existing < 0 && props.value.length >= (props.limit ?? 5)) return;
    if (existing >= 0 && props.value[existing]!.revision >= vote.revision) return;
    setOpen(false);
    setLabels((previous) => ({ ...previous, [vote.questionId]: question }));
    if (open) added.current = vote.questionId;
    else focusSelection(vote.questionId);
    props.onChange(
      existing < 0 ? [...props.value, vote] : props.value.map((item, i) => (i === existing ? vote : item)),
    );
  }

  const id = useId();
  const label = props.standard ? m.review_rating_cite_others() : m.review_rating_choose();
  return (
    <fieldset
      data-slot={props.published ? 'review-citation-edit' : undefined}
      className={props.standard ? 'min-w-0 space-y-1' : 'mb-4 min-w-0 space-y-2'}
    >
      <legend className={props.standard && !props.published ? 'sr-only' : 'text-sm font-medium'}>
        {props.standard ? m.review_rating_optional() : m.review_rating_draft()}
      </legend>
      {props.published && (props.value.length > 0 || props.published.length > 0) ? (
        <p className="text-sm text-muted-foreground">{m.review_rating_draft_effect()}</p>
      ) : null}
      <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1">
        {props.standard}
        {props.themes}
        {grain && (
          <Button
            ref={opener}
            className="ui-control h-auto min-h-11 max-w-full scroll-my-28 gap-1 px-1 whitespace-normal"
            variant="ghost"
            type="button"
            disabled={props.disabled}
            aria-expanded={open}
            aria-haspopup="dialog"
            onClick={() => {
              if (!current()) return;
              added.current = undefined;
              setOpen(true);
            }}
          >
            {label}
            <ChevronDown aria-hidden="true" className={open ? 'size-4 rotate-180' : 'size-4'} />
          </Button>
        )}
      </div>
      {grain && (
        <ResourceDetailsDialog
          open={open}
          label={label}
          triggerRef={opener}
          finalFocus={() => selectionTarget(added.current) ?? false}
          onOpenChange={setOpen}
        >
          {open && (
            <>
              <p className="text-sm text-muted-foreground">{m.review_rating_readers()}</p>
              <RatingSourceField
                source={source}
                global
                credential={props.credential}
                locale={getLocale()}
                disabled={props.disabled}
                current={current}
              />
              <SourceQuestions
                key={JSON.stringify([props.expectedReader, props.subjectId, realm, grain])}
                {...props}
                grain={grain}
                realm={realm}
                realmLabel={realmLabel}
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
            </>
          )}
        </ResourceDetailsDialog>
      )}
      {props.value.length ? (
        <ul ref={selectedRows} className="divide-y border-y">
          {props.value.map((vote, index) => {
            const rowId = `${id}-citation-${index}`;
            const question = labels[vote.questionId];
            // Today's question cannot supply the scale of an unchanged published citation.
            const recorded = props.published?.some(
              (old) => old.questionId === vote.questionId && old.revision === vote.revision && old.units === vote.units,
            );
            const score = citationScore(vote, recorded ? undefined : question, getLocale());
            return (
              <li key={vote.questionId} className="min-w-0 py-1">
                <div className="flex items-center justify-between gap-2">
                  <div id={rowId} className="flex min-w-0 flex-wrap items-baseline gap-x-3 text-sm wrap-anywhere">
                    <strong id={rowId + '-value'} className="font-semibold tabular-nums">
                      {score ?? recordedUnits(vote.units, getLocale())}
                    </strong>
                    <div id={rowId + '-question'} className="min-w-0">
                      <bdi
                        data-selected-question={vote.questionId}
                        aria-describedby={rowId + '-value'}
                        tabIndex={-1}
                        className="block scroll-my-28 rounded-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        {question?.label ||
                          (vote.questionId === STANDARD_QUESTION_ID
                            ? m.review_rating_overall()
                            : m.thread_provenance_rating())}
                      </bdi>
                      {!recorded && question?.meaning && question.meaning !== question.label && (
                        <bdi className="block text-muted-foreground">{meaningExcerpt(question.meaning)}</bdi>
                      )}
                      {question?.realmLabel ? (
                        <bdi className="block text-muted-foreground">{question.realmLabel}</bdi>
                      ) : null}
                    </div>
                  </div>
                  <Button
                    className="ui-control-sm h-auto max-w-[45%] whitespace-normal"
                    aria-describedby={rowId}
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
                    key={JSON.stringify([
                      props.expectedReader,
                      props.subjectId,
                      vote.questionId,
                      vote.units,
                      vote.revision,
                    ])}
                    subjectId={props.subjectId}
                    expectedReader={props.expectedReader}
                    selected={vote}
                    rowId={rowId}
                    historicalUnits={!!recorded && score === undefined}
                    onReplace={select}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : props.published?.length ? (
        <p role="status" className="text-sm">
          {m.review_rating_draft_empty()}
        </p>
      ) : null}
    </fieldset>
  );
}

function CitationCheck({
  expectedReader,
  subjectId,
  selected,
  rowId,
  historicalUnits,
  onReplace,
}: {
  subjectId: string;
  expectedReader: string;
  selected: VoteCitation;
  rowId: string;
  historicalUnits: boolean;
  onReplace: (vote: VoteCitation, question: ReviewRatingQuestionChoice) => void;
}) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<{ question: ReviewRatingQuestionChoice; vote: VoteCitation | null } | null>();
  const { questionId } = selected;
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!open) return;
    const abort = new AbortController();
    const signal = abort.signal;
    void Promise.all([
      readReviewRatingQuestion({ data: { expectedReader, questionId }, signal }),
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
  }, [open, expectedReader, subjectId, questionId, attempt]);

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
      <NativeDisclosureSummary
        aria-describedby={rowId}
        className="min-h-10 cursor-pointer content-center underline underline-offset-4"
      >
        {m.library_my_ratings_review_original()}
      </NativeDisclosureSummary>
      {open ? (
        <div className="space-y-1 py-2" role="status">
          {historicalUnits && <p className="text-muted-foreground">{m.review_rating_units_help()}</p>}
          {result?.question.retired ? <p>{m.subject_community_retired_question()}</p> : null}
          {result === undefined ? (
            <p>{m.subject_rating_control_reading()}</p>
          ) : !result ||
            (vote &&
              (vote.revision < selected.revision ||
                (vote.revision === selected.revision && vote.units !== selected.units))) ? (
            <>
              <p>{m.library_my_ratings_review_failed()}</p>
              <Button
                type="button"
                className="ui-control h-auto min-h-11 max-w-full whitespace-normal"
                variant="outline"
                onClick={(event) => {
                  const panel = event.currentTarget.closest('details');
                  if (!panel?.open) return;
                  if (event.detail === 0) panel.querySelector('summary')?.focus();
                  setResult(undefined);
                  retry((value) => value + 1);
                }}
              >
                {m.thread_review_vote_retry()}
              </Button>
            </>
          ) : !vote ? (
            <p>{m.library_my_ratings_review_missing()}</p>
          ) : vote.revision === selected.revision ? (
            <>
              <p>{m.review_rating_matches()}</p>
              {score && questionId !== STANDARD_QUESTION_ID && <p>{m.review_rating_saved({ value: score })}</p>}
            </>
          ) : score ? (
            <>
              <p id={rowId + '-saved'}>{m.review_rating_saved({ value: score })}</p>
              {vote.units === selected.units && (
                <p>{m.review_rating_revisions({ before: String(selected.revision), after: String(vote.revision) })}</p>
              )}
              {!result.question.retired && vote.revision > selected.revision ? (
                <Button
                  type="button"
                  variant="outline"
                  aria-describedby={`${rowId}-question ${rowId}-saved`}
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

type SourceProps = Props & {
  realm: string;
  grain: 'work' | 'release';
  realmLabel: string | undefined;
  onSelect: (vote: VoteCitation, question: ReviewRatingQuestionChoice) => void;
};

function SourceQuestions(props: SourceProps) {
  const [prefix, submit] = useState('');
  return (
    <div className="min-w-0 space-y-2" inert={props.disabled}>
      {props.realm && <WorkQuestionSearch value={prefix} submit={submit} />}
      <QuestionSelection key={prefix} {...props} prefix={prefix} />
    </div>
  );
}

function QuestionSelection({
  expectedReader,
  subjectId,
  realm,
  grain,
  prefix,
  value,
  limit = 5,
  disabled,
  standard,
  realmLabel,
  onSelect,
}: SourceProps & { prefix: string }) {
  const options = useReviewQuestions({
    enabled: !disabled,
    excludeStandard: !!standard,
    locale: getLocale(),
    expectedReader,
    realmId: realm,
    grain,
    prefix,
  });
  const [chosen, setChosen] = useState<RatingQuestion>();
  const [attempt, setAttempt] = useState(0);
  const [read, setRead] = useState<{ id: string; vote: VoteCitation | null; failed: boolean }>();
  const choices = [...(options.page?.rows ?? [])];
  const fixed =
    realm && !options.navigation.current && !options.page?.next && choices.length === 1 ? choices[0] : undefined;
  const choiceOnPage = choices.find((row) => row.id === chosen?.id);
  const choice = choiceOnPage ?? chosen ?? fixed;
  if (chosen && !choiceOnPage) choices.unshift(chosen);
  const items = reviewQuestionLabels(choices, getLocale()).map((item) => ({
    value: item.id,
    label: item.details
      ? [item.label, item.meaning, item.scale, item.identifier].filter(Boolean).join(' · ')
      : item.label,
  }));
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
        ...(choice.meaning ? { meaning: choice.meaning } : {}),
        ...(choice.realmId ? { realmId: choice.realmId } : {}),
        ...(choice.realmId && realmLabel ? { realmLabel } : {}),
      }
    : undefined;
  const current = !disabled && !selected && read && choice && read.id === choice.id ? read : null;
  return (
    <div className="space-y-2">
      {!choice && options.page && !choices.length ? (
        <p role="status" className="text-sm text-muted-foreground">
          {options.next ? m.work_rating_directory_next() : m.review_rating_page_empty()}
        </p>
      ) : fixed && choices.length === 1 ? (
        <div className="text-sm wrap-anywhere">
          <p className="font-medium">{fixed.label}</p>
          {fixed.meaning && fixed.meaning !== fixed.label && <p>{meaningExcerpt(fixed.meaning)}</p>}
        </div>
      ) : (
        <ChoiceField
          wrap
          label={m.home_question_label()}
          value={chosen?.id ?? ''}
          disabled={disabled}
          onValueChange={(value) => setChosen(choices.find((row) => row.id === value))}
          items={[{ value: '', label: m.review_rating_choose() }, ...items]}
        />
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
