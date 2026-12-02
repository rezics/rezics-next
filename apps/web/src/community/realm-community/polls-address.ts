import { locales } from '../../paraglide/runtime.js';

export type PollDirectoryStatus = 'open' | 'closed';
export type PollDirectorySearch = { status: PollDirectoryStatus; cursor?: string };

const origin = 'https://rezics.invalid';
const nativeId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const pollDirectoryAnchor = 'community-poll';

export function pollDirectoryId(value: unknown): value is string {
  return typeof value === 'string' && nativeId.test(value);
}

export function pollDirectoryStatus(value: unknown): value is PollDirectoryStatus {
  return value === 'open' || value === 'closed';
}

export function pollDirectoryCursor(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 4096 && !/[\u0000-\u0020\u007f]/u.test(value);
}

export function pollDirectorySearch(input: Record<string, unknown>): PollDirectorySearch {
  return {
    status: pollDirectoryStatus(input.pollStatus) ? input.pollStatus : 'open',
    ...(pollDirectoryCursor(input.pollCursor) ? { cursor: input.pollCursor } : {}),
  };
}

export function pollDirectoryHref(path: string, search: PollDirectorySearch): string {
  const query = new URLSearchParams({ view: 'polls', pollStatus: search.status });
  if (search.cursor) query.set('pollCursor', search.cursor);
  return `${path}?${query}`;
}

/** Use the native Realm ID so mounted Spaces can resolve their current address on return. */
export function pollDirectoryReturnHref(locale: string, realmId: string, search: PollDirectorySearch): string {
  return pollDirectoryHref(`/${locale}/realms/${realmId}`, search);
}

/** Accept only the directory's exact address and bounded user-visible operands. */
export function admittedPollDirectoryReturn(
  value: unknown,
  expected?: { locale: string; realmId: string | null | undefined },
): string | undefined {
  if (
    typeof value !== 'string' ||
    value.length > 32768 ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    /[\\\u0000-\u0020\u007f]/u.test(value)
  )
    return;

  const url = new URL(value, origin);
  const match = /^\/([^/]+)\/realms\/([^/]+)$/.exec(url.pathname);
  if (!match || url.hash || url.origin !== origin) return;
  const [, locale, realmId] = match;
  if (!locales.some((supported) => supported === locale) || !pollDirectoryId(realmId)) return;
  if (expected && (locale !== expected.locale || realmId !== expected.realmId)) return;
  const keys = [...url.searchParams.keys()];
  if (new Set(keys).size !== keys.length || keys.some((key) => !['view', 'pollStatus', 'pollCursor'].includes(key)))
    return;
  const input = Object.fromEntries(url.searchParams);
  if (input.view !== 'polls' || !pollDirectoryStatus(input.pollStatus)) return;
  if (input.pollCursor !== undefined && !pollDirectoryCursor(input.pollCursor)) return;
  return pollDirectoryReturnHref(locale!, realmId, pollDirectorySearch(input));
}
