import type { TableCopy } from './copy';
import { available, convert, type Column, type Draft, type Field } from './csv';
import { cell } from './csv-output';
import { withAnswer, writeTable, type ResearchTable, type Study } from './records';

type Block = 'blank' | 'repeated' | 'ambiguous' | 'invalid' | 'needsTitle';

export type Comparison = {
  index: number;
  existing: Study | undefined;
  proposed: Study;
  fields: Field[];
  errors: Map<number, string>;
  repeated: readonly number[];
  ambiguous: readonly number[];
  block: Block | undefined;
};

export type KeyFields = readonly [Field] | readonly [Field, Field];

export function mappedKey(fields: Field[], first: Column['target'], second: Column['target']): KeyFields | undefined {
  const eligible = fields.filter((field) => field.target === 'source' || field.property?.type === 'text');
  const primary = eligible.find((field) => field.target === first);
  if (!primary) return;
  if (!second) return [primary];
  const other = eligible.find((field) => field.target === second);
  if (other && other.index !== primary.index) return [primary, other];
}

type Key = readonly [string, string?];

function keyOf([first, second]: KeyFields, read: (field: Field) => string): Key {
  return second ? [read(first), read(second)] : [read(first)];
}

// Omitted second field is a single key. A selected second field with a blank value never matches.
// Separate maps keep even delimiter-like text literal and preserve the component order.
function indexKeys(values: Key[]) {
  const index = new Map<string, Map<string | undefined, number[]>>();
  values.forEach(([first, second], position) => {
    if (!first.trim() || (second !== undefined && !second.trim())) return;
    const group = index.get(first) ?? new Map<string | undefined, number[]>();
    const positions = group.get(second) ?? [];
    positions.push(position);
    group.set(second, positions);
    index.set(first, group);
  });
  return ([first, second]: Key) => index.get(first)?.get(second);
}

// Compare the complete file, independent of filters, board position or checked records.
export function compareSheet(
  table: ResearchTable,
  drafts: Draft[],
  fields: Field[],
  keyFields: KeyFields,
  copy: TableCopy,
  single: string,
) {
  const keys = drafts.map((draft) => keyOf(keyFields, (field) => draft.cells[field.index]!));
  const incoming = indexKeys(keys);
  const current = table.rows.map((row) => keyOf(keyFields, (field) => cell(row, field.target)));
  const stored = indexKeys(current);
  const comparisons = drafts.map((draft, index): Comparison => {
    const value = keys[index]!;
    const occurrences = incoming(value);
    const matches = stored(value);
    const repeated = occurrences && occurrences.length > 1 ? occurrences : [];
    const ambiguous = matches && matches.length > 1 ? matches : [];
    const existing = matches?.length === 1 ? table.rows[matches[0]!] : undefined;
    // Omitted cells must never pick up a new row's defaults during an update.
    const included = existing ? fields.filter((field) => draft.cells[field.index]!.trim()) : fields;
    const { row, errors } = convert(draft, included, existing?.id ?? table.nextId, copy, single);
    let block: Block | undefined;
    if (!occurrences) block = 'blank';
    else if (repeated.length) block = 'repeated';
    else if (ambiguous.length) block = 'ambiguous';
    else if (!existing && !fields.some((field) => field.target === 'title')) block = 'needsTitle';
    else if (errors.size) block = 'invalid';

    const changes = existing
      ? included.filter(
          (field) =>
            !keyFields.some((part) => part.index === field.index) &&
            !errors.has(field.index) &&
            cell(existing, field.target) !== cell(row, field.target),
        )
      : fields;
    return { index, existing, proposed: row, fields: changes, errors, block, repeated, ambiguous };
  });
  return { comparisons, absent: current.filter((value) => !incoming(value)).length };
}

export type Decisions = ReadonlyMap<number, readonly number[]>;

export function applySheet(table: ResearchTable, comparisons: Comparison[], choices: Decisions) {
  const additions: Study[] = [];
  const updates = new Map<number, Study>();
  for (const { index, block, existing, proposed, fields } of comparisons) {
    const chosen = choices.get(index);
    if (!chosen?.length) continue;
    const selected = fields.filter((field) => chosen.includes(field.index));
    if (block || chosen.length !== selected.length) throw new Error('Review this row again');
    if (!existing) {
      if (chosen.length !== fields.length || additions.length >= available(table)) throw new Error('Cannot add row');
      additions.push({ ...proposed, id: table.nextId + additions.length });
      continue;
    }
    const next = { ...existing };
    for (const { target } of selected) {
      if (target === 'title' || target === 'year' || target === 'source' || target === 'finding' || target === 'status')
        Object.assign(next, { [target]: proposed[target] });
      else next.answers = withAnswer(next.answers, target, proposed.answers?.[target]);
    }
    updates.set(next.id, next);
  }
  if (!choices.size || additions.length + updates.size !== choices.size) throw new Error('Selection changed');
  const candidate = {
    ...table,
    nextId: table.nextId + additions.length,
    rows: [...additions, ...table.rows.map((row) => updates.get(row.id) ?? row)],
  };
  writeTable(candidate, true);
  return candidate;
}
