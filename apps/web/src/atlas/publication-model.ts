import type { AtlasDraft, AtlasWindow } from '@rezics/document/atlas';

type Field =
  | 'title'
  | 'description'
  | 'subjects'
  | 'calendar'
  | 'start'
  | 'end'
  | 'initial'
  | 'branches'
  | 'order'
  | 'key'
  | 'floor'
  | 'parent'
  | 'source'
  | 'sheet'
  | 'marker'
  | 'to'
  | 'target'
  | 'date'
  | 'note'
  | 'subject'
  | 'from'
  | 'until'
  | 'branch'
  | 'chapter'
  | 'choice'
  | 'spoiler';
type Fields = Partial<Record<Field, string | number | boolean | null | undefined>>;
type RecordKind = 'atlas' | 'sheet' | 'event' | 'marker';
type Entry = { kind: RecordKind; name: string; fields: Fields };

function rules(item: AtlasWindow) {
  const { from, until, branch, chapter, choice, spoiler } = item;
  return { from, until, branch, chapter, choice, spoiler: spoiler || undefined };
}

// Compare immutable authored fields by stable identity. No drawing, profile, Subject or journal reads.
function entries({ title, description, subjectIds, definition }: AtlasDraft) {
  const rows = new Map<string, Entry>();
  const { calendar, start, end, initial, branches, sheets, events } = definition;
  rows.set('atlas', {
    kind: 'atlas',
    name: title,
    fields: {
      title,
      description: description || undefined,
      subjects: subjectIds.join('\n') || undefined,
      calendar,
      start,
      end,
      initial,
      branches: branches.map((name, index) => index + 1 + '. ' + name).join('\n') || undefined,
    },
  });
  const names = new Map(sheets.map((sheet) => [sheet.key, [sheet.title, sheet.floor].filter(Boolean).join(' · ')]));
  sheets.forEach((sheet, index) => {
    const { postId, revisionId, occurrenceId } = sheet.source;
    const name = names.get(sheet.key)!;
    rows.set('sheet/' + sheet.key, {
      kind: 'sheet',
      name,
      fields: {
        order: index + 1,
        key: sheet.key,
        title: sheet.title,
        floor: sheet.floor,
        parent: sheet.parent,
        source: [postId, revisionId, occurrenceId].join('\n'),
        ...rules(sheet),
      },
    });
    for (const item of sheet.bindings) {
      rows.set(JSON.stringify(['marker', sheet.key, item.marker]), {
        kind: 'marker',
        name: name + ' · ' + item.marker,
        fields: { sheet: sheet.key, marker: item.marker, to: item.to, target: item.target, ...rules(item) },
      });
    }
  });
  events.forEach((event, index) => {
    rows.set('event/' + event.key, {
      kind: 'event',
      name: event.title + ' · ' + names.get(event.sheet),
      fields: {
        order: index + 1,
        key: event.key,
        title: event.title,
        date: event.at,
        sheet: event.sheet,
        marker: event.marker,
        note: event.note,
        subject: event.subjectId,
        ...rules(event),
      },
    });
  });
  return rows;
}

export function publicationChanges(selected: AtlasDraft, released?: AtlasDraft) {
  const before = released && entries(released);
  const after = entries(selected);
  const keys = new Set([...after.keys(), ...(before?.keys() ?? [])]);
  return [...keys].flatMap((key) => {
    const a = before?.get(key),
      b = after.get(key);
    const { name, kind, fields } = (b ?? a)!;
    const changed = (Object.keys(fields) as Field[]).filter((field) => a?.fields[field] !== b?.fields[field]);
    if (!changed.length) return [];
    return [
      {
        key,
        name,
        kind,
        added: !a,
        removed: !b,
        fields: changed.map((field) => ({ field, before: a?.fields[field], after: b?.fields[field] })),
      },
    ];
  });
}
