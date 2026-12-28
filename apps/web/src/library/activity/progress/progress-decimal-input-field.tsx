import { useId, type ComponentProps } from 'react';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../../paraglide/messages.js';
import { progressDecimalPlaces, type ProgressDecimalRules, type ProgressInputIssue } from './progress-decimal-input';

export function ProgressInputError({
  id,
  issue,
  rules = {},
}: {
  id: string;
  issue: ProgressInputIssue | null;
  rules?: ProgressDecimalRules | undefined;
}) {
  if (!issue) return null;
  const message = {
    required: () => m.library_progress_decimal_input_required(),
    syntax: () => m.library_progress_decimal_input_syntax(),
    min: () => m.library_progress_decimal_input_min({ value: rules.min! }),
    max: () => m.library_progress_decimal_input_max({ value: rules.max! }),
    precision: () => m.library_progress_decimal_input_precision({ places: progressDecimalPlaces(rules.step!) }),
    locator: () => m.library_progress_decimal_input_locator(),
  }[issue]();
  return (
    <p id={id} role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}

/** Text keeps invalid drafts and exact decimals intact; the form validates native rules before capture. */
export function ProgressDecimalInput({
  issue,
  rules = {},
  dimension,
  ...props
}: Omit<ComponentProps<typeof Input>, 'type' | 'inputMode'> & {
  dimension?: string | undefined;
  issue: ProgressInputIssue | null;
  rules?: ProgressDecimalRules | undefined;
}) {
  const errorId = useId();
  const hintId = useId();
  const elapsed = dimension === 'elapsed_seconds';
  return (
    <>
      <Input
        {...props}
        className={props.className}
        min={rules.min}
        max={rules.max}
        step={rules.step}
        type="text"
        inputMode={elapsed ? 'text' : 'decimal'}
        aria-invalid={issue ? true : undefined}
        aria-describedby={
          [props['aria-describedby'], elapsed ? hintId : null, issue ? errorId : null].filter(Boolean).join(' ') ||
          undefined
        }
      />
      {elapsed ? (
        <p id={hintId} className="text-sm text-muted-foreground">
          {m.library_audio_clock_hint()}
        </p>
      ) : null}
      {elapsed && issue === 'syntax' ? (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {m.library_audio_clock_invalid()}
        </p>
      ) : (
        <ProgressInputError id={errorId} issue={issue} rules={rules} />
      )}
    </>
  );
}
