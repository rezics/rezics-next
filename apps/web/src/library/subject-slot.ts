import { configured, type SessionEnv } from '../session/client';
import { cookie, SESSION_COOKIE, sessionStoreName, validId } from '../session/cookies';

/** Identity of the session actually used by this read, never an expected browser identity. */
export type SubjectLibraryReadIdentity = { viewer: string; csrfToken: string | null };
export type SubjectLibraryReadProvenance = SubjectLibraryReadIdentity & { subjectId: string; readId: string };

export type SubjectSlotSession =
  | { state: 'signed-in'; subject: string; csrfToken: string | null; authorization: string }
  | { state: 'signed-out'; csrfToken: null }
  | { state: 'unavailable'; csrfToken: null; sessionUnavailable?: true };

/** Resolve the site credential on each call, including repeat reads of the same request. */
export async function readSubjectSlotSession(
  request: Request,
  sessionEnv: Partial<SessionEnv>,
): Promise<SubjectSlotSession> {
  if (!configured(sessionEnv)) return { state: 'unavailable', csrfToken: null };
  const id = cookie(request, SESSION_COOKIE);
  if (!validId(id)) return { state: 'signed-out', csrfToken: null };
  try {
    const name = sessionStoreName(request, id, sessionEnv);
    const credential = await sessionEnv.SESSIONS.get(sessionEnv.SESSIONS.idFromName(name)).credential();
    if (credential.status === 'absent') return { state: 'signed-out', csrfToken: null };
    if (credential.status !== 'active') return { state: 'unavailable', csrfToken: null, sessionUnavailable: true };
    return {
      state: 'signed-in',
      subject: credential.subject,
      csrfToken: credential.csrfToken,
      authorization: `Bearer ${credential.accessToken}`,
    };
  } catch {
    return { state: 'unavailable', csrfToken: null, sessionUnavailable: true };
  }
}
