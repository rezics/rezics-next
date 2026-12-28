import { locales, type Locale } from '../paraglide/runtime.js';

const LOGIN_RETURN_LIMIT = 1024;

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
