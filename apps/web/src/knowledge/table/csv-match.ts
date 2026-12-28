import type { TableCopy } from './copy';
import { available, convert, type Draft, type Field } from './csv';
import { cell } from './csv-output';
import { withAnswer, writeTable, type ResearchTable, type Study } from './records';

type Block = 'blank' | 'repeated' | 'ambiguous' | 'invalid' | 'needsTitle';

export type Comparison = {
  index: number;
  existing: Study | undefined;
  proposed: Study;
  fields: Field[];
  errors: Map<number, string>;
  block: Block | undefined;
};

function indexKeys(values: string[]) {
  const index = new Map<string, number[]>();
  values.forEach((value, position) => {
    if (!value.trim()) return;
    const positions = index.get(value) ?? [];
    positions.push(position);
    index.set(value, positions);
  });
  return index;
}

// Compare the complete file, independent of filters, board position or checked records.
export function compareSheet(
  table: ResearchTable,
  drafts: Draft[],
  fields: Field[],
  key: Field,
  copy: TableCopy,
  single: string,
) {
  const keys = drafts.map((draft) => draft.cells[key.index]!);
  const incoming = indexKeys(keys);
  const current = table.rows.map((row) => cell(row, key.target));
  const stored = indexKeys(current);
  const comparisons = drafts.map((draft, index): Comparison => {
    const value = keys[index]!;
    const matches = stored.get(value);
    const existing = matches?.length === 1 ? table.rows[matches[0]!] : undefined;
    // Omitted cells must never pick up a new row's defaults during an update.
    const included = existing ? fields.filter((field) => draft.cells[field.index]!.trim()) : fields;
    const { row, errors } = convert(draft, included, existing?.id ?? table.nextId, copy, single);
    let block: Block | undefined;
    if (!value.trim()) block = 'blank';
    else if (incoming.get(value)!.length > 1) block = 'repeated';
    else if (matches && matches.length > 1) block = 'ambiguous';
    else if (!existing && !fields.some((field) => field.target === 'title')) block = 'needsTitle';
    else if (errors.size) block = 'invalid';

    const changes = existing
      ? included.filter(
          (field) =>
            field.index !== key.index &&
            !errors.has(field.index) &&
            cell(existing, field.target) !== cell(row, field.target),
        )
      : fields;
    return { index, existing, proposed: row, fields: changes, errors, block };
  });
  return { comparisons, absent: current.filter((value) => !incoming.has(value)).length };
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
  const candidate = {
    ...table,
    nextId: table.nextId + additions.length,
    rows: [...additions, ...table.rows.map((row) => updates.get(row.id) ?? row)],
  };
  writeTable(candidate, true);
  return candidate;
}
