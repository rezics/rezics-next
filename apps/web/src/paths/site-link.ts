import { locales } from '../paraglide/runtime.js';

/** Read a site path locally. Never resolve, fetch or forward a pasted address. */
export function siteLink(input: string, origin: string) {
  const value = input.trim();
  if (value.length > 8192 || !/^(?:\/(?!\/)|https?:\/\/)/i.test(value) || value.includes('\\')) return;
  try {
    const url = new URL(value, origin);
    if (url.username || url.password || (url.origin !== origin && url.origin !== 'https://rezics.com')) return;
    const parts = url.pathname.replace(/\/$/, '').split('/').slice(1);
    if (locales.some((locale) => locale === parts[0])) parts.shift();
    return { parts, search: url.searchParams, hash: url.hash };
  } catch {
    return;
  }
}
