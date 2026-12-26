import type { BrowserSession } from '../session/browser-state';

/** Retry owner identity only: credentials stay with the installed session owner. */
export function searchSessionOwner(session: Pick<BrowserSession, 'state' | 'subject'>): string | null {
  if (session.state === 'signed-out') return JSON.stringify(['signed-out']);
  if (session.state === 'signed-in' && session.subject) return JSON.stringify(['signed-in', session.subject]);
  return null;
}

/** The picker checks this hint against the prepared server reader before disclosing a private page. */
export function searchSessionSubject(owner: string | null) {
  if (!owner) return null;
  try {
    const value: unknown = JSON.parse(owner);
    const subject = Array.isArray(value) && typeof value[1] === 'string' ? value[1] : null;
    return subject && searchSessionOwner({ state: 'signed-in', subject }) === owner ? subject : null;
  } catch {
    return null;
  }
}
