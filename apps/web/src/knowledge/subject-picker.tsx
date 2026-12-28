import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useSubjectLabels } from '../subject/public-labels';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { useState } from 'react';
import { coverSrc } from '../media/cover-src';
import { mapPicker } from '../search/picker-suggestions';
import { contentSubjectPreset, searchContentSubjects } from '../threads/content-subject-search';

export function KnowledgeSubjectPicker({
  ids,
  resolve = false,
  anchorId,
  label,
  disabled,
  onChange,
}: {
  ids: readonly string[];
  resolve?: boolean;
  anchorId?: string | undefined;
  label: string;
  disabled: boolean;
  onChange: (ids: string[]) => void;
}) {
  const [selected, setSelected] = useState<readonly EntityPickerSubject[]>([]);
  const selectedById = new Map(selected.map((subject) => [subject.id, subject]));
  const saved = ids.filter((id) => !selectedById.has(id));
  const labels = useSubjectLabels(resolve ? saved : []);
  const value = ids.map(
    (id) => selectedById.get(id) ?? contentSubjectPreset(id, labels.get(id) ?? shortenIdentifier(id, ids)),
  );
  const capacity = !anchorId || ids.includes(anchorId) ? 64 : 63;
  return (
    <EntityPicker
      label={label}
      src={coverSrc}
      multiple
      value={value}
      disabled={disabled}
      search={
        value.length >= capacity
          ? async () => []
          : mapPicker(searchContentSubjects, (items) => items.filter((subject) => subject.id !== anchorId))
      }
      onValueChange={(subjects) => {
        if (subjects.length > capacity) return;
        setSelected(subjects.filter((subject) => !saved.includes(subject.id)));
        onChange(subjects.map((subject) => subject.id));
      }}
    />
  );
}
