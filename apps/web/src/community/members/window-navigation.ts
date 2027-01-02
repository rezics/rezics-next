import { startTrail, advanceTrail, type PageTrail } from '../../search/visited-pages';
import type { MemberAddress } from './source';

export const MAX_PREDECESSORS = 8;

export type WindowDirection = 'initial' | 'more' | 'previous' | 'first' | 'reload';
export type StagedWindowMove = {
  direction: WindowDirection;
  target: MemberAddress;
  authority: string | null;
};
export type WindowNavigation = {
  current: MemberAddress | null;
  trail: PageTrail;
  staged: StagedWindowMove | null;
};

export function emptyWindowNavigation(): WindowNavigation {
  return { current: null, trail: startTrail(undefined), staged: null };
}

export function sameCoordinate(left: MemberAddress | null, right: MemberAddress | null) {
  return left?.realmId === right?.realmId && left?.cursor === right?.cursor;
}

export function stageWindowMove(
  navigation: WindowNavigation,
  direction: WindowDirection,
  target: MemberAddress,
  authority: string | null,
): StagedWindowMove {
  const staged = { direction, target, authority };
  navigation.staged = staged;
  return staged;
}

export function acceptWindowMove(navigation: WindowNavigation, move: StagedWindowMove): WindowNavigation {
  if (navigation.staged !== move) return navigation;

  // Reloading the current coordinate keeps its predecessor history intact.
  const target = move.target.cursor ?? undefined;
  const trail =
    move.direction === 'initial' || !navigation.current
      ? startTrail(undefined)
      : move.direction === 'reload'
        ? navigation.trail
        : advanceTrail(
            navigation.trail,
            navigation.current.cursor ?? undefined,
            move.direction === 'first' ? undefined : target,
            move.direction === 'more' ? 'next' : move.direction,
            MAX_PREDECESSORS,
          );
  return { current: move.target, trail, staged: null };
}

export function clearStagedMove(navigation: WindowNavigation, move: StagedWindowMove): WindowNavigation {
  if (navigation.staged !== move) return navigation;
  return { ...navigation, staged: null };
}
