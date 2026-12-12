import type { MouseEvent } from 'react';
import { isRecord } from '../features/pages/shared';
import { isZoneSubjectId } from './destinations';
import { zoneMemberHref, type ZoneVisit } from './visit';

const key = 'zoneBookOrigin';
export type BookOrigin = { section: string; row: string | null; target: string };

/**
 * Membership is scoped to a Collection, which may appear under several editorial entries.
 * Both UUIDs fit in a fixed 43-character suffix without truncation or delimiter ambiguity.
 */
export function bookCollectionRow(entry: string, collection: string, occurrence: string): string | undefined {
  if (!isZoneSubjectId(collection) || !isZoneSubjectId(occurrence)) return;
  const hex = (collection + occurrence).replaceAll('-', '');
  const bytes = hex.replace(/../g, (pair) => String.fromCharCode(Number.parseInt(pair, 16)));
  return entry + btoa(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=$/, '');
}

/** The preview lives in a portal. Its return belongs to the same link as the title in the list. */
export function rememberBookOrigin(
  event: MouseEvent<HTMLElement>,
  source: { visit: ZoneVisit } | { opener: HTMLAnchorElement | null },
) {
  const action = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
  const link = 'opener' in source ? source.opener : action;
  if (
    !action ||
    !link ||
    event.defaultPrevented ||
    event.button !== 0 ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    (action.target && action.target !== '_self') ||
    action.hasAttribute('download') ||
    action.href !== link.href
  )
    return;
  const host = link.ownerDocument.defaultView;
  const section = link.closest<HTMLElement>('[data-book-section]')?.dataset.bookSection;
  if (!host || !section || link.origin !== host.location.origin) return;
  const row = link.closest<HTMLElement>('[data-book-row]')?.dataset.bookRow ?? null;
  const target = link.dataset.bookTarget ?? link.pathname;
  if (!link.dataset.bookTarget) {
    const id = link.pathname.slice(link.pathname.lastIndexOf('/') + 1);
    if (!('visit' in source) || !isZoneSubjectId(id) || link.pathname !== zoneMemberHref(source.visit, { id })) return;
  }
  try {
    const state: unknown = host.history.state;
    if (state !== null && !isRecord(state)) return;
    const point = { address: host.location.href, section, row, target };
    host.history.replaceState({ ...state, [key]: point }, '');
  } catch {
    // A document without writable history can still follow the normal link.
  }
}

/** This one-entry hint can select a mounted link. It never supplies a destination or a disclosure. */
export function takeBookOrigin(root: HTMLElement): BookOrigin | undefined {
  const host = root.ownerDocument.defaultView;
  if (!host) return;
  try {
    const state: unknown = host.history.state;
    if (!isRecord(state) || !(key in state)) return;
    const { [key]: point, ...other } = state;
    host.history.replaceState(other, '');
    if (!isRecord(point) || point.address !== host.location.href) return;
    const { section, row, target } = point;
    if (typeof section === 'string' && (row === null || typeof row === 'string') && typeof target === 'string')
      return { section, row, target };
  } catch {
    return;
  }
}
