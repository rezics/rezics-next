import { isPlatformClosedError } from '@rezics/client';
import { MediaProblem, problem } from '../media/kernel.ts';
import { assertPublicCacheReadAllowed } from '../security/page-cache.ts';
import { configured, type SessionEnv } from './client.ts';
import { cookie, SESSION_COOKIE, sessionStoreName, validId } from './cookies.ts';
import {
  carriesSession,
  csrfTokenFromRequest,
  csrfTokenMatches,
  isActiveSession,
  isAllowedSiteOrigin,
  isUnsafeRequest,
} from './csrf.ts';
import { SESSION_UNAVAILABLE_CODE } from './unavailable';

const credentials = new WeakMap<Request, string>();
const subjects = new WeakMap<Request, string>();
const csrfTokens = new WeakMap<Request, string>();

/** Check the original render, then isolate this read from previously prepared session state. */
export function freshPrivateRequest(request: Request): Request {
  assertPublicCacheReadAllowed(request, 'session');
  return new Request(request);
}

// Credential-using routes resolve before their first kernel call, outside any error
// concealment. Page requests need no lookup. The boolean clears stale cookies.
export async function prepareSession(
  request: Request,
  env: Partial<SessionEnv>,
  options: { refresh?: boolean; interactiveLaunch?: boolean } = {},
): Promise<boolean> {
  assertPublicCacheReadAllowed(request, 'session');
  const id = cookie(request, SESSION_COOKIE);
  if (id === undefined) return false;
  const requireCsrf = isUnsafeRequest(request) && carriesSession(request);
  if (requireCsrf && !isAllowedSiteOrigin(request, request.headers.get('origin'), env.SITE_ORIGINS))
    throw problem(403, 'forbidden', 'Forbidden');
  if (!configured(env)) {
    if (requireCsrf) throw problem(403, 'forbidden', 'Forbidden');
    return false;
  }
  if (!validId(id)) {
    if (requireCsrf) throw problem(403, 'forbidden', 'Forbidden');
    return true;
  }
  const explicitAuthorization = request.headers.has('authorization');
  if (explicitAuthorization && !requireCsrf) return false;

  const store = env.SESSIONS.get(env.SESSIONS.idFromName(sessionStoreName(request, id, env)));
  if (requireCsrf && explicitAuthorization) {
    const session = await store.signedIn();
    if (!isActiveSession(session) || !csrfTokenMatches(session.csrfToken, await csrfTokenFromRequest(request)))
      throw problem(403, 'forbidden', 'Forbidden');
    return false;
  }

  const result = options.interactiveLaunch
    ? await store.interactiveCredential()
    : options.refresh === false
      ? await store.credentialIfFresh()
      : await store.credential();
  if (requireCsrf) {
    const csrfToken = result.status === 'active' || result.status === 'unavailable' ? result.csrfToken : undefined;
    if (result.status === 'absent' || !csrfTokenMatches(csrfToken, await csrfTokenFromRequest(request)))
      throw problem(403, 'forbidden', 'Forbidden');
  }
  if (result.status === 'unavailable') {
    const error = problem(502, SESSION_UNAVAILABLE_CODE, 'Session Unavailable');
    error.name = 'SessionUnavailableError';
    throw error;
  }
  if (result.status === 'absent') return true;
  credentials.set(request, `Bearer ${result.accessToken}`);
  subjects.set(request, result.subject);
  csrfTokens.set(request, result.csrfToken);
  return false;
}

/** Bind the expected signed-in reader before dispatch, including retries of uncertain writes. */
export async function prepareReaderSession(request: Request, env: Partial<SessionEnv>, viewerId: string) {
  try {
    request.signal.throwIfAborted();
    if (await prepareSession(request, env)) return { kind: 'denied' } as const;
    request.signal.throwIfAborted();
    const authorization = viewerCredential(request);
    if (!authorization || sessionSubject(request) !== viewerId) return { kind: 'denied' } as const;
    return { kind: 'ready', authorization } as const;
  } catch (error) {
    if (
      isPlatformClosedError(error) ||
      (error instanceof MediaProblem && [401, 403, 404].includes(error.problem.status))
    )
      return { kind: 'denied' } as const;
    return { kind: 'unavailable' } as const;
  }
}

/** Check the cookie format without reading any prepared session identity. */
export function hasValidSessionCookie(request: Request): boolean {
  assertPublicCacheReadAllowed(request, 'session');
  return validId(cookie(request, SESSION_COOKIE));
}

export function sessionSubject(request: Request): string | undefined {
  assertPublicCacheReadAllowed(request, 'session');
  return subjects.get(request);
}

export function viewerCredential(request: Request): string | null {
  assertPublicCacheReadAllowed(request, 'session credential');
  return request.headers.get('authorization') ?? credentials.get(request) ?? null;
}

export function requestCsrfToken(request: Request): string | null {
  assertPublicCacheReadAllowed(request, 'session CSRF token');
  return csrfTokens.get(request) ?? null;
}
