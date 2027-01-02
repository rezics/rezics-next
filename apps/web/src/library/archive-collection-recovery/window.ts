import { advanceTrail, startTrail, type PageMove, type PageTrail } from '../../search/visited-pages';

export const RECOVERY_PREVIOUS_CURSORS = 8;

export type RecoveryReader = 'collections' | 'occurrences' | 'outcomes';
export type RecoveryCursor = string | null;
export type RecoveryReadAdmission = {
  uploadId: string;
  collectionId: string | null;
  phase: 'selection' | 'results';
  statusState: string | null;
  sourceStage: string;
};

export type RecoveryReadTarget = {
  cursor: RecoveryCursor;
  direction: PageMove;
  admission: RecoveryReadAdmission;
};

export type RecoveryReadWindow = {
  current: RecoveryCursor;
  trail: PageTrail;
  staged: RecoveryReadTarget | null;
  revision: number;
};

export function emptyRecoveryReadWindow(): RecoveryReadWindow {
  return { current: null, trail: startTrail(undefined), staged: null, revision: 0 };
}

export function recoveryReadTarget(
  window: RecoveryReadWindow,
  direction: PageMove,
  admission: RecoveryReadAdmission,
  cursor?: string,
): RecoveryReadTarget | null {
  if (direction === 'next') {
    if (cursor === undefined) return null;
    return { cursor, direction, admission };
  }
  if (direction === 'previous') {
    if (cursor === undefined || !window.trail.prior.includes(cursor)) return null;
    return { cursor, direction, admission };
  }
  return { cursor: null, direction, admission };
}

export function sameRecoveryReadAdmission(a: RecoveryReadAdmission, b: RecoveryReadAdmission): boolean {
  return (
    a.uploadId === b.uploadId &&
    a.collectionId === b.collectionId &&
    a.phase === b.phase &&
    a.statusState === b.statusState
  );
}

export function commitRecoveryRead(window: RecoveryReadWindow, target: RecoveryReadTarget): RecoveryReadWindow {
  return {
    current: target.cursor,
    trail: advanceTrail(
      window.trail,
      window.current ?? undefined,
      target.cursor ?? undefined,
      target.direction,
      RECOVERY_PREVIOUS_CURSORS,
    ),
    staged: null,
    revision: window.revision + 1,
  };
}
