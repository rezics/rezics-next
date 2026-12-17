import { useId, useState } from 'react';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { coverSrc } from '../media/cover-src';
import { contentSubjectPreset, searchContentSubjects } from '../threads/content-subject-search';
import { useSubjectLabels } from './common';

export function TextField({
  label,
  value,
  change,
  limit = 512,
}: {
  label: string;
  value: string;
  change: (text: string) => void;
  limit?: number;
}) {
  const id = useId();
  return (
    <Field className="gap-1">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input id={id} maxLength={limit} value={value} onChange={(e) => change(e.currentTarget.value)} />
    </Field>
  );
}

export function SelectField({
  label,
  value,
  change,
  options,
}: {
  label: string;
  value: string;
  change: (key: string) => void;
  options: [string, string][];
}) {
  const id = useId();
  return (
    <Field className="gap-1">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <NativeSelect className="w-full" id={id} value={value} onChange={(e) => change(e.currentTarget.value)}>
        {options.map(([key, name]) => (
          <NativeSelectOption key={key} value={key}>
            {name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </Field>
  );
}

export function CheckField({
  label,
  value,
  change,
  disabled = false,
}: {
  label: string;
  value: boolean;
  change: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <Field orientation="horizontal" className="w-fit gap-2">
      <Checkbox id={id} checked={value} disabled={disabled} onCheckedChange={change} />
      <FieldLabel className="min-h-10 cursor-pointer" htmlFor={id}>
        {label}
      </FieldLabel>
    </Field>
  );
}

export function Subjects({
  label,
  ids,
  change,
  type,
  multiple = false,
}: {
  label: string;
  ids: string[];
  change: (ids: string[]) => void;
  type?: string;
  multiple?: boolean;
}) {
  const [hints, setHints] = useState<EntityPickerSubject[]>([]);
  const labels = useSubjectLabels(ids);
  return (
    <div className="grid min-w-0 gap-1">
      <span className="text-sm font-medium">{label}</span>
      <EntityPicker
        label={label}
        src={coverSrc}
        multiple={multiple}
        value={ids.map(
          (id) => hints.find((hint) => hint.id === id) ?? contentSubjectPreset(id, labels.get(id) ?? label),
        )}
        search={(text, signal) => searchContentSubjects(text, signal, type)}
        onValueChange={(next) => {
          if (next.length <= 64) {
            setHints(next);
            change(next.map((item) => item.id));
          }
        }}
      />
    </div>
  );
}
