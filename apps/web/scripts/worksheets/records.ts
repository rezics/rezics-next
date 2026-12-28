import { parseCatalogueJson } from '@rezics/definitions/catalogue';
import { readTable, fileLimit, capacity, writeTable, type ResearchTable } from '@rezics/definitions/research-table';
import { readCsv } from '../../src/knowledge/table/csv';
import { cell } from '../../src/knowledge/table/csv-output';
import { readMemoSheet } from '../../src/knowledge/table/memo-sheet';
import { indexKeys, type TextKey } from '../../src/knowledge/table/text-keys';

export type Row = { number: number; table?: ResearchTable; get: (column: string) => string };
export type Finding = { state: string; row?: number; other?: number; [field: string]: unknown };
export type Report = { findings: Finding[]; file?: { name: string; text: string } };
export type Check = {
  name: string;
  fields: string;
  compare?: string;
  option?: string;
  run: (rows: Row[], other: Row[], option: string) => Report;
};

const fieldName = (name: string) => name.trim().normalize().toLowerCase();
function sheet(header: string[], rows: string[][], ids?: number[]) {
  const columns = new Map<string, number>();
  for (const [i, title] of header.entries()) {
    const label = fieldName(title);
    if (!label || columns.has(label)) throw Error('Give every column a distinct name');
    columns.set(label, i);
  }
  if (!rows.length || rows.length > capacity) throw Error('Supply 1 to ' + capacity + ' records');
  return rows.map((values, i) => ({
    number: ids?.[i] ?? i + 1,
    get: (name: string) => {
      const index = columns.get(fieldName(name));
      if (index === undefined) throw Error('Missing column ' + name);
      return values[index]!;
    },
  }));
}

export async function readRows(file: File) {
  if (file.size > fileLimit) throw Error('File too large');
  if (/\.json(ld)?$/i.test(file.name)) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const data = parseCatalogueJson(bytes, fileLimit);
    if (data && typeof data === 'object' && 'memos' in data) {
      const { candidates } = await readMemoSheet(file);
      const first = candidates[0];
      if (!first || 'issue' in first) throw Error('Use completed memos with the same template');
      const rows = candidates.map((candidate) => {
        if ('issue' in candidate || JSON.stringify(candidate.labels) !== JSON.stringify(first.labels))
          throw Error('Check memo ' + candidate.number + ' and its template');
        return [candidate.heading, ...candidate.values];
      });
      return sheet(['Observation time', ...first.labels], rows);
    }
    if (data && typeof data === 'object' && '@type' in data && data['@type'] === 'ItemList') {
      if (
        !('itemListElement' in data) ||
        !Array.isArray(data.itemListElement) ||
        !('numberOfItems' in data) ||
        typeof data.numberOfItems !== 'number' ||
        data.itemListElement.length !== data.numberOfItems ||
        data.numberOfItems > capacity
      )
        throw Error('Expected a complete Collection');
      return sheet(
        ['Source'],
        data.itemListElement.map((item, i) => {
          if (item?.position !== i + 1 || typeof item.identifier !== 'string' || !item.identifier.trim())
            throw Error('Use a static export with entry identifiers in order');
          return [item.identifier];
        }),
      );
    }
    const table = readTable(bytes);
    const fixed = ['title', 'source', 'finding', 'year', 'status'] as const;
    const props = table.properties ?? [];
    return sheet(
      [...fixed, ...props.map((p) => p.name)],
      table.rows.map((r) => [...fixed.map((k) => cell(r, k)), ...props.map((p) => cell(r, p.key))]),
      table.rows.map((r) => r.id),
    ).map((r) => ({ ...r, table }));
  }
  const { header, rows } = await readCsv(file, /\.tsv$/i.test(file.name) ? '\t' : ',');
  return sheet(header, rows);
}

export async function checkFiles(check: Check, files: File[], option = '') {
  if (files.length !== (check.compare ? 2 : 1)) throw Error('Choose the required files in order');
  if (Boolean(check.option) !== Boolean(option.trim())) throw Error('Expected ' + (check.option ?? 'no option'));
  const rows = await readRows(files[0]!);
  const other = files[1] ? await readRows(files[1]) : [];
  for (const label of check.fields.split(',')) rows[0]!.get(label);
  if (check.compare) for (const label of check.compare.split(',')) other[0]!.get(label);
  return check.run(rows, other, option);
}

// Use the validated backup as the starting copy. Never carry private reference handles into a delivery.
export function fillBlanks(rows: Row[], column: string, values: Map<number, string>) {
  const table = rows[0]?.table;
  const field = table?.properties?.find((p) => fieldName(p.name) === fieldName(column));
  if (!table || !field || field.type !== 'text' || !values.size) return;
  const revised = table.rows.map((row) => {
    const value = values.get(row.id);
    return !value || row.answers?.[field.key] !== undefined
      ? row
      : { ...row, answers: { ...row.answers, [field.key]: value } };
  });
  return { name: 'revealed.research-table.json', text: writeTable({ ...table, rows: revised }, false) };
}

export function count(value: string) {
  return /^\d{1,9}$/.test(value) ? Number(value) : null;
}
export function day(value: string) {
  if (
    !/^(?!0000)\d{4}-\d\d-\d\d$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value
  )
    throw Error('Use a real day in YYYY-MM-DD format');
  return value;
}
export function groups(rows: Row[], field: string) {
  const result = new Map<string, Row[]>();
  for (const row of rows) {
    const value = row.get(field);
    const list = result.get(value) ?? [];
    list.push(row);
    result.set(value, list);
  }
  return result;
}
export function repeat(rows: Row[], field: string): Finding[] {
  return Array.from(groups(rows, field), ([value, list]) =>
    !value.trim() || list.length > 1
      ? [{ state: value.trim() ? 'repeated' : 'missing', field, value, rows: list.map((r) => r.number) }]
      : [],
  ).flat();
}

// Make both directions explicit. An ambiguous match never enters a downstream calculation.
export function reconcile(
  rows: Row[],
  other: Row[],
  keys: string,
  nextKeys: string,
  match: (left: Row, right: Row) => Finding,
) {
  const getKey =
    (labels: string) =>
    (r: Row): TextKey => {
      const [a, b] = labels.split(',');
      return b ? [r.get(a!), r.get(b)] : [r.get(a!)];
    };
  const left = rows.map(getKey(keys)),
    right = other.map(getKey(nextKeys));
  const existing = indexKeys(left),
    incoming = indexKeys(right);
  const findings: Finding[] = [];
  rows.forEach((row, i) => {
    const key = left[i]!,
      here = existing(key),
      there = incoming(key);
    const base = { row: row.number, key };
    if (!here) findings.push({ ...base, state: 'blank key' });
    else if (here.length > 1 || (there && there.length > 1)) findings.push({ ...base, state: 'ambiguous' });
    else if (!there) findings.push({ ...base, state: 'absent' });
    else {
      const next = other[there[0]!]!;
      findings.push({ ...base, other: next.number, ...match(row, next) });
    }
  });
  other.forEach((row, i) => {
    const key = right[i]!,
      here = incoming(key),
      there = existing(key);
    if (!here || !there || here.length > 1 || there.length > 1)
      findings.push({
        state: !here ? 'blank key' : here.length > 1 || (there && there.length > 1) ? 'ambiguous' : 'new',
        other: row.number,
        key,
      });
  });
  return findings;
}

export function difference(a: string, b: string): Finding {
  return { state: !a.trim() || !b.trim() ? 'unknown' : a === b ? 'same' : 'different', expected: a, observed: b };
}
export function comparison(name: string, keys: string, fields: string): Check {
  const labels = fields.split(',');
  return {
    name,
    fields: keys + ',' + fields,
    compare: keys + ',' + fields,
    run: (rows, other) => ({
      findings: reconcile(rows, other, keys, keys, (a, b) => {
        const changes = labels
          .map((field) => ({ field, ...difference(a.get(field), b.get(field)) }))
          .filter((c) => c.state !== 'same');
        return {
          state: changes.some((c) => c.state === 'unknown') ? 'unknown' : changes.length ? 'different' : 'same',
          changes,
        };
      }),
    }),
  };
}
