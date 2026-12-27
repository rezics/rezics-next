import { ChoiceField } from '@rezics/ui/choice-field';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import { optionLabel, propertyLabel } from './labels';
import type { TableCopy } from './copy';
import { lengths, withAnswer, type Answers, type Property } from './records';

export function AnswerFields({
  properties,
  values,
  copy,
  change,
  filter = false,
}: {
  properties: Property[];
  values: Answers | undefined;
  copy: TableCopy;
  change: (values: Answers) => void;
  filter?: boolean;
}) {
  return properties.map((property) => {
    const { key, type } = property;
    const name = propertyLabel(property.name, copy);
    const value = values?.[key] ?? '';
    const update = (value: string | number) => change(withAnswer(values, key, value));
    if (property.type === 'choice')
      return (
        <ChoiceField
          key={key}
          wrap
          label={name}
          value={String(value)}
          items={[
            { value: '', label: filter ? m.library_copy_filter_any() : m.subject_value_none() },
            ...property.options.map((value) => ({ value, label: optionLabel(property, value) })),
          ]}
          onValueChange={update}
        />
      );
    const count = type === 'count';
    const hint = filter ? (count ? m.refinement_lower() : copy.contains) : count ? copy.count : '';
    return (
      <label key={key} className="grid min-w-0 gap-1.5 text-sm font-medium">
        <span>
          <bdi>{name}</bdi>
          {hint && <span className="font-normal text-muted-foreground"> · {hint}</span>}
        </span>
        <Input
          dir="auto"
          className="ui-control"
          autoComplete="off"
          inputMode={count ? 'numeric' : 'text'}
          pattern={count ? '[0-9]{1,9}' : undefined}
          title={count ? copy.count : undefined}
          maxLength={count ? (filter ? 9 : 32) : lengths.answer}
          value={value}
          onChange={(event) => {
            const raw = event.target.value;
            if (!count) update(raw.trim() ? raw : '');
            else if (/^\d{0,9}$/.test(raw)) update(raw ? Number(raw) : '');
            // Keep invalid pasted counts visible in the draft. The form pattern blocks submission.
            else if (!filter) update(raw);
          }}
        />
      </label>
    );
  });
}
