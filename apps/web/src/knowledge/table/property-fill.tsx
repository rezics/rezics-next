import { ChoiceField } from '@rezics/ui/choice-field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { answerLabel, optionLabel } from './labels';
import { fillCopy } from './property-fill-copy';
import { lengths, withAnswer, type Property, type Study } from './records';

function propertyValue(field: Property, raw: string) {
  switch (field.type) {
    case 'count':
      return /^\d{1,9}$/.test(raw) ? Number(raw) : undefined;
    case 'choice':
      return field.options.includes(raw) ? raw : undefined;
    case 'text':
      return raw.trim() && raw.length <= lengths.answer && !/[\r\n]/.test(raw) ? raw : undefined;
  }
}

export function fillLabel(field: Property, value: string | number | undefined) {
  if (value !== undefined && field.type === 'text') return `“${value}”`;
  return answerLabel(field, value);
}

export function planFill(field: Property, raw: string, rows: Study[], included: ReadonlySet<number>, replace: boolean) {
  const value = propertyValue(field, raw);
  const changes = new Map<number, Study>();
  let blanks = 0;
  let same = 0;
  let existing = 0;
  for (const row of rows) {
    if (!included.has(row.id)) continue;
    const previous = row.answers?.[field.key];
    if (previous === undefined) blanks++;
    else if (previous === value) {
      same++;
      continue;
    } else {
      existing++;
      if (!replace) continue;
    }
    if (value !== undefined) changes.set(row.id, { ...row, answers: withAnswer(row.answers, field.key, value) });
  }
  return { changes, value, blanks, same, existing };
}

export function FillInput({ field, raw, change }: { field: Property; raw: string; change: (raw: string) => void }) {
  const words = fillCopy[getLocale()];
  const label = m.correction_value();
  if (field.type === 'choice') {
    return (
      <ChoiceField
        wrap
        label={label}
        value={raw}
        items={[
          { value: '', label: m.subject_value_none(), disabled: true },
          ...field.options.map((value) => ({ value, label: optionLabel(field, value) })),
        ]}
        onValueChange={change}
      />
    );
  }
  const invalid = !!raw && propertyValue(field, raw) === undefined;
  const number = field.type === 'count';
  const hint = number ? words.count : words.text;
  return (
    <label className="grid min-w-0 gap-1.5 text-sm font-medium">
      {label}
      {/* Preserve pasted line breaks for validation. A single-line input would join two counts. */}
      <Textarea
        rows={1}
        className="ui-control max-h-28 min-h-9 whitespace-pre-wrap rounded-2xl py-2"
        dir="auto"
        autoComplete="off"
        inputMode={number ? 'numeric' : 'text'}
        aria-invalid={invalid}
        placeholder={hint}
        value={raw}
        maxLength={lengths.answer + 1}
        onChange={(event) => change(event.target.value)}
      />
      {invalid && (
        <span role="alert" className="text-destructive">
          {hint}
        </span>
      )}
    </label>
  );
}
