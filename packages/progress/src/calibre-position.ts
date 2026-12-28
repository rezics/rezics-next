import { parseJournalDateText } from './journal-draft.ts';
import type { ReaderPosition } from './reader-position.ts';

export const CALIBRE_ROW_LIMIT_BYTES = 16 * 1024;
const columns = { percentField: 'koboreadpct', updatedField: 'kobolastread' };
const field = /^[a-z][a-z0-9_]{0,63}$/;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
type SelectedBook = Readonly<typeof columns & { bookId: number; bookUuid: string }>;

export function validCalibreFields({ percentField, updatedField }: typeof columns) {
  return (
    typeof percentField === 'string' &&
    typeof updatedField === 'string' &&
    percentField !== updatedField &&
    field.test(percentField) &&
    field.test(updatedField)
  );
}

// Python dates can have microseconds. Keep the source instant at the checkpoint's millisecond precision.
function timestamp(value: unknown) {
  if (typeof value !== 'string') return null;
  const match =
    /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.(\d{1,6}))?(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(value);
  if (!match || !parseJournalDateText(value.slice(0, 10))) return null;
  const fraction = (match[1] ?? '').padEnd(3, '0').slice(0, 3);
  const at = Date.parse(value.slice(0, 19) + '.' + fraction + match[2]);
  return at > 0 ? new Date(at).toISOString() : null;
}

/** One calibredb list --for-machine row. A file uses the default columns. A link also pins both IDs. */
export function parseCalibrePosition(text: string, selected?: SelectedBook): ReaderPosition | null {
  if (
    typeof text !== 'string' ||
    text.length > CALIBRE_ROW_LIMIT_BYTES ||
    new TextEncoder().encode(text).length > CALIBRE_ROW_LIMIT_BYTES
  )
    return null;
  const fields = selected ?? columns;
  if (!validCalibreFields(fields)) return null;
  // All four admitted keys and scalar values are comma-free. Reject duplicates before JSON.parse can merge them.
  if (text.split(',', 5).length !== 4) return null;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(data) || data.length !== 1) return null;
  const row: unknown = data[0];
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
  const percentKey = '*' + fields.percentField;
  const updatedKey = '*' + fields.updatedField;
  if (!['id', 'uuid', percentKey, updatedKey].every((key) => Object.hasOwn(row, key))) return null;
  const values = row as Record<string, unknown>;
  const { id, uuid: bookUuid } = values;
  const percent = values[percentKey];
  const updatedAt = timestamp(values[updatedKey]);
  if (
    typeof id !== 'number' ||
    !Number.isSafeInteger(id) ||
    id < 1 ||
    typeof bookUuid !== 'string' ||
    !uuid.test(bookUuid) ||
    (selected && (selected.bookId !== id || selected.bookUuid !== bookUuid)) ||
    typeof percent !== 'number' ||
    !Number.isInteger(percent) ||
    percent < 0 ||
    percent > 100 ||
    !updatedAt
  )
    return null;
  return { source: 'calibre', reference: id + ' · ' + bookUuid, percent: String(percent), updatedAt };
}
