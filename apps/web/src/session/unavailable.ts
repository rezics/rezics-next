import { locales, type Locale } from '../paraglide/runtime.js';

export const SESSION_UNAVAILABLE_CODE = 'session_unavailable';
export const DEPENDENCY_UNAVAILABLE_CODE = 'dependency_unavailable';
export const LOGIN_RETURN_LIMIT = 1024;

/** Select a bounded local pathname for sign-in recovery. */
export function safeRecoveryReturn(value: string | null | undefined, origin: string): string | undefined {
  if (
    !value ||
    value.length > 2048 ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\') ||
    /%5c/i.test(value) ||
    /[\u0000-\u0020\u007f]/.test(value)
  )
    return undefined;
  try {
    const target = new URL(value, origin);
    if (
      target.origin !== origin ||
      target.pathname.startsWith('//') ||
      target.username ||
      target.password ||
      target.pathname.length > LOGIN_RETURN_LIMIT
    )
      return undefined;
    const localPath = target.pathname.replace(/^\/(?:en|zh-Hant|zh-Hans|ja|ko|de|fr|es)(?=\/|$)/, '') || '/';
    if (/^\/(?:auth|api|media|_serverFn|_native)(?:\/|$)/.test(localPath)) return undefined;
    return target.pathname;
  } catch {
    return undefined;
  }
}

export function decodeRecoveryReturn(value: string | undefined, origin: string): string | undefined {
  if (!value || value.length > LOGIN_RETURN_LIMIT * 3) return undefined;
  try {
    return safeRecoveryReturn(decodeURIComponent(value), origin);
  } catch {
    return undefined;
  }
}

export function recoveryReturnLocale(value: string | undefined): Locale | undefined {
  if (!value) return undefined;
  const candidate = value.split('/')[1];
  return locales.find((locale) => locale === candidate);
}

/** Recovery pages recognize typed dependency outcomes only; arbitrary causes and messages stay private. */
export function isDependencyUnavailableError(error: unknown): boolean {
  const pending: unknown[] = [error];
  const seen = new Set<object>();
  while (pending.length) {
    const value = pending.pop();
    if (typeof value !== 'object' || value === null || seen.has(value)) continue;
    seen.add(value);
    if (
      ('name' in value && value.name === 'SessionUnavailableError') ||
      ('code' in value &&
        (value.code === SESSION_UNAVAILABLE_CODE ||
          value.code === DEPENDENCY_UNAVAILABLE_CODE ||
          value.code === 'presentation_not_ready')) ||
      ('name' in value &&
        (value.name === 'PageReadError' || value.name === 'CollectionReadError') &&
        'status' in value &&
        typeof value.status === 'number' &&
        (value.status === 202 || value.status >= 500))
    )
      return true;
    pending.push(
      'problem' in value ? value.problem : undefined,
      'data' in value ? value.data : undefined,
      'cause' in value ? value.cause : undefined,
    );
  }
  return false;
}

export class SessionUnavailableError extends Error {
  readonly status = 503;
  readonly statusCode = 503;
  readonly code = SESSION_UNAVAILABLE_CODE;
  readonly retryable = true;
  readonly problem = {
    type: 'https://rezics.com/problems/session_unavailable',
    title: 'Session Unavailable',
    status: 503,
    code: SESSION_UNAVAILABLE_CODE,
    retryable: true,
  };
  readonly headers = { 'cache-control': 'private, no-store' };

  constructor() {
    super(SESSION_UNAVAILABLE_CODE);
    this.name = 'SessionUnavailableError';
  }
}

/** Recognize only the session boundary's explicit dependency failure through server-function wrappers. */
export function isSessionUnavailableError(error: unknown): boolean {
  const pending: unknown[] = [error];
  const seen = new Set<object>();

  while (pending.length) {
    const value = pending.pop();
    if (typeof value !== 'object' || value === null || seen.has(value)) continue;
    seen.add(value);
    if (
      ('name' in value && value.name === 'SessionUnavailableError') ||
      ('code' in value && value.code === SESSION_UNAVAILABLE_CODE)
    )
      return true;
    pending.push(
      'problem' in value ? value.problem : undefined,
      'data' in value ? value.data : undefined,
      'cause' in value ? value.cause : undefined,
    );
  }

  return false;
}

/** Only an explicit native preparation outcome gets preparation copy. */
export function isPreparingReadError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const value = error as { code?: unknown; status?: unknown; problem?: { code?: unknown; status?: unknown } };
  return (
    value.code === 'presentation_not_ready' ||
    value.status === 202 ||
    value.problem?.code === 'presentation_not_ready' ||
    value.problem?.status === 202
  );
}

/** Sign-in can recover an indeterminate reader without replaying private URL operands. */
export function sessionRecoverySignInHref(pathname: string): string {
  const path = safeRecoveryReturn(pathname, 'https://rezics.invalid');
  return '/auth/sign-in' + (path ? `?return_to=${encodeURIComponent(path)}` : '');
}
