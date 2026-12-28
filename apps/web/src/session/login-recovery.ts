import { cookie, LOGIN_COOKIE, loginReturnCookieName, RECOVERY_RETURN_COOKIE, validId } from './cookies';
import { decodeRecoveryReturn, safeRecoveryReturn } from './recovery-return';

// A password reset deliberately starts a new request. An expired callback can reuse this same
// pathname only when it belongs to that request, even after the shorter login selector expires.
async function stateTag(state: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(state));
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export async function recoveryHint(state: string, target: string, origin: string): Promise<string> {
  const path = safeRecoveryReturn(target, origin) ?? '/';
  return (await stateTag(state)) + '.' + encodeURIComponent(path);
}

export async function recoveryHintPath(request: Request): Promise<string | undefined> {
  const url = new URL(request.url);
  const callback = url.pathname === '/auth/callback';
  const id = callback ? cookie(request, LOGIN_COOKIE) : undefined;
  const value = validId(id) ? cookie(request, loginReturnCookieName(id)) : cookie(request, RECOVERY_RETURN_COOKIE);
  if (!value) return undefined;
  const separator = value.indexOf('.');
  const tag = value.slice(0, separator);
  if (separator < 0 || !validId(tag)) return undefined;
  if (callback) {
    const [state, ...extra] = url.searchParams.getAll('state');
    if (!validId(state) || extra.length || (await stateTag(state)) !== tag) return undefined;
  }
  return decodeRecoveryReturn(value.slice(separator + 1), url.origin);
}
