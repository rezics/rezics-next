import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { useState } from 'react';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { pageText } from '../pages/shared';
import { mapPicker } from '../../search/picker-suggestions';
import { relationPicker } from './relation-editor-search';
import type { SnakInput, StatementFieldsRead } from './statement-editor-contract';

export const citedWorkProperty = 'schema:citation';

/** Present useful citation fields first without restricting a release's other supported reference parts. */
export function referenceProperties(read: StatementFieldsRead) {
  const preferred = [
    'schema:url',
    citedWorkProperty,
    'schema:name',
    'schema:pagination',
    'rezics:chapterLocator',
    'rezics:timecode',
    'wdt:P813',
    'wdt:P1065',
    'rezics:note',
  ];
  const available = new Set(Object.keys(read.release.properties));
  return [...preferred.filter((id) => available.delete(id)), ...available];
}

export function CitedWorkPicker({
  part,
  read,
  locale,
  onChange,
}: {
  part: SnakInput;
  read: StatementFieldsRead;
  locale: string;
  onChange: (next: SnakInput['value']) => void;
}) {
  const [picked, setPicked] = useState<EntityPickerSubject>();
  const targets = read.release.properties[citedWorkProperty]?.targets ?? [];
  const admitted = (item: EntityPickerSubject) =>
    item.types.some(
      (type) => targets.includes(type) || read.release.types[type]?.bases?.some((base) => targets.includes(base)),
    );
  const id = part.value.type === 'value' && typeof part.value.content === 'string' ? part.value.content : '';
  const entry = id && Object.hasOwn(read.public.related, id) ? read.public.related[id] : undefined;
  const title = pageText(entry?.labels, locale).text;
  const current =
    picked?.id === id && admitted(picked)
      ? picked
      : id && title
        ? { id, title, types: entry?.type ? [entry.type] : [], typeLabel: '', cover: null }
        : undefined;
  const o = { locale: locale as never };
  return (
    <div className="min-w-0 space-y-1">
      {id && !current && <span className="text-sm text-muted-foreground">{m.candidate_value_unavailable({}, o)}</span>}
      <EntityPicker
        label={m.sources_cited_work({}, o)}
        value={current ? [current] : []}
        src={coverSrc}
        search={mapPicker(relationPicker(locale), (items) => items.filter(admitted))}
        onValueChange={([item]) => {
          if (item && !admitted(item)) return;
          setPicked(item);
          onChange({ type: 'value', content: item?.id ?? '' });
        }}
      />
    </div>
  );
}
