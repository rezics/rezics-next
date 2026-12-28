import { measureInput, measureText } from '../activity/progress/elapsed-time';
import { ResourceDetails } from '../../resource-details';
import { useId } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { FieldLabel } from '@rezics/ui/shadcn/field';
import { m } from '../../paraglide/messages.js';

import { Exposure } from '../../kernel/exposure';
import { ProgressDecimalInput } from '../activity/progress/progress-decimal-input-field';
import { progressDecimalIssue } from '../activity/progress/progress-decimal-input';

import { collectEdits, type IndependentMeasure, type MeasureDraft, type IndependentVisit } from './contract';
import { needsReconciliation } from './controller';

function valueLabel(measure: IndependentMeasure): string {
  if (measure.kind === 'absent') return m.library_progress_measure_absent();
  if (measure.kind === 'zero') return m.library_progress_measure_zero();
  return measure.amount === null ? m.library_progress_measure_absent() : measureText(measure.amount, measure.dimension);
}

function recordingNotice(measure: IndependentMeasure): string | null {
  if (measure.recording === 'historical') return m.library_progress_measure_historical();
  if (measure.recording === 'unsupported') return m.library_progress_measure_recording_unsupported();
  if (measure.recording === 'unavailable') return m.library_progress_measure_recording_unavailable();
  return null;
}

function MeasureDetails({ measure }: { measure: IndependentMeasure }) {
  return (
    <div className="space-y-1 py-2">
      <p className="font-medium [overflow-wrap:anywhere]">{measure.label}</p>
      <dl className="grid gap-3 pb-2 sm:grid-cols-2">
        <div>
          <dt>{m.library_progress_unit()}</dt>
          <dd className="whitespace-pre-wrap break-all">
            <code>{measure.unit}</code>
          </dd>
        </div>
        {measure.total !== null ? (
          <div>
            <dt>{m.library_progress_total()}</dt>
            <dd className="break-all tabular-nums">{measureText(measure.total, measure.dimension)}</dd>
          </div>
        ) : null}
        {measure.inputRules?.min !== undefined ? (
          <div>
            <dt>{m.library_progress_minimum()}</dt>
            <dd className="break-all tabular-nums">{measure.inputRules.min}</dd>
          </div>
        ) : null}
        {measure.inputRules?.max !== undefined ? (
          <div>
            <dt>{m.library_progress_maximum()}</dt>
            <dd className="break-all tabular-nums">{measure.inputRules.max}</dd>
          </div>
        ) : null}
      </dl>
      {measure.meaning !== 'known' ? <p>{m.library_progress_unit_unspecified()}</p> : null}
    </div>
  );
}

export function IndependentMeasuresReadout({
  measures,
  revision,
}: {
  measures: IndependentMeasure[];
  revision: number;
}) {
  return (
    <section aria-label={m.library_progress_measures_heading()}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-muted-foreground">{m.library_progress_measures_heading()}</h3>
        <ResourceDetails label={m.library_progress_details()} className="text-sm">
          <p>{m.library_progress_measures_shared_revision({ revision })}</p>
          <p className="mt-2">{m.library_progress_measures_intro()}</p>
          {measures.map((measure) => (
            <MeasureDetails key={measure.unit} measure={measure} />
          ))}
        </ResourceDetails>
      </div>
      <dl className="divide-y">
        {measures.map((measure) => (
          <div key={measure.unit} className="grid grid-cols-2 items-baseline gap-2 py-2 [overflow-wrap:anywhere]">
            <dt className="font-medium">
              {measure.label}
              {measure.primary ? (
                <span className="block text-xs font-normal text-muted-foreground">
                  {m.library_progress_measure_primary()}
                </span>
              ) : null}
            </dt>
            <dd className="text-end tabular-nums">
              {valueLabel(measure)}
              {measure.total !== null ? (
                <span className="text-muted-foreground"> / {measureText(measure.total, measure.dimension)}</span>
              ) : null}
              {recordingNotice(measure) ? (
                <p className="text-sm text-muted-foreground">{recordingNotice(measure)}</p>
              ) : null}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

// A profile step indicates precision. Offer +1 only for an existing whole-unit value.
function advancedText(measure: IndependentMeasure, draft: MeasureDraft) {
  const rules = measure.inputRules;
  const text = measureInput(draft.text, measure.dimension);
  if (rules?.step !== '1' || draft.clear || progressDecimalIssue(text, rules)) return;
  const next = String(BigInt(text) + 1n);
  if (
    progressDecimalIssue(next, rules) ||
    (measure.total !== null && progressDecimalIssue(next, { max: measure.total }))
  )
    return;
  return measureText(next, measure.dimension);
}

export function IndependentMeasuresEditor({
  visit,
  submitted,
  correctionUnits,
  busy,
  refreshing,
  onRefresh,
  onDraft,
  onClear,
  onResolve,
  onReview,
}: {
  visit: IndependentVisit;
  submitted: boolean;
  correctionUnits: string[];
  busy: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onDraft: (unit: string, text: string) => void;
  onClear: (unit: string) => void;
  onResolve: (unit: string, keep: boolean) => void;
  onReview: () => void;
}) {
  const headingId = useId();
  const { measures, drafts, withdrawn } = visit;
  const edits = collectEdits(measures, drafts);
  return (
    <section className="space-y-3" aria-label={m.library_progress_measures_heading()}>
      <p className="text-sm text-muted-foreground">{m.library_progress_measures_intro()}</p>
      {correctionUnits.length ? <p role="alert">{m.library_progress_measures_correction()}</p> : null}
      {withdrawn?.map(({ measure, draft }) => (
        <div key={measure.unit} className="space-y-1 text-sm [overflow-wrap:anywhere]">
          <p role="alert">{m.library_progress_measure_withdrawn({ unit: measure.label })}</p>
          <p className="font-medium">
            {draft.clear
              ? m.library_progress_measures_review_clear({ unit: measure.label })
              : m.library_progress_measures_review_amount({ unit: measure.label, amount: draft.text })}
          </p>
          <Button
            variant="outline"
            type="button"
            className="ui-control"
            disabled={busy}
            onClick={() => onResolve(measure.unit, false)}
          >
            {m.library_progress_draft_navigation_discard()}
          </Button>
        </div>
      ))}
      <div className="divide-y">
        {measures.map((measure, index) => {
          const draft = drafts.find((item) => item.unit === measure.unit)!;
          const writable = measure.recording === 'supported';
          const changed = edits.some((edit) => edit.unit === measure.unit);
          const issue =
            changed && (submitted || draft.text.trim()) && writable && !draft.clear
              ? progressDecimalIssue(measureInput(draft.text, measure.dimension), measure.inputRules ?? {}, true)
              : null;
          const fieldId = headingId + '-' + index;
          const savedId = fieldId + '-saved';
          const labelId = fieldId + '-label';
          const clearId = fieldId + '-clear';
          const next = advancedText(measure, draft);
          const saved =
            measure.total === null
              ? valueLabel(measure)
              : valueLabel(measure) + ' / ' + measureText(measure.total, measure.dimension);
          return (
            <div
              key={measure.unit}
              className="min-w-0 space-y-2 py-3 [overflow-wrap:anywhere]"
              role="group"
              aria-labelledby={labelId}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                {writable ? (
                  <FieldLabel htmlFor={fieldId} id={labelId} className="text-base font-medium">
                    {measure.label}
                  </FieldLabel>
                ) : (
                  <span id={labelId}>{measure.label}</span>
                )}
                <span id={savedId} className="text-sm text-muted-foreground tabular-nums">
                  {m.library_progress_current_total({ value: saved })}
                </span>
              </div>
              {recordingNotice(measure) ? (
                <p className="text-sm text-muted-foreground">{recordingNotice(measure)}</p>
              ) : null}
              <div className="flex flex-wrap items-start gap-2">
                {writable && !draft.clear ? (
                  <>
                    <div className="min-w-0 flex-1 basis-20 space-y-1">
                      <ProgressDecimalInput
                        id={fieldId}
                        rules={measure.inputRules}
                        dimension={measure.dimension}
                        issue={issue}
                        value={draft.text}
                        disabled={busy}
                        className="tabular-nums"
                        aria-describedby={savedId}
                        onChange={(event) => onDraft(measure.unit, event.target.value)}
                      />
                    </div>
                    {measure.inputRules?.step === '1' && measure.dimension !== 'elapsed_seconds' ? (
                      <Button
                        type="button"
                        variant="outline"
                        className="ui-control tabular-nums"
                        disabled={busy || !next}
                        aria-label={m.library_progress_measure_advanced({ step: '1', unit: measure.label })}
                        onClick={() => next && onDraft(measure.unit, next)}
                      >
                        +1
                      </Button>
                    ) : null}
                  </>
                ) : null}
                {draft.clear ? (
                  <p role="status" className="self-center text-sm font-medium">
                    {m.library_progress_measures_review_clear({ unit: measure.label })}
                  </p>
                ) : null}
                {measure.amount !== null ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="ui-control"
                    disabled={busy || !!withdrawn?.some((item) => item.measure.unit === measure.unit)}
                    aria-labelledby={clearId + ' ' + labelId}
                    onClick={() => (draft.clear ? onDraft(measure.unit, draft.text) : onClear(measure.unit))}
                  >
                    <span id={clearId}>{draft.clear ? m.library_progress_cancel() : m.library_subject_clear()}</span>
                  </Button>
                ) : null}
              </div>
              {draft.changedFrom !== undefined ? (
                <>
                  <p role="alert" className="text-sm font-medium">
                    {m.library_progress_measure_changed({
                      unit: measure.label,
                      before:
                        draft.changedFrom === null
                          ? m.library_progress_measure_absent()
                          : measureText(draft.changedFrom, measure.dimension),
                      now: valueLabel(measure),
                    })}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      className="ui-control"
                      variant="outline"
                      type="button"
                      disabled={busy}
                      onClick={() => onResolve(measure.unit, false)}
                    >
                      {m.library_progress_measure_latest()}
                    </Button>
                    <Button
                      className="ui-control"
                      variant="outline"
                      type="button"
                      disabled={busy}
                      onClick={() => onResolve(measure.unit, true)}
                    >
                      {m.library_progress_measure_keep()}
                    </Button>
                  </div>
                </>
              ) : null}
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t pt-4">
        <Exposure operation="progress_session.record">
          <Button
            type="button"
            className="ui-control"
            disabled={busy || refreshing || !edits.length || needsReconciliation(visit)}
            onClick={onReview}
          >
            {m.library_progress_measure_save()}
          </Button>
        </Exposure>
        <Button
          type="button"
          variant="ghost"
          className="ui-control"
          aria-label={m.library_progress_measures_refresh()}
          disabled={refreshing}
          onClick={onRefresh}
        >
          {m.library_progress_index_refresh()}
        </Button>
        <ResourceDetails label={m.library_progress_details()} className="text-sm">
          {measures.map((measure) => (
            <MeasureDetails key={measure.unit} measure={measure} />
          ))}
        </ResourceDetails>
      </div>
    </section>
  );
}
