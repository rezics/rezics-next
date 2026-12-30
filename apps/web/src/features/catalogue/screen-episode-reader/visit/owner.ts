import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { useRouter } from '@tanstack/react-router';
import { advanceCheckpoint, type CursorCheckpoint } from '../../../../search/visited-pages';
import { rememberHistoryReturnTarget, restoreHistoryReturnFocus } from '../../../../shell/history-return-focus';
import { addressLease, type AddressLease } from '../../../../session';
import { useScreenReadingApplication } from '../../screen-reading-application';
import type { ScreenVisitReturn } from '../../screen-reading-port';
import type { ScreenEpisodeRead } from '../read';
import { spoilerLevel, type Stmt } from '../../../pages/shared';
import {
  SCREEN_EPISODE_VISIT_LIMIT,
  screenEpisodeCursorIntent,
  screenEpisodeEntryElementId,
  screenEpisodeReadingAddress,
  screenEpisodeRestartHref,
  screenEpisodeReturnTarget,
  screenEpisodeWindowAddress,
  type ScreenEpisodeOrigin,
} from '../navigation';

type NavigationKind = 'continue' | 'previous' | 'start';
type Address = {
  key: string;
  reading: string;
  href: string;
  cursor?: string;
  checkpoint?: CursorCheckpoint;
  previous?: string;
};
type NavigationState = { source: string; addresses: Address[] };
type PendingNavigation = {
  source: string;
  target: string;
  from: string;
  kind: NavigationKind;
};
type FocusTicket = {
  source: string;
  target: string;
  membership?: string;
  element: Element | null;
  allowBody: boolean;
  lease: AddressLease;
};

type ReturnReceipt = {
  from: string;
  child: string;
  target: string;
  parentReturn?: string;
  focusMembership?: string;
  arrival?: string;
  observation: object;
};

export type ScreenEpisodeVisit = {
  previousHref?: string;
  restoredMembership?: string;
  startHref?: string;
  canContinue: boolean;
  stopped?: 'cycle';
  visitKey: string;
  returnHref?: string;
  returnMembershipId?: string;
  onNavigate: (kind: NavigationKind, href: string, event: MouseEvent<HTMLAnchorElement>) => void;
  onRetry: (event: MouseEvent<HTMLButtonElement>) => void;
  onEntryNavigate: (href: string, membershipId: string, event: MouseEvent<HTMLAnchorElement>) => void;
  onReturnNavigate: (href: string, membershipId: string, event: MouseEvent<HTMLAnchorElement>) => void;
  current: () => boolean;
};

let returnReceipt: ReturnReceipt | undefined;

function canonicalAddress(value: string, removeVia = false): string | undefined {
  if (!value.startsWith('/') || value.startsWith('//') || value.length > 32768) return;
  try {
    const url = new URL(value, 'https://rezics.invalid');
    if (url.origin !== 'https://rezics.invalid') return;
    if (removeVia) url.searchParams.delete('via');
    const entries = [...url.searchParams.entries()].sort(([leftKey, leftValue], [rightKey, rightValue]) =>
      leftKey === rightKey ? leftValue.localeCompare(rightValue) : leftKey.localeCompare(rightKey),
    );
    const query = new URLSearchParams(entries).toString();
    return `${url.pathname}${query ? `?${query}` : ''}${url.hash}`;
  } catch {
    return;
  }
}

function routeAddress(origin: ScreenEpisodeOrigin): string {
  return `${origin.pathname}${origin.searchStr}${origin.hash ?? ''}`;
}

function routeWithoutVia(value: string): string | undefined {
  return canonicalAddress(value, true);
}

function originFromHref(href: string): ScreenEpisodeOrigin | undefined {
  const address = canonicalAddress(href);
  if (!address) return;
  const url = new URL(address, 'https://rezics.invalid');
  return { pathname: url.pathname, searchStr: url.search, hash: url.hash };
}

function localActivation(event: MouseEvent<HTMLAnchorElement>): boolean {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey &&
    !event.defaultPrevented
  );
}

function setEntryReceipt({
  from,
  childHref,
  parentReturn,
  locale,
  observation,
  visitReturn,
}: {
  from: string;
  childHref: string;
  parentReturn?: string;
  locale: string;
  observation: object;
  visitReturn: ScreenVisitReturn;
}) {
  const target = originFromHref(childHref);
  if (!target) return;
  const targetUrl = new URL(childHref, 'https://rezics.invalid');
  const via = visitReturn(targetUrl.searchParams.get('via'), locale);
  const child = routeWithoutVia(`${target.pathname}${target.searchStr}`);
  const expected = via && canonicalAddress(via);
  const safeParentReturn = parentReturn ? visitReturn(parentReturn, locale) : undefined;
  if (!child || !expected) return;
  returnReceipt = {
    from: canonicalAddress(from) ?? from,
    child,
    target: expected,
    ...(safeParentReturn ? { parentReturn: safeParentReturn } : {}),
    observation,
  };
}

function setReturnReceipt({
  from,
  target,
  focusMembership,
  locale,
  observation,
  visitReturn,
}: {
  from: string;
  target: string;
  focusMembership?: string;
  locale: string;
  observation: object;
  visitReturn: ScreenVisitReturn;
}) {
  const safeTarget = visitReturn(target, locale);
  const child = routeWithoutVia(from);
  const expected = safeTarget && canonicalAddress(safeTarget);
  if (!child || !expected) return;
  const previous = returnReceipt;
  const inherited =
    previous?.observation === observation && previous.child === child ? previous.parentReturn : undefined;
  returnReceipt = {
    from: canonicalAddress(from) ?? from,
    child,
    target: expected,
    ...(inherited ? { parentReturn: inherited } : {}),
    ...(focusMembership ? { focusMembership } : {}),
    observation,
  };
}

function resolveReturnReceipt(
  current: string,
  childSearch: string,
  locale: string,
  observation: object,
  visitReturn: ScreenVisitReturn,
  arrival: string | undefined,
  loading: boolean,
): { parentReturn?: string; focusMembership?: string } | undefined {
  const saved = returnReceipt;
  if (!saved) return;
  if (saved.observation !== observation || (saved.arrival && saved.arrival !== arrival)) {
    returnReceipt = undefined;
    return;
  }
  const currentAddress = canonicalAddress(current);
  if (currentAddress === saved.target) {
    // The shell can replace a pending reader before its first settled native page.
    // Wait for that page on this history entry only, never a later visit to the URL.
    if (saved.focusMembership && arrival && loading) {
      saved.arrival = arrival;
      return;
    }
    returnReceipt = undefined;
    return {
      ...(saved.parentReturn ? { parentReturn: saved.parentReturn } : {}),
      ...(saved.focusMembership ? { focusMembership: saved.focusMembership } : {}),
    };
  }
  const safeVia = visitReturn(new URLSearchParams(childSearch).get('via'), locale);
  if (routeWithoutVia(current) === saved.child && safeVia === saved.target)
    return saved.parentReturn ? { parentReturn: saved.parentReturn } : {};
  if (currentAddress !== saved.from) returnReceipt = undefined;
  return;
}

export function useScreenEpisodeVisit({
  sourceKey,
  historyScope,
  pageKey,
  origin,
  locale,
  observation,
  observationCurrent,
  read,
  loading,
  settledKey,
  directReturn,
  readerSpoilerLevel,
  preparingReader = false,
}: {
  sourceKey: string;
  historyScope?: 'screen-series' | 'screen-season';
  pageKey: string;
  origin: ScreenEpisodeOrigin;
  locale: string;
  observation: object;
  observationCurrent: () => boolean;
  read?: ScreenEpisodeRead;
  loading: boolean;
  settledKey: string;
  directReturn?: { href: string; membershipId: string };
  readerSpoilerLevel?: number;
  preparingReader?: boolean;
}): ScreenEpisodeVisit {
  const { visitReturn } = useScreenReadingApplication();
  const router = useRouter({ warn: false });
  const [historyReturn, setHistoryReturn] = useState<{ page: string; membership: string }>();
  const currentHref = routeAddress(origin);
  const currentAddress = screenEpisodeWindowAddress(origin);
  const currentCursor = screenEpisodeCursorIntent(origin.searchStr);
  const reading = `${sourceKey}:${screenEpisodeReadingAddress(origin)}`;
  const ownerRef = useRef<{ source: string; lease: AddressLease } | undefined>(undefined);
  if (ownerRef.current?.source !== sourceKey) {
    ownerRef.current?.lease.retire();
    const owner = { source: sourceKey, lease: undefined as unknown as AddressLease };
    owner.lease = addressLease(() => ownerRef.current === owner && observationCurrent());
    ownerRef.current = owner;
  }
  const owner = ownerRef.current!;
  useEffect(() => () => owner.lease.retire(), [owner]);

  const [navigation, setNavigation] = useState<NavigationState>({ source: sourceKey, addresses: [] });
  if (navigation.source !== sourceKey) setNavigation({ source: sourceKey, addresses: [] });
  const addresses = navigation.source === sourceKey ? navigation.addresses : [];
  const pending = useRef<PendingNavigation | undefined>(undefined);
  const focus = useRef<FocusTicket | undefined>(undefined);
  const lastPage = useRef(pageKey);
  if (lastPage.current !== pageKey) {
    lastPage.current = pageKey;
    const intent = pending.current;
    if (intent && (intent.source !== sourceKey || intent.target !== currentAddress)) {
      pending.current = undefined;
      focus.current = undefined;
    }
    if (focus.current && (focus.current.source !== sourceKey || focus.current.target !== currentAddress))
      focus.current = undefined;
  }
  const arrival = router?.state.location.state.__TSR_key;
  const [resolvedReturn, setResolvedReturn] = useState<{ page: string; href?: string }>();
  useLayoutEffect(() => {
    const restored = resolveReturnReceipt(
      currentHref,
      origin.searchStr,
      locale,
      observation,
      visitReturn,
      arrival,
      loading || preparingReader,
    );
    if (!restored) {
      const intent = pending.current;
      setResolvedReturn((previous) =>
        previous?.href && intent?.source === sourceKey && intent.target === currentAddress
          ? { page: pageKey, href: previous.href }
          : undefined,
      );
      return;
    }
    setResolvedReturn({ page: pageKey, ...(restored.parentReturn ? { href: restored.parentReturn } : {}) });
    if (restored.focusMembership) {
      focus.current = {
        source: sourceKey,
        target: currentAddress,
        membership: restored.focusMembership,
        element: null,
        allowBody: true,
        lease: owner.lease,
      };
    }
  }, [
    currentHref,
    currentAddress,
    pageKey,
    sourceKey,
    locale,
    observation,
    owner,
    visitReturn,
    arrival,
    loading,
    preparingReader,
  ]);

  const chosenReturn =
    directReturn ??
    (resolvedReturn?.page === pageKey && resolvedReturn.href
      ? (() => {
          const value = visitReturn(resolvedReturn.href, locale);
          return value ? screenEpisodeReturnTarget(value) : undefined;
        })()
      : undefined);

  useEffect(() => {
    if (!owner.lease.current() || loading || !read?.ok) return;
    const intent = pending.current;
    setNavigation((previous) => {
      const previousAddresses = previous.source === sourceKey ? previous.addresses : [];
      const matches = intent?.source === sourceKey && intent.target === currentAddress;
      let addressesForReading = previousAddresses;
      if (matches && intent.kind === 'start')
        addressesForReading = addressesForReading.filter((address) => address.reading !== reading);
      const known = addressesForReading.find((address) => address.key === currentAddress);
      if (known)
        return previous.source === sourceKey && addressesForReading === previousAddresses
          ? previous
          : { source: sourceKey, addresses: addressesForReading };
      const previousKey = matches && intent.kind === 'continue' ? intent.from : undefined;
      const parent = addressesForReading.find((address) => address.key === previousKey && address.reading === reading);
      const cursor = currentCursor.kind === 'cursor' ? currentCursor.cursor : undefined;
      const next: Address = {
        key: currentAddress,
        reading,
        href: currentAddress,
        ...(cursor ? { cursor, checkpoint: advanceCheckpoint(parent?.checkpoint, cursor) } : {}),
        ...(previousKey ? { previous: previousKey } : {}),
      };
      return { source: sourceKey, addresses: [...addressesForReading, next].slice(-SCREEN_EPISODE_VISIT_LIMIT) };
    });
    if (pending.current?.source === sourceKey && pending.current.target === currentAddress) pending.current = undefined;
  }, [owner, sourceKey, currentAddress, reading, currentCursor, read, loading, settledKey]);

  useEffect(() => {
    const consume = () => {
      if (arrival && returnReceipt?.arrival === arrival) returnReceipt = undefined;
      focus.current = undefined;
    };
    const onFocus = (event: FocusEvent) => {
      if (arrival && returnReceipt?.arrival === arrival && event.target !== document.body) consume();
      const ticket = focus.current;
      if (!ticket || event.target === document.body) return;
      if (event.target !== ticket.element && (ticket.element?.isConnected || !ticket.allowBody)) consume();
    };
    document.addEventListener('pointerdown', consume, true);
    document.addEventListener('keydown', consume, true);
    document.addEventListener('focusin', onFocus, true);
    return () => {
      document.removeEventListener('pointerdown', consume, true);
      document.removeEventListener('keydown', consume, true);
      document.removeEventListener('focusin', onFocus, true);
    };
  }, [arrival]);

  useLayoutEffect(() => {
    const ticket = focus.current;
    if (loading || !ticket || ticket.source !== sourceKey || ticket.target !== currentAddress) return;
    const selected =
      ticket.membership && read?.ok
        ? read.entries.find((entry) => entry.membershipId === ticket.membership)
        : undefined;
    const disclosed =
      selected?.statement && spoilerLevel(selected.statement as unknown as Stmt) <= (readerSpoilerLevel ?? 0);
    if (selected?.statement && !disclosed && readerSpoilerLevel === undefined) return;
    focus.current = undefined;
    if (!ticket.lease.current()) return;
    const active = document.activeElement;
    if (active !== ticket.element && !(ticket.allowBody && active === document.body)) return;
    const admittedEntry = disclosed
      ? document.getElementById(screenEpisodeEntryElementId(ticket.membership!) ?? '')
      : null;
    const element =
      admittedEntry ??
      (read?.ok
        ? document.querySelector('[data-screen-episode-list]')
        : (document.querySelector('[data-screen-episode-recovery]') ??
          document.querySelector('[data-screen-episode-list]')));
    (element as HTMLElement | null)?.focus();
    admittedEntry?.scrollIntoView?.({ block: 'center', behavior: 'instant' });
  }, [loading, read, settledKey, sourceKey, currentAddress, readerSpoilerLevel, historyReturn]);

  // Back can revisit a URL that still selects an earlier episode. The signed-in
  // reader may remount during preparation. Consume its opener only on the settled view.
  useLayoutEffect(() => {
    if (!router || !historyScope || loading || preparingReader || !owner.lease.current()) return;
    const list = document.getElementById('screen-episode-list');
    if (!list) return;
    restoreHistoryReturnFocus(router, historyScope, list, sourceKey, (membership) => {
      focus.current = {
        source: sourceKey,
        target: currentAddress,
        membership,
        element: document.activeElement,
        allowBody: true,
        lease: owner.lease,
      };
      setHistoryReturn({ page: pageKey, membership });
      return undefined;
    });
  }, [router, historyScope, owner, sourceKey, pageKey, loading, preparingReader, currentAddress]);

  const currentDescriptor = addresses.find((address) => address.key === currentAddress);
  const pendingPrevious =
    pending.current?.source === sourceKey &&
    pending.current.target === currentAddress &&
    pending.current.kind === 'continue'
      ? addresses.find((address) => address.key === pending.current?.from)
      : undefined;
  const previous = currentDescriptor?.previous
    ? addresses.find((address) => address.key === currentDescriptor.previous)
    : pendingPrevious;
  const startHref = currentCursor.kind !== 'first' ? screenEpisodeRestartHref(origin) : undefined;

  const sameReading = addresses.filter((address) => address.reading === reading);
  const next = read?.ok && read.next ? sameReading.find((address) => address.cursor === read.next) : undefined;
  // Previous may reopen a known page. Following its own successor again is not a cycle.
  const repeatedCursor =
    read?.ok &&
    read.next !== null &&
    (read.next === (currentCursor.kind === 'cursor' ? currentCursor.cursor : undefined) ||
      read.next === read.boundary?.cursor ||
      read.next === currentDescriptor?.checkpoint?.anchor ||
      (!!next && next.previous !== currentAddress));
  const canContinue = read?.ok && read.next !== null && !repeatedCursor;

  function onNavigate(kind: NavigationKind, href: string, event: MouseEvent<HTMLAnchorElement>) {
    if (!localActivation(event) || !owner.lease.current()) return;
    const targetOrigin = originFromHref(href);
    if (!targetOrigin) return;
    const target = screenEpisodeWindowAddress(targetOrigin);
    pending.current = { source: sourceKey, target, from: currentAddress, kind };
    const link = event.currentTarget.querySelector('a[href]') ?? event.currentTarget;
    focus.current = { source: sourceKey, target, element: link, allowBody: true, lease: owner.lease };
  }

  function onRetry(event: MouseEvent<HTMLButtonElement>) {
    if (!owner.lease.current()) return;
    focus.current = {
      source: sourceKey,
      target: currentAddress,
      element: event.currentTarget,
      allowBody: true,
      lease: owner.lease,
    };
  }

  function onEntryNavigate(href: string, membershipId: string, event: MouseEvent<HTMLAnchorElement>) {
    if (!localActivation(event) || !owner.lease.current()) return;
    if (router && historyScope) rememberHistoryReturnTarget(router, historyScope, membershipId, sourceKey);
    setEntryReceipt({
      from: currentHref,
      childHref: href,
      ...(chosenReturn?.href ? { parentReturn: chosenReturn.href } : {}),
      locale,
      observation,
      visitReturn,
    });
    focus.current = undefined;
  }

  function onReturnNavigate(href: string, membershipId: string, event: MouseEvent<HTMLAnchorElement>) {
    if (!localActivation(event) || !owner.lease.current()) return;
    setReturnReceipt({
      from: currentHref,
      target: href,
      focusMembership: membershipId,
      locale,
      observation,
      visitReturn,
    });
    focus.current = undefined;
  }

  return {
    canContinue: !!canContinue,
    visitKey: `${sourceKey}:${pageKey}:${settledKey}`,
    onNavigate,
    onRetry,
    onEntryNavigate,
    onReturnNavigate,
    current: () => owner.lease.current(),
    ...(historyReturn?.page === pageKey ? { restoredMembership: historyReturn.membership } : {}),
    ...(previous?.href ? { previousHref: previous.href } : {}),
    ...(startHref ? { startHref } : {}),
    ...(repeatedCursor ? { stopped: 'cycle' as const } : {}),
    ...(chosenReturn?.href ? { returnHref: chosenReturn.href } : {}),
    ...(chosenReturn?.membershipId ? { returnMembershipId: chosenReturn.membershipId } : {}),
  };
}
