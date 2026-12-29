export const desktopScheme = 'rezics-desktop';

export type SubjectRoute = { id: string; locale?: string; href: string };
export type BookChapterRoute = { href: string; chapter: string };
export type LaunchRoute = SubjectRoute | BookChapterRoute;

const subjectId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu;
export const hostedId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const bodyDigest = /^[0-9a-f]{64}$/u;
const locales = new Set(['en', 'zh-Hans', 'zh-Hant', 'ja', 'ko', 'de', 'fr', 'es']);
const slugShape = /^[\p{L}\p{M}\p{N}]+(?:-[\p{L}\p{M}\p{N}]+)*$/u;
const viewShape = /^[a-z]+(?:-[a-z]+)*$/u;
const commandLineLink = /^(?:https?:|rezics-desktop:)/iu;
const rawAddress = /^([a-z-]+):\/\/([^/?#]+)(\/[^?#]*)?(\?[^#]*)?(#.*)?$/iu;
const unsafeRawCharacter = /[\u0000-\u0020\u007f\\\uD800-\uDFFF]/u;
export const maxUrlLength = 16_384;
const maxSearchAndHashLength = 8_192;
const chapterSearchKeys = new Set([
  'release',
  'occurrence',
  'bodyPost',
  'bodyDocument',
  'bodyRevision',
  'bodySha256',
  'bodyLanguage',
  'view',
  'start',
  'language',
  'preferred',
  'subject',
  'workReturn',
  'returnParent',
  'returnCursor',
  'catalogueReturn',
  'catalogueCursor',
]);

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

function launchAddress(input: string, webOrigin: string) {
  const address = parseAddress(input);
  if (!address) return;
  if (address.scheme === desktopScheme) {
    if (address.authority.toLowerCase() === 'open' && webUrl(webOrigin)?.origin === webOrigin) return address;
  } else if (webUrl(input, address)?.origin === webOrigin) {
    return address;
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
  const address = launchAddress(input, webOrigin);
  if (!address) return;
  const { pathname, search, hash } = address;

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

function bookReaderPath(pathname: string) {
  const [root, locale, resource, catalogueId, read, extra] = pathname.split('/');
  if (
    root === '' &&
    isSubjectLocale(locale) &&
    resource === 'books' &&
    catalogueId &&
    hostedId.test(catalogueId) &&
    read === 'read' &&
    extra === undefined
  )
    return { locale, catalogueId };
}

export function isBookReaderPath(pathname: string): boolean {
  return bookReaderPath(pathname) !== undefined;
}

// Route bytes 10 and 11 of a hosted UUID identify the manuscript's home.
function hostedRoute(id: string): string {
  return id.slice(24, 28);
}

/** Accept the Web reader's complete frozen chapter selection without normalizing the incoming query. */
export function parseBookChapterLink(input: unknown, webOrigin: string): BookChapterRoute | undefined {
  return bookChapterLink(input, webOrigin, 'document');
}

function bookChapterLink(
  input: unknown,
  webOrigin: string,
  purpose: 'document' | 'launch',
): BookChapterRoute | undefined {
  if (typeof input !== 'string') return;
  const address = launchAddress(input, webOrigin);
  if (!address || address.search.length + address.hash.length > maxSearchAndHashLength) return;
  // A Website redirect appends an empty fragment to prevent inheriting a private one.
  const websiteExit = purpose === 'launch' && address.scheme === 'https' && address.hash === '#';
  if (address.hash && !websiteExit) return;
  const { pathname, search } = address;
  const book = bookReaderPath(pathname);
  if (!book) return;

  try {
    if (/[\u0000-\u001f\u007f\\\uD800-\uDFFF]/u.test(decodeURIComponent(search))) return;
  } catch {
    return;
  }
  const query = new URLSearchParams(search);
  const seen = new Set<string>();
  for (const [key] of query) {
    if (!chapterSearchKeys.has(key) || seen.has(key)) return;
    seen.add(key);
  }
  const release = query.get('release');
  const occurrence = query.get('occurrence');
  if (query.has('bodyDocument') === query.has('bodyPost')) return;
  const source = query.has('bodyDocument') ? 'bodyDocument' : 'bodyPost';
  const bodyId = query.get(source);
  const bodyRevision = query.get('bodyRevision');
  const bodySha256 = query.get('bodySha256');
  const bodyLanguage = query.get('bodyLanguage');
  if (!release || !occurrence || !bodyId || !bodyRevision || !bodySha256) return;
  const ids = [release, occurrence, bodyId, bodyRevision];
  if (!ids.every((id) => hostedId.test(id)) || !bodyDigest.test(bodySha256)) return;
  if (source === 'bodyDocument') {
    const route = hostedRoute(book.catalogueId);
    if (bodyId === book.catalogueId || ids.some((id) => hostedRoute(id) !== route)) return;
  }
  const workReturn = query.get('workReturn');
  if (
    workReturn !== null &&
    (!workReturn.startsWith('/') || parseSubjectLink(webOrigin + workReturn, webOrigin)?.locale !== book.locale)
  )
    return;
  if (!validChapterContext(query, bodyLanguage)) return;

  const locator = new URLSearchParams({
    view: 'chapter',
    release,
    occurrence,
    [source]: bodyId,
    bodyRevision,
    bodySha256,
  });
  if (bodyLanguage !== null) locator.set('bodyLanguage', bodyLanguage);
  const href = new URL(`${pathname}${search}`, webOrigin).href;
  if (href.length > maxUrlLength) return;
  return { href, chapter: `${pathname}?${locator}` };
}

function validChapterContext(query: URLSearchParams, bodyLanguage: string | null): boolean {
  const view = query.get('view');
  if (view !== null && view !== 'chapter') return false;
  const start = query.get('start');
  if (start !== null && (start !== 'chapter' || view !== 'chapter')) return false;
  if (bodyLanguage !== null && !isCanonicalLanguage(bodyLanguage)) return false;
  const language = query.get('language');
  if (language !== null && language !== 'automatic' && !isCanonicalLanguage(language)) return false;
  const preferred = query.get('preferred');
  if (preferred !== null) {
    const languages = preferred.split(',');
    if (
      language === null ||
      preferred.length > 1023 ||
      languages.length > 16 ||
      new Set(languages).size !== languages.length ||
      !languages.every(isCanonicalLanguage)
    )
      return false;
  }
  for (const key of ['subject', 'returnParent']) {
    const id = query.get(key);
    if (id !== null && !hostedId.test(id)) return false;
  }
  for (const key of ['returnCursor', 'catalogueCursor']) {
    const cursor = query.get(key);
    if (cursor !== null && (!cursor || cursor.length > 4096)) return false;
  }
  return !query.has('catalogueReturn') || query.get('catalogueReturn') === '1';
}

function isCanonicalLanguage(language: string): boolean {
  if (!language || language.length > 63) return false;
  try {
    return Intl.getCanonicalLocales(language)[0] === language;
  } catch {
    return false;
  }
}

export function isBookChapterCheckpoint(input: unknown): input is string {
  if (typeof input !== 'string' || !input.startsWith('/')) return false;
  const origin = 'https://chapter.invalid';
  return parseBookChapterLink(origin + input, origin)?.chapter === input;
}

export function parseLaunchLink(input: unknown, webOrigin: string): LaunchRoute | undefined {
  return parseSubjectLink(input, webOrigin) ?? bookChapterLink(input, webOrigin, 'launch');
}

/** A launch contains at most one link, including links that fail route validation. */
export function launchLinkFromArguments(args: readonly string[], webOrigin: string): LaunchRoute | undefined {
  const links = args.filter((argument) => commandLineLink.test(argument));
  return links.length === 1 ? parseLaunchLink(links[0], webOrigin) : undefined;
}

export function isTrustedNavigation(input: string, origins: { webOrigin: string; authOrigin: string }): boolean {
  const url = webUrl(input);
  return url !== undefined && (url.origin === origins.webOrigin || url.origin === origins.authOrigin);
}

/** Validate a website selected through the native context menu before handing it to the OS. */
export function externalWebLink(input: string): string | undefined {
  return webUrl(input)?.href;
}
