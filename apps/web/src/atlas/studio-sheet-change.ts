import type { AtlasDefinition, AtlasSheet, AtlasSource, AtlasEvent, AtlasWindow } from '@rezics/document/atlas';
import { changeOptional, newSheet, sameSource } from './studio-model';

export type SheetChange = {
  before: AtlasDefinition;
  after: AtlasDefinition;
  sheet: AtlasSheet;
  key: string | undefined;
  conflicts: Set<AtlasEvent | AtlasSheet>;
};

// Materialize only constraints that would stop being inherited. The reader tests a dated
// destination at the event date, independently of the event's own display interval.
function inherit<T extends AtlasSheet | AtlasEvent>(
  item: T,
  gate: AtlasWindow,
  conflicts: SheetChange['conflicts'],
): T {
  const next = { ...item };
  if (gate.chapter !== undefined) next.chapter = Math.max(gate.chapter, item.chapter ?? 1);
  if (gate.spoiler) next.spoiler = true;
  const choice = gate.choice?.trim();
  if (choice) {
    if (item.choice?.trim() && item.choice.trim() !== choice) conflicts.add(item);
    else next.choice = choice;
  }
  if (gate.branch) {
    if (item.branch && item.branch !== gate.branch) conflicts.add(item);
    else next.branch = gate.branch;
  }
  if ('at' in item && item.at !== null) {
    if ((gate.from !== undefined && !(item.at >= gate.from)) || (gate.until !== undefined && !(item.at <= gate.until)))
      conflicts.add(item);
  } else {
    if (gate.from !== undefined) next.from = Math.max(gate.from, item.from ?? gate.from);
    if (gate.until !== undefined) next.until = Math.min(gate.until, item.until ?? gate.until);
    if (next.from !== undefined && next.until !== undefined && !(next.from <= next.until)) conflicts.add(item);
  }
  return next;
}

// The reviewed snapshot is the only candidate the editor can apply. Missing source means removal.
export function planSheetChange(
  before: AtlasDefinition,
  sheet: AtlasSheet,
  source?: AtlasSource,
  newKey: string = crypto.randomUUID(),
): SheetChange {
  const conflicts: SheetChange['conflicts'] = new Set();
  const key = source ? newKey : undefined;
  if (source && sameSource(sheet.source, source)) return { before, after: before, sheet, key, conflicts };
  const sheets: AtlasSheet[] = [];
  for (const item of before.sheets) {
    if (item.key === sheet.key) {
      if (source) sheets.push({ ...sheet, ...newSheet(source, newKey), title: sheet.title });
      continue;
    }
    let next = item;
    if (item.parent === sheet.key)
      next = key ? { ...item, parent: key } : changeOptional(inherit(item, sheet, conflicts), 'parent', sheet.parent);
    if (item.bindings.some((binding) => binding.to === sheet.key)) {
      const bindings = item.bindings.flatMap((binding) => {
        if (binding.to !== sheet.key) return [binding];
        const changed = changeOptional(binding, 'to', key);
        return Object.keys(changed).length > 1 ? [changed] : [];
      });
      next = { ...next, bindings };
    }
    sheets.push(next);
  }
  // A child may precede its parent in the independent reading order.
  const root = sheets.findIndex((item) => !item.parent);
  if (root > 0) sheets.unshift(...sheets.splice(root, 1));
  const gates = new Map(sheet.bindings.map((binding) => [binding.marker, binding]));
  const events: AtlasEvent[] = [];
  for (const event of before.events) {
    if (event.sheet !== sheet.key) events.push(event);
    else if (key) {
      const gate = event.marker && gates.get(event.marker);
      const next = gate ? inherit(event, gate, conflicts) : event;
      events.push(changeOptional({ ...next, sheet: key }, 'marker', undefined));
    }
  }
  return { before, after: { ...before, sheets, events }, sheet, key, conflicts };
}

function sameWindow(a: AtlasWindow, b: AtlasWindow) {
  return (
    a.from === b.from &&
    a.until === b.until &&
    a.chapter === b.chapter &&
    a.choice === b.choice &&
    a.spoiler === b.spoiler &&
    a.branch === b.branch
  );
}

// Invert this one operation against the current draft. Keep current titles, notes, Subjects,
// floor labels and independent edits. Never restore a whole snapshot over a newer structure.
export function undoSheetChange(change: SheetChange, current: AtlasDefinition): AtlasDefinition | undefined {
  const { before, after, key, sheet } = change;
  if (current === after) return before;
  if (
    current.start !== after.start ||
    current.end !== after.end ||
    current.branches !== after.branches ||
    current.sheets.length !== after.sheets.length ||
    current.events.length !== after.events.length ||
    current.sheets.some((item, i) => item.key !== after.sheets[i]?.key) ||
    current.events.some((item, i) => item.key !== after.events[i]?.key)
  )
    return;
  const byKey = new Map(current.sheets.map((item, i) => [item.key, { item, expected: after.sheets[i]! }]));
  const sheets: AtlasSheet[] = [];
  for (const original of before.sheets) {
    if (original.key === sheet.key && !key) {
      sheets.push(sheet);
      continue;
    }
    const { item, expected } = byKey.get(original.key === sheet.key ? key! : original.key)!;
    if (original === expected) {
      if (key && (item.parent === key || item.bindings.some((binding) => binding.to === key))) return;
      sheets.push(item);
    } else {
      if (
        item.parent !== expected.parent ||
        item.bindings !== expected.bindings ||
        !sameWindow(item, expected) ||
        !sameSource(item.source, expected.source)
      )
        return;
      sheets.push(changeOptional({ ...original, title: item.title }, 'floor', item.floor));
    }
  }
  const events: AtlasEvent[] = [];
  let i = 0;
  for (const original of before.events) {
    if (original.sheet === sheet.key && !key) {
      events.push(original);
      continue;
    }
    const item = current.events[i]!,
      expected = after.events[i++]!;
    if (original === expected) {
      if (key && item.sheet === key) return;
      events.push(item);
    } else {
      if (
        item.sheet !== expected.sheet ||
        item.marker !== expected.marker ||
        item.at !== expected.at ||
        !sameWindow(item, expected)
      )
        return;
      const next = changeOptional({ ...original, title: item.title }, 'note', item.note);
      events.push(changeOptional(next, 'subjectId', item.subjectId));
    }
  }
  return { ...current, sheets, events };
}
