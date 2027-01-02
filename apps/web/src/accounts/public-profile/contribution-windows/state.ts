import type { SparseTurn } from '../../../search/use-sparse-navigation';
import { startTrail, advanceTrail, type PageTrail } from '../../../search/visited-pages';
import type {
  ContributionWindowView,
  ContributionCoordinate,
  ContributionWindowOwner,
  ContributionWindowAction,
  ContributionWindowOutcome,
} from '../../../features/pages/account-profile-port';
export type {
  ContributionWindowView,
  ContributionCoordinate,
  ContributionWindowOwner,
  ContributionWindowAction,
  ContributionWindowOutcome,
} from '../../../features/pages/account-profile-port';
export { contributionCoordinateIsBounded } from '../../../features/pages/account-profile-port';

type Move = {
  target: ContributionCoordinate;
  action: ContributionWindowAction;
  href: string;
  failed: boolean;
  replacing?: true;
};

type FocusIntent = {
  href: string;
  action: Exclude<ContributionWindowAction, 'retry'>;
  target: ContributionCoordinate;
  source: HTMLElement;
  cancelled: boolean;
  onFocus: (event: FocusEvent) => void;
};

type Visit = {
  sparse: SparseTurn;
  owner: ContributionWindowOwner;
  trail: PageTrail;
  current: ContributionCoordinate;
  pending: Move | null;
  focus: FocusIntent | null;
};

export type ContributionWindowSnapshot = {
  sparse?: SparseTurn;
  trail: PageTrail;
  current: ContributionCoordinate;
  pending: Readonly<Move> | null;
  focusReady: boolean;
};

const liveVisits = new WeakMap<Window, Visit>();

function sameOwner(left: ContributionWindowOwner, right: ContributionWindowOwner): boolean {
  return (
    left.accountId === right.accountId &&
    !!left.oldest === !!right.oldest &&
    left.view === right.view &&
    left.locale === right.locale &&
    left.published === right.published
  );
}

function releaseFocus(visit: Visit): void {
  const focus = visit.focus;
  if (!focus) return;
  focus.source.ownerDocument.removeEventListener('focusin', focus.onFocus, true);
  visit.focus = null;
}

function retireVisit(host: Window, visit: Visit): void {
  releaseFocus(visit);
  if (liveVisits.get(host) === visit) liveVisits.delete(host);
}

function createVisit(owner: ContributionWindowOwner, cursor: ContributionCoordinate): Visit {
  return {
    sparse: {},
    owner: { ...owner },
    trail: startTrail(cursor ?? undefined),
    current: cursor,
    pending: null,
    focus: null,
  };
}

function setFocus(
  visit: Visit,
  href: string,
  action: Exclude<ContributionWindowAction, 'retry'>,
  target: ContributionCoordinate,
  source: HTMLElement,
): void {
  releaseFocus(visit);
  const focus: FocusIntent = {
    href,
    action,
    target,
    source,
    cancelled: false,
    onFocus: (_event: FocusEvent) => {},
  };
  focus.onFocus = (event) => {
    const node = event.target;
    if (node === source || node === source.ownerDocument.body || node === source.ownerDocument.documentElement) return;
    focus.cancelled = true;
    releaseFocus(visit);
  };
  visit.focus = focus;
  source.ownerDocument.addEventListener('focusin', focus.onFocus, true);
}

function beginMove(
  visit: Visit,
  input: {
    target: ContributionCoordinate;
    action: ContributionWindowAction;
    href: string;
    keyboard: boolean;
    source?: HTMLElement;
  },
): void {
  releaseFocus(visit);
  visit.sparse = {};
  visit.pending = {
    target: input.target,
    action: input.action,
    href: input.href,
    failed: false,
  };
  if (input.keyboard && input.source && input.action !== 'retry')
    setFocus(visit, input.href, input.action, input.target, input.source);
}

function visitFor(
  host: Window,
  owner: ContributionWindowOwner,
  cursor: ContributionCoordinate,
  href: string,
): Visit | undefined {
  if (!owner.published) {
    const existing = liveVisits.get(host);
    if (existing) retireVisit(host, existing);
    return;
  }
  let visit = liveVisits.get(host);
  if (!visit || !sameOwner(visit.owner, owner)) {
    if (visit) retireVisit(host, visit);
    visit = createVisit(owner, cursor);
    liveVisits.set(host, visit);
    return visit;
  }

  if (visit.pending?.target === cursor && visit.pending.href !== href) {
    // The target cursor arrived through another address; it is a fresh direct visit, not this movement.
    retireVisit(host, visit);
    visit = createVisit(owner, cursor);
    liveVisits.set(host, visit);
    return visit;
  }
  if (visit.pending?.target === cursor) return visit;
  if (visit.current === cursor) return visit;

  // A cursor not admitted by this live visit starts with no guessed predecessors.
  retireVisit(host, visit);
  visit = createVisit(owner, cursor);
  liveVisits.set(host, visit);
  return visit;
}

function commitMove(visit: Visit, move: Move): void {
  if (move.action === 'retry') return;
  if (move.replacing) {
    visit.current = move.target;
    return;
  }
  const target = move.target ?? undefined;
  if (move.action === 'previous' && !visit.trail.prior.includes(target)) return;
  visit.trail = advanceTrail(visit.trail, visit.current ?? undefined, target, move.action);
  visit.current = move.target;
}

export function contributionWindowSnapshot(input: {
  owner: ContributionWindowOwner;
  cursor: ContributionCoordinate;
  href: string;
  outcome?: ContributionWindowOutcome;
  host?: Window;
}): ContributionWindowSnapshot {
  const host = input.host ?? (typeof window === 'undefined' ? undefined : window);
  if (!host)
    return { trail: startTrail(input.cursor ?? undefined), current: input.cursor, pending: null, focusReady: false };
  const visit = visitFor(host, input.owner, input.cursor, input.href);
  if (!visit)
    return { trail: startTrail(input.cursor ?? undefined), current: input.cursor, pending: null, focusReady: false };

  const move = visit.pending;
  if (move && move.target === input.cursor && move.href === input.href) {
    if (input.outcome === 'admitted') {
      commitMove(visit, move);
      visit.pending = null;
      if (visit.focus && !visit.focus.cancelled && visit.focus.href === input.href) visit.focus.target = input.cursor;
      else releaseFocus(visit);
    } else if (input.outcome === 'failed') {
      move.failed = true;
      releaseFocus(visit);
    }
  }

  return {
    sparse: visit.sparse,
    trail: visit.trail,
    current: visit.current,
    pending: visit.pending ? { ...visit.pending } : null,
    focusReady:
      visit.focus !== null &&
      !visit.focus.cancelled &&
      visit.focus.href === input.href &&
      visit.current === visit.focus.target,
  };
}

/** Carry the same visible page and any original keyboard handoff across an empty address. */
export function replaceEmptyContribution(
  owner: ContributionWindowOwner,
  cursor: ContributionCoordinate,
  target: string,
  href: string,
): boolean {
  const visit = liveVisits.get(window);
  if (!visit || !sameOwner(visit.owner, owner) || visit.current !== cursor || visit.pending) return false;
  visit.pending = { action: 'next', target, href, failed: false, replacing: true };
  if (visit.focus && !visit.focus.cancelled) {
    visit.focus.href = href;
    visit.focus.target = target;
  }
  return true;
}

export function beginContributionWindowMove(input: {
  owner: ContributionWindowOwner;
  cursor: ContributionCoordinate;
  currentHref: string;
  target: ContributionCoordinate;
  targetHref: string;
  action: Exclude<ContributionWindowAction, 'retry'>;
  keyboard: boolean;
  source: HTMLElement;
  host?: Window;
}): void {
  const host = input.host ?? (typeof window === 'undefined' ? undefined : window);
  if (!host) return;
  const visit = visitFor(host, input.owner, input.cursor, input.currentHref);
  if (!visit) return;
  beginMove(visit, {
    target: input.target,
    action: input.action,
    href: input.targetHref,
    keyboard: input.keyboard,
    source: input.source,
  });
}

export function retryContributionWindow(input: {
  owner: ContributionWindowOwner;
  cursor: ContributionCoordinate;
  href: string;
  host?: Window;
}): void {
  const host = input.host ?? (typeof window === 'undefined' ? undefined : window);
  if (!host) return;
  const visit = visitFor(host, input.owner, input.cursor, input.href);
  if (!visit) return;
  const pending = visit.pending;
  if (pending && pending.target === input.cursor && pending.href === input.href) {
    pending.failed = false;
    releaseFocus(visit);
    return;
  }
  beginMove(visit, {
    target: input.cursor,
    action: 'retry',
    href: input.href,
    keyboard: false,
  });
}

export function consumeContributionWindowFocus(input: {
  owner: ContributionWindowOwner;
  cursor: ContributionCoordinate;
  href: string;
  region: HTMLElement | null;
  host?: Window;
}): boolean {
  const host = input.host ?? (typeof window === 'undefined' ? undefined : window);
  if (!host) return false;
  const visit = liveVisits.get(host);
  const focus = visit?.focus;
  if (
    !visit ||
    !sameOwner(visit.owner, input.owner) ||
    !focus ||
    focus.cancelled ||
    focus.href !== input.href ||
    focus.target !== input.cursor ||
    visit.current !== input.cursor
  )
    return false;

  const active = host.document.activeElement;
  if (active === focus.source && focus.source.isConnected && focus.source.dataset.windowAction === focus.action) {
    releaseFocus(visit);
    return true;
  }
  if (active !== host.document.body && active !== host.document.documentElement) {
    releaseFocus(visit);
    return false;
  }
  const region = input.region;
  releaseFocus(visit);
  if (!region?.isConnected) return false;
  region.focus({ preventScroll: true });
  return true;
}

/** Carry only an in-flight coordinate through a canonical handle redirect for the same resolved account. */
export function forwardContributionWindow(input: {
  owner: ContributionWindowOwner;
  cursor: ContributionCoordinate;
  fromHref: string;
  toHref: string;
  host?: Window;
}): void {
  const host = input.host ?? (typeof window === 'undefined' ? undefined : window);
  if (!host) return;
  const visit = liveVisits.get(host);
  const pending = visit?.pending;
  if (
    !visit ||
    !sameOwner(visit.owner, input.owner) ||
    !pending ||
    pending.target !== input.cursor ||
    pending.href !== input.fromHref
  )
    return;
  pending.href = input.toHref;
  const focus = visit.focus;
  if (focus && !focus.cancelled && focus.target === input.cursor && focus.href === input.fromHref)
    focus.href = input.toHref;
}

export function cancelContributionWindowFocus(host: Window = window): void {
  const visit = liveVisits.get(host);
  if (visit) releaseFocus(visit);
}

export function retireContributionWindow(host: Window = window): void {
  const visit = liveVisits.get(host);
  if (visit) retireVisit(host, visit);
}
