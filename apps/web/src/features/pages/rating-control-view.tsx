import {
  audienceLabel,
  recordAudiences,
  RecordAudienceField,
  useRecordDefault,
  type RecordAudience,
} from '../../library/record-audience';
import { Button } from '@rezics/ui/shadcn/button';
import { StarRating } from '@rezics/ui/star-rating';
import { Slider } from '@base-ui/react/slider';
import { Field } from '@base-ui/react/field';
import { useContext, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import { voteDisplayNumber } from '../../ratings/question-contract';
import { isStarRating, CoverRatingContext, GuestRatingLink } from './book-rating-stars';
import type { RatingQuestion } from './subject-ratings';

export type RatingControlState =
  | { kind: 'unknown' }
  | { kind: 'unavailable' }
  | { kind: 'signed-out' }
  | { kind: 'ready'; units: number | null; audience?: RecordAudience };

const actionClassName =
  'ui-control focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring';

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
  discrete = false,
  personalQuestion = false,
  allowClear = true,
  hideValue = false,
  preserveDraft = false,
  hideQuestionLabel = false,
  inDialog = false,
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
  personalQuestion?: boolean;
  /** Only for a bounded list of points on a validated question. */
  discrete?: boolean;
  allowClear?: boolean;
  hideValue?: boolean;
  preserveDraft?: boolean;
  hideQuestionLabel?: boolean;
  inDialog?: boolean;
}) {
  const options = { locale: locale as never };
  const formId = useId();
  const labelId = `${formId}-label`;
  const scaleId = `${formId}-scale`;
  const inputId = `${formId}-units`;
  const [draft, setDraft] = useState<number | null>(state.kind === 'ready' ? state.units : null);
  const editing = useRef(false);
  const cover = useContext(CoverRatingContext);
  const stars = isStarRating(question);
  const defaultAudience = useRecordDefault('rating');
  const [initialAudience] = useState(defaultAudience);
  const savedAudience =
    state.kind === 'ready' && state.units !== null
      ? (state.audience ?? 'private')
      : inDialog
        ? initialAudience
        : defaultAudience;
  const [choice, setChoice] = useState<RecordAudience | null>(null);
  const audience = personalQuestion ? 'private' : (choice ?? savedAudience);
  const visibility =
    state.kind === 'ready' && !hideValue && !personalQuestion ? (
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
    nativeFallback && !cover && state.kind !== 'signed-out' && !(inDialog && (state.kind === 'ready' || recovering)) ? (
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

  if (state.kind !== 'ready')
    return (
      <div
        aria-busy={state.kind === 'unknown' ? true : undefined}
        className="min-h-12 min-w-0 space-y-2"
        data-slot="rating-control-reserved"
      >
        {!hideQuestionLabel && <p className="text-sm font-medium wrap-anywhere">{question.label}</p>}
        {state.kind === 'signed-out' ? (
          <GuestRatingLink locale={locale} returnTo={returnTo} />
        ) : (
          <p className="text-sm text-muted-foreground wrap-anywhere" role="status">
            {state.kind === 'unknown'
              ? m.subject_rating_control_preparing({}, options)
              : m.subject_rating_control_unavailable({}, options)}
          </p>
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
  const locked = pending || recovering;
  const choose = (units: number | null) => {
    if (locked) return;
    setChoice(audience);
    editing.current = true;
    setDraft(units);
  };
  const unchanged = value === state.units && (personalQuestion || audience === savedAudience);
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
    if (!stars && event.key === 'Home') choose(scale.min);
    if (
      !inDialog &&
      allowClear &&
      (event.key === 'Delete' || event.key === 'Backspace') &&
      !locked &&
      state.units !== null
    ) {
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
      hidden={recovering}
      onKeyDownCapture={clearOnKey}
    >
      <Field.Root
        className="space-y-2"
        render={
          personalQuestion ? (
            <div role="group" aria-labelledby={labelId} />
          ) : (
            <form
              action={returnTo}
              aria-labelledby={labelId}
              id={formId}
              method="post"
              onSubmit={(event) => {
                event.preventDefault();
                if (inDialog) event.stopPropagation();
                if (locked || value === null || unchanged) return;
                editing.current = false;
                onSet(value, audience);
              }}
            />
          )
        }
      >
        {failure !== null && (
          <p className="text-sm" role="status">
            {failure}
          </p>
        )}
        {!personalQuestion && <RatingFormIdentity question={question} subjectId={subjectId} returnTo={returnTo} />}
        {stars ? (
          <>
            <label
              id={labelId}
              htmlFor={inputId}
              className={hideQuestionLabel ? 'sr-only' : 'block text-sm font-medium wrap-anywhere'}
            >
              {question.label}
            </label>
            <StarRating
              id={inputId}
              label={question.label}
              units={value}
              disabled={locked}
              locale={locale}
              unrated={m.subject_rating_control_unrated({}, options)}
              scaleLabel={m.rating_native_scale(
                { min: displayNumber.min, max: displayNumber.max, step: displayNumber.step },
                options,
              )}
              onChange={choose}
            />
          </>
        ) : discrete ? (
          <fieldset className="min-w-0 space-y-3" disabled={locked} aria-describedby={scaleId}>
            <legend id={labelId} className="sr-only">
              {question.label}
            </legend>
            {!hideValue && !personalQuestion && question.grain === 'work' && state.units !== null && !unchanged && (
              <p className="text-sm tabular-nums">
                {m.work_rating_saved({ score: display(state.units) }, options)} ·{' '}
                {audienceLabel(savedAudience, options)}
              </p>
            )}
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span id={scaleId} className="text-sm text-muted-foreground tabular-nums">
                {m.rating_native_scale(
                  { min: displayNumber.min, max: displayNumber.max, step: displayNumber.step },
                  options,
                )}
              </span>
              <output
                aria-live="polite"
                className="text-lg font-semibold tabular-nums"
                data-slot="rating-control-value"
              >
                {valueText}
              </output>
            </div>
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: (scale.max - scale.min) / scale.displayStep + 1 }, (_, i) => {
                const units = scale.min + i * scale.displayStep;
                return (
                  <label
                    key={units}
                    className="flex min-h-11 min-w-11 flex-1 cursor-pointer items-center justify-center rounded-lg border text-lg font-medium tabular-nums has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring has-disabled:opacity-60"
                  >
                    <input
                      className="sr-only"
                      type="radio"
                      name="units"
                      value={units}
                      checked={value === units}
                      onChange={() => choose(units)}
                    />
                    {displayNumber.value(units)}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ) : (
          <>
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
                if (typeof units === 'number')
                  choose(
                    Math.min(
                      scale.max,
                      Math.max(
                        scale.min,
                        scale.min + Math.round((units - scale.min) / scale.displayStep) * scale.displayStep,
                      ),
                    ),
                  );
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
              {m.rating_native_scale(
                { min: displayNumber.min, max: displayNumber.max, step: displayNumber.step },
                options,
              )}
            </p>
          </>
        )}
        {visibility && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
            {m.rating_visibility({}, options)}
            {visibility}
          </div>
        )}
        {discrete && !personalQuestion && (
          <p className="text-sm text-muted-foreground">{m.work_rating_anonymous({}, options)}</p>
        )}
        <div className="flex flex-wrap gap-2 pt-3">
          {allowClear && (!inDialog || state.units !== null) && (
            <Button
              data-slot="rating-clear"
              className={actionClassName}
              disabled={locked || state.units === null}
              focusableWhenDisabled={!nativeFallback && !inDialog}
              onClick={() => {
                if (locked || state.units === null) return;
                editing.current = false;
                // The personal dialog asks for confirmation and keeps this draft on cancel.
                if (!personalQuestion) setDraft(null);
                onClear();
              }}
              type="button"
              variant="ghost"
            >
              {personalQuestion ? m.library_my_ratings_clear({}, options) : m.subject_rating_control_clear({}, options)}
            </Button>
          )}
          <Button
            data-slot="rating-save"
            className={actionClassName + ' grow'}
            disabled={locked || value === null || unchanged}
            focusableWhenDisabled={!nativeFallback && !inDialog}
            onClick={() => {
              editing.current = false;
              if (!locked && value !== null && !unchanged) onSet(value, audience);
            }}
            type="button"
          >
            {pending && inDialog && !recovering
              ? m.subject_rating_control_saving({}, options)
              : personalQuestion
                ? m.library_my_ratings_save({}, options)
                : audience === 'public'
                  ? m.subject_rating_control_save_public({}, options)
                  : m.subject_rating_control_save({}, options)}
          </Button>
        </div>
      </Field.Root>
      {fallback}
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

/** The browser submits the rating and optional visibility without any client script. */
export function NoScriptForm({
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
            {recordAudiences.map((value) => (
              <option key={value} value={value}>
                {audienceLabel(value, options)}
              </option>
            ))}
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
