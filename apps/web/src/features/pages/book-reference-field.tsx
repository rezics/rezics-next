import type { CustomField } from '@puckeditor/core';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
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
      <label htmlFor={id}>{field.label}</label>
      <NativeSelect
        className="w-full"
        id={id}
        name={name}
        value={valid ? value : ''}
        disabled={readOnly || !options.length}
        aria-invalid={!valid}
        aria-describedby={!options.length ? `${id}-empty` : undefined}
        onChange={(event) => onChange(event.currentTarget.value)}
      >
        {!valid && (
          <NativeSelectOption value="" disabled>
            {prompt}
          </NativeSelectOption>
        )}
        {options.map((option) => (
          <NativeSelectOption key={option.value} value={option.value}>
            {option.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {!options.length && <p id={`${id}-empty`}>{empty}</p>}
    </div>
  );
};

export function bookReference(label: string, prompt: string, empty: string): ReferenceField {
  return { type: 'custom', label, prompt, empty, options: [], render: BookReference };
}
