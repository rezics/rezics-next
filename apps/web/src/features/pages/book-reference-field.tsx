import type { CustomField } from '@puckeditor/core';
import { ChoiceField } from '@rezics/ui/choice-field';
import { useId } from 'react';

type ReferenceField = CustomField<string> & {
  options: { value: string; label: string }[];
  prompt: string;
  empty: string;
};

// Puck memoizes the renderer. Read the latest choices from the resolved field on every render.
const BookReference: CustomField<string>['render'] = ({ field, name, value, onChange, readOnly }) => {
  const id = useId();
  const { options, prompt, empty } = field as ReferenceField;
  const valid = options.some((option) => option.value === value);
  return (
    <div className="grid min-w-0 gap-2 text-sm">
      <ChoiceField
        label={field.label || name}
        id={id}
        name={name}
        value={valid ? value : ''}
        disabled={readOnly || !options.length}
        aria-invalid={!valid}
        aria-describedby={!options.length ? `${id}-empty` : undefined}
        onValueChange={onChange}
        items={valid ? options : [{ value: '', disabled: true, label: prompt }, ...options]}
      />
      {!options.length && <p id={`${id}-empty`}>{empty}</p>}
    </div>
  );
};

export function bookReference(label: string, prompt: string, empty: string): ReferenceField {
  return { type: 'custom', label, prompt, empty, options: [], render: BookReference };
}
