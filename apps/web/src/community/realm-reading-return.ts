import { locales } from '../paraglide/runtime.js';

const origin = 'https://rezics.invalid';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const realmShelfHeading = {
  publications: 'realm-published-heading',
  characters: 'realm-characters-heading',
} as const;
const realmShelfRow = { publications: 'publication', characters: 'character' } as const;
export const realmReadingScheduleHeading = 'realm-reading-schedule';

export function realmReadingMeetingAnchor(id: string) {
  return `${realmReadingScheduleHeading}-${id}`;
}

export function isRealmReadingScheduleHash(hash: string) {
  const prefix = `#${realmReadingScheduleHeading}`;
  return hash === prefix || (hash.startsWith(`${prefix}-`) && uuid.test(hash.slice(prefix.length + 1)));
}

export type RealmReadingNode = keyof typeof realmShelfHeading;
export type RealmReadingSearch = { node?: RealmReadingNode; cursor?: string };

/** Only a native shelf reader can consume a Realm page's node and cursor. */
export function realmReadingSearch(value: Record<string, unknown>): RealmReadingSearch {
  const node = value.node;
  if (node !== 'publications' && node !== 'characters') return {};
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

/** Public locators only: no arbitrary query, credentials, grants or retained command state. */
export function realmReadingReturn(value: unknown, locale?: string): string | undefined {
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
    if (isRealmReadingScheduleHash(url.hash)) return url.search ? undefined : `${url.pathname}${url.hash}`;
    const keys = [...url.searchParams.keys()];
    if (keys.some((key) => key !== 'node' && key !== 'cursor') || new Set(keys).size !== keys.length) return;
    const input = Object.fromEntries(url.searchParams);
    const search = realmReadingSearch(input);
    if (
      (input.node !== undefined && input.node !== search.node) ||
      (input.cursor !== undefined && input.cursor !== search.cursor)
    )
      return;
    const selected = /^#realm-(publication|character)-([0-9a-f-]{36})$/i.exec(url.hash);
    if (
      url.hash &&
      !Object.values(realmShelfHeading).some((heading) => url.hash === `#${heading}`) &&
      !(selected && uuid.test(selected[2]!) && search.node && selected[1] === realmShelfRow[search.node])
    )
      return;
    if (search.node && url.hash && !selected && url.hash !== `#${realmShelfHeading[search.node]}`) return;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return;
  }
}

/** A row returns to the native page that supplied it, independent of the other shelf. */
export function realmShelfReturn(input: {
  href: string;
  locale: string;
  node: RealmReadingNode;
  cursor?: string | null | undefined;
  id?: string | undefined;
}): string | undefined {
  const accepted = realmReadingReturn(input.href, input.locale);
  if (!accepted) return;
  const url = new URL(accepted, origin);
  url.search = '';
  url.searchParams.set('node', input.node);
  if (input.cursor) url.searchParams.set('cursor', input.cursor);
  url.hash =
    input.id && uuid.test(input.id) ? `realm-${realmShelfRow[input.node]}-${input.id}` : realmShelfHeading[input.node];
  return realmReadingReturn(`${url.pathname}${url.search}${url.hash}`, input.locale);
}

export function realmReadingSelection(href: string | undefined): RealmReadingSearch & { focus?: string } {
  const accepted = realmReadingReturn(href);
  if (!accepted) return {};
  const url = new URL(accepted, origin);
  return {
    ...realmReadingSearch(Object.fromEntries(url.searchParams)),
    ...(url.hash ? { focus: url.hash.slice(1) } : {}),
  };
}
