import type { PersonalLibraryEntry } from '../entries-read';
import { shelfColumnIds, shelfColumns } from '../shelf-params';

export const optional = ['type', 'edition', 'status', 'added', 'finished', 'lastActivity'] as const;
export type Option = (typeof optional)[number];
export type InventoryRow = Record<'title' | 'subjectId' | Option, string>;

export function initialOptions(columns?: string) {
  const visible = (shelfColumns(columns) ?? shelfColumnIds.join(',')).split(',');
  return optional.filter((key) => visible.includes(key === 'edition' ? 'type' : key));
}

// Only native Shelf facts. An edition description is free text, never an identifier.
export function inventoryRow(
  entry: Pick<PersonalLibraryEntry, 'subject' | 'subjectId' | 'state' | 'createdAt' | 'finishedAt' | 'lastActivityAt'>,
): InventoryRow | null {
  const { subject, subjectId } = entry;
  if (!subject || !subjectId || subject.id !== subjectId) return null;
  const title = typeof subject.label === 'string' ? subject.label : subject.label.value;
  if (!title.trim() || title === subjectId) return null;
  const edition = subject.types.includes('bf:Instance') || subject.type === 'bf:Instance';
  return {
    title,
    subjectId,
    type: edition ? 'bf:Instance' : subject.type,
    edition: edition ? (subject.description?.value ?? '') : '',
    status: entry.state,
    added: entry.createdAt,
    finished: entry.finishedAt ?? '',
    lastActivity: entry.lastActivityAt ?? '',
  };
}

export function projected(row: InventoryRow, fields: Option[]) {
  return [row.title, row.subjectId, ...fields.map((key) => row[key])];
}

export function invalidCell(value: string) {
  return typeof value !== 'string' || value.includes('\0') || !value.isWellFormed();
}

// CSV quoting does not disable spreadsheet formulas. Preview the same prefix that we write.
export function literal(value: string) {
  return /^[\s\p{Cc}\p{Cf}]*[=+@＝＋＠－-]/u.test(value) || /^[\t\r\n]/.test(value) ? "'" + value : value;
}

export function inventoryFile(rows: InventoryRow[], fields: Option[]) {
  const records = [['title', 'subjectId', ...fields], ...rows.map((row) => projected(row, fields))];
  return new Blob(
    records.map((record) => record.map((value) => '"' + literal(value).replaceAll('"', '""') + '"').join(',') + '\r\n'),
    { type: 'text/csv;charset=utf-8' },
  );
}
