import { isActiveSession } from './csrf.ts';
import { configured, type SessionEnv } from './client.ts';
import { cookie, SESSION_COOKIE, sessionStoreName, validId } from './cookies.ts';

export type SessionState = 'signed-in' | 'signed-out' | 'unavailable';
export type SessionIdentity = { state: SessionState; subject?: string; csrfToken: string | null };

const identities = new WeakMap<Request, Promise<SessionIdentity>>();

export function readSessionIdentity(request: Request, env: Partial<SessionEnv>): Promise<SessionIdentity> {
  let pending = identities.get(request);
  if (!pending) {
    pending = resolveSessionIdentity(request, env);
    identities.set(request, pending);
  }
  return pending;
}

async function resolveSessionIdentity(request: Request, env: Partial<SessionEnv>): Promise<SessionIdentity> {
  if (!configured(env)) return { state: 'unavailable', csrfToken: null };
  try {
    const id = cookie(request, SESSION_COOKIE);
    if (!validId(id)) return { state: 'signed-out', csrfToken: null };
    const result = await env.SESSIONS.get(env.SESSIONS.idFromName(sessionStoreName(request, id, env))).signedIn();
    if (isActiveSession(result)) return { state: 'signed-in', subject: result.subject, csrfToken: result.csrfToken };
    if (result.signedIn === false && result.csrfToken === null && !('subject' in result)) {
      return { state: 'signed-out', csrfToken: null };
    }
    return { state: 'unavailable', csrfToken: null };
  } catch {
    // Protected pages must show an error instead of starting a sign-in loop.
    return { state: 'unavailable', csrfToken: null };
  }
}
