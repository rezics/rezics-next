import type { AnyRouter } from '@tanstack/react-router';
import type { MouseEvent } from 'react';
import type { BrowserObservationSnapshot } from '../../reader/lifetime/index';
import { getLocale } from '../../paraglide/runtime.js';
import type { Inventory, Cursors } from './data';
import type { DirectoryPages } from './window';

export type DirectoryRow =
  | { section: 'personal' | 'organizationsCursor' }
  | { section: 'operatorsCursor'; accountId: string; reservationId: string };

type Origin = {
  row: DirectoryRow;
  pages: DirectoryPages;
  href: string;
  locale: string;
  sourceKey: string;
  token: string;
};

// History carries only an opaque visit token. The opener expires with its reader or the next selection.
const openers = new WeakMap<BrowserObservationSnapshot, Origin>();

export function directoryOrigin(router: AnyRouter, reader: BrowserObservationSnapshot) {
  const origin = openers.get(reader);
  const state = router.state.location.state;
  if (!origin || origin.locale !== getLocale()) return;
  const token = (state as { managedAccountVisit?: unknown }).managedAccountVisit;
  if (origin.sourceKey === state.__TSR_key || token === origin.token) return origin;
}

// Restore only displayed ordinals on this exact return. The new visit still rereads every row.
export function returningPages(origin: Origin | undefined, cursors: Cursors) {
  if (!origin) return;
  const from = new URLSearchParams(origin.href.split('?')[1]);
  if (
    from.get('fromOrganizations') !== (cursors.organizationsCursor ?? null) ||
    from.get('fromOperators') !== (cursors.operatorsCursor ?? null)
  )
    return;
  return origin.pages;
}

export function followManagementLink(
  router: AnyRouter,
  reader: BrowserObservationSnapshot,
  event: MouseEvent<HTMLElement>,
  origin: Origin | undefined,
  pages: DirectoryPages,
  row?: DirectoryRow,
) {
  if (
    reader.state !== 'signed-in' ||
    event.defaultPrevented ||
    event.button !== 0 ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  )
    return;
  if (!(event.target instanceof Element)) return;
  const link = event.target.closest<HTMLAnchorElement>('a[href]');
  if (!link || (link !== event.currentTarget && link.dataset.contentItemLink !== 'management')) return;
  const href = link.getAttribute('href');
  const sourceKey = router.state.location.state.__TSR_key;
  if (!href || !sourceKey || link.target || link.hasAttribute('download')) return;
  if (row) {
    origin = { row, pages, href, locale: getLocale(), sourceKey, token: crypto.randomUUID() };
    openers.set(reader, origin);
  }
  if (!origin || openers.get(reader) !== origin) return;
  event.preventDefault();
  router.history.push(href, { managedAccountVisit: origin.token });
}

/** Only the freshly rendered primary link can receive focus. A public profile is never a substitute. */
export function restoreDirectoryRow(
  reader: BrowserObservationSnapshot,
  origin: Origin,
  inventory: Inventory | null,
  directory: HTMLElement | null,
) {
  if (openers.get(reader) !== origin) return;
  openers.delete(reader);
  if (!directory || !inventory || origin.locale !== getLocale()) return;
  if (reader.state !== 'signed-in' || reader.observation.subject !== inventory.viewer.account.id) return;
  const document = directory.ownerDocument;
  const active = document.activeElement;
  if (active && active !== document.body && active !== document.documentElement && active.id !== 'main-content') return;
  const { row } = origin;
  const section = directory.querySelector<HTMLElement>(
    row.section === 'personal' ? '[data-management-personal]' : `[data-management-feed="${row.section}"]`,
  );
  if (!section) return;
  const sameResponsibility =
    row.section !== 'operatorsCursor' ||
    inventory.responsibilities.items.some(
      (item) =>
        item.reservationId === row.reservationId &&
        item.accountId === row.accountId &&
        item.account?.id === row.accountId &&
        item.state === 'current' &&
        item.navigation?.state === 'admitted',
    );
  const links = section.querySelectorAll<HTMLAnchorElement>('a[data-content-item-link="management"]');
  const matches = Array.from(links).filter((link) => link.getAttribute('href') === origin.href);
  const target = sameResponsibility && matches.length === 1 ? matches[0]! : section;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: target === section ? 'start' : 'center' });
}
