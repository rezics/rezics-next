import type { ScreenSubjectHref, ScreenVisitReturn } from '../screen-reading-port';

export const SCREEN_EPISODE_CURSOR = 'screenCursor';
export const SCREEN_EPISODE_SELECTION = 'screenSelection';
export const SCREEN_EPISODE_VISIT_LIMIT = 8;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type ScreenEpisodeOrigin = { pathname: string; searchStr: string; hash?: string };
export type ScreenEpisodeCursorIntent = { kind: 'first' } | { kind: 'cursor'; cursor: string } | { kind: 'invalid' };
export type ScreenEpisodeHrefEntry = { id: string; membershipId: string };
export type ScreenEpisodeHrefs = { subjectHref: ScreenSubjectHref; visitReturn: ScreenVisitReturn };

function pathIsSubjectOverview(path: string, locale: string): boolean {
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('?') || path.includes('#') || path.length > 512)
    return false;
  const parts = path.split('/').filter(Boolean);
  if (parts.length !== 4 || parts[1] !== 'subjects' || !uuid.test(parts[2] ?? '') || !parts[3]) return false;
  try {
    return decodeURIComponent(parts[0] ?? '') === locale && decodeURIComponent(parts[3] ?? '').length <= 256;
  } catch {
    return false;
  }
}

export function screenEpisodeEntryElementId(membershipId: string): string | undefined {
  return uuid.test(membershipId) ? `screen-episode-entry-${membershipId}` : undefined;
}

export function screenEpisodeFocusMembership(hash: string): string | undefined {
  const match = /^#screen-episode-entry-([0-9a-f-]{36})$/i.exec(hash);
  return match && uuid.test(match[1]!) ? match[1] : undefined;
}

export function screenEpisodeSelection(searchStr: string): string | undefined {
  const values = new URLSearchParams(searchStr).getAll(SCREEN_EPISODE_SELECTION);
  if (values.length !== 1) return undefined;
  const value = values[0];
  return value && uuid.test(value) ? value : undefined;
}

export function screenEpisodeCursorIntent(searchStr: string): ScreenEpisodeCursorIntent {
  const values = new URLSearchParams(searchStr).getAll(SCREEN_EPISODE_CURSOR);
  if (!values.length) return { kind: 'first' };
  const value = values[0];
  if (values.length !== 1 || !value || value.length > 8192 || /[\u0000-\u001f\u007f]/u.test(value))
    return { kind: 'invalid' };
  return { kind: 'cursor', cursor: value };
}

export function screenEpisodeCursor(searchStr: string): string | undefined {
  const intent = screenEpisodeCursorIntent(searchStr);
  return intent.kind === 'cursor' ? intent.cursor : undefined;
}

function queryAddress(pathname: string, search: URLSearchParams, hash = '#screen-episode-list') {
  const query = search.toString();
  return `${pathname}${query ? `?${query}` : ''}${hash}`;
}

/** Address of a window only; a selected membership is always re-admitted by the reader. */
export function screenEpisodeWindowAddress(origin: ScreenEpisodeOrigin): string {
  const search = new URLSearchParams(origin.searchStr);
  search.delete(SCREEN_EPISODE_SELECTION);
  search.sort();
  return queryAddress(origin.pathname, search);
}

export function screenEpisodeReadingAddress(origin: ScreenEpisodeOrigin): string {
  const search = new URLSearchParams(origin.searchStr);
  search.delete(SCREEN_EPISODE_CURSOR);
  search.delete(SCREEN_EPISODE_SELECTION);
  search.sort();
  return queryAddress(origin.pathname, search);
}

export function screenEpisodeContinuationHref(origin: ScreenEpisodeOrigin, cursor: string): string {
  const search = new URLSearchParams(origin.searchStr);
  search.set(SCREEN_EPISODE_CURSOR, cursor);
  search.delete(SCREEN_EPISODE_SELECTION);
  search.sort();
  return queryAddress(origin.pathname, search);
}

export function screenEpisodeRestartHref(origin: ScreenEpisodeOrigin): string {
  const search = new URLSearchParams(origin.searchStr);
  search.delete(SCREEN_EPISODE_CURSOR);
  search.delete(SCREEN_EPISODE_SELECTION);
  search.sort();
  return queryAddress(origin.pathname, search);
}

export function screenEpisodeReturn(
  searchStr: string,
  locale: string,
  visitReturn: ScreenVisitReturn,
): { href: string; membershipId: string } | undefined {
  const via = new URLSearchParams(searchStr).getAll('via');
  if (via.length !== 1) return;
  const href = visitReturn(via[0], locale);
  return href ? screenEpisodeReturnTarget(href) : undefined;
}

/** Identify a membership return only after the Subject owner has admitted the public address. */
export function screenEpisodeReturnTarget(href: string): { href: string; membershipId: string } | undefined {
  const address = new URL(href, 'https://rezics.invalid');
  const membershipId = screenEpisodeSelection(address.search);
  if (!membershipId || screenEpisodeFocusMembership(address.hash) !== membershipId) return;
  return { href, membershipId };
}

/** Reopen only the source window of this locale and Context. The native read rechecks its membership. */
export function screenParentWindow(
  origin: ScreenEpisodeOrigin,
  locale: string,
  target: { href: string; membershipId: string } | undefined,
) {
  if (!target) return;
  const source = new URL(target.href, 'https://rezics.invalid');
  if (!pathIsSubjectOverview(source.pathname, locale)) return;
  const here = new URLSearchParams(origin.searchStr);
  for (const key of ['realm', 'context', 'board']) if (source.searchParams.get(key) !== here.get(key)) return;
  const cursor = screenEpisodeCursorIntent(source.search);
  if (cursor.kind === 'invalid') return;
  return {
    id: source.pathname.split('/')[3]!,
    membershipId: target.membershipId,
    ...(cursor.kind === 'cursor' ? { cursor: cursor.cursor } : {}),
  };
}

export function screenEpisodeSubjectHref(
  entry: ScreenEpisodeHrefEntry,
  label: string,
  locale: string,
  origin: ScreenEpisodeOrigin,
  hrefs: ScreenEpisodeHrefs,
): string {
  const href = hrefs.subjectHref({ id: entry.id, label }, locale).href;
  const source = new URLSearchParams(origin.searchStr);
  const realm = source.get('realm');
  const target = new URL(href, 'https://rezics.invalid');
  const search = new URLSearchParams();
  if (realm && uuid.test(realm)) search.set('realm', realm);
  const context = source.get('context');
  if (context && uuid.test(context)) search.set('context', context);
  if (pathIsSubjectOverview(origin.pathname, locale)) {
    // Retain one admitted series membership across a season reload or a fresh tab.
    // Other upstream visits remain local to the current page.
    const parent = new URLSearchParams(origin.searchStr);
    const upstream = screenEpisodeReturn(origin.searchStr, locale, hrefs.visitReturn);
    if (!upstream || new URL(upstream.href, 'https://rezics.invalid').searchParams.has('via')) parent.delete('via');
    parent.delete(SCREEN_EPISODE_SELECTION);
    const current = hrefs.visitReturn(queryAddress(origin.pathname, parent, ''), locale);
    const returnUrl = current ? new URL(current, 'https://rezics.invalid') : undefined;
    if (returnUrl) {
      returnUrl.searchParams.set(SCREEN_EPISODE_SELECTION, entry.membershipId);
      const returnHash = screenEpisodeEntryElementId(entry.membershipId);
      returnUrl.hash = returnHash ? `#${returnHash}` : '#screen-episode-list';
      const returnAddress = hrefs.visitReturn(`${returnUrl.pathname}${returnUrl.search}${returnUrl.hash}`, locale);
      if (returnAddress) search.set('via', returnAddress);
    }
  }
  target.search = search.toString();
  return `${target.pathname}${target.search}`;
}
