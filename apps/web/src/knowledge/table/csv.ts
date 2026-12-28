import type { TableCopy } from './copy';
import {
  capacity,
  distinct,
  fileLimit,
  keys,
  lengths,
  stages,
  type Property,
  type PropertyKey,
  type ResearchTable,
  type Study,
} from './records';

export const maxColumns = 32;
export const cellLimit = 4096;
export type Delimiter = ',' | '\t' | ';';

// The diary reader uses fixed column names. Here position is identity, including
// blank and repeated headers. Bound the record and cell counts during the scan.
export async function readCsv(file: File, delimiter: Delimiter = ',') {
  if (file.size > fileLimit) throw new Error('File too large');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  if (text.includes('\0')) throw new Error('Invalid text');
  const rows: string[][] = [];
  let cursor = 0;
  while (cursor < text.length) {
    if (text[cursor] === '\n' || text[cursor] === '\r') {
      cursor++;
      continue;
    }
    if (rows.length > capacity) throw new Error('Too many records');
    const cells: string[] = [];
    while (true) {
      if (cells.length >= maxColumns) throw new Error('Too many columns');
      let value: string;
      if (text[cursor] === '"') {
        const start = ++cursor;
        while (true) {
          cursor = text.indexOf('"', cursor);
          if (cursor === -1 || cursor - start > 2 * cellLimit) throw new Error('Invalid quoted cell');
          if (text[cursor + 1] !== '"') break;
          cursor += 2;
        }
        value = text.slice(start, cursor++).replaceAll('""', '"').replace(/\r\n?/g, '\n');
      } else {
        const start = cursor;
        while (cursor < text.length && text[cursor] !== delimiter && !'\r\n'.includes(text[cursor]!)) {
          if (text[cursor] === '"' || cursor - start >= cellLimit) throw new Error('Invalid cell');
          cursor++;
        }
        value = text.slice(start, cursor);
      }
      if (value.length > (rows.length ? cellLimit : 160)) throw new Error('Cell too long');
      cells.push(value);
      const separator = text[cursor++];
      if (separator === delimiter) continue;
      if (separator !== undefined && separator !== '\r' && separator !== '\n') throw new Error('Invalid separator');
      if (rows[0] && cells.length !== rows[0].length) throw new Error('Uneven record');
      rows.push(cells);
      break;
    }
  }
  const header = rows.shift();
  if (!header?.some((name) => name.trim()) || !rows.length) throw new Error('Missing header or data');
  return { name: file.name.slice(0, 255), header, rows };
}

export type Sheet = Awaited<ReturnType<typeof readCsv>>;
export type Destination = 'title' | 'year' | 'source' | 'finding' | 'status' | PropertyKey;
export type Column = { target: Destination | '' | 'text' | 'count'; name: string };
export type Field = { index: number; target: Destination; label: string; property?: Property };
export type Draft = { cells: string[]; skip: boolean };

const fixed = ['title', 'source', 'finding', 'year', 'status'] as const;
const normalize = (value: string) => value.trim().normalize().toLowerCase();

export function destinations(copy: TableCopy, properties: Property[]) {
  return [
    ...fixed.map((value) => ({ value, label: copy[value] })),
    ...properties.map(({ key, name }) => ({ value: key, label: `${copy.properties} · ${name}` })),
  ];
}

export function suggest(header: string[], copy: TableCopy, properties: Property[]): Column[] {
  const labels = header.map(normalize);
  const matches = labels.map((label) => {
    const candidates = [
      ...fixed.filter((key) => [key, normalize(copy[key]), ...(key === 'title' ? ['name'] : [])].includes(label)),
      ...properties.filter((field) => normalize(field.name) === label).map((field) => field.key),
    ];
    return candidates.length === 1 ? candidates[0] : undefined;
  });
  return header.map((raw, index) => {
    const match = matches[index];
    const name = raw.trim();
    return {
      target: match && matches.indexOf(match) === matches.lastIndexOf(match) ? match : '',
      name: name.length <= lengths.name && !name.includes('\n') ? name : '',
    };
  });
}

export function resolve(columns: Column[], existing: Property[], copy: TableCopy) {
  const properties = [...existing];
  const fields: Field[] = [];
  for (const [index, { target, name }] of columns.entries()) {
    if (!target) continue;
    if (target === 'text' || target === 'count') {
      const key = keys.find((k) => !properties.some((p) => p.key === k));
      if (!key || !name.trim() || name.trim().length > lengths.name) return;
      const property = { key, name: name.trim(), type: target };
      properties.push(property);
      fields.push({ index, target: key, label: property.name, property });
    } else if (
      target === 'title' ||
      target === 'year' ||
      target === 'source' ||
      target === 'finding' ||
      target === 'status'
    ) {
      fields.push({ index, target, label: copy[target] });
    } else {
      const property = existing.find((p) => p.key === target);
      if (!property) return;
      fields.push({ index, target, label: property.name, property });
    }
  }
  if (!distinct(properties.map((p) => p.name)) || !distinct(fields.map((field) => field.target))) return;
  return { properties, fields };
}

export function available(table: ResearchTable) {
  return Math.min(capacity - table.rows.length, Number.MAX_SAFE_INTEGER - table.nextId);
}

export function convert(draft: Draft, fields: Field[], id: number, copy: TableCopy, single: string) {
  const row: Study = { id, title: '', source: '', finding: '', year: null, status: 'queue' };
  const errors = new Map<number, string>();
  for (const { index, target, property } of fields) {
    const value = draft.cells[index]!;
    if (target !== 'finding' && value.includes('\n')) {
      errors.set(index, single);
    } else if (target === 'title' || target === 'source' || target === 'finding') {
      if (value.length > lengths[target] || (target === 'title' && !value.trim()))
        errors.set(index, `${target === 'title' ? 1 : 0}–${lengths[target]}`);
      else row[target] = value;
    } else if (value === '') continue;
    else if (target === 'year') {
      if (!/^[1-9]\d{0,3}$/.test(value)) errors.set(index, `${copy.year} · 1–9999`);
      else row.year = Number(value);
    } else if (target === 'status') {
      const stage = stages.find((key) => value === key || value === copy[key]);
      if (stage) row.status = stage;
      else errors.set(index, stages.map((key) => copy[key]).join(' / '));
    } else if (property?.type === 'choice' && !property.options.includes(value)) {
      errors.set(index, property.options.join(' / '));
    } else if (property?.type === 'count' && !/^\d{1,9}$/.test(value)) {
      errors.set(index, copy.count);
    } else if (value.length > lengths.answer || !value.trim()) {
      errors.set(index, `1–${lengths.answer}`);
    } else {
      row.answers ??= {};
      row.answers[target] = property?.type === 'count' ? Number(value) : value;
    }
  }
  return { row, errors };
}
