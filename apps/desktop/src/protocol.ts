export const desktopScheme = 'rezics-desktop';

export type SubjectRoute = { id: string; locale?: string; href: string };

const subjectId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu;
const locales = new Set(['en', 'zh-Hans', 'zh-Hant', 'ja', 'ko', 'de', 'fr', 'es']);
const slugShape = /^[\p{L}\p{M}\p{N}]+(?:-[\p{L}\p{M}\p{N}]+)*$/u;
const viewShape = /^[a-z]+(?:-[a-z]+)*$/u;
const commandLineLink = /^(?:https?:|rezics-desktop:)/iu;
const rawAddress = /^([a-z-]+):\/\/([^/?#]+)(\/[^?#]*)?(\?[^#]*)?(#.*)?$/iu;
const unsafeRawCharacter = /[\u0000-\u0020\u007f\\\uD800-\uDFFF]/u;
const maxUrlLength = 16_384;
const maxSearchAndHashLength = 8_192;

export function isSubjectId(input: unknown): input is string {
  return typeof input === 'string' && subjectId.test(input);
}

export function isSubjectLocale(input: unknown): input is string {
  return typeof input === 'string' && locales.has(input);
}

function parseAddress(input: string) {
  if (input.length > maxUrlLength || unsafeRawCharacter.test(input)) return;
  const match = rawAddress.exec(input);
  if (!match) return;
  const [, scheme, authority, pathname = '', search = '', hash = ''] = match;
  if (!scheme || !authority || /[%@]/u.test(authority)) return;
  return { scheme: scheme.toLowerCase(), authority, pathname, search, hash };
}

function webUrl(input: string, address = parseAddress(input)): URL | undefined {
  if (!address || (address.scheme !== 'https' && address.scheme !== 'http')) return;
  try {
    const url = new URL(input);
    const authority = address.authority.toLowerCase();
    const defaultPort = address.scheme === 'https' ? 443 : 80;
    if (authority !== url.host && (url.port || authority !== `${url.host}:${defaultPort}`)) return;
    return url;
  } catch {
    return;
  }
}

function isSubjectSlug(input: string): boolean {
  try {
    const slug = decodeURIComponent(input);
    return [...slug].length <= 60 && slugShape.test(slug);
  } catch {
    return false;
  }
}

/** Validate the original path before URL parsing can remove dot segments or normalize separators. */
export function parseSubjectLink(input: unknown, webOrigin: string): SubjectRoute | undefined {
  if (typeof input !== 'string') return;
  const address = parseAddress(input);
  if (!address) return;
  const { scheme, authority, pathname, search, hash } = address;
  if (scheme === desktopScheme) {
    if (authority.toLowerCase() !== 'open' || webUrl(webOrigin)?.origin !== webOrigin) return;
  } else if (webUrl(input, address)?.origin !== webOrigin) {
    return;
  }

  const [, first, ...segments] = pathname.split('/');
  const locale = isSubjectLocale(first) ? first : undefined;
  const [resource, id, slug, view, extra] = locale ? segments : [first, ...segments];
  if (resource !== 'subjects' || !isSubjectId(id) || extra !== undefined) return;
  if (slug !== undefined && !isSubjectSlug(slug)) return;
  // The Web router owns the available views for each Subject.
  if (view !== undefined && (view.length > 60 || !viewShape.test(view))) return;

  const suffix = `${search}${hash}`;
  if (suffix.length > maxSearchAndHashLength) return;
  try {
    if (/[\u0000-\u001f\u007f]/u.test(decodeURIComponent(suffix))) return;
    const href = new URL(`${pathname}${suffix}`, webOrigin).href;
    if (href.length <= maxUrlLength) return { id, ...(locale === undefined ? {} : { locale }), href };
  } catch {
    return;
  }
}

/** A launch contains at most one link, including links that fail route validation. */
export function subjectLinkFromArguments(args: readonly string[], webOrigin: string): SubjectRoute | undefined {
  const links = args.filter((argument) => commandLineLink.test(argument));
  return links.length === 1 ? parseSubjectLink(links[0], webOrigin) : undefined;
}

export function isTrustedNavigation(input: string, origins: { webOrigin: string; authOrigin: string }): boolean {
  const url = webUrl(input);
  return url !== undefined && (url.origin === origins.webOrigin || url.origin === origins.authOrigin);
}

/** Validate a website selected through the native context menu before handing it to the OS. */
export function externalWebLink(input: string): string | undefined {
  return webUrl(input)?.href;
}
