import { useCallback } from 'react';
import { searchSubjectChoices, type SubjectChoice } from '../../../subject/choice-search';
import { EntityPicker } from '@rezics/ui/entity-picker';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import type { LibrarySubject } from '../../subject-summary';
import { displayLibraryTitle } from '../../title';

export type ProgressPickerSubject = SubjectChoice;

export function pickerSubject(subject: LibrarySubject): ProgressPickerSubject {
  return {
    id: subject.id,
    type: subject.type,
    title: displayLibraryTitle(subject.label, getLocale()).text,
    types: subject.types,
    typeLabel: subject.typeLabel ?? '',
    cover: subject.cover,
  };
}

async function search(text: string, signal: AbortSignal, isCurrent: () => boolean): Promise<ProgressPickerSubject[]> {
  const check = () => {
    if (signal.aborted || !isCurrent()) throw new Error('Progress choice search retired');
  };
  check();
  const choices = await searchSubjectChoices(text, signal, undefined, isCurrent);
  check();
  return choices;
}

const publicChoice = () => true;

export function ProgressPicker({
  value,
  onValueChange,
  label = m.library_progress_subject(),
  isCurrent = publicChoice,
  disabled = false,
}: {
  value: readonly ProgressPickerSubject[];
  onValueChange: (value: ProgressPickerSubject[]) => void;
  label?: string;
  isCurrent?: () => boolean;
  disabled?: boolean;
}) {
  const guardedSearch = useCallback(
    (text: string, signal: AbortSignal) => search(text, signal, isCurrent),
    [isCurrent],
  );
  return (
    <EntityPicker
      label={label}
      disabled={disabled}
      search={guardedSearch}
      canSearchAll={searchSubjectChoices.canSearchAll}
      searchPage={(text, signal, cursor) => searchSubjectChoices.page(text, signal, cursor, undefined, isCurrent)}
      src={coverSrc}
      value={value}
      onValueChange={(next) => {
        if (isCurrent()) onValueChange(next);
      }}
    />
  );
}
