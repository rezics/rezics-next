import * as v from 'valibot';
import { deadlineSchema } from './reading-plan';

const storageKey = 'rezics:club-readings:1';
export const questionLimit = 500;
export const sessionNote = v.strictObject({
  ...deadlineSchema.entries,
  collectionId: v.pipe(v.string(), v.uuid()),
  guide: v.pipe(v.string(), v.maxLength(4096)),
  target: v.pipe(v.string(), v.maxLength(100)),
  finished: v.boolean(),
  question: v.pipe(v.string(), v.maxLength(questionLimit)),
});
const entries = v.pipe(v.array(sessionNote), v.maxLength(12));

export type SessionNote = v.InferOutput<typeof sessionNote>;
export type Session = Omit<SessionNote, 'finished' | 'question'>;

export function sessionKey(row: Session) {
  return row.collectionId + '/' + row.id;
}

export function savedSessions(): SessionNote[] | undefined {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw === null) return [];
    if (raw.length > 750_000) return;
    const rows = v.parse(entries, JSON.parse(raw));
    if (new Set(rows.map(sessionKey)).size === rows.length) return rows;
  } catch {
    // Preserve an unreadable notebook. Public reading and downloads still work.
  }
}

/** Only an explicit single-session submission may change local text. */
export function changeSession(session: Session, previous: SessionNote | undefined, next: SessionNote | null) {
  const rows = savedSessions();
  if (!rows) return 'storage';
  const key = sessionKey(session);
  const current = rows.find((row) => sessionKey(row) === key);
  // The form and the parsed snapshot may have different property order.
  if (
    current
      ? !previous || (Object.keys(current) as (keyof SessionNote)[]).some((key) => current[key] !== previous[key])
      : previous
  )
    return 'changed';
  const keep = rows.filter((row) => sessionKey(row) !== key);
  if (next) {
    if (sessionKey(next) !== key || (current && current.target !== next.target)) return 'changed';
    if (keep.length >= 12) return 'full';
    keep.push(next);
  }
  try {
    if (keep.length) localStorage.setItem(storageKey, JSON.stringify(v.parse(entries, keep)));
    else localStorage.removeItem(storageKey);
  } catch {
    return 'storage';
  }
  return 'saved';
}
