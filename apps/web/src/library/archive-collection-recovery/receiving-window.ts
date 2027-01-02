import { advanceTrail, startTrail, type PageMove, type PageTrail } from '../../search/visited-pages';
import type { RecoveryFailureKind } from './contract';
import { RECOVERY_PREVIOUS_CURSORS, type RecoveryCursor } from './window';

export type ReceivingReadAddress = { collectionId: string; cursor: RecoveryCursor };
export type ReceivingReadTarget = ReceivingReadAddress & { direction: PageMove };

/** Coordinates only: previous page bodies are never retained. */
export type ReceivingReadWindow = {
  displayed: ReceivingReadAddress | null;
  trail: PageTrail;
  requested: ReceivingReadTarget | null;
  loading: boolean;
  failure: RecoveryFailureKind | null;
  revision: number;
  lifetime: number;
  request: number;
};

export function emptyReceivingReadWindow(lifetime = 0): ReceivingReadWindow {
  return {
    displayed: null,
    trail: startTrail(undefined),
    requested: null,
    loading: false,
    failure: null,
    revision: 0,
    lifetime,
    request: 0,
  };
}

export function receivingReadTarget(
  window: ReceivingReadWindow,
  collectionId: string,
  direction: PageMove | 'retry',
  cursor?: string,
): ReceivingReadTarget | null {
  if (direction === 'retry') return window.failure ? window.requested : null;
  if (direction === 'previous') {
    if (cursor === undefined || !window.trail.prior.includes(cursor)) return null;
    return { collectionId, cursor, direction };
  }
  if (direction === 'next') {
    if (cursor === undefined) return null;
    return { collectionId, cursor, direction };
  }
  return { collectionId, cursor: null, direction };
}

export function commitReceivingRead(window: ReceivingReadWindow, target: ReceivingReadTarget): ReceivingReadWindow {
  const cursor = target.cursor ?? undefined;
  return {
    displayed: { collectionId: target.collectionId, cursor: target.cursor },
    trail: window.displayed
      ? advanceTrail(
          window.trail,
          window.displayed.cursor ?? undefined,
          cursor,
          target.direction,
          RECOVERY_PREVIOUS_CURSORS,
        )
      : cursor === undefined
        ? startTrail(undefined)
        : { page: null, prior: [] },
    requested: null,
    loading: false,
    failure: null,
    revision: window.revision + 1,
    lifetime: window.lifetime,
    request: window.request,
  };
}
