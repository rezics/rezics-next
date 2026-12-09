import { useLayoutEffect, useRef, useState } from 'react';
import { quantityDecimalFromInput } from '@rezics/filter';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';

export type ConditionRangeDatatype = 'quantity' | 'time';
type RangeValue = string | number | undefined;
type RangeDraft = { valid: true; value: RangeValue } | { valid: false };
export type ConditionRangeDraft = { current?: { raw: string; value: RangeValue } };

const numericGrammar = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

export function parseConditionRangeDraft(raw: string, datatype: ConditionRangeDatatype): RangeDraft {
  if (raw === '') return { valid: true, value: undefined };
  if (datatype === 'quantity') {
    const value = quantityDecimalFromInput(raw);
    return value === undefined ? { valid: false } : { valid: true, value };
  }
  if (!numericGrammar.test(raw)) return { valid: false };
  const value = Number(raw);
  return Number.isSafeInteger(value) ? { valid: true, value } : { valid: false };
}

export function applyConditionRangeDraft(
  raw: string,
  datatype: ConditionRangeDatatype,
  onValue: (value: RangeValue) => void,
  setValidity: (message: string) => void,
  errorMessage: string,
): RangeDraft {
  const parsed = parseConditionRangeDraft(raw, datatype);
  setValidity(parsed.valid ? '' : errorMessage);
  if (parsed.valid) onValue(parsed.value);
  return parsed;
}

export function ConditionRangeInput({
  value,
  draft,
  datatype,
  label,
  locale,
  onValue,
  id,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
}: {
  value: RangeValue;
  draft: ConditionRangeDraft;
  datatype: ConditionRangeDatatype;
  label: string;
  locale: string;
  onValue(value: RangeValue): void;
  id: string;
  'aria-invalid': boolean;
  'aria-describedby'?: string;
}) {
  const committed = datatype === 'quantity' && value !== undefined ? String(value) : value;
  const [state, setState] = useState(() => draft.current ?? { raw: committed?.toString() ?? '', value: committed });
  const { raw, value: previous } = state;
  const setDraft = (next: typeof state) => {
    draft.current = next;
    setState(next);
  };
  const input = useRef<HTMLInputElement>(null);
  if (!Object.is(previous, committed)) {
    setDraft({ raw: committed?.toString() ?? '', value: committed });
  }

  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const error = parseConditionRangeDraft(raw, datatype).valid
    ? undefined
    : m.search_reader_condition_format({ field: label }, options);
  const errorId = `${id}-draft-error`;
  useLayoutEffect(() => input.current?.setCustomValidity(error ?? ''), [error]);

  return (
    <>
      <Input
        ref={input}
        {...{ id }}
        type="text"
        inputMode="decimal"
        value={raw}
        aria-invalid={ariaInvalid || error !== undefined}
        aria-describedby={[ariaDescribedBy, error ? errorId : undefined].filter(Boolean).join(' ') || undefined}
        onChange={(event) => {
          const text = event.currentTarget.value;
          const next = applyConditionRangeDraft(
            text,
            datatype,
            onValue,
            (message) => event.currentTarget.setCustomValidity(message),
            m.search_reader_condition_format({ field: label }, options),
          );
          setDraft({ raw: text, value: next.valid ? next.value : committed });
        }}
      />
      {error && (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  );
}
