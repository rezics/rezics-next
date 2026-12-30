import type { MouseEvent } from 'react';
import { isRecord } from '../features/pages/shared';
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

export type ListOrigin = { section: string; row: string | null; target: string };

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
  if (!link.dataset.bookTarget) {
    const id = link.pathname.slice(link.pathname.lastIndexOf('/') + 1);
    if (!('visit' in source) || !isZoneSubjectId(id) || link.pathname !== zoneMemberHref(source.visit, { id })) return;
  }
  try {
    const state: unknown = host.history.state;
    if (state !== null && !isRecord(state)) return;
    const point = { address: host.location.href, section, row, target };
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
    const { section, row, target } = point;
    if (typeof section === 'string' && (row === null || typeof row === 'string') && typeof target === 'string')
      return { section, row, target };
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
  const link =
    section &&
    [...section.querySelectorAll<HTMLAnchorElement>('a[href]')].find((element) => {
      if (
        element.tabIndex < 0 ||
        element.closest('[hidden], [inert], [data-slot=book-interests]') ||
        element.origin !== root.ownerDocument.location.origin ||
        (scope ? element.closest(sectionSelector) !== scope : element.closest(listSelector) !== ordinary)
      )
        return false;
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
    const target = link ?? heading ?? section ?? root;
    target.focus({ preventScroll: true });
    // A row aligned to the viewport edge can sit behind the phone's fixed navigation.
    target.scrollIntoView({ block: link ? 'center' : 'start', inline: 'nearest' });
  }
  return missing;
}
