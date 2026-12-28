import { validPassageCoordinates, sameReadingStop } from '@rezics/operations/resource';
import * as v from 'valibot';
import { deadlineSchema } from './reading-plan';

function storageKey(owner: string | null) {
  return owner === null ? 'rezics:club-readings:1' : 'rezics:club-readings:1:' + owner;
}

// Files and synced readings may carry only the coordinates produced by readingPlacement.
const id = deadlineSchema.entries.id;
const placement = v.pipe(
  v.string(),
  v.maxLength(240),
  v.check((value) => {
    const [context, holder, statement, series, membership, language, publication, ...extra] = value.split(':');
    return (
      !extra.length &&
      v.is(id, context) &&
      v.is(id, holder) &&
      v.is(id, statement) &&
      ((series === '' && membership === '') || (v.is(id, series) && v.is(id, membership))) &&
      ((language === '' && publication === '') ||
        (/^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|[0-9]{3}))?$/.test(language ?? '') && v.is(id, publication)))
    );
  }),
);
export const questionLimit = 500;
export const sessionNote = v.strictObject({
  ...deadlineSchema.entries,
  collectionId: id,
  guide: v.pipe(v.string(), v.maxLength(4096)),
  target: v.pipe(v.string(), v.maxLength(100)),
  placement: v.exactOptional(placement),
  readingWorkId: v.exactOptional(id),
  passage: v.exactOptional(v.pipe(v.string(), v.check(validPassageCoordinates))),
  finished: v.boolean(),
  question: v.pipe(v.string(), v.maxLength(questionLimit)),
});
const entries = v.pipe(v.array(sessionNote), v.maxLength(12));

export type SessionNote = v.InferOutput<typeof sessionNote>;
export type Session = Omit<SessionNote, 'finished' | 'question'>;

export function sessionKey(row: Session) {
  return row.collectionId + '/' + row.id;
}

// Compare the full shape even when another device removed the placement.
const fields = Object.keys(sessionNote.entries) as (keyof SessionNote)[];
export function sameSessionNote(a: SessionNote | undefined, b: SessionNote | undefined) {
  return a && b ? fields.every((key) => a[key] === b[key]) : a === b;
}

export function savedSessions(owner: string | null): SessionNote[] | undefined {
  try {
    const raw = localStorage.getItem(storageKey(owner));
    if (raw === null) return [];
    if (raw.length > 750_000) return;
    const rows = v.parse(entries, JSON.parse(raw));
    if (new Set(rows.map(sessionKey)).size === rows.length) return rows;
  } catch {
    // Preserve an unreadable notebook. Public reading and downloads still work.
  }
}

/** Apply one exact occurrence only if the previous answer still matches. */
export function changeSession(
  owner: string | null,
  session: Session,
  previous: SessionNote | undefined,
  next: SessionNote | null,
) {
  const rows = savedSessions(owner);
  if (!rows) return 'storage';
  const key = sessionKey(session);
  const current = rows.find((row) => sessionKey(row) === key);
  if (!sameSessionNote(current, previous)) return 'changed';
  const keep = rows.filter((row) => sessionKey(row) !== key);
  if (next) {
    if (!sameReadingStop(session, next) || (current && current.target !== next.target)) return 'changed';
    if (keep.length >= 12) return 'full';
    keep.push(next);
  }
  try {
    if (keep.length) {
      const text = JSON.stringify(v.parse(entries, keep));
      if (text.length > 750_000) return 'storage';
      localStorage.setItem(storageKey(owner), text);
    } else localStorage.removeItem(storageKey(owner));
  } catch (error) {
    if (owner && error instanceof DOMException && error.name === 'QuotaExceededError') throw error;
    return 'storage';
  }
  return 'saved';
}
