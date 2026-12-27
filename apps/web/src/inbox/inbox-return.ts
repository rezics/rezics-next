import type { MouseEvent } from 'react';
import type { InboxPagination } from './inbox-pagination';
import type { InboxKindFilter, InboxPageQuery, InboxSelection } from './inbox-read';

type ReturnLocation = { pathname: string; href?: string; state: unknown };
type ReturnRouter = {
  subscribe: (
    event: 'onBeforeNavigate',
    listener: (value: { fromLocation?: ReturnLocation | undefined; toLocation: ReturnLocation }) => void,
  ) => () => void;
};

export type InboxReturnOwner = {
  /** Called once at departure, while the supplying response and viewer are still mounted. */
  admitDeparture: () => boolean;
  /** Rechecks the original viewer episode, credential and locale on return. */
  isCurrent: () => boolean;
};

export type InboxReturnReceipt = Readonly<{
  id: string;
  historyKey: string;
  achievementEntry?: string | null;
  postEntry?: string | null;
  selection: InboxSelection;
  kind?: InboxKindFilter;
  cursor: string | undefined;
  /** Share the same bounded addresses. Never carry notice content through a return. */
  trail?: Pick<InboxPagination, 'position' | 'history'>;
  /** Settings and notices owned by other products have no originating Inbox row. */
  noticeId: string | null;
  /** A viewport coordinate on this tab only, without retaining the departed row. */
  rowTop?: number;
  /** Set only by a confirmed individual write on this visit to Details. */
  markedRead?: boolean;
  /** One visible neighbour can resume Unread after a confirmed detail acknowledgement. */
  neighbourId?: string;
  source?: 'preferences' | 'mutes' | 'detail' | 'settings' | 'achievements' | 'openings';
  phase: 'armed' | 'departed' | 'arrived';
  intentVersion: number;
  owner: InboxReturnOwner;
}>;

type ReturnSlot = {
  receipt: InboxReturnReceipt | null;
  intentVersion: number;
  stop: (() => void) | null;
  onIntent: (() => void) | null;
  listeners: Set<(receipt: InboxReturnReceipt | null) => void>;
};

const intentEvents = ['focusin', 'pointerdown', 'keydown', 'wheel'] as const;
const slots = new WeakMap<object, ReturnSlot>();
let sequence = 0;
const localePrefix = /^\/(?:en|zh-Hant|zh-Hans|ja|ko|de|fr|es)(?=\/|$)/;

export function plainInboxVisit(event: MouseEvent) {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

/** Keep same-tab visits in the router that holds the private return, including from Details. */
export function inboxLinkVisit(href: string, onOpen?: (href: string) => void) {
  if (!onOpen) return;
  return (event: MouseEvent<HTMLAnchorElement>) => {
    if (!plainInboxVisit(event)) return;
    event.preventDefault();
    onOpen(href);
  };
}

function slotFor(router: object): ReturnSlot {
  let slot = slots.get(router);
  if (!slot) {
    slot = { receipt: null, intentVersion: 0, stop: null, onIntent: null, listeners: new Set() };
    slots.set(router, slot);
  }
  return slot;
}

function routePath(pathname: string) {
  return pathname.replace(localePrefix, '').replace(/\/$/, '') || '/';
}

function entryKey(location: ReturnLocation | undefined): string | null {
  if (!location?.state || typeof location.state !== 'object') return null;
  const state = location.state as { key?: unknown; __TSR_key?: unknown };
  const key = typeof state.key === 'string' ? state.key : state.__TSR_key;
  return typeof key === 'string' && key.length > 0 ? key : null;
}

function historyKey(location: ReturnLocation | undefined): string | null {
  if (!location?.state || typeof location.state !== 'object') return null;
  const key = entryKey(location);
  if (key) return key;
  return typeof location.href === 'string' && location.href.length > 0 ? location.href : null;
}

function publish(slot: ReturnSlot, receipt: InboxReturnReceipt | null) {
  slot.receipt = receipt;
  for (const listener of slot.listeners) listener(receipt);
}

function clear(slot: ReturnSlot, id?: string) {
  if (id !== undefined && slot.receipt?.id !== id) return;
  slot.stop?.();
  slot.stop = null;
  if (slot.onIntent && typeof document !== 'undefined') {
    for (const event of intentEvents) document.removeEventListener(event, slot.onIntent, true);
  }
  slot.onIntent = null;
  if (slot.receipt) publish(slot, null);
}

/** Keep one private, same-tab return receipt; it never enters a URL or persistent browser store. */
export function armInboxReturn(
  routerObject: object,
  input: Omit<InboxReturnReceipt, 'id' | 'phase' | 'intentVersion'>,
) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const router = routerObject as ReturnRouter;
  const slot = slotFor(routerObject);
  clear(slot);
  const receipt: InboxReturnReceipt = Object.freeze({
    ...input,
    id: `inbox-return-${++sequence}`,
    phase: 'armed',
    intentVersion: slot.intentVersion,
  });
  publish(slot, receipt);
  slot.onIntent = () => {
    slot.intentVersion += 1;
  };
  for (const event of intentEvents) document.addEventListener(event, slot.onIntent, { capture: true, passive: true });
  // A source or preference can open one level below Details. Only the same
  // history entry can resume that visit, even if another notice has the same URL.
  let detailKey: string | null = null;
  slot.stop = router.subscribe('onBeforeNavigate', ({ fromLocation, toLocation }) => {
    const current = slot.receipt;
    if (!current) return;
    if (current.phase === 'armed') {
      if (
        routePath(fromLocation?.pathname ?? '') === '/inbox' &&
        historyKey(fromLocation) === current.historyKey &&
        routePath(toLocation.pathname) !== '/inbox' &&
        (current.source !== 'detail' || routePath(toLocation.pathname) === '/inbox/notice') &&
        (current.source !== 'achievements' || routePath(toLocation.pathname) === '/achievements') &&
        (current.source !== 'openings' || routePath(toLocation.pathname) === '/openings') &&
        (!['settings', 'preferences', 'mutes'].includes(current.source ?? '') ||
          routePath(toLocation.pathname) === '/settings') &&
        current.owner.admitDeparture()
      ) {
        publish(
          slot,
          Object.freeze({
            ...current,
            phase: 'departed',
            ...(current.source === undefined && current.noticeId && { postEntry: entryKey(toLocation) }),
            ...(current.source === 'achievements' && { achievementEntry: entryKey(toLocation) }),
          }),
        );
      } else {
        clear(slot, current.id);
      }
      return;
    }
    if (current.phase === 'departed') {
      // The route retry reloads the same post entry. A second visit to its URL still retires the receipt.
      if (
        current.postEntry &&
        fromLocation?.href &&
        fromLocation.href === toLocation.href &&
        entryKey(fromLocation) === current.postEntry &&
        entryKey(toLocation) === current.postEntry &&
        current.owner.isCurrent()
      )
        return;
      // A reader can open the inventory from a proof and come back to that same proof.
      if (
        current.source === 'achievements' &&
        current.owner.isCurrent() &&
        routePath(fromLocation?.pathname ?? '') === '/achievements' &&
        routePath(toLocation.pathname) === '/achievements'
      )
        return;
      if (current.source === 'detail' && current.owner.isCurrent()) {
        if (detailKey !== null) {
          if (routePath(toLocation.pathname) !== '/inbox/notice' || entryKey(toLocation) !== detailKey)
            clear(slot, current.id);
          else if (current.postEntry) publish(slot, Object.freeze({ ...current, postEntry: null }));
          detailKey = null;
          return;
        }
        if (
          fromLocation &&
          routePath(fromLocation.pathname) === '/inbox/notice' &&
          !['/inbox', '/inbox/notice'].includes(routePath(toLocation.pathname))
        ) {
          detailKey = entryKey(fromLocation);
          if (detailKey !== null) {
            publish(slot, Object.freeze({ ...current, postEntry: entryKey(toLocation) }));
            return;
          }
        }
      }
      if (
        routePath(toLocation.pathname) === '/inbox' &&
        historyKey(toLocation) === current.historyKey &&
        current.owner.isCurrent()
      ) {
        publish(slot, Object.freeze({ ...current, phase: 'arrived', intentVersion: slot.intentVersion }));
      } else {
        clear(slot, current.id);
      }
      return;
    }
    clear(slot, current.id);
  });
}

export function inboxPostOrigin(router: object, location: ReturnLocation) {
  const receipt = slots.get(router)?.receipt;
  if (
    receipt?.phase !== 'departed' ||
    !receipt.postEntry ||
    receipt.postEntry !== entryKey(location) ||
    !receipt.owner.isCurrent()
  )
    return null;
  return receipt.source === 'detail' ? 'detail' : 'inbox';
}

export function canReturnFromAchievement(router: object, key: string | undefined) {
  const receipt = slots.get(router)?.receipt;
  return (
    !!key &&
    receipt?.phase === 'departed' &&
    receipt.source === 'achievements' &&
    receipt.achievementEntry === key &&
    receipt.owner.isCurrent()
  );
}

/** Only an uninterrupted visit from this exact Inbox window can use its private history entry. */
export function canReturnFromNotice(router: object, noticeId: string, address: InboxPageQuery) {
  const receipt = slots.get(router)?.receipt;
  return (
    receipt?.phase === 'departed' &&
    receipt.source === 'detail' &&
    receipt.noticeId === noticeId &&
    receipt.selection === address.selection &&
    receipt.kind === address.kind &&
    receipt.cursor === address.cursor &&
    receipt.owner.isCurrent()
  );
}

export function confirmInboxDetailRead(router: object, noticeId: string, address: InboxPageQuery) {
  if (address.selection !== 'unread' || !canReturnFromNotice(router, noticeId, address)) return;
  const slot = slotFor(router);
  if (slot.receipt) publish(slot, Object.freeze({ ...slot.receipt, markedRead: true }));
}

export function subscribeInboxReturn(router: object, listener: (receipt: InboxReturnReceipt | null) => void) {
  const slot = slotFor(router);
  slot.listeners.add(listener);
  return () => slot.listeners.delete(listener);
}

/** Read only a matching arrival. A changed viewer episode never inherits the old address. */
export function inboxReturnFor(router: object, expectedHistoryKey: string): InboxReturnReceipt | null {
  const receipt = slotFor(router).receipt;
  return receipt?.phase === 'arrived' && receipt.historyKey === expectedHistoryKey && receipt.owner.isCurrent()
    ? receipt
    : null;
}

/** The shell leaves entry focus to the returned Inbox window while it re-admits this receipt. */
export function hasArrivedInboxReturn(router: object): boolean {
  const receipt = slots.get(router)?.receipt;
  return receipt?.phase === 'arrived' && receipt.owner.isCurrent();
}

export function completeInboxReturn(router: object, id: string) {
  const slot = slotFor(router);
  const receipt = slot.receipt;
  if (receipt?.id !== id || receipt.phase !== 'arrived' || !receipt.owner.isCurrent()) return null;
  const restoreFocus = slot.intentVersion === receipt.intentVersion;
  clear(slot, id);
  return { receipt, restoreFocus };
}

export function retireInboxReturn(router: object, id?: string) {
  clear(slotFor(router), id);
}

/** Keep the row at its departure position even when its action is below the link. */
export function restoreInboxRow(row: HTMLElement, action: HTMLElement, rowTop: number | undefined) {
  const view = row.ownerDocument.defaultView;
  if (!view || rowTop === undefined || !Number.isFinite(rowTop)) {
    action.focus();
    return;
  }
  action.focus({ preventScroll: true });
  const align = () => {
    if (row.ownerDocument.activeElement !== action || !row.contains(action)) return;
    const delta = row.getBoundingClientRect().top - rowTop;
    const target = action.getBoundingClientRect();
    // A resized or regrouped window can leave the new control outside the old viewport.
    if (target.top - delta < 0 || target.bottom - delta > view.innerHeight) {
      action.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    } else if (Math.abs(delta) > 0.5) {
      view.scrollBy({ top: delta, behavior: 'instant' });
    }
  };
  align();
  // Removing the pending banner can shift the list before the next paint.
  const scroll = view.scrollY;
  view.requestAnimationFrame(() => {
    if (scroll === view.scrollY) align();
  });
}
