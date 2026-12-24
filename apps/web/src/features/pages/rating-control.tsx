import { RecordAudienceField, useRecordDefault, type RecordAudience } from '../../library/record-audience';
import { Button } from '@rezics/ui/shadcn/button';
import { Slider } from '@base-ui/react/slider';
import { Field } from '@base-ui/react/field';
import { useQueryClient } from '@tanstack/react-query';
import {
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { m } from '../../paraglide/messages.js';
import { voteDisplayNumber } from '../../ratings/question-contract';
import type { QuestionBoundRatingInput, SubjectRatingFormHint } from './rating-actions';
import { CoverRating } from './cover-rating';
import { BookRatingStars, bookStarUnits, CoverRatingContext } from './book-rating-stars';
import { sessionQueryKey, type BrowserSession } from '../../session';
import {
  personalScoreWriteCommand,
  personalScoreWriteNotice,
  type PersonalScoreWriteCommand,
  type PersonalScoreWriteResult,
} from '../../library/score-write';
import { subjectOwnRatingQuery, subjectRatingQuery } from './subject-queries';
import { type RatingQuestion, type SubjectOwnRating } from './subject-ratings';
import type { OwnRatingRetry, SubjectPersonalLease } from './subject-personal-reader';

export type RatingControlState =
  | { kind: 'unknown' }
  | { kind: 'unavailable' }
  | { kind: 'signed-out' }
  | { kind: 'ready'; units: number | null; audience?: RecordAudience };

export type RatingWriteInput = Readonly<{
  audience?: RecordAudience;
  expectedRevision?: number | null;
  units: number | null;
  idempotencyKey: string;
  expectedReader: string;
}>;
export type RatingWrite = (input: RatingWriteInput) => Promise<PersonalScoreWriteResult | boolean>;

export type RatingWriteFailure = { uncertain: boolean; stale?: boolean };

function writeOutcome(result: PersonalScoreWriteResult | boolean): PersonalScoreWriteResult {
  if (result === true) return 'successful';
  if (result === false) return 'rejected';
  return result;
}

function ratingNotice(locale: string, result: PersonalScoreWriteResult) {
  const options = { locale: locale as never };
  if (result === 'uncertain') return m.subject_rating_control_uncertain({}, options);
  if (result === 'stale') return m.subject_rating_control_stale({}, options);
  return m.subject_rating_control_error({}, options);
}

function formResultFailure(locale: string, result: SubjectRatingFormHint | undefined, legacyFailure: boolean) {
  if (result === undefined) return legacyFailure ? ratingNotice(locale, 'rejected') : null;
  return result === 'successful' ? null : ratingNotice(locale, result);
}

const actionClassName =
  'ui-control focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring';

export async function applyOptimisticRatingChange(input: {
  queryClient: ReturnType<typeof useQueryClient>;
  subjectId: string;
  locale: string;
  binding: SubjectPersonalLease;
  units: number | null;
  write: RatingWrite;
  request?: RatingWriteInput;
  onFailure: (result: RatingWriteFailure) => void;
  pendingCommand?: PersonalScoreWriteCommand | null;
}): Promise<boolean> {
  const { queryClient, subjectId, locale, binding, units, write, onFailure } = input;
  if (!binding.isCurrent() || binding.subjectId !== subjectId || binding.locale !== locale) return false;
  const ownQueryOptions = subjectOwnRatingQuery(subjectId, locale, binding.scope);
  const ownKey = ownQueryOptions.queryKey;
  const before = queryClient.getQueryData<SubjectOwnRating>(ownKey);
  // The control can preview an in-flight choice. Public-facing summaries must wait for confirmation.
  const audience = input.request?.audience ?? (before?.kind === 'ready' ? before.audience : undefined);
  const accepted: SubjectOwnRating = {
    reader: binding.reader,
    kind: 'ready',
    units,
    ...(units !== null && audience ? { audience } : {}),
  };
  const optimistic: SubjectOwnRating = { ...accepted, provisional: true };
  const operation = binding.beginRatingWrite(before, optimistic);
  if (!operation || !binding.isCurrent()) return false;
  queryClient.setQueryData(ownKey, optimistic);
  const request = input.request ?? {
    units,
    idempotencyKey: personalScoreWriteCommand(input.pendingCommand ?? null, units).key,
    expectedReader: binding.reader,
  };

  let outcome: PersonalScoreWriteResult = 'uncertain';
  try {
    outcome = writeOutcome(await write(request));
  } catch {
    if (binding.isCurrent()) {
      operation.preserveUncertainty(optimistic);
      onFailure({ uncertain: true });
    }
    return false;
  }
  if (!binding.isCurrent()) return false;
  if (outcome === 'successful') {
    const current = operation.ownsCache();
    operation.commit(accepted);
    if (current && binding.isCurrent()) queryClient.setQueryData(ownKey, accepted);
    if (binding.isCurrent()) {
      // Refresh the authoritative audience and revision for subsequent edits.
      if (current && input.request?.audience) void queryClient.invalidateQueries({ queryKey: ownKey, exact: true });
      void queryClient.invalidateQueries({ queryKey: ['personal-library-current'] });
      void queryClient.invalidateQueries({ queryKey: ['own-votes'] });
      void queryClient.invalidateQueries({ queryKey: ['work-rating-sources', binding.reader, subjectId] });
      void queryClient.invalidateQueries({ queryKey: ['collection-page'] });
      // Public figures publish asynchronously; refresh them in the background after the vote succeeds.
      void queryClient.invalidateQueries({ queryKey: subjectRatingQuery(subjectId, locale).queryKey }).catch(() => {});
    }
    return true;
  }
  if (outcome === 'uncertain') {
    operation.preserveUncertainty(optimistic);
    onFailure({ uncertain: true });
    return false;
  }
  const rollback = operation.rollback({ reader: binding.reader, kind: 'unavailable' });
  if (rollback) queryClient.setQueryData(ownKey, rollback);
  onFailure(outcome === 'stale' ? { uncertain: false, stale: true } : { uncertain: false });
  return false;
}

export function RatingControlView({
  question,
  subjectId,
  locale,
  returnTo,
  state,
  pending,
  recovering = false,
  failure,
  onSet,
  onClear,
  nativeFallback = true,
  allowClear = true,
  hideValue = false,
  preserveDraft = false,
  hideQuestionLabel = false,
  bookStars = false,
}: {
  question: RatingQuestion;
  subjectId: string;
  locale: string;
  returnTo: string;
  state: RatingControlState;
  pending: boolean;
  recovering?: boolean;
  failure: string | null;
  onSet: (units: number, audience: RecordAudience) => void;
  onClear: () => void;
  nativeFallback?: boolean;
  allowClear?: boolean;
  hideValue?: boolean;
  preserveDraft?: boolean;
  hideQuestionLabel?: boolean;
  bookStars?: boolean;
}) {
  const options = { locale: locale as never };
  const formId = useId();
  const labelId = `${formId}-label`;
  const scaleId = `${formId}-scale`;
  const [draft, setDraft] = useState<number | null>(state.kind === 'ready' ? state.units : null);
  const editing = useRef(false);
  const cover = useContext(CoverRatingContext);
  const starChoices = bookStars ? bookStarUnits(question) : undefined;
  const defaultAudience = useRecordDefault('rating');
  const [initialAudience] = useState(defaultAudience);
  const savedAudience =
    state.kind === 'ready' && state.units !== null
      ? (state.audience ?? 'private')
      : bookStars
        ? initialAudience
        : defaultAudience;
  const [choice, setChoice] = useState<RecordAudience | null>(null);
  const audience = choice ?? savedAudience;
  const visibility =
    state.kind === 'ready' && !hideValue ? (
      <RecordAudienceField
        label={m.rating_visibility({}, options)}
        value={audience}
        disabled={pending || recovering}
        onChange={(next) => {
          editing.current = true;
          setChoice(next);
        }}
      />
    ) : null;
  useEffect(() => {
    if (!pending && !preserveDraft && !editing.current) setChoice(null);
  }, [
    pending,
    preserveDraft,
    state.kind === 'ready' ? state.audience : undefined,
    state.kind,
    state.kind === 'ready' ? state.units : null,
  ]);
  const fallback =
    nativeFallback && !cover && !(bookStars && (state.kind === 'ready' || recovering)) ? (
      <NoScriptForm
        question={question}
        subjectId={subjectId}
        returnTo={returnTo}
        locale={locale}
        value={state.kind === 'ready' ? state.units : null}
        hideQuestionLabel={hideQuestionLabel}
      />
    ) : null;

  useEffect(() => {
    if (!editing.current && !pending && !preserveDraft) setDraft(state.kind === 'ready' ? state.units : null);
  }, [pending, preserveDraft, state.kind, state.kind === 'ready' ? state.units : null]);

  if (starChoices) {
    const staged = state.kind === 'ready' && !recovering;
    return (
      <div aria-busy={pending} className="min-w-0 space-y-2" data-slot="rating-control-reserved">
        <BookRatingStars
          choices={starChoices}
          scale={question.scale}
          state={staged ? { ...state, units: draft } : state}
          locked={pending || recovering}
          uncertain={recovering}
          saving={pending && !recovering}
          locale={locale}
          returnTo={returnTo}
          onSet={(units) => {
            if (!staged || pending) return;
            editing.current = true;
            setChoice(audience);
            setDraft(units);
          }}
        />
        {visibility && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
            {m.rating_visibility({}, options)}
            {visibility}
          </div>
        )}
        {staged && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
            {allowClear && state.units !== null && (
              <Button type="button" variant="ghost" disabled={pending} onClick={onClear} className="min-h-11">
                {m.subject_rating_control_clear({}, options)}
              </Button>
            )}
            <Button
              type="button"
              disabled={pending || draft === null || (state.units === draft && audience === savedAudience)}
              onClick={() => {
                if (draft === null || pending || recovering) return;
                editing.current = false;
                onSet(draft, audience);
              }}
              className="h-auto min-h-11 grow whitespace-normal"
            >
              {audience === 'public'
                ? m.subject_rating_control_save_public({}, options)
                : m.subject_rating_control_save({}, options)}
            </Button>
          </div>
        )}
        {failure !== null && (
          <p className="text-sm" role="status">
            {failure}
          </p>
        )}
        {state.kind !== 'unavailable' && fallback}
      </div>
    );
  }

  if (state.kind !== 'ready')
    return (
      <div
        aria-busy={state.kind === 'unknown' ? true : undefined}
        className="min-h-12 min-w-0 space-y-2"
        data-slot="rating-control-reserved"
      >
        {!hideQuestionLabel && <p className="text-sm font-medium wrap-anywhere">{question.label}</p>}
        <p className="text-sm text-muted-foreground wrap-anywhere" role="status">
          {state.kind === 'unknown'
            ? m.subject_rating_control_preparing({}, options)
            : state.kind === 'signed-out'
              ? m.subject_rating_control_signed_out({}, options)
              : m.subject_rating_control_unavailable({}, options)}
        </p>
        {state.kind === 'signed-out' && (
          <a
            className={`inline-flex items-center text-sm font-medium text-primary underline underline-offset-4 hover:text-primary/80 ${actionClassName}`}
            href={`/auth/sign-in?return_to=${encodeURIComponent(returnTo)}`}
          >
            {m.account_sign_in({}, options)}
          </a>
        )}
        {failure !== null && (
          <p className="text-sm" role="status">
            {failure}
          </p>
        )}
        {state.kind !== 'unavailable' && fallback}
      </div>
    );

  const value = hideValue ? null : draft;
  const unchanged = value === state.units && audience === savedAudience;
  const locked = pending || recovering;
  const scale = question.scale;
  const sliderValue =
    value ?? scale.min + Math.floor((scale.max - scale.min) / scale.displayStep / 2) * scale.displayStep;
  const displayNumber = voteDisplayNumber(locale, question);
  const display = (units: number | null) =>
    units === null
      ? m.subject_rating_control_unrated({}, options)
      : `${displayNumber.value(units)} / ${displayNumber.max}`;
  const valueText = display(value);
  const clearOnKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!(event.target instanceof HTMLInputElement) || event.target.type !== 'range') return;
    if (event.key === 'Home' && !locked) {
      setChoice(audience);
      editing.current = true;
      setDraft(scale.min);
    }
    if ((event.key === 'Delete' || event.key === 'Backspace') && !locked && state.units !== null) {
      event.preventDefault();
      editing.current = false;
      setDraft(null);
      onClear();
    }
  };

  return (
    <div
      aria-busy={pending}
      className="min-w-0 space-y-2"
      data-slot="rating-control-reserved"
      onKeyDownCapture={clearOnKey}
    >
      <Field.Root
        className="space-y-2"
        render={
          <form
            action={returnTo}
            aria-labelledby={labelId}
            id={formId}
            method="post"
            onSubmit={(event) => {
              event.preventDefault();
              if (locked || value === null || unchanged) return;
              editing.current = false;
              onSet(value, audience);
            }}
          />
        }
      >
        <RatingFormIdentity question={question} subjectId={subjectId} returnTo={returnTo} />
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <Field.Label
            className={hideQuestionLabel ? 'sr-only' : 'min-w-0 wrap-anywhere font-medium text-sm'}
            id={labelId}
          >
            {question.label}
          </Field.Label>
          <output
            aria-live="polite"
            className={`font-semibold tabular-nums ${hideQuestionLabel ? 'text-2xl' : ''}`}
            data-slot="rating-control-value"
          >
            {valueText}
          </output>
        </div>
        <Slider.Root
          data-slot="slider"
          disabled={nativeFallback && locked}
          aria-disabled={locked}
          locale={locale}
          name="units"
          thumbAlignment="edge"
          max={question.scale.max}
          min={question.scale.min}
          onValueChange={(next) => {
            const units = Array.isArray(next) ? next[0] : next;
            if (!locked && typeof units === 'number') {
              setChoice(audience);
              editing.current = true;
              setDraft(
                Math.min(
                  scale.max,
                  Math.max(
                    scale.min,
                    scale.min + Math.round((units - scale.min) / scale.displayStep) * scale.displayStep,
                  ),
                ),
              );
            }
          }}
          step={question.scale.displayStep}
          value={[sliderValue]}
        >
          <Slider.Control className="relative flex min-h-11 w-full touch-none items-center select-none data-disabled:opacity-50">
            <Slider.Track
              data-slot="slider-track"
              className="relative h-1 w-full grow overflow-hidden rounded-md bg-muted select-none"
            >
              <Slider.Indicator data-slot="slider-range" className="h-full bg-primary" />
            </Slider.Track>
            <Slider.Thumb
              aria-label={question.label}
              aria-valuetext={valueText}
              aria-describedby={scaleId}
              data-slot="slider-thumb"
              className="relative block size-3 shrink-0 rounded-md border border-ring bg-white ring-ring/30 transition-[color,box-shadow] select-none after:absolute after:-inset-4 hover:ring-2 focus-visible:ring-2 focus-visible:outline-hidden active:ring-2 disabled:pointer-events-none disabled:opacity-50"
            />
          </Slider.Control>
        </Slider.Root>
        <p id={scaleId} className="text-xs text-muted-foreground tabular-nums">
          {m.rating_native_scale({ min: displayNumber.min, max: displayNumber.max, step: displayNumber.step }, options)}
        </p>
        {visibility && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            {m.rating_visibility({}, options)}
            {visibility}
          </div>
        )}
        <div className="flex flex-wrap gap-5">
          <Button
            className={actionClassName}
            disabled={nativeFallback && (locked || value === null || unchanged)}
            aria-disabled={locked || value === null || unchanged}
            onClick={() => {
              editing.current = false;
              if (!locked && value !== null && !unchanged) onSet(value, audience);
            }}
            type="button"
          >
            {audience === 'public'
              ? m.subject_rating_control_save_public({}, options)
              : m.subject_rating_control_save({}, options)}
          </Button>
          <Button
            className={actionClassName}
            disabled={nativeFallback && (locked || state.units === null)}
            aria-disabled={locked || state.units === null}
            onClick={() => {
              if (locked || state.units === null) return;
              editing.current = false;
              setDraft(null);
              onClear();
            }}
            type="button"
            variant="outline"
          >
            {m.subject_rating_control_clear({}, options)}
          </Button>
        </div>
        {failure === null ? null : (
          <p className="text-sm" role="status">
            {failure}
          </p>
        )}
      </Field.Root>
      {fallback}
    </div>
  );
}

export type RatingAnswerRecovery =
  | { kind: 'idle' | 'loading' | 'unavailable' }
  | { kind: 'ready'; units: number | null; audience?: RecordAudience };

/** An answer observation is useful independently of the original command's delivery result. */
export function RatingRecoveryView({
  original,
  currentScale,
  locale,
  pending,
  reading,
  onRetry,
  onRead,
}: {
  original: Pick<QuestionBoundRatingInput, 'units' | 'question' | 'audience'>;
  currentScale: RatingQuestion['scale'];
  locale: string;
  pending: boolean;
  reading: RatingAnswerRecovery;
  onRetry: () => void;
  onRead: () => void;
}) {
  const options = { locale: locale as never };
  const originalDisplay = voteDisplayNumber(locale, original.question);
  const currentDisplay = voteDisplayNumber(locale, { id: original.question.id, scale: currentScale });
  const busy = pending || reading.kind === 'loading';
  return (
    <div className="min-w-0 space-y-2" data-slot="rating-recovery" aria-busy={busy}>
      <p className="text-sm" role="status">
        {m.subject_rating_control_uncertain({}, options)}
      </p>
      <p className="text-sm font-medium wrap-anywhere" data-slot="rating-original-request">
        {original.units === null
          ? m.subject_rating_control_original_clear({}, options)
          : m.subject_rating_control_original_save(
              { score: originalDisplay.value(original.units), max: originalDisplay.max },
              options,
            )}
      </p>
      {original.audience && (
        <p>{original.audience === 'public' ? m.library_visibility_public() : m.library_visibility_private()}</p>
      )}
      <p className="text-xs text-muted-foreground wrap-anywhere">{original.question.meaning}</p>
      <div className="flex flex-wrap gap-5">
        <Button className={actionClassName} disabled={busy} onClick={onRetry} type="button">
          {original.units === null
            ? m.subject_rating_control_retry_clear({}, options)
            : m.subject_rating_control_retry_save({}, options)}
        </Button>
        <Button className={actionClassName} disabled={busy} onClick={onRead} type="button" variant="outline">
          {m.subject_rating_control_read_current({}, options)}
        </Button>
      </div>
      <div aria-live="polite" className="text-sm" data-slot="rating-current-answer">
        {reading.kind === 'loading' && m.subject_rating_control_reading({}, options)}
        {reading.kind === 'unavailable' && m.subject_rating_control_read_failed({}, options)}
        {reading.kind === 'ready' && (
          <>
            <p>
              {reading.units === null
                ? m.subject_rating_control_current_clear({}, options)
                : m.subject_rating_control_current_save(
                    { score: currentDisplay.value(reading.units), max: currentDisplay.max },
                    options,
                  )}
            </p>
            {reading.audience && (
              <p>{reading.audience === 'public' ? m.library_visibility_public() : m.library_visibility_private()}</p>
            )}
            <p className="text-muted-foreground">{m.subject_rating_control_read_separate({}, options)}</p>
          </>
        )}
      </div>
    </div>
  );
}

function RatingFormIdentity({
  question,
  subjectId,
  returnTo,
}: {
  question: RatingQuestion;
  subjectId: string;
  returnTo: string;
}) {
  return (
    <>
      <input name="questionId" type="hidden" value={question.id} />
      <input name="subjectId" type="hidden" value={subjectId} />
      <input name="returnTo" type="hidden" value={returnTo} />
    </>
  );
}

function NoScriptForm({
  question,
  subjectId,
  returnTo,
  locale,
  value,
  hideQuestionLabel,
}: {
  question: RatingQuestion;
  subjectId: string;
  returnTo: string;
  locale: string;
  value: number | null;
  hideQuestionLabel: boolean;
}) {
  const options = { locale: locale as never };
  const formId = useId();
  const inputId = `${formId}-units`;
  const labelId = `${formId}-label`;
  const scaleId = `${formId}-scale`;
  const displayNumber = voteDisplayNumber(locale, question);
  return (
    <noscript>
      <form
        action={returnTo}
        aria-labelledby={labelId}
        className="mt-3 flex flex-wrap items-center gap-5"
        id={formId}
        method="post"
      >
        <RatingFormIdentity question={question} subjectId={subjectId} returnTo={returnTo} />
        <label
          className={hideQuestionLabel ? 'sr-only' : 'min-w-0 wrap-anywhere text-sm'}
          htmlFor={inputId}
          id={labelId}
        >
          {question.label}
        </label>
        <input
          aria-label={question.label}
          aria-describedby={scaleId}
          className="max-w-full"
          defaultValue={
            value ??
            question.scale.min +
              Math.floor((question.scale.max - question.scale.min) / question.scale.displayStep / 2) *
                question.scale.displayStep
          }
          id={inputId}
          max={question.scale.max}
          min={question.scale.min}
          name="units"
          step={question.scale.displayStep}
          type="range"
        />
        <p id={scaleId} className="basis-full text-xs text-muted-foreground">
          {m.rating_native_scale(
            {
              min: displayNumber.min,
              max: displayNumber.max,
              step: displayNumber.step,
            },
            options,
          )}
        </p>
        <label>
          {m.rating_visibility({}, options)}
          <select name="audience" defaultValue="">
            <option value="">{m.rating_keep_visibility({}, options)}</option>
            <option value="private">{m.library_visibility_private({}, options)}</option>
            <option value="public">{m.library_visibility_public({}, options)}</option>
          </select>
        </label>
        <Button className={actionClassName} name="intent" type="submit" value="save">
          {m.subject_rating_control_save({}, options)}
        </Button>
        {value !== null && (
          <Button className={actionClassName} name="intent" type="submit" value="clear" variant="outline">
            {m.subject_rating_control_clear({}, options)}
          </Button>
        )}
      </form>
    </noscript>
  );
}

function boundRatingCommand(
  subjectId: string,
  units: number | null,
  originatingBinding: SubjectPersonalLease,
  question: RatingQuestion,
  idempotencyKey: string,
  expectedCredential: string,
  audience?: RecordAudience,
  expectedRevision?: number | null,
): QuestionBoundRatingInput {
  return Object.freeze({
    subjectId,
    units,
    ...(audience && units !== null ? { audience } : {}),
    ...(expectedRevision === undefined || units === null ? {} : { expectedRevision }),
    idempotencyKey,
    expectedReader: originatingBinding.reader,
    expectedCredential,
    question: Object.freeze({
      id: question.id,
      revision: question.revision,
      grain: question.grain,
      meaning: question.meaning ?? question.canonicalLabel ?? question.label,
      scale: Object.freeze({ ...question.scale }),
    }),
  });
}

type PendingRatingCommand = Readonly<{
  request: QuestionBoundRatingInput;
  sender: RatingWrite;
  binding: SubjectPersonalLease;
}>;

type SubjectRatingControlProps = {
  subjectId: string;
  locale: string;
  returnTo: string;
  session: 'unknown' | 'unavailable' | 'signed-out' | 'signed-in';
  own: SubjectOwnRating | undefined;
  ownRatingRetry?: OwnRatingRetry | undefined;
  binding?: SubjectPersonalLease;
  initialResult?: SubjectRatingFormHint;
  initialFailure?: boolean;
  hideQuestionLabel?: boolean;
  bookStars?: boolean;
  write?: RatingWrite;
  /** Embedded in the review writer. Only revision-checked saves are offered here. */
  reviewComposer?: { isEditable: () => boolean; onPendingChange: (pending: boolean) => void };
} & (
  | { question: RatingQuestion; render?: never }
  // Keep the surrounding page mounted while a shared question is loading or retrying.
  | { question: RatingQuestion | undefined; render: (control: ReactNode) => ReactNode }
);

export function SubjectRatingControl(props: SubjectRatingControlProps) {
  // Question and answer observations can change within a reader's lifetime. Only that lifetime owns private intent.
  const owner = useRef({ binding: props.binding, incarnation: 0 });
  if (owner.current.binding !== props.binding)
    owner.current = { binding: props.binding, incarnation: owner.current.incarnation + 1 };
  const lifetime = JSON.stringify([
    props.binding?.key,
    owner.current.incarnation,
    props.subjectId,
    props.locale,
    props.session,
  ]);
  return <MountedSubjectRatingControl key={lifetime} {...props} />;
}

function MountedSubjectRatingControl({
  question,
  subjectId,
  locale,
  returnTo,
  session,
  own,
  ownRatingRetry,
  binding,
  initialResult,
  initialFailure = false,
  hideQuestionLabel = false,
  bookStars = false,
  write,
  reviewComposer,
  render,
}: SubjectRatingControlProps) {
  const queryClient = useQueryClient();
  const mounted = useRef(true);
  const pendingCommand = useRef<PendingRatingCommand | null>(null);
  const activePending = useRef<object | null>(null);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      pendingCommand.current = null;
      activePending.current = null;
    };
  }, []);
  const [pending, setPending] = useState(false);
  const onPendingChange = reviewComposer?.onPendingChange;
  useLayoutEffect(() => {
    onPendingChange?.(pending);
    return () => onPendingChange?.(false);
  }, [pending, onPendingChange]);
  const [savedCount, setSavedCount] = useState(0);
  const [failure, setFailure] = useState<string | null>(formResultFailure(locale, initialResult, initialFailure));
  useEffect(() => {
    setFailure(formResultFailure(locale, initialResult, initialFailure));
  }, [initialFailure, initialResult, locale]);
  const [retryable, setRetryable] = useState(false);
  const [reading, setReading] = useState<RatingAnswerRecovery>({ kind: 'idle' });
  if (!question) return render?.(null) ?? null;
  const state: RatingControlState =
    session === 'unknown'
      ? { kind: 'unknown' }
      : session === 'unavailable'
        ? { kind: 'unavailable' }
        : session === 'signed-out'
          ? { kind: 'signed-out' }
          : !binding ||
              !binding.isCurrent() ||
              binding.subjectId !== subjectId ||
              binding.locale !== locale ||
              own === undefined ||
              own.reader !== binding.reader
            ? { kind: 'unknown' }
            : own.kind === 'unavailable'
              ? { kind: 'unavailable' }
              : { kind: 'ready', units: own.units, ...(own.audience ? { audience: own.audience } : {}) };

  const change = (units: number | null, audience?: RecordAudience) => {
    // Resolve the original command before a new rating can replace its recovery receipt.
    if (!binding?.isCurrent() || !mounted.current || activePending.current || retryable) return;
    const command = personalScoreWriteCommand(null, units);
    const expectedCredential = queryClient.getQueryData<BrowserSession>(sessionQueryKey)?.csrfToken ?? '';
    if (own?.kind !== 'ready') return;
    if (
      reviewComposer &&
      (!reviewComposer.isEditable() || units === null || own.provisional || (own.units !== null && !own.revision))
    )
      return;
    const request = boundRatingCommand(
      subjectId,
      units,
      binding,
      question,
      command.key,
      expectedCredential,
      own.units !== null && own.audience === audience && own.revision === undefined ? undefined : audience,
      own.units === null ? null : own.revision,
    );
    // Capture the sender as well as the envelope: neither lazy loading nor later props may replace this request.
    const sender: RatingWrite =
      write ??
      (async () => {
        const { changeQuestionBoundRating } = await import('./rating-actions');
        if (!mounted.current || !binding.isCurrent()) return 'rejected';
        return changeQuestionBoundRating({
          data: request,
          headers: { 'X-CSRF-Token': request.expectedCredential },
        });
      });
    const original = Object.freeze({ request, sender, binding });
    pendingCommand.current = original;
    setRetryable(false);
    setReading({ kind: 'idle' });
    void dispatch(original);
  };

  const dispatch = async (original: PendingRatingCommand) => {
    if (
      !mounted.current ||
      !original.binding.isCurrent() ||
      activePending.current ||
      pendingCommand.current !== original ||
      (reviewComposer && !reviewComposer.isEditable())
    )
      return;
    const attempt = {};
    const isCurrent = () =>
      mounted.current &&
      original.binding.isCurrent() &&
      pendingCommand.current === original &&
      activePending.current === attempt;
    activePending.current = attempt;
    setPending(true);
    setFailure(null);
    try {
      const saved = await applyOptimisticRatingChange({
        queryClient,
        subjectId: original.request.subjectId,
        locale,
        binding: { ...original.binding, isCurrent },
        units: original.request.units,
        request: original.request,
        write: original.sender,
        onFailure: (result) => {
          if (!isCurrent()) return;
          const outcome = result.stale ? 'stale' : result.uncertain ? 'uncertain' : 'rejected';
          if (reviewComposer && result.stale) {
            void queryClient.invalidateQueries({
              queryKey: subjectOwnRatingQuery(subjectId, locale, original.binding.scope).queryKey,
            });
            void queryClient.invalidateQueries({
              queryKey: subjectRatingQuery(subjectId, locale, 'question').queryKey,
            });
          }
          const notice = personalScoreWriteNotice(outcome);
          setRetryable(notice === 'uncertain');
          if (notice !== 'uncertain') pendingCommand.current = null;
          setFailure(ratingNotice(locale, outcome));
        },
      });
      if (saved && isCurrent()) {
        setSavedCount((count) => count + 1);
        pendingCommand.current = null;
        setRetryable(false);
      }
    } finally {
      if (mounted.current && original.binding.isCurrent() && activePending.current === attempt) {
        activePending.current = null;
        setPending(false);
      }
    }
  };

  const readCurrentAnswer = async (original: PendingRatingCommand) => {
    if (
      !mounted.current ||
      !original.binding.isCurrent() ||
      activePending.current ||
      pendingCommand.current !== original
    )
      return;
    const attempt = {};
    activePending.current = attempt;
    const isCurrent = () =>
      mounted.current &&
      original.binding.isCurrent() &&
      pendingCommand.current === original &&
      activePending.current === attempt;
    setReading({ kind: 'loading' });
    try {
      const result = await queryClient.fetchQuery(
        subjectOwnRatingQuery(original.request.subjectId, locale, original.binding.scope),
      );
      if (!isCurrent()) return;
      setReading(result.kind === 'ready' ? result : { kind: 'unavailable' });
    } catch {
      if (isCurrent()) setReading({ kind: 'unavailable' });
    } finally {
      if (mounted.current && original.binding.isCurrent() && activePending.current === attempt)
        activePending.current = null;
    }
  };

  const original = retryable ? pendingCommand.current : null;
  const control = (
    <CoverRating
      saved={savedCount}
      bookStars={bookStars}
      state={state}
      question={question}
      locale={locale}
      returnTo={returnTo}
      pending={pending}
      recovering={original !== null}
      failure={failure}
      fallback={
        reviewComposer ? null : (
          <NoScriptForm
            question={question}
            subjectId={subjectId}
            returnTo={returnTo}
            locale={locale}
            value={state.kind === 'ready' ? state.units : null}
            hideQuestionLabel={hideQuestionLabel}
          />
        )
      }
    >
      <div className="min-w-0 space-y-3">
        <RatingControlView
          key={JSON.stringify([question.id, question.revision])}
          question={question}
          hideQuestionLabel={hideQuestionLabel}
          bookStars={bookStars}
          nativeFallback={!reviewComposer}
          allowClear={!reviewComposer}
          failure={original ? null : failure}
          locale={locale}
          onClear={() => change(null)}
          onSet={change}
          pending={
            pending ||
            reading.kind === 'loading' ||
            (!!reviewComposer && !original && own?.kind === 'ready' && own.units !== null && !own.revision)
          }
          preserveDraft={retryable}
          recovering={original !== null}
          returnTo={returnTo}
          state={state}
          subjectId={subjectId}
        />
        {!original && state.kind === 'unavailable' && session === 'signed-in' && ownRatingRetry && (
          <Button
            className="ui-control-sm mx-auto flex"
            type="button"
            size="sm"
            variant="outline"
            disabled={pending || ownRatingRetry.pending}
            onClick={ownRatingRetry.retry}
          >
            {ownRatingRetry.pending
              ? m.subject_rating_control_reading({}, { locale: locale as never })
              : m.subject_section_retry({}, { locale: locale as never })}
          </Button>
        )}
        {original && (
          <RatingRecoveryView
            original={original.request}
            currentScale={question.scale}
            locale={locale}
            pending={pending}
            reading={reading}
            onRetry={() => void dispatch(original)}
            onRead={() => void readCurrentAnswer(original)}
          />
        )}
      </div>
    </CoverRating>
  );
  return render ? render(control) : control;
}
