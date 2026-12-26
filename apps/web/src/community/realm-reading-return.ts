import { locales } from '../paraglide/runtime.js';

const origin = 'https://rezics.invalid';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const realmShelfHeading = {
  publications: 'realm-published-heading',
  characters: 'realm-characters-heading',
  works: 'realm-works-heading',
  concepts: 'realm-concepts-heading',
} as const;
export type RealmReadingNode = keyof typeof realmShelfHeading;
const shelfNodes = Object.keys(realmShelfHeading) as RealmReadingNode[];
export const realmShelfRow = {
  publications: 'publication',
  characters: 'character',
  works: 'work',
  concepts: 'concept',
} as const satisfies Record<RealmReadingNode, string>;
export const realmReadingScheduleHeading = 'realm-reading-schedule';

export function realmReadingMeetingAnchor(id: string) {
  return `${realmReadingScheduleHeading}-${id}`;
}

export function isRealmReadingScheduleHash(hash: string) {
  const prefix = `#${realmReadingScheduleHeading}`;
  return hash === prefix || (hash.startsWith(`${prefix}-`) && uuid.test(hash.slice(prefix.length + 1)));
}

export type RealmReadingSearch = { node?: RealmReadingNode; cursor?: string };
type RealmReadingSelection = RealmReadingSearch & { focus?: string; compare?: string };

/** Only a native shelf reader can consume a Realm page's node and cursor. */
export function realmReadingSearch(value: Record<string, unknown>): RealmReadingSearch {
  const node = shelfNodes.find((key) => key === value.node);
  if (!node) return {};
  const cursor = value.cursor;
  return {
    node,
    ...(typeof cursor === 'string' &&
    cursor.length > 0 &&
    cursor.length <= 8192 &&
    !/[\u0000-\u001f\u007f]/u.test(cursor)
      ? { cursor }
      : {}),
  };
}

/** A heading identifies its own shelf. Rows and continuations require the supplying node. */
export function realmShelfSelection(url: URL): RealmReadingSelection | undefined {
  if (url.searchParams.has('compare')) {
    // One other Works row only. Do not accept nested history, names, other locales or a different work.
    const origins = url.searchParams.getAll('compare');
    const locale = url.pathname.split('/')[1];
    if (origins.length !== 1 || !locale || !origins[0]!.startsWith(`/${locale}/realms/`)) return;
    if (origins[0]!.length > 32768 || /[\\\u0000-\u0020\u007f]/u.test(origins[0]!)) return;
    const previous = new URL(origins[0]!, origin);
    const id = previous.pathname.split('/')[3];
    if (!id || !uuid.test(id) || previous.pathname !== `/${locale}/realms/${id}` || previous.pathname === url.pathname)
      return;
    const source = plainShelfSelection(previous);
    const current = new URL(url);
    current.searchParams.delete('compare');
    const next = plainShelfSelection(current);
    if (
      source?.node !== 'works' ||
      !source.focus?.startsWith('realm-work-') ||
      next?.node !== 'works' ||
      (next.focus !== realmShelfHeading.works && next.focus !== source.focus)
    )
      return;
    return { ...next, compare: origins[0]! };
  }
  return plainShelfSelection(url);
}

function plainShelfSelection(url: URL): RealmReadingSelection | undefined {
  const keys = [...url.searchParams.keys()];
  if (keys.some((key) => key !== 'node' && key !== 'cursor') || new Set(keys).size !== keys.length) return;
  const input = Object.fromEntries(url.searchParams);
  const search = realmReadingSearch(input);
  if (
    (input.node !== undefined && input.node !== search.node) ||
    (input.cursor !== undefined && input.cursor !== search.cursor)
  )
    return;
  if (!url.hash) return search;
  const focus = url.hash.slice(1);
  const node = search.node ?? shelfNodes.find((key) => realmShelfHeading[key] === focus);
  if (!node) return;
  const prefix = `realm-${realmShelfRow[node]}-`;
  if (focus !== realmShelfHeading[node] && !(focus.startsWith(prefix) && uuid.test(focus.slice(prefix.length)))) return;
  return { ...search, node, focus };
}

/** Public locators only: no arbitrary query, credentials, grants or retained command state. */
function readingAddress(
  value: unknown,
  locale?: string,
): { href: string; selection: RealmReadingSelection } | undefined {
  if (
    typeof value !== 'string' ||
    value.length > 32768 ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    /[\\\u0000-\u0020\u007f]/u.test(value)
  )
    return;
  try {
    const url = new URL(value, origin);
    const parts = url.pathname.split('/');
    if (
      url.origin !== origin ||
      parts[2] !== 'realms' ||
      !locales.includes(parts[1] as (typeof locales)[number]) ||
      (locale && locale !== parts[1])
    )
      return;
    const identity = decodeURIComponent(parts.at(-1)!);
    if (
      parts.length === 4
        ? !uuid.test(identity)
        : parts.length !== 5 || parts[3] !== 'by-address' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/u.test(identity)
    )
      return;
    const href = `${url.pathname}${url.search}${url.hash}`;
    if (isRealmReadingScheduleHash(url.hash)) {
      if (url.search) return;
      return { href, selection: { focus: url.hash.slice(1) } };
    }
    const selection = realmShelfSelection(url);
    if (selection) return { href, selection };
  } catch {
    return;
  }
}

export function realmReadingReturn(value: unknown, locale?: string): string | undefined {
  return readingAddress(value, locale)?.href;
}

/** A row returns to the native page that supplied it, independent of the other shelves. */
export function realmShelfReturn(input: {
  href: string;
  locale: string;
  node: RealmReadingNode;
  cursor?: string | null | undefined;
  id?: string | undefined;
}): string | undefined {
  const accepted = readingAddress(input.href, input.locale);
  if (!accepted) return;
  const url = new URL(accepted.href, origin);
  url.search = '';
  url.searchParams.set('node', input.node);
  if (input.cursor) url.searchParams.set('cursor', input.cursor);
  url.hash =
    input.id && uuid.test(input.id) ? `realm-${realmShelfRow[input.node]}-${input.id}` : realmShelfHeading[input.node];
  const plain = `${url.pathname}${url.search}${url.hash}`;
  if (input.node === 'works' && input.id && accepted.selection.compare) {
    url.searchParams.set('compare', accepted.selection.compare);
    const compared = realmReadingReturn(`${url.pathname}${url.search}${url.hash}`, input.locale);
    if (compared) return compared;
  }
  return realmReadingReturn(plain, input.locale);
}

/** Only an explicit comparison on the same book opens the other Realm's own Works shelf. */
export function compareWorksHref(value: unknown, locale: string, subject: string, realm: string) {
  const source = subjectShelfReturn(value, locale, subject);
  if (!source || !uuid.test(realm)) return;
  const { node, focus, compare } = realmReadingSelection(source);
  if (node !== 'works' || !focus || compare) return;
  if (source.startsWith(`/${locale}/realms/${realm}?`)) return source;
  const search = new URLSearchParams({ node: 'works', compare: source });
  return realmReadingReturn(`/${locale}/realms/${realm}?${search}#${focus}`, locale);
}

export function realmReadingSelection(href: string | undefined): RealmReadingSelection {
  return readingAddress(href)?.selection ?? {};
}

export function isShelfRow(href: string | undefined): boolean {
  const { node, focus } = realmReadingSelection(href);
  return Boolean(node && focus && focus !== realmShelfHeading[node]);
}

/** Keep only the window that supplied this entry. A checked Realm UUID survives address changes.
 * Return links are navigation hints. Never take a title, reading or reader identity from them. */
export function subjectShelfReturn(
  value: unknown,
  locale: string,
  subject: string,
  realm?: string,
  address?: string,
): string | undefined {
  const originPage = readingAddress(value, locale);
  if (!originPage) return;
  const { node, focus } = originPage.selection;
  if (!node || focus !== `realm-${realmShelfRow[node]}-${subject}`) return;
  const url = new URL(originPage.href, origin);
  const named = url.pathname.startsWith(`/${locale}/realms/by-address/`);
  if (!realm) return named ? undefined : originPage.href;
  if (!uuid.test(realm)) return;
  const identity = decodeURIComponent(url.pathname.split('/').at(-1)!);
  if (named ? address !== identity : identity !== realm) return;
  return realmReadingReturn(`/${locale}/realms/${realm}${url.search}${url.hash}`, locale);
}
