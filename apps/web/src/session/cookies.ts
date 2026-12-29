import { assertPublicCacheReadAllowed } from '../security/page-cache.ts';
import type { SessionEnv } from './client';

export const SESSION_COOKIE = '__Host-rezics_session';
export const LOGIN_COOKIE = '__Host-rezics_login';
export const RECOVERY_RETURN_COOKIE = '__Host-rezics_recovery_return';
export const SESSION_SECONDS = 30 * 24 * 60 * 60;
export const LOGIN_SECONDS = 10 * 60;
export const RECOVERY_RETURN_SECONDS = 30 * 60;

/** Main retains its existing objects. A product never reads, refreshes or ends another site's session. */
export function sessionStoreName(
  request: Request | URL,
  id: string,
  env: Pick<SessionEnv, 'PUBLIC_ORIGIN' | 'SITE_ORIGINS'>,
): string {
  const origin = request instanceof URL ? request.origin : new URL(request.url).origin;
  const primary = env.PUBLIC_ORIGIN || env.SITE_ORIGINS;
  return !primary || primary === origin || primary === `${origin}/` ? id : `site:${origin}:${id}`;
}

export function cookie(request: Request, name: string): string | undefined {
  assertPublicCacheReadAllowed(request, 'session or cookie');
  const entries = (request.headers.get('cookie') ?? '').split(';').map((part) => part.trim());
  return entries.find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
}

/** Use the name only for the immediate store lookup. On Main it is the session cookie itself. */
export function selectSiteSession(
  request: Request,
  env: Pick<SessionEnv, 'PUBLIC_ORIGIN' | 'SITE_ORIGINS'>,
): { status: 'selected'; name: string } | { status: 'absent' } | { status: 'unavailable' } {
  // A public render attempting a cookie read must still fail the render.
  const id = cookie(request, SESSION_COOKIE);
  if (!validId(id)) return { status: 'absent' };
  try {
    return { status: 'selected', name: sessionStoreName(request, id, env) };
  } catch {
    return { status: 'unavailable' };
  }
}

export function setCookie(name: string, value: string, seconds: number): string {
  return `${name}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${seconds}`;
}
export const clearCookie = (name: string) => setCookie(name, '', 0);

export const loginReturnCookieName = (id: string) => `__Host-rezics_login_return_${id}`;

export function randomId(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}
export const validId = (id: string | undefined): id is string => /^[A-Za-z0-9_-]{43}$/.test(id ?? '');
