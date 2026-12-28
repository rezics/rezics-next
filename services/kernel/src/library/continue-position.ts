import { memoizedValue } from '../memoized.ts';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import { decodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';

/** Private HTTP converts this bounded interruption to the ordinary preparing response. */
export function continuePreparingClass() {
  return memoizedValue(
    continuePreparingClass,
    () =>
      class ContinuePreparing extends ProblemError {
        constructor(readonly position: string) {
          super('semantic_not_ready');
        }
      },
  );
}

// The wider shared list profile fits 100 binary UUIDs (2,134 base64url bytes) plus the ordinary
// four-key seek within the 4,096 character route limit. Never carry facts or disclosure decisions.
export function pendingAddresses(subjects: readonly { subjectId: string }[]) {
  return Buffer.from(subjects.map((row) => row.subjectId.replaceAll('-', '')).join(''), 'hex').toString('base64url');
}

export async function continuePosition(
  tokens: KeyRing,
  binding: ListCursorBinding,
  position: string,
  now: Date,
  limit: number,
) {
  const page = await decodeListCursor(tokens, binding, position, now);
  const cursor = page.ok ? page : await decodeListCursor(tokens, binding, position, now, { profile: 'search' });
  if (
    !cursor.ok ||
    cursor.after.length !== (page.ok ? 4 : 5) ||
    cursor.after.some((field) => typeof field !== 'string') ||
    routeOf(String(cursor.after[3])) === null ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(String(cursor.after[2]))
  )
    throw new ProblemError('invalid_cursor');
  const packed = String(cursor.after[4] ?? '');
  const bytes = Buffer.from(packed, 'base64url');
  if (bytes.toString('base64url') !== packed || bytes.length % 16 || bytes.length > 16 * limit)
    throw new ProblemError('invalid_cursor');
  const held: string[] = [];
  for (let start = 0; start < bytes.length; start += 16) {
    const hex = bytes.toString('hex', start, start + 16);
    const id = [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
    if (routeOf(id) === null) throw new ProblemError('invalid_cursor');
    held.push(id);
  }
  return { ...cursor, held };
}
