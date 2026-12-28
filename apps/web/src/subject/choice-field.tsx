import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useId, useState } from 'react';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { contentSubjectPreset } from '../threads/content-subject-search';
import { searchSubjectChoices } from './choice-search';

/** A named form field requires a committed choice. Directory jumps can stay empty. */
export function SubjectField({
  label,
  type,
  name,
  labelName,
  initial,
  onSelect,
  disabled,
}: {
  label: string;
  type?: string;
  name?: string;
  labelName?: string;
  initial?: { id: string; label: string };
  onSelect?: (id: string) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const [selection, setSelection] = useState<EntityPickerSubject[]>();
  const value =
    selection ??
    (initial
      ? [
          contentSubjectPreset(
            initial.id,
            initial.label && initial.label !== initial.id ? initial.label : shortenIdentifier(initial.id),
          ),
        ]
      : []);
  const selected = value[0];
  const summary = selected
    ? [selected.title, selected.typeLabel, selected.year].filter((fact) => fact != null && fact !== '').join(' · ')
    : '';
  return (
    <Field className="min-w-0 gap-1.5">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <EntityPicker
        inputId={id}
        name={name}
        required={!!name}
        label={label}
        placeholder={m.subject_lookup_hint()}
        disabled={!!disabled}
        multiple={false}
        value={value}
        src={coverSrc}
        key={type}
        search={(text, signal) => searchSubjectChoices(text, signal, type)}
        searchPage={(text, signal, cursor) => searchSubjectChoices.page(text, signal, cursor, type)}
        canSearchAll={searchSubjectChoices.canSearchAll}
        onValueChange={(next) => {
          setSelection(next);
          if (next[0]) onSelect?.(next[0].id);
        }}
      />
      {labelName && <input type="hidden" name={labelName} value={summary} disabled={disabled} />}
    </Field>
  );
}
