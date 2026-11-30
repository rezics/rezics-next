import type { SubjectLabelUndo } from './subject-slot';
import { normalizeLibraryLabelName } from './subject-label-name';

export const LABELS_PREFIX_MAX_SCALARS = 100;
export const LABELS_CURSOR_MAX_LENGTH = 4096;

export type LabelsAddress = { cursor: string | null; query: string | null };
export type LabelsAddressIssue = 'prefix' | 'cursor';
export type LabelsAddressResult =
  | ({ valid: true } & LabelsAddress)
  | ({
      valid: false;
      issue: LabelsAddressIssue;
      rawQuery: string | null;
      rawCursor: string | null;
    } & LabelsAddress);

/** Keep the exact Undo revision in the router's string-valued search state. */
export function labelUndoRevisionParam(value: unknown): string | undefined {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value))) return;
  const revision = Number(value);
  if (Number.isSafeInteger(revision) && revision > 0) return String(revision);
}

export function subjectLabelUndoFromSearch({
  undoLabelId,
  undoAssignmentId,
  undoRevision,
}: {
  undoLabelId?: string;
  undoAssignmentId?: string;
  undoRevision?: string | number;
}): SubjectLabelUndo | undefined {
  const revision = labelUndoRevisionParam(undoRevision);
  if (
    !undoLabelId ||
    undoLabelId.length > 128 ||
    !undoAssignmentId ||
    undoAssignmentId.length > 128 ||
    revision === undefined
  )
    return undefined;
  return { labelId: undoLabelId, assignmentId: undoAssignmentId, revision: Number(revision) };
}

function validPrefix(value: string): boolean {
  let scalarCount = 0;
  for (const scalar of value) {
    const codePoint = scalar.codePointAt(0)!;
    if (codePoint >= 0xd800 && codePoint <= 0xdfff) return false;
    if (++scalarCount > LABELS_PREFIX_MAX_SCALARS) return false;
  }
  // Native prefix admission applies after normalization; the Web raw bound still applies above.
  const normalized = normalizeLibraryLabelName(value);
  if (/[\p{Cc}\p{Cs}]/u.test(normalized)) return false;
  let normalizedScalars = 0;
  for (const _scalar of normalized) if (++normalizedScalars > LABELS_PREFIX_MAX_SCALARS) return false;
  return true;
}

/** Validate the saved route address without changing user-entered prefix text. */
export function parseLabelsAddress(value: unknown): LabelsAddressResult {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return { valid: false, issue: 'prefix', cursor: null, query: null, rawQuery: null, rawCursor: null };

  const input = value as Record<string, unknown>;
  const queryPresent = input.query !== undefined;
  const cursorPresent = input.cursor !== undefined;
  const rawQuery = typeof input.query === 'string' ? input.query : null;
  const rawCursor = typeof input.cursor === 'string' ? input.cursor : null;
  const queryValid = !queryPresent || (typeof input.query === 'string' && validPrefix(input.query));
  const cursorValid =
    !cursorPresent || (typeof input.cursor === 'string' && input.cursor.length <= LABELS_CURSOR_MAX_LENGTH);

  if (!queryValid) return { valid: false, issue: 'prefix', cursor: null, query: null, rawQuery, rawCursor };
  const query = typeof input.query === 'string' ? input.query : null;

  if (!cursorValid) return { valid: false, issue: 'cursor', cursor: null, query, rawQuery, rawCursor };

  const cursor = typeof input.cursor === 'string' && input.cursor !== '' ? input.cursor : null;
  return { valid: true, cursor, query };
}

/** Change only the raw cursor pair; preserve all other search bytes and the hash. */
export function labelsCursorHref(pathname: string, search: string, hash: string, cursor: string | null): string {
  const rawSearch = search.replace(/^\?/, '');
  const pairs = rawSearch === '' ? [] : rawSearch.split('&');
  const isCursor = (pair: string) => new URLSearchParams(pair).keys().next().value === 'cursor';
  let replaced = false;
  const next = pairs.flatMap((pair) => {
    if (!isCursor(pair)) return [pair];
    if (cursor === null || replaced) return [];
    replaced = true;
    return [`cursor=${encodeURIComponent(cursor)}`];
  });
  if (cursor !== null && !replaced) next.push(`cursor=${encodeURIComponent(cursor)}`);
  return `${pathname}${next.length ? `?${next.join('&')}` : ''}${hash}`;
}
