import { createHash } from 'node:crypto';
import { DEFAULT_REQUEST_DEADLINE_MS } from '../command/command.ts';
import type { Admission } from './admission.ts';
import { ADMISSION_LIMITS } from './admission-limits.ts';

export const BOOK_DETAIL_ADMISSION_HEADER = 'x-rezics-book-detail-admission';

type Credit = { originals: ReadonlySet<string>; expires: number; spent: boolean };
const listeners = new WeakMap<Admission, Map<string, Credit>>();

/** A confirmed anonymous continuation can fund one read of a Book it returned. */
export function issueBookDetailAdmission(admission: Admission, cursor: string, originals: readonly string[]) {
  if (!originals.length) return;
  const token = createHash('sha256').update('book-detail\n').update(cursor).digest('base64url');
  const now = Date.now();
  const credits = listeners.get(admission) ?? new Map<string, Credit>();
  listeners.set(admission, credits);
  const previous = credits.get(token);
  if (previous && previous.expires > now) {
    if (previous.spent) return;
    previous.originals = new Set(originals);
    return token;
  }
  credits.delete(token);
  if (credits.size >= ADMISSION_LIMITS.queue) credits.delete(credits.keys().next().value!);
  credits.set(token, { originals: new Set(originals), expires: now + DEFAULT_REQUEST_DEADLINE_MS, spent: false });
  return token;
}

export function claimBookDetailAdmission(admission: Admission, token: string | null, original: string): boolean {
  if (!token || token.length !== 43) return false;
  // Search issued the credit. The linked Detail still competes within ordinary admission.
  const credit = listeners.get(admission.search ?? admission)?.get(token);
  if (!credit || credit.spent || credit.expires <= Date.now() || !credit.originals.has(original)) return false;
  credit.spent = true;
  return true;
}
