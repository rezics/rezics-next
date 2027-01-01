import type { MouseEvent } from 'react';
import { isRecord } from '../features/pages/shared';
import { returnedLink, returnNeighbors } from '../shell/list-return';
import { saveReadingEntry } from '../shell/reading-history';
import { isZoneSubjectId } from './destinations';
import { zoneMemberHref, type ZoneVisit } from './visit';

const key = 'zoneListOrigin';
export const sectionSelector = '[data-book-section], [data-zone-list], [data-zone-group]';
export const listSelector = '[data-slot="type-list"], [data-slot="member-list"]';

/** Members has a per-mount title ID. Only the authored node is stable between reads. */
export function listNode(list: HTMLElement) {
  return list.dataset.slot === 'member-list'
    ? list.dataset.node
    : list.getAttribute('aria-labelledby')?.replace(/-title$/, '');
}

export function sectionId(element: HTMLElement) {
  return element.dataset.bookSection ?? element.dataset.zoneList ?? element.dataset.zoneGroup;
}

export function mountedSection(root: HTMLElement, id: string | undefined) {
  if (!id) return;
  return [...root.querySelectorAll<HTMLElement>(sectionSelector)].find(
    (element) => sectionId(element) === id && !element.closest('[hidden], [inert]'),
  );
}

export type ListOrigin = { section: string; row: string | null; target: string; neighbors?: string[] };

function memberId(link: HTMLAnchorElement, visit: ZoneVisit) {
  if (rowId(link) !== null || link.dataset.bookTarget) return;
  const id = link.pathname.slice(link.pathname.lastIndexOf('/') + 1);
  return isZoneSubjectId(id) && link.pathname === zoneMemberHref(visit, { id }) ? id : undefined;
}

function currentLinks(section: HTMLElement) {
  const selector = section.matches(sectionSelector) ? sectionSelector : listSelector;
  // A citation can also point to a member. Return to its visible title, even with the citation closed.
  const links = section.hasAttribute('data-zone-timeline') ? 'a[href][data-event-subject]' : 'a[href]';
  return [...section.querySelectorAll<HTMLAnchorElement>(links)].filter(
    (link) =>
      link.tabIndex >= 0 &&
      !link.closest('[hidden], [inert], [aria-disabled="true"], [data-slot=book-interests]') &&
      link.origin === section.ownerDocument.location.origin &&
      link.closest(selector) === section,
  );
}

function rowId(link: HTMLElement) {
  const row = link.closest<HTMLElement>('[data-zone-row],[data-book-row]');
  return row?.dataset.zoneRow ?? row?.dataset.bookRow ?? null;
}

/** The preview lives in a portal. Its return belongs to the same link as the title in the list. */
export function rememberListOrigin(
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
  const container = link.closest<HTMLElement>(sectionSelector);
  const ordinary = !container && link.closest<HTMLElement>(listSelector);
  const section = container ? sectionId(container) : ordinary && listNode(ordinary);
  if (!host || !section || link.origin !== host.location.origin) return;
  const row = rowId(link);
  const target = link.dataset.bookTarget ?? link.pathname;
  let neighbors: string[] = [];
  if (!link.dataset.bookTarget) {
    const id = link.pathname.slice(link.pathname.lastIndexOf('/') + 1);
    if (!('visit' in source) || !isZoneSubjectId(id) || link.pathname !== zoneMemberHref(source.visit, { id })) return;
    // Repeated placements, chapter targets and editorial rows require an exact occurrence.
    const list = container || ordinary;
    if (list && row === null) {
      const members = currentLinks(list).flatMap((item) => memberId(item, source.visit) ?? []);
      neighbors = returnNeighbors(members, id);
    }
  }
  try {
    const state: unknown = host.history.state;
    if (state !== null && !isRecord(state)) return;
    const point = { address: host.location.href, section, row, target, ...(neighbors.length && { neighbors }) };
    const other: Record<string, unknown> = { ...state };
    delete other.zoneReadingSection;
    saveReadingEntry(host, 'replace', { ...other, [key]: point });
    return true;
  } catch {
    // A document without writable history can still follow the normal link.
  }
}

/** This one-entry hint can select a mounted link. It never supplies a destination or a disclosure. */
export function takeListOrigin(root: HTMLElement): ListOrigin | undefined {
  const host = root.ownerDocument.defaultView;
  if (!host) return;
  try {
    const state: unknown = host.history.state;
    if (!isRecord(state) || !(key in state)) return;
    const { [key]: point, ...other } = state;
    saveReadingEntry(host, 'replace', other);
    if (!isRecord(point) || point.address !== host.location.href) return;
    const { section, row, target, neighbors } = point;
    const validNeighbors =
      row === null &&
      Array.isArray(neighbors) &&
      neighbors.length <= 2 &&
      neighbors.every((id) => typeof id === 'string' && isZoneSubjectId(id));
    if (typeof section === 'string' && (row === null || typeof row === 'string') && typeof target === 'string')
      return { section, row, target, ...(validNeighbors && { neighbors }) };
  } catch {
    return;
  }
}

/** Resolve focus only against mounted links from this read. A URL never supplies a title or grants a link. */
export function restoreZoneFocus(
  root: HTMLElement,
  visit: ZoneVisit,
  origin?: ListOrigin,
  options?: { move: boolean },
): boolean {
  if (!origin && !visit.focus) return false;
  const [node, subject, row] = visit.focus?.split('.') ?? [];
  const id = origin?.section ?? node;
  const scope = mountedSection(root, id);
  const ordinary =
    !scope && (origin || subject)
      ? [...root.querySelectorAll<HTMLElement>(listSelector)].find(
          (item) => listNode(item) === id && !item.closest('[hidden], [inert]'),
        )
      : undefined;
  const section = scope ?? ordinary;
  const links = section ? currentLinks(section) : [];
  const link = links.find((element) => {
    const candidate = rowId(element);
    if (origin) return candidate === origin.row && (element.dataset.bookTarget ?? element.pathname) === origin.target;
    return !!subject && candidate === (row ?? null) && element.pathname === zoneMemberHref(visit, { id: subject });
  });
  // A failed or preparing read has its own explanation and cannot settle a row's absence.
  const missing =
    Boolean(origin || subject) &&
    !link &&
    (section
      ? !section.querySelector('[data-page-read-state], [data-slot="member-list"] [role="alert"]')
      : ![...root.querySelectorAll('[data-page-read-state]')].some((state) => !state.closest(sectionSelector)));
  if (options?.move !== false && (section || subject || origin)) {
    const heading = (scope?.dataset.zoneList ? scope : ordinary)?.querySelector('h2');
    if (heading) heading.tabIndex = -1;
    const neighbor =
      missing && origin?.neighbors ? returnedLink(links, origin.neighbors, (item) => memberId(item, visit)) : undefined;
    const target = link ?? neighbor ?? heading ?? section ?? root;
    target.focus({ preventScroll: true });
    // A row aligned to the viewport edge can sit behind the phone's fixed navigation.
    target.scrollIntoView({ block: link || neighbor ? 'center' : 'start', inline: 'nearest' });
  }
  return missing;
}
