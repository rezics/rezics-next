import { parseCatalogueJson } from '@rezics/definitions/catalogue';
import * as v from 'valibot';

export const stages = ['queue', 'reading', 'cited'] as const;
export type Stage = (typeof stages)[number];
export const capacity = 200;
export const fileLimit = 3 * 1024 * 1024;
export const lengths = { title: 160, source: 320, finding: 1800 };
const serial = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(Number.MAX_SAFE_INTEGER));
const singleLine = (size: number) =>
  v.pipe(
    v.string(),
    v.maxLength(size),
    v.check((text) => !/[\r\n]/.test(text)),
  );
const record = v.strictObject({
  id: serial,
  title: v.pipe(
    singleLine(lengths.title),
    v.nonEmpty(),
    v.check((text) => !!text.trim()),
  ),
  source: singleLine(lengths.source),
  finding: v.pipe(
    v.string(),
    v.maxLength(lengths.finding),
    v.check((text) => !text.includes('\r')),
  ),
  year: v.nullable(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(9999))),
  status: v.picklist(stages),
});
const format = 'rezics.research-table.v1';
const file = v.strictObject({
  format: v.literal(format),
  nextId: serial,
  rows: v.pipe(v.array(record), v.maxLength(capacity)),
});
export type Study = v.InferOutput<typeof record>;
export type ResearchTable = v.InferOutput<typeof file>;
export const emptyTable: ResearchTable = { format, nextId: 1, rows: [] };

// IDs are local to one file. A replacement never reconciles records by title or ordinal.
export function readTable(bytes: Uint8Array): ResearchTable {
  const input = parseCatalogueJson(bytes, fileLimit);
  const table = v.parse(file, input, { abortEarly: true });
  const ids = new Set<number>();
  for (const { id } of table.rows) {
    if (ids.has(id) || id >= table.nextId) throw new Error('Invalid record ID');
    ids.add(id);
  }
  return table;
}

export function updateStudy(table: ResearchTable, study: Study): ResearchTable {
  if (study.id === table.nextId) return { ...table, nextId: table.nextId + 1, rows: [study, ...table.rows] };
  return { ...table, rows: table.rows.map((row) => (row.id === study.id ? study : row)) };
}

export type Filters = { text: string; status: Stage | ''; year: string };
export const unfiltered: Filters = { text: '', status: '', year: '' };

export function matchingRows(table: ResearchTable, filters: Filters) {
  const text = filters.text.trim().toLowerCase();
  return table.rows.filter(
    (row) =>
      (!filters.status || filters.status === row.status) &&
      (!filters.year || row.year === Number(filters.year)) &&
      (!text || [row.title, row.source, row.finding].some((field) => field.toLowerCase().includes(text))),
  );
}
